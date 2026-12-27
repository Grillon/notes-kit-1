import { describe, expect, it } from 'vitest';
import { noteLabel } from '../app/lib/kanban';
import { findNote, noteSlug, renameLinks } from '../app/lib/markdown-utils';
import { currentPlan, goalsIn, planLabel, planOf } from '../app/lib/plan';
import type { Note } from '../app/types';

const note = (id: string, patch: Partial<Note> = {}): Note => ({
  id, title: id, content: '', createdAt: id, updatedAt: '', ...patch,
});

describe('planning', () => {
  it('ne lit que des trimestres valides', () => {
    expect(planOf('2027-T1')).toEqual({ year: 2027, q: 1 });
    for (const bad of ['2027-T5', '27-T1', '2027', null, undefined, 3]) expect(planOf(bad)).toBeNull();
    expect(planLabel('2027-T4')).toBe('T4 2027');
  });

  it.each([[0, 1], [2, 1], [3, 2], [11, 4]])('mois %i : trimestre %i', (month, q) => {
    expect(currentPlan(new Date(2027, month, 1))).toBe(`2027-T${q}`);
  });

  it("range les objectifs par ordre de création, dans leur trimestre", () => {
    const notes = [note('b', { plan: '2027-T1' }), note('a', { plan: '2027-T1' }), note('c', { plan: '2028-T1' }), note('d')];
    expect(goalsIn(notes, '2027-T1').map((n) => n.id)).toEqual(['a', 'b']);
  });
});

describe('préfixes', () => {
  it('distinguent objectif, carte, les deux, ou simple note', () => {
    expect(noteLabel(note('SASU', { plan: '2027-T1' }))).toBe('[P27] SASU');
    expect(noteLabel(note('SASU', { plan: '2027-T1', stage: 'todo' }))).toBe('[P27][K] SASU');
    expect(noteLabel(note('SASU', { stage: 'todo' }))).toBe('[K] SASU');
    expect(noteLabel(note('', { plan: null }))).toBe('(sans titre)');
  });

  it('recopiés dans un lien, ils ouvrent la note et survivent au renommage', () => {
    const notes = [note('Ma SASU')];
    for (const link of ['Ma SASU', '[P27] Ma SASU', '[P27][K] Ma SASU', '[K] Ma SASU']) {
      expect(findNote(notes, noteSlug(link))?.id).toBe('Ma SASU');
    }
    expect(renameLinks('[[[P27][K] Ma SASU]] [[[P27] Autre]] [[ma sasu]]', 'ma-sasu', 'Société')).toBe(
      '[[[P27][K] Société]] [[[P27] Autre]] [[Société]]'
    );
  });
});
