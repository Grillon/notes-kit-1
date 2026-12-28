import type { Note } from '../types';
import { noteLabel } from './kanban';
import { extractTags, noteFinder, noteSlug, wikiLinks } from './markdown-utils';
import type { Way } from './outline';

/** Élément d'une mindmap en arbre : une note, un tag, un lien sans cible ou « + 12 autres ». */
export type Twig = {
  key: string;
  label: string;
  note?: Note;
  tag?: string;
  /** Tag dont il reste des notes à déplier. */
  more?: string;
  /** Sens du lien avec l'élément qui le porte. */
  way?: Way;
  children: Twig[];
};

type Open = Pick<Note, 'id' | 'content'>;

/**
 * Liens d'une note sur plusieurs niveaux : au-dessus les notes qui la citent,
 * celles qui citent ces dernières… ; en dessous celles qu'elle cite, et ainsi de suite.
 * Chaque note n'apparaît qu'une fois, au plus près : les liens peuvent tourner en rond.
 */
export function linkTree(notes: Note[], open: Open, depth: number): { above: Twig[]; below: Twig[] } {
  const find = noteFinder(notes);
  const out = new Map<string, Map<string, { title: string; note?: Note }>>();
  const into = new Map<string, Note[]>();
  for (const n of notes) {
    const cited = new Map<string, { title: string; note?: Note }>();
    for (const title of wikiLinks(n.content)) {
      const target = find(noteSlug(title));
      const key = target?.id ?? `?${noteSlug(title)}`;
      if (key === n.id || cited.has(key)) continue;
      cited.set(key, { title, note: target });
      if (target) into.set(target.id, [...(into.get(target.id) ?? []), n]);
    }
    out.set(n.id, cited);
  }

  const seen = new Set([open.id]);
  const above: Twig[] = [];
  const below: Twig[] = [];
  let up = [{ id: open.id, into: above }];
  let down = [{ id: open.id, into: below }];
  const add = (list: Twig[], key: string, title: string, note: Note | undefined, way: Way) => {
    seen.add(key);
    const twig: Twig = { key, label: note ? noteLabel(note) : title, note, way, children: [] };
    list.push(twig);
    return { id: key, into: twig.children };
  };
  for (let level = 0; level < depth; level++) {
    down = down.flatMap(({ id, into: list }) =>
      [...(out.get(id) ?? [])]
        .filter(([key]) => !seen.has(key))
        .map(([key, { title, note }]) => add(list, key, title, note, out.get(key)?.has(id) ? 'both' : 'out'))
    );
    up = up.flatMap(({ id, into: list }) =>
      (into.get(id) ?? [])
        .filter((n) => !seen.has(n.id))
        .map((n) => add(list, n.id, n.title, n, out.get(id)?.has(n.id) ? 'both' : 'in'))
    );
  }
  return { above, below };
}

/** Notes montrées derrière un tag avant de le déplier. */
const FEW = 5;

const tagged = (notes: Note[], tag: string, under = ''): Twig[] =>
  notes
    .filter((n) => extractTags(n.content).includes(tag))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((n) => ({ key: `${under}${n.id}`, label: noteLabel(n), note: n, children: [] }));

/** Tags d'une note et, derrière chacun, les autres notes qui le portent. */
export function tagTree(notes: Note[], open: Open, unfolded: string[]): Twig[] {
  const others = notes.filter((n) => n.id !== open.id);
  return extractTags(open.content).map((tag) => {
    const all = tagged(others, tag, `#${tag}/`);
    const shown = unfolded.includes(tag) ? all : all.slice(0, FEW);
    const rest = all.length - shown.length;
    return {
      key: `#${tag}`,
      label: `#${tag}`,
      tag,
      children: rest
        ? [...shown, { key: `#${tag}/+`, label: `+ ${rest} autre${rest > 1 ? 's' : ''}`, more: tag, children: [] }]
        : shown,
    };
  });
}

/** Toutes les notes d'un tag. */
export const tagNotes = (notes: Note[], tag: string): Twig[] => tagged(notes, tag);

/** x, y : coin haut gauche du cadre. */
export type Spot = { twig: Twig; x: number; y: number; w: number };
export type Edge = { key: string; path: string; way?: Way; dashed: boolean };
export type Layout = { spots: Spot[]; edges: Edge[]; height: number };

export const BOX = 40;
const GAP = 8;
const COLUMN = 32; // entre deux colonnes, place des flèches
const INDENT = 22;

const depthOf = (twigs: Twig[]): number =>
  twigs.length ? 1 + Math.max(...twigs.map((t) => depthOf(t.children))) : 0;

/**
 * Place l'arbre dans la largeur donnée : en colonnes, above à gauche et below à
 * droite, ou de haut en bas si les cadres deviennent trop étroits.
 * split : below peut se partager entre les deux côtés.
 */
export function layout(root: Twig, above: Twig[], below: Twig[], width: number, split = false): Layout {
  const half = Math.ceil(below.length / 2);
  const tries = split && below.length > 1 ? [[below.slice(0, half), below.slice(half)], [above, below]] : [[above, below]];
  for (const [left, right] of tries) {
    const columns = depthOf(left) + 1 + depthOf(right);
    const w = Math.min(180, (width - (columns - 1) * COLUMN) / columns);
    if (w >= 115) return inColumns(root, left, right, width, w);
  }
  return inRows(root, above, below, width);
}

function inColumns(root: Twig, left: Twig[], right: Twig[], width: number, w: number): Layout {
  const spots: Spot[] = [];
  const edges: ((top: number) => Edge)[] = [];
  const total = (depthOf(left) + 1 + depthOf(right)) * (w + COLUMN) - COLUMN;
  const x0 = (width - total) / 2 + depthOf(left) * (w + COLUMN);

  /** Place un côté, centré sur la note. */
  const side = (twigs: Twig[], dir: 1 | -1) => {
    let next = 0;
    const placed: Spot[] = [];
    const links: [Twig | null, Twig][] = [];
    const y = new Map<Twig, number>();
    const put = (twig: Twig, level: number): number => {
      const ys = twig.children.map((c) => {
        links.push([twig, c]);
        return put(c, level + 1);
      });
      const at = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : next++ * (BOX + GAP);
      y.set(twig, at);
      placed.push({ twig, x: x0 + dir * level * (w + COLUMN), y: at, w });
      return at;
    };
    const ys = twigs.map((t) => {
      links.push([null, t]);
      return put(t, 1);
    });
    const middle = ys.length ? (ys[0] + ys[ys.length - 1]) / 2 : 0;
    placed.forEach((s) => spots.push({ ...s, y: s.y - middle }));
    const xs = new Map(placed.map((s) => [s.twig, s.x]));
    for (const [from, to] of links) {
      const x1 = (from ? xs.get(from)! : x0) + (dir > 0 ? w : 0);
      const x2 = xs.get(to)! + (dir > 0 ? 0 : w);
      const y1 = (from ? y.get(from)! - middle : 0) + BOX / 2;
      const y2 = y.get(to)! - middle + BOX / 2;
      const mid = (x1 + x2) / 2;
      edges.push((top) => ({
        key: to.key,
        path: `M${x1} ${y1 - top}C${mid} ${y1 - top} ${mid} ${y2 - top} ${x2} ${y2 - top}`,
        way: to.way,
        dashed: isMissing(to),
      }));
    }
  };
  side(left, -1);
  side(right, 1);
  spots.push({ twig: root, x: x0, y: 0, w });
  const top = Math.min(...spots.map((s) => s.y));
  const bottom = Math.max(...spots.map((s) => s.y)) + BOX;
  return {
    spots: spots.map((s) => ({ ...s, y: s.y - top })),
    edges: edges.map((e) => e(top)),
    height: bottom - top,
  };
}

/** Lignes décalées : au-dessus de la note ce qui la cite, en dessous ce qu'elle cite. */
function inRows(root: Twig, above: Twig[], below: Twig[], width: number): Layout {
  type Row = { twig: Twig; level: number; parent?: Twig };
  const upward = (twig: Twig, level: number, parent: Twig): Row[] => [
    ...twig.children.flatMap((c) => upward(c, level + 1, twig)),
    { twig, level, parent },
  ];
  const downward = (twig: Twig, level: number, parent: Twig): Row[] => [
    { twig, level, parent },
    ...twig.children.flatMap((c) => downward(c, level + 1, twig)),
  ];
  const rows: Row[] = [
    ...above.flatMap((t) => upward(t, 1, root)),
    { twig: root, level: 0 },
    ...below.flatMap((t) => downward(t, 1, root)),
  ];
  const spots = rows.map(({ twig, level }, i) => ({
    twig, x: level * INDENT, y: i * (BOX + GAP), w: Math.min(420, width) - level * INDENT,
  }));
  const at = new Map(spots.map((s) => [s.twig, s]));
  const edges = rows.flatMap(({ twig, parent }) => {
    if (!parent) return [];
    const [from, to] = [at.get(parent)!, at.get(twig)!];
    const y = from.y < to.y ? from.y + BOX : from.y;
    return { key: twig.key, path: `M${from.x + INDENT / 2} ${y}V${to.y + BOX / 2}H${to.x}`, way: twig.way, dashed: isMissing(twig) };
  });
  return { spots, edges, height: rows.length * (BOX + GAP) - GAP };
}

/** Lien vers une note qui n'existe pas. */
export const isMissing = (t: Twig) => !!t.way && !t.note;
