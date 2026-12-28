'use client';
import { useMemo, useState } from 'react';
import type { Note } from '../types';
import { noteLabel } from '../lib/kanban';
import { linkTree, tagNotes, tagTree, type Twig } from '../lib/tree';
import LinkMap from './LinkMap';
import { COLORS } from './MapArrows';
import TreeMap from './TreeMap';

type Props = {
  /** Note affichée, avec sa saisie en cours. */
  note: Note;
  notes: Note[];
  onOpen: (n: Note) => void;
  /** Volet affiché : chacun retient son choix. */
  side: 'left' | 'right';
};

const KINDS = [
  ['links', 'Liens'],
  ['levels', 'Niveaux'],
  ['tags', 'Tags'],
] as const;
type Kind = (typeof KINDS)[number][0];
const LEVELS = [1, 2, 3];
const WAYS = { in: 'Notes qui citent', out: 'Notes citées', both: 'Se citent mutuellement' };

/** Dernier choix, gardé d'une visite à l'autre : « levels:2 ». */
const KEY = process.env.APP_DEV ? 'portable-notes-dev-mindmap' : 'portable-notes-mindmap';
const keyOf = (side: Props['side']) => (side === 'left' ? `${KEY}-left` : KEY);
const saved = (side: Props['side']): { kind: Kind; depth: number } => {
  let value: string[] = [];
  try {
    value = localStorage.getItem(keyOf(side))?.split(':') ?? [];
  } catch {}
  return {
    kind: KINDS.find(([id]) => id === value[0])?.[0] ?? 'links',
    depth: LEVELS.find((n) => String(n) === value[1]) ?? 2,
  };
};
const chip = (on: boolean) => `px-2 py-1 rounded ${on ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`;

/** Notes liées, par liens directs, par niveaux de liens ou par tags. */
export default function MindMap({ note, notes, onOpen, side }: Props) {
  const [{ kind, depth }, setChoice] = useState(() => saved(side));
  const choose = (choice: { kind: Kind; depth: number }) => {
    setChoice(choice);
    try {
      localStorage.setItem(keyOf(side), `${choice.kind}:${choice.depth}`);
    } catch {} // choix non retenu : sans gravité
  };
  // La saisie en cours compte, avant même d'être enregistrée.
  const { id, title, content } = note;
  const current = useMemo(
    () => notes.map((n) => (n.id === id ? { ...n, title, content } : n)),
    [notes, id, title, content]
  );
  const label = noteLabel(note);
  const root = useMemo<Twig>(() => ({ key: id, label, children: [] }), [id, label]);

  return (
    <div role="group" aria-label="Mindmap de la note">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <div role="group" aria-label="Type de mindmap" className="flex gap-1">
          {KINDS.map(([k, name]) => (
            <button key={k} onClick={() => choose({ kind: k, depth })} aria-pressed={kind === k} className={chip(kind === k)}>
              {name}
            </button>
          ))}
        </div>
        {kind === 'levels' && (
          <div role="group" aria-label="Nombre de niveaux" className="flex gap-1">
            {LEVELS.map((n) => (
              <button
                key={n}
                onClick={() => choose({ kind, depth: n })}
                aria-pressed={depth === n}
                title={`${n} niveau${n > 1 ? 'x' : ''} de liens`}
                className={chip(depth === n)}
              >
                {n}
              </button>
            ))}
          </div>
        )}
      </div>
      {kind === 'links' && <LinkMap note={note} notes={notes} onOpen={onOpen} />}
      {kind === 'levels' && <Levels root={root} notes={current} content={content} depth={depth} onOpen={onOpen} />}
      {kind === 'tags' && <Tags key={id} root={root} notes={current} content={content} onOpen={onOpen} />}
    </div>
  );
}

type ViewProps = { root: Twig; notes: Note[]; content: string; onOpen: (n: Note) => void };

function Levels({ root, notes, content, depth, onOpen }: ViewProps & { depth: number }) {
  const { above, below } = useMemo(
    () => linkTree(notes, { id: root.key, content }, depth),
    [notes, root.key, content, depth]
  );
  if (!above.length && !below.length) {
    return (
      <p className="text-sm text-gray-400">
        Aucun lien pour l’instant. Ajoutez-en depuis l’onglet « Tags et liens ».
      </p>
    );
  }
  const ways = new Set<string>();
  const walk = (t: Twig) => {
    if (t.way) ways.add(t.way);
    t.children.forEach(walk);
  };
  [...above, ...below].forEach(walk);
  return (
    <>
      <TreeMap root={root} above={above} below={below} onPick={(t) => t.note && onOpen(t.note)} />
      <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
        {(['in', 'out', 'both'] as const).filter((way) => ways.has(way)).map((way) => (
          <span key={way} style={{ color: COLORS[way] }}>● {WAYS[way]}</span>
        ))}
      </p>
    </>
  );
}

function Tags({ root, notes, content, onOpen }: ViewProps) {
  const [tag, setTag] = useState<string | null>(null); // tag mis au centre
  const [unfolded, setUnfolded] = useState<string[]>([]);
  const center = useMemo<Twig>(
    () => (tag ? { key: `#${tag}`, label: `#${tag}`, tag, children: [] } : root),
    [tag, root]
  );
  const below = useMemo(
    () => (tag ? tagNotes(notes, tag) : tagTree(notes, { id: root.key, content }, unfolded)),
    [notes, root.key, content, tag, unfolded]
  );
  const pick = (t: Twig) => {
    if (t.tag) setTag(t.tag);
    else if (t.more) setUnfolded([...unfolded, t.more]);
    else if (t.note?.id === root.key) setTag(null); // déjà ouverte : la remettre au centre
    else if (t.note) onOpen(t.note);
  };
  if (!tag && !below.length) {
    return (
      <p className="text-sm text-gray-400">
        Aucun tag pour l’instant. Ajoutez-en depuis l’onglet « Tags et liens ».
      </p>
    );
  }
  return (
    <>
      {tag && (
        <button onClick={() => setTag(null)} className="mb-3 text-sm text-blue-400 hover:underline">
          ← Tags de la note
        </button>
      )}
      <TreeMap root={center} below={below} split openId={root.key} onPick={pick} />
    </>
  );
}
