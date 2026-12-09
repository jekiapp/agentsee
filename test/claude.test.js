// The Claude Code plugin, end to end: the built server is driven over stdio like Claude Code does,
// and the picker page's requests are made over HTTP, against a fake `adb`.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtempSync, writeFileSync, chmodSync, rmSync, cpSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let dir;
let server;
const replies = new Map();
const urls = [];

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'agentsee-claude-'));
  cpSync(path.join(__dirname, 'fixtures', 'workspace'), path.join(dir, 'project'), { recursive: true });
  writeFileSync(path.join(dir, 'shot.png'), Buffer.from(PNG, 'base64'));
  const adb = path.join(dir, 'adb');
  writeFileSync(
    adb,
    `#!/bin/sh
case "$*" in
  "devices -l") printf 'List of devices attached\\nFAKE123 device model:Pixel_8\\n' ;;
  *"uiautomator dump /dev/tty"*) cat '${path.join(__dirname, 'fixtures', 'login.xml')}' ;;
  *screencap*) cat '${path.join(dir, 'shot.png')}' ;;
  *) : ;;
esac
`,
  );
  chmodSync(adb, 0o755);
  server = spawn(process.execPath, [path.join(__dirname, '..', 'plugin', 'dist', 'server.js')], {
    env: { ...process.env, AGENTSEE_ADB: adb, AGENTSEE_NO_OPEN: '1', CLAUDE_PROJECT_DIR: path.join(dir, 'project'), CLAUDE_PLUGIN_DATA: path.join(dir, 'data') },
  });
  readline.createInterface({ input: server.stdout }).on('line', (line) => {
    const msg = JSON.parse(line);
    replies.get(msg.id)?.(msg);
  });
  readline.createInterface({ input: server.stderr }).on('line', (line) => {
    const m = /picker at (\S+)/.exec(line);
    if (m) urls.shift()?.(new URL(m[1]));
  });
});
after(() => {
  server.kill();
  rmSync(dir, { recursive: true, force: true });
});

const say = (msg) => server.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');
const reply = (id) => new Promise((resolve) => replies.set(id, resolve));

/** Call the tool and act as the page: returns what it receives and a way to post messages. */
async function openPicker(id) {
  const url = new Promise((resolve) => urls.push(resolve));
  const result = reply(id);
  say({ id, method: 'tools/call', params: { name: 'pick' } });
  const base = await url;
  const at = (p) => new URL(p + base.search, base);
  const gone = new AbortController();
  const events = await fetch(at('events'), { signal: gone.signal });
  const reader = events.body.getReader();
  let buffer = '';
  const next = async (type) => {
    for (;;) {
      const end = buffer.indexOf('\n\n');
      if (end === -1) {
        const { value, done } = await reader.read();
        assert.ok(!done, `the page closed before "${type}"`);
        buffer += Buffer.from(value).toString('utf8');
        continue;
      }
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      if (!block.startsWith('data: ')) continue;
      const msg = JSON.parse(block.slice(6));
      if (msg.type === type) return msg;
    }
  };
  const post = (msg) => fetch(at('message'), { method: 'POST', body: JSON.stringify(msg) });
  return { base, at, next, post, result, close: () => gone.abort() };
}

test('lists the pick tool', async () => {
  const listed = reply(1);
  say({ id: 1, method: 'tools/list' });
  assert.deepEqual((await listed).result.tools.map((t) => t.name), ['pick']);
});

test('pick returns the image and component details with source locations once sent', async () => {
  const page = await openPicker(2);
  assert.equal((await fetch(new URL('/?t=wrong', page.base))).status, 403);
  const html = await (await fetch(page.base)).text();
  assert.match(html, /Send to Claude/);
  assert.match(html, /connect-src 'self'/);
  for (const [, script] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Function(script);

  await page.post({ type: 'ready' });
  const screen = await page.next('screen');
  const button = screen.nodes.find((n) => n.label.startsWith('Button#login_button'));
  await page.post({ type: 'send', dataUrl: `data:image/png;base64,${PNG}`, picks: [{ id: button.id, note: 'make it green' }] });
  assert.equal((await page.next('sent')).ok, true);

  const [image, text] = (await page.result).result.content;
  assert.deepEqual(image, { type: 'image', mimeType: 'image/png', data: PNG });
  assert.match(text.text, /\[1\] Button#login_button — make it green/);
  assert.match(text.text, /activity_login\.xml:15 \(layout-id\)/);
});

test('closing the page ends the wait', { timeout: 20_000 }, async () => {
  const page = await openPicker(3);
  page.close();
  assert.match((await page.result).result.content[0].text, /closed the picker/);
});

test('cancelling the request shuts the picker down', async () => {
  const page = await openPicker(4);
  say({ method: 'notifications/cancelled', params: { requestId: 4 } });
  await new Promise((r) => setTimeout(r, 300));
  await assert.rejects(fetch(page.at('alive')));
});
