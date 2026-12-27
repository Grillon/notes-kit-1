// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVault } from '../app/hooks/useVault';
import { storage } from '../app/lib/storage';
import type { Note } from '../app/types';

vi.mock('../app/lib/storage', () => ({ storage: { list: vi.fn(), listTrash: async () => [], update: vi.fn(), syncLinks: vi.fn(async () => []) } }));

const note = (id: string, content = ''): Note => ({
  id,
  title: `Titre ${id}`,
  content,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
});
const a = note('a', 'pommes');
const b = note('b', 'poires #fruit');

const setup = async () => {
  const hook = renderHook(() => useVault());
  await act(async () => {}); // chargement initial
  return hook;
};
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.mocked(storage.list).mockReset().mockResolvedValue([a, b]);
  vi.mocked(storage.update).mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('useVault', () => {
  it('charge les notes et active la première', async () => {
    const { result } = await setup();
    expect(result.current.notes).toEqual([a, b]);
    expect(result.current.active).toEqual(a);
    expect(result.current.draft).toEqual(a);
  });

  it('accepte un coffre vide', async () => {
    vi.mocked(storage.list).mockResolvedValue([]);
    const { result } = await setup();
    expect(result.current.active).toBeNull();
    expect(result.current.draft).toBeNull();
  });

  it('change de brouillon avec la note active', async () => {
    const { result } = await setup();
    act(() => result.current.setActive(b));
    expect(result.current.draft).toEqual(b);
  });

  it('enregistre une seule fois, 600 ms après la dernière frappe, avec les tags', async () => {
    const { result } = await setup();
    act(() => result.current.setDraft({ ...a, content: 'x' }));
    await wait(400);
    act(() => result.current.setDraft({ ...a, content: 'x #tag' }));
    await wait(400);
    expect(storage.update).not.toHaveBeenCalled();
    await wait(200);
    expect(storage.update).toHaveBeenCalledTimes(1);
    expect(storage.update).toHaveBeenCalledWith('a', {
      title: 'Titre a',
      content: 'x #tag',
      tags: ['tag'],
    });
  });

  it('filtre sur le titre et le contenu, sans tenir compte de la casse', async () => {
    const { result } = await setup();
    act(() => result.current.setSearch('  POIRES '));
    expect(result.current.filtered).toEqual([b]);
    act(() => result.current.setSearch('titre a'));
    expect(result.current.filtered).toEqual([a]);
    act(() => result.current.setSearch(''));
    expect(result.current.filtered).toEqual([a, b]);
  });

  it('enregistre la saisie en cours quand on change de note', async () => {
    const { result } = await setup();
    act(() => result.current.setDraft({ ...a, content: 'modifié' }));
    await wait(100);
    act(() => result.current.setActive(b));
    await wait(1000);
    expect(storage.update).toHaveBeenCalledWith('a', expect.objectContaining({ content: 'modifié' }));
  });

  it("n'enregistre rien quand on ouvre une note sans la modifier", async () => {
    await setup();
    await wait(1000);
    expect(storage.update).not.toHaveBeenCalled();
  });

  it("rouvre la version à jour après un aller-retour rapide", async () => {
    vi.mocked(storage.update).mockReturnValue(new Promise(() => {})); // base lente
    const { result } = await setup();
    act(() => result.current.setDraft({ ...a, content: 'modifié' }));
    act(() => result.current.setActive(b));
    act(() => result.current.setActive(result.current.notes[0]));
    expect(result.current.draft).toMatchObject({ id: 'a', content: 'modifié' });
  });

  it('filtre par dossier et trie, notes épinglées en tête', async () => {
    const c = { ...note('c'), title: 'Abricot', folder: 'Fruits' };
    vi.mocked(storage.list).mockResolvedValue([a, { ...b, pinned: true }, c]);
    const { result } = await setup();
    const ids = () => result.current.filtered.map((n) => n.id);
    act(() => result.current.setSort('title'));
    expect(ids()).toEqual(['b', 'c', 'a']);
    act(() => result.current.setFolder('Fruits'));
    expect(ids()).toEqual(['c']);
    act(() => result.current.setFolder(''));
    expect(ids()).toEqual(['b', 'a']);
  });

  it.each([
    ['la fermeture', () => window.dispatchEvent(new Event('pagehide'))],
    ["le passage en arrière-plan", () => {
      vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    }],
  ])("enregistre sans attendre à %s de l'onglet", async (_, leave) => {
    const { result } = await setup();
    act(() => result.current.setDraft({ ...a, content: 'modifié' }));
    await act(async () => leave());
    expect(storage.update).toHaveBeenCalledWith('a', expect.objectContaining({ content: 'modifié' }));
  });

  it("récupère à l'ouverture une saisie que la fermeture a interrompue", async () => {
    vi.mocked(storage.update).mockReturnValue(new Promise(() => {})); // écriture abandonnée
    const first = await setup();
    act(() => first.result.current.setDraft({ ...a, content: 'modifié #t' }));
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    first.unmount();

    vi.mocked(storage.update).mockReset().mockResolvedValue(undefined);
    await setup();
    expect(storage.update).toHaveBeenCalledWith('a', { title: a.title, content: 'modifié #t', tags: ['t'] });
    expect(localStorage.length).toBe(0);
  });

  it("n'écrase pas une version plus récente avec la copie de secours", async () => {
    localStorage.setItem('portable-notes-rescue:a', JSON.stringify({ title: '', content: 'vieux', at: '2024-01-01T00:00:00.000Z' }));
    await setup();
    expect(storage.update).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
  });

  it('garde la saisie quand on reclique sur la note active', async () => {
    const { result } = await setup();
    act(() => result.current.setDraft({ ...a, content: 'modifié' }));
    act(() => result.current.setActive(a));
    expect(result.current.draft?.content).toBe('modifié');
    await wait(600);
    expect(storage.update).toHaveBeenCalledTimes(1);
  });

  it("corrige les liens de la note ouverte sans perdre la frappe en cours", async () => {
    vi.mocked(storage.list).mockResolvedValue([a, { ...b, content: '[[Titre a]]' }]);
    const { result } = await setup();
    let finish!: (r: { from: string; to: string }[]) => void;
    vi.mocked(storage.syncLinks).mockReturnValueOnce(new Promise((r) => (finish = r)));
    act(() => result.current.setActive({ ...b, content: '[[Titre a]]' }));
    act(() => result.current.setDraft((d) => d && { ...d, content: d.content + ' suite' }));
    await act(async () => finish([{ from: 'titre-a', to: 'Neuf' }]));
    expect(result.current.draft?.content).toBe('[[Neuf]] suite');
    await wait(600);
    expect(storage.update).toHaveBeenLastCalledWith('b', expect.objectContaining({ content: '[[Neuf]] suite' }));
  });

  describe("copie de secours arrivée après l'ouverture", () => {
    const KEY = 'portable-notes-rescue:a';
    const arrive = () => {
      const newValue = JSON.stringify({ title: a.title, content: 'dernière frappe', at: '2026-01-01T00:00:00.000Z' });
      localStorage.setItem(KEY, newValue);
      window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue }));
    };

    it('est reprise et affichée', async () => {
      const { result } = await setup();
      vi.mocked(storage.update).mockImplementation(async () => {
        vi.mocked(storage.list).mockResolvedValue([{ ...a, content: 'dernière frappe' }, b]);
        return undefined;
      });
      act(arrive);
      await wait(1100);
      expect(storage.update).toHaveBeenCalledWith('a', expect.objectContaining({ content: 'dernière frappe' }));
      expect(result.current.draft?.content).toBe('dernière frappe');
      expect(localStorage.length).toBe(0);
    });

    it("est laissée à l'autre onglet s'il a fini d'enregistrer", async () => {
      await setup();
      act(arrive);
      localStorage.removeItem(KEY);
      await wait(1100);
      expect(storage.update).not.toHaveBeenCalled();
    });
  });
});
