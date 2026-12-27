import type { Note } from '../types';
import { noteLabel } from './kanban';
import { extractTags } from './markdown-utils';

/**
 * Filtre les notes par texte ou par tag.
 * `#tag`, `#tag composé` et `#'tag composé'` donnent les notes portant
 * exactement ce tag. Si aucune ne le porte (saisie en cours, par exemple),
 * on cherche les tags qui commencent ainsi et le texte brut.
 */
export function searchNotes(notes: Note[], query: string): Note[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes;

  const hasText = (n: Note) => `${n.title && noteLabel(n)} ${n.content}`.toLowerCase().includes(q);
  const tag = q.startsWith('#') ? q.slice(1).replace(/^'|'$/g, '').trim() : '';
  if (!tag) return notes.filter(hasText);

  const exact = notes.filter((n) => extractTags(n.content).includes(tag));
  if (exact.length) return exact;
  return notes.filter((n) => hasText(n) || extractTags(n.content).some((t) => t.startsWith(tag)));
}
