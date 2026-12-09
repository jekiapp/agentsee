import { ancestry, Bounds, Hierarchy, label, UiNode } from './hierarchy';
import type { SourceRef } from './sourceMap';

export interface Capture {
  hierarchy: Hierarchy;
  screenshot: Buffer;
  activity?: string;
  device?: string;
  platform?: 'android' | 'ios';
  capturedAt: string;
}

/** A picked element. A pick's number is its position in the list, starting at 1. */
export interface ElementPick {
  node: UiNode;
  note: string;
  sources: SourceRef[];
}

/** An area the user dragged, for things the tree has no element for, e.g. a SwiftUI card. */
export interface AreaPick {
  area: Bounds;
  note: string;
  /** The elements inside the area, from `elementsIn`. */
  elements: { node: UiNode; sources: SourceRef[] }[];
}

export type Pick = ElementPick | AreaPick;

/** Elements listed for one area. */
const MAX_AREA_ELEMENTS = 15;
/** How much of an element must be inside a dragged area to count: a drag is rarely exact. */
const MIN_INSIDE = 0.6;

const MAX_SOURCES = 4;
/** Siblings shown per parent in the trimmed tree; the ones furthest from a pick are left out. */
const MAX_SIBLINGS = 12;

function flags(n: UiNode): string {
  return [
    n.clickable && 'clickable',
    n.scrollable && 'scrollable',
    n.focused && 'focused',
    n.checkable && (n.checked ? 'checked' : 'unchecked'),
    n.selected && 'selected',
    !n.enabled && 'disabled',
    n.password && 'password',
  ]
    .filter(Boolean)
    .join(', ');
}

const area = (n: UiNode) => Math.max(0, n.bounds.x2 - n.bounds.x1) * Math.max(0, n.bounds.y2 - n.bounds.y1);

/** Whether a neighbour says anything: a bare "Image" or "View" only adds noise. */
const named = (n: UiNode) => !!(n.resourceId || n.text.trim() || n.contentDesc.trim());

const size = (b: Bounds) => Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);

/** The elements with an id or text that lie (mostly) inside an area, in document order. */
export function elementsIn(h: Hierarchy, r: Bounds): UiNode[] {
  return h.nodes
    .filter((n) => {
      const b = n.bounds;
      const inside = size({ x1: Math.max(b.x1, r.x1), y1: Math.max(b.y1, r.y1), x2: Math.min(b.x2, r.x2), y2: Math.min(b.y2, r.y2) });
      return named(n) && area(n) > 0 && inside >= area(n) * MIN_INSIDE;
    })
    .slice(0, MAX_AREA_ELEMENTS);
}

/** The smallest element that holds the whole area, if it is something more specific than the screen root. */
function enclosing(h: Hierarchy, r: Bounds): UiNode | undefined {
  const holds = h.nodes.filter(
    (n) => n.parentId !== null && n.bounds.x1 <= r.x1 && n.bounds.y1 <= r.y1 && n.bounds.x2 >= r.x2 && n.bounds.y2 >= r.y2,
  );
  return holds.sort((a, b) => area(a) - area(b) || b.depth - a.depth)[0];
}

/** Ancestors named in a pick's short path. */
const PATH_LENGTH = 3;

/** An id the app gave, not one of Android's own such as android:id/content. */
const ownId = (n: UiNode) => !!n.resourceId && !n.resourceId.startsWith('android:');

/** The nearest ancestors worth naming, outermost first. The screen root never says anything. */
function shortPath(chain: UiNode[]): string {
  const inner = chain.filter((n) => n.parentId !== null);
  const withId = inner.filter(ownId);
  return (withId.length ? withId : inner).slice(-PATH_LENGTH).map(label).join(' › ');
}

/** Where a pick's part of the tree starts: its nearest ancestor with an id, else its parent. */
function treeRoot(h: Hierarchy, n: UiNode): UiNode {
  const above = ancestry(h, n).slice(0, -1);
  return [...above].reverse().find(ownId) ?? above[above.length - 1] ?? n;
}

/**
 * The part of the screen tree that matters for the picks: from each pick's nearest named ancestor
 * down to the pick, its siblings and children, with picks marked `◀ [n]`. Elements with no id or
 * text are left out, and long sibling lists are cut to the ones nearest a pick.
 */
export function trimmedTree(h: Hierarchy, picks: (number | number[])[]): string {
  // One entry per pick: its element, or the elements inside its area.
  const marks = new Map<number, number[]>();
  picks.forEach((ids, i) => {
    for (const id of [ids].flat()) marks.set(id, [...(marks.get(id) ?? []), i + 1]);
  });
  const pickIds = [...marks.keys()];

  // Nodes that must appear: picks and their ancestors.
  const spine = new Set<number>();
  for (const id of pickIds) for (const a of ancestry(h, h.nodes[id])) spine.add(a.id);
  // Context around each pick: its siblings and its own children.
  const extra = new Set<number>();
  for (const id of pickIds) {
    const n = h.nodes[id];
    const siblings = n.parentId === null ? h.nodes.filter((x) => x.parentId === null) : h.nodes[n.parentId].childIds.map((c) => h.nodes[c]);
    for (const s of siblings) extra.add(s.id);
    for (const c of n.childIds) extra.add(c);
  }

  const lines: string[] = [];
  const render = (ids: number[], indent: number) => {
    const pad = '  '.repeat(indent);
    const shown = ids.filter((id) => spine.has(id) || (extra.has(id) && area(h.nodes[id]) > 0 && named(h.nodes[id])));
    // Keep every spine node, plus the siblings closest to one, so a pick in a long list keeps its neighbours.
    const spineAt = shown.flatMap((id, i) => (spine.has(id) ? [i] : []));
    const nearest = shown
      .map((id, i) => ({ id, d: spine.has(id) ? -1 : Math.min(...spineAt.map((s) => Math.abs(s - i)), Infinity) }))
      .filter((x) => x.d >= 0)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_SIBLINGS);
    const keep = new Set([...shown.filter((id) => spine.has(id)), ...nearest.map((x) => x.id)]);
    for (const id of shown) {
      if (!keep.has(id)) continue;
      const n = h.nodes[id];
      const f = flags(n);
      const m = marks.get(id);
      lines.push(`${pad}${label(n)}${f ? ` (${f})` : ''}${m ? `  ◀ ${m.map((k) => `[${k}]`).join(' ')}` : ''}`);
      if (spine.has(id)) render(n.childIds, indent + 1);
    }
  };
  const roots = new Set(pickIds.map((id) => treeRoot(h, h.nodes[id]).id));
  // A root inside another root's part of the tree is already shown there.
  const outermost = [...roots].filter((id) => !ancestry(h, h.nodes[id]).some((a) => a.id !== id && roots.has(a.id) && spine.has(a.id)));
  render(
    outermost.sort((a, b) => a - b),
    0,
  );
  return lines.join('\n');
}

/** The text that goes into the chat after the annotated screenshot. */
export function chatText(capture: Capture, picks: Pick[]): string {
  const h = capture.hierarchy;
  const ios = capture.platform === 'ios';
  const where = [capture.activity && `from \`${capture.activity}\``, capture.device && `on ${capture.device}`].filter(Boolean).join(' ');
  const lines = [
    `${ios ? 'iOS' : 'Android'} UI components picked with AgentSee${where ? ` ${where}` : ''}. The red numbered boxes in the screenshot match [n] below.`,
    ...(ios
      ? ['iOS elements come from the accessibility tree: Button/Text/... are accessibility roles, #name is the accessibility identifier, and bounds are screenshot pixels.']
      : []),
    '',
  ];

  picks.forEach((p, i) => {
    const note = p.note.trim();
    if ('area' in p) {
      const r = p.area;
      lines.push(`[${i + 1}] Selected area${note ? ` — ${note}` : ''}`);
      lines.push(`    [${r.x1},${r.y1}][${r.x2},${r.y2}]`);
      if (p.elements.length) {
        lines.push('    the box has these components:');
        for (const e of p.elements) {
          const s = e.sources[0];
          lines.push(`      - ${label(e.node)}${s ? ` · source: ${s.file}:${s.line} (${s.kind})` : ''}`);
        }
      } else {
        lines.push('    the box has no component with an id or text');
      }
      const outer = enclosing(h, r);
      if (outer) lines.push(`    inside: ${shortPath(ancestry(h, outer)) || label(outer)}`);
      return;
    }
    const n = p.node;
    const b = n.bounds;
    lines.push(`[${i + 1}] ${label(n)}${note ? ` — ${note}` : ''}`);
    const f = flags(n);
    lines.push(`    ${n.className} · [${b.x1},${b.y1}][${b.x2},${b.y2}]${f ? ` · ${f}` : ''}`);
    const here = p.sources.filter((s) => !s.elsewhere).slice(0, MAX_SOURCES);
    const elsewhere = p.sources.filter((s) => s.elsewhere).slice(0, MAX_SOURCES);
    lines.push(`    source: ${here.length ? here.map((s) => `${s.file}:${s.line} (${s.kind})`).join(', ') : 'not found in this workspace'}`);
    if (elsewhere.length) lines.push(`    same id elsewhere: ${elsewhere.map((s) => `${s.file}:${s.line}`).join(', ')}`);
    const within = shortPath(ancestry(h, n).slice(0, -1));
    if (within) lines.push(`    in: ${within}`);
  });

  const tree = trimmedTree(
    h,
    picks.map((p) => ('area' in p ? p.elements.map((e) => e.node.id) : p.node.id)),
  );
  if (tree) lines.push('', 'Screen hierarchy around the picks (nearby elements only):', tree);
  return lines.join('\n');
}
