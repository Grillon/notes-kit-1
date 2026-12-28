import type { Note } from '../types';
import { CARD_TEMPLATE } from './kanban';
import { codeRows, extractTags, noteFinder, noteSlug, wikiLinks } from './markdown-utils';
import { GOAL_TEMPLATE } from './plan';
import { linkGraph } from './tree';

/** Note qui semble liée à une autre sans que rien ne le dise, et pourquoi. */
export type Resonance = {
  id: string;
  score: number;
  reasons: string[];
  /** Faux si [[Titre]] ne mènerait pas à cette note : sans titre, ou titre en double. */
  linkable: boolean;
};

export const MOST = 5;
/** En dessous, l'indice est trop mince pour être montré. */
const ENOUGH = 1;
/** Poids d'un titre écrit en toutes lettres : l'indice le plus sûr. */
const NAMED = 4;

const TEMPLATE_ROWS = new Set(
  `${CARD_TEMPLATE}\n${GOAL_TEMPLATE}`.split('\n').map((r) => r.trim()).filter((r) => r.startsWith('#'))
);

/** Sans casse ni accents. */
const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]+/g, '').toLowerCase();
/** Mots du texte, entourés d'espaces : « refonte du site ». */
const words = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

const FILLER = 'zzz';

/** Ce qu'on a écrit soi-même : ni code, ni liens, ni tags, ni titres des modèles. */
function prose(content: string): string {
  const rows = content.split('\n');
  const code = codeRows(rows);
  const text = rows.filter((r, i) => !code[i] && !TEMPLATE_ROWS.has(r.trim())).join('\n');
  // Un mot factice à la place : les mots de part et d'autre ne se suivent pas.
  return words(text.replace(/`[^`\n]*`|\[\[.+?\]\]|https?:\/\/\S+|\]\([^)]*\)|#'[^']+'|#[\p{L}\p{M}\p{N}_]+/gu, ` ${FILLER} `));
}

/** Mots trop courants pour dire de quoi parle une note. */
const COMMON = new Set(
  words(`
    ainsi alors apres assez aucun aucune aura aurait aussi autre autres avant avec avoir beaucoup bien bon bonne car
    cela celle celles celui cependant ces cet cette ceux chaque chez comme comment contre dans deja depuis des
    dernier derniere desormais deux doit doivent donc dont dès elle elles encore entre est etait etaient etant ete
    etre eux faire fait faite faites faut fois font grand grande ici ils jamais jour jours juste les leur leurs lors
    lui mais meme memes mes mettre mien mieux moins mois mon mot même nos notre notes note nous nouveau nouvelle non
    ont ou oui par parce parler parle parfois pas passer pendant peu peut peuvent plus plusieurs plutot pour pourquoi
    pouvoir premier premiere prendre presque puis quand que quel quelle quelles quelque quelques quels qui quoi rien
    sans sera serait ses seul seulement sien soit son sont sous souvent sur tant tel telle tes tous tout toute toutes
    tres trois trop une vers voici voila voir vos votre vous vraiment vais avait avaient semaine annee date heure
    lundi mardi mercredi jeudi vendredi samedi dimanche ajouter afin
    the and for with that this from are was you your not have has can will
  `).trim().split(' ')
);

/** Pluriel ramené au singulier : « loyers » et « loyer » disent la même chose. */
const stem = (word: string) => (word.length > 3 ? word.replace(/[sx]$/, '') : word);
const subjects = (text: string, numbers = false) =>
  new Set(
    [...new Set(text.split(' '))]
      .filter((w) => w !== FILLER && !COMMON.has(w) && (/\p{L}/u.test(w) ? w.length > 2 : numbers && w))
      .map(stem)
  );

/** Part de vocabulaire commune, de 0 à 1 ; un mot rare y compte plus qu'un mot courant. */
function overlap(a: Set<string>, b: Set<string>, rarity: (word: string) => number) {
  const size = (set: Set<string>) => {
    let sum = 0;
    for (const w of set) sum += rarity(w) ** 2;
    return Math.sqrt(sum);
  };
  const common = [...a].filter((w) => b.has(w)).sort((x, y) => rarity(y) - rarity(x) || x.localeCompare(y));
  const share = common.length ? common.reduce((sum, w) => sum + rarity(w) ** 2, 0) / (size(a) * size(b)) : 0;
  return { common, share };
}

/** Paires de notes à ne plus proposer. */
export const pairOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Notes qui résonnent avec celle-ci, les plus fortes d'abord : même titre ou titre
 * proche, titre écrit sans lien, mots rares en commun. Celles qu'un lien ou un tag
 * rapproche déjà sont écartées : ce lien-là est exprimé.
 * Les mêmes notes donnent toujours le même résultat.
 */
export function resonances(notes: Note[], id: string, ignored: ReadonlySet<string>): Resonance[] {
  const open = notes.find((n) => n.id === id);
  if (!open) return [];
  const { out, into } = linkGraph(notes);
  const find = noteFinder(notes);
  const linked = new Set([...(out.get(id)?.keys() ?? []), ...(into.get(id) ?? []).map((n) => n.id)]);
  const tags = new Set(extractTags(open.content));

  // Vocabulaire de chaque note, et nombre de notes qui emploient chaque mot.
  const texts = new Map(notes.map((n) => [n.id, { title: words(n.title), text: prose(n.content) }]));
  const topics = new Map(
    [...texts].map(([key, t]) => [key, { title: subjects(t.title, true), all: subjects(t.title + t.text) }])
  );
  const uses = new Map<string, number>();
  for (const t of topics.values()) for (const w of new Set([...t.title, ...t.all])) uses.set(w, (uses.get(w) ?? 0) + 1);
  const rare = new Map([...uses].map(([w, count]) => [w, Math.log(1 + notes.length / count)]));
  const rarity = (word: string) => rare.get(word)!;

  const { title, text } = texts.get(id)!;
  const topic = topics.get(id)!;
  // Les mots s'affichent comme ils sont écrits, accents compris.
  const spelling = new Map<string, string>();
  for (const w of `${open.title} ${open.content}`.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    const key = stem(fold(w));
    if (!spelling.has(key)) spelling.set(key, w);
  }
  const named = (t: string) => t.trim().length >= 4 && /\p{L}/u.test(t);

  return notes
    .flatMap((n) => {
      if (n.id === id || linked.has(n.id) || ignored.has(pairOf(id, n.id))) return [];
      if (extractTags(n.content).some((t) => tags.has(t))) return [];
      const their = texts.get(n.id)!;
      const same = !!title.trim() && their.title === title;
      const linkable =
        !same && !!n.title.trim() && find(noteSlug(wikiLinks(`[[${n.title}]]`)[0] ?? ''))?.id === n.id;
      let score = 0;
      const reasons: string[] = [];
      const spell = (list: string[]) => list.slice(0, 4).map((w) => spelling.get(w) ?? w).join(', ');
      const near = overlap(topic.title, topics.get(n.id)!.title, rarity);
      if (same) {
        score += 2 * NAMED;
        reasons.push('Même titre');
      } else if (near.share >= 0.2) {
        score += NAMED * near.share;
        reasons.push(`Titres proches : ${spell(near.common)}`);
      }
      const cites = !same && named(their.title) && text.includes(their.title);
      const cited = !same && named(title) && their.text.includes(title);
      if (cites) reasons.push('Son titre est écrit dans cette note');
      if (cited) reasons.push('Elle écrit le titre de cette note');
      score += NAMED * (Number(cites) + Number(cited));
      // Un seul mot en commun peut être un hasard.
      const said = overlap(topic.all, topics.get(n.id)!.all, rarity);
      if (said.common.length > 1) {
        const points = 10 * said.share;
        score += points;
        // Mots du titre déjà donnés en raison : inutile de les répéter.
        const fresh = said.common.filter((w) => !near.common.includes(w));
        if (points >= ENOUGH / 2 && fresh.length && !cites && !cited) reasons.push(`Mots communs : ${spell(fresh)}`);
      }
      return score >= ENOUGH && reasons.length ? [{ id: n.id, title: n.title, score, reasons, linkable }] : [];
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
    .slice(0, MOST)
    .map(({ id, score, reasons, linkable }) => ({ id, score, reasons, linkable }));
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
