// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptVault, encryptVault } from '../app/lib/crypto-pen';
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
    listTrash: vi.fn(),
    organize: vi.fn(),
    renameFolder: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    import: vi.fn(),
    resolve: vi.fn(),
    syncLinks: vi.fn(async () => []),
    export: vi.fn(),
    listImages: async () => [],
    listFiles: async () => [],
    listAllImages: async () => [],
    listAllFiles: async () => [],
  },
}));

beforeEach(() => {
  localStorage.clear(); // volets et vues retenus
  window.history.replaceState(null, '');
  vi.mocked(storage.remove).mockReset();
  vi.mocked(storage.import).mockReset();
  vi.mocked(storage.organize).mockReset();
  vi.mocked(storage.export).mockReset().mockResolvedValue('{"notes":[]}');
  vi.mocked(storage.listTrash).mockResolvedValue([]);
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
    const preview = container.querySelector('.markdown-preview')!.parentElement!;
    const seen = [1, 2, 3].map(() => {
      fireEvent.click(button);
      const editHidden = !!text.closest('.md\\:hidden');
      return [button.textContent, !editHidden, !preview.classList.contains('md:hidden')];
    });
    expect(seen).toEqual([
      ['View : droite', false, true],
      ['View : gauche', true, false],
      ['View : les deux', true, true],
    ]);
  });

  it('met à la corbeille sans confirmation, restaure, et confirme avant de détruire', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    vi.mocked(storage.listTrash).mockResolvedValue([note('t', 'Jetée', 'x')]);
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(screen.getByText('Supprimer'));
    await waitFor(() =>
      expect(storage.organize).toHaveBeenCalledWith('a', { deletedAt: expect.any(String) })
    );
    expect(confirm).not.toHaveBeenCalled();
    // Aucune autre note ne prend sa place.
    expect(await screen.findByText('Aucune note sélectionnée')).toBeTruthy();

    fireEvent.click(screen.getByTitle('Corbeille'));
    fireEvent.click(screen.getByTitle('Supprimer définitivement'));
    expect(storage.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByTitle('Supprimer définitivement'));
    await waitFor(() => expect(storage.remove).toHaveBeenCalledWith('t'));
    fireEvent.click(screen.getByTitle('Restaurer'));
    await waitFor(() => expect(storage.organize).toHaveBeenCalledWith('t', { deletedAt: undefined }));
  });

  it('range la note active dans un dossier', async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    const input = screen.getByLabelText('Dossier de la note');
    fireEvent.change(input, { target: { value: ' Maison ' } });
    fireEvent.blur(input);
    await waitFor(() => expect(storage.organize).toHaveBeenCalledWith('a', { folder: 'Maison' }));
  });

  it('insère un tag et un lien depuis la barre d’outils', async () => {
    render(<Page />);
    const text = await screen.findByDisplayValue<HTMLTextAreaElement>('pommes');
    text.setSelectionRange(6, 6);
    fireEvent.click(screen.getByRole('button', { name: /Tags et liens/ }));
    fireEvent.change(screen.getByLabelText('Tag'), { target: { value: 'à faire' } });
    fireEvent.click(screen.getByText('+ Tag'));
    expect(text.value).toBe("pommes #'à faire'");
    text.setSelectionRange(text.value.length, text.value.length);
    fireEvent.change(screen.getByLabelText('Note à lier'), { target: { value: 'Travail' } });
    fireEvent.click(screen.getByText('+ Lien'));
    expect(text.value).toBe("pommes #'à faire' [[Travail]]");
  });

  describe('export et import', () => {
    /** Capture les fichiers proposés au téléchargement. */
    const downloads = () => {
      const files: { name: string; blob: Blob }[] = [];
      let last: Blob;
      vi.stubGlobal('URL', Object.assign(URL, {
        createObjectURL: (b: Blob) => { last = b; return 'blob:x'; },
        revokeObjectURL: () => {},
      }));
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        files.push({ name: this.download, blob: last });
      });
      return files;
    };
    const read = (blob: Blob) => new Promise<string>((resolve) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result as string);
      r.readAsText(blob);
    });
    const passwords = (one: string, two: string) => {
      fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: one } });
      fireEvent.change(screen.getByLabelText('Confirmer le mot de passe'), { target: { value: two } });
    };

    it('chiffre par défaut, après confirmation du mot de passe et enregistrement de la saisie', async () => {
      const files = downloads();
      const order: string[] = [];
      vi.mocked(storage.update).mockImplementation(async () => { order.push('update'); return undefined; });
      vi.mocked(storage.export).mockImplementation(async () => { order.push('export'); return '{"notes":[1]}'; });
      render(<Page />);
      fireEvent.change(await screen.findByDisplayValue('pommes'), { target: { value: 'poires' } });
      fireEvent.click(screen.getByText('🔐 Exporter'));
      const send = within(screen.getByRole('dialog')).getByText('🔐 Exporter');
      passwords('secret', 'secrte');
      fireEvent.click(send);
      expect(screen.getByRole('alert').textContent).toContain('différents');
      expect(files).toEqual([]);
      passwords('secret', 'secret');
      fireEvent.click(send);
      const link = await screen.findByText<HTMLAnchorElement>('Ouvrir PairDrop');
      expect(link.href).toBe('https://pairdrop.net/');
      expect(order).toEqual(['update', 'export']);
      expect(storage.export).toHaveBeenCalledWith(undefined);
      expect(files[0].name).toMatch(/^portable-notes-[\d-]+\.pen\.json$/);
      const box = JSON.parse(await read(files[0].blob));
      expect(await decryptVault('secret', box)).toEqual({ notes: [1] });
    });

    it('exporte une seule note depuis son bouton, sans révéler son titre, ou un tag en clair', async () => {
      const files = downloads();
      render(<Page />);
      await screen.findByText('Travail');
      fireEvent.click(screen.getAllByTitle('Exporter cette note')[1]);
      passwords('x', 'x');
      fireEvent.click(within(screen.getByRole('dialog')).getByText('🔐 Exporter'));
      await screen.findByText('Ouvrir PairDrop');
      expect(storage.export).toHaveBeenLastCalledWith(['b']);
      expect(files[0].name).not.toContain('Travail');
      fireEvent.click(screen.getByTitle('Fermer'));

      fireEvent.click(screen.getByText('🔐 Exporter'));
      fireEvent.change(screen.getByLabelText('Quoi'), { target: { value: 'tag' } });
      fireEvent.click(screen.getByLabelText('Exporter sans chiffrement'));
      fireEvent.click(screen.getByText('Exporter en clair'));
      await screen.findByText('Ouvrir PairDrop');
      expect(storage.export).toHaveBeenLastCalledWith(['b']);
      expect(await read(files[1].blob)).toBe('{"notes":[]}');
    });

    it('signale un import qui échoue', async () => {
      const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(storage.import).mockRejectedValue(new Error('invalide'));
      render(<Page />);
      await screen.findByText('Travail');
      pick(/Importer/, 'x');
      await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("L'import a échoué")));
    });

    it('reconnaît un fichier chiffré et laisse réessayer le mot de passe', async () => {
      const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
      vi.mocked(storage.import).mockResolvedValue({ added: 2, updated: 0, restored: 1, unchanged: 0, conflicts: [] });
      const box = JSON.stringify(await encryptVault('bon', { notes: [] }));
      render(<Page />);
      await screen.findByText('Travail');
      pick(/Importer/, box);
      const input = await screen.findByLabelText('Mot de passe du fichier');
      const send = within(screen.getByRole('dialog')).getByText('Importer');
      fireEvent.change(input, { target: { value: 'mauvais' } });
      fireEvent.click(send);
      expect((await screen.findByRole('alert')).textContent).toContain('Mot de passe incorrect');
      expect(storage.import).not.toHaveBeenCalled();
      fireEvent.change(input, { target: { value: 'bon' } });
      fireEvent.click(send);
      await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('2 ajoutée(s)')));
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});

describe('Kanban', () => {
  const card = { ...note('c', 'Peindre', '## Prochaines étapes\n\n- [ ] poncer\n'), stage: 'todo' as const };
  const column = (name: string) => within(screen.getByRole('region', { name }));
  const openBoard = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Kanban$/ }));
    await screen.findByRole('heading', { name: 'Kanban' });
  };
  beforeEach(() => {
    vi.mocked(storage.update).mockReset();
    vi.mocked(storage.create).mockReset();
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Courses', 'pommes'), card]);
  });

  it('montre la carte dans sa colonne et ouvre sa note', async () => {
    render(<Page />);
    await openBoard();
    fireEvent.click(column('À faire').getByText('Peindre'));
    expect(screen.queryByRole('heading', { name: 'Kanban' })).toBeNull();
    expect(screen.getByDisplayValue('Peindre')).toBeTruthy();
    expect((screen.getByLabelText('Étape') as HTMLSelectElement).value).toBe('todo');
  });

  it('enregistre la saisie en attente avant de changer la priorité', async () => {
    render(<Page />);
    fireEvent.click(await screen.findByText('[K] Peindre'));
    fireEvent.change(screen.getByDisplayValue('Peindre'), { target: { value: 'Peindre le mur' } });
    fireEvent.change(screen.getByLabelText('Priorité'), { target: { value: 'high' } });
    await waitFor(() => expect(storage.update).toHaveBeenCalledTimes(2));
    expect(vi.mocked(storage.update).mock.calls[0][1]).toMatchObject({ title: 'Peindre le mur' });
    expect(vi.mocked(storage.update).mock.calls[1]).toEqual(['c', { priority: 'high' }]);
  });

  it("demande le titre, puis crée la carte dans l'étape choisie", async () => {
    render(<Page />);
    await openBoard();
    fireEvent.click(column('En attente').getByRole('button', { name: '+' }));
    const input = screen.getByLabelText('Titre de la carte');
    fireEvent.submit(input); // sans titre : pas de carte
    expect(storage.create).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: ' Devis ' } });
    fireEvent.submit(input);
    await waitFor(() => expect(storage.create).toHaveBeenCalledTimes(1));
    expect(vi.mocked(storage.create).mock.calls[0][1]).toMatchObject({
      title: 'Devis',
      stage: 'waiting',
      priority: 'normal',
      content: expect.stringContaining('## Prochaines étapes'),
    });
    expect(screen.queryByLabelText('Titre de la carte')).toBeNull();
  });

  it('glisse une carte par sa poignée en vue verticale, et retient cette vue', async () => {
    localStorage.clear();
    const { unmount } = render(<Page />);
    await openBoard();
    expect(screen.queryByTitle('Glisser vers une autre étape')).toBeNull();
    fireEvent.click(screen.getByText('Vue : horizontale'));
    const handle = screen.getByTitle('Glisser vers une autre étape');
    const under = (name: string) => {
      document.elementFromPoint = () => screen.getByRole('region', { name });
    };
    const drag = (end: 'pointerUp' | 'pointerCancel') => {
      fireEvent.pointerDown(handle, { button: 0 });
      fireEvent.pointerMove(handle);
      fireEvent[end](handle);
      fireEvent.click(handle);
    };
    under('À faire'); // reposée au même endroit
    drag('pointerUp');
    under('Fait'); // geste interrompu
    drag('pointerCancel');
    expect(storage.update).not.toHaveBeenCalled();
    drag('pointerUp');
    await waitFor(() => expect(storage.update).toHaveBeenCalledWith('c', { stage: 'done' }));
    expect(storage.update).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { name: 'Kanban' })).toBeTruthy(); // carte non ouverte
    unmount();
    render(<Page />);
    await openBoard();
    expect(screen.getByText('Vue : verticale')).toBeTruthy();
    localStorage.clear();
  });

  it('préfixe les cartes par [K] dans la liste, pas sur le tableau', async () => {
    render(<Page />);
    expect(await screen.findByText('[K] Peindre')).toBeTruthy();
    expect(screen.getByText('Courses')).toBeTruthy();
    await openBoard();
    expect(column('À faire').getByText('Peindre')).toBeTruthy();
  });

  it("supprimer une carte ramène au tableau sans ouvrir d'autre note", async () => {
    render(<Page />);
    fireEvent.click(await screen.findByText('[K] Peindre'));
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Courses', 'pommes')]);
    fireEvent.click(screen.getByText('Supprimer'));
    expect(await screen.findByRole('heading', { name: 'Kanban' })).toBeTruthy();
    expect(screen.queryByDisplayValue('pommes')).toBeNull();
    expect(screen.getByText('Aucune note sélectionnée')).toBeTruthy();
  });

  it("ajoute la note ouverte au kanban depuis la barre d'outils, sauf si elle y est déjà", async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(screen.getByTitle('Ajouter au kanban'));
    await waitFor(() => expect(storage.update).toHaveBeenCalledWith('a', { stage: 'todo' }));
    fireEvent.click(screen.getByText('[K] Peindre'));
    await screen.findByDisplayValue('Peindre');
    expect(screen.queryByTitle('Ajouter au kanban')).toBeNull();
  });

  it('ajoute une note existante sans toucher à son texte', async () => {
    render(<Page />);
    await openBoard();
    fireEvent.change(screen.getByLabelText('Ajouter une note au kanban'), { target: { value: 'a' } });
    await waitFor(() => expect(storage.update).toHaveBeenCalledWith('a', { stage: 'todo' }));
  });

  it("cocher une étape la date et la range dans les étapes effectuées", async () => {
    render(<Page />);
    fireEvent.click(await screen.findByText('[K] Peindre'));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Marquer comme effectuée' }));
    expect(await screen.findByRole('heading', { name: 'Étapes effectuées' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: new Date().toLocaleDateString('fr-FR') })).toBeTruthy();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Remettre à faire' }));
    expect(await screen.findByRole('checkbox', { name: 'Marquer comme effectuée' })).toBeTruthy();
  });

  it("les cases d'une simple note restent inactives", async () => {
    vi.mocked(storage.list).mockResolvedValue([{ ...card, stage: null }]);
    render(<Page />);
    expect(((await screen.findByRole('checkbox')) as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByLabelText('Étape')).toBeNull();
  });
});

it("insère la date du jour et l'heure depuis la barre d'outils", async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 5, 0, 7) });
  try {
    render(<Page />);
    fireEvent.click(await screen.findByText('Courses'));
    const text = screen.getByDisplayValue('pommes') as HTMLTextAreaElement;
    text.setSelectionRange(6, 6);
    fireEvent.click(screen.getByTitle('Date du jour'));
    expect(text.value).toBe('pommes 05/01/2026');
    text.setSelectionRange(17, 17);
    fireEvent.click(screen.getByTitle('Heure actuelle'));
    expect(text.value).toBe('pommes 05/01/2026 00:07');
  } finally {
    vi.useRealTimers();
  }
});

describe('retour et mindmap', () => {
  const back = () => screen.queryByTitle('Revenir à la vue précédente');
  beforeEach(() => {
    vi.mocked(storage.update).mockReset();
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Courses', '## Marché\n- pommes\n- [[Travail]]\n- [[Absente]]'),
      note('b', 'Travail', 'voir [[Courses]]'),
    ]);
  });

  it('un lien ajoute une étape, ← ramène à la note avec sa dernière saisie', async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    expect(back()).toBeNull();
    const text = document.querySelector('textarea')!;
    fireEvent.change(text, { target: { value: 'tapé juste avant [[Travail]]' } });
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Courses', 'tapé juste avant [[Travail]]'),
      note('b', 'Travail', 'voir [[Courses]]'),
    ]);
    fireEvent.click(screen.getByRole('link', { name: 'Travail' }));
    await screen.findByDisplayValue('Travail');
    fireEvent.click(back()!);
    await screen.findByDisplayValue('Courses');
    expect(text.value).toBe('tapé juste avant [[Travail]]');
    expect(back()).toBeNull();
  });

  it('ramène au kanban, et ne rouvre pas une note supprimée', async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(screen.getByRole('button', { name: /Kanban$/ }));
    await screen.findByRole('heading', { name: 'Kanban' });
    fireEvent.click(screen.getByText('Travail', { selector: '.font-semibold' }));
    await screen.findByDisplayValue('Travail');
    vi.mocked(storage.list).mockResolvedValue([note('b', 'Travail', '')]);
    fireEvent.click(back()!);
    expect(await screen.findByRole('heading', { name: 'Kanban' })).toBeTruthy();
  });

  it("l'index montre le plan de la note et ouvre les notes liées", async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('📑 Index'));
    const map = () => within(screen.getByRole('group', { name: 'Index de la note' }));
    for (const label of ['Courses', 'Marché', 'pommes', 'Citée par']) {
      expect(map().getByText(label)).toBeTruthy();
    }
    expect(map().getByText('Absente').tagName).toBe('SPAN');
    fireEvent.click(map().getAllByText('Travail')[0]);
    await screen.findByDisplayValue('Travail');
    expect(map().getAllByText('Courses')).toHaveLength(2); // son lien, et la note qui la cite
  });

  it('la mindmap relie la note à ses voisines et se recentre au clic', async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    const map = () => within(screen.getByRole('group', { name: 'Mindmap de la note' }));
    expect(map().queryByText('Marché')).toBeNull();
    expect(map().getByText('Absente').closest('button')).toBeNull();
    fireEvent.click(map().getByTitle('Travail — Se citent mutuellement'));
    await screen.findByDisplayValue('Travail');
    expect(map().getByTitle('Courses — Se citent mutuellement')).toBeTruthy();
    expect(map().queryByText('Absente')).toBeNull();
  });

  it('la mindmap montre plusieurs niveaux, et retient ce choix', async () => {
    localStorage.clear();
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Projet', '[[Détail]]'), note('b', 'Détail', '[[Annexe]]'), note('c', 'Annexe', ''), note('d', 'Vision', '[[Projet]]'),
    ]);
    const first = render(<Page />);
    await screen.findByDisplayValue('Projet');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    const map = () => within(screen.getByRole('group', { name: 'Mindmap de la note' }));
    fireEvent.click(map().getByText('Niveaux'));
    for (const t of ['Vision', 'Détail', 'Annexe']) expect(map().getByTitle(t)).toBeTruthy();
    fireEvent.click(map().getByText('1'));
    expect(map().queryByTitle('Annexe')).toBeNull();
    fireEvent.click(map().getByTitle('Détail'));
    await screen.findByDisplayValue('Détail');
    expect(map().getByTitle('Annexe').dataset.far).toBeUndefined();
    expect(map().getByTitle('Projet').dataset.far).toBeUndefined();
    expect(map().getByTitle('Vision').dataset.far).toBe('true'); // gardée en transparence
    fireEvent.click(map().getByText('↺ Repartir de cette note'));
    expect(map().queryByTitle('Vision')).toBeNull();
    first.unmount();
    render(<Page />);
    await screen.findByDisplayValue('Projet');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    expect(map().getByText('Niveaux').getAttribute('aria-pressed')).toBe('true');
    expect(map().getByText('1').getAttribute('aria-pressed')).toBe('true');
    localStorage.clear();
  });

  it('chaque volet a son contenu, retenu au retour', async () => {
    const first = render(<Page />);
    await screen.findByDisplayValue('Courses');
    const side = (name: string) => within(screen.getByRole('region', { name: `Volet ${name}` }));
    fireEvent.click(side('gauche').getByText('📑 Index'));
    fireEvent.click(side('droit').getByText('🧠 Mindmap'));
    expect(side('gauche').getByRole('group', { name: 'Index de la note' })).toBeTruthy();
    fireEvent.click(side('gauche').getByText('🧠 Mindmap'));
    fireEvent.click(side('gauche').getByText('Tags'));
    expect(side('droit').getByText('Liens').getAttribute('aria-pressed')).toBe('true');
    // la barre d'outils écrit toujours dans la note, éditeur masqué
    fireEvent.click(screen.getByText('H1'));
    await waitFor(() => expect(document.querySelector('textarea')!.value).toMatch(/^# /m));
    first.unmount();
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    expect(side('gauche').getByText('Tags').getAttribute('aria-pressed')).toBe('true');
    expect(side('droit').getByText('🧠 Mindmap').getAttribute('aria-pressed')).toBe('true');
  });

  it("une note vide s'ouvre sur l'éditeur, puis le volet choisi revient", async () => {
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Pleine', 'texte'), note('b', 'Vide', '')]);
    render(<Page />);
    await screen.findByDisplayValue('Pleine');
    const pressed = (label: string) =>
      within(screen.getByRole('region', { name: 'Volet gauche' })).getByText(label).getAttribute('aria-pressed');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet gauche' })).getByText('📑 Index'));
    fireEvent.click(screen.getByText('Vide'));
    await screen.findByDisplayValue('Vide');
    expect(pressed('✍️ Éditer')).toBe('true');
    fireEvent.change(document.querySelector('textarea')!, { target: { value: 'je tape' } });
    expect(pressed('✍️ Éditer')).toBe('true');
    fireEvent.click(screen.getByText('Pleine'));
    await screen.findByDisplayValue('Pleine');
    expect(pressed('📑 Index')).toBe('true');
  });

  it('la mindmap des tags met un tag au centre, et suit la saisie en cours', async () => {
    localStorage.clear();
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Courses', ''), note('b', 'Marché', '#cuisine'), note('c', 'Autre', '')]);
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    const map = () => within(screen.getByRole('group', { name: 'Mindmap de la note' }));
    fireEvent.click(map().getByText('Tags'));
    expect(map().getByText(/Aucun tag/)).toBeTruthy();
    fireEvent.change(document.querySelector('textarea')!, { target: { value: '#cuisine' } });
    fireEvent.click(map().getByTitle('Toutes les notes #cuisine'));
    expect(map().getByTitle('Courses')).toBeTruthy();
    expect(map().queryByTitle('Autre')).toBeNull();
    fireEvent.click(map().getByTitle('Marché'));
    await screen.findByDisplayValue('Marché');
    expect(map().queryByText('← Tags de la note')).toBeNull();
    localStorage.clear();
  });

  it('les résonances se cherchent à la demande, se relient ou s\'ignorent', async () => {
    vi.mocked(storage.list).mockResolvedValue([
      note('a', 'Refonte', 'voir le client Dupont, serveur, domaine #web'), note('b', 'Client Dupont', ''), note('c', 'Hébergement', 'serveur et domaine'), note('e', 'Blog', 'serveur et domaine #web'), note('d', 'Recette', ''),
    ]);
    render(<Page />);
    await screen.findByDisplayValue('Refonte');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    const map = () => within(screen.getByRole('group', { name: 'Mindmap de la note' }));
    fireEvent.click(map().getByText('Résonances'));
    expect(map().queryByRole('listitem', { name: 'Client Dupont' })).toBeNull(); // rien sans demande
    fireEvent.click(map().getByText(/Chercher des résonances/));
    await map().findByRole('listitem', { name: 'Client Dupont' });
    const item = (name: string) => within(map().getByRole('listitem', { name }));
    expect(item('Client Dupont').getByText('Son titre est écrit dans cette note')).toBeTruthy();
    expect(item('Hébergement').getByText(/^Mots communs : (domaine, serveur|serveur, domaine)$/)).toBeTruthy();
    expect(map().queryByRole('listitem', { name: 'Recette' })).toBeNull();
    expect(map().queryByRole('listitem', { name: 'Blog' })).toBeNull(); // tag commun : déjà exprimé
    expect(map().getByText('Notes écartées : 1 avec un tag commun.')).toBeTruthy();
    fireEvent.click(item('Client Dupont').getByText('🔗 Relier'));
    expect(document.querySelector('textarea')!.value).toBe('voir le client Dupont, serveur, domaine #web\n\n[[Client Dupont]]');
    expect(item('Client Dupont').getByText(/Reliée/)).toBeTruthy();
    fireEvent.click(item('Hébergement').getByText('Ignorer'));
    fireEvent.click(map().getByText(/Chercher à nouveau/));
    expect(await map().findByText(/Aucune note vraiment proche/)).toBeTruthy();
    fireEvent.click(map().getByText('Revoir la proposition ignorée'));
    expect(await map().findByRole('listitem', { name: 'Hébergement' })).toBeTruthy();
  });

  it('les résonances peu sûres restent repliées', async () => {
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Pain', 'levain, farine'), note('b', 'Pizza', 'levain, farine'), note('c', 'Culture', 'levain')]);
    render(<Page />);
    await screen.findByDisplayValue('Pain');
    fireEvent.click(within(screen.getByRole('region', { name: 'Volet droit' })).getByText('🧠 Mindmap'));
    fireEvent.click(screen.getByText('Résonances'));
    fireEvent.click(screen.getByText(/Chercher des résonances/));
    const more = (await screen.findByText('Moins sûr (1)')).closest('details')!;
    expect(more.open).toBe(false);
    expect(within(more).getByText('Culture')).toBeTruthy();
    expect(within(more).queryByText('Pizza')).toBeNull();
    expect(screen.getAllByText(/^proche à \d+ %$/)).toHaveLength(2);
  });

  it('Entrée poursuit la liste, Maj+Entrée non', async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    const text = document.querySelector('textarea')!;
    fireEvent.change(text, { target: { value: '- un' } });
    text.setSelectionRange(4, 4);
    fireEvent.keyDown(text, { key: 'Enter', shiftKey: true });
    expect(text.value).toBe('- un');
    fireEvent.keyDown(text, { key: 'Enter' });
    expect(text.value).toBe('- un\n- ');
  });

  it("poursuit aussi quand le clavier n'annonce pas la touche Entrée", async () => {
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    const text = document.querySelector('textarea')!;
    fireEvent.change(text, { target: { value: '- un' } });
    text.setSelectionRange(4, 4);
    fireEvent.keyDown(text, { key: 'Unidentified' });
    fireEvent(text, new InputEvent('beforeinput', { inputType: 'insertLineBreak', bubbles: true, cancelable: true }));
    expect(text.value).toBe('- un\n- ');
  });
});

describe("conflits à l'import", () => {
  const at = (n: Note, content: string, extra: Partial<Note> = {}) => ({ ...n, content, ...extra });
  const conflict = (id: string, mine: string, theirs: string, extra: Partial<Note> = {}) => {
    const n = note(id, `Note ${id}`, '');
    return { local: at(n, mine), incoming: at(n, theirs, extra), images: [], files: [] };
  };
  const start = async (...conflicts: ReturnType<typeof conflict>[]) => {
    vi.mocked(storage.resolve).mockReset();
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    vi.mocked(storage.import).mockResolvedValue({ added: 1, updated: 0, restored: 0, unchanged: 0, conflicts });
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    pick(/Importer/, '{"notes":[]}');
    await screen.findByRole('dialog');
    return alert;
  };
  const group = (n: number) => within(screen.getByRole('group', { name: `Différence ${n}` }));

  it('un choix par différence, puis le bilan', async () => {
    const alert = await start(conflict('x', 'a\nb\nc\nd', 'a\nB\nc\nD', { title: 'Autre' }));
    const apply = screen.getByText(/^Appliquer/) as HTMLButtonElement;
    fireEvent.click(group(1).getByTitle('Prendre ce côté')); // titre
    fireEvent.click(group(2).getByTitle('Garder ce côté'));
    expect(apply.disabled).toBe(true);
    fireEvent.click(screen.getAllByText('Garder les deux')[1]);
    expect(apply.textContent).toBe('Appliquer (3/3)');
    fireEvent.click(apply);
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('1 fusionnée(s), 0 passée(s)')));
    expect(vi.mocked(storage.resolve).mock.calls[0][1]).toMatchObject({ title: 'Autre', content: 'a\nb\nc\nd\nD' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('passer une note, puis tout remplacer après confirmation', async () => {
    const list = ['x', 'y', 'z'].map((id) => conflict(id, 'mien', 'importé'));
    const alert = await start(...list);
    fireEvent.click(screen.getByText('Passer'));
    await screen.findByText(/Encore 2 notes/);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    fireEvent.click(screen.getByText('Tout remplacer'));
    expect(storage.resolve).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('Tout remplacer'));
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('2 fusionnée(s), 1 passée(s)')));
    expect(vi.mocked(storage.resolve).mock.calls.map((c) => c[1]?.content)).toEqual([undefined, 'importé', 'importé']);
    confirm.mockRestore();
  });

  it('fermer la fenêtre passe tout le reste', async () => {
    const alert = await start(conflict('x', '1', '2'), conflict('y', '1', '2'));
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('0 fusionnée(s), 2 passée(s)')));
    expect(vi.mocked(storage.resolve).mock.calls.map((c) => c[1])).toEqual([null, null]);
  });
});

describe('état du coffre', () => {
  afterEach(() => {
    localStorage.clear();
    Reflect.deleteProperty(navigator, 'storage');
  });

  it("date l'export complet, pas celui d'une seule note", async () => {
    localStorage.clear();
    URL.createObjectURL = () => 'blob:x';
    render(<Page />);
    await screen.findByText('Export complet : jamais');
    const run = async () => {
      const dialog = within(screen.getByRole('dialog'));
      fireEvent.click(dialog.getByLabelText(/clair|chiffr/i, { selector: '[type=checkbox]' }));
      fireEvent.click(dialog.getByText(/^Exporter/, { selector: 'button' }));
      await screen.findByText('Fichier prêt à envoyer');
      fireEvent.click(screen.getByTitle('Fermer'));
    };
    fireEvent.click(screen.getAllByTitle('Exporter cette note')[0]);
    await run();
    expect(screen.getByText('Export complet : jamais')).toBeTruthy();
    fireEvent.click(screen.getByText('Export complet : jamais'));
    await run();
    expect(screen.getByText(`Export complet : ${new Date().toLocaleDateString('fr-FR')}`)).toBeTruthy();
  });

  it('demande la protection une seule fois, puis laisse un bouton', async () => {
    localStorage.clear();
    const persist = vi.fn(async () => false);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist, persisted: async () => false } });
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const { unmount } = render(<Page />);
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
    unmount();
    render(<Page />);
    const button = await screen.findByText('🛡️ Protéger');
    expect(persist).toHaveBeenCalledTimes(1);
    fireEvent.click(button);
    await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining('refuse')));
    persist.mockResolvedValue(true);
    fireEvent.click(button);
    expect(await screen.findByText('🛡️ protégé')).toBeTruthy();
  });
});

describe('planning annuel', () => {
  const year = new Date().getFullYear();
  const goal = { ...note('g', 'SASU', ''), plan: `${year}-T1` };
  const region = (name: string) => within(screen.getByRole('region', { name }));
  const openBoard = async () => {
    fireEvent.click(await screen.findByRole('button', { name: /Kanban$/ }));
    await screen.findByRole('heading', { name: 'Kanban' });
  };
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(storage.update).mockReset();
    vi.mocked(storage.create).mockReset();
    vi.mocked(storage.list).mockResolvedValue([note('a', 'Courses', 'pommes'), goal]);
  });

  it("change d'année et crée un objectif avec son modèle", async () => {
    render(<Page />);
    await openBoard();
    expect(region(`T1 ${year}`).getByText('SASU')).toBeTruthy();
    fireEvent.click(screen.getByTitle('Année suivante'));
    expect(region(`T1 ${year + 1}`).queryByText('SASU')).toBeNull();
    fireEvent.click(screen.getByTitle('Nouvel objectif : T3'));
    const input = screen.getByLabelText("Titre de l'objectif");
    fireEvent.change(input, { target: { value: 'Japon' } });
    fireEvent.submit(input);
    await waitFor(() => expect(storage.create).toHaveBeenCalled());
    expect(vi.mocked(storage.create).mock.calls[0][1]).toEqual({
      title: 'Japon',
      plan: `${year + 1}-T3`,
      content: expect.stringContaining('## Résultats attendus'),
    });
  });

  it("garde l'année affichée en revenant d'une note, et se replie", async () => {
    vi.mocked(storage.list).mockResolvedValue([{ ...goal, plan: `${year + 1}-T2` }]);
    render(<Page />);
    await openBoard();
    fireEvent.click(screen.getByTitle('Année suivante'));
    fireEvent.click(region(`T2 ${year + 1}`).getByText('SASU'));
    fireEvent.click(await screen.findByText('← Planning'));
    fireEvent.click(await screen.findByText(`🎯 Planning ${year + 1}`));
    expect(screen.queryByRole('region', { name: `T2 ${year + 1}` })).toBeNull();
    expect(screen.getByText('1 objectif')).toBeTruthy();
  });

  it("dépose un objectif sur un trimestre ou sur une étape du kanban", async () => {
    render(<Page />);
    await openBoard();
    const drop = (name: string) => {
      const data = new Map<string, string>();
      const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? '' };
      fireEvent.dragStart(region(`T1 ${year}`).getByRole('button', { name: /SASU/ }), { dataTransfer });
      fireEvent.drop(screen.getByRole('region', { name }), { dataTransfer });
    };
    drop(`T1 ${year}`); // reposé au même endroit
    drop(`T4 ${year}`);
    drop('En cours');
    await waitFor(() => expect(storage.update).toHaveBeenCalledTimes(2));
    expect(vi.mocked(storage.update).mock.calls).toEqual([
      ['g', { plan: `${year}-T4` }],
      ['g', { stage: 'doing' }],
    ]);
  });

  it('ajoute la note ouverte au planning, la reporte et la retire', async () => {
    const { currentPlan } = await import('../app/lib/plan');
    render(<Page />);
    await screen.findByDisplayValue('Courses');
    fireEvent.click(screen.getByText('+ 🎯'));
    await waitFor(() => expect(storage.update).toHaveBeenLastCalledWith('a', { plan: currentPlan() }));
    fireEvent.click(screen.getByText(`[P${String(year).slice(2)}] SASU`));
    fireEvent.change(await screen.findByLabelText('Année'), { target: { value: String(year + 1) } });
    await waitFor(() => expect(storage.update).toHaveBeenLastCalledWith('g', { plan: `${year + 1}-T1` }));
    expect(screen.queryByText('+ 🎯')).toBeNull();
    fireEvent.click(screen.getByText('Retirer du planning'));
    await waitFor(() => expect(storage.update).toHaveBeenLastCalledWith('g', { plan: null }));
  });

  it('le dossier choisi filtre aussi les objectifs', async () => {
    vi.mocked(storage.list).mockResolvedValue([
      { ...goal, folder: 'Pro' },
      { ...note('j', 'Japon', ''), plan: `${year}-T1`, folder: 'Perso' },
    ]);
    render(<Page />);
    await openBoard();
    expect(screen.getByText('2 objectifs')).toBeTruthy();
    const select = within(screen.getByRole('main')).getAllByRole('combobox')
      .find((s) => within(s).queryByRole('option', { name: /Perso/ }))!;
    fireEvent.change(select, { target: { value: 'Perso' } });
    expect(screen.getByText('1 objectif')).toBeTruthy();
    expect(region(`T1 ${year}`).queryByText('SASU')).toBeNull();
  });
});
