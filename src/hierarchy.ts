import { XMLParser } from 'fast-xml-parser';

export interface Bounds {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface UiNode {
  /** Index in `Hierarchy.nodes` (document order). */
  id: number;
  parentId: number | null;
  depth: number;
  childIds: number[];
  className: string;
  packageName: string;
  resourceId: string;
  text: string;
  contentDesc: string;
  bounds: Bounds;
  clickable: boolean;
  longClickable: boolean;
  scrollable: boolean;
  focusable: boolean;
  focused: boolean;
  enabled: boolean;
  checkable: boolean;
  checked: boolean;
  selected: boolean;
  password: boolean;
}

export interface Hierarchy {
  rotation: number;
  nodes: UiNode[];
}

type RawNode = Record<string, unknown> & { node?: RawNode[] };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseAttributeValue: false,
  isArray: (name) => name === 'node',
});

export function parseBounds(s: string | undefined): Bounds {
  const m = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(s ?? '');
  if (!m) return { x1: 0, y1: 0, x2: 0, y2: 0 };
  return { x1: +m[1], y1: +m[2], x2: +m[3], y2: +m[4] };
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
const bool = (v: unknown) => String(v) === 'true';

/** Parse `uiautomator dump` XML into a flat list of nodes in document order. */
export function parseHierarchy(xml: string): Hierarchy {
  const doc = parser.parse(xml) as { hierarchy?: RawNode };
  const root = doc.hierarchy;
  if (!root) throw new Error('Not a uiautomator hierarchy: missing <hierarchy> root.');

  const nodes: UiNode[] = [];
  const walk = (raw: RawNode, parentId: number | null, depth: number) => {
    const node: UiNode = {
      id: nodes.length,
      parentId,
      depth,
      childIds: [],
      className: str(raw['class']),
      packageName: str(raw['package']),
      resourceId: str(raw['resource-id']),
      text: str(raw['text']),
      contentDesc: str(raw['content-desc']),
      bounds: parseBounds(str(raw['bounds'])),
      clickable: bool(raw['clickable']),
      longClickable: bool(raw['long-clickable']),
      scrollable: bool(raw['scrollable']),
      focusable: bool(raw['focusable']),
      focused: bool(raw['focused']),
      enabled: bool(raw['enabled']),
      checkable: bool(raw['checkable']),
      checked: bool(raw['checked']),
      selected: bool(raw['selected']),
      password: bool(raw['password']),
    };
    nodes.push(node);
    if (parentId !== null) nodes[parentId].childIds.push(node.id);
    for (const child of raw.node ?? []) walk(child, node.id, depth + 1);
  };
  for (const top of root.node ?? []) walk(top, null, 0);

  return { rotation: Number(root['rotation'] ?? 0) || 0, nodes };
}

const area = (b: Bounds) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
const contains = (b: Bounds, x: number, y: number) => x >= b.x1 && x < b.x2 && y >= b.y1 && y < b.y2;

/**
 * All nodes under a device-pixel point, best match first.
 * Best = smallest area, then deepest. The rest let the UI step outward to parents.
 */
export function nodesAt(h: Hierarchy, x: number, y: number): UiNode[] {
  return h.nodes
    .filter((n) => area(n.bounds) > 0 && contains(n.bounds, x, y))
    .sort((a, b) => area(a.bounds) - area(b.bounds) || b.depth - a.depth);
}

export function hitTest(h: Hierarchy, x: number, y: number): UiNode | undefined {
  return nodesAt(h, x, y)[0];
}

/** "com.example:id/login_button" -> "login_button"; "login_button" (Compose testTag) -> itself. */
export function idName(resourceId: string): string {
  const i = resourceId.indexOf(':id/');
  return i === -1 ? resourceId : resourceId.slice(i + 4);
}

export function shortClass(className: string): string {
  return className.slice(className.lastIndexOf('.') + 1);
}

/** Multi-line labels (iOS merges child texts with newlines) joined with " · ". */
export function oneLine(s: string): string {
  return s
    .split(/\s*\n\s*/)
    .filter((part) => part && part !== '•')
    .join(' · ');
}

/** A readable one-line label, e.g. `Button#login_button "Sign in"`. */
export function label(n: UiNode): string {
  let s = shortClass(n.className) || 'node';
  if (n.resourceId) s += `#${idName(n.resourceId)}`;
  const t = oneLine(n.text || n.contentDesc);
  if (t) s += ` "${t.length > 40 ? t.slice(0, 37) + '...' : t}"`;
  return s;
}

/** Ancestors from the root down to (and including) the node. */
export function ancestry(h: Hierarchy, n: UiNode): UiNode[] {
  const chain: UiNode[] = [];
  for (let cur: UiNode | undefined = n; cur; cur = cur.parentId === null ? undefined : h.nodes[cur.parentId]) {
    chain.unshift(cur);
  }
  return chain;
}

/** Nearest ancestor (including the node itself) that has a resource-id: useful when the hit is an unnamed child. */
export function nearestIdentified(h: Hierarchy, n: UiNode): UiNode | undefined {
  return [...ancestry(h, n)].reverse().find((a) => a.resourceId);
}

/** A compact indented outline of the whole screen, for giving an agent the full picture. */
export function outline(h: Hierarchy, maxDepth = Infinity): string {
  const lines: string[] = [];
  for (const n of h.nodes) {
    if (n.depth > maxDepth) continue;
    const b = n.bounds;
    const flags = [n.clickable && 'clickable', n.scrollable && 'scrollable', n.checked && 'checked', !n.enabled && 'disabled']
      .filter(Boolean)
      .join(',');
    lines.push(
      `${'  '.repeat(n.depth)}${label(n)} [${b.x1},${b.y1}][${b.x2},${b.y2}]${flags ? ' (' + flags + ')' : ''}`,
    );
  }
  return lines.join('\n');
}
