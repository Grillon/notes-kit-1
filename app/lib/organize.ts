import type { Note } from '../types';

/** Dossier affiché : null = tous, '' = les notes sans dossier. */
export type FolderFilter = string | null;
export type Sort = 'recent' | 'oldest' | 'title';

export const listFolders = (notes: Note[]): string[] =>
  [...new Set(notes.flatMap((n) => n.folder || []))].sort((a, b) => a.localeCompare(b, 'fr'));

export const inFolder = (notes: Note[], folder: FolderFilter): Note[] =>
  folder === null ? notes : notes.filter((n) => (n.folder ?? '') === folder);

/** Trie une copie de la liste, notes épinglées en tête. */
export function sortNotes(notes: Note[], sort: Sort): Note[] {
  const compare = {
    recent: (a: Note, b: Note) => b.updatedAt.localeCompare(a.updatedAt),
    oldest: (a: Note, b: Note) => a.updatedAt.localeCompare(b.updatedAt),
    title: (a: Note, b: Note) =>
      a.title.localeCompare(b.title, 'fr', { numeric: true, sensitivity: 'base' }),
  }[sort];
  return [...notes].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || compare(a, b));
}
