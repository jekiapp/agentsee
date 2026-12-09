// What the picker does, whichever app hosts it: list devices, capture, resolve sources and send picks.

import { AdbOptions, currentActivity, Device, dumpHierarchy, listDevices, screenshot } from './adb';
import { Capture, chatText, elementsIn, Pick } from './context';
import { ancestry, label, parseHierarchy, UiNode } from './hierarchy';
import { axToHierarchy, dumpAccessibility, IosError, isIos, listSimulators, pngSize, simScreenshot, udidOf } from './ios';
import type { DeviceOption, FromWebview, PickerMessages, Region } from './protocol';
import type { SourceRef } from './sourceMap';

export interface SessionHost {
  ui: PickerMessages;
  /** Path of the iOS accessibility helper. */
  helper: string;
  adbPath(): string;
  /** How to point AgentSee at adb, as simple HTML, e.g. "set <code>…</code> in Settings". */
  adbHint: string;
  /** The app that needs macOS Accessibility permission, e.g. "Cursor". */
  permissionApp: string;
  findSources(node: UiNode, platform: 'android' | 'ios' | undefined, ancestors: UiNode[]): Promise<SourceRef[]>;
  lastDevice(): string | undefined;
  rememberDevice(serial: string): PromiseLike<void> | void;
  openSource(file: string, line: number): Promise<void>;
  /** Hand the annotated screenshot and its text to the agent. */
  deliver(png: Buffer, text: string): Promise<void>;
  log(line: string): void;
}

export function createSession(host: SessionHost) {
  const panel = host.ui;
  let adbPath = '';
  let serial: string | undefined;
  let capture: Capture | undefined;
  let captureGen = 0;
  const known = new Map<string, Device>();
  const sources = new Map<number, Promise<SourceRef[]>>();

  async function refreshDevices() {
    adbPath = host.adbPath();
    panel.status('Looking for devices…', 'busy');
    // Android devices through adb and booted iOS Simulators; either may be missing.
    const [android, simulators] = await Promise.all([
      listDevices({ adbPath }).then(
        (d) => ({ devices: d, error: undefined as string | undefined }),
        (err) => ({ devices: [] as Device[], error: errText(err) }),
      ),
      listSimulators(),
    ]);
    const devices = [...android.devices, ...simulators];
    if (android.error) host.log(`adb: ${android.error}`);
    if (android.error && !devices.length) {
      const message = android.error;
      panel.devices([], undefined);
      panel.status(/ENOENT/.test(message) ? 'adb not found' : 'adb failed', 'error');
      if (/ENOENT/.test(message)) {
        panel.empty('adb not found', `Install Android SDK platform-tools, or ${host.adbHint}. For iOS, boot a simulator and press Recapture.`);
      } else {
        panel.empty("Couldn't list devices", escapeHtml(message));
      }
      return;
    }
    const usable = devices.filter((d) => !d.disabledReason);
    const last = host.lastDevice();
    serial = (usable.find((d) => d.serial === last) ?? usable[0])?.serial;
    known.clear();
    for (const d of devices) known.set(d.serial, d);
    const options: DeviceOption[] = devices.map((d) => ({
      serial: d.serial,
      label: d.label,
      group: d.platform === 'ios' ? 'iOS Simulators' : d.emulator ? 'Emulators' : 'Devices',
      disabled: d.disabledReason,
    }));
    panel.devices(options, serial);
    if (!serial) {
      panel.status(devices.length ? 'Device not authorized' : 'No device', 'error');
      if (devices.length) {
        panel.empty('Allow USB debugging', 'Unlock the device and accept the <b>Allow USB debugging?</b> prompt, then press Recapture.');
      } else {
        panel.empty(
          'No device connected',
          'Start an Android emulator, boot an iOS Simulator, or connect a device with USB debugging on, then press Recapture.',
        );
      }
      return;
    }
    await captureScreen(true);
  }

  /**
   * Capture the selected device. `fresh` (first capture, or another device) shows the loading
   * skeleton; otherwise the current screenshot stays visible, dimmed. Only the newest capture is shown.
   */
  async function captureScreen(fresh: boolean) {
    if (!serial) return;
    const gen = ++captureGen;
    const device = serial;
    const info = known.get(device);
    if (fresh) {
      panel.loading(
        `Capturing ${info?.label ?? device}…`,
        info?.platform === 'ios' ? 'Reading the screen and accessibility tree…' : 'Reading the screen and UI hierarchy…',
      );
    }
    panel.status('Capturing…', 'busy');
    const started = Date.now();
    try {
      // The tree and the screenshot are taken together so they match as closely as possible.
      const next = isIos(device) ? await captureIos(device, info) : await captureAndroid(device);
      if (gen !== captureGen) return; // a newer capture (e.g. another device) has started
      capture = next;
      sources.clear();
      panel.showCapture(capture);
      panel.status(`${capture.hierarchy.nodes.length} nodes · ${((Date.now() - started) / 1000).toFixed(1)}s`);
    } catch (err) {
      if (gen !== captureGen) return;
      host.log(`Capture failed: ${errText(err)}`);
      if (err instanceof IosError) {
        panel.status(err.message, 'error');
        const help = iosHelp(err, info?.name ?? 'the simulator', host.permissionApp);
        // Keep the last screen if there is one; otherwise explain in the screen area.
        if (!capture) panel.empty(help.title, help.text);
      } else {
        panel.status(errText(err), 'error');
      }
    }
  }

  async function captureAndroid(device: string): Promise<Capture> {
    const opts: AdbOptions = { adbPath, serial: device };
    const [xml, png, activity] = await Promise.all([dumpHierarchy(opts), screenshot(opts), currentActivity(opts)]);
    return { hierarchy: parseHierarchy(xml), screenshot: png, activity, device, platform: 'android', capturedAt: new Date().toISOString() };
  }

  async function captureIos(device: string, info: Device | undefined): Promise<Capture> {
    const name = info?.name;
    if (!name) throw new Error('Unknown simulator. Press Recapture to list devices again.');
    const [dump, png] = await Promise.all([dumpAccessibility(host.helper, name), simScreenshot(udidOf(device))]);
    const { width, height } = pngSize(png);
    return {
      hierarchy: axToHierarchy(dump, width, height),
      screenshot: png,
      device: info.label,
      platform: 'ios',
      capturedAt: new Date().toISOString(),
    };
  }

  function sourcesFor(id: number): Promise<SourceRef[]> {
    let p = sources.get(id);
    if (!p) {
      const node = capture!.hierarchy.nodes[id];
      p = host.findSources(node, capture!.platform, ancestry(capture!.hierarchy, node).slice(0, -1)).catch(() => []);
      sources.set(id, p);
    }
    return p;
  }

  /** The elements inside a dragged area, each with its source locations. */
  async function areaContents([x1, y1, x2, y2]: Region) {
    const area = { x1, y1, x2, y2 };
    const elements = await Promise.all(
      elementsIn(capture!.hierarchy, area).map(async (node) => ({ node, sources: await sourcesFor(node.id) })),
    );
    return { area, elements };
  }

  async function onMessage(msg: FromWebview) {
    switch (msg.type) {
      case 'ready':
      case 'refresh':
        capture = undefined;
        await refreshDevices();
        break;
      case 'device':
        serial = msg.serial || undefined;
        if (serial) await host.rememberDevice(serial);
        capture = undefined;
        await captureScreen(true);
        break;
      case 'recapture':
        if (serial) await captureScreen(!capture);
        else await refreshDevices();
        break;
      case 'resolve':
        if (capture?.hierarchy.nodes[msg.id]) panel.sources(msg.id, await sourcesFor(msg.id));
        break;
      case 'resolveArea': {
        if (!capture) break;
        const { elements } = await areaContents(msg.region);
        // The card shows one source per element, without repeats.
        const first = new Map(elements.flatMap((e) => e.sources.slice(0, 1)).map((s) => [`${s.file}:${s.line}`, s]));
        panel.areaInfo(msg.key, elements.map((e) => label(e.node)), [...first.values()]);
        break;
      }
      case 'openSource':
        await host.openSource(msg.file, msg.line);
        break;
      case 'send': {
        if (!capture || !msg.picks.length) return panel.sent(false);
        const c = capture;
        let ok = false;
        try {
          const picks: Pick[] = [];
          for (const p of msg.picks) {
            if ('region' in p) {
              picks.push({ ...(await areaContents(p.region)), note: String(p.note ?? '') });
              continue;
            }
            const node = c.hierarchy.nodes[p.id];
            if (node) picks.push({ node, note: String(p.note ?? ''), sources: await sourcesFor(p.id) });
          }
          const png = Buffer.from(String(msg.dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
          await host.deliver(png, chatText(c, picks));
          ok = true;
        } finally {
          panel.sent(ok);
        }
        break;
      }
    }
  }

  return {
    /** Handle a message from the page; failures are shown there. */
    handle(msg: FromWebview): Promise<void> {
      return onMessage(msg).catch((err) => {
        host.log(`Error: ${errText(err)}`);
        panel.status(errText(err), 'error');
      });
    },
    /** The page went away: drop the capture and any capture in flight. */
    reset() {
      captureGen++;
      capture = undefined;
    },
  };
}

/** What to tell the user when the simulator screen can't be read. */
function iosHelp(err: IosError, name: string, app: string): { title: string; text: string } {
  const n = escapeHtml(name);
  const a = escapeHtml(app);
  switch (err.code) {
    case 'not-trusted':
      return {
        title: `Allow Accessibility for ${a}`,
        text: `AgentSee reads the simulator screen through macOS Accessibility. Turn on <b>${a}</b> in System Settings › Privacy &amp; Security › Accessibility, then press Recapture.`,
      };
    case 'no-host':
    case 'no-window':
      return {
        title: `Show ${n} in Device Hub`,
        text: `AgentSee reads the iOS screen from the window that shows it. Open Device Hub (Xcode › Open Developer Tool) and show <b>${n}</b> in a window, then press Recapture.`,
      };
    case 'minimized':
      return { title: `${n} is minimised`, text: 'Restore the Device Hub window that shows it, then press Recapture.' };
    case 'no-content':
      return { title: `${n} isn't on screen`, text: 'Device Hub shows the simulator but not its screen. Wait for it to finish booting, then press Recapture.' };
    default:
      return { title: "Couldn't read the simulator screen", text: escapeHtml(err.message) };
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
