import type { Note } from '../types';
import { codeRows, findNote, noteSlug, wikiLinks } from './markdown-utils';

/** Branche de l’index. link : titre de la note visée. */
export type Branch = { label: string; link?: string; done?: boolean; children: Branch[] };

/** Texte lisible d'un passage Markdown. */
const plain = (text: string) =>
  text
    .replace(/\[\[(.+?)\]\]/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)(\{[^}]*\})?/g, '$1')
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, '$2')
    .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s).,;:!?])/g, '$1$3')
    .trim();

/** Un passage : un lien seul est cliquable, plusieurs deviennent des sous-branches. */
function branch(text: string): Branch {
  const links = wikiLinks(text);
  const label = plain(text);
  if (links.length === 1 && plain(links[0]) === label) return { label, link: links[0], children: [] };
  return { label, children: links.map((l) => ({ label: l, link: l, children: [] })) };
}

/** Profondeur des listes, toujours sous celle des titres (1 à 6). */
const LIST = 10;

/** Plan d'une note : titres, listes imbriquées, et liens vers d'autres notes. */
export function outline(content: string): Branch[] {
  const root: Branch = { label: '', children: [] };
  const path = [{ depth: 0, node: root }];
  const add = (depth: number, node: Branch) => {
    while (path[path.length - 1].depth >= depth) path.pop();
    path[path.length - 1].node.children.push(node);
    path.push({ depth, node });
  };
  const rows = content.split('\n');
  const code = codeRows(rows);
  rows.forEach((row, i) => {
    if (code[i]) return;
    const heading = row.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      if (plain(heading[2])) add(heading[1].length, branch(heading[2]));
      return;
    }
    const item = row.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\](?:\s+|$))?(.*)$/);
    if (item) {
      if (!plain(item[3])) return;
      const node = branch(item[3]);
      if (item[2]) node.done = item[2] !== ' ';
      add(LIST + item[1].replace(/\t/g, '    ').length, node);
      return;
    }
    // Paragraphe : seuls ses liens figurent dans l’index.
    if (/^\S/.test(row)) while (path[path.length - 1].depth >= LIST) path.pop();
    for (const link of wikiLinks(row)) {
      path[path.length - 1].node.children.push({ label: link, link, children: [] });
    }
  });
  return root.children;
}

/** Notes qui contiennent un lien vers celle-ci. */
export const citedBy = (notes: Note[], id: string): Note[] =>
  notes.filter(
    (n) => n.id !== id && wikiLinks(n.content).some((l) => findNote(notes, noteSlug(l))?.id === id)
  );

/** Citée (out), citante (in) ou les deux. */
export type Way = 'out' | 'in' | 'both';

/** Note reliée à une autre. note absente : lien sans cible. */
export type Neighbour = { title: string; note?: Note; way: Way };

/** Notes reliées directement à celle-ci, dans les deux sens. */
export function neighbours(notes: Note[], note: Note): Neighbour[] {
  const found = new Map<string, Neighbour>();
  for (const title of wikiLinks(note.content)) {
    const target = findNote(notes, noteSlug(title));
    if (target?.id === note.id) continue;
    const key = target?.id ?? `?${noteSlug(title)}`;
    if (!found.has(key)) found.set(key, { title: target?.title ?? title, note: target, way: 'out' });
  }
  for (const n of citedBy(notes, note.id)) {
    found.set(n.id, { title: n.title, note: n, way: found.has(n.id) ? 'both' : 'in' });
  }
  return [...found.values()];
}

/** Espace laissé entre deux notes de la carte. */
const GAP = 12;

/**
 * Place n notes autour du centre (0, 0) : en ellipse, ou sur deux colonnes
 * quand elles sont trop nombreuses pour la largeur. Aucune n'en recouvre une autre.
 */
export function around(n: number, width: number, box: { w: number; h: number }) {
  const rx = (width - box.w) / 2;
  const spots = (ry: number) =>
    Array.from({ length: n }, (_, i) => {
      const angle = (2 * Math.PI * i) / n - Math.PI / 2;
      return { x: rx * Math.cos(angle), y: ry * Math.sin(angle) };
    });
  const free = (at: { x: number; y: number }[]) =>
    [{ x: 0, y: 0 }, ...at].every((a, i, all) =>
      all.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= box.w + GAP || Math.abs(a.y - b.y) >= box.h + GAP)
    );
  for (let ry = 100; ry <= 300; ry += 20) if (free(spots(ry))) return spots(ry);
  const rows = Math.ceil(n / 2);
  return Array.from({ length: n }, (_, i) => ({
    x: i % 2 ? rx : -rx,
    y: (Math.floor(i / 2) - (rows - 1) / 2) * (box.h + GAP),
  }));
}
