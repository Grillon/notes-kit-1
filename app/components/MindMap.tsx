import { useMemo } from 'react';
import type { Note } from '../types';
import { noteLabel } from '../lib/kanban';
import { findNote, noteSlug } from '../lib/markdown-utils';
import { citedBy, outline, type Branch } from '../lib/outline';

type Props = {
  /** Note affichée, avec sa saisie en cours. */
  note: Note;
  notes: Note[];
  onOpen: (n: Note) => void;
};

/** Couleur de chaque branche principale. */
const COLORS = ['#38bdf8', '#fbbf24', '#c084fc', '#4ade80', '#f87171', '#2dd4bf', '#fb923c'];

/** Carte mentale d'une seule note : son plan, ses liens, et les notes qui la citent. */
export default function MindMap({ note, notes, onOpen }: Props) {
  const branches = useMemo(() => outline(note.content), [note.content]);
  const citing = useMemo(() => citedBy(notes, note.id), [notes, note.id]);

  const open = (n: Note, label: string) => (
    <button onClick={() => onOpen(n)} title="Ouvrir cette note" className="mindmap-node mindmap-link">
      {label}
    </button>
  );
  const node = (b: Branch) => {
    const target = b.link === undefined ? undefined : findNote(notes, noteSlug(b.link));
    if (target) return open(target, b.label);
    if (b.link !== undefined) {
      return (
        <span className="mindmap-node opacity-50 border-dashed" title="Aucune note ne porte ce titre">
          {b.label}
        </span>
      );
    }
    return (
      <span className={`mindmap-node ${b.done ? 'line-through opacity-60' : ''}`}>
        {b.done !== undefined && (b.done ? '☑ ' : '☐ ')}
        {b.label}
      </span>
    );
  };
  const tree = (list: Branch[]) =>
    list.length > 0 && (
      <ul>
        {list.map((b, i) => (
          <li key={i}>
            {node(b)}
            {tree(b.children)}
          </li>
        ))}
      </ul>
    );

  const empty = !branches.length && !citing.length;
  return (
    <div className="mindmap" role="group" aria-label="Mindmap de la note">
      <span className="mindmap-node mindmap-root">{noteLabel(note)}</span>
      {!empty && (
        <ul>
          {branches.map((b, i) => (
            <li key={i} style={{ color: COLORS[i % COLORS.length] }}>
              {node(b)}
              {tree(b.children)}
            </li>
          ))}
          {citing.length > 0 && (
            <li style={{ color: '#9ca3af' }}>
              <span className="mindmap-node italic">Citée par</span>
              <ul>
                {citing.map((n) => (
                  <li key={n.id}>{open(n, noteLabel(n))}</li>
                ))}
              </ul>
            </li>
          )}
        </ul>
      )}
      {empty && (
        <p className="ml-4 text-sm text-gray-400">
          Ajoutez des titres, des listes ou des liens : ils formeront les branches.
        </p>
      )}
    </div>
  );
}
