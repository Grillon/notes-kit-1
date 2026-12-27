import { describe, expect, it } from 'vitest';
import { diffLines, highlight, mergeLines, sameVersion, type Choice } from '../app/lib/diff';

const count = (parts: ReturnType<typeof diffLines>) => parts.filter((p) => 'mine' in p).length;
const all = (parts: ReturnType<typeof diffLines>, c: Choice) => mergeLines(parts, Array(count(parts)).fill(c));

describe('diffLines', () => {
  it('sépare les lignes communes des différences', () => {
    expect(diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne')).toEqual([
      { same: ['a'] },
      { mine: ['b'], theirs: ['B'] },
      { same: ['c', 'd'] },
      { mine: [], theirs: ['e'] },
    ]);
  });

  it('un choix par différence, ou les deux', () => {
    const parts = diffLines('a\nb\nc', 'a\nB\nc\ne');
    expect(mergeLines(parts, ['mine', 'theirs'])).toBe('a\nb\nc\ne');
    expect(mergeLines(parts, ['both', 'mine'])).toBe('a\nb\nB\nc');
  });

  it('tout garder ou tout prendre redonne exactement chaque texte', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    const text = () => Array.from({ length: random(12) }, () => 'abc '[random(4)].trim()).join('\n');
    for (let i = 0; i < 500; i++) {
      const [a, b] = [text(), text()];
      const parts = diffLines(a, b);
      expect(all(parts, 'mine')).toBe(a);
      expect(all(parts, 'theirs')).toBe(b);
      expect(count(parts) === 0).toBe(a === b);
    }
  });

  it('reste rapide sur deux très longs textes sans rapport', () => {
    const long = (c: string) => Array.from({ length: 5000 }, (_, i) => c + i).join('\n');
    const parts = diffLines(long('a'), long('b'));
    expect(count(parts)).toBe(1);
    expect(all(parts, 'theirs')).toBe(long('b'));
  });
});

it('highlight isole ce qui change dans la ligne', () => {
  expect(highlight('le chat noir', 'le chien noir')).toEqual(['le ch', 'at', ' noir']);
  expect(highlight('aa', 'aaa')).toEqual(['aa', '', '']);
  expect(highlight('seul', undefined)).toEqual(['', 'seul', '']);
});

it('sameVersion ignore les étapes absentes et la priorité des simples notes', () => {
  const v = { title: 't', content: 'c' };
  expect(sameVersion(v, { ...v, stage: null, priority: 'high' })).toBe(true);
  expect(sameVersion({ ...v, stage: 'todo' }, { ...v, stage: 'todo', priority: 'normal' })).toBe(true);
  expect(sameVersion({ ...v, stage: 'todo' }, v)).toBe(false);
  expect(sameVersion({ ...v, stage: 'todo' }, { ...v, stage: 'todo', priority: 'high' })).toBe(false);
});
