import { execFile } from 'node:child_process';
import { chmodSync, promises as fs, statSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Device } from './adb';
import type { Bounds, Hierarchy, UiNode } from './hierarchy';

/** Serials of iOS Simulators carry this prefix, so they never clash with adb serials. */
export const IOS_PREFIX = 'ios:';

export const isIos = (serial: string | undefined) => !!serial?.startsWith(IOS_PREFIX);
export const udidOf = (serial: string) => serial.slice(IOS_PREFIX.length);

/** A failure the panel explains with a specific message, e.g. Device Hub not showing the simulator. */
export class IosError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function exec(file: string, args: string[], timeout = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout }, (err, stdout, stderr) => {
      // The helper reports its own errors as JSON on stdout with exit code 2.
      if (err && !stdout) reject(new Error(`${path.basename(file)} ${args.join(' ')} failed: ${(stderr || err.message).trim()}`));
      else resolve(stdout);
    });
  });
}

// ---- simulators ----

interface SimctlDevice {
  udid: string;
  name: string;
  state: string;
}

/** "com.apple.CoreSimulator.SimRuntime.iOS-26-5" -> "iOS 26.5". */
export function runtimeName(id: string): string {
  const m = /SimRuntime\.([A-Za-z]+)-([\d-]+)$/.exec(id);
  return m ? `${m[1]} ${m[2].replace(/-/g, '.')}` : id;
}

/** Booted simulators from `simctl list devices booted -j`. */
export function parseSimulators(json: string): Device[] {
  const data = JSON.parse(json) as { devices?: Record<string, SimctlDevice[]> };
  const out: Device[] = [];
  for (const [runtime, list] of Object.entries(data.devices ?? {})) {
    for (const d of list) {
      if (d.state !== 'Booted') continue;
      out.push({ serial: IOS_PREFIX + d.udid, label: `${d.name} (${runtimeName(runtime)})`, name: d.name, emulator: true, platform: 'ios' });
    }
  }
  return out;
}

export async function listSimulators(): Promise<Device[]> {
  if (process.platform !== 'darwin') return [];
  try {
    return parseSimulators(await exec('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'], 15_000));
  } catch {
    return []; // no Xcode: simply no simulators
  }
}

// ---- screenshot ----

export async function simScreenshot(udid: string): Promise<Buffer> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'agentsee-sim-'));
  const file = path.join(dir, 'screen.png');
  try {
    await exec('xcrun', ['simctl', 'io', udid, 'screenshot', '--type=png', file], 30_000);
    return await fs.readFile(file);
  } finally {
    void fs.rm(dir, { recursive: true, force: true });
  }
}

/** Width and height of a PNG, from its IHDR chunk. */
export function pngSize(png: Buffer): { width: number; height: number } {
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47) throw new Error('Not a PNG');
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

// ---- accessibility tree ----

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AxNode {
  role: string;
  subrole?: string;
  id?: string;
  label?: string;
  title?: string;
  value?: string;
  hint?: string;
  enabled?: boolean;
  focused?: boolean;
  selected?: boolean;
  frame?: Rect;
  children?: AxNode[];
}

export interface AxDump {
  host: string;
  window: { title: string };
  /** The simulator screen inside the window, in Mac screen points. */
  content: Rect;
  nodes: AxNode[];
}

/** Run the helper that reads the simulator screen's accessibility tree from Device Hub. */
export async function dumpAccessibility(helper: string, simulatorName: string): Promise<AxDump> {
  try {
    if (!(statSync(helper).mode & 0o111)) chmodSync(helper, 0o755); // VSIX unpacking can drop the exec bit
  } catch {
    throw new IosError('no-helper', 'The iOS helper is missing from this build of AgentSee.');
  }
  const out = await exec(helper, [simulatorName]);
  let data: AxDump & { error?: string; code?: string };
  try {
    data = JSON.parse(out);
  } catch {
    throw new Error(`Unexpected output from the iOS helper: ${out.slice(0, 200)}`);
  }
  if (data.error) throw new IosError(data.code ?? 'error', data.error);
  return data;
}

const ROLE_CLASS: Record<string, string> = {
  AXStaticText: 'Text',
  AXTextField: 'TextField',
  AXTextArea: 'TextView',
  AXSecureTextField: 'SecureTextField',
  AXCheckBox: 'Toggle',
  AXRadioButton: 'RadioButton',
  AXPopUpButton: 'PopUpButton',
  AXSlider: 'Slider',
  AXScrollArea: 'ScrollView',
  AXHeading: 'Heading',
};

const CLICKABLE = new Set(['AXButton', 'AXLink', 'AXCheckBox', 'AXRadioButton', 'AXPopUpButton', 'AXMenuButton', 'AXCell', 'AXTab', 'AXIncrementor']);
const TEXT_INPUT = new Set(['AXTextField', 'AXTextArea', 'AXSecureTextField', 'AXSearchField', 'AXComboBox']);

/** "AXButton" -> "Button", with a few friendlier names, e.g. AXStaticText -> Text. */
export function roleClass(n: AxNode): string {
  if (n.subrole === 'AXSwitch') return 'Switch';
  if (n.subrole === 'AXSecureTextField') return 'SecureTextField';
  if (n.subrole === 'AXSearchField') return 'SearchField';
  return ROLE_CLASS[n.role] ?? (n.role.replace(/^AX/, '') || 'Element');
}

/**
 * Convert the helper's dump to the same hierarchy shape as Android's, with bounds in screenshot
 * pixels. The tree gets a full-screen root, as Android's window root, so picks always have a path.
 */
export function axToHierarchy(dump: AxDump, pxWidth: number, pxHeight: number, app = ''): Hierarchy {
  const c = dump.content;
  const sx = pxWidth / c.w;
  const sy = pxHeight / c.h;
  const toBounds = (f: Rect | undefined): Bounds => {
    if (!f) return { x1: 0, y1: 0, x2: 0, y2: 0 };
    const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
    return {
      x1: clamp((f.x - c.x) * sx, pxWidth),
      y1: clamp((f.y - c.y) * sy, pxHeight),
      x2: clamp((f.x + f.w - c.x) * sx, pxWidth),
      y2: clamp((f.y + f.h - c.y) * sy, pxHeight),
    };
  };

  const nodes: UiNode[] = [];
  const add = (n: Partial<UiNode> & { className: string; bounds: Bounds }, parentId: number | null, depth: number): UiNode => {
    const node: UiNode = {
      id: nodes.length,
      parentId,
      depth,
      childIds: [],
      packageName: app,
      resourceId: '',
      text: '',
      contentDesc: '',
      clickable: false,
      longClickable: false,
      scrollable: false,
      focusable: false,
      focused: false,
      enabled: true,
      checkable: false,
      checked: false,
      selected: false,
      password: false,
      ...n,
    };
    nodes.push(node);
    if (parentId !== null) nodes[parentId].childIds.push(node.id);
    return node;
  };

  const root = add({ className: 'Screen', bounds: { x1: 0, y1: 0, x2: pxWidth, y2: pxHeight } }, null, 0);
  const walk = (ax: AxNode, parentId: number, depth: number) => {
    const toggle = ax.role === 'AXCheckBox' || ax.subrole === 'AXSwitch';
    const node = add(
      {
        className: roleClass(ax),
        resourceId: ax.id ?? '',
        contentDesc: ax.label ?? '',
        // Text fields and toggles carry their state in the value; other elements rarely have one.
        text: toggle ? ax.title ?? '' : ax.value ?? ax.title ?? '',
        bounds: toBounds(ax.frame),
        clickable: CLICKABLE.has(ax.role) || TEXT_INPUT.has(ax.role),
        focusable: TEXT_INPUT.has(ax.role),
        focused: !!ax.focused,
        scrollable: ax.role === 'AXScrollArea',
        enabled: ax.enabled !== false,
        checkable: toggle,
        checked: toggle && (ax.value === '1' || ax.value === 'true'),
        selected: !!ax.selected,
        password: ax.role === 'AXSecureTextField' || ax.subrole === 'AXSecureTextField',
      },
      parentId,
      depth,
    );
    for (const k of ax.children ?? []) walk(k, node.id, depth + 1);
  };
  for (const n of dump.nodes) walk(n, root.id, 1);
  return { rotation: 0, nodes };
}
