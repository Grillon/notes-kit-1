import type { Note } from '../types';
import { extractTags } from './markdown-utils';
import { storage } from './storage';

/**
 * Copie de secours du brouillon à la fermeture de l'onglet. Le navigateur
 * abandonne alors les écritures IndexedDB, mais localStorage est immédiat.
 */
const PREFIX = process.env.APP_DEV ? 'portable-notes-dev-rescue:' : 'portable-notes-rescue:';

export function saveRescue({ id, title, content }: Note) {
  try {
    const at = new Date().toISOString();
    localStorage.setItem(PREFIX + id, JSON.stringify({ title, content, at }));
  } catch (err) {
    console.error('Copie de secours impossible', err); // stockage plein ou bloqué
  }
}

/** Une copie de secours vient d'arriver d'un autre onglet. */
export const isNewRescue = (e: StorageEvent) => !!e.key?.startsWith(PREFIX) && !!e.newValue;

export function clearRescue(id: string) {
  try {
    localStorage.removeItem(PREFIX + id);
  } catch {}
}

/** Remet en base les brouillons plus récents que la note enregistrée. */
export async function restoreRescues(notes: Note[]): Promise<boolean> {
  let restored = false;
  for (const note of notes) {
    try {
      const raw = localStorage.getItem(PREFIX + note.id);
      if (!raw) continue;
      const { title, content, at } = JSON.parse(raw);
      if (at > note.updatedAt) {
        await storage.update(note.id, { title, content, tags: extractTags(content) });
        restored = true;
      }
      clearRescue(note.id);
    } catch (err) {
      console.error('Copie de secours illisible', err);
    }
  }
  return restored;
}
