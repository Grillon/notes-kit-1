import { describe, expect, it } from 'vitest';
import { citedBy, outline, type Branch } from '../app/lib/outline';
import type { Note } from '../app/types';

/** Forme courte : « titre(enfant,enfant) », @ devant un lien. */
const short = (list: Branch[]): string =>
  list
    .map((b) => `${b.link ? '@' : ''}${b.label}${b.children.length ? `(${short(b.children)})` : ''}`)
    .join(',');
const plan = (text: string) => short(outline(text));

describe('outline', () => {
  it('emboîte les titres, même en sautant un niveau, et les listes', () => {
    expect(plan('# A\n### B\n- un\n  - deux\n- trois\n## C\n# D')).toBe('A(B(un(deux),trois),C),D');
  });
  it('accepte une liste sans titre, ignore le texte, les cases vides et le code', () => {
    expect(plan('- un\n\nphrase\n\n- [ ] \n```\n# non\n- non\n```\n- deux')).toBe('un,deux');
  });
  it('retient les cases cochées', () => {
    expect(outline('- [x] fait\n- [ ] à faire\n- puce').map((b) => b.done)).toEqual([true, false, undefined]);
  });
  it('rend les liens cliquables, seuls, multiples ou dans un paragraphe', () => {
    expect(plan('## R\n- [[A]]\n- voir [[B]] et [[C]]\n\ndans [[D]], pas `[[E]]`')).toBe(
      'R(@A,voir B et C(@B,@C),@D)'
    );
  });
  it('retire la mise en forme des libellés', () => {
    expect(plan('- **gras** et *ital* `x` [site](https://a.b) ![i](image:1){width=10px} snake_case_ici')).toBe(
      'gras et ital x site i snake_case_ici'
    );
  });
  it('une note vide ne donne rien', () => expect(outline('')).toEqual([]));
});

it('citedBy trouve les notes qui citent, préfixe [K] compris, sans la note même', () => {
  const n = (id: string, title: string, content: string): Note => ({ id, title, content, createdAt: '', updatedAt: '' });
  const notes = [n('a', 'Ma Note', '[[Ma Note]]'), n('b', 'B', 'x [[ma note]]'), n('c', 'C', '[[[K] Ma Note]]'), n('d', 'D', '`[[Ma Note]]`')];
  expect(citedBy(notes, 'a').map((x) => x.id)).toEqual(['b', 'c']);
});
