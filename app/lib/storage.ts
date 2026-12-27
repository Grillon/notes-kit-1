'use client';
import Dexie, { Table } from 'dexie';
import type { Note, ImageData } from '../types';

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

/** Associe chaque pièce importée à son double local (même note, nom et contenu). */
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
    for (const local of candidates) {
      if (payload(await blobToBase64(local.data)) === payload(item.data)) {
        known.set(item, local.id!);
        break;
      }
    }
  }
  return known;
}

/** Ajoute les pièces absentes et renvoie la table « id exporté → id local ». */
async function addAttachments<T extends ImageData | FileData>(
  table: Table<T, number>,
  incoming: Exported<T>[],
  known: Map<Exported<T>, number>
): Promise<Map<number, number>> {
  const ids = new Map<number, number>();
  for (const item of incoming) {
    let localId = known.get(item);
    if (localId === undefined) {
      const row = { ...item, data: base64ToBlob(item.data) } as unknown as T;
      // L'id d'origine n'est gardé que s'il est libre dans cette base.
      if (row.id !== undefined && (await table.get(row.id))) delete row.id;
      localId = await table.add(row);
    }
    if (item.id !== undefined) ids.set(item.id, localId);
  }
  return ids;
}

/* === Storage API principale === */
export const storage = {
  async list(): Promise<Note[]> {
    return db.notes.orderBy('updatedAt').reverse().toArray();
  },

  async create(): Promise<Note> {
    const now = new Date().toISOString();
    const note: Note = {
      // Partie aléatoire : deux notes peuvent naître dans la même milliseconde.
      id: `n_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      title: '',
      content: '',
      createdAt: now,
      updatedAt: now,
    };
    await db.notes.add(note);
    return note;
  },

  async update(id: string, patch: Partial<Note>): Promise<Note | undefined> {
    const note = await db.notes.get(id);
    if (!note) return;
    const updated = { ...note, ...patch, updatedAt: new Date().toISOString() };
    await db.notes.put(updated);
    return updated;
  },

  /**
   * Supprime une note et ses pièces jointes. Celles qu'une autre note utilise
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

  /* === EXPORT GLOBAL (notes + images + fichiers) === */
  async export(): Promise<string> {
    const notes = await db.notes.toArray();
    const images = await db.images.toArray();
    const files = await db.files.toArray();

    const imageData = await Promise.all(
      images.map(async (img) => ({
        ...img,
        data: await blobToBase64(img.data),
      }))
    );

    const fileData = await Promise.all(
      files.map(async (f) => ({
        ...f,
        data: await blobToBase64(f.data),
      }))
    );

    return JSON.stringify({ notes, images: imageData, files: fileData }, null, 2);
  },

  /* === IMPORT (fusion intelligente, ne remplace pas tout) === */
  async import(json: string) {
    const { notes, images = [], files = [] } = JSON.parse(json);

    // Lire un Blob dans une transaction IndexedDB la fermerait : les pièces
    // jointes déjà présentes sont donc repérées avant de l'ouvrir.
    const knownImages = await findExisting(db.images, images);
    const knownFiles = await findExisting(db.files, files);

    await db.transaction('rw', db.notes, db.images, db.files, async () => {
      const imageIds = await addAttachments(db.images, images, knownImages);
      const fileIds = await addAttachments(db.files, files, knownFiles);

      for (const note of notes) {
        const existing = await db.notes.get(note.id);
        if (
          existing &&
          new Date(note.updatedAt).getTime() <= new Date(existing.updatedAt).getTime()
        ) {
          continue;
        }
        const content = (note.content || '').replace(
          ATTACHMENT_REF,
          (match: string, prefix: string, kind: string, id: string) => {
            const newId = (kind === 'image' ? imageIds : fileIds).get(Number(id));
            return newId === undefined ? match : `${prefix}${kind}:${newId}`;
          }
        );
        await db.notes.put({ ...note, content });
      }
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

  /* === EXPORT INDIVIDUEL (note + images + fichiers liés) === */
  /* === EXPORT INDIVIDUEL (note + images/fichiers référencés, même externes) === */
async exportNote(noteId: string): Promise<string> {
  const note = await db.notes.get(noteId);
  if (!note) throw new Error('Note introuvable');

  // --- Étape 1 : récupérer les références externes dans le contenu ---
  const content = note.content || '';
  const imageIds = Array.from(content.matchAll(/image:(\d+)/g)).map((m) => Number(m[1]));
  const fileIds = Array.from(content.matchAll(/file:(\d+)/g)).map((m) => Number(m[1]));

  // --- Étape 2 : récupérer les images et fichiers (internes + externes) ---
  const ownImages = await db.images.where('noteId').equals(noteId).toArray();
  const refImages =
    imageIds.length > 0
      ? await db.images.where('id').anyOf(imageIds).toArray()
      : [];
  const allImages = [...ownImages, ...refImages].reduce((acc, img) => {
    if (!acc.some((i) => i.id === img.id)) acc.push(img);
    return acc;
  }, [] as ImageData[]);

  const ownFiles = await db.files.where('noteId').equals(noteId).toArray();
  const refFiles =
    fileIds.length > 0
      ? await db.files.where('id').anyOf(fileIds).toArray()
      : [];
  const allFiles = [...ownFiles, ...refFiles].reduce((acc, f) => {
    if (!acc.some((i) => i.id === f.id)) acc.push(f);
    return acc;
  }, [] as FileData[]);

  // --- Étape 3 : convertir en base64 ---
  const imageData = await Promise.all(
    allImages.map(async (img) => ({
      ...img,
      data: await blobToBase64(img.data),
    }))
  );
  const fileData = await Promise.all(
    allFiles.map(async (f) => ({
      ...f,
      data: await blobToBase64(f.data),
    }))
  );

  // --- Étape 4 : produire le JSON complet ---
  return JSON.stringify(
    {
      notes: [note],
      images: imageData,
      files: fileData,
    },
    null,
    2
  );
},
  async listAllImages(): Promise<ImageData[]> {
  return db.images.toArray();
},

async listAllFiles(): Promise<FileData[]> {
  return db.files.toArray();
},

};
