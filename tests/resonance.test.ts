import { describe, expect, it } from 'vitest';
import { GOAL_TEMPLATE } from '../app/lib/plan';
import { pairOf } from '../app/lib/ignored';
import { appendLink } from '../app/lib/markdown-utils';
import { MOST, resonances } from '../app/lib/resonance';
import { stem } from '../app/lib/stem.mjs';
import type { Note } from '../app/types';

const note = (title: string, content = '', id = title): Note => ({ id, title, content, createdAt: '', updatedAt: '' });
const strong = (notes: Note[], id: string) => resonances(notes, id, new Set()).list.filter((r) => r.strong);
const find = (notes: Note[], ignored: string[] = []) => resonances(notes, notes[0].id, new Set(ignored)).list;
const why = (notes: Note[]) => find(notes).map((r) => [r.id, ...r.reasons]);

describe('resonances', () => {
  it('voit un titre écrit sans lien, dans les deux sens, sans casse ni accents', () => {
    expect(why([note('Refonte du site', 'Appeler le CLIENT dupont'), note('Client Dupont'), note('Bilan', 'après la refonte, du site')])).toEqual([
      ['Client Dupont', 'Son titre est écrit dans cette note'],
      ['Bilan', 'Elle écrit le titre de cette note'],
    ]);
  });

  it('exige le mot entier, et ignore code, adresses, tags, titres courts et titres des modèles', () => {
    const notes = [
      note('A', `${GOAL_TEMPLATE}\nmaisonnette \`Serveur\` https://x.fr/jardin #cuisine TVA 2027`),
      ...['Maison', 'Serveur', 'Jardin', 'Cuisine', 'TVA', '2027', 'Objectif', 'Bilan'].map((t) => note(t)),
    ];
    expect(strong(notes, 'A')).toEqual([]);
  });

  it('ne propose pas une note déjà liée, dans un sens ou dans l’autre', () => {
    expect(find([note('A', '[[Client Dupont]] client dupont #x'), note('Client Dupont', '#x'), note('B', '[[A]] #x')])).toEqual([]);
  });

  it('écarte les notes qui partagent un tag, même du même titre', () => {
    const notes = [note('Bail', 'loyer caution #appart', '1'), note('Bail', 'loyer caution #appart', '2'), note('Loyer', 'caution #autre', '3')];
    expect(find(notes).map((r) => r.id)).toEqual(['3']);
  });

  it('une note liée aux deux ne les écarte pas', () => {
    const notes = [note('A', 'loyer caution'), note('B', 'loyer caution'), note('Index', '[[A]] [[B]]')];
    expect(why(notes)).toEqual([['B', 'Mots communs : caution, loyer']]);
  });

  it('au plus cinq, les plus fortes d’abord, toujours dans le même ordre', () => {
    const notes = [note('A', 'loyer caution et Zone Nord'), note('Zone Nord'), ...['F', 'D', 'B', 'E', 'C'].map((t) => note(t, 'loyer caution'))];
    const ids = find(notes).map((r) => r.id);
    expect(ids).toEqual(['Zone Nord', 'B', 'C', 'D', 'E']);
    expect(ids).toHaveLength(MOST);
    expect(resonances([notes[0], ...notes.slice(1).reverse()], 'A', new Set()).list.map((r) => r.id)).toEqual(ids);
  });

  it('oublie les paires ignorées, dans les deux sens', () => {
    const notes = [note('A', 'loyer caution'), note('B', 'loyer caution')];
    expect(find(notes, [pairOf('B', 'A')])).toEqual([]);
    expect(resonances(notes, 'B', new Set([pairOf('A', 'B')])).list).toEqual([]);
  });

  it('met en premier une note du même titre, sans proposer de lien ambigu', () => {
    const notes = [note('Assurance auto', 'contrat', '1'), note('assurance  Auto', 'vide', '2'), note('Double', 'farine', '3')];
    expect(find(notes)).toMatchObject([{ id: '2', reasons: ['Même titre'], linkable: false }]);
    const same = 'loyer caution';
    const list = [note('A', same), note('Double', '', '1'), note('Double', same, '2'), note('', same, '3'), note('Seul', same)];
    expect(Object.fromEntries(find(list).map((r) => [r.id, r.linkable]))).toEqual({ 2: false, 3: false, Seul: true });
  });

  describe('sur un petit coffre réaliste, sans tag ni lien', () => {
    const vault = [
      note('Assurance voiture', 'Renouveler le contrat MAIF avant juin. Franchise trop élevée, demander un devis à la MACIF.'),
      note('Appel MAIF', "Le conseiller propose de baisser la franchise du contrat si je groupe avec l'habitation."),
      note('Voyage au Japon', 'Billets pour Tokyo en octobre, puis Kyoto en train. Prendre le JR Pass.'),
      note('Budget Japon', 'Vol 900 €, hôtels 1200 €, JR Pass 300 €. Garder une marge pour Kyoto.'),
      note('Stabiliser la SASU', 'Trouver deux clients réguliers, revoir le tarif journalier, provisionner la TVA.'),
      note('Rendez-vous comptable', 'Questions : TVA sur les débits, tarif journalier minimum, dividendes de la SASU.'),
      note('Recette de pain', "500 g de farine, 350 g d'eau, sel, levain. Cuisson 45 minutes au four."),
      note('Pizza maison', 'Farine, levain, huile. Four très chaud, cuisson 8 minutes.'),
      note('Idées de cadeaux', "Un livre pour maman, une montre pour papa. Penser à commander avant Noël."),
      note('Réparer le vélo', 'Changer la chaîne et les patins de frein. Voir le magasin du centre.'),
      note('Lectures', 'Finir le livre sur Unix. Commencer celui de Meadows.'),
      note('Réunion du 12', 'Point rapide avec toute l’équipe, rien de décidé, on se revoit bientôt.'),
    ];
    const ids = (id: string) => strong(vault, id).map((r) => r.id);
    it.each([
      ['Assurance voiture', 'Appel MAIF'],
      ['Voyage au Japon', 'Budget Japon'],
      ['Stabiliser la SASU', 'Rendez-vous comptable'],
      ['Recette de pain', 'Pizza maison'],
    ])('« %s » et « %s » se trouvent, et rien d’autre', (a, b) => {
      expect(ids(a)).toEqual([b]);
      expect(ids(b)).toEqual([a]);
    });
    it.each(['Idées de cadeaux', 'Réparer le vélo', 'Lectures', 'Réunion du 12'])('« %s » reste seule', (id) => {
      expect(ids(id)).toEqual([]);
    });
    it('les mots sont montrés comme ils sont écrits', () => {
      expect(strong(vault, 'Assurance voiture')[0].reasons).toEqual(['Mots communs : maif, franchise, contrat']);
    });
  });

  it('une série numérotée ne se propose pas toute entière', () => {
    const serie = Array.from({ length: 30 }, (_, i) => note(`Veille ${i + 1}`));
    expect(strong(serie, 'Veille 1')).toEqual([]);
  });
});

describe('second coffre, avec d’autres formes des mots', () => {
  const vault = [
    note('Facturation', 'Relancer les impayés, envoyer les factures aux clients avant la fin du trimestre.'),
    note('Fin de trimestre', 'Penser à facturer chaque client, puis relance de ceux qui n’ont rien payé.'),
    note('Potager', 'Tomates et courgettes. Arrosage le soir, plantation après les gelées.'),
    note('À faire dehors', 'Planter les tomates, arroser, tailler la haie.'),
    note('Sauvegardes', 'Configurer rsync sur le serveur, une copie chaque nuit.'),
    note('Panne de mardi', 'Le disque du serveur était plein, la sauvegarde rsync a échoué.'),
    note('Anniversaire de Léa', 'Gâteau, bougies, inviter les cousins.'),
    note('Films à voir', 'Le dernier Miyazaki, et revoir Playtime.'),
    note('Mot de passe du wifi', 'Collé sous la box.'),
    note('Pensée', 'Faire moins de choses mais les faire bien. Prendre le temps.'),
  ];
  it.each([
    ['Facturation', 'Fin de trimestre'],
    ['Potager', 'À faire dehors'],
    ['Sauvegardes', 'Panne de mardi'],
  ])('« %s » et « %s » se trouvent, et rien d’autre', (a, b) => {
    expect(strong(vault, a).map((r) => r.id)).toEqual([b]);
    expect(strong(vault, b).map((r) => r.id)).toEqual([a]);
  });
  it.each(['Anniversaire de Léa', 'Films à voir', 'Mot de passe du wifi', 'Pensée'])('« %s » reste seule', (id) => {
    expect(strong(vault, id)).toEqual([]);
  });
});

it('un seul mot en commun est montré, jamais mis en avant', () => {
  expect(find([note('A', 'levain'), note('B', 'levain')])).toMatchObject([{ id: 'B', strong: false, reasons: ['Mot commun : levain'] }]);
});

it('un mot répété compte davantage', () => {
  const others = ['farine sel', 'huile sel', 'eau sel'].map((t, i) => note(`n${i}`, t));
  const score = (text: string) => resonances([note('A', 'levain levain levain levain farine'), note('B', text), ...others], 'A', new Set()).list.find((r) => r.id === 'B')!.score;
  expect(score('levain levain levain four')).toBeGreaterThan(score('levain four four four'));
});

it('compte les notes écartées', () => {
  const notes = [note('A', '[[B]] #x'), note('B'), note('C', '#x'), note('D', '#x'), note('E', '[[A]]')];
  expect(resonances(notes, 'A', new Set())).toEqual({ list: [], linked: 2, tagged: 2 });
});

it('stem réunit les mots d’une même famille', () => {
  for (const family of ['facture factures facturer facturation', 'loyer loyers', 'résonance Résonances resonance', 'planter plantation', 'arroser arrosage', 'nettoyer nettoyage']) {
    expect(new Set(family.split(' ').map(stem)).size).toBe(1);
  }
  for (const [a, b] of [['loyer', 'loi'], ['partage', 'part'], ['station', 'st'], ['avantage', 'avant'], ['village', 'ville']]) {
    expect(stem(a)).not.toBe(stem(b));
  }
});

it('appendLink place le lien en fin de note, à la suite des autres', () => {
  expect(appendLink('', 'B')).toBe('[[B]]');
  expect(appendLink('- un\n- \n', 'B')).toBe('- un\n-\n\n[[B]]');
  expect(appendLink('texte\n\n[[B]]\n', 'C')).toBe('texte\n\n[[B]] [[C]]');
});
