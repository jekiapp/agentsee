import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';

/** Cursor command ids, tried in order, to focus (or open) the chat input. */
const CHAT_FOCUS_COMMANDS = ['composer.focusComposer', 'aichat.newchataction', 'workbench.action.chat.open'];
/** Cursor's "Add Files to Chat" (Explorer context menu). Takes a URI and { useExactResource }. */
const ADD_FILES_COMMAND = 'composer.addfilestocomposer';
const ACCESSIBILITY_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility';

export type Delivery = 'paste' | 'attach';

/** Save the image and text where the OS cleans up, like ShotPaste. */
export async function saveFiles(png: Buffer, text: string): Promise<{ png: string; md: string }> {
  const dir = path.join(os.tmpdir(), 'agentsee', stamp());
  await fs.mkdir(dir, { recursive: true });
  const files = { png: path.join(dir, 'agentsee-picks.png'), md: path.join(dir, 'agentsee-picks.md') };
  await fs.writeFile(files.png, png);
  await fs.writeFile(files.md, text + '\n');
  return files;
}

/**
 * Put the annotated screenshot and the pick text into the active Cursor chat.
 * "paste" (default): clipboard + ⌘V, as ShotPaste does. Needs Accessibility permission on macOS.
 * "attach": Cursor's Add Files to Chat command; no clipboard, but the image arrives as an @file.
 */
export async function deliver(png: Buffer, text: string, mode: Delivery, log: (s: string) => void): Promise<void> {
  const files = await saveFiles(png, text);
  log(`Saved ${files.png}`);
  if (mode === 'attach' || process.platform !== 'darwin') {
    if (await attachFiles(files, log)) return;
    if (process.platform !== 'darwin') {
      await vscode.env.clipboard.writeText(text);
      void vscode.window.showWarningMessage(`AgentSee: couldn't attach to the chat. The text is on the clipboard; the image is at ${files.png}.`);
      return;
    }
    log('Attach failed; falling back to paste');
  }
  await pasteIntoChat(files.png, text, log);
}

async function attachFiles(files: { png: string; md: string }, log: (s: string) => void): Promise<boolean> {
  const available = new Set(await vscode.commands.getCommands(true));
  if (!available.has(ADD_FILES_COMMAND)) {
    log(`${ADD_FILES_COMMAND} is not available`);
    return false;
  }
  await focusChat(log); // the command adds to the selected chat, so make sure one is open
  try {
    for (const f of [files.png, files.md]) {
      await vscode.commands.executeCommand(ADD_FILES_COMMAND, vscode.Uri.file(f), { useExactResource: true });
    }
    log('Attached via Add Files to Chat');
    return true;
  } catch (err) {
    log(`${ADD_FILES_COMMAND} failed: ${errText(err)}`);
    return false;
  }
}

async function pasteIntoChat(pngFile: string, text: string, log: (s: string) => void): Promise<void> {
  const clip = await osascript(`set the clipboard to (read (POSIX file "${asString(pngFile)}") as «class PNGf»)`);
  if (clip.code !== 0) {
    log(`Clipboard copy failed: ${clip.stderr.trim()}`);
    await vscode.env.clipboard.writeText(text);
    void vscode.window.showErrorMessage(`AgentSee: couldn't copy the image (saved at ${pngFile}). The text is on the clipboard.`);
    return;
  }

  const appBundle = appBundlePath();
  if (appBundle) await run('open', ['-a', appBundle]);
  const focused = await focusChat(log);

  // Only send ⌘V while Cursor is frontmost, so nothing is pasted into another app.
  if (focused && (await editorIsFrontmost(appBundle, log))) {
    await delay(150);
    const paste = await pasteKeystroke();
    if (paste.code === 0) {
      await delay(300); // let Cursor finish reading the image off the clipboard
      await vscode.env.clipboard.writeText(text);
      const textPaste = await pasteKeystroke();
      if (textPaste.code !== 0) {
        log(`Text paste failed: ${textPaste.stderr.trim()}`);
        void vscode.window.showInformationMessage('AgentSee: image attached. The text is on the clipboard: press ⌘V in the chat.');
      }
      return;
    }
    log(`Paste keystroke failed: ${paste.stderr.trim()}`);
    if (/not allowed|assistive|1002|-25211|-1719/i.test(paste.stderr)) {
      void vscode.window
        .showWarningMessage(
          'AgentSee: image copied. Press ⌘V in the chat. To attach automatically, allow Cursor in Accessibility settings.',
          'Open Accessibility Settings',
        )
        .then((c) => c && vscode.env.openExternal(vscode.Uri.parse(ACCESSIBILITY_URL)));
      offerCopyText(text);
      return;
    }
  }
  void vscode.window.showInformationMessage('AgentSee: image copied. Press ⌘V in the chat.');
  offerCopyText(text);
}

function offerCopyText(text: string) {
  void vscode.window.showInformationMessage('After pasting the image, copy the pick details too.', 'Copy Details').then((c) => {
    if (c) void vscode.env.clipboard.writeText(text);
  });
}

async function focusChat(log: (s: string) => void): Promise<boolean> {
  const available = new Set(await vscode.commands.getCommands(true));
  for (const id of CHAT_FOCUS_COMMANDS) {
    if (!available.has(id)) continue;
    try {
      await vscode.commands.executeCommand(id);
      log(`Focused chat via ${id}`);
      return true;
    } catch (err) {
      log(`${id} failed: ${errText(err)}`);
    }
  }
  log('No chat focus command available');
  return false;
}

/** "/Applications/Cursor.app", from the running editor's appRoot. */
function appBundlePath(): string | undefined {
  return /^(.*?\.app)(\/|$)/.exec(vscode.env.appRoot)?.[1];
}

async function editorIsFrontmost(appBundle: string | undefined, log: (s: string) => void): Promise<boolean> {
  if (!appBundle) return false;
  const res = await osascript('POSIX path of (path to frontmost application)');
  const front = res.stdout.trim().replace(/\/$/, '');
  if (front !== appBundle) log(`Frontmost app is "${front}", not "${appBundle}"; skipping the paste`);
  return front === appBundle;
}

function pasteKeystroke() {
  return osascript('tell application "System Events" to keystroke "v" using command down');
}

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function run(cmd: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    execFile(cmd, args, (err, stdout, stderr) => {
      const code = err ? (typeof err.code === 'number' ? err.code : 1) : 0;
      resolve({ code, stdout: String(stdout), stderr: String(stderr || (err ? err.message : '')) });
    });
  });
}

const osascript = (script: string) => run('osascript', ['-e', script]);
/** Escape a value for an AppleScript double-quoted string. */
const asString = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${Math.random().toString(16).slice(2, 6)}`;
}
