import * as vscode from 'vscode';
import { label, shortClass, UiNode } from './hierarchy';
import type { Capture } from './context';
import type { SourceRef } from './sourceMap';

/** Messages from the webview. */
export type FromWebview =
  | { type: 'ready' }
  | { type: 'device'; serial: string }
  | { type: 'recapture' }
  | { type: 'refresh' }
  | { type: 'resolve'; id: number }
  | { type: 'resolveArea'; key: number; region: Region }
  | { type: 'openSource'; file: string; line: number }
  | { type: 'send'; dataUrl: string; picks: ({ id: number; note: string } | { region: Region; note: string })[] };

/** A dragged area in screenshot pixels: [x1, y1, x2, y2]. */
export type Region = [number, number, number, number];

export interface DeviceOption {
  serial: string;
  label: string;
  group: 'Emulators' | 'iOS Simulators' | 'Devices';
  disabled?: string;
}

/** What the webview needs per node. */
export interface PanelNode {
  id: number;
  depth: number;
  b: [number, number, number, number];
  label: string;
  cls: string;
  flags: string;
}

export function panelNodes(nodes: UiNode[]): PanelNode[] {
  return nodes.map((n) => ({
    id: n.id,
    depth: n.depth,
    b: [n.bounds.x1, n.bounds.y1, n.bounds.x2, n.bounds.y2],
    label: label(n),
    cls: shortClass(n.className),
    flags: [n.clickable && 'clickable', n.scrollable && 'scrollable', n.checkable && (n.checked ? 'checked' : 'unchecked'), n.selected && 'selected', !n.enabled && 'disabled']
      .filter(Boolean)
      .join(' · '),
  }));
}

/** The picker, living in the AgentSee side bar tab. */
export class PickerView implements vscode.WebviewViewProvider {
  static readonly id = 'agentsee.picker';
  private view: vscode.WebviewView | undefined;

  constructor(
    private readonly onMessage: (msg: FromWebview) => void,
    private readonly onClosed: () => void,
  ) {}

  /** Called by the editor the first time the tab is shown. */
  resolveWebviewView(view: vscode.WebviewView) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.onDidReceiveMessage(this.onMessage);
    view.onDidDispose(() => {
      this.view = undefined;
      this.onClosed();
    });
    view.webview.html = html(view.webview);
  }

  /** Whether the page has been created; if not, showing the tab creates it and it captures on load. */
  get open(): boolean {
    return this.view !== undefined;
  }

  private post(msg: unknown) {
    void this.view?.webview.postMessage(msg);
  }

  /** The shortcut was pressed while the tab already existed: the page asks for a fresh capture unless it holds picks. */
  shortcut() {
    this.post({ type: 'shortcut' });
  }

  /** Delivery finished. Picks are cleared only if it succeeded. */
  sent(ok: boolean) {
    this.post({ type: 'sent', ok });
  }

  /** Short status in the toolbar. "busy" also dims the screen. */
  status(text: string, kind: 'info' | 'busy' | 'error' = 'info') {
    this.post({ type: 'status', text, kind });
  }

  /** Show the loading skeleton in the screen area, e.g. while the first capture from a device runs. */
  loading(title: string, detail = 'Reading the screen and UI hierarchy…') {
    this.post({ type: 'loading', title, detail });
  }

  /** Replace the screen area with a message, e.g. when no device is connected. `text` may hold simple HTML. */
  empty(title: string, text: string) {
    this.post({ type: 'empty', title, text });
  }

  devices(devices: DeviceOption[], selected: string | undefined) {
    this.post({ type: 'devices', devices, selected });
  }

  showCapture(c: Capture) {
    this.post({
      type: 'screen',
      image: `data:image/png;base64,${c.screenshot.toString('base64')}`,
      activity: c.activity ?? '',
      // iOS has no activity: the header shows the simulator instead.
      heading: c.platform === 'ios' ? c.device ?? 'iOS Simulator' : '',
      time: new Date(c.capturedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      nodes: panelNodes(c.hierarchy.nodes),
    });
  }

  sources(id: number, sources: SourceRef[]) {
    this.post({ type: 'sources', id, sources: sources.map((s) => ({ file: s.file, line: s.line, kind: s.kind })) });
  }

  /** What a dragged area contains. */
  areaInfo(key: number, labels: string[], sources: SourceRef[]) {
    this.post({ type: 'area', key, labels, sources: sources.map((s) => ({ file: s.file, line: s.line, kind: s.kind })) });
  }
}

function nonce() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

const ICON = {
  phone: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4" y="1.5" width="8" height="13" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M7 12.5h2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  refresh: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7m0-7l-7 7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  file: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5l3 3v10H4z M9 1.5v3h3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg>',
  pointer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3l12 7.5-5.2 1.2 3.3 6.3-2.4 1.2-3.3-6.3L6 16z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>',
  plug: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 18.5h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3 9l3 3-3 3M21 9l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

export function html(webview: Pick<vscode.Webview, 'cspSource'>): string {
  const n = nonce();
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: ${webview.cspSource}; style-src 'nonce-${n}'; script-src 'nonce-${n}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AgentSee</title>
<style nonce="${n}">
  :root {
    color-scheme: light dark;
    --pick: #e5484d;
    --pick-soft: rgba(229, 72, 77, .10);
    --hover: #3b8eea;
    --fg: var(--vscode-foreground);
    --muted: var(--vscode-descriptionForeground);
    --border: var(--vscode-widget-border, var(--vscode-panel-border, rgba(128,128,128,.25)));
    --bg: var(--vscode-editor-background);
    --side: var(--vscode-sideBar-background, var(--vscode-editor-background));
    --raised: var(--vscode-editorWidget-background, var(--vscode-editor-background));
    --mono: var(--vscode-editor-font-family, ui-monospace, Menlo, monospace);
    --bar-h: 40px;
  }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; overflow: hidden; font-family: var(--vscode-font-family, system-ui); font-size: var(--vscode-font-size, 13px); color: var(--fg); background: var(--bg); }
  svg { width: 16px; height: 16px; flex: none; }
  button { font: inherit; cursor: pointer; border-radius: 4px; }
  kbd { font-family: inherit; font-size: 11px; padding: 0 4px; border-radius: 3px; border: 1px solid currentColor; opacity: .55; margin-left: 6px; }

  /* toolbar */
  .bar { height: var(--bar-h); display: flex; align-items: center; gap: 10px; padding: 0 12px; border-bottom: 1px solid var(--border); background: var(--side); }
  .device { display: flex; align-items: center; gap: 6px; color: var(--muted); }
  .device select { font: inherit; color: var(--vscode-dropdown-foreground, var(--fg)); background: var(--vscode-dropdown-background, transparent); border: 1px solid var(--vscode-dropdown-border, var(--border)); border-radius: 4px; padding: 3px 6px; max-width: 260px; }
  .icon-btn { display: inline-flex; align-items: center; gap: 5px; padding: 4px 8px; color: var(--fg); background: transparent; border: 1px solid transparent; }
  .icon-btn:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15)); }
  .meta { flex: 1; min-width: 0; display: flex; gap: 8px; align-items: baseline; white-space: nowrap; overflow: hidden; }
  .meta .act { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
  .meta .sub { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; }
  .status { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; white-space: nowrap; max-width: 45%; overflow: hidden; text-overflow: ellipsis; }
  .status.error { color: var(--vscode-errorForeground, #f14c4c); }
  .spinner { width: 12px; height: 12px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: spin .7s linear infinite; flex: none; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* layout */
  main { display: grid; grid-template-columns: minmax(0, 1fr) 320px; height: calc(100vh - var(--bar-h)); }
  .screen-area { container-type: size; min-width: 0; min-height: 0; position: relative; display: flex; align-items: center; justify-content: center; padding: 20px; overflow: auto;
    background-color: var(--bg);
    background-image: radial-gradient(circle, color-mix(in srgb, var(--fg) 12%, transparent) 1px, transparent 1.2px);
    background-size: 18px 18px; }

  /* device frame */
  .frame { position: relative; padding: 9px; border-radius: 34px; background: #0d0d0f; box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 18px 50px rgba(0,0,0,.35); }
  .screen { position: relative; }
  #shot { display: block; max-width: calc(100cqw - 18px); max-height: calc(100cqh - 18px); border-radius: 26px; user-select: none; -webkit-user-drag: none; }
  #overlay { position: absolute; inset: 0; cursor: crosshair; }
  .box { position: absolute; pointer-events: none; border-radius: 3px; }
  #hover { border: 1.5px dashed var(--hover); background: rgba(59,142,234,.12); }
  #drag { border: 2px dashed var(--pick); background: var(--pick-soft); }
  .pick { border: 2px solid var(--pick); background: var(--pick-soft); transition: box-shadow .12s; }
  .pick.hl { box-shadow: 0 0 0 4px rgba(229,72,77,.35); background: rgba(229,72,77,.2); }
  .badge { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 50%; background: var(--pick); color: #fff; font-size: 11px; font-weight: 700; flex: none; box-shadow: 0 0 0 2px #fff; }
  .pick .badge { position: absolute; left: -10px; top: -10px; }
  #tip { position: absolute; pointer-events: none; z-index: 3; padding: 4px 8px; border-radius: 4px; white-space: nowrap; font-size: 11.5px;
    background: var(--vscode-editorHoverWidget-background, #252526); color: var(--vscode-editorHoverWidget-foreground, var(--fg)); border: 1px solid var(--vscode-editorHoverWidget-border, var(--border)); box-shadow: 0 4px 14px rgba(0,0,0,.25); }
  #tip .dim { color: var(--muted); margin-left: 6px; }
  .dimmer { position: absolute; inset: 9px; border-radius: 26px; background: rgba(0,0,0,.35); display: flex; align-items: center; justify-content: center; color: #fff; }
  .dimmer .spinner { width: 28px; height: 28px; border-width: 3px; }

  /* loading skeleton: a phone-shaped placeholder while the first capture from a device runs */
  .skeleton .screen { height: min(100cqh - 18px, (100cqw - 18px) * 2.22, 1000px); aspect-ratio: 9 / 20; border-radius: 26px; overflow: hidden; position: relative;
    background: color-mix(in srgb, var(--fg) 7%, var(--bg)); }
  .skeleton .shimmer { position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, color-mix(in srgb, var(--fg) 9%, transparent) 50%, transparent 70%);
    background-size: 250% 100%; animation: shimmer 1.4s ease-in-out infinite; }
  @keyframes shimmer { from { background-position: 120% 0; } to { background-position: -120% 0; } }
  .skeleton .bones { position: absolute; top: 9%; left: 8%; right: 8%; display: flex; flex-direction: column; gap: 14px; }
  .skeleton .bone { flex: none; height: 22px; border-radius: 6px; background: color-mix(in srgb, var(--fg) 10%, transparent); }
  .skeleton .bone.short { width: 55%; }
  .skeleton .bone.round { width: 64px; height: 64px; border-radius: 50%; align-self: center; margin-bottom: 10px; }
  .skeleton .bone.tall { height: 52px; border-radius: 12px; }
  .skeleton .caption { position: absolute; left: 0; right: 0; bottom: 12%; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; padding: 0 12px; }
  .skeleton .caption .spinner { width: 22px; height: 22px; border-width: 2.5px; color: var(--fg); margin-bottom: 4px; }
  .skeleton .caption b { font-size: 13px; color: var(--fg); }
  .skeleton .caption span { font-size: 12px; color: var(--muted); }

  /* empty and error states */
  .empty { max-width: 360px; text-align: center; color: var(--muted); }
  .empty .glyph { width: 56px; height: 56px; margin: 0 auto 14px; border-radius: 16px; display: flex; align-items: center; justify-content: center; background: var(--raised); border: 1px solid var(--border); color: var(--fg); }
  .empty .glyph svg { width: 28px; height: 28px; }
  .empty h3 { margin: 0 0 6px; font-size: 14px; color: var(--fg); }
  .empty p { margin: 0 0 14px; line-height: 1.5; }
  .empty code { font-family: var(--mono); font-size: 12px; }
  .empty .spinner { width: 26px; height: 26px; border-width: 3px; margin: 0 auto 14px; }

  /* side panel */
  aside { display: flex; flex-direction: column; min-height: 0; border-left: 1px solid var(--border); background: var(--side); }
  .side-head { display: flex; align-items: center; gap: 8px; padding: 12px 14px 8px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
  .count { min-width: 18px; padding: 0 6px; height: 18px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; background: var(--vscode-badge-background, #4d4d4d); color: var(--vscode-badge-foreground, #fff); font-size: 11px; letter-spacing: 0; }
  .list { flex: 1; min-height: 0; overflow: auto; padding: 0 10px 10px; display: flex; flex-direction: column; gap: 8px; }
  .placeholder { margin: 6px 4px; padding: 22px 16px; border: 1px dashed var(--border); border-radius: 8px; text-align: center; color: var(--muted); line-height: 1.5; }
  .placeholder svg { width: 24px; height: 24px; display: block; margin: 0 auto 8px; opacity: .8; }
  .list > * { flex: none; }
  .card { border: 1px solid var(--border); border-radius: 8px; padding: 9px 10px; background: var(--raised); transition: border-color .12s; }
  .card:hover, .card.hl { border-color: color-mix(in srgb, var(--pick) 70%, transparent); }
  .card .row { display: flex; gap: 9px; align-items: flex-start; }
  .card .badge { margin-top: 1px; box-shadow: none; }
  .titles { flex: 1; min-width: 0; }
  .name { font-family: var(--mono); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { color: var(--muted); font-size: 11.5px; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .x { padding: 2px; display: inline-flex; color: var(--muted); background: none; border: none; }
  .x:hover { color: var(--fg); background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,.15)); }
  .note { width: 100%; margin-top: 8px; font: inherit; font-size: 12.5px; color: var(--vscode-input-foreground, var(--fg)); background: var(--vscode-input-background, transparent); border: 1px solid var(--vscode-input-border, var(--border)); border-radius: 4px; padding: 5px 7px; }
  .note:focus { outline: 1px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
  .note::placeholder { color: var(--vscode-input-placeholderForeground, var(--muted)); }
  .src { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 7px; font-size: 11.5px; color: var(--muted); }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px 2px 5px; border-radius: 10px; border: 1px solid var(--border); color: var(--vscode-textLink-foreground, #3794ff); background: none; font-size: 11.5px; max-width: 100%; }
  .chip svg { width: 12px; height: 12px; }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip:hover { border-color: currentColor; }
  .foot { padding: 10px; border-top: 1px solid var(--border); display: flex; gap: 8px; }
  .primary { flex: 1; display: inline-flex; align-items: center; justify-content: center; padding: 7px 10px; border: none; color: var(--vscode-button-foreground, #fff); background: var(--vscode-button-background, #0e639c); font-weight: 600; }
  .primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, #1177bb); }
  .primary:disabled { opacity: .45; cursor: default; }
  .secondary { padding: 7px 10px; border: none; color: var(--vscode-button-secondaryForeground, var(--fg)); background: var(--vscode-button-secondaryBackground, rgba(128,128,128,.2)); }
  .secondary:disabled { opacity: .45; cursor: default; }
  .secondary:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,.3)); }
  /* narrow, as in the side bar: the screen on top, the picks below it */
  @media (max-width: 640px) {
    body { display: flex; flex-direction: column; }
    .bar { height: auto; flex: none; flex-wrap: wrap; gap: 4px 8px; padding: 6px 8px; }
    .device { flex: 1; min-width: 0; }
    .device select { width: 100%; max-width: none; }
    .meta { order: 3; flex-basis: 100%; }
    .meta:has(.act:empty) { display: none; }
    .status { order: 4; flex-basis: 100%; max-width: 100%; }
    .status:empty { display: none; }
    main { flex: 1; min-height: 0; height: auto; grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) var(--picks-h); }
    .screen-area { padding: 10px; }
    /* a fixed height, so the screenshot doesn't resize as picks are added; the list scrolls */
    :root { --picks-h: clamp(200px, 36vh, 300px); }
    aside { border-left: none; border-top: 1px solid var(--border); overflow: hidden; }
    .side-head { padding: 8px 12px 6px; }
    .placeholder { margin: 0 4px; padding: 10px; }
    .placeholder svg { display: none; }
    .foot { padding: 8px; }
  }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<header class="bar">
  <label class="device" title="Device or emulator">${ICON.phone}<select id="device"><option>Looking for devices…</option></select></label>
  <button id="recapture" class="icon-btn" title="Capture the screen again (clears the picks)">${ICON.refresh}Recapture</button>
  <div class="meta"><span class="act" id="act"></span><span class="sub" id="actSub"></span></div>
  <div class="status" id="status"></div>
</header>
<main>
  <section class="screen-area" id="area">
    <div class="empty" id="empty">
      <div class="spinner" id="emptySpin"></div>
      <div class="glyph" id="emptyGlyph" hidden>${ICON.plug}</div>
      <h3 id="emptyTitle">Looking for devices…</h3>
      <p id="emptyText"></p>
    </div>
    <div class="frame skeleton" id="skeleton" hidden>
      <div class="screen">
        <div class="bones"><div class="bone round"></div><div class="bone short"></div><div class="bone"></div><div class="bone tall"></div><div class="bone tall"></div><div class="bone"></div></div>
        <div class="shimmer"></div>
        <div class="caption"><div class="spinner"></div><b id="loadTitle">Capturing…</b><span id="loadDetail"></span><span id="loadTime"></span></div>
      </div>
    </div>
    <div class="frame" id="stage" hidden>
      <div class="screen">
        <img id="shot" alt="Device screenshot">
        <div id="overlay"><div id="hover" class="box" hidden></div><div id="drag" class="box" hidden></div><div id="picks"></div><div id="tip" hidden></div></div>
      </div>
      <div class="dimmer" id="busy" hidden><div class="spinner"></div></div>
    </div>
  </section>
  <aside>
    <div class="side-head">Picks <span class="count" id="count">0</span></div>
    <div class="list" id="list"></div>
    <div class="foot">
      <button id="send" class="primary" disabled><span id="sendLabel">Send to chat</span><kbd>↵</kbd></button>
      <button id="clear" class="secondary" disabled>Clear<kbd>Esc</kbd></button>
    </div>
  </aside>
</main>
<script nonce="${n}">
  const vscode = acquireVsCodeApi();
  const $ = (id) => document.getElementById(id);
  const ICON_FILE = ${JSON.stringify(ICON.file)};
  const ICON_X = ${JSON.stringify(ICON.x)};
  const ICON_POINTER = ${JSON.stringify(ICON.pointer)};
  let nodes = [];
  let picks = []; // { id, note, sources } or, for a dragged area, { key, region, labels, note, sources }
  let nextKey = 0;
  let sending = false;
  const boundsOf = (p) => p.region || nodes[p.id].b;
  let hasScreen = false;

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const size = (b) => (b[2] - b[0]) + '×' + (b[3] - b[1]);

  // Same rule as hierarchy.ts: smallest area under the point, then deepest.
  function hit(x, y) {
    let best = null;
    for (const n of nodes) {
      const b = n.b;
      if (area(b) === 0 || x < b[0] || x >= b[2] || y < b[1] || y >= b[3]) continue;
      if (!best || area(b) < area(best.b) || (area(b) === area(best.b) && n.depth > best.depth)) best = n;
    }
    return best;
  }
  const scale = () => { const img = $('shot'); return img.naturalWidth ? img.clientWidth / img.naturalWidth : 1; };
  function place(el, b) {
    const s = scale();
    el.style.left = b[0] * s + 'px';
    el.style.top = b[1] * s + 'px';
    el.style.width = (b[2] - b[0]) * s + 'px';
    el.style.height = (b[3] - b[1]) * s + 'px';
    el.hidden = false;
  }
  function toDevice(ev) {
    const r = $('overlay').getBoundingClientRect();
    const s = scale();
    return [(ev.clientX - r.left) / s, (ev.clientY - r.top) / s];
  }

  // ---- screen area states: empty/error message, loading skeleton, or the screenshot ----
  let loadTimer = null;
  let loading = false;
  function stopLoading() {
    loading = false;
    clearInterval(loadTimer);
    $('skeleton').hidden = true;
  }
  function showLoading(title, detail) {
    hasScreen = false;
    picks = [];
    endDrag();
    renderPicks();
    $('stage').hidden = true;
    $('empty').hidden = true;
    $('skeleton').hidden = false;
    $('loadTitle').textContent = title;
    $('loadDetail').textContent = detail || '';
    $('act').textContent = '';
    $('actSub').textContent = '';
    if (!loading) {
      const started = Date.now();
      clearInterval(loadTimer);
      $('loadTime').textContent = '';
      loadTimer = setInterval(() => { $('loadTime').textContent = ((Date.now() - started) / 1000).toFixed(1) + 's'; }, 100);
    }
    loading = true;
  }
  function showEmpty(title, text, spinning) {
    hasScreen = false;
    stopLoading();
    $('stage').hidden = true;
    $('empty').hidden = false;
    $('emptySpin').hidden = !spinning;
    $('emptyGlyph').hidden = !!spinning;
    $('emptyTitle').textContent = title;
    $('emptyText').innerHTML = text || '';
  }

  // ---- picks ----
  function srcHtml(p) {
    if (p.sources === undefined) return '<span>Finding source…</span>';
    if (!p.sources.length) return '<span>No source found in this workspace</span>';
    return p.sources.slice(0, 3).map((s) =>
      '<button class="chip" data-file="' + esc(s.file) + '" data-line="' + s.line + '" title="' + esc(s.file + ':' + s.line + ' (' + s.kind + ')') + '">' +
      ICON_FILE + '<span>' + esc(s.file.split('/').pop() + ':' + s.line) + '</span></button>').join('');
  }
  function bindLinks(card) {
    for (const a of card.querySelectorAll('[data-file]')) {
      a.addEventListener('click', () => vscode.postMessage({ type: 'openSource', file: a.dataset.file, line: +a.dataset.line }));
    }
  }
  function highlight(i, on) {
    $('picks').children[i]?.classList.toggle('hl', on);
    $('list').querySelector('.card[data-i="' + i + '"]')?.classList.toggle('hl', on);
  }
  function titles(p) {
    if (!p.region) {
      const n = nodes[p.id];
      return { name: n.label, sub: [n.cls, size(n.b), n.flags].filter(Boolean).join(' · '), hint: n.label };
    }
    const count = !p.labels ? '…' : p.labels.length === 1 ? '1 element' : p.labels.length + ' elements';
    return { name: 'Selected area', sub: size(p.region) + ' · ' + count, hint: (p.labels || []).join('\\n') };
  }
  function renderPicks(focusIndex) {
    $('picks').innerHTML = '';
    picks.forEach((p, i) => {
      const box = document.createElement('div');
      box.className = 'box pick';
      box.innerHTML = '<span class="badge">' + (i + 1) + '</span>';
      $('picks').appendChild(box);
      place(box, boundsOf(p));
    });
    if (!picks.length) {
      $('list').innerHTML = '<div class="placeholder">' + ICON_POINTER + 'Click a component on the screen to pick it,<br>or drag to select an area.</div>';
    } else {
      $('list').innerHTML = picks.map((p, i) => {
        const t = titles(p);
        return '<div class="card" data-i="' + i + '"><div class="row"><span class="badge">' + (i + 1) + '</span>' +
          '<div class="titles"><div class="name" title="' + esc(t.hint) + '">' + esc(t.name) + '</div>' +
          '<div class="sub" title="' + esc(t.hint) + '">' + esc(t.sub) + '</div></div>' +
          '<button class="x" title="Remove">' + ICON_X + '</button></div>' +
          '<input class="note" placeholder="Add a note (optional)" value="' + esc(p.note) + '">' +
          '<div class="src">' + srcHtml(p) + '</div></div>';
      }).join('');
    }
    for (const card of $('list').querySelectorAll('.card')) {
      const i = +card.dataset.i;
      card.querySelector('.x').addEventListener('click', () => removePick(i));
      card.addEventListener('mouseenter', () => highlight(i, true));
      card.addEventListener('mouseleave', () => highlight(i, false));
      const input = card.querySelector('input');
      input.addEventListener('input', () => { picks[i].note = input.value; });
      // Enter sends (handled on the document); Esc only leaves the note.
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); input.blur(); }
      });
      bindLinks(card);
    }
    if (focusIndex !== undefined) $('list').querySelectorAll('input')[focusIndex]?.focus();
    $('count').textContent = picks.length;
    $('clear').disabled = picks.length === 0;
    $('send').disabled = sending || picks.length === 0;
    $('sendLabel').textContent = picks.length > 1 ? 'Send ' + picks.length + ' picks to chat' : 'Send to chat';
  }
  function addPick(pick) {
    picks.push({ ...pick, note: '', sources: undefined });
    vscode.postMessage(pick.region ? { type: 'resolveArea', key: pick.key, region: pick.region } : { type: 'resolve', id: pick.id });
    renderPicks(picks.length - 1);
    $('list').lastElementChild?.scrollIntoView({ block: 'nearest' });
  }
  function removePick(i) {
    picks.splice(i, 1);
    renderPicks();
  }

  // ---- dragging an area ----
  const DRAG_PX = 5; // movement before a press counts as a drag rather than a click
  let drag = null; // { x, y, from: [device x, y], region }
  let dragged = false; // swallow the click that follows a drag
  function endDrag() {
    drag = null;
    $('drag').hidden = true;
  }
  $('overlay').addEventListener('mousedown', (ev) => {
    dragged = false;
    if (ev.button !== 0) return;
    ev.preventDefault(); // no image drag or text selection
    drag = { x: ev.clientX, y: ev.clientY, from: toDevice(ev), region: null };
  });
  window.addEventListener('mousemove', (ev) => {
    if (!drag) return;
    if (!drag.region && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < DRAG_PX) return;
    const img = $('shot');
    const to = toDevice(ev);
    const x = (v) => Math.round(Math.min(Math.max(v, 0), img.naturalWidth));
    const y = (v) => Math.round(Math.min(Math.max(v, 0), img.naturalHeight));
    drag.region = [x(Math.min(drag.from[0], to[0])), y(Math.min(drag.from[1], to[1])), x(Math.max(drag.from[0], to[0])), y(Math.max(drag.from[1], to[1]))];
    $('hover').hidden = true;
    $('tip').hidden = true;
    place($('drag'), drag.region);
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const r = drag.region;
    endDrag();
    if (!r) return; // a plain click
    dragged = true;
    // A sliver is a slipped click, not an area.
    if ((r[2] - r[0]) * scale() >= DRAG_PX && (r[3] - r[1]) * scale() >= DRAG_PX) addPick({ key: ++nextKey, region: r });
  });

  $('overlay').addEventListener('mousemove', (ev) => {
    if (drag?.region) return;
    const n = hit(...toDevice(ev));
    if (!n) { $('hover').hidden = true; $('tip').hidden = true; return; }
    place($('hover'), n.b);
    const tip = $('tip');
    tip.innerHTML = esc(n.label) + '<span class="dim">' + size(n.b) + '</span>';
    tip.hidden = false;
    const r = $('overlay').getBoundingClientRect();
    const x = ev.clientX - r.left + 14;
    const y = ev.clientY - r.top + 16;
    tip.style.left = Math.max(0, Math.min(x, r.width - tip.offsetWidth)) + 'px';
    tip.style.top = (y + tip.offsetHeight > r.height ? y - tip.offsetHeight - 26 : y) + 'px';
  });
  $('overlay').addEventListener('mouseleave', () => { $('hover').hidden = true; $('tip').hidden = true; });
  $('overlay').addEventListener('click', (ev) => {
    if (dragged) { dragged = false; return; }
    const n = hit(...toDevice(ev));
    if (!n) return;
    const i = picks.findIndex((p) => p.id === n.id);
    if (i === -1) addPick({ id: n.id }); else removePick(i);
  });
  // The screenshot rescales when the view or the pick list changes size. Only move the boxes:
  // rebuilding the cards would take the focus out of a note being typed.
  new ResizeObserver(() => {
    if (hasScreen) picks.forEach((p, i) => { const box = $('picks').children[i]; if (box) place(box, boundsOf(p)); });
  }).observe($('shot'));

  // ---- the annotated image: screenshot + red boxes + numbered badges, at full resolution ----
  function annotated() {
    const img = $('shot');
    const w = img.naturalWidth, h = img.naturalHeight;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const line = Math.max(3, Math.round(w / 270));
    const r = Math.max(14, Math.round(w / 45));
    ctx.lineJoin = 'round';
    picks.forEach((p) => {
      const b = boundsOf(p);
      ctx.strokeStyle = '#e5484d';
      ctx.lineWidth = line;
      ctx.strokeRect(b[0] + line / 2, b[1] + line / 2, b[2] - b[0] - line, b[3] - b[1] - line);
    });
    // Badges last so they sit on top of every box.
    picks.forEach((p, i) => {
      const b = boundsOf(p);
      const cx = Math.min(Math.max(b[0], r), w - r), cy = Math.min(Math.max(b[1], r), h - r);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#e5484d';
      ctx.fill();
      ctx.lineWidth = Math.max(2, line / 1.5);
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '600 ' + Math.round(r * 1.1) + 'px -apple-system, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), cx, cy + 1);
    });
    return c.toDataURL('image/png');
  }

  function send() {
    if (sending || !picks.length || !hasScreen) return;
    sending = true;
    $('send').disabled = true;
    vscode.postMessage({ type: 'send', dataUrl: annotated(), picks: picks.map((p) => (p.region ? { region: p.region, note: p.note } : { id: p.id, note: p.note })) });
  }
  $('send').addEventListener('click', send);
  const clearPicks = () => { picks = []; renderPicks(); };
  $('clear').addEventListener('click', clearPicks);
  $('recapture').addEventListener('click', () => vscode.postMessage({ type: 'recapture' }));
  $('device').addEventListener('change', () => {
    const sel = $('device');
    showLoading('Capturing ' + (sel.selectedOptions[0]?.textContent || 'device') + '…', 'Reading the screen and UI hierarchy…');
    vscode.postMessage({ type: 'device', serial: sel.value });
  });
  document.addEventListener('keydown', (ev) => {
    // Enter sends from anywhere, including a note field or a focused button. Not from the device dropdown.
    if (ev.target instanceof HTMLSelectElement || ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); send(); }
    else if (ev.key === 'Escape') {
      ev.preventDefault();
      // Esc during a drag only drops the drag.
      if (drag) { dragged = true; endDrag(); } else clearPicks();
    }
  });

  window.addEventListener('message', (ev) => {
    const m = ev.data;
    if (m.type === 'status') {
      const st = $('status');
      st.className = 'status ' + m.kind;
      st.innerHTML = (m.kind === 'busy' ? '<span class="spinner"></span>' : '') + '<span>' + esc(m.text) + '</span>';
      st.title = m.text;
      $('busy').hidden = !(m.kind === 'busy' && hasScreen);
      // Without a screen, a busy status shows as a spinner, and an error replaces the spinner,
      // but never a specific message (no device, adb missing) that is already showing.
      const spinning = loading || (!$('empty').hidden && !$('emptySpin').hidden);
      if (m.kind === 'busy' && !hasScreen && !loading) showEmpty(m.text, '', true);
      if (m.kind === 'error' && !hasScreen && spinning) showEmpty("Couldn't capture the screen", esc(m.text), false);
    } else if (m.type === 'sent') {
      sending = false;
      if (m.ok) picks = [];
      renderPicks();
    } else if (m.type === 'shortcut') {
      // Unsent picks are kept; otherwise show what's on the device now.
      if (!picks.length) vscode.postMessage({ type: 'refresh' });
    } else if (m.type === 'loading') {
      showLoading(m.title, m.detail);
    } else if (m.type === 'empty') {
      showEmpty(m.title, m.text, false);
    } else if (m.type === 'devices') {
      const sel = $('device');
      sel.innerHTML = '';
      if (!m.selected) {
        const o = document.createElement('option');
        o.value = '';
        o.textContent = m.devices.length ? 'No usable device' : 'No devices';
        o.disabled = true;
        o.selected = true;
        sel.appendChild(o);
      }
      for (const group of ['Emulators', 'iOS Simulators', 'Devices']) {
        const list = m.devices.filter((d) => d.group === group);
        if (!list.length) continue;
        const og = document.createElement('optgroup');
        og.label = group;
        for (const d of list) {
          const o = document.createElement('option');
          o.value = d.serial;
          o.textContent = d.disabled ? d.label + ' (' + d.disabled.split(':')[0] + ')' : d.label;
          o.disabled = !!d.disabled;
          og.appendChild(o);
        }
        sel.appendChild(og);
      }
      sel.value = m.selected || '';
    } else if (m.type === 'screen') {
      nodes = m.nodes;
      picks = [];
      const act = m.activity || '';
      const slash = act.indexOf('/');
      const cls = act.slice(slash + 1);
      $('act').textContent = m.heading || cls.slice(cls.lastIndexOf('.') + 1) || 'Unknown screen';
      $('actSub').textContent = [m.heading ? 'accessibility tree' : slash > 0 ? act.slice(0, slash) : '', m.time].filter(Boolean).join(' · ');
      $('act').parentElement.title = m.heading || act;
      const img = $('shot');
      img.onload = () => {
        hasScreen = true;
        stopLoading();
        $('empty').hidden = true;
        $('stage').hidden = false;
        $('busy').hidden = true;
        renderPicks();
      };
      img.src = m.image;
    } else if (m.type === 'sources' || m.type === 'area') {
      // Update only these lines of the card, so a note being typed isn't disturbed.
      picks.forEach((p, i) => {
        if (m.type === 'area' ? p.key !== m.key : p.region || p.id !== m.id) return;
        p.sources = m.sources;
        if (m.type === 'area') p.labels = m.labels;
        const card = $('list').querySelector('.card[data-i="' + i + '"]');
        if (!card) return;
        const t = titles(p);
        card.querySelector('.sub').textContent = t.sub;
        card.querySelector('.sub').title = t.hint;
        card.querySelector('.name').title = t.hint;
        card.querySelector('.src').innerHTML = srcHtml(p);
        bindLinks(card);
      });
    }
  });
  renderPicks();
  vscode.postMessage({ type: 'ready' });
</script>
</body>
</html>`;
}
