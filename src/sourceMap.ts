import * as vscode from 'vscode';
import { idName, UiNode } from './hierarchy';

export interface SourceRef {
  /** Workspace-relative path. */
  file: string;
  /** 1-based line number. */
  line: number;
  kind:
    | 'layout-id'
    | 'code-id'
    | 'view-binding'
    | 'compose-testTag'
    | 'accessibility-id'
    | 'string-resource'
    | 'string-usage'
    | 'literal-text';
  preview: string;
}

const EXCLUDE = '{**/build/**,**/.gradle/**,**/node_modules/**,**/.git/**,**/.idea/**,**/Pods/**,**/DerivedData/**,**/.dart_tool/**,**/.build/**}';
const MAX_FILES = 5000;
const MAX_REFS = 25;

interface CachedFile {
  uri: vscode.Uri;
  text: string;
}

/** File contents cached by URI and invalidated on save, so repeated clicks stay fast. */
class SourceIndex {
  private cache = new Map<string, CachedFile>();
  private lists = new Map<string, vscode.Uri[]>();

  constructor(context: vscode.ExtensionContext) {
    const watcher = vscode.workspace.createFileSystemWatcher('**/*.{xml,kt,java,swift,m,dart,strings,arb}');
    const drop = (uri: vscode.Uri) => this.cache.delete(uri.toString());
    const dropAll = () => this.lists.clear();
    watcher.onDidChange(drop);
    watcher.onDidDelete((u) => (drop(u), dropAll()));
    watcher.onDidCreate(dropAll);
    context.subscriptions.push(watcher);
  }

  async files(glob: string): Promise<CachedFile[]> {
    let uris = this.lists.get(glob);
    if (!uris) {
      uris = await vscode.workspace.findFiles(glob, EXCLUDE, MAX_FILES);
      this.lists.set(glob, uris);
    }
    return Promise.all(uris.map((u) => this.read(u)));
  }

  private async read(uri: vscode.Uri): Promise<CachedFile> {
    const key = uri.toString();
    let f = this.cache.get(key);
    if (!f) {
      const bytes = await vscode.workspace.fs.readFile(uri);
      f = { uri, text: Buffer.from(bytes).toString('utf8') };
      this.cache.set(key, f);
    }
    return f;
  }
}

let index: SourceIndex | undefined;

export function initSourceIndex(context: vscode.ExtensionContext) {
  index = new SourceIndex(context);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'").replace(/"/g, '&quot;');

function grep(files: CachedFile[], re: RegExp, kind: SourceRef['kind'], out: SourceRef[]) {
  for (const f of files) {
    if (out.length >= MAX_REFS) return;
    if (!re.test(f.text)) continue;
    const lines = f.text.split('\n');
    for (let i = 0; i < lines.length && out.length < MAX_REFS; i++) {
      if (re.test(lines[i])) {
        out.push({ file: vscode.workspace.asRelativePath(f.uri), line: i + 1, kind, preview: lines[i].trim().slice(0, 160) });
      }
    }
  }
}

/** Find where a UI node is defined or used in the open workspace. */
export async function findSources(node: UiNode, platform: 'android' | 'ios' = 'android'): Promise<SourceRef[]> {
  if (!index || !vscode.workspace.workspaceFolders?.length) return [];
  if (platform === 'ios') return findIosSources(node, index);
  const refs: SourceRef[] = [];
  const layouts = await index.files('**/res/layout*/**/*.xml');
  const code = await index.files('**/*.{kt,java}');

  if (node.resourceId) {
    const name = idName(node.resourceId);
    const n = escapeRe(name);
    if (node.resourceId.includes(':id/')) {
      // A classic View id.
      grep(layouts, new RegExp(`@\\+?id/${n}\\b`), 'layout-id', refs);
      grep(code, new RegExp(`\\bR\\.id\\.${n}\\b`), 'code-id', refs);
      const binding = camel(name);
      if (binding !== name || /^[a-z]/.test(name)) {
        grep(code, new RegExp(`\\.${escapeRe(binding)}\\b(?!\\s*\\()`), 'view-binding', refs);
      }
    }
    // Compose: testTag shows up as resource-id when testTagsAsResourceId is on.
    grep(code, new RegExp(`testTag\\(\\s*"${n}"`), 'compose-testTag', refs);
  }

  // No id, or nothing found by id: fall back to the visible text.
  const text = (node.text || node.contentDesc).trim();
  if (text && refs.length < 3 && text.length >= 2) {
    const values = await index.files('**/res/values*/strings*.xml');
    const stringNames = new Set<string>();
    const strRe = new RegExp(`<string\\s+name="([^"]+)"[^>]*>\\s*${escapeRe(escapeXml(text))}\\s*</string>`);
    for (const f of values) {
      const m = strRe.exec(f.text);
      if (m) stringNames.add(m[1]);
    }
    grep(values, strRe, 'string-resource', refs);
    for (const s of stringNames) {
      const sn = escapeRe(s);
      grep([...layouts, ...code], new RegExp(`(@string/${sn}\\b|R\\.string\\.${sn}\\b)`), 'string-usage', refs);
    }
    grep(code, new RegExp(`"${escapeRe(text)}"`), 'literal-text', refs);
  }

  // Definitions first, then usages.
  const order: SourceRef['kind'][] = ['layout-id', 'compose-testTag', 'string-resource', 'view-binding', 'code-id', 'string-usage', 'literal-text'];
  return refs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** The first line of an accessibility label: Flutter and SwiftUI merge child texts with newlines. */
export function searchText(node: UiNode): string {
  const t = (node.contentDesc || node.text).split('\n')[0].trim();
  return t.replace(/,\s*(Tab \d+ of \d+|\d+ unread)$/i, '').trim();
}

/** iOS: accessibility identifiers in Swift, Objective-C and Flutter, then the visible text. */
async function findIosSources(node: UiNode, idx: SourceIndex): Promise<SourceRef[]> {
  const refs: SourceRef[] = [];
  const code = await idx.files('**/*.{swift,m,dart}');
  if (node.resourceId) {
    const n = escapeRe(node.resourceId);
    // SwiftUI .accessibilityIdentifier("x"), UIKit .accessibilityIdentifier = "x", Flutter Semantics(identifier: 'x'), Key('x').
    grep(code, new RegExp(`(accessibilityIdentifier\\s*[(=]\\s*|identifier:\\s*|Key\\(\\s*)["']${n}["']`), 'accessibility-id', refs);
    if (!refs.length) grep(code, new RegExp(`["']${n}["']`), 'literal-text', refs);
  }
  const text = searchText(node);
  if (text.length >= 2 && refs.length < 3) {
    const t = escapeRe(text);
    const strings = await idx.files('**/*.{strings,arb}');
    // Localizable.strings: "key" = "text"; Flutter ARB: "key": "text".
    const keyRe = new RegExp(`^\\s*"([^"]+)"\\s*[=:]\\s*"${t}"`, 'm');
    const keys = new Set<string>();
    for (const f of strings) {
      const m = keyRe.exec(f.text);
      if (m) keys.add(m[1]);
    }
    grep(strings, new RegExp(`"\\s*[=:]\\s*"${t}"`), 'string-resource', refs);
    for (const k of keys) grep(code, new RegExp(`["']${escapeRe(k)}["']|\\.${escapeRe(k)}\\b`), 'string-usage', refs);
    grep(code, new RegExp(`["']${t}["']`), 'literal-text', refs);
  }
  const order: SourceRef['kind'][] = ['accessibility-id', 'string-resource', 'string-usage', 'literal-text'];
  return refs.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}
