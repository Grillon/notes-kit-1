'use client';
import Dexie, { Table } from 'dexie';
import type { Note, ImageData } from '../types';
import { sameVersion, type Version } from './diff';
import { priorityOf, stageOf } from './kanban';
import { planOf } from './plan';
import { extractTags, noteSlug, renameLinks, wikiLinks } from './markdown-utils';

/* === Type pour les fichiers === */
export interface FileData {
  id?: number;
  noteId: string;
  name: string;
  type: string;
  data: Blob;
  createdAt: string;
}

/* === Base de données === */
class PortableNotesDB extends Dexie {
  notes!: Table<Note, string>;
  images!: Table<ImageData, number>;
  files!: Table<FileData, number>; // ✅ nouvelle table

  constructor() {
    // /dev partage le domaine de la production, donc ses bases IndexedDB :
    // un nom distinct protège les vraies notes.
    super(process.env.APP_DEV ? 'PortableNotesDB-dev' : 'PortableNotesDB');
    this.version(2).stores({
      notes: 'id, updatedAt',
      images: '++id, noteId, createdAt',
      files: '++id, noteId, createdAt', // ✅ nouvelle store
    });
  }
}
export const db = new PortableNotesDB();

/* === Helpers base64 === */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string): Blob {
  const arr = base64.split(',');
  const mime = arr[0].match(/:(.*?);/)?.[1] || '';
  const bstr = atob(arr[1]);
  const u8arr = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
  return new Blob([u8arr], { type: mime });
}

/* === Pièces jointes === */
/** Destination `image:ID` ou `file:ID` d'un lien ou d'une image Markdown. */
const ATTACHMENT_REF = /(\]\(\s*<?|\]:\s*<?)(image|file):(\d+)/g;

type Exported<T> = Omit<T, 'data'> & { data: string };

/** Associe chaque pièce importée à son double local (même note ou même id, même nom, même contenu). */
async function findExisting<T extends ImageData | FileData>(
  table: Table<T, number>,
  incoming: Exported<T>[]
): Promise<Map<Exported<T>, number>> {
  const payload = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
  const known = new Map<Exported<T>, number>();
  for (const item of incoming) {
    const candidates = await table
      .where('noteId')
      .equals(item.noteId)
      .filter((local) => local.name === item.name)
      .toArray();
    // Une pièce empruntée change de note à l'export : son id la fait reconnaître.
    const sameId = item.id === undefined ? undefined : await table.get(item.id);
    if (sameId?.name === item.name) candidates.push(sameId);
    for (const local of candidates) {
      if (payload(await blobToBase64(local.data)) === payload(item.data)) {
        known.set(item, local.id!);
        break;
      }
    }
  }
  return known;
}

/** Ajoute les pièces absentes. ids : « id exporté → id local ». */
async function addAttachments<T extends ImageData | FileData>(
  table: Table<T, number>,
  incoming: Exported<T>[],
  known: Map<Exported<T>, number>
) {
  const ids = new Map<number, number>();
  const added: { id: number; noteId: string }[] = [];
  for (const item of incoming) {
    let localId = known.get(item);
    if (localId === undefined) {
      const row = { ...item, data: base64ToBlob(item.data) } as unknown as T;
      // L'id d'origine n'est gardé que s'il est libre dans cette base.
      if (row.id !== undefined && (await table.get(row.id))) delete row.id;
      localId = await table.add(row);
      added.push({ id: localId, noteId: item.noteId });
    }
    if (item.id !== undefined) ids.set(item.id, localId);
  }
  return { ids, added };
}

/** Pièces citées par une note : { image: {3}, file: {1} } */
function attachmentRefs(note: Note) {
  const refs = { image: new Set<number>(), file: new Set<number>() };
  for (const [, , kind, id] of (note.content || '').matchAll(ATTACHMENT_REF)) {
    refs[kind as 'image' | 'file'].add(Number(id));
  }
  return refs;
}

/** Note modifiée des deux côtés : à l'utilisateur de choisir. */
export type Conflict = {
  local: Note;
  incoming: Note;
  /** Pièces arrivées avec la copie importée. */
  images: number[];
  files: number[];
};

/** Bilan d'un import, en nombre de notes, et les conflits à régler. */
export type ImportResult = {
  added: number;
  updated: number;
  restored: number;
  unchanged: number;
  conflicts: Conflict[];
};

/** Réunit des historiques d'échange, les plus anciens oubliés au-delà de 200. */
const lineage = (...lists: (string[] | undefined)[]): string[] =>
  [...new Set(lists.flatMap((l) => l ?? []))].sort().slice(-200);

/** Titre à retenir quand une note en change, pour corriger ensuite ses liens. */
const renamed = (note: Note, title: string) =>
  note.renamedFrom ?? (title === note.title ? undefined : note.title);

/* === Storage API principale === */
export const storage = {
  /** Notes hors corbeille, de la plus récente à la plus ancienne. */
  async list(): Promise<Note[]> {
    return db.notes.orderBy('updatedAt').reverse().filter((n) => !n.deletedAt).toArray();
  },

  async listTrash(): Promise<Note[]> {
    const trash = await db.notes.filter((n) => !!n.deletedAt).toArray();
    return trash.sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!));
  },

  /** Range une note sans la marquer comme modifiée. */
  async organize(id: string, patch: Pick<Partial<Note>, 'folder' | 'pinned' | 'deletedAt'>) {
    await db.notes.update(id, patch);
  },

  async renameFolder(from: string, to: string) {
    await db.notes.filter((n) => n.folder === from).modify({ folder: to || undefined });
  },

  async create(folder?: string, fields?: Partial<Note>): Promise<Note> {
    const now = new Date().toISOString();
    const note: Note = {
      // Partie aléatoire : deux notes peuvent naître dans la même milliseconde.
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      title: '',
      content: '',
      createdAt: now,
      updatedAt: now,
      ...(folder && { folder }),
      ...fields,
    };
    await db.notes.add(note);
    return note;
  },

  async update(id: string, patch: Partial<Note>): Promise<Note | undefined> {
    // Transaction : un rangement fait au même moment ne doit pas être écrasé.
    return db.transaction('rw', db.notes, async () => {
      const note = await db.notes.get(id);
      if (!note) return undefined;
      const renamedFrom = renamed(note, patch.title ?? note.title);
      const updated = {
        ...note,
        ...patch,
        ...(renamedFrom !== undefined && { renamedFrom }),
        updatedAt: new Date().toISOString(),
      };
      await db.notes.put(updated);
      return updated;
    });
  },

  /**
   * Corrige les liens vers les notes renommées. À appeler une fois le titre fini :
   * un titre en cours de frappe peut être celui d'une autre note.
   */
  async syncLinks(): Promise<{ from: string; to: string }[]> {
    const applied: { from: string; to: string }[] = [];
    await db.transaction('rw', db.notes, async () => {
      const all = await db.notes.toArray();
      for (const note of all.filter((n) => n.renamedFrom !== undefined)) {
        const from = noteSlug(note.renamedFrom!);
        const to = note.title.trim();
        const named = (slug: string) =>
          all.some((n) => n.id !== note.id && !n.deletedAt && noteSlug(n.title) === slug);
        // Une autre note porte encore l'ancien titre : les liens la désignent.
        if (from && from !== noteSlug(to) && !named(from)) {
          const links = wikiLinks(`[[${to}]]`);
          // Titre vide, déjà pris ou impossible à écrire en lien : on attend le suivant.
          if (!to || named(noteSlug(to)) || links.length !== 1 || links[0] !== to) continue;
          for (const other of all) {
            const content = renameLinks(other.content, from, to);
            if (content === other.content) continue;
            other.content = content;
            await db.notes.update(other.id, { content, updatedAt: new Date().toISOString() });
          }
          applied.push({ from, to });
        }
        await db.notes.update(note.id, { renamedFrom: undefined });
      }
    });
    return applied;
  },

  /**
   * Supprime définitivement une note et ses pièces jointes. Celles qu'une autre note utilise
   * encore sont conservées et rattachées à cette note.
   */
  async remove(id: string) {
    await db.transaction('rw', db.notes, db.images, db.files, async () => {
      await db.notes.delete(id);

      const newOwner = new Map<string, string>(); // "image:3" → id de la note
      await db.notes.each((note) => {
        for (const [, , kind, ref] of (note.content || '').matchAll(ATTACHMENT_REF)) {
          const key = `${kind}:${ref}`;
          if (!newOwner.has(key)) newOwner.set(key, note.id);
        }
      });

      for (const img of await db.images.where('noteId').equals(id).toArray()) {
        const noteId = newOwner.get(`image:${img.id}`);
        if (noteId) await db.images.update(img.id!, { noteId });
        else await db.images.delete(img.id!);
      }
      for (const f of await db.files.where('noteId').equals(id).toArray()) {
        const noteId = newOwner.get(`file:${f.id}`);
        if (noteId) await db.files.update(f.id!, { noteId });
        else await db.files.delete(f.id!);
      }
    });
  },

  /**
   * Exporte les notes choisies, ou tout le coffre, avec leurs pièces jointes et
   * celles qu'elles citent. La corbeille n'est jamais exportée.
   */
  async export(ids?: string[]): Promise<string> {
    const wanted = ids && new Set(ids);
    // Retenir la version qui sort : une copie qui en descend reviendra sans conflit.
    await db.notes
      .filter((n) => !n.deletedAt && (!wanted || wanted.has(n.id)))
      .modify((n) => {
        n.shared = lineage(n.shared, [n.updatedAt]);
      });
    const live = await storage.list();
    const notes = (wanted ? live.filter((n) => wanted.has(n.id)) : live).map((n) => ({
      ...n,
      renamedFrom: undefined, // affaire interne à ce coffre
    }));
    const exported = new Set(notes.map((n) => n.id));
    const known = new Set(await db.notes.toCollection().primaryKeys());

    const citedBy = { image: new Map<number, string>(), file: new Map<number, string>() };
    for (const note of notes) {
      const refs = attachmentRefs(note);
      for (const kind of ['image', 'file'] as const) {
        for (const id of refs[kind]) if (!citedBy[kind].has(id)) citedBy[kind].set(id, note.id);
      }
    }

    const pick = async <T extends ImageData | FileData>(
      table: Table<T, number>,
      cited: Map<number, string>
    ) => {
      const rows: Exported<T>[] = [];
      for (const row of await table.toArray()) {
        const owned = exported.has(row.noteId);
        const borrower = cited.get(row.id!);
        // Pièce sans note connue : gardée dans une sauvegarde complète.
        if (!owned && !borrower && (wanted || known.has(row.noteId))) continue;
        rows.push({
          ...row,
          // Le destinataire n'a pas la note prêteuse : la pièce suit celle qui la cite.
          noteId: owned ? row.noteId : (borrower ?? row.noteId),
          data: await blobToBase64(row.data),
        } as unknown as Exported<T>);
      }
      return rows;
    };

    const images = await pick(db.images, citedBy.image);
    const files = await pick(db.files, citedBy.file);
    return JSON.stringify({ notes, images, files }, null, 2);
  },

  /**
   * Importe un export. Une copie qui descend de la version locale la remplace,
   * une copie plus ancienne est ignorée. Modifiée des deux côtés, ou d'histoire
   * inconnue, la note locale reste intacte et le conflit est rendu à l'appelant.
   */
  async import(json: string): Promise<ImportResult> {
    const { notes, images = [], files = [] } = JSON.parse(json);
    if (!Array.isArray(notes) || notes.some((n) => typeof n?.id !== 'string')) {
      throw new Error("Ce fichier n'est pas un export de Portable Notes");
    }
    const result: ImportResult = { added: 0, updated: 0, restored: 0, unchanged: 0, conflicts: [] };

    // Lire un Blob dans une transaction IndexedDB la fermerait : les pièces
    // jointes déjà présentes sont donc repérées avant de l'ouvrir.
    const knownImages = await findExisting(db.images, images);
    const knownFiles = await findExisting(db.files, files);

    await db.transaction('rw', db.notes, db.images, db.files, async () => {
      const newImages = await addAttachments(db.images, images, knownImages);
      const newFiles = await addAttachments(db.files, files, knownFiles);

      for (const note of notes) {
        const existing = await db.notes.get(note.id);
        // Importer une note mise à la corbeille, c'est vouloir la retrouver.
        if (existing?.deletedAt) await db.notes.update(note.id, { deletedAt: undefined });
        const content = String(note.content ?? '').replace(
          ATTACHMENT_REF,
          (match: string, prefix: string, kind: string, id: string) => {
            const newId = (kind === 'image' ? newImages : newFiles).ids.get(Number(id));
            return newId === undefined ? match : `${prefix}${kind}:${newId}`;
          }
        );
        // Le rangement local survit à un export plus ancien, qui l'ignore.
        const kept = existing && { pinned: existing.pinned, folder: note.folder ?? existing.folder };
        // Sans étape indiquée, la carte locale le reste ; null l'a retirée du tableau.
        const stage = note.stage === undefined ? existing?.stage : (stageOf(note.stage)?.id ?? null);
        const plan = note.plan === undefined ? existing?.plan : planOf(note.plan) ? note.plan : null;
        const priority = note.priority === undefined ? existing?.priority : priorityOf(note.priority).id;
        const incoming: Note = {
          ...note,
          ...kept,
          ...(stage !== undefined && { stage }),
          ...(plan !== undefined && { plan }),
          ...(priority !== undefined && { priority }),
          title: String(note.title ?? ''),
          content,
          deletedAt: undefined,
          renamedFrom: existing && renamed(existing, String(note.title ?? '')),
          shared: lineage(existing?.shared, note.shared, [note.updatedAt]),
        };
        if (!existing) {
          await db.notes.put(incoming);
          result.added++;
          continue;
        }
        const back = existing.deletedAt ? 'restored' : null;
        if (sameVersion(existing, incoming)) {
          const updatedAt = [existing.updatedAt, incoming.updatedAt].sort()[1];
          await db.notes.update(note.id, {
            updatedAt,
            shared: lineage(incoming.shared, [existing.updatedAt]),
          });
          result[back ?? 'unchanged']++;
        } else if (note.shared?.includes(existing.updatedAt)) {
          await db.notes.put(incoming);
          result[back ?? 'updated']++;
        } else if (existing.shared?.includes(note.updatedAt)) {
          result[back ?? 'unchanged']++;
        } else {
          if (back) result.restored++;
          const mine = (list: { id: number; noteId: string }[]) =>
            list.filter((a) => a.noteId === note.id).map((a) => a.id);
          result.conflicts.push({
            local: { ...existing, deletedAt: undefined },
            incoming,
            images: mine(newImages.added),
            files: mine(newFiles.added),
          });
        }
      }
    });
    return result;
  },

  /**
   * Règle un conflit avec la version choisie. null : on passe, rien n'est retenu
   * et la question reviendra au prochain import.
   */
  async resolve({ local, incoming, images, files }: Conflict, choice: Version | null) {
    await db.transaction('rw', db.notes, db.images, db.files, async () => {
      const current = await db.notes.get(local.id);
      if (current && choice) {
        const shared = lineage(local.shared, incoming.shared, [local.updatedAt, incoming.updatedAt]);
        // Un côté gardé tel quel garde sa date : les appareils tombent d'accord.
        if (sameVersion(choice, current)) await db.notes.update(local.id, { shared });
        else if (sameVersion(choice, incoming)) await db.notes.put({ ...incoming, shared });
        else {
          await db.notes.put({
            ...current,
            ...choice,
            tags: extractTags(choice.content),
            renamedFrom: renamed(current, choice.title),
            updatedAt: new Date().toISOString(),
            shared,
          });
        }
      }
      if (choice && !sameVersion(choice, local)) return;
      // Copie écartée : ses pièces ne servent que si une note les cite.
      const cited = { image: new Set<number>(), file: new Set<number>() };
      await db.notes.each((n) => {
        const refs = attachmentRefs(n);
        refs.image.forEach((id) => cited.image.add(id));
        refs.file.forEach((id) => cited.file.add(id));
      });
      await db.images.bulkDelete(images.filter((id) => !cited.image.has(id)));
      await db.files.bulkDelete(files.filter((id) => !cited.file.has(id)));
    });
  },

  /* === IMAGES === */
  async addImage(noteId: string, file: File): Promise<ImageData> {
    const blob = new Blob([await file.arrayBuffer()], { type: file.type });
    const image: ImageData = {
      noteId,
      name: file.name,
      data: blob,
      createdAt: new Date().toISOString(),
    };
    image.id = await db.images.add(image);
    return image;
  },

  async listImages(noteId: string): Promise<ImageData[]> {
    return db.images.where('noteId').equals(noteId).toArray();
  },

  async removeImage(id: number) {
    await db.images.delete(id);
  },

  /* === FICHIERS === */
  async addFile(noteId: string, file: File): Promise<FileData> {
    const blob = new Blob([await file.arrayBuffer()], { type: file.type });
    const fdata: FileData = {
      noteId,
      name: file.name,
      type: file.type,
      data: blob,
      createdAt: new Date().toISOString(),
    };
    fdata.id = await db.files.add(fdata);
    return fdata;
  },

  async listFiles(noteId: string): Promise<FileData[]> {
    return db.files.where('noteId').equals(noteId).toArray();
  },

  async removeFile(id: number) {
    await db.files.delete(id);
  },

  async listAllImages(): Promise<ImageData[]> {
    return db.images.toArray();
  },

  async listAllFiles(): Promise<FileData[]> {
    return db.files.toArray();
  },
};
