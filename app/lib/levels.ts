import type { Note } from '../types';
import type { Way } from './outline';
import { BOX, COLUMN, GAP, INDENT, inColumns, linkTree, type LinkGraph, type Twig } from './tree';

/** Élément de la carte. Une fois placé, il n'en bouge plus. */
type Node = {
  twig: Twig;
  parent?: Node;
  above: Node[];
  below: Node[];
  /** Colonne, 0 pour la note de départ. */
  col: number;
  y: number;
};

const STEP = BOX + GAP;

/** Place libre la plus proche de y dans une colonne. */
function freeSpot(y: number, taken: number[]): number {
  const free = (at: number) => taken.every((t) => Math.abs(t - at) >= STEP);
  for (let d = 0; ; d += GAP) {
    if (free(y + d)) return y + d;
    if (free(y - d)) return y - d;
  }
}

/**
 * Carte d'un parcours : la note de départ et ses niveaux, puis ce que chaque note
 * ouverte ensuite y a ajouté. Ce qui était déjà placé garde sa place.
 */
function explore(graph: LinkGraph, trail: string[], depth: number): Map<string, Node> {
  const nodes = new Map<string, Node>();
  const start = graph.notes.get(trail[0]);
  if (!start) return nodes;
  const root: Node = { twig: { key: start.id, label: '', note: start, children: [] }, above: [], below: [], col: 0, y: 0 };
  nodes.set(start.id, root);

  trail.forEach((id, step) => {
    const from = nodes.get(id);
    if (!from) return; // lien effacé depuis
    const { above, below } = linkTree(graph, id, depth);
    const added: Node[] = [];
    let parents: [Node, Twig[], 1 | -1][] = [[from, above, -1], [from, below, 1]];
    while (parents.length) {
      parents = parents.flatMap(([parent, twigs, dir]) => {
        const fresh = twigs.filter((t) => !nodes.has(t.key));
        fresh.forEach((twig, i) => {
          const node: Node = { twig, parent, above: [], below: [], col: parent.col + dir, y: 0 };
          if (step) {
            const taken = [...nodes.values()].filter((n) => n.col === node.col).map((n) => n.y);
            node.y = freeSpot(parent.y + (i - (fresh.length - 1) / 2) * STEP, taken);
          }
          (dir < 0 ? parent.above : parent.below).push(node);
          nodes.set(twig.key, node);
          added.push(node);
        });
        return twigs.map((t): [Node, Twig[], 1 | -1] => [nodes.get(t.key)!, t.children, dir]);
      });
    }
    if (!step) {
      // Départ : arbre régulier, chaque note en face de ses liens.
      const { spots } = inColumns(root.twig, above, below, 0, 0);
      const y = new Map(spots.map((s) => [s.twig, s.y]));
      for (const n of added) n.y = y.get(n.twig)! - y.get(root.twig)!;
    }
  });
  return nodes;
}

/** Parcours après l'ouverture d'une note : prolongé si elle est sur la carte, sinon repris d'elle. */
export function follow(graph: LinkGraph, trail: string[], id: string, depth: number): string[] {
  if (trail.includes(id)) return trail;
  return explore(graph, trail, depth).has(id) ? [...trail, id] : [id];
}

export type LevelSpot = {
  key: string;
  label: string;
  note?: Note;
  x: number;
  y: number;
  w: number;
  /** Relation avec la note ouverte ; absente pour elle-même. */
  way?: Way;
  open: boolean;
  /** Hors des niveaux de la note ouverte : gardée en transparence. */
  far: boolean;
};
/** way : sens de la flèche le long du tracé. color : relation avec la note ouverte. */
export type LevelEdge = { key: string; path: string; way: Way; color: Way; far: boolean; dashed: boolean };

/** En dessous, la carte se lit de haut en bas. */
const WIDE = 600;
const EDGE = 16; // marge droite des liens ajoutés, de haut en bas

export function levelMap(graph: LinkGraph, trail: string[], open: string, depth: number, width: number) {
  let nodes = explore(graph, trail, depth);
  if (!nodes.has(open)) nodes = explore(graph, [open], depth);
  const all = [...nodes.values()];

  // Niveaux de la note ouverte : ce qui reste bien visible, et ses liens.
  const near = new Map<string, Way | undefined>([[open, undefined]]);
  const links = new Map<string, { from: string; to: string; way: Way }>();
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const walk = (from: string, twigs: Twig[]) => {
    for (const t of twigs) {
      near.set(t.key, t.way);
      links.set(pair(from, t.key), { from, to: t.key, way: t.way! });
      walk(t.key, t.children);
    }
  };
  const around = linkTree(graph, open, depth);
  walk(open, around.above);
  walk(open, around.below);

  const at = new Map<Node, { x: number; y: number; w: number }>();
  const columns = width >= WIDE;
  if (columns) {
    const w = Math.min(180, Math.max(130, (width - 4 * COLUMN) / 5));
    const top = Math.min(...all.map((n) => n.y));
    const left = Math.min(...all.map((n) => n.col));
    // Départ au milieu : ajouter des colonnes à droite ne décale rien.
    const x0 = Math.max((width - w) / 2, -left * (w + COLUMN));
    for (const n of all) at.set(n, { x: x0 + n.col * (w + COLUMN), y: n.y - top, w });
  } else {
    let row = 0;
    const put = (n: Node, level: number) => {
      n.above.forEach((c) => put(c, level + 1));
      const x = level * INDENT;
      at.set(n, { x, y: row++ * STEP, w: Math.max(150, Math.min(420, width - EDGE) - x) });
      n.below.forEach((c) => put(c, level + 1));
    };
    put(all[0], 0);
  }

  const edges: LevelEdge[] = [];
  const mid = (n: Node) => at.get(n)!.y + BOX / 2;
  const curve = (a: Node, b: Node) => {
    const [p, q] = [at.get(a)!, at.get(b)!];
    if (!columns || p.x === q.x) {
      // Côte à côte dans la même colonne : par la droite.
      const [x1, x2] = [p.x + p.w, q.x + q.w];
      const out = Math.max(x1, x2) + EDGE - 4;
      return `M${x1} ${mid(a)}H${out}V${mid(b)}H${x2}`;
    }
    const [x1, x2] = p.x < q.x ? [p.x + p.w, q.x] : [p.x, q.x + q.w];
    const half = (x1 + x2) / 2;
    return `M${x1} ${mid(a)}C${half} ${mid(a)} ${half} ${mid(b)} ${x2} ${mid(b)}`;
  };
  for (const n of all) {
    if (!n.parent) continue;
    const key = pair(n.parent.twig.key, n.twig.key);
    const link = links.get(key);
    links.delete(key);
    const [p, q] = [at.get(n.parent)!, at.get(n)!];
    const path = columns
      ? curve(n.parent, n)
      : `M${p.x + INDENT / 2} ${p.y < q.y ? p.y + BOX : p.y}V${mid(n)}H${q.x}`;
    edges.push({ key, path, way: n.twig.way!, color: link?.way ?? n.twig.way!, far: !link, dashed: !n.twig.note });
  }
  // Liens de la note ouverte entre notes déjà placées ailleurs.
  for (const [key, { from, to, way }] of links) {
    edges.push({ key, path: curve(nodes.get(from)!, nodes.get(to)!), way, color: way, far: false, dashed: false });
  }

  const spots: LevelSpot[] = all.map((n) => {
    const { key, label, note } = n.twig;
    return {
      key, label, note, ...at.get(n)!,
      way: near.has(key) ? near.get(key) : n.twig.way,
      open: key === open,
      far: !near.has(key),
    };
  });
  return {
    spots,
    edges,
    width: Math.max(width, ...spots.map((s) => s.x + s.w + (columns ? 0 : EDGE))),
    height: Math.max(...spots.map((s) => s.y)) + BOX,
  };
}
