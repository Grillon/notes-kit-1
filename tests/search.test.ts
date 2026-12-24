import { describe, expect, it } from 'vitest';
import { searchNotes } from '../app/lib/search';
import type { Note } from '../app/types';

const note = (id: string, content: string): Note => ({
  id, title: `Titre ${id}`, content, createdAt: '', updatedAt: '',
});
const notes = [
  note('a', '#bug à corriger'),
  note('b', '#bugfix livré'),
  note('c', "#'tag composé' et #Idée"),
  note('d', '# Bilan\nsans tag'),
];
const ids = (q: string) => searchNotes(notes, q).map((n) => n.id);

describe('searchNotes', () => {
  it('renvoie tout sans recherche', () => expect(ids('  ')).toEqual(['a', 'b', 'c', 'd']));
  it('cherche dans le titre et le contenu', () => {
    expect(ids('LIVRÉ')).toEqual(['b']);
    expect(ids('titre d')).toEqual(['d']);
  });
  it('ne confond pas un tag avec un tag plus long', () => expect(ids('#bug')).toEqual(['a']));
  it('accepte un début de tag', () => expect(ids('#bu')).toEqual(['a', 'b']));
  it('trouve un tag composé, avec ou sans apostrophes', () => {
    expect(ids('#tag composé')).toEqual(['c']);
    expect(ids("#'tag composé'")).toEqual(['c']);
  });
  it('trouve un tag accentué sans tenir compte de la casse', () => expect(ids('#IDÉE')).toEqual(['c']));
  it('retombe sur le texte brut', () => {
    expect(ids('# bilan')).toEqual(['d']);
    expect(ids('#inconnu')).toEqual([]);
  });
});
