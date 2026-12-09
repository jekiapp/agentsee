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
  /** Has the same id, but appears to belong to another screen or component. */
  elsewhere?: boolean;
}

/** Directories never searched: build output and dependencies. */
export const EXCLUDE_DIRS = ['build', '.gradle', 'node_modules', '.git', '.idea', 'Pods', 'DerivedData', '.dart_tool', '.build'];
export const MAX_FILES = 5000;
const MAX_REFS = 25;

export interface SourceFile {
  /** Workspace-relative path. */
  file: string;
  text: string;
}

/** The project being searched; each host provides its own. */
export interface Workspace {
  /** Files matching a glob such as "**\/*.{kt,java}", outside EXCLUDE_DIRS. */
  files(glob: string): Promise<SourceFile[]>;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const camel = (s: string) => s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'").replace(/"/g, '&quot;');

function grep(files: SourceFile[], re: RegExp, kind: SourceRef['kind'], out: SourceRef[]) {
  for (const f of files) {
    if (out.length >= MAX_REFS) return;
    if (!re.test(f.text)) continue;
    const lines = f.text.split('\n');
    for (let i = 0; i < lines.length && out.length < MAX_REFS; i++) {
      if (re.test(lines[i])) {
        out.push({ file: f.file, line: i + 1, kind, preview: lines[i].trim().slice(0, 160) });
      }
    }
  }
}

/** Find where a UI node is defined or used in the workspace. */
export async function findSources(
  index: Workspace,
  node: UiNode,
  platform: 'android' | 'ios' = 'android',
  ancestors: UiNode[] = [],
): Promise<SourceRef[]> {
  if (platform === 'ios') return findIosSources(node, index);
  const refs: SourceRef[] = [];
  const layouts = await index.files('**/res/layout*/**/*.xml');
  const code = await index.files('**/*.{kt,java}');

  if (node.resourceId) {
    const name = idName(node.resourceId);
    const n = escapeRe(name);
    if (node.resourceId.includes(':id/')) {
      // A classic View id.
      // Only the definition: other attributes (constraints, labelFor) refer to the id too.
      grep(layouts, definesId(n), 'layout-id', refs);
      markElsewhere(refs, layouts, ancestors);
      grep(code, new RegExp(`\\bR\\.id\\.${n}\\b`), 'code-id', refs);
      const binding = camel(name);
      if (binding !== name || /^[a-z]/.test(name)) {
        // Only in files that use view binding; elsewhere `.name` is just some property.
        const bound = code.filter((f) => /\wBinding\b/.test(f.text));
        grep(bound, new RegExp(`(?<!\\bR\\.id)\\.${escapeRe(binding)}\\b(?!\\s*\\()`), 'view-binding', refs);
      }
      markUnrelatedCode(refs, code, ancestors);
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
  const order: SourceRef['kind'][] = ['layout-id', 'compose-testTag', 'string-resource', 'code-id', 'view-binding', 'string-usage', 'literal-text'];
  return refs.sort((a, b) => Number(!!a.elsewhere) - Number(!!b.elsewhere) || order.indexOf(a.kind) - order.indexOf(b.kind));
}

/** `android:id="@+id/name"`; the name must already be escaped. */
const definesId = (name: string) => new RegExp(`\\bandroid:id\\s*=\\s*"@\\+?id/${name}"`);

/**
 * Several layouts often reuse an id. The one on screen is most likely the one that also defines
 * the ids of the elements around the pick; the others are marked `elsewhere`.
 */
function markElsewhere(refs: SourceRef[], layouts: SourceFile[], ancestors: UiNode[]) {
  const around = ownIds(ancestors).map((name) => definesId(escapeRe(name)));
  const scores = new Map(
    refs.map((r) => {
      const text = layouts.find((f) => f.file === r.file)!.text;
      return [r.file, around.filter((re) => re.test(text)).length];
    }),
  );
  const best = Math.max(0, ...scores.values());
  for (const r of refs) if (scores.get(r.file)! < best) r.elsewhere = true;
}

/** The id names the app gave these elements. */
const ownIds = (nodes: UiNode[]) =>
  nodes.filter((n) => n.resourceId.includes(':id/') && !n.resourceId.startsWith('android:')).map((n) => idName(n.resourceId));

/** How code names a layout: R.layout.item_user or ItemUserBinding. */
function usesLayout(files: string[]): RegExp | undefined {
  const names = files.map((f) => f.slice(f.lastIndexOf('/') + 1).replace(/\.xml$/, ''));
  if (!names.length) return undefined;
  const alternatives = names.flatMap((n) => {
    const camelName = camel(n);
    return [`R\\.layout\\.${escapeRe(n)}\\b`, `\\b${escapeRe(camelName[0].toUpperCase() + camelName.slice(1))}Binding\\b`];
  });
  return new RegExp(alternatives.join('|'));
}

/**
 * Find the code that binds the on-screen layout: a file that names that layout or the ids around
 * the pick. When there is one, other code using the same id is marked `elsewhere`; otherwise only
 * code that names one of the other layouts is.
 */
function markUnrelatedCode(refs: SourceRef[], code: SourceFile[], ancestors: UiNode[]) {
  const layoutFiles = (elsewhere: boolean) =>
    usesLayout(refs.filter((r) => r.kind === 'layout-id' && !!r.elsewhere === elsewhere).map((r) => r.file));
  const own = layoutFiles(false);
  const other = layoutFiles(true);
  const around = ownIds(ancestors).map((name) => new RegExp(`\\bR\\.id\\.${escapeRe(name)}\\b`));
  const inCode = refs.filter((r) => r.kind === 'code-id' || r.kind === 'view-binding');
  const text = (r: SourceRef) => code.find((f) => f.file === r.file)!.text;
  const score = new Map(inCode.map((r) => [r, Number(own?.test(text(r)) ?? false) * 2 + around.filter((re) => re.test(text(r))).length]));
  const found = inCode.some((r) => score.get(r)! > 0);
  for (const r of inCode) if (score.get(r) === 0 && (found || other?.test(text(r)))) r.elsewhere = true;
  // Best match first; the later sort by kind keeps this order within each kind.
  refs.sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0));
}

/** The first line of an accessibility label: Flutter and SwiftUI merge child texts with newlines. */
export function searchText(node: UiNode): string {
  const t = (node.contentDesc || node.text).split('\n')[0].trim();
  return t.replace(/,\s*(Tab \d+ of \d+|\d+ unread)$/i, '').trim();
}

/** iOS: accessibility identifiers in Swift, Objective-C and Flutter, then the visible text. */
async function findIosSources(node: UiNode, idx: Workspace): Promise<SourceRef[]> {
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
