import { describe, expect, it } from 'vitest';
import { extractTags, noteLinkTarget, noteSlug, renderMarkdown } from '../app/lib/markdown-utils';

describe('extractTags', () => {
  it('extrait les tags simples et composés', () => {
    expect(extractTags("Un #projet et #'tag composé'")).toEqual(['projet', 'tag composé']);
  });

  it('met en minuscules et dédoublonne', () => {
    expect(extractTags('#Todo #todo #TODO')).toEqual(['todo']);
  });

  it('ne confond pas un titre Markdown avec un tag', () => {
    expect(extractTags('# Titre\n## Sous-titre')).toEqual([]);
  });

  it("ne prend pas l'ancre d'une adresse pour un tag", () => {
    expect(extractTags('https://x.fr/#intro https://x.fr/p#fin (#vrai) #autre')).toEqual(['vrai', 'autre']);
  });

  it('renvoie une liste vide sans tag', () => {
    expect(extractTags('')).toEqual([]);
  });

  it('gère les tags accentués', () => {
    expect(extractTags('#idée, #Été #日本 #v2_ok')).toEqual(['idée', 'été', '日本', 'v2_ok']);
  });
});

describe('renderMarkdown', () => {
  it('transforme [[Titre]] en lien de note', () => {
    expect(renderMarkdown('Voir [[Ma Note]].')).toBe('Voir [Ma Note](note:ma-note).');
  });

  it('transforme plusieurs liens sur une même ligne', () => {
    expect(renderMarkdown('[[A]] et [[B]]')).toBe('[A](note:a) et [B](note:b)');
  });

  it('ne touche pas au code', () => {
    const md = '`[[ -f a ]]`\n```sh\nif [[ -f b ]]; then\n```';
    expect(renderMarkdown(md)).toBe(md);
  });

  it('retrouve un titre avec accents, parenthèses et pour cent', () => {
    const title = 'Été (100 %) à faire';
    const href = renderMarkdown(`[[${title}]]`).match(/\]\(([^)]*)\)$/)![1];
    expect(noteLinkTarget(href)).toBe(noteSlug(title));
    expect(noteLinkTarget('https://example.com')).toBeNull();
  });

  it('laisse les liens Markdown ordinaires intacts', () => {
    const md = '[site](https://example.com)';
    expect(renderMarkdown(md)).toBe(md);
  });
});
