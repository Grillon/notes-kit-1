import type { Note } from '../types';
import { codeRows, findNote, noteSlug, wikiLinks } from './markdown-utils';

/** Nœud de la carte mentale. link : titre de la note visée. */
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
    // Paragraphe : seuls ses liens figurent sur la carte.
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
