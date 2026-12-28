import type { Note } from '../types';
import { CARD_TEMPLATE } from './kanban';
import { codeRows, extractTags, noteFinder, noteSlug, wikiLinks } from './markdown-utils';
import { GOAL_TEMPLATE } from './plan';
import { linkGraph } from './tree';

/** Note qui semble liée à une autre sans que rien ne le dise, et pourquoi. */
export type Resonance = { id: string; score: number; reasons: string[] };

export const MOST = 5;
/** En dessous, l'indice est trop mince pour être montré. */
const ENOUGH = 1;
/** Poids d'un titre écrit en toutes lettres : l'indice le plus sûr. */
const NAMED = 4;
/** Un tag ou une note commune pèse d'autant moins qu'il est partagé : 3 pour deux notes, 1 pour six. */
const weight = (holders: number) => 6 / holders;

const TEMPLATE_ROWS = new Set(
  `${CARD_TEMPLATE}\n${GOAL_TEMPLATE}`.split('\n').map((r) => r.trim()).filter((r) => r.startsWith('#'))
);

/** Sans casse ni accents. */
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]+/g, '').toLowerCase();
/** Mots du texte, entourés d'espaces : « refonte du site ». */
const words = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Ce qu'on a écrit soi-même : ni code, ni liens, ni tags, ni titres des modèles. */
function prose(content: string): string {
  const rows = content.split('\n');
  const code = codeRows(rows);
  const text = rows.filter((r, i) => !code[i] && !TEMPLATE_ROWS.has(r.trim())).join('\n');
  // Un mot factice à la place : les mots de part et d'autre ne se suivent pas.
  return words(text.replace(/`[^`\n]*`|\[\[.+?\]\]|https?:\/\/\S+|\]\([^)]*\)|#'[^']+'|#[\p{L}\p{M}\p{N}_]+/gu, ' zzz '));
}

/** Paires de notes à ne plus proposer. */
export const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Notes qui résonnent avec celle-ci, les plus fortes d'abord. Trois indices : un
 * titre écrit sans lien, des tags rares en commun, des notes liées en commun.
 * Les mêmes notes donnent toujours le même résultat.
 */
export function resonances(notes: Note[], id: string, ignored: ReadonlySet<string>): Resonance[] {
  const open = notes.find((n) => n.id === id);
  if (!open) return [];
  const { out, into } = linkGraph(notes);
  const find = noteFinder(notes);
  const linkedTo = (n: string) => new Set([...(out.get(n)?.keys() ?? []), ...(into.get(n) ?? []).map((x) => x.id)]);
  const mine = linkedTo(id);

  // Combien de notes portent chaque tag, combien sont liées à chaque note.
  const tags = new Map(notes.map((n) => [n.id, extractTags(n.content)]));
  const holders = new Map<string, number>();
  for (const list of tags.values()) for (const t of list) holders.set(t, (holders.get(t) ?? 0) + 1);
  const names = new Map(notes.map((n) => [n.id, n.title]));
  const degree = new Map<string, number>();
  for (const n of notes) {
    for (const [key, { title }] of out.get(n.id) ?? []) {
      if (!names.has(key)) names.set(key, title); // lien sans cible : un sujet commun aussi
    }
    for (const key of linkedTo(n.id)) degree.set(key, (degree.get(key) ?? 0) + 1);
  }

  const text = prose(open.content);
  const title = words(open.title);
  // Une recherche rapide écarte la plupart des notes avant de les lire en détail.
  const longest = title.trim().split(' ').sort((a, b) => b.length - a.length)[0];
  const named = (t: string) => t.trim().length >= 4 && /\p{L}/u.test(t);
  const myTags = tags.get(id)!;

  return notes
    .flatMap((n) => {
      if (n.id === id || mine.has(n.id) || ignored.has(pairOf(id, n.id))) return [];
      // [[Titre]] doit pouvoir mener à cette note, et pas à une autre du même titre.
      if (!n.title.trim() || find(noteSlug(wikiLinks(`[[${n.title}]]`)[0] ?? ''))?.id !== n.id) return [];
      let score = 0;
      const reasons: string[] = [];
      if (named(words(n.title)) && text.includes(words(n.title))) {
        score += NAMED;
        reasons.push('Son titre est écrit dans cette note');
      }
      if (named(title) && fold(n.content).includes(longest) && prose(n.content).includes(title)) {
        score += NAMED;
        reasons.push('Elle écrit le titre de cette note');
      }
      const shared = (keys: string[], count: Map<string, number>) =>
        keys
          .map((key) => ({ key, points: weight(count.get(key)!) }))
          .sort((a, b) => b.points - a.points || a.key.localeCompare(b.key));
      const theirTags = new Set(tags.get(n.id));
      const common = shared(myTags.filter((t) => theirTags.has(t)), holders);
      const theirs = linkedTo(n.id);
      const around = shared([...mine].filter((key) => theirs.has(key)), degree);
      for (const { points } of [...common, ...around]) score += points;
      const few = (list: { key: string }[], show: (key: string) => string) =>
        list.slice(0, 3).map(({ key }) => show(key)).join(', ') + (list.length > 3 ? '…' : '');
      if (common.length) {
        reasons.push(`${common.length > 1 ? 'Tags communs' : 'Tag commun'} : ${few(common, (t) => `#${t}`)}`);
      }
      if (around.length) {
        reasons.push(`${around.length > 1 ? 'Liées toutes deux à' : 'Liée aussi à'} : ${few(around, (key) => names.get(key) || '(sans titre)')}`);
      }
      return score >= ENOUGH ? [{ id: n.id, score, reasons }] : [];
    })
    .sort((a, b) => b.score - a.score || names.get(a.id)!.localeCompare(names.get(b.id)!) || a.id.localeCompare(b.id))
    .slice(0, MOST);
}

/** Ajoute un lien en fin de note, à la suite de ceux qui s'y trouvent déjà. */
export function appendLink(content: string, title: string): string {
  const text = content.trimEnd();
  if (!text) return `[[${title}]]`;
  const last = text.slice(text.lastIndexOf('\n') + 1);
  return `${text}${/^\[\[.+\]\]$/.test(last) ? ' ' : '\n\n'}[[${title}]]`;
}

const KEY = process.env.APP_DEV ? 'portable-notes-dev-ignored' : 'portable-notes-ignored';

/** Propositions ignorées, gardées sur cet appareil. */
export function readIgnored(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

export function writeIgnored(pairs: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pairs));
  } catch {} // elles reviendront : sans gravité
}
