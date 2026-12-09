const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { parseHierarchy } = require('../dist/hierarchy.js');
const ctx = require('../dist/context.js');

const h = parseHierarchy(readFileSync(path.join(__dirname, 'fixtures', 'login.xml'), 'utf8'));
const find = (pred) => h.nodes.find(pred);
const email = find((n) => n.resourceId.endsWith('/email_input'));
const signInLabel = find((n) => n.text === 'Sign in');
const capture = { hierarchy: h, screenshot: Buffer.alloc(0), activity: 'com.example.app/.LoginActivity', device: 'emulator-5554', capturedAt: 'x' };

test('trimmed tree keeps ancestors, siblings and children, and marks picks', () => {
  assert.equal(
    ctx.trimmedTree(h, [email.id, signInLabel.id]),
    [
      'FrameLayout',
      '  LinearLayout#root',
      '    TextView#title "Welcome back"',
      '    EditText#email_input "Email" (clickable, focused)  ◀ [1]',
      '    Button#login_button (clickable)',
      '      TextView "Sign in"  ◀ [2]',
      '    CheckBox "Remember me" (clickable, checked, disabled)',
    ].join('\n'),
  );
});

test('a node picked twice gets both numbers', () => {
  assert.match(ctx.trimmedTree(h, [email.id, email.id]), /◀ \[1\] \[2\]/);
});

test('long sibling lists keep the neighbours of the pick and collapse the rest', () => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    `<node text="Row ${i}" class="android.widget.TextView" enabled="true" bounds="[0,${i * 10}][100,${i * 10 + 10}]" />`).join('');
  const list = parseHierarchy(`<?xml version="1.0"?><hierarchy rotation="0"><node class="android.widget.ListView" enabled="true" bounds="[0,0][100,300]">${rows}</node></hierarchy>`);
  const pick = list.nodes.find((n) => n.text === 'Row 20');
  const out = ctx.trimmedTree(list, [pick.id]).split('\n');
  assert.ok(out.includes('  TextView "Row 20"  ◀ [1]'), 'the pick is always shown');
  assert.deepEqual(out, [
    'ListView',
    ...[14, 15, 16, 17, 18, 19].map((i) => `  TextView "Row ${i}"`),
    '  TextView "Row 20"  ◀ [1]',
    ...[21, 22, 23, 24, 25, 26].map((i) => `  TextView "Row ${i}"`),
  ]);
});

test('chat text numbers picks with notes, sources and paths', () => {
  const text = ctx.chatText(capture, [
    { node: email, note: ' placeholder should say Work email ', sources: [{ file: 'app/res/layout/activity_login.xml', line: 18, kind: 'layout-id', preview: '' }] },
    { node: signInLabel, note: '', sources: [] },
  ]);
  const lines = text.split('\n');
  assert.match(lines[0], /from `com\.example\.app\/\.LoginActivity` on emulator-5554/);
  assert.ok(lines.includes('[1] EditText#email_input "Email" — placeholder should say Work email'));
  assert.ok(lines.includes('    source: app/res/layout/activity_login.xml:18 (layout-id)'));
  assert.ok(lines.includes('[2] TextView "Sign in"'));
  assert.ok(lines.includes('    source: not found in this workspace'));
  assert.ok(lines.includes('    path: FrameLayout › LinearLayout#root › Button#login_button › TextView "Sign in"'));
  assert.ok(lines.includes('    no resource id; nearest named ancestor: Button#login_button'));
  assert.ok(text.includes('Screen hierarchy around the picks (nearby elements only):\nFrameLayout'));
});

test('an area pick lists the elements inside it, with their sources, and marks them in the tree', () => {
  // A drag a little short of the email field's right edge, down to the middle of the password area.
  const area = { x1: 40, y1: 330, x2: 900, y2: 710 };
  const inside = ctx.elementsIn(h, area);
  assert.deepEqual(inside.map((n) => n.resourceId.split('/')[1] ?? n.text), ['email_input', 'login_button', 'Sign in']);

  const text = ctx.chatText(capture, [
    { area, note: 'make this a card', elements: inside.map((node) => ({ node, sources: node.resourceId ? [{ file: 'a.xml', line: 3, kind: 'layout-id' }] : [] })) },
  ]);
  const lines = text.split('\n');
  assert.ok(lines.includes('[1] Selected area — make this a card'), text);
  assert.ok(lines.includes('    [40,330][900,710]'), text);
  assert.ok(lines.includes('    the box has these components:'), text);
  assert.ok(lines.includes('      - EditText#email_input "Email" · source: a.xml:3 (layout-id)'), text);
  assert.ok(lines.includes('      - TextView "Sign in"'), text);
  assert.ok(lines.includes('    inside: FrameLayout › LinearLayout#root'), text);
  assert.match(text, /EditText#email_input "Email".*◀ \[1\]/);
});

test('an empty area says so and sends no tree', () => {
  const text = ctx.chatText(capture, [{ area: { x1: 0, y1: 2000, x2: 100, y2: 2100 }, note: '', elements: [] }]);
  assert.ok(text.includes('    the box has no component with an id or text'), text);
  assert.ok(!text.includes('Screen hierarchy'), text);
});
