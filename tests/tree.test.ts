import { describe, expect, it } from 'vitest';
import { BOX, layout, linkTree, tagNotes, tagTree, type Twig } from '../app/lib/tree';
import type { Note } from '../app/types';

const note = (id: string, content = '', updatedAt = ''): Note => ({ id, title: id, content, createdAt: '', updatedAt });
/** A(B C(D)) */
const show = (twigs: Twig[]): string =>
  twigs.map((t) => t.label + (t.children.length ? `(${show(t.children)})` : '')).join(' ');

describe('linkTree', () => {
  const notes = [
    note('Vision', '[[Objectif]]'),
    note('Objectif', '[[Projet]]'),
    note('Projet', '[[Détail]] [[Absente]] [[Projet]]'),
    note('Détail', '[[Annexe]]'),
    note('Annexe', '[[Projet]]'),
    note('Seule'),
  ];
  const at = (id: string, depth: number) => {
    const { above, below } = linkTree(notes, notes.find((n) => n.id === id)!, depth);
    return `${show(above)} | ${show(below)}`;
  };

  it('ajoute un niveau à la fois, dans les deux sens', () => {
    expect(at('Projet', 1)).toBe('Objectif Annexe | Détail Absente');
    expect(at('Projet', 2)).toBe('Objectif(Vision) Annexe | Détail Absente');
    expect(at('Vision', 3)).toBe(' | Objectif(Projet(Détail Absente))');
    expect(at('Seule', 3)).toBe(' | ');
  });

  it('une boucle ne répète aucune note', () => {
    const loop = [note('A', '[[B]]'), note('B', '[[C]] [[A]]'), note('C', '[[A]]')];
    const { above, below } = linkTree(loop, loop[0], 3);
    expect([show(above), show(below)]).toEqual(['C', 'B']);
    expect([above[0].way, below[0].way]).toEqual(['in', 'both']);
  });

  it('suit un lien recopié avec son préfixe', () => {
    const list = [note('A', '[[[P27][K] B]]'), { ...note('B'), plan: '2027-T1' }];
    expect(show(linkTree(list, list[0], 1).below)).toBe('[P27] B');
  });
});

describe('tags', () => {
  const many = Array.from({ length: 8 }, (_, i) => note(`n${i}`, '#commun', `2025-0${i + 1}`));
  const open = note('A', "#commun #seul #'deux mots'");

  it('montre les cinq notes les plus récentes, puis toutes', () => {
    const all = [open, ...many];
    expect(show(tagTree(all, open, []))).toBe('#commun(n7 n6 n5 n4 n3 + 3 autres) #seul #deux mots');
    expect(tagTree(all, open, ['commun'])[0].children).toHaveLength(8);
    expect(tagNotes(all, 'commun')).toHaveLength(9);
  });

  it('une note sous deux tags garde deux clés distinctes', () => {
    const keys = tagTree([note('b', '#x #y')], note('a', '#x #y'), []).flatMap((t) => t.children.map((c) => c.key));
    expect(new Set(keys).size).toBe(2);
  });
});

describe('layout', () => {
  const twig = (key: string, children: Twig[] = []): Twig => ({ key, label: key, children });
  const side = (p: string) => [twig(p + 1, [twig(p + 11), twig(p + 12, [twig(p + 121)])]), twig(p + 2), twig(p + 3, [twig(p + 31)])];
  it.each([260, 330, 440, 700, 1000, 1400])('ne superpose rien et reste dans %i px', (width) => {
    for (const split of [false, true]) {
      const { spots, edges, height } = layout(twig('r'), split ? [] : side('a'), side('b'), width, split);
      expect(spots).toHaveLength(edges.length + 1);
      spots.forEach((a, i) => {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w).toBeLessThanOrEqual(width + 0.01);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.y + BOX).toBeLessThanOrEqual(height + 0.01);
        for (const b of spots.slice(i + 1)) {
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || Math.abs(a.y - b.y) >= BOX).toBe(true);
        }
      });
    }
  });
});
