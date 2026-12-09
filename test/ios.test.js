// iOS Simulator support: simctl parsing, the Device Hub dump -> hierarchy conversion, and the helper's errors.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, writeFileSync, rmSync, chmodSync, existsSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ios = require('../dist/ios.js');
const { label, oneLine } = require('../dist/hierarchy.js');
const { chatText, trimmedTree } = require('../dist/context.js');

const dump = JSON.parse(readFileSync(path.join(__dirname, 'fixtures', 'devicehub.json'), 'utf8'));
// An iPhone screenshot: 390x844 points at 3x.
const h = ios.axToHierarchy(dump, 1170, 2532);
const byId = (id) => h.nodes.find((n) => n.resourceId === id);
const byDesc = (d) => h.nodes.find((n) => n.contentDesc === d);

test('runtime names and booted simulators from simctl', () => {
  assert.equal(ios.runtimeName('com.apple.CoreSimulator.SimRuntime.iOS-26-5'), 'iOS 26.5');
  assert.equal(ios.runtimeName('com.apple.CoreSimulator.SimRuntime.watchOS-11-0'), 'watchOS 11.0');
  const json = JSON.stringify({
    devices: {
      'com.apple.CoreSimulator.SimRuntime.iOS-26-5': [
        { udid: 'AAA', name: 'iPhone 17', state: 'Booted' },
        { udid: 'BBB', name: 'iPad Air', state: 'Shutdown' },
      ],
      'com.apple.CoreSimulator.SimRuntime.iOS-16-4': [],
    },
  });
  assert.deepEqual(ios.parseSimulators(json), [
    { serial: 'ios:AAA', label: 'iPhone 17 (iOS 26.5)', name: 'iPhone 17', emulator: true, platform: 'ios' },
  ]);
  assert.equal(ios.isIos('ios:AAA'), true);
  assert.equal(ios.isIos('emulator-5554'), false);
  assert.equal(ios.udidOf('ios:AAA'), 'AAA');
});

test('png size from the IHDR chunk', () => {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(1170, 16);
  png.writeUInt32BE(2532, 20);
  assert.deepEqual(ios.pngSize(png), { width: 1170, height: 2532 });
  assert.throws(() => ios.pngSize(Buffer.from('nope')));
});

test('dump becomes a hierarchy under a full-screen root, in screenshot pixels', () => {
  const root = h.nodes[0];
  assert.equal(root.className, 'Screen');
  assert.deepEqual(root.bounds, { x1: 0, y1: 0, x2: 1170, y2: 2532 });
  assert.equal(h.nodes.filter((n) => n.parentId === null).length, 1);

  // Content group at (-551, 626) 310x670 points maps to the 1170x2532 screenshot.
  const signOut = byDesc('Sign out');
  assert.deepEqual(signOut.bounds, { x1: 0, y1: 1149, x2: 1170, y2: 1315 });
  assert.equal(signOut.className, 'Button');
  assert.equal(signOut.clickable, true);
  // Elements past the screen edge are clamped to it.
  assert.equal(byDesc('Off screen').bounds.y2, 2532);
});

test('roles, toggles, text fields and nesting', () => {
  assert.equal(byDesc('Account').className, 'Heading');
  const search = byId('search_field');
  assert.equal(search.className, 'SearchField');
  assert.equal(search.focusable && search.focused && search.clickable, true);
  const password = byDesc('Password');
  assert.equal(password.className, 'SecureTextField');
  assert.equal(password.password, true);

  const on = byId('order_updates_toggle');
  const off = byId('promotions_toggle');
  assert.equal(on.className, 'Switch');
  assert.equal(on.text, 'Order updates');
  assert.equal(on.checkable && on.checked, true);
  assert.equal(off.checked, false);
  assert.equal(off.enabled, false);
  // Toggles sit inside their group.
  const group = h.nodes[on.parentId];
  assert.equal(group.className, 'Group');
  assert.deepEqual(group.childIds, [on.id, off.id]);
  assert.equal(on.depth, 2);

  assert.equal(byDesc('Account\nTab 4 of 4').selected, true);
});

test('multi-line labels read as one line', () => {
  assert.equal(oneLine('Kept\n6 products\n • \nLive'), 'Kept · 6 products · Live');
  assert.equal(label(byDesc('Account\nTab 4 of 4')), 'Button "Account · Tab 4 of 4"');
  assert.equal(label(byId('promotions_toggle')), 'Switch#promotions_toggle "Promotions"');
});

test('chat text names iOS and explains the fields', () => {
  const capture = { hierarchy: h, screenshot: Buffer.alloc(0), device: 'iPhone 17 (iOS 26.5)', platform: 'ios', capturedAt: 'x' };
  const text = chatText(capture, [
    { node: byId('promotions_toggle'), note: 'default off', sources: [{ file: 'ios/Shop/AccountView.swift', line: 9, kind: 'accessibility-id' }] },
    { node: byDesc('Sign out'), note: '', sources: [] },
  ]);
  const lines = text.split('\n');
  assert.equal(lines[0], 'iOS UI components picked with AgentSee on iPhone 17 (iOS 26.5). The red numbered boxes in the screenshot match [n] below.');
  assert.match(lines[1], /accessibility identifier/);
  assert.ok(text.includes('[1] Switch#promotions_toggle "Promotions" — default off'));
  assert.ok(text.includes('    Switch · [0,865][1170,1073] · clickable, unchecked, disabled'), text);
  assert.ok(text.includes('    source: ios/Shop/AccountView.swift:9 (accessibility-id)'));
  assert.ok(text.includes('    path: Screen › Group › Switch#promotions_toggle "Promotions"'));
  assert.ok(text.includes('[2] Button "Sign out"'));
  // No identifier and no named ancestor: no "nearest named ancestor" line.
  assert.ok(!text.includes('nearest named ancestor'));
  assert.equal(
    trimmedTree(h, [byId('promotions_toggle').id]),
    [
      // As on Android: the pick's ancestors and siblings, not its ancestors' siblings.
      'Screen',
      '  Group',
      '    Switch#order_updates_toggle "Order updates" (clickable, checked)',
      '    Switch#promotions_toggle "Promotions" (clickable, unchecked, disabled)  ◀ [1]',
    ].join('\n'),
  );
});

test('helper errors become IosError with their code', async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'agentsee-ax-'));
  try {
    const fake = path.join(dir, 'agentsee-ax');
    writeFileSync(fake, '#!/bin/sh\necho \'{"error":"No Device Hub window is showing iPhone 17.","code":"no-window"}\'\nexit 2\n');
    chmodSync(fake, 0o644); // exec bit dropped, as VSIX unpacking can do: the driver restores it
    await assert.rejects(ios.dumpAccessibility(fake, 'iPhone 17'), (err) => {
      assert.ok(err instanceof ios.IosError);
      assert.equal(err.code, 'no-window');
      return true;
    });

    writeFileSync(fake, `#!/bin/sh\ncat '${path.join(__dirname, 'fixtures', 'devicehub.json')}'\n`);
    const ok = await ios.dumpAccessibility(fake, 'iPhone 17');
    assert.equal(ok.nodes.length, 7);

    await assert.rejects(ios.dumpAccessibility(path.join(dir, 'missing'), 'x'), (err) => err.code === 'no-helper');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('built helper reports usage and trust as JSON', { skip: !existsSync(path.join(__dirname, '..', 'dist', 'agentsee-ax')) }, async () => {
  const { execFileSync } = require('node:child_process');
  const out = JSON.parse(execFileSync(path.join(__dirname, '..', 'dist', 'agentsee-ax'), ['--trusted'], { encoding: 'utf8' }));
  assert.equal(typeof out.trusted, 'boolean');
});

test('chat text leaves out unnamed neighbours, "more" markers and a redundant path', () => {
  const button = (over) => ({ role: 'AXButton', enabled: true, frame: { x: 0, y: 0, w: 10, h: 10 }, ...over });
  const flat = ios.axToHierarchy(
    {
      host: 'Device Hub',
      window: { title: 'x' },
      content: { x: 0, y: 0, w: 390, h: 844 },
      nodes: [
        { role: 'AXImage', enabled: true, frame: { x: 0, y: 0, w: 10, h: 10 } },
        button({}),
        button({ id: 'members', label: '1 members' }),
        ...Array.from({ length: 30 }, (_, i) => button({ label: `Row ${i}` })),
      ],
    },
    1170,
    2532,
  );
  const node = flat.nodes.find((n) => n.resourceId === 'members');
  const text = chatText({ hierarchy: flat, screenshot: Buffer.alloc(0), platform: 'ios', capturedAt: 'x' }, [{ node, note: '', sources: [] }]);
  assert.ok(!text.includes(' more'), text);
  assert.ok(!text.includes('path:'), text);
  const tree = text.slice(text.indexOf('(nearby elements only):')).split('\n').slice(1);
  assert.ok(!tree.includes('  Image') && !tree.includes('  Button (clickable)'), text);
  assert.equal(tree.length, 1 + 1 + 12); // root, the pick, the 12 nearest named neighbours
});

test('the panel page script parses', () => {
  // The script lives in a template string, where a wrong escape only fails once the page loads.
  const esbuild = require('esbuild');
  const { outputFiles } = esbuild.buildSync({
    entryPoints: [path.join(__dirname, '..', 'src', 'panel.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    write: false,
    alias: { vscode: path.join(__dirname, 'vscode-stub.js') },
  });
  const m = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(m, m.exports, require);
  const page = m.exports.html({ cspSource: 'x' });
  new Function(/<script[^>]*>([\s\S]*)<\/script>/.exec(page)[1]);
});
