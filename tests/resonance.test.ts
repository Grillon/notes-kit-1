import { describe, expect, it } from 'vitest';
import { GOAL_TEMPLATE } from '../app/lib/plan';
import { MOST, appendLink, pairOf, resonances } from '../app/lib/resonance';
import type { Note } from '../app/types';

const note = (title: string, content = '', id = title): Note => ({ id, title, content, createdAt: '', updatedAt: '' });
const find = (notes: Note[], ignored: string[] = []) => resonances(notes, notes[0].id, new Set(ignored));
const why = (notes: Note[]) => find(notes).map((r) => [r.id, ...r.reasons]);

describe('resonances', () => {
  it('voit un titre écrit sans lien, dans les deux sens, sans casse ni accents', () => {
    expect(why([note('Refonte du site', 'Appeler le CLIENT dupont'), note('Client Dupont'), note('Bilan', 'après la refonte, du site')])).toEqual([
      ['Bilan', 'Elle écrit le titre de cette note'],
      ['Client Dupont', 'Son titre est écrit dans cette note'],
    ]);
  });

  it('exige le mot entier, et ignore code, adresses, tags, titres courts et titres des modèles', () => {
    const notes = [
      note('A', `${GOAL_TEMPLATE}\nmaisonnette \`Serveur\` https://x.fr/jardin #cuisine TVA 2027`),
      ...['Maison', 'Serveur', 'Jardin', 'Cuisine', 'TVA', '2027', 'Objectif', 'Bilan'].map((t) => note(t)),
    ];
    expect(find(notes)).toEqual([]);
  });

  it('ne propose pas une note déjà liée, dans un sens ou dans l’autre', () => {
    expect(find([note('A', '[[Client Dupont]] client dupont #x'), note('Client Dupont', '#x'), note('B', '[[A]] #x')])).toEqual([]);
  });

  it('un tag rare compte, un tag partout non', () => {
    const crowd = Array.from({ length: 20 }, (_, i) => note(`n${i}`, '#partout'));
    expect(why([note('A', '#partout #rare'), note('B', '#partout #rare'), ...crowd])).toEqual([['B', 'Tags communs : #rare, #partout']]);
  });

  it('rapproche deux notes liées à la même, même si elle reste à écrire', () => {
    expect(why([note('A', '[[Sujet]]'), note('B', '[[sujet]]'), note('C', '[[A]]'), note('D', '[[Autre]]')])).toEqual([
      ['B', 'Liée aussi à : Sujet'],
    ]);
  });

  it('au plus cinq, les plus fortes d’abord, toujours dans le même ordre', () => {
    const notes = [note('A', '#x et Zone Nord'), note('Zone Nord'), ...['F', 'D', 'B', 'E', 'C'].map((t) => note(t, '#x'))];
    const ids = find(notes).map((r) => r.id);
    expect(ids).toEqual(['Zone Nord', 'B', 'C', 'D', 'E']);
    expect(ids).toHaveLength(MOST);
    expect(resonances([notes[0], ...notes.slice(1).reverse()], 'A', new Set()).map((r) => r.id)).toEqual(ids);
  });

  it('oublie les paires ignorées, dans les deux sens', () => {
    const notes = [note('A', '#x'), note('B', '#x')];
    expect(find(notes, [pairOf('B', 'A')])).toEqual([]);
    expect(resonances(notes, 'B', new Set([pairOf('A', 'B')]))).toEqual([]);
  });

  it("écarte une note qu'un lien ne pourrait pas atteindre", () => {
    expect(find([note('A', '#x'), note('Double', '', '1'), note('Double', '#x', '2'), note('', '#x', '3')])).toEqual([]);
  });
});

it('appendLink place le lien en fin de note, à la suite des autres', () => {
  expect(appendLink('', 'B')).toBe('[[B]]');
  expect(appendLink('- un\n- \n', 'B')).toBe('- un\n-\n\n[[B]]');
  expect(appendLink('texte\n\n[[B]]\n', 'C')).toBe('texte\n\n[[B]] [[C]]');
});
