import * as vscode from 'vscode';
import { findAdb } from '../core/adb';
import { createSession } from '../core/session';
import { findSources } from '../core/sourceMap';
import { deliver, Delivery } from './chat';
import { PickerView } from './panel';
import { vscodeWorkspace } from './workspace';

const LAST_DEVICE_KEY = 'agentsee.lastDevice';

let log: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
  log = vscode.window.createOutputChannel('AgentSee');
  const picker = createPicker(context);
  context.subscriptions.push(
    log,
    vscode.window.registerWebviewViewProvider(PickerView.id, picker, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.commands.registerCommand('agentsee.pick', async () => {
      const wasOpen = picker.open;
      await vscode.commands.executeCommand(`${PickerView.id}.focus`);
      // A new page captures when it loads; an existing one is asked to.
      if (wasOpen) picker.shortcut();
    }),
  );
}

export function deactivate() {}

function config() {
  return vscode.workspace.getConfiguration('agentsee');
}

/** The side bar view, wired to the shared picker session. */
function createPicker(context: vscode.ExtensionContext): PickerView {
  const workspace = vscodeWorkspace(context);
  const panel: PickerView = new PickerView(
    (msg) => void session.handle(msg),
    () => session.reset(),
  );
  const session = createSession({
    ui: panel,
    helper: context.asAbsolutePath('dist/agentsee-ax'),
    adbPath: () => config().get<string>('adbPath', '') || findAdb(),
    adbHint: 'set <code>agentsee.adbPath</code> in Settings',
    permissionApp: 'Cursor',
    findSources: (node, platform, ancestors) => findSources(workspace, node, platform, ancestors),
    lastDevice: () => context.globalState.get<string>(LAST_DEVICE_KEY),
    rememberDevice: (serial) => context.globalState.update(LAST_DEVICE_KEY, serial),
    openSource,
    deliver: (png, text) => {
      const mode = config().get<Delivery>('delivery', 'paste') === 'attach' ? 'attach' : 'paste';
      return deliver(png, text, mode, (line) => log.appendLine(line));
    },
    log: (line) => log.appendLine(line),
  });
  return panel;
}

async function openSource(file: string, line: number) {
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) return;
  const doc = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, file));
  const pos = new vscode.Position(Math.max(0, line - 1), 0);
  await vscode.window.showTextDocument(doc, { selection: new vscode.Range(pos, pos), viewColumn: vscode.ViewColumn.Beside, preview: true });
}
