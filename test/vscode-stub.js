// Just enough of the `vscode` API for sourceMap.ts, backed by the real file system.
const fs = require('node:fs');
const path = require('node:path');
// State lives on globalThis because the bundle under test gets its own copy of this module.
const state = (globalThis.__vscodeStub ??= { root: undefined });
const uri = (p) => ({ fsPath: p, path: p, toString: () => 'file://' + p });
module.exports = {
  __setRoot: (r) => { state.root = r; },
  Uri: { joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) },
  workspace: {
    get workspaceFolders() { return state.root ? [{ uri: uri(state.root) }] : undefined; },
    createFileSystemWatcher: () => ({ onDidChange() {}, onDidDelete() {}, onDidCreate() {}, dispose() {} }),
    findFiles: async (glob, exclude) => {
      const ex = exclude.slice(1, -1).split(',');
      const all = fs.globSync(glob, { cwd: state.root });
      return all.filter((f) => !ex.some((e) => path.matchesGlob(f, e))).map((f) => uri(path.join(state.root, f)));
    },
    asRelativePath: (u) => path.relative(state.root, u.fsPath),
    fs: {
      readFile: async (u) => fs.readFileSync(u.fsPath),
      writeFile: async (u, data) => fs.writeFileSync(u.fsPath, data),
      createDirectory: async (u) => fs.mkdirSync(u.fsPath, { recursive: true }),
    },
  },
};
