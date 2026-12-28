import { describe, expect, it } from 'vitest';
import { BOX, layout, linkGraph, linkTree, tagNotes, tagTree, type Twig } from '../app/lib/tree';
import { follow, levelMap } from '../app/lib/levels';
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
    const { above, below } = linkTree(linkGraph(notes), id, depth);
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
    const { above, below } = linkTree(linkGraph(loop), 'A', 3);
    expect([show(above), show(below)]).toEqual(['C', 'B']);
    expect([above[0].way, below[0].way]).toEqual(['in', 'both']);
  });

  it('suit un lien recopié avec son préfixe', () => {
    const list = [note('A', '[[[P27][K] B]]'), { ...note('B'), plan: '2027-T1' }];
    expect(show(linkTree(linkGraph(list), 'A', 1).below)).toBe('[P27] B');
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
    for (const twigs of [side('a'), side('a').slice(0, 1)]) {
      const { spots, edges, height } = layout(twig('r'), twigs, width);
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

describe('levelMap', () => {
  const graph = linkGraph([
    note('Vision', '[[Objectif]] [[Autre]]'),
    note('Autre', '[[Objectif]] [[Loin]]'),
    note('Objectif', '[[Projet]]'),
    note('Projet', '[[Détail]] [[Plan]] [[Absente]]'),
    note('Détail', '[[Annexe]] [[Objectif]]'),
    note('Plan'),
    note('Annexe', '[[Photo]]'),
    note('Photo'),
    note('Loin'),
    note('Client', '[[Annexe]]'),
    note('Ailleurs'),
  ]);
  const map = (trail: string[], depth = 1, width = 900) => levelMap(graph, trail, trail[trail.length - 1], depth, width);
  const names = (m: ReturnType<typeof map>, far: boolean) => m.spots.filter((s) => s.far === far).map((s) => s.key).sort();

  it('garde en transparence ce qui sort des niveaux de la note ouverte', () => {
    const m = map(['Objectif', 'Projet', 'Détail']);
    expect(names(m, false)).toEqual(['Annexe', 'Détail', 'Objectif', 'Projet']);
    expect(names(m, true)).toEqual(['?absente', 'Autre', 'Plan', 'Vision']);
    expect(m.spots.filter((s) => s.open).map((s) => s.key)).toEqual(['Détail']);
  });

  it.each([1, 2, 3])('ne déplace aucune note en avançant (%i niveaux)', (depth) => {
    const trail = ['Objectif', 'Projet', 'Détail', 'Annexe', 'Vision'];
    let before = map(trail.slice(0, 1), depth);
    for (let i = 2; i <= trail.length; i++) {
      const after = map(trail.slice(0, i), depth);
      const shift = before.spots.map((s) => {
        const same = after.spots.find((t) => t.key === s.key)!;
        return `${(same.x - s.x).toFixed(2)},${(same.y - s.y).toFixed(2)}`;
      });
      expect(new Set(shift).size).toBe(1); // au plus la carte entière, qui défile d'autant
      before = after;
    }
  });

  it('part du bord gauche, sans place vide réservée', () => {
    for (const start of ['Vision', 'Projet', 'Photo']) {
      expect(Math.min(...map([start], 2).spots.map((s) => s.x))).toBe(0);
    }
    expect(map(['Vision'], 2).spots.find((s) => s.open)!.x).toBe(0); // rien ne la cite
  });

  it('de haut en bas, les notes gardent leur ordre', () => {
    const order = (m: ReturnType<typeof map>) => [...m.spots].sort((a, b) => a.y - b.y).map((s) => s.key);
    const before = order(map(['Objectif'], 1, 300));
    const after = order(map(['Objectif', 'Projet', 'Détail'], 1, 300));
    expect(after.filter((k) => before.includes(k))).toEqual(before);
  });

  it.each([260, 330, 599, 600, 900, 1300])('rien ne se superpose à %i px', (width) => {
    for (const depth of [1, 2, 3]) {
      const m = map(['Objectif', 'Projet', 'Détail', 'Annexe', 'Vision', 'Autre'], depth, width);
      m.spots.forEach((a, i) => {
        expect(a.x).toBeGreaterThanOrEqual(0);
        expect(a.y).toBeGreaterThanOrEqual(0);
        expect(a.x + a.w).toBeLessThanOrEqual(m.width + 0.01);
        for (const b of m.spots.slice(i + 1)) {
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || Math.abs(a.y - b.y) >= BOX).toBe(true);
        }
      });
    }
  });

  it('dessine aussi le lien vers une note déjà placée ailleurs', () => {
    const near = map(['Objectif', 'Projet', 'Détail']).edges.filter((e) => !e.far).map((e) => e.key);
    expect(near).toContain('Détail|Objectif');
    expect(new Set(near).size).toBe(near.length);
  });

  it('le parcours continue sur la carte, repart de zéro ailleurs', () => {
    expect(follow(graph, ['Objectif'], 'Projet', 1)).toEqual(['Objectif', 'Projet']);
    expect(follow(graph, ['Objectif', 'Projet'], 'Objectif', 1)).toEqual(['Objectif', 'Projet']);
    expect(follow(graph, ['Objectif'], 'Ailleurs', 1)).toEqual(['Ailleurs']);
  });
});
