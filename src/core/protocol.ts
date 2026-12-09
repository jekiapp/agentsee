import { label, shortClass, UiNode } from './hierarchy';
import type { Capture } from './context';
import type { SourceRef } from './sourceMap';

/** Messages from the picker page. */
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

/** Everything a host tells the picker page. */
export class PickerMessages {
  constructor(protected post: (msg: unknown) => void) {}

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
