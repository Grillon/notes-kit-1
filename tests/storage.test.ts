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

  it('garde la version la plus récente de chaque note', async () => {
    await db.notes.bulkAdd([
      note('a', { content: 'local', updatedAt: '2025-03-01T00:00:00.000Z' }),
      note('b', { content: 'local', updatedAt: '2025-03-01T00:00:00.000Z' }),
    ]);
    await storage.import(
      JSON.stringify({
        notes: [
          note('a', { content: 'importé', updatedAt: '2025-02-01T00:00:00.000Z' }),
          note('b', { content: 'importé', updatedAt: '2025-04-01T00:00:00.000Z' }),
        ],
      })
    );
    expect((await db.notes.get('a'))!.content).toBe('local');
    expect((await db.notes.get('b'))!.content).toBe('importé');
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
    const newer = note('a', { content: 'neuf', updatedAt: '2025-06-01T00:00:00.000Z' });
    const result = await storage.import(JSON.stringify({ notes: [newer, note('b'), newer] }));
    expect(result).toEqual({ added: 1, updated: 1, restored: 0, unchanged: 1 });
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
    await importNote(note('a', { content: 'neuf', updatedAt: NEWER }));
    expect(await db.notes.get('a')).toMatchObject({ content: 'neuf', stage: 'waiting', priority: 'low' });
  });

  it('quittent le tableau quand la copie plus récente en a été retirée', async () => {
    await db.notes.add(note('a', { stage: 'todo' }));
    await storage.update('a', { stage: null });
    const json = await storage.export();
    await db.notes.put(note('a', { stage: 'todo' }));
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
