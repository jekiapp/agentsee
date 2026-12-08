import * as vscode from 'vscode';
import { AdbOptions, currentActivity, Device, dumpHierarchy, findAdb, listDevices, screenshot } from './adb';
import { deliver, Delivery } from './chat';
import { Capture, chatText, Pick } from './context';
import { parseHierarchy } from './hierarchy';
import { DeviceOption, FromWebview, PickerPanel } from './panel';
import { findSources, initSourceIndex, SourceRef } from './sourceMap';

const LAST_DEVICE_KEY = 'agentsee.lastDevice';

let log: vscode.OutputChannel;
let busy = false;

export function activate(context: vscode.ExtensionContext) {
  log = vscode.window.createOutputChannel('AgentSee');
  initSourceIndex(context);
  context.subscriptions.push(
    log,
    vscode.commands.registerCommand('agentsee.pick', async () => {
      if (busy) return; // ignore repeated presses while a session is open
      busy = true;
      try {
        await pickToChat(context);
      } catch (err) {
        log.appendLine(`Unexpected error: ${errText(err)}`);
        void vscode.window.showErrorMessage(`AgentSee failed: ${errText(err)}`);
      } finally {
        busy = false;
      }
    }),
  );
}

export function deactivate() {}

function config() {
  return vscode.workspace.getConfiguration('agentsee');
}

async function pickToChat(context: vscode.ExtensionContext) {
  const result = await pickSession(context);
  if (!result) {
    log.appendLine('Cancelled; nothing sent');
    return;
  }
  const mode = config().get<Delivery>('delivery', 'paste') === 'attach' ? 'attach' : 'paste';
  await deliver(result.png, result.text, mode, (s) => log.appendLine(s));
}

/** Opens the picker tab and resolves with the annotated image and chat text, or undefined on cancel. */
function pickSession(context: vscode.ExtensionContext): Promise<{ png: Buffer; text: string } | undefined> {
  const adbPath = config().get<string>('adbPath', '') || findAdb();
  let serial: string | undefined;
  let capture: Capture | undefined;
  let captureGen = 0;
  const labels = new Map<string, string>();
  const sources = new Map<number, Promise<SourceRef[]>>();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: { png: Buffer; text: string } | undefined) => {
      if (settled) return;
      settled = true;
      resolve(r);
      panel.dispose();
    };
    const panel = new PickerPanel(
      (msg) => void onMessage(msg).catch((err) => panel.status(errText(err), 'error')),
      () => finish(undefined),
    );

    async function refreshDevices() {
      panel.status('Looking for devices…', 'busy');
      let devices: Device[] = [];
      try {
        devices = await listDevices({ adbPath });
      } catch (err) {
        const message = errText(err);
        panel.devices([], undefined);
        panel.status(/ENOENT/.test(message) ? 'adb not found' : 'adb failed', 'error');
        if (/ENOENT/.test(message)) {
          panel.empty('adb not found', 'Install Android SDK platform-tools, or set <code>agentsee.adbPath</code> in Settings.');
        } else {
          panel.empty("Couldn't list devices", escapeHtml(message));
        }
        return;
      }
      const usable = devices.filter((d) => !d.disabledReason);
      const last = context.globalState.get<string>(LAST_DEVICE_KEY);
      serial = (usable.find((d) => d.serial === last) ?? usable[0])?.serial;
      labels.clear();
      for (const d of devices) labels.set(d.serial, d.label);
      const options: DeviceOption[] = devices.map((d) => ({
        serial: d.serial,
        label: d.label,
        group: d.emulator ? 'Emulators' : 'Devices',
        disabled: d.disabledReason,
      }));
      panel.devices(options, serial);
      if (!serial) {
        panel.status(devices.length ? 'Device not authorized' : 'No device', 'error');
        if (devices.length) {
          panel.empty('Allow USB debugging', 'Unlock the device and accept the <b>Allow USB debugging?</b> prompt, then press Recapture.');
        } else {
          panel.empty('No device connected', 'Start an emulator or connect a device with USB debugging on, then press Recapture.');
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
      if (fresh) panel.loading(`Capturing ${labels.get(device) ?? device}…`);
      panel.status('Capturing…', 'busy');
      const started = Date.now();
      try {
        const opts: AdbOptions = { adbPath, serial: device };
        // The dump and the screenshot are taken together so they match as closely as possible.
        const [xml, png, activity] = await Promise.all([dumpHierarchy(opts), screenshot(opts), currentActivity(opts)]);
        if (gen !== captureGen) return; // a newer capture (e.g. another device) has started
        capture = { hierarchy: parseHierarchy(xml), screenshot: png, activity, device, capturedAt: new Date().toISOString() };
        sources.clear();
        panel.showCapture(capture);
        panel.status(`${capture.hierarchy.nodes.length} nodes · ${((Date.now() - started) / 1000).toFixed(1)}s`);
      } catch (err) {
        if (gen === captureGen) panel.status(errText(err), 'error');
      }
    }

    function sourcesFor(id: number): Promise<SourceRef[]> {
      let p = sources.get(id);
      if (!p) {
        const node = capture!.hierarchy.nodes[id];
        p = findSources(node).catch(() => []);
        sources.set(id, p);
      }
      return p;
    }

    async function onMessage(msg: FromWebview) {
      switch (msg.type) {
        case 'ready':
          await refreshDevices();
          break;
        case 'device':
          serial = msg.serial || undefined;
          if (serial) await context.globalState.update(LAST_DEVICE_KEY, serial);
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
        case 'openSource':
          await openSource(msg.file, msg.line);
          break;
        case 'cancel':
          finish(undefined);
          break;
        case 'send': {
          if (!capture || !msg.picks.length) return;
          const c = capture;
          const picks: Pick[] = [];
          for (const p of msg.picks) {
            const node = c.hierarchy.nodes[p.id];
            if (node) picks.push({ node, note: String(p.note ?? ''), sources: await sourcesFor(p.id) });
          }
          const png = Buffer.from(String(msg.dataUrl).replace(/^data:image\/png;base64,/, ''), 'base64');
          finish({ png, text: chatText(c, picks) });
          break;
        }
      }
    }
  });
}

async function openSource(file: string, line: number) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, file));
  const pos = new vscode.Position(Math.max(0, line - 1), 0);
  await vscode.window.showTextDocument(doc, { selection: new vscode.Range(pos, pos), viewColumn: vscode.ViewColumn.Beside, preview: true });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
