import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import { describe, expect, it } from 'vitest';
import { remarkAttributes } from '../app/lib/remarkAttributes';

const render = (md: string) =>
  renderToStaticMarkup(<ReactMarkdown remarkPlugins={[remarkAttributes]}>{md}</ReactMarkdown>);

describe('remarkAttributes', () => {
  it('applique la largeur et retire le bloc du texte', () => {
    const html = render('![photo](a.png){width=200px} suite');
    expect(html).toContain('width="200px"');
    expect(html).toContain('suite');
    expect(html).not.toContain('{');
  });

  it('ajoute px aux dimensions sans unité', () => {
    expect(render('![x](a.png){height=50}')).toContain('height="50px"');
  });

  it('ignore une dimension invalide', () => {
    expect(render('![x](a.png){width=abc}')).not.toContain('width');
  });

  it('centre une image', () => {
    expect(render('![x](a.png){align=center}')).toContain('margin-left:auto;margin-right:auto');
  });

  it('fait flotter une image avec une marge du côté opposé', () => {
    expect(render('![x](a.png){float=right}')).toContain('float:right;margin-left:1em');
  });

  it('ignore un alignement inconnu', () => {
    expect(render('![x](a.png){align=diagonal}')).not.toContain('style');
  });

  it("remplace le texte alternatif", () => {
    expect(render('![avant](a.png){alt=apres}')).toContain('alt="apres"');
  });

  it('lit les attributs placés dans le titre', () => {
    const html = render('![x](a.png "Légende {width=80%}")');
    expect(html).toContain('width="80%"');
    expect(html).toContain('title="Légende"');
  });

  it('laisse une image sans attributs inchangée', () => {
    expect(render('![x](a.png)')).toContain('<p><img src="a.png" alt="x"/></p>');
  });
});
