import type { Note } from '../types';

/** Morceau d'un texte comparé : lignes communes, ou lignes propres à chaque côté. */
export type Part = { same: string[] } | { mine: string[]; theirs: string[] };
export type Choice = 'mine' | 'theirs' | 'both';

/** Au-delà, la comparaison ligne à ligne coûterait trop : un seul bloc. */
const LIMIT = 4_000_000;

/** Compare deux textes ligne à ligne (plus longue suite commune). */
export function diffLines(mine: string, theirs: string): Part[] {
  const a = mine.split('\n');
  const b = theirs.split('\n');
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (
    tail < Math.min(a.length, b.length) - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) tail++;

  const parts: Part[] = [];
  const same = (line: string) => {
    const last = parts[parts.length - 1];
    if (last && 'same' in last) last.same.push(line);
    else parts.push({ same: [line] });
  };
  const differ = (mineLines: string[], theirLines: string[]) => {
    const last = parts[parts.length - 1];
    if (last && 'mine' in last) {
      last.mine.push(...mineLines);
      last.theirs.push(...theirLines);
    } else parts.push({ mine: mineLines, theirs: theirLines });
  };

  a.slice(0, head).forEach(same);
  const x = a.slice(head, a.length - tail);
  const y = b.slice(head, b.length - tail);
  if (x.length * y.length > LIMIT) differ(x, y);
  else {
    // common[i][j] : longueur commune de x[i..] et y[j..]
    const w = y.length + 1;
    const common = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        common[i * w + j] =
          x[i] === y[j]
            ? common[(i + 1) * w + j + 1] + 1
            : Math.max(common[(i + 1) * w + j], common[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        same(x[i]);
        i++;
        j++;
      } else if (j === y.length || (i < x.length && common[(i + 1) * w + j] >= common[i * w + j + 1])) {
        differ([x[i++]], []);
      } else differ([], [y[j++]]);
    }
  }
  a.slice(a.length - tail).forEach(same);
  return parts;
}

/** Texte obtenu avec un choix par différence, dans l'ordre. */
export function mergeLines(parts: Part[], choices: Choice[]): string {
  let i = 0;
  return parts
    .flatMap((p) => {
      if ('same' in p) return p.same;
      const choice = choices[i++];
      return choice === 'both' ? [...p.mine, ...p.theirs] : p[choice];
    })
    .join('\n');
}

/** Découpe une ligne en [début commun, partie propre, fin commune] face à une autre. */
export function highlight(line: string, other: string | undefined): [string, string, string] {
  if (other === undefined) return ['', line, ''];
  let head = 0;
  while (head < line.length && head < other.length && line[head] === other[head]) head++;
  let tail = 0;
  while (
    tail < Math.min(line.length, other.length) - head &&
    line[line.length - 1 - tail] === other[other.length - 1 - tail]
  ) tail++;
  return [line.slice(0, head), line.slice(head, line.length - tail), line.slice(line.length - tail)];
}

/** Ce que l'on compare d'une note. */
export type Version = Pick<Note, 'title' | 'content' | 'stage' | 'priority' | 'plan'>;

export const differs = {
  title: (a: Version, b: Version) => a.title !== b.title,
  content: (a: Version, b: Version) => a.content !== b.content,
  stage: (a: Version, b: Version) => (a.stage ?? null) !== (b.stage ?? null),
  plan: (a: Version, b: Version) => (a.plan ?? null) !== (b.plan ?? null),
  // La priorité d'une simple note ne se voit nulle part.
  priority: (a: Version, b: Version) =>
    !!(a.stage || b.stage) && (a.priority ?? 'normal') !== (b.priority ?? 'normal'),
};

export const sameVersion = (a: Version, b: Version) =>
  !Object.values(differs).some((differ) => differ(a, b));
