import { describe, expect, it } from 'vitest';
import { applyFormat, continueLine, insertBlock, insertWord, tagSyntax, type Edit, type Format } from '../app/lib/markdown-edit';
import { extractTags } from '../app/lib/markdown-utils';

/** Texte avec la sélection entre « [ » et « ] ». */
const parse = (s: string) => {
  const start = s.indexOf('[');
  return { value: s.replace('[', '').replace(']', ''), start, end: s.indexOf(']') - 1 };
};
const show = (value: string, e: Edit) => {
  const out = value.slice(0, e.from) + e.text + value.slice(e.to);
  return `${out.slice(0, e.start)}[${out.slice(e.start, e.end)}]${out.slice(e.end)}`;
};
const run = (s: string, format: Format) => {
  const { value, start, end } = parse(s);
  return show(value, applyFormat(value, start, end, format));
};

describe('applyFormat', () => {
  it.each<[string, Format, string]>([
    ['un [mot] ici', 'bold', 'un **[mot]** ici'],
    ['un **[mot]** ici', 'bold', 'un [mot] ici'],
    ['[]', 'bold', '**[texte gras]**'],
    ['un[ mot ]ici', 'strike', 'un ~~[mot]~~ ici'],
    ['un *[mot]* ici', 'italic', 'un [mot] ici'],
    ['un **[mot]** ici', 'italic', 'un ***[mot]*** ici'],
    ['[x]', 'code', '`[x]`'],
  ])('%s + %s', (before, format, after) => expect(run(before, format)).toBe(after));

  it.each<[string, Format, string]>([
    ['ab[]c', 'h2', '## abc[]'],
    ['# ab[]c', 'h2', '## abc[]'],
    ['## ab[]c', 'h2', 'abc[]'],
    ['[a\nb]\nc', 'bullet', '[- a\n- b]\nc'],
    ['[- a\n- b]\nc', 'bullet', '[a\nb]\nc'],
    ['[- a\n- b]', 'number', '[1. a\n2. b]'],
    ['[a\n\nb]', 'quote', '[> a\n\n> b]'],
  ])('%j + %s', (before, format, after) =>
    expect(run(before, format)).toBe(after));

  it('retire une case cochée comme une case vide', () => {
    const value = '- [x] fait';
    expect(show(value, applyFormat(value, 0, 0, 'task'))).toBe('fait[]');
  });

  it('sélectionne l’adresse du lien', () => {
    const e = applyFormat('voir site', 5, 9, 'link');
    expect(e.text).toBe('[site](https://)');
    const out = 'voir ' + e.text;
    expect(out.slice(e.start, e.end)).toBe('https://');
  });

  it('entoure la sélection d’un bloc de code, ou en crée un', () => {
    expect(run('[let x]', 'codeblock')).toBe('```\n[let x]\n```');
    expect(run('a[]', 'codeblock')).toBe('a\n\n```\n[code]\n```');
    expect(run('[]', 'table')).toMatch(/^\| \[Col1\] \|/);
  });
});

describe('insertions', () => {
  it('sépare un bloc du texte voisin', () => {
    expect(show('ab', insertBlock('ab', 1, 1, 'X'))).toBe('a\n\nX[]\n\nb');
    expect(show('a\n', insertBlock('a\n', 2, 2, 'X'))).toBe('a\n\nX[]');
  });

  it('détache un mot de ses voisins', () => {
    expect(show('ab', insertWord('ab', 1, 1, '#t'))).toBe('a #t[] b');
    expect(show('a .', insertWord('a .', 2, 2, '#t'))).toBe('a #t[].');
  });

  it.each(['idée', '#Projet', 'à faire', "l'été", 'v2.0'])('écrit un tag relisible : %s', (tag) => {
    const written = tagSyntax(tag);
    expect(extractTags(`avant ${written} après`)).toEqual([
      tag.replace('#', '').replace("'", '’').toLowerCase(),
    ]);
  });
});

describe('continueLine', () => {
  /** « ¦ » marque le curseur, avant et après. */
  const enter = (text: string) => {
    const caret = text.indexOf('¦');
    const value = text.replace('¦', '');
    const e = continueLine(value, caret);
    if (!e) return null;
    const after = value.slice(0, e.from) + e.text + value.slice(e.to);
    return `${after.slice(0, e.start)}¦${after.slice(e.start)}`;
  };

  it.each([
    ['puce', '- un¦', '- un\n- ¦'],
    ['retrait', '- a\n  * un¦', '- a\n  * un\n  * ¦'],
    ['numéro', '9. un¦', '9. un\n10. ¦'],
    ['numéro à parenthèse', '1) un¦', '1) un\n2) ¦'],
    ['case cochée', '- [x] un¦', '- [x] un\n- [ ] ¦'],
    ['citation', '> un¦', '> un\n> ¦'],
    ['liste citée', '> - un¦', '> - un\n> - ¦'],
    ['ligne coupée', '- un¦deux\nfin', '- un\n- ¦deux\nfin'],
  ])('poursuit : %s', (_, before, after) => expect(enter(before)).toBe(after));

  it.each([
    ['puce', '- un\n- ¦', '- un\n¦'],
    ['case', '- [ ] un\n- [ ] ¦\nfin', '- [ ] un\n¦\nfin'],
    ['citation', '> un\n> ¦', '> un\n¦'],
    ['liste citée', '> - ¦', '> ¦'],
    ['tableau', '| a |\n| --- |\n|  ¦|', '| a |\n| --- |\n\n¦'],
  ])('sort sur une ligne vide : %s', (_, before, after) => expect(enter(before)).toBe(after));

  it.each([
    ['ligne', '| a | b |\n|---|---|\n| 1¦ | 2 |\nfin', '| a | b |\n|---|---|\n| 1 | 2 |\n| ¦ |  |\nfin'],
    ['en-tête', '| a¦ | b |\n|---|---|\n| 1 | 2 |', '| a | b |\n|---|---|\n| ¦ |  |\n| 1 | 2 |'],
    ['tableau commencé', '| a | b |¦', '| a | b |\n| --- | --- |\n| ¦ |  |'],
    ['barre échappée', '| a |\n|---|\n| x \\| y |¦', '| a |\n|---|\n| x \\| y |\n| ¦ |'],
  ])('ajoute une ligne de tableau : %s', (_, before, after) => expect(enter(before)).toBe(after));

  it.each([
    ['texte simple', 'un¦'],
    ['début de ligne', '¦- un'],
    ['dans la marque', '-¦ un'],
    ['bloc de code', '```\n- un¦\n```'],
    ['trait', '---¦'],
  ])('laisse faire : %s', (_, text) => expect(enter(text)).toBeNull());
});
