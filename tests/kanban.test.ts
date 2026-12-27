import { describe, expect, it } from 'vitest';
import { CARD_TEMPLATE, cardsIn, stepLines, toggleStep } from '../app/lib/kanban';
import type { Note } from '../app/types';

const NOW = new Date(2026, 11, 28, 0, 10); // 28 décembre, encore le 27 en temps universel
/** Bascule l'étape dont la ligne contient ce texte (dernière par défaut). */
const toggle = (content: string, text: string, first = false) => {
  const rows = content.split('\n');
  const at = first ? rows.findIndex((r) => r.includes(text)) : rows.findLastIndex((r) => r.includes(text));
  const edit = toggleStep(content, at + 1, NOW);
  return edit && content.slice(0, edit.from) + edit.text + content.slice(edit.to);
};
const card = (id: string, extra: Partial<Note>): Note => ({
  id, title: id, content: '', createdAt: '', updatedAt: '2026-01-01', stage: 'todo', ...extra,
});

describe('cardsIn', () => {
  it('trie par priorité, puis par modification récente, et ignore les simples notes', () => {
    const notes = [
      card('basse', { priority: 'low', updatedAt: '2026-09-01' }),
      card('ancienne', { priority: 'normal' }),
      card('récente', { updatedAt: '2026-02-01' }), // sans priorité : normale
      card('haute', { priority: 'high' }),
      card('ailleurs', { stage: 'done' }),
      card('note', { stage: undefined }),
      card('retirée', { stage: null }),
    ];
    expect(cardsIn(notes, 'todo').map((n) => n.id)).toEqual(['haute', 'récente', 'ancienne', 'basse']);
  });
});

describe('toggleStep', () => {
  const START = '## Prochaines étapes\n\n- [ ] un\n- [ ] deux\n\n## Étapes effectuées\n';

  it('déplace une étape sous la date locale du jour', () => {
    expect(toggle(START, 'un')).toBe(
      '## Prochaines étapes\n\n- [ ] deux\n\n## Étapes effectuées\n\n### 28/12/2026\n\n- [x] un'
    );
  });

  it('réutilise la date du jour et garde les jours précédents', () => {
    const before = `${START}\n### 01/12/2026\n\n- [x] zéro\n`;
    const once = toggle(before, 'un')!;
    expect(toggle(once, 'deux')).toBe(
      '## Prochaines étapes\n\n\n## Étapes effectuées\n\n### 01/12/2026\n\n- [x] zéro\n\n### 28/12/2026\n\n- [x] un\n- [x] deux'
    );
  });

  it('crée la section des étapes effectuées si elle manque', () => {
    expect(toggle('## Prochaines étapes\n- [ ] un\n', 'un')).toBe(
      '## Prochaines étapes\n\n## Étapes effectuées\n\n### 28/12/2026\n\n- [x] un'
    );
  });

  it("emporte les lignes en retrait et laisse la section suivante intacte", () => {
    const text = '## Prochaines étapes\n- [ ] un\n  détail\n  - [ ] sous\n- [ ] deux\n\n## Étapes effectuées\n\n## Suite\nfin';
    expect(toggle(text, 'un')).toBe(
      '## Prochaines étapes\n- [ ] deux\n\n## Étapes effectuées\n\n### 28/12/2026\n\n- [x] un\n  détail\n  - [ ] sous\n\n## Suite\nfin'
    );
  });

  it('distingue deux étapes au même texte', () => {
    const text = '## Prochaines étapes\n- [ ] x\n- [ ] milieu\n- [ ] x\n';
    expect(toggle(text, '] x')!.startsWith('## Prochaines étapes\n- [ ] x\n- [ ] milieu\n\n')).toBe(true);
    expect(toggle(text, '] x', true)!.startsWith('## Prochaines étapes\n- [ ] milieu\n- [ ] x\n')).toBe(true);
  });

  it('ignore les titres dans un bloc de code et les cases hors des étapes', () => {
    expect(stepLines('```\n## Prochaines étapes\n- [ ] un\n```\n- [ ] deux').size).toBe(0);
    expect(toggleStep('## Description\n- [ ] un', 2)).toBeNull();
    expect(toggleStep(START, 1)).toBeNull();
    expect(stepLines(CARD_TEMPLATE).size).toBe(0); // case vide du modèle
  });

  it("décocher annule : l'étape revient et la date vide disparaît", () => {
    const done = toggle(START, 'deux')!;
    expect(toggle(done, 'deux')!.trimEnd()).toBe(START.trimEnd());
  });

  it('remplit la case vide du modèle plutôt que de la laisser devant', () => {
    const text = '## Prochaines étapes\n\n- [ ] \n\n## Étapes effectuées\n\n### 01/12/2026\n\n- [x] un\n';
    expect(toggle(text, 'un')!.trimEnd()).toBe('## Prochaines étapes\n\n- [ ] un\n\n## Étapes effectuées');
  });
});
