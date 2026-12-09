// Builds dev/out/: the real picker panel with a stubbed editor bridge, playing mock cases.
// Run `npm run preview`, then open dev/out/index.html through a local server.
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { cases, screens, size } from './mocks.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dev', 'out');
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);

// The real page and node mapping.
await esbuild.build({
  stdin: { contents: "export { html } from './core/page'; export { panelNodes } from './core/protocol';", resolveDir: path.join(root, 'src'), loader: 'ts' },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: path.join(out, 'panel.cjs'),
  logLevel: 'warning',
});
const { html, panelNodes } = require(path.join(out, 'panel.cjs'));
const { parseHierarchy, idName } = require(path.join(root, 'dist/hierarchy.js'));
const { axToHierarchy } = require(path.join(root, 'dist/ios.js'));

/** iOS mock tree -> the helper's JSON dump. Frames are already in pixels, so the content rect is the screen. */
function toAxDump(tree) {
  const conv = (n) => {
    const f = new Set((n.flags ?? '').split(/\s+/).filter(Boolean));
    return {
      role: n.cls, subrole: n.subrole, id: n.id, label: n.desc, title: n.title, value: n.value,
      enabled: !f.has('disabled'), selected: f.has('selected') || undefined,
      frame: { x: n.b[0], y: n.b[1], w: n.b[2] - n.b[0], h: n.b[3] - n.b[1] },
      children: (n.children ?? []).map(conv),
    };
  };
  return { host: 'Device Hub', window: { title: '' }, content: { x: 0, y: 0, w: size.W, h: size.H }, nodes: (tree.children ?? []).map(conv) };
}

// ---------- mock tree -> uiautomator XML -> the real parser ----------
const attr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function toXml(n, pkg) {
  const f = new Set((n.flags ?? '').split(/\s+/).filter(Boolean));
  const id = n.id ? (n.id.includes(':') || !pkg ? n.id : `${pkg}:id/${n.id}`) : '';
  const a = {
    text: n.text ?? '', 'resource-id': id, class: n.cls, package: 'com.example.shop', 'content-desc': n.desc ?? '',
    checkable: f.has('checkable'), checked: f.has('checked'), clickable: f.has('clickable'), enabled: !f.has('disabled'),
    focusable: f.has('focusable'), focused: f.has('focused'), scrollable: f.has('scrollable'), 'long-clickable': f.has('long-clickable'),
    password: f.has('password'), selected: f.has('selected'), bounds: `[${n.b.join(',').replace(/^(\d+),(\d+),/, '$1,$2][')}]`,
  };
  const attrs = Object.entries(a).map(([k, v]) => `${k}="${attr(v)}"`).join(' ');
  const kids = (n.children ?? []).map((c) => toXml(c, pkg)).join('');
  return kids ? `<node ${attrs}>${kids}</node>` : `<node ${attrs} />`;
}

function mockSources(screen, node, i) {
  if (screen.platform === 'ios') {
    if (node.resourceId) return [{ file: screen.code, line: 20 + (i % 60), kind: 'accessibility-id' }];
    return node.contentDesc ? [{ file: screen.code, line: 14 + (i % 60), kind: 'literal-text' }] : [];
  }
  if (!node.resourceId) {
    return node.text ? [{ file: 'app/src/main/res/values/strings.xml', line: 12 + (i % 40), kind: 'string-resource' }] : [];
  }
  const name = idName(node.resourceId);
  if (screen.compose) return [{ file: screen.compose, line: 30 + (i % 90), kind: 'compose-testTag' }];
  const camel = name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
  return [
    { file: screen.layout, line: 8 + (i % 60), kind: 'layout-id' },
    { file: screen.code, line: 20 + (i % 70), kind: `view-binding` , preview: `binding.${camel}` },
  ];
}

const built = {};
for (const [key, s] of Object.entries(screens)) {
  const pkg = s.compose ? '' : 'com.example.shop';
  const h =
    s.platform === 'ios'
      ? axToHierarchy(toAxDump(s.tree), size.W, size.H)
      : parseHierarchy(`<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">${toXml(s.tree, pkg)}</hierarchy>`);
  built[key] = {
    tree: s.tree,
    activity: s.activity ?? '',
    heading: s.heading ?? '',
    platform: s.platform ?? 'android',
    nodes: panelNodes(h.nodes),
    sources: Object.fromEntries(h.nodes.map((n, i) => [n.id, mockSources(s, n, i)])),
    // Which nodes have an id or text, for answering a dragged area.
    named: h.nodes.filter((n) => n.resourceId || n.text || n.contentDesc).map((n) => n.id),
    // "name" or "name#k" (k-th match, 0-based) -> node id
    ids: h.nodes.reduce((m, n) => {
      if (!n.resourceId) return m;
      const name = idName(n.resourceId);
      const k = (m.__count[name] = (m.__count[name] ?? -1) + 1);
      m[k === 0 ? name : `${name}#${k}`] = n.id;
      return m;
    }, { __count: {} }),
  };
  delete built[key].ids.__count;
}

// ---------- editor themes (a subset of the variables VS Code gives webviews) ----------
const themes = {
  dark: {
    'color-scheme': 'dark', '--vscode-foreground': '#cccccc', '--vscode-descriptionForeground': '#9d9d9d', '--vscode-editor-background': '#1f1f1f',
    '--vscode-sideBar-background': '#181818', '--vscode-editorWidget-background': '#202020', '--vscode-widget-border': '#313131', '--vscode-panel-border': '#2b2b2b',
    '--vscode-button-background': '#0078d4', '--vscode-button-hoverBackground': '#026ec1', '--vscode-button-foreground': '#ffffff',
    '--vscode-button-secondaryBackground': '#313131', '--vscode-button-secondaryForeground': '#cccccc', '--vscode-button-secondaryHoverBackground': '#3c3c3c',
    '--vscode-input-background': '#313131', '--vscode-input-border': '#3c3c3c', '--vscode-input-foreground': '#cccccc', '--vscode-input-placeholderForeground': '#989898',
    '--vscode-dropdown-background': '#313131', '--vscode-dropdown-border': '#3c3c3c', '--vscode-dropdown-foreground': '#cccccc', '--vscode-focusBorder': '#0078d4',
    '--vscode-badge-background': '#616161', '--vscode-badge-foreground': '#f8f8f8', '--vscode-textLink-foreground': '#4daafc', '--vscode-errorForeground': '#f85149',
    '--vscode-toolbar-hoverBackground': 'rgba(90,93,94,.31)', '--vscode-editorHoverWidget-background': '#202020', '--vscode-editorHoverWidget-border': '#454545',
  },
  light: {
    'color-scheme': 'light', '--vscode-foreground': '#3b3b3b', '--vscode-descriptionForeground': '#717171', '--vscode-editor-background': '#ffffff',
    '--vscode-sideBar-background': '#f8f8f8', '--vscode-editorWidget-background': '#ffffff', '--vscode-widget-border': '#e5e5e5', '--vscode-panel-border': '#e5e5e5',
    '--vscode-button-background': '#005fb8', '--vscode-button-hoverBackground': '#0258a8', '--vscode-button-foreground': '#ffffff',
    '--vscode-button-secondaryBackground': '#e5e5e5', '--vscode-button-secondaryForeground': '#3b3b3b', '--vscode-button-secondaryHoverBackground': '#cccccc',
    '--vscode-input-background': '#ffffff', '--vscode-input-border': '#cecece', '--vscode-input-foreground': '#3b3b3b', '--vscode-input-placeholderForeground': '#767676',
    '--vscode-dropdown-background': '#ffffff', '--vscode-dropdown-border': '#cecece', '--vscode-dropdown-foreground': '#3b3b3b', '--vscode-focusBorder': '#005fb8',
    '--vscode-badge-background': '#cccccc', '--vscode-badge-foreground': '#3b3b3b', '--vscode-textLink-foreground': '#005fb8', '--vscode-errorForeground': '#e51400',
    '--vscode-toolbar-hoverBackground': 'rgba(184,184,184,.31)', '--vscode-editorHoverWidget-background': '#f8f8f8', '--vscode-editorHoverWidget-border': '#c8c8c8',
  },
};
const common = { '--vscode-font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', '--vscode-font-size': '13px', '--vscode-editor-font-family': 'Menlo, Monaco, monospace' };

// ---------- the stubbed editor: plays a case, answers the panel's messages ----------
const stub = (data) => `
const DATA = ${JSON.stringify(data)};
const THEMES = ${JSON.stringify(Object.fromEntries(Object.entries(themes).map(([k, v]) => [k, { ...common, ...v }])))};
const q = new URLSearchParams(location.search);
const theme = THEMES[q.get('theme')] ? q.get('theme') : 'dark';
for (const [k, v] of Object.entries(THEMES[theme])) document.documentElement.style.setProperty(k, v);
const kase = DATA.cases.find((c) => c.id === q.get('case')) || DATA.cases[0];
const post = (m, delay = 0) => setTimeout(() => window.postMessage(m, '*'), delay);
window.sent = [];

function paint(screen) {
  const c = document.createElement('canvas');
  c.width = ${size.W}; c.height = ${size.H};
  const x = c.getContext('2d');
  const font = (s, w) => (w || 400) + ' ' + s + 'px Roboto, -apple-system, system-ui, sans-serif';
  const rr = (b, r) => { x.beginPath(); x.roundRect(b[0], b[1], b[2] - b[0], b[3] - b[1], r); };
  const label = (t, b, s, w, col, align) => {
    x.fillStyle = col; x.font = font(s, w); x.textBaseline = 'middle'; x.textAlign = align || 'left';
    const tx = align === 'center' ? (b[0] + b[2]) / 2 : align === 'right' ? b[2] : b[0];
    x.fillText(t, tx, (b[1] + b[3]) / 2);
  };
  (function draw(n) {
    const d = n.draw || {}, b = n.b, t = n.text || '';
    switch (d.k) {
      case 'bg': x.fillStyle = d.c; x.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); break;
      case 'status': {
        x.fillStyle = d.dark ? '#141318' : '#f3edf7'; x.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]);
        label('9:41', [48, 0, 300, 63], 34, 600, d.dark ? '#ecebf2' : '#1d1b20');
        label('▾ ▴ ■', [700, 0, 1032, 63], 28, 400, d.dark ? '#ecebf2' : '#1d1b20', 'right'); break;
      }
      case 'text': label(t || n.desc || '', b, d.size || 42, d.w, d.c || '#1d1b20', d.align); break;
      case 'input': {
        if (d.ios) { rr(b, 28); x.fillStyle = '#e3e3e8'; x.fill(); label('⌕  ' + (d.hint || ''), [b[0] + 36, b[1], b[2], b[3]], 44, 400, '#8e8e93'); break; }
        rr(b, 20); x.lineWidth = d.focus ? 6 : 3; x.strokeStyle = d.focus ? '#6750A4' : '#79747e'; x.stroke();
        label(n.hint || '', [b[0] + 44, b[1], b[2], b[3]], 44, 400, '#79747e'); break;
      }
      case 'checkbox': {
        const s = 54, bx = [b[0] + 8, (b[1] + b[3]) / 2 - s / 2];
        rr([bx[0], bx[1], bx[0] + s, bx[1] + s], 8); x.fillStyle = d.on ? '#6750A4' : 'transparent'; x.fill();
        x.lineWidth = 4; x.strokeStyle = '#6750A4'; x.stroke();
        if (d.on) { x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.moveTo(bx[0] + 12, bx[1] + 28); x.lineTo(bx[0] + 23, bx[1] + 40); x.lineTo(bx[0] + 43, bx[1] + 15); x.stroke(); }
        label(t, [b[0] + 90, b[1], b[2], b[3]], 42, 400, '#1d1b20'); break;
      }
      case 'button': rr(b, (b[3] - b[1]) / 2); x.fillStyle = d.c; x.fill(); break;
      case 'outline': rr(b, (b[3] - b[1]) / 2); x.lineWidth = 3; x.strokeStyle = '#79747e'; x.stroke(); label(t, b, 44, 600, '#6750A4', 'center'); break;
      case 'pill': rr(b, (b[3] - b[1]) / 2); x.fillStyle = d.c; x.fill(); label(t, b, 42, 600, d.tc, 'center'); break;
      case 'circle': {
        x.beginPath(); x.arc((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, (b[2] - b[0]) / 2, 0, Math.PI * 2); x.fillStyle = d.c; x.fill();
        label(d.t, b, (b[2] - b[0]) * 0.45, 700, d.tc || '#fff', 'center'); break;
      }
      case 'fab': rr(b, 48); x.fillStyle = d.c; x.fill(); label(d.t, b, 90, 400, '#381e72', 'center'); break;
      case 'card': rr(b, 36); x.fillStyle = d.c; x.fill(); if (d.t) label(d.t, b, 46, 400, d.tc, 'center'); break;
      case 'toolbar': x.fillStyle = '#f3edf7'; x.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); break;
      case 'icon': label(d.t, b, 60, 400, '#1d1b20', 'center'); break;
      case 'row': x.fillStyle = '#e7e0ec'; x.fillRect(b[0] + 48, b[3] - 2, b[2] - b[0] - 96, 2); break;
      case 'switch': {
        if (d.ios) {
          rr(b, 30); x.fillStyle = d.on ? '#34c759' : '#e9e9eb'; x.fill();
          x.beginPath(); x.arc(d.on ? b[2] - 30 : b[0] + 30, (b[1] + b[3]) / 2, 26, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); break;
        }
        rr(b, 30); x.fillStyle = d.on ? '#6750A4' : '#e7e0ec'; x.fill(); x.lineWidth = 3; x.strokeStyle = d.on ? '#6750A4' : '#79747e'; x.stroke();
        x.beginPath(); x.arc(d.on ? b[2] - 30 : b[0] + 30, (b[1] + b[3]) / 2, d.on ? 22 : 16, 0, Math.PI * 2); x.fillStyle = d.on ? '#fff' : '#79747e'; x.fill(); break;
      }
      case 'nav': {
        if (d.ios) {
          const col = d.on ? '#007aff' : '#8e8e93';
          label('●', [b[0], b[1] + 20, b[2], b[1] + 80], 40, 400, col, 'center');
          label(d.t, [b[0], b[1] + 90, b[2], b[1] + 130], 30, 500, col, 'center'); break;
        }
        if (d.on) { rr([b[0] + 75, b[1] + 25, b[2] - 75, b[1] + 95], 35); x.fillStyle = '#4a4458'; x.fill(); }
        label('●', [b[0], b[1] + 25, b[2], b[1] + 95], 34, 400, d.on ? '#e8def8' : '#938f99', 'center');
        label(d.t, [b[0], b[1] + 110, b[2], b[1] + 160], 32, d.on ? 700 : 400, d.on ? '#ecebf2' : '#938f99', 'center'); break;
      }
    }
    for (const k of n.children || []) draw(k);
  })(screen.tree);
  return c.toDataURL('image/png');
}

function showScreen(screen) {
  post({ type: 'screen', image: paint(screen), activity: screen.activity, heading: screen.heading, time: '10:24:07', nodes: screen.nodes });
  post({ type: 'status', text: screen.nodes.length + ' nodes · 1.8s', kind: 'info' });
}

function play() {
  const screen = kase.screen && DATA.screens[kase.screen];
  if (kase.loading) { post({ type: 'status', text: 'Looking for devices…', kind: 'busy' }); return; }
  post({ type: 'devices', devices: kase.devices, selected: kase.selected });
  if (kase.empty) post({ type: 'empty', title: kase.empty[0], text: kase.empty[1] });
  if (kase.status) post({ type: 'status', text: kase.status[0], kind: kase.status[1] });
  if (!screen) return;
  // First render: the skeleton while the capture runs, then the screen (as the extension does).
  const label = (kase.devices.find((d) => d.serial === kase.selected) || {}).label || 'device';
  post({ type: 'loading', title: 'Capturing ' + label + '…', detail: screen.platform === 'ios' ? 'Reading the screen and accessibility tree…' : 'Reading the screen and UI hierarchy…' });
  post({ type: 'status', text: 'Capturing…', kind: 'busy' });
  if (kase.hold) return;
  const LOAD_MS = 1100;
  setTimeout(() => showScreen(screen), LOAD_MS);
  if (kase.busy) post({ type: 'status', text: kase.busy, kind: 'busy' }, LOAD_MS + 300);
  if (kase.drags) setTimeout(() => {
    // Drag over the overlay with the same mouse events a user's drag makes.
    const ov = document.getElementById('overlay'), img = document.getElementById('shot');
    for (const [b, note] of kase.drags) {
      const s = img.clientWidth / img.naturalWidth, r = ov.getBoundingClientRect();
      const at = (type, x, y) => ov.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: r.left + x * s, clientY: r.top + y * s }));
      at('mousedown', b[0], b[1]); at('mousemove', b[2], b[3]); at('mouseup', b[2], b[3]); at('click', b[2], b[3]);
      const inputs = document.querySelectorAll('#list .note');
      const input = inputs[inputs.length - 1];
      input.value = note; input.dispatchEvent(new Event('input')); input.blur();
    }
  }, LOAD_MS + 400);
  if (kase.picks) setTimeout(() => {
    // Pick by clicking the overlay, exactly as a user would.
    const ov = document.getElementById('overlay'), img = document.getElementById('shot');
    for (const [name, note] of kase.picks) {
      const id = screen.ids[name];
      const b = screen.nodes[id].b, s = img.clientWidth / img.naturalWidth, r = ov.getBoundingClientRect();
      // Click near the node's top-left so a child doesn't win the hit test.
      ov.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + (b[0] + 6) * s, clientY: r.top + (b[1] + 6) * s }));
      const inputs = document.querySelectorAll('#list .note');
      const input = inputs[inputs.length - 1];
      input.value = note; input.dispatchEvent(new Event('input')); input.blur();
    }
  }, LOAD_MS + 400);
}

window.acquireVsCodeApi = () => ({
  postMessage(m) {
    window.sent.push(m);
    parent.postMessage({ agentseePreview: m.type === 'send' ? { ...m } : { type: m.type } }, '*');
    const screen = kase.screen && DATA.screens[kase.screen];
    if (m.type === 'ready') play();
    else if (m.type === 'send') post({ type: 'sent', ok: true }, 600);
    else if (m.type === 'resolve' && screen) post({ type: 'sources', id: m.id, sources: screen.sources[m.id] || [] }, 350);
    else if (m.type === 'resolveArea' && screen) {
      const [x1, y1, x2, y2] = m.region;
      // The same rule as elementsIn in context.ts.
      const inside = screen.named.filter((id) => {
        const b = screen.nodes[id].b, all = (b[2] - b[0]) * (b[3] - b[1]);
        const in_ = Math.max(0, Math.min(b[2], x2) - Math.max(b[0], x1)) * Math.max(0, Math.min(b[3], y2) - Math.max(b[1], y1));
        return all > 0 && in_ >= all * 0.6;
      }).slice(0, 15);
      post({ type: 'area', key: m.key, labels: inside.map((id) => screen.nodes[id].label), sources: inside.flatMap((id) => (screen.sources[id] || []).slice(0, 1)) }, 350);
    }
    else if (m.type === 'device' && screen) {
      // The panel shows its skeleton at once; the extension confirms it and captures.
      const label = (kase.devices.find((d) => d.serial === m.serial) || {}).label || m.serial;
      post({ type: 'loading', title: 'Capturing ' + label + '…', detail: 'Reading the screen and UI hierarchy…' });
      post({ type: 'status', text: 'Capturing…', kind: 'busy' });
      setTimeout(() => showScreen(screen), 1600);
    } else if (m.type === 'recapture' && screen) {
      post({ type: 'status', text: 'Capturing…', kind: 'busy' });
      setTimeout(() => showScreen(screen), 900);
    }
  },
  getState() {}, setState() {},
});
`;

let page = html();
const nonce = /nonce-([A-Za-z0-9]+)/.exec(page)[1];
page = page.replace('<body>', `<body>\n<script nonce="${nonce}">${stub({ screens: built, cases })}</script>`);
writeFileSync(path.join(out, 'panel.html'), page);

// ---------- index: case list, theme and size switches, the panel in an iframe ----------
const index = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><title>AgentSee panel preview</title>
<style>
  body { margin: 0; display: flex; height: 100vh; font: 13px -apple-system, system-ui, sans-serif; background: #111; color: #ddd; }
  nav { width: 230px; flex: none; padding: 14px 10px; border-right: 1px solid #2a2a2a; overflow: auto; }
  nav h1 { font-size: 13px; margin: 0 6px 12px; color: #fff; }
  nav h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #888; margin: 16px 6px 6px; }
  nav a { display: block; padding: 5px 8px; border-radius: 5px; color: #ccc; text-decoration: none; cursor: pointer; }
  nav a:hover { background: #222; } nav a.on { background: #0e4f8b; color: #fff; }
  .seg { display: flex; gap: 4px; margin: 0 6px; } .seg a { flex: 1; text-align: center; border: 1px solid #333; }
  .stage { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  .wrap { flex: 1; display: flex; align-items: center; justify-content: center; overflow: auto; padding: 16px; }
  iframe { border: 1px solid #333; border-radius: 6px; background: #fff; }
  #log { height: 120px; flex: none; overflow: auto; border-top: 1px solid #2a2a2a; padding: 8px 12px; font: 12px Menlo, monospace; color: #9a9a9a; }
  #log img { height: 100px; vertical-align: top; margin-right: 10px; border-radius: 6px; }
</style></head>
<body>
<nav>
  <h1>AgentSee panel preview</h1>
  <h2>Cases</h2>
  ${cases.map((c) => `<a data-case="${c.id}">${c.title}</a>`).join('\n  ')}
  <h2>Theme</h2><div class="seg"><a data-theme="dark">Dark</a><a data-theme="light">Light</a></div>
  <h2>View size</h2><div class="seg"><a data-size="340x760">Side bar</a><a data-size="1180x760">Wide</a><a data-size="900x640">Medium</a></div>
</nav>
<div class="stage"><div class="wrap"><iframe id="f"></iframe></div><div id="log">Messages from the panel appear here. Press Enter or Send to see the annotated image.</div></div>
<script>
  const q = new URLSearchParams(location.search);
  const state = { case: q.get('case') || '${cases[0].id}', theme: q.get('theme') || 'dark', size: q.get('size') || '340x760' };
  function apply() {
    const [w, h] = state.size.split('x');
    const f = document.getElementById('f');
    f.width = w; f.height = h;
    f.src = 'panel.html?case=' + state.case + '&theme=' + state.theme;
    for (const a of document.querySelectorAll('nav a')) a.classList.toggle('on', a.dataset.case === state.case || a.dataset.theme === state.theme || a.dataset.size === state.size);
    history.replaceState(null, '', '?case=' + state.case + '&theme=' + state.theme + '&size=' + state.size);
    document.getElementById('log').textContent = 'Messages from the panel appear here. Press Enter or Send to see the annotated image.';
  }
  for (const a of document.querySelectorAll('nav a')) a.addEventListener('click', () => {
    if (a.dataset.case) state.case = a.dataset.case;
    if (a.dataset.theme) state.theme = a.dataset.theme;
    if (a.dataset.size) state.size = a.dataset.size;
    apply();
  });
  window.addEventListener('message', (ev) => {
    const m = ev.data && ev.data.agentseePreview;
    if (!m) return;
    const log = document.getElementById('log');
    const line = document.createElement('div');
    if (m.type === 'send') {
      line.innerHTML = '<img src="' + m.dataUrl + '">send ' + JSON.stringify(m.picks);
    } else line.textContent = '→ ' + m.type;
    log.prepend(line);
  });
  apply();
</script>
</body></html>`;
writeFileSync(path.join(out, 'index.html'), index);
console.log(`Preview written to ${path.relative(root, out)}/index.html (${cases.length} cases)`);
