import type { Note, Priority, Stage } from '../types';
import { day } from './dates';
import type { Edit } from './markdown-edit';
import { codeRows } from './markdown-utils';
import { planOf } from './plan';

/** Colonnes, de gauche à droite. Classes entières : Tailwind les lit telles quelles. */
export const STAGES: { id: Stage; label: string; frame: string; text: string }[] = [
  { id: 'todo', label: 'À faire', frame: 'border-sky-500', text: 'text-sky-400' },
  { id: 'doing', label: 'En cours', frame: 'border-amber-500', text: 'text-amber-400' },
  { id: 'waiting', label: 'En attente', frame: 'border-purple-500', text: 'text-purple-400' },
  { id: 'done', label: 'Fait', frame: 'border-green-500', text: 'text-green-400' },
];

/** Priorités, de haut en bas dans une colonne. */
export const PRIORITIES: { id: Priority; label: string; badge: string }[] = [
  { id: 'high', label: 'Haute', badge: 'bg-red-600 text-white' },
  { id: 'normal', label: 'Normale', badge: 'bg-blue-700 text-white' },
  { id: 'low', label: 'Basse', badge: 'bg-gray-600 text-white' },
];

export const stageOf = (value: unknown) => STAGES.find((s) => s.id === value);
export const priorityOf = (value: unknown) =>
  PRIORITIES.find((p) => p.id === value) ?? PRIORITIES[1];

/** [P27] pour un objectif de 2027, [K] pour une carte, les deux au besoin. */
export function notePrefix(n: Pick<Note, 'stage' | 'plan'>): string {
  const plan = planOf(n.plan);
  return `${plan ? `[P${String(plan.year).slice(2)}]` : ''}${stageOf(n.stage) ? '[K]' : ''}`;
}

/**
 * Titre affiché hors du tableau, avec le préfixe qui le distingue d'une simple note.
 * Le préfixe n'est pas enregistré, pour que les liens [[Titre]] restent valides.
 */
export const noteLabel = (n: Note) => `${notePrefix(n)} ${n.title || '(sans titre)'}`.trimStart();

/** Cartes d'une étape : priorité haute en premier, puis modification la plus récente. */
export const cardsIn = (notes: Note[], stage: Stage): Note[] =>
  notes
    .filter((n) => n.stage === stage)
    .sort(
      (a, b) =>
        PRIORITIES.indexOf(priorityOf(a.priority)) - PRIORITIES.indexOf(priorityOf(b.priority)) ||
        b.updatedAt.localeCompare(a.updatedAt)
    );

const NEXT = 'Prochaines étapes';
const DONE = 'Étapes effectuées';

export const CARD_TEMPLATE = `## Description



## Références

- 

## ${NEXT}

- [ ] 

## ${DONE}
`;

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const STEP = /^[-*+] \[([ xX])\] \s*\S/;

type Section = { title: string; level: number; start: number; end: number };

/** Titres du texte, hors blocs de code, avec les lignes ]start, end[ qu'ils couvrent. */
function sections(rows: string[]): Section[] {
  const found: Section[] = [];
  const code = codeRows(rows);
  rows.forEach((row, i) => {
    const heading = !code[i] && row.match(HEADING);
    if (heading) {
      found.push({ title: heading[2], level: heading[1].length, start: i, end: rows.length });
    }
  });
  found.forEach((s, i) => {
    s.end = found.slice(i + 1).find((next) => next.level <= s.level)?.start ?? rows.length;
  });
  return found;
}

const findSection = (rows: string[], title: string) =>
  sections(rows).find((s) => s.title.toLowerCase() === title.toLowerCase());

/** Lignes (à partir de 1) des étapes que l'on peut cocher ou décocher. */
export function stepLines(content: string): Set<number> {
  const rows = content.split('\n');
  const lines = new Set<number>();
  for (const title of [NEXT, DONE]) {
    const section = findSection(rows, title);
    if (!section) continue;
    for (let i = section.start + 1; i < section.end; i++) if (STEP.test(rows[i])) lines.add(i + 1);
  }
  return lines;
}

/** Ajoute un bloc à la fin d'une section, une ligne vide la séparant de la suite. */
function append(rows: string[], { start, end }: Section, block: string[]) {
  let at = end;
  while (at > start + 1 && !rows[at - 1].trim()) at--;
  // Une étape vide, laissée par le modèle, cède sa place.
  const blank = /^[-*+] \[ \]\s*$/.test(rows[at - 1]);
  if (blank) at--;
  const lead = at === start + 1 || HEADING.test(block[0]) ? [''] : [];
  const kept = blank && !rows[at - 1]?.trim() ? [] : lead;
  rows.splice(at, end - at, ...kept, ...block, ...(end < rows.length ? [''] : []));
}

/**
 * Coche une prochaine étape : elle passe dans les étapes effectuées, sous la
 * date du jour. Décocher une étape effectuée la ramène. null si la ligne n'est
 * pas une étape.
 */
export function toggleStep(content: string, line: number, now = new Date()): Edit | null {
  if (!stepLines(content).has(line)) return null;
  const rows = content.split('\n');
  const from = line - 1;
  const next = findSection(rows, NEXT);
  const finishing = !!next && from > next.start && from < next.end;

  // L'étape emporte ses lignes en retrait.
  let to = from + 1;
  while (to < rows.length && /^\s+\S/.test(rows[to])) to++;
  const block = rows.splice(from, to - from);
  block[0] = block[0].replace(/\[[ xX]\]/, finishing ? '[x]' : '[ ]');

  if (finishing) {
    if (!findSection(rows, DONE)) {
      while (rows.length && !rows[rows.length - 1].trim()) rows.pop();
      rows.push('', `## ${DONE}`);
    }
    const done = findSection(rows, DONE)!;
    const today = sections(rows).find(
      (s) => s.title === day(now) && s.start > done.start && s.start < done.end
    );
    if (today) append(rows, today, block);
    else append(rows, done, [`${'#'.repeat(Math.min(done.level + 1, 6))} ${day(now)}`, '', ...block]);
  } else {
    // Une date qui n'a plus d'étape disparaît.
    const done = findSection(rows, DONE)!;
    const date = sections(rows).findLast((s) => s.start > done.start && s.start < from);
    if (
      date &&
      /^\d\d\/\d\d\/\d{4}$/.test(date.title) &&
      rows.slice(date.start + 1, date.end).every((r) => !r.trim())
    ) {
      rows.splice(date.start, date.end - date.start);
    }
    if (!findSection(rows, NEXT)) {
      rows.splice(findSection(rows, DONE)!.start, 0, `## ${NEXT}`, '');
    }
    append(rows, findSection(rows, NEXT)!, block);
  }
  return difference(content, rows.join('\n'));
}

/** Plus petit remplacement qui mène d'un texte à l'autre. */
function difference(before: string, after: string): Edit {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let tail = 0;
  while (
    tail < Math.min(before.length, after.length) - from &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) tail++;
  return {
    from,
    to: before.length - tail,
    text: after.slice(from, after.length - tail),
    start: from,
    end: from,
  };
}
