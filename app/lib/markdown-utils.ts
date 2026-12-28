// app/lib/markdown-utils.ts
import type { Note } from '../types';

/** Extrait les tags # ou #'tag composé' d’un texte */
export function extractTags(text: string): string[] {
  const regex = /#'([^']+)'|#([\p{L}\p{M}\p{N}_]+)/gu;
  const tags = new Set<string>();
  let match;
  while ((match = regex.exec(text)) !== null) {
    // « page#ancre » et « https://site/#ancre » ne sont pas des tags.
    if (/[\p{L}\p{N}_/&?=.-]$/u.test(text.slice(Math.max(0, match.index - 2), match.index))) continue;
    const tag = match[1] || match[2];
    if (tag) tags.add(tag.trim().toLowerCase());
  }
  return [...tags];
}

/** Forme d'un titre utilisée dans les liens : "Ma Note" → "ma-note" */
export const noteSlug = (title: string) => title.trim().toLowerCase().replace(/\s+/g, '-');

/** Code en bloc ou en ligne (groupe 1), ou lien [[Titre]] (groupe 2). */
const CODE_OR_LINK = /(```[\s\S]*?```|`[^`\n]*`)|\[\[(.+?)\]\]/g;

/** Titres cités par des liens [[Titre]], hors du code. */
export const wikiLinks = (text: string): string[] =>
  [...text.matchAll(CODE_OR_LINK)].flatMap(([, , name]) => name ?? []);

/** Préfixe d'une carte ou d'un objectif, recopié depuis la liste : [P27][K] */
const PREFIX = /^((?:\[(?:K|P\d\d)\])+)[\s-]+/i;

/** Remplace les liens vers le titre `from` (forme noteSlug) par des liens vers `to`. */
export const renameLinks = (text: string, from: string, to: string): string =>
  text.replace(CODE_OR_LINK, (match, code, name) => {
    if (code) return match;
    if (noteSlug(name) === from) return `[[${to}]]`;
    const prefix = name.trim().match(PREFIX);
    return prefix && noteSlug(name.trim().slice(prefix[0].length)) === from
      ? `[[${prefix[1]} ${to}]]`
      : match;
  });

/** Note visée par un lien. Si plusieurs ont ce titre, la première de la liste gagne. */
export function findNote(notes: Note[], slug: string): Note | undefined {
  const find = (s: string) => notes.find((n) => noteSlug(n.title) === s);
  return find(slug) ?? find(slug.replace(PREFIX, ''));
}

/** Comme findNote, pour chercher beaucoup de liens dans la même liste. */
export function noteFinder(notes: Note[]): (slug: string) => Note | undefined {
  const bySlug = new Map<string, Note>();
  for (const n of notes) {
    const slug = noteSlug(n.title);
    if (!bySlug.has(slug)) bySlug.set(slug, n);
  }
  return (slug) => bySlug.get(slug) ?? bySlug.get(slug.replace(PREFIX, ''));
}

/** Pour chaque ligne : appartient-elle à un bloc de code ? */
export function codeRows(rows: string[]): boolean[] {
  let fence = '';
  return rows.map((row) => {
    const mark = row.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    const inside = !!fence || !!mark;
    if (mark && !fence) fence = mark;
    else if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = '';
    return inside;
  });
}

/** Transforme [[Titre]] → [Titre](note:titre), sauf dans le code */
export function renderMarkdown(text: string): string {
  return text.replace(CODE_OR_LINK, (_, code, name) => {
    if (code) return code;
    // Un titre peut contenir des caractères qui couperaient le lien, comme « ) ».
    const target = encodeURIComponent(noteSlug(name)).replace(/[()]/g, (c) =>
      c === '(' ? '%28' : '%29'
    );
    return `[${name}](note:${target})`;
  });
}

/** Titre visé par un lien `note:`, ou null pour un autre lien */
export function noteLinkTarget(href: string | null | undefined): string | null {
  if (!href?.startsWith('note:')) return null;
  try {
    return decodeURIComponent(href.slice('note:'.length));
  } catch {
    return href.slice('note:'.length);
  }
}

/** Ajoute un lien en fin de note, à la suite de ceux qui s'y trouvent déjà. */
export function appendLink(content: string, title: string): string {
  const text = content.trimEnd();
  if (!text) return `[[${title}]]`;
  const last = text.slice(text.lastIndexOf('\n') + 1);
  return `${text}${/^\[\[.+\]\]$/.test(last) ? ' ' : '\n\n'}[[${title}]]`;
}
