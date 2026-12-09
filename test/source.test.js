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
  entryPoints: { sourceMap: 'src/core/sourceMap.ts', cursor: 'src/cursor/workspace.ts', claude: 'src/claude/workspace.ts' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outdir,
  alias: { vscode: stub },
  logLevel: 'warning',
  absWorkingDir: path.join(__dirname, '..'),
});

const vscode = require(stub);
const sourceMap = require(path.join(outdir, 'sourceMap.js'));
const { vscodeWorkspace } = require(path.join(outdir, 'cursor.js'));
const { nodeWorkspace } = require(path.join(outdir, 'claude.js'));
const { chatText } = require('../dist/context.js');
const { parseHierarchy } = require('../dist/hierarchy.js');

// Every lookup runs through both hosts' file access, which must agree.
let hosts;
async function findSources(node, platform, ancestors) {
  const [cursor, claude] = await Promise.all(hosts.map((h) => sourceMap.findSources(h, node, platform, ancestors)));
  const sorted = (refs) => refs.map((r) => `${r.kind} ${r.file}:${r.line}`).sort();
  assert.deepEqual(sorted(claude), sorted(cursor));
  return cursor;
}

let workspace;
before(() => {
  workspace = mkdtempSync(path.join(os.tmpdir(), 'inspector-ws-'));
  cpSync(path.join(__dirname, 'fixtures', 'workspace'), workspace, { recursive: true });
  vscode.__setRoot(workspace);
  hosts = [vscodeWorkspace({ subscriptions: [] }), nodeWorkspace(workspace)];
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
    'code-id LoginActivity.kt:10',
    'view-binding LoginActivity.kt:9',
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
  assert.match(text, /source: app\/src\/main\/res\/layout\/activity_login\.xml:15 \(layout-id\), app\/src\/main\/java\/com\/example\/app\/LoginActivity\.kt:10 \(code-id\)/);
  assert.match(text, /Button#login_button \(clickable\)  ◀ \[1\]/);
});

test('iOS: accessibility identifier in SwiftUI, skipping Pods', async () => {
  const refs = await findSources(node({ className: 'Switch', resourceId: 'promotions_toggle', text: 'Promotions' }), 'ios');
  assert.deepEqual(
    refs.map((r) => `${r.file}:${r.line} ${r.kind}`),
    // The identifier first; the visible text adds the Toggle's own line.
    ['ios/Shop/AccountView.swift:9 accessibility-id', 'ios/Shop/AccountView.swift:8 literal-text'],
  );
});

test('iOS: Flutter Semantics identifier and literal text', async () => {
  const byId = await findSources(node({ className: 'Button', resourceId: 'see_all_button', contentDesc: 'See all' }), 'ios');
  assert.equal(`${byId[0].file}:${byId[0].line} ${byId[0].kind}`, 'flutter/lib/home.dart:8 accessibility-id');
  // Flutter merges texts with newlines: the first line is searched.
  const byText = await findSources(node({ className: 'Text', contentDesc: 'Recent sales\nNo sales yet.' }), 'ios');
  assert.deepEqual(byText.map((r) => `${r.file}:${r.line} ${r.kind}`), ['flutter/lib/home.dart:7 literal-text']);
});

test('iOS: Localizable.strings entry and the code that uses its key', async () => {
  const refs = await findSources(node({ className: 'Heading', contentDesc: 'Account' }), 'ios');
  assert.deepEqual(
    refs.map((r) => `${r.file}:${r.line} ${r.kind}`),
    ['ios/Shop/en.lproj/Localizable.strings:2 string-resource', 'ios/Shop/AccountView.swift:13 string-usage'],
  );
  const tab = await findSources(node({ className: 'Button', contentDesc: 'Sign out\nTab 4 of 4' }), 'ios');
  assert.deepEqual(tab.map((r) => `${r.file}:${r.line} ${r.kind}`), ['ios/Shop/AccountView.swift:10 literal-text']);
});

test('a reused id ranks the layout around the pick first, and constraint references are not definitions', async () => {
  const userName = node({ className: 'android.widget.TextView', resourceId: 'com.example.app:id/user_name', text: 'Semut Hitam' });
  const ancestors = ['android:id/content', 'com.example.app:id/feed_activity_item', 'com.example.app:id/feed_header_text'].map((resourceId) =>
    node({ resourceId }),
  );
  const refs = await findSources(userName, 'android', ancestors);
  assert.deepEqual(
    refs.filter((r) => r.kind === 'layout-id').map((r) => `${path.basename(r.file)}:${r.line}${r.elsewhere ? ' elsewhere' : ''}`),
    ['item_activity.xml:13', 'item_feed_live.xml:5 elsewhere'],
  );

  const h = parseHierarchy('<?xml version="1.0"?><hierarchy rotation="0"><node class="android.widget.FrameLayout" bounds="[0,0][9,9]">' +
    '<node class="android.widget.TextView" resource-id="com.example.app:id/user_name" bounds="[0,0][9,9]" /></node></hierarchy>');
  const text = chatText({ hierarchy: h, screenshot: Buffer.alloc(0), capturedAt: 'x' }, [{ node: h.nodes[1], note: '', sources: refs }]);
  assert.match(text, /^    source: \S*item_activity\.xml:13 \(layout-id\), \S*FeedBinder\.kt:4 \(code-id\)$/m);
  assert.match(text, /^    same id elsewhere: \S*item_feed_live\.xml:5, \S*LiveAdapter\.kt:5$/m);
});

test('with nothing to tell layouts apart, none is marked elsewhere', async () => {
  const refs = await findSources(node({ resourceId: 'com.example.app:id/user_name' }));
  assert.equal(refs.filter((r) => r.kind === 'layout-id').length, 2);
  assert.ok(refs.every((r) => !r.elsewhere));
});

test('the code that inflates the on-screen layout comes first; other users of the id are elsewhere', async () => {
  const userName = node({ className: 'android.widget.TextView', resourceId: 'com.example.app:id/user_name' });
  const ancestors = [node({ resourceId: 'com.example.app:id/feed_activity_item' })];
  const refs = await findSources(userName, 'android', ancestors);
  assert.deepEqual(
    refs.map((r) => `${r.kind} ${path.basename(r.file)}:${r.line}${r.elsewhere ? ' elsewhere' : ''}`),
    [
      'layout-id item_activity.xml:13',
      'code-id FeedBinder.kt:4',
      'layout-id item_feed_live.xml:5 elsewhere',
      // `R.id.userName` in SearchAdapter.kt is a different id, not a view binding of user_name.
      'code-id LiveAdapter.kt:5 elsewhere',
    ],
  );
});
