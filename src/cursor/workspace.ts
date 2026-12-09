import * as vscode from 'vscode';
import { EXCLUDE_DIRS, MAX_FILES, SourceFile, Workspace } from '../core/sourceMap';

const EXCLUDE = `{${EXCLUDE_DIRS.map((d) => `**/${d}/**`).join(',')}}`;

/** The open workspace. File contents are cached and invalidated on save, so repeated clicks stay fast. */
export function vscodeWorkspace(context: Pick<vscode.ExtensionContext, 'subscriptions'>): Workspace {
  const cache = new Map<string, SourceFile>();
  const lists = new Map<string, vscode.Uri[]>();
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{xml,kt,java,swift,m,dart,strings,arb}');
  const drop = (uri: vscode.Uri) => cache.delete(uri.toString());
  watcher.onDidChange(drop);
  watcher.onDidDelete((u) => (drop(u), lists.clear()));
  watcher.onDidCreate(() => lists.clear());
  context.subscriptions.push(watcher);

  async function read(uri: vscode.Uri): Promise<SourceFile> {
    const key = uri.toString();
    let f = cache.get(key);
    if (!f) {
      const bytes = await vscode.workspace.fs.readFile(uri);
      f = { file: vscode.workspace.asRelativePath(uri), text: Buffer.from(bytes).toString('utf8') };
      cache.set(key, f);
    }
    return f;
  }

  return {
    async files(glob) {
      if (!vscode.workspace.workspaceFolders?.length) return [];
      let uris = lists.get(glob);
      if (!uris) {
        uris = await vscode.workspace.findFiles(glob, EXCLUDE, MAX_FILES);
        lists.set(glob, uris);
      }
      return Promise.all(uris.map(read));
    },
  };
}
