const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const h = require('../dist/hierarchy.js');

const xml = readFileSync(path.join(__dirname, 'fixtures', 'login.xml'), 'utf8');
const screen = h.parseHierarchy(xml);
const byId = (name) => screen.nodes.find((n) => n.resourceId.endsWith(`:id/${name}`));

test('parses every node with tree links and attributes', () => {
  assert.equal(screen.rotation, 0);
  assert.equal(screen.nodes.length, 8);
  const button = byId('login_button');
  assert.equal(button.className, 'android.widget.Button');
  assert.deepEqual(button.bounds, { x1: 48, y1: 560, x2: 1032, y2: 700 });
  assert.equal(button.clickable, true);
  assert.equal(screen.nodes[button.parentId].resourceId, 'com.example.app:id/root');
  assert.equal(button.childIds.length, 1);
  const checkbox = screen.nodes.find((n) => n.text === 'Remember me');
  assert.equal(checkbox.checked, true);
  assert.equal(checkbox.enabled, false);
});

test('hit test picks the smallest node under the point', () => {
  assert.equal(h.hitTest(screen, 500, 630).text, 'Sign in'); // label inside the button
  assert.equal(h.hitTest(screen, 100, 630).resourceId, 'com.example.app:id/login_button'); // button padding
  assert.equal(h.hitTest(screen, 500, 400).contentDesc, 'Email');
  assert.equal(h.hitTest(screen, 500, 1500).resourceId, 'com.example.app:id/root');
  assert.equal(h.hitTest(screen, 2000, 3000), undefined);
});

test('zero-size nodes are never hit', () => {
  assert.ok(h.nodesAt(screen, 0, 0).every((n) => n.className !== 'android.view.View'));
});

test('nodesAt returns innermost first, then ancestors', () => {
  const stack = h.nodesAt(screen, 500, 630).map(h.label);
  assert.deepEqual(stack, ['TextView "Sign in"', 'Button#login_button', 'LinearLayout#root', 'FrameLayout']);
});

test('labels, ancestry and nearest identified ancestor', () => {
  const label = h.hitTest(screen, 500, 630);
  assert.deepEqual(h.ancestry(screen, label).map(h.label), ['FrameLayout', 'LinearLayout#root', 'Button#login_button', 'TextView "Sign in"']);
  assert.equal(h.nearestIdentified(screen, label).resourceId, 'com.example.app:id/login_button');
  assert.equal(h.idName('com.example.app:id/login_button'), 'login_button');
  assert.equal(h.idName('compose_tag'), 'compose_tag');
  assert.equal(h.shortClass('android.widget.Button'), 'Button');
});

test('outline is indented and flags state', () => {
  const out = h.outline(screen).split('\n');
  assert.equal(out[0], 'FrameLayout [0,0][1080,2400]');
  assert.ok(out.includes('    Button#login_button [48,560][1032,700] (clickable)'));
  assert.ok(out.some((l) => l.includes('CheckBox "Remember me"') && l.includes('checked,disabled')));
});

test('rejects non-hierarchy XML', () => {
  assert.throws(() => h.parseHierarchy('<?xml version="1.0"?><foo/>'), /hierarchy/);
});

test('parseBounds handles bad input', () => {
  assert.deepEqual(h.parseBounds('[1,2][3,4]'), { x1: 1, y1: 2, x2: 3, y2: 4 });
  assert.deepEqual(h.parseBounds('garbage'), { x1: 0, y1: 0, x2: 0, y2: 0 });
});
