import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { db, storage } from '../app/lib/storage';
import type { Note } from '../app/types';

const note = (id: string, patch: Partial<Note> = {}): Note => ({
  id,
  title: id,
  content: '',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
  ...patch,
});
const file = (text: string, name = 'a.png', type = 'image/png') => new File([text], name, { type });

const clearDb = () => Promise.all([db.notes.clear(), db.images.clear(), db.files.clear()]);

/** Simule un autre navigateur : base neuve, compteurs d'ids remis à 1. */
const freshVault = async () => {
  await db.delete();
  await db.open();
};

beforeAll(() => {
  // Node n'a pas FileReader : version minimale pour blobToBase64.
  vi.stubGlobal(
    'FileReader',
    class {
      result: string | null = null;
      onloadend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      readAsDataURL(blob: Blob) {
        blob.arrayBuffer().then((buf) => {
          this.result = `data:${blob.type};base64,${Buffer.from(buf).toString('base64')}`;
          this.onloadend?.();
        }, (e) => this.onerror?.(e));
      }
    }
  );
});

beforeEach(clearDb);

describe('base de données', () => {
  it('sépare la version de test de la production', async () => {
    expect(db.name).toBe('PortableNotesDB');
    vi.stubEnv('APP_DEV', '1');
    vi.resetModules();
    const dev = await import('../app/lib/storage');
    vi.unstubAllEnvs();
    expect(dev.db.name).toBe('PortableNotesDB-dev');
  });
});

describe('notes', () => {
  it('crée une note vide et la persiste', async () => {
    const n = await storage.create();
    expect(n).toMatchObject({ title: '', content: '' });
    expect(await storage.list()).toEqual([n]);
  });

  it('liste les notes de la plus récente à la plus ancienne', async () => {
    await db.notes.bulkAdd([
      note('vieille', { updatedAt: '2024-01-01T00:00:00.000Z' }),
      note('neuve', { updatedAt: '2025-06-01T00:00:00.000Z' }),
    ]);
    expect((await storage.list()).map((n) => n.id)).toEqual(['neuve', 'vieille']);
  });

  it('met à jour les champs fournis et la date de modification', async () => {
    await db.notes.add(note('a', { content: 'gardé' }));
    const updated = await storage.update('a', { title: 'Nouveau' });
    expect(updated).toMatchObject({ title: 'Nouveau', content: 'gardé' });
    expect(updated!.updatedAt > '2025-01-01T00:00:00.000Z').toBe(true);
    expect(await db.notes.get('a')).toEqual(updated);
  });

  it('ne recrée pas une note supprimée', async () => {
    expect(await storage.update('absente', { title: 'x' })).toBeUndefined();
    expect(await db.notes.count()).toBe(0);
  });

  it('supprime la note et ses pièces jointes, pas celles des autres', async () => {
    await db.notes.bulkAdd([note('a'), note('b')]);
    await storage.addImage('a', file('1'));
    await storage.addFile('a', file('2'));
    await storage.addImage('b', file('3'));
    await storage.remove('a');
    expect((await storage.list()).map((n) => n.id)).toEqual(['b']);
    expect((await storage.listAllImages()).map((i) => i.noteId)).toEqual(['b']);
    expect(await storage.listAllFiles()).toEqual([]);
  });

  it('garde les pièces jointes utilisées par une autre note', async () => {
    await db.notes.bulkAdd([note('a'), note('b')]);
    const img = await storage.addImage('a', file('partagée'));
    const f = await storage.addFile('a', file('doc', 'doc.txt'));
    await storage.addImage('a', file('seule', 'seule.png'));
    await storage.update('b', { content: `![x](image:${img.id}){width=200px} [d](file:${f.id})` });

    await storage.remove('a');
    expect(await storage.listAllImages()).toMatchObject([{ id: img.id, noteId: 'b' }]);
    expect(await storage.listAllFiles()).toMatchObject([{ id: f.id, noteId: 'b' }]);

    await storage.remove('b');
    expect(await storage.listAllImages()).toEqual([]);
    expect(await storage.listAllFiles()).toEqual([]);
  });

  it('crée deux notes dans la même milliseconde', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    await storage.create();
    // Le premier appel doit réussir : seul le second est en cause.
    const second = await storage.create().catch(() => null);
    expect(second).not.toBeNull();
  });
});

describe('pièces jointes', () => {
  it('ajoute, liste et retire une image', async () => {
    const img = await storage.addImage('a', file('pixels'));
    const [stored] = await storage.listImages('a');
    expect(stored).toMatchObject({ id: img.id, name: 'a.png' });
    expect(await stored.data.text()).toBe('pixels');
    await storage.removeImage(img.id!);
    expect(await storage.listImages('a')).toEqual([]);
  });

  it('ajoute, liste et retire un fichier', async () => {
    const f = await storage.addFile('a', file('texte', 'doc.txt', 'text/plain'));
    expect(await storage.listFiles('a')).toMatchObject([{ name: 'doc.txt', type: 'text/plain' }]);
    await storage.removeFile(f.id!);
    expect(await storage.listFiles('a')).toEqual([]);
  });
});

describe('export / import', () => {
  it('restaure notes, images et fichiers dans une base vide', async () => {
    await db.notes.add(note('a', { content: 'bonjour' }));
    await storage.addImage('a', file('pixels'));
    await storage.addFile('a', file('texte', 'doc.txt', 'text/plain'));
    const json = await storage.export();

    await freshVault();
    await storage.import(json);

    expect(await storage.list()).toMatchObject([{ id: 'a', content: 'bonjour' }]);
    const [img] = await storage.listImages('a');
    expect(img.data.type).toBe('image/png');
    expect(await img.data.text()).toBe('pixels');
    const [f] = await storage.listFiles('a');
    expect(await f.data.text()).toBe('texte');
  });

  it('est idempotent', async () => {
    await db.notes.add(note('a'));
    await storage.addImage('a', file('1'));
    const json = await storage.export();
    await storage.import(json);
    expect(await db.notes.count()).toBe(1);
    expect(await db.images.count()).toBe(1);
  });

  it("suit l'histoire des versions, pas leur date, et signale ce qui a divergé", async () => {
    await db.notes.bulkAdd([
      note('a', { content: 'local', updatedAt: '2025-03-01T00:00:00.000Z' }),
      note('b', { content: 'local', updatedAt: '2025-03-01T00:00:00.000Z' }),
      note('c', { content: 'local', updatedAt: '2025-03-01T00:00:00.000Z', shared: ['2025-04-01T00:00:00.000Z'] }),
    ]);
    const { conflicts } = await storage.import(
      JSON.stringify({
        notes: [
          note('a', { content: 'importé', updatedAt: '2025-02-01T00:00:00.000Z' }),
          note('b', { content: 'importé', updatedAt: '2025-02-02T00:00:00.000Z', shared: ['2025-03-01T00:00:00.000Z'] }),
          note('c', { content: 'importé', updatedAt: '2025-04-01T00:00:00.000Z' }),
        ],
      })
    );
    expect((await db.notes.get('a'))!.content).toBe('local');
    expect((await db.notes.get('b'))!.content).toBe('importé');
    expect((await db.notes.get('c'))!.content).toBe('local');
    expect(conflicts.map((c) => c.local.id)).toEqual(['a']);
  });

  it('rejette un JSON invalide sans modifier la base', async () => {
    await db.notes.add(note('a'));
    await expect(storage.import('pas du json')).rejects.toThrow();
    expect(await db.notes.count()).toBe(1);
  });

  it("importe le coffre d'un autre navigateur ayant les mêmes ids d'images", async () => {
    await freshVault();
    await db.notes.add(note('distante', { content: '![x](image:1)' }));
    await storage.addImage('distante', file('distante'));
    const json = await storage.export();

    await freshVault();
    await db.notes.add(note('locale'));
    await storage.addImage('locale', file('locale'));

    const error = await storage.import(json).then(() => null, (e: Error) => e.name);
    expect(error).toBeNull();
    // `image:1` dans la note importée doit toujours désigner sa propre image.
    const { content } = (await db.notes.get('distante'))!;
    const id = Number(content.match(/image:(\d+)/)![1]);
    expect(await (await db.images.get(id))!.data.text()).toBe('distante');
  });

  it('conserve deux images différentes portant le même nom', async () => {
    await db.notes.add(note('a'));
    await storage.addImage('a', file('un', 'image.png'));
    await storage.addImage('a', file('deux', 'image.png'));
    const json = await storage.export();
    await freshVault();
    await storage.import(json);
    expect(await db.images.count()).toBe(2);
  });
});

describe('import : renumérotation', () => {
  it('suit chaque référence, sans toucher au texte ordinaire ni dupliquer au second import', async () => {
    await freshVault();
    await db.notes.add(
      note('d', { content: '![](image:1) ![](image:2) [f](file:1) image:1 [web](https://x.fr)' })
    );
    await storage.addImage('d', file('un', 'image.png'));
    await storage.addImage('d', file('deux', 'image.png'));
    await storage.addFile('d', file('doc', 'doc.txt'));
    const json = await storage.export();

    await freshVault();
    await db.notes.add(note('locale'));
    await storage.addImage('locale', file('locale'));
    await storage.addFile('locale', file('locale', 'l.txt'));
    await storage.import(json);
    await storage.import(json);

    expect(await db.images.count()).toBe(3);
    expect(await db.files.count()).toBe(2);
    const { content } = (await db.notes.get('d'))!;
    const [i1, i2] = [...content.matchAll(/\(image:(\d+)/g)].map((m) => Number(m[1]));
    const f1 = Number(content.match(/\(file:(\d+)/)![1]);
    expect(await (await db.images.get(i1))!.data.text()).toBe('un');
    expect(await (await db.images.get(i2))!.data.text()).toBe('deux');
    expect(await (await db.files.get(f1))!.data.text()).toBe('doc');
    expect(content).toContain(' image:1 [web](https://x.fr)');
  });
});

describe('export sélectif', () => {
  it("inclut les pièces jointes d'autres notes référencées, sans doublon", async () => {
    await db.notes.bulkAdd([note('a'), note('b')]);
    const own = await storage.addImage('a', file('1', 'own.png'));
    const ext = await storage.addImage('b', file('2', 'ext.png'));
    await storage.addImage('b', file('3', 'non-citee.png'));
    const extFile = await storage.addFile('b', file('4', 'doc.txt'));
    await storage.update('a', {
      content: `![](image:${own.id}) ![](image:${ext.id}) [d](file:${extFile.id})`,
    });

    const out = JSON.parse(await storage.export(['a']));
    expect(out.notes.map((n: Note) => n.id)).toEqual(['a']);
    expect(out.images.map((i: { name: string }) => i.name)).toEqual(['own.png', 'ext.png']);
    expect(out.files.map((f: { name: string }) => f.name)).toEqual(['doc.txt']);
  });

  it("n'emporte pas une pièce seulement mentionnée dans le texte", async () => {
    await db.notes.bulkAdd([note('a'), note('b')]);
    const secret = await storage.addImage('b', file('secret'));
    await storage.update('a', { content: `voir image:${secret.id}` });
    expect(JSON.parse(await storage.export(['a'])).images).toEqual([]);
  });

  it('confie une image empruntée au destinataire, sans doublon chez personne', async () => {
    await freshVault();
    await db.notes.bulkAdd([note('a'), note('b')]);
    const img = await storage.addImage('b', file('pixels'));
    await db.notes.update('a', { content: `![](image:${img.id})` });
    const json = await storage.export(['a']);

    await storage.import(json); // retour chez l'expéditeur
    expect(await storage.listAllImages()).toMatchObject([{ id: img.id, noteId: 'b' }]);

    await freshVault();
    await storage.import(json);
    await storage.import(json);
    expect(await storage.listAllImages()).toMatchObject([{ noteId: 'a' }]);
    await storage.remove('a');
    expect(await storage.listAllImages()).toEqual([]);
  });
});

describe('rangement et corbeille', () => {
  it('épingle, range et jette sans changer la date de modification', async () => {
    await db.notes.add(note('a'));
    await storage.organize('a', { pinned: true, folder: 'Travail' });
    expect(await storage.list()).toEqual([note('a', { pinned: true, folder: 'Travail' })]);
    await storage.organize('a', { deletedAt: '2025-02-01T00:00:00.000Z' });
    expect(await storage.list()).toEqual([]);
    expect(await storage.listTrash()).toMatchObject([{ id: 'a', updatedAt: note('a').updatedAt }]);
    await storage.organize('a', { deletedAt: undefined });
    expect((await storage.list()).length).toBe(1);
  });

  it('crée dans un dossier, le renomme et le vide', async () => {
    const n = await storage.create('Projets');
    await storage.renameFolder('Projets', 'Archives');
    expect((await db.notes.get(n.id))!.folder).toBe('Archives');
    await storage.renameFolder('Archives', '');
    expect((await db.notes.get(n.id))!.folder).toBeUndefined();
  });

  it("n'exporte jamais la corbeille ni ses pièces, sauf si une autre note les cite", async () => {
    await db.notes.bulkAdd([note('a'), note('t', { deletedAt: '2025-02-01T00:00:00.000Z' })]);
    const cited = await storage.addImage('t', file('1', 'citee.png'));
    await storage.addImage('t', file('2', 'perdue.png'));
    await db.notes.update('a', { content: `![](image:${cited.id})` });
    for (const ids of [undefined, ['a', 't']]) {
      const out = JSON.parse(await storage.export(ids));
      expect(out.notes.map((n: Note) => n.id)).toEqual(['a']);
      expect(out.images.map((i: { name: string }) => i.name)).toEqual(['citee.png']);
    }
  });

  it("restaure une note jetée quand on l'importe, même plus ancienne", async () => {
    await db.notes.add(note('a', { content: 'local', deletedAt: '2025-02-01T00:00:00.000Z' }));
    const old = note('a', { content: 'ancien', updatedAt: '2024-01-01T00:00:00.000Z' });
    expect(await storage.import(JSON.stringify({ notes: [old] }))).toMatchObject({ restored: 1 });
    expect(await storage.list()).toMatchObject([{ id: 'a', content: 'local' }]);
  });

  it("garde le rangement local quand l'export importé l'ignore", async () => {
    await db.notes.add(note('a', { folder: 'Travail', pinned: true }));
    const newer = note('a', {
      content: 'neuf',
      updatedAt: '2025-06-01T00:00:00.000Z',
      shared: [note('a').updatedAt],
    });
    const result = await storage.import(JSON.stringify({ notes: [newer, note('b'), newer] }));
    expect(result).toEqual({ added: 1, updated: 1, restored: 0, unchanged: 1, conflicts: [] });
    expect(await db.notes.get('a')).toMatchObject({ content: 'neuf', folder: 'Travail', pinned: true });
  });

  it("refuse un fichier qui n'est pas un export", async () => {
    await expect(storage.import('{}')).rejects.toThrow('Portable Notes');
    await expect(storage.import('{"notes":[{}]}')).rejects.toThrow('Portable Notes');
  });
});

describe('cartes du kanban', () => {
  const NEWER = '2025-06-01T00:00:00.000Z';
  const importNote = (n: object) => storage.import(JSON.stringify({ notes: [n] }));

  it('voyagent avec leur étape et leur priorité', async () => {
    const { id } = await storage.create('Projet', { stage: 'doing', priority: 'high' });
    const json = await storage.export([id]);
    await freshVault();
    await storage.import(json);
    expect(await db.notes.get(id)).toMatchObject({ stage: 'doing', priority: 'high', folder: 'Projet' });
  });

  it("restent des cartes quand la copie importée n'en dit rien", async () => {
    await db.notes.add(note('a', { stage: 'waiting', priority: 'low' }));
    await importNote(note('a', { content: 'neuf', updatedAt: NEWER, shared: [note('a').updatedAt] }));
    expect(await db.notes.get('a')).toMatchObject({ content: 'neuf', stage: 'waiting', priority: 'low' });
  });

  it('quittent le tableau quand la copie plus récente en a été retirée', async () => {
    await db.notes.add(note('a', { stage: 'todo' }));
    await storage.export(); // l'autre appareil a reçu la carte
    const before = (await db.notes.get('a'))!;
    await storage.update('a', { stage: null });
    const json = await storage.export();
    await db.notes.put(before);
    await storage.import(json);
    expect((await db.notes.get('a'))!.stage).toBeNull();
  });

  it('une étape inconnue donne une simple note, une priorité inconnue la normale', async () => {
    await importNote({ ...note('a'), stage: 'plus tard', priority: 'urgente' });
    expect(await db.notes.get('a')).toMatchObject({ stage: null, priority: 'normal' });
  });

  it('une simple note importée ne reçoit aucun champ de carte', async () => {
    await importNote(note('a'));
    expect(Object.keys((await db.notes.get('a'))!)).not.toEqual(expect.arrayContaining(['stage']));
  });
});

describe('échange entre deux appareils', () => {
  /** Coffre mis de côté pendant qu'on joue l'autre appareil. */
  type Vault = { notes: Note[] };
  const save = async (): Promise<Vault> => ({ notes: await db.notes.toArray() });
  const load = async (v: Vault) => {
    await clearDb();
    await db.notes.bulkAdd(v.notes);
  };
  const tick = () => new Promise((r) => setTimeout(r, 3)); // dates distinctes
  const edit = async (content: string) => {
    await tick();
    await storage.update('a', { content });
  };
  const get = async () => (await db.notes.get('a'))!;
  const version = ({ title, content, stage, priority }: Note) => ({ title, content, stage, priority });

  /** A et B partent de la même note, puis la modifient chacun. Renvoie B, avec A chargé. */
  const diverge = async () => {
    await db.notes.add(note('a', { content: 'commun' }));
    const json = await storage.export();
    const a = await save();
    await clearDb();
    await storage.import(json);
    await edit('côté B');
    const fromB = await storage.export();
    const b = await save();
    await load(a);
    return { fromB, b };
  };

  it("une modification d'un seul côté passe sans question, même exportée entre-temps", async () => {
    const { fromB } = await diverge();
    await storage.export(); // simple sauvegarde de A
    expect(await storage.import(fromB)).toMatchObject({ updated: 1, conflicts: [] });
    expect((await get()).content).toBe('côté B');
    expect(await storage.import(fromB)).toMatchObject({ unchanged: 1, conflicts: [] });
    await edit('suite A');
    expect(await storage.import(fromB)).toMatchObject({ unchanged: 1, conflicts: [] });
    expect((await get()).content).toBe('suite A');
  });

  it("une sauvegarde faite de chaque côté n'efface rien en silence", async () => {
    const { fromB } = await diverge();
    await edit('côté A');
    await storage.export();
    const { conflicts } = await storage.import(fromB);
    expect(conflicts).toHaveLength(1);
    expect((await get()).content).toBe('côté A');
    await storage.resolve(conflicts[0], null); // passer : la question revient
    expect((await storage.import(fromB)).conflicts).toHaveLength(1);
  });

  it.each([
    ['mélange', 'côté A\ncôté B'],
    ['le mien', 'côté A'],
    ["l'importé", 'côté B'],
  ])("après avoir choisi %s, plus de question chez personne", async (_, content) => {
    const { fromB, b } = await diverge();
    await edit('côté A');
    const mine = await get();
    const [conflict] = (await storage.import(fromB)).conflicts;
    await storage.resolve(conflict, { ...version(mine), content });
    const merged = await get();
    expect(merged.content).toBe(content);
    if (content === 'côté A') expect(merged.updatedAt).toBe(mine.updatedAt);
    if (content === 'côté B') expect(merged.updatedAt).toBe(conflict.incoming.updatedAt);
    expect((await storage.import(fromB)).conflicts).toEqual([]);
    const fromA = await storage.export();
    await load(b);
    expect((await storage.import(fromA)).conflicts).toEqual([]);
    expect(await get()).toMatchObject({ content, updatedAt: merged.updatedAt });
  });

  it('le même texte des deux côtés ne fait pas de conflit', async () => {
    const { fromB } = await diverge();
    await edit('côté B');
    expect(await storage.import(fromB)).toMatchObject({ unchanged: 1, conflicts: [] });
  });

  it("retire l'image d'une copie écartée, sauf si le choix la garde", async () => {
    const pixels = `data:image/png;base64,${Buffer.from('neuve').toString('base64')}`;
    const file = (at: string) =>
      JSON.stringify({
        notes: [note('a', { content: '![](image:9)', updatedAt: at })],
        images: [{ id: 9, noteId: 'a', name: 'n.png', createdAt: at, data: pixels }],
      });
    await db.notes.add(note('a', { content: 'local' }));
    let [c] = (await storage.import(file('2025-05-01T00:00:00.000Z'))).conflicts;
    expect(await db.images.count()).toBe(1);
    await storage.resolve(c, null);
    expect(await db.images.count()).toBe(0);
    [c] = (await storage.import(file('2025-05-01T00:00:00.000Z'))).conflicts;
    await storage.resolve(c, version(c.incoming));
    expect(await db.images.count()).toBe(1);
    expect((await get()).content).toBe(`![](image:${c.images[0]})`);
  });
});

describe('renommage', () => {
  const rename = async (id: string, ...titles: string[]) => {
    for (const title of titles) await storage.update(id, { title });
    return storage.syncLinks();
  };
  const content = async (id: string) => (await db.notes.get(id))!.content;

  it('corrige les liens partout, corbeille comprise, sans toucher au code ni aux titres intermédiaires', async () => {
    await db.notes.bulkAdd([
      note('Plan'),
      note('P', { content: 'autre' }),
      note('b', { content: '[[plan]] [[[K] Plan]] `[[Plan]]` [[P]]' }),
      note('t', { content: '[[Plan]]', deletedAt: '2025-01-02T00:00:00.000Z' }),
    ]);
    await rename('Plan', 'P', 'Pr', 'Projet'); // « P » est aussi le titre d'une autre note
    expect(await content('b')).toBe('[[Projet]] [[[K] Projet]] `[[Plan]]` [[P]]');
    expect(await content('t')).toBe('[[Projet]]');
    expect((await db.notes.get('b'))!.updatedAt > note('b').updatedAt).toBe(true);
    expect((await db.notes.get('Plan'))!.renamedFrom).toBeUndefined();
    expect(await storage.syncLinks()).toEqual([]);
  });

  it("attend un titre utilisable, puis repart de l'ancien", async () => {
    await db.notes.bulkAdd([note('A'), note('Pris'), note('b', { content: '[[A]]' })]);
    for (const title of ['', 'Pris', 'x]]y']) {
      await rename('A', title);
      expect(await content('b')).toBe('[[A]]');
    }
    expect(JSON.parse(await storage.export()).notes[0].renamedFrom).toBeUndefined();
    await rename('A', 'Z');
    expect(await content('b')).toBe('[[Z]]');
  });

  it("laisse les liens quand une autre note porte l'ancien titre, ou pour une note neuve", async () => {
    await db.notes.bulkAdd([note('A'), note('A2', { title: 'A' }), note('b', { content: '[[A]] [[]] [[Neuf]]' })]);
    await rename('A', 'Z');
    const n = await storage.create();
    await rename(n.id, 'Neuf');
    await rename(n.id, 'Neuf'); // rien à refaire
    expect(await content('b')).toBe('[[A]] [[]] [[Neuf]]');
  });

  it('un titre reçu par import corrige aussi les liens locaux', async () => {
    await db.notes.bulkAdd([note('a'), note('b', { content: '[[a]]' })]);
    await storage.import(
      JSON.stringify({
        notes: [note('a', { title: 'Reçu', updatedAt: '2025-06-01T00:00:00.000Z', shared: [note('a').updatedAt] })],
      })
    );
    await storage.syncLinks();
    expect(await content('b')).toBe('[[Reçu]]');
  });
});

describe('planning', () => {
  const importNote = (patch: Partial<Note>) =>
    storage.import(JSON.stringify({ notes: [note('a', { updatedAt: '2025-06-01T00:00:00.000Z', shared: [note('a').updatedAt], ...patch })] }));
  const plan = async () => (await db.notes.get('a'))!.plan;

  it("voyage à l'export, et reste quand la copie reçue n'en dit rien", async () => {
    await db.notes.add(note('a', { plan: '2027-T1' }));
    expect(JSON.parse(await storage.export()).notes[0].plan).toBe('2027-T1');
    await importNote({ content: 'neuf' });
    expect(await db.notes.get('a')).toMatchObject({ content: 'neuf', plan: '2027-T1' });
  });

  it('suit un report, un retrait, et écarte une valeur illisible', async () => {
    for (const [received, kept] of [['2028-T2', '2028-T2'], [null, null], ['bientôt', null]] as const) {
      await db.notes.put(note('a', { plan: '2027-T1' }));
      await importNote({ plan: received });
      expect(await plan()).toBe(kept);
    }
  });

  it('un trimestre changé des deux côtés est un conflit', async () => {
    await db.notes.add(note('a', { plan: '2027-T1' }));
    const { conflicts } = await importNote({ plan: '2027-T3', shared: [] });
    expect(conflicts).toHaveLength(1);
    await storage.resolve(conflicts[0], conflicts[0].incoming);
    expect(await plan()).toBe('2027-T3');
  });

  it("un conflit avec une copie d'une version sans planning garde le trimestre", async () => {
    await db.notes.add(note('a', { plan: '2027-T1' }));
    const { conflicts } = await importNote({ content: 'autre', shared: [] });
    expect(conflicts[0].incoming.plan).toBe('2027-T1');
    await storage.resolve(conflicts[0], conflicts[0].incoming);
    expect(await db.notes.get('a')).toMatchObject({ content: 'autre', plan: '2027-T1' });
  });
});
