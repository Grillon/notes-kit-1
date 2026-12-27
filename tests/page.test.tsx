// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encryptVault } from '../app/lib/crypto-pen';
import { storage } from '../app/lib/storage';
import Page from '../app/page';
import type { Note } from '../app/types';

const note = (id: string, title: string, content: string): Note => ({
  id,
  title,
  content,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
});

vi.mock('../app/lib/storage', () => ({
  storage: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    import: vi.fn(),
    export: vi.fn(),
    listImages: async () => [],
    listFiles: async () => [],
    listAllImages: async () => [],
    listAllFiles: async () => [],
  },
}));

beforeEach(() => {
  vi.mocked(storage.remove).mockReset();
  vi.mocked(storage.import).mockReset();
  vi.mocked(storage.list).mockResolvedValue([
    note('a', 'Courses', 'pommes'),
    note('b', 'Travail', '**réunion** #bureau'),
  ]);
});
afterEach(cleanup);

/** Choisit un fichier dans l'input du bouton donné (jsdom n'a pas File.text). */
const pick = (label: RegExp, text: string) =>
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [{ name: 'f.json', text: async () => text }] },
  });

describe('Page', () => {
  it('affiche les notes et ouvre celle sur laquelle on clique', async () => {
    render(<Page />);
    fireEvent.click(await screen.findByText('Travail'));
    expect(await screen.findByDisplayValue('**réunion** #bureau')).toBeTruthy();
    expect(screen.getByText('réunion').tagName).toBe('STRONG');
  });

  it('affiche la version et le commit déployés', async () => {
    vi.stubEnv('APP_VERSION', '1.2.3');
    vi.stubEnv('APP_COMMIT', 'abc1234');
    render(<Page />);
    expect(await screen.findByText('Portable Notes v1.2.3 · abc1234')).toBeTruthy();
    vi.unstubAllEnvs();
  });

  it('liste les tags de toutes les notes', async () => {
    render(<Page />);
    await screen.findByText('Travail');
    fireEvent.click(screen.getByText('🏷️ Tags'));
    expect(screen.getByText('#bureau')).toBeTruthy();
  });

  it('filtre la liste avec la recherche', async () => {
    render(<Page />);
    await screen.findByText('Travail');
    fireEvent.change(screen.getByPlaceholderText('Rechercher...'), { target: { value: 'pommes' } });
    expect(screen.queryByText('Travail')).toBeNull();
    expect(screen.getByText('Courses')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Rechercher...'), { target: { value: 'zzz' } });
    expect(screen.getByText('Aucun résultat')).toBeTruthy();
  });

  it("filtre au clic sur un tag composé, depuis la liste ou l'éditeur", async () => {
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Courses', 'pommes'),
      note('b', 'Travail', "#'été prochain'"),
    ]);
    render(<Page />);
    fireEvent.click(await screen.findByText('🏷️ Tags'));
    fireEvent.click(await screen.findByText('#été prochain'));
    expect(screen.getByText('Travail')).toBeTruthy();
    expect(screen.queryByText('Courses')).toBeNull();

    fireEvent.click(screen.getByText('Travail'));
    fireEvent.click(screen.getByTitle('Effacer'));
    expect(screen.getByText('Courses')).toBeTruthy();
    fireEvent.click(screen.getByText('🏷️ Tags'));
    fireEvent.click(screen.getAllByRole('button', { name: '#été prochain' })[0]);
    expect(screen.getByText('Travail')).toBeTruthy();
    expect(screen.queryByText('Courses')).toBeNull();
  });

  it('efface la recherche à la création, pour montrer la nouvelle note', async () => {
    vi.mocked(storage.create).mockResolvedValue(note('c', '', ''));
    render(<Page />);
    await screen.findByText('Travail');
    const input = screen.getByPlaceholderText<HTMLInputElement>('Rechercher...');
    fireEvent.change(input, { target: { value: 'pommes' } });
    fireEvent.click(screen.getByText('+ Nouvelle note'));
    await waitFor(() => expect(input.value).toBe(''));
  });

  it('ouvre la note visée par un lien [[Titre]], ou signale son absence', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Index', 'Voir [[Été (2026)]] et [[Absente]]'),
      note('b', 'Été (2026)', 'plage'),
    ]);
    render(<Page />);
    fireEvent.click(await screen.findByRole('link', { name: 'Absente' }));
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('absente'));
    fireEvent.click(screen.getByRole('link', { name: 'Été (2026)' }));
    expect(await screen.findByDisplayValue('plage')).toBeTruthy();
  });

  it('View alterne les deux côtés, l’aperçu seul, puis l’édition seule', async () => {
    const { container } = render(<Page />);
    const text = await screen.findByDisplayValue('pommes');
    const button = screen.getByText('View : les deux');
    const preview = container.querySelector('.markdown-preview')!;
    const seen = [1, 2, 3].map(() => {
      fireEvent.click(button);
      const editHidden = !!text.closest('.md\\:hidden');
      return [button.textContent, !editHidden, !preview.classList.contains('md:hidden')];
    });
    expect(seen).toEqual([
      ['View : aperçu', false, true],
      ['View : édition', true, false],
      ['View : les deux', true, true],
    ]);
  });

  it('ne supprime une note que si on confirme', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(screen.getByText('Supprimer'));
    expect(storage.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByText('Supprimer'));
    await waitFor(() => expect(storage.remove).toHaveBeenCalledWith('a'));
  });

  it('enregistre la saisie en cours avant d’exporter', async () => {
    const order: string[] = [];
    vi.mocked(storage.update).mockImplementation(async () => { order.push('update'); return undefined; });
    vi.mocked(storage.export).mockImplementation(async () => { order.push('export'); return '{}'; });
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<Page />);
    fireEvent.change(await screen.findByDisplayValue('pommes'), { target: { value: 'poires' } });
    fireEvent.click(screen.getByText('⤓ Export'));
    await waitFor(() => expect(order).toEqual(['update', 'export']));
  });

  it("signale un import clair qui échoue", async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(storage.import).mockRejectedValue(new Error('invalide'));
    render(<Page />);
    await screen.findByText('Travail');
    pick(/⤒ Import/, 'x');
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("L'import a échoué")));
  });

  it("n'accuse le mot de passe que si le déchiffrement échoue", async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('bon');
    vi.mocked(storage.import).mockRejectedValue(new Error('base'));
    const box = JSON.stringify(await encryptVault('bon', { notes: [] }));
    render(<Page />);
    await screen.findByText('Travail');
    pick(/Import chiffré/, box);
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('bien été déchiffré')));
    prompt.mockReturnValue('mauvais');
    pick(/Import chiffré/, box);
    await waitFor(() => expect(alert).toHaveBeenLastCalledWith(expect.stringContaining('Mot de passe incorrect')));
  });
});
