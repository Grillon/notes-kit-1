import type { Note } from '../types';
import COMMON from './common-words';
import { pairOf } from './ignored';
import { CARD_TEMPLATE } from './kanban';
import { codeRows, extractTags, noteFinder, noteSlug, wikiLinks } from './markdown-utils';
import { GOAL_TEMPLATE } from './plan';
import { fold, stem } from './stem.mjs';
import { linkGraph } from './tree';

// Chargé au premier clic seulement, avec sa liste de mots : ne l'importer que par import().

/** Note proche d'une autre par ses mots. */
export type Resonance = {
  id: string;
  /** De 0 à 1. */
  score: number;
  /** Assez proche pour être montrée d'emblée ; les autres attendent sous « Moins sûr ». */
  strong: boolean;
  reasons: string[];
  /** Faux si [[Titre]] ne mènerait pas à cette note : sans titre, ou titre en double. */
  linkable: boolean;
};
/** linked, tagged : notes écartées, car déjà reliées ou réunies par un tag. */
export type Resonances = { list: Resonance[]; linked: number; tagged: number };

export const MOST = 5;
/** Proximité en dessous de laquelle une note n'est montrée que si on le demande. */
const STRONG = 0.1;
/** Titre d'une note écrit dans l'autre : l'indice le plus sûr après un titre identique. */
const NAMED = 0.6;
/** Un mot du titre compte comme s'il revenait trois fois dans le texte. */
const TITLE = 3;

const RANK = new Map(COMMON.split(' ').map((s, i) => [s, i]));
/** Rang en dessous duquel un mot ne dit rien du sujet : est, pas, faire, chose… */
const EMPTY = 150;

const TEMPLATE_ROWS = new Set(
  `${CARD_TEMPLATE}\n${GOAL_TEMPLATE}`.split('\n').map((r) => r.trim()).filter((r) => r.startsWith('#'))
);

/** Mots entourés d'espaces, pour y chercher un titre entier : « refonte du site ». */
const words = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Ce qu'on a écrit soi-même : ni code, ni liens, ni tags, ni titres des modèles. */
function prose(content: string): string {
  const rows = content.split('\n');
  const code = codeRows(rows);
  return rows
    .filter((r, i) => !code[i] && !TEMPLATE_ROWS.has(r.trim()))
    .join('\n')
    // Un mot factice à la place : les mots de part et d'autre ne se suivent pas.
    .replace(/`[^`\n]*`|\[\[.+?\]\]|https?:\/\/\S+|\]\([^)]*\)|#'[^']+'|#[\p{L}\p{M}\p{N}_]+/gu, ' zzz ');
}

/** Importance de chaque racine d'un texte. */
type Weights = Map<string, number>;

/** Cosinus : part de vocabulaire important commune, et ces mots, les plus parlants d'abord. */
function closeness(a: Weights, b: Weights) {
  const size = (w: Weights) => {
    let sum = 0;
    for (const v of w.values()) sum += v * v;
    return Math.sqrt(sum);
  };
  const common = [...a].flatMap(([s, v]) => (b.has(s) ? [{ s, v: v * b.get(s)! }] : []));
  const total = common.reduce((sum, c) => sum + c.v, 0);
  return {
    common: common.sort((x, y) => y.v - x.v || x.s.localeCompare(y.s)).map((c) => c.s),
    share: total ? total / (size(a) * size(b)) : 0,
  };
}

/**
 * Notes les plus proches de celle-ci par leurs mots (TF-IDF et cosinus), sauf celles
 * qu'un lien ou un tag rapproche déjà. Un mot compte d'autant plus qu'il est rare en
 * français et dans le coffre, et qu'il revient dans la note. Les mêmes notes donnent
 * toujours le même résultat.
 */
export function resonances(notes: Note[], id: string, ignored: ReadonlySet<string>): Resonances {
  const open = notes.find((n) => n.id === id);
  if (!open) return { list: [], linked: 0, tagged: 0 };
  const { out, into } = linkGraph(notes);
  const find = noteFinder(notes);
  const links = new Set([...(out.get(id)?.keys() ?? []), ...(into.get(id) ?? []).map((n) => n.id)]);
  const tags = new Set(extractTags(open.content));

  // Racines de chaque note. Le même mot revient souvent : il n'est analysé qu'une fois.
  const known = new Map<string, string>();
  const spelling = new Map<string, string>(); // racine → mot écrit dans la note ouverte
  const count = (text: string, times: number, into: Weights, own: boolean) => {
    for (const word of text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
      let root = known.get(word);
      if (root === undefined) {
        const letters = /\p{L}/u.test(word);
        root = word === 'zzz' || (letters && word.length < 3) ? '' : letters ? stem(word) : word;
        if ((RANK.get(root) ?? EMPTY) < EMPTY) root = '';
        known.set(word, root);
      }
      if (!root) continue;
      into.set(root, (into.get(root) ?? 0) + times);
      if (own && !spelling.has(root)) spelling.set(root, word);
    }
  };
  const texts = new Map(
    notes.map((n) => {
      const own = n.id === id;
      const text = prose(n.content);
      const title: Weights = new Map();
      const all: Weights = new Map();
      count(n.title, 1, title, own);
      count(n.title, TITLE, all, own);
      count(text, 1, all, own);
      return [n.id, { name: words(n.title), text: words(text), title, all }];
    })
  );
  const uses = new Map<string, number>();
  for (const { all } of texts.values()) for (const s of all.keys()) uses.set(s, (uses.get(s) ?? 0) + 1);
  const weigh = (counts: Weights, numbers: boolean): Weights =>
    new Map(
      [...counts].flatMap(([s, n]) => {
        // Dans le texte, un nombre seul ne dit rien ; dans un titre, il distingue une série.
        if (!numbers && !/\p{L}/u.test(s)) return [];
        const french = Math.sqrt((RANK.get(s) ?? RANK.size) / RANK.size);
        return [[s, (1 + Math.log(n)) * french * Math.log(1 + notes.length / uses.get(s)!)] as const];
      })
    );

  const mine = texts.get(id)!;
  const myTitle = weigh(mine.title, true);
  const myWords = weigh(mine.all, false);
  const named = (name: string) => name.trim().length >= 4 && /\p{L}/u.test(name);
  const spell = (list: string[]) => list.slice(0, 4).map((s) => spelling.get(s) ?? s).join(', ');

  let linked = 0;
  let tagged = 0;
  const found: (Resonance & { title: string })[] = [];
  for (const n of notes) {
    if (n.id === id) continue;
    if (links.has(n.id)) {
      linked++;
      continue;
    }
    if (extractTags(n.content).some((t) => tags.has(t))) {
      tagged++;
      continue;
    }
    if (ignored.has(pairOf(id, n.id))) continue;

    const their = texts.get(n.id)!;
    const same = !!mine.name.trim() && their.name === mine.name;
    const cites = !same && named(their.name) && mine.text.includes(their.name);
    const cited = !same && named(mine.name) && their.text.includes(mine.name);
    const titles = closeness(myTitle, weigh(their.title, true));
    const { common, share } = closeness(myWords, weigh(their.all, false));
    const near = titles.share >= 0.2;
    // Un seul mot en commun peut être un hasard : montré, mais jamais mis en avant.
    const sure = same || cites || cited || near || common.length > 1;
    const score = same ? 1 : Math.min(0.99, Math.max(share, titles.share * NAMED, cites || cited ? NAMED + share / 3 : 0));
    if (score < 0.01) continue;

    const reasons: string[] = [];
    if (same) reasons.push('Même titre');
    if (cites) reasons.push('Son titre est écrit dans cette note');
    if (cited) reasons.push('Elle écrit le titre de cette note');
    if (!same && near) reasons.push(`Titres proches : ${spell(titles.common)}`);
    // Inutile de répéter les mots d'un titre déjà donné en raison.
    const told = new Set([...(near ? titles.common : []), ...(cites ? their.title.keys() : []), ...(cited ? mine.title.keys() : [])]);
    const rest = common.filter((s) => !told.has(s));
    if (rest.length) reasons.push(`${rest.length > 1 ? 'Mots communs' : 'Mot commun'} : ${spell(rest)}`);
    found.push({
      id: n.id,
      title: n.title,
      score,
      strong: sure && score >= STRONG,
      reasons,
      linkable: !same && !!n.title.trim() && find(noteSlug(wikiLinks(`[[${n.title}]]`)[0] ?? ''))?.id === n.id,
    });
  }
  const list = found
    .sort(
      (a, b) =>
        Number(b.strong) - Number(a.strong) || b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)
    )
    .slice(0, MOST)
    .map(({ id, score, strong, reasons, linkable }) => ({ id, score, strong, reasons, linkable }));
  return { list, linked, tagged };
}
