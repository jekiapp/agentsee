// Source mapping and the chat text built from it, run against a fake Android project with a stubbed `vscode`.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync, cpSync, existsSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const stub = path.join(__dirname, 'vscode-stub.js');
const outdir = mkdtempSync(path.join(os.tmpdir(), 'inspector-src-'));
esbuild.buildSync({
  entryPoints: { sourceMap: 'src/sourceMap.ts' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outdir,
  alias: { vscode: stub },
  logLevel: 'warning',
  absWorkingDir: path.join(__dirname, '..'),
});

const vscode = require(stub);
const { findSources, initSourceIndex } = require(path.join(outdir, 'sourceMap.js'));
const { chatText } = require('../dist/context.js');
const { parseHierarchy } = require('../dist/hierarchy.js');

let workspace;
before(() => {
  workspace = mkdtempSync(path.join(os.tmpdir(), 'inspector-ws-'));
  cpSync(path.join(__dirname, 'fixtures', 'workspace'), workspace, { recursive: true });
  vscode.__setRoot(workspace);
  initSourceIndex({ subscriptions: [] });
});
after(() => {
  rmSync(workspace, { recursive: true, force: true });
  rmSync(outdir, { recursive: true, force: true });
});

const node = (over) => ({
  id: 0, parentId: null, depth: 0, childIds: [], className: 'android.widget.Button', packageName: 'com.example.app',
  resourceId: '', text: '', contentDesc: '', bounds: { x1: 0, y1: 0, x2: 10, y2: 10 },
  clickable: false, longClickable: false, scrollable: false, focusable: false, focused: false, enabled: true,
  checkable: false, checked: false, selected: false, password: false, ...over,
});
const where = (refs) => refs.map((r) => `${r.kind} ${path.basename(r.file)}:${r.line}`);

test('a View id maps to its layout definition, R.id use and view binding, not similar names', async () => {
  const refs = await findSources(node({ resourceId: 'com.example.app:id/login_button' }));
  assert.deepEqual(where(refs), [
    'layout-id activity_login.xml:15',
    'view-binding LoginActivity.kt:9',
    'code-id LoginActivity.kt:10',
  ]);
});

test('build output is excluded', async () => {
  const refs = await findSources(node({ resourceId: 'com.example.app:id/login_button' }));
  assert.ok(refs.every((r) => !r.file.includes('build')));
});

test('a Compose testTag maps to the testTag call', async () => {
  const refs = await findSources(node({ className: 'android.view.View', resourceId: 'dark_mode_switch' }));
  assert.deepEqual(where(refs), ['compose-testTag SettingsScreen.kt:6']);
});

test('text with no id maps through the string resource to its usages', async () => {
  const refs = await findSources(node({ className: 'android.widget.TextView', text: 'Remember me' }));
  assert.deepEqual(where(refs), ['string-resource strings.xml:5', 'string-usage SettingsScreen.kt:7']);
});

test('a hard-coded literal is found', async () => {
  const refs = await findSources(node({ className: 'android.widget.TextView', text: 'Delete account' }));
  assert.deepEqual(where(refs), ['literal-text SettingsScreen.kt:8']);
});

test('nothing found returns an empty list', async () => {
  assert.deepEqual(await findSources(node({ resourceId: 'com.example.app:id/does_not_exist' })), []);
});

test('chat text lists the real source locations of each pick', async () => {
  const h = parseHierarchy(readFileSync(path.join(__dirname, 'fixtures', 'login.xml'), 'utf8'));
  const capture = { hierarchy: h, screenshot: Buffer.alloc(0), activity: 'com.example.app/.LoginActivity', device: 'emulator-5554', capturedAt: 'x' };
  const button = h.nodes.find((n) => n.resourceId.endsWith('/login_button'));
  const text = chatText(capture, [{ node: button, note: 'make it outlined', sources: await findSources(button) }]);
  assert.match(text, /\[1\] Button#login_button — make it outlined/);
  assert.match(text, /source: app\/src\/main\/res\/layout\/activity_login\.xml:15 \(layout-id\), app\/src\/main\/java\/com\/example\/app\/LoginActivity\.kt:9 \(view-binding\)/);
  assert.match(text, /Button#login_button \(clickable\)  ◀ \[1\]/);
});
