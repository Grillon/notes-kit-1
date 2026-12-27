import { describe, expect, it } from 'vitest';
import { applyFormat, insertBlock, insertWord, tagSyntax, type Edit, type Format } from '../app/lib/markdown-edit';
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
