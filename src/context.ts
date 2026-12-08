import { ancestry, Hierarchy, label, nearestIdentified, UiNode } from './hierarchy';
import type { SourceRef } from './sourceMap';

export interface Capture {
  hierarchy: Hierarchy;
  screenshot: Buffer;
  activity?: string;
  device?: string;
  platform?: 'android' | 'ios';
  capturedAt: string;
}

/** One numbered pick. Its number is its position in the list, starting at 1. */
export interface Pick {
  node: UiNode;
  note: string;
  sources: SourceRef[];
}

const MAX_SOURCES = 4;
/** Siblings shown per parent in the trimmed tree before collapsing into "... N more". */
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

/**
 * The part of the screen tree that matters for the picks: every ancestor of a pick, each pick's
 * siblings and children, with picks marked `◀ [n]`. Long sibling lists are collapsed.
 */
export function trimmedTree(h: Hierarchy, pickIds: number[]): string {
  const marks = new Map<number, number[]>();
  pickIds.forEach((id, i) => marks.set(id, [...(marks.get(id) ?? []), i + 1]));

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
    const shown = ids.filter((id) => spine.has(id) || (extra.has(id) && area(h.nodes[id]) > 0));
    // Keep every spine node, plus the siblings closest to one, so a pick in a long list keeps its neighbours.
    const spineAt = shown.flatMap((id, i) => (spine.has(id) ? [i] : []));
    const nearest = shown
      .map((id, i) => ({ id, d: spine.has(id) ? -1 : Math.min(...spineAt.map((s) => Math.abs(s - i)), Infinity) }))
      .filter((x) => x.d >= 0)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_SIBLINGS);
    const keep = new Set([...shown.filter((id) => spine.has(id)), ...nearest.map((x) => x.id)]);
    let gap = 0;
    const flush = () => {
      if (gap > 0) lines.push(`${pad}... ${gap} more`);
      gap = 0;
    };
    for (const id of shown) {
      if (!keep.has(id)) {
        gap++;
        continue;
      }
      flush();
      const n = h.nodes[id];
      const f = flags(n);
      const m = marks.get(id);
      lines.push(`${pad}${label(n)}${f ? ` (${f})` : ''}${m ? `  ◀ ${m.map((k) => `[${k}]`).join(' ')}` : ''}`);
      if (spine.has(id)) render(n.childIds, indent + 1);
    }
    flush();
  };
  render(
    h.nodes.filter((n) => n.parentId === null).map((n) => n.id),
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
    const n = p.node;
    const b = n.bounds;
    const note = p.note.trim();
    lines.push(`[${i + 1}] ${label(n)}${note ? ` — ${note}` : ''}`);
    const f = flags(n);
    lines.push(`    ${n.className} · [${b.x1},${b.y1}][${b.x2},${b.y2}]${f ? ` · ${f}` : ''}`);
    if (p.sources.length) {
      const shown = p.sources.slice(0, MAX_SOURCES).map((s) => `${s.file}:${s.line} (${s.kind})`);
      const more = p.sources.length - shown.length;
      lines.push(`    source: ${shown.join(', ')}${more > 0 ? `, +${more} more` : ''}`);
    } else {
      lines.push('    source: not found in this workspace');
    }
    lines.push(`    path: ${ancestry(h, n).map(label).join(' › ')}`);
    if (!n.resourceId) {
      const named = nearestIdentified(h, n);
      if (named) lines.push(`    no ${ios ? 'accessibility identifier' : 'resource id'}; nearest named ancestor: ${label(named)}`);
    }
  });

  lines.push('', 'Screen hierarchy around the picks:', trimmedTree(h, picks.map((p) => p.node.id)));
  return lines.join('\n');
}
