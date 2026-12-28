'use client';
import { useState } from 'react';
import type { Note } from '../types';
import { noteLabel } from '../lib/kanban';
import { noteSlug, wikiLinks } from '../lib/markdown-utils';
import { pairOf, readIgnored, writeIgnored } from '../lib/ignored';
import type { Resonances as Found } from '../lib/resonance';

type Props = {
  id: string;
  label: string;
  /** Notes du coffre, saisie en cours comprise. */
  notes: Note[];
  content: string;
  /** Dernier résultat pour cette note ; absent tant qu'on n'a rien demandé. */
  found?: Found;
  setFound: (result: Found) => void;
  onOpen: (n: Note) => void;
  /** Ajoute un lien vers ce titre dans la note ouverte. */
  onLink: (title: string) => void;
};

const small = 'px-2 py-1 rounded bg-gray-700 hover:bg-gray-600';

/** Liens que la note pourrait avoir. Calculés à la demande, jamais ajoutés d'office. */
export default function Resonances({ id, label, notes, content, found, setFound, onOpen, onLink }: Props) {
  const [ignored, setIgnored] = useState(readIgnored);
  const [state, setState] = useState<'ready' | 'busy' | 'failed'>('ready');
  const search = async (pairs: string[]) => {
    setState('busy');
    try {
      // Le calcul et sa liste de mots ne pèsent rien tant qu'on ne s'en sert pas.
      const { resonances } = await import('../lib/resonance');
      setFound(resonances(notes, id, new Set(pairs)));
      setState('ready');
    } catch {
      setState('failed');
    }
  };
  const ignore = (pairs: string[]) => {
    setIgnored(pairs);
    writeIgnored(pairs);
  };
  const shown = (found?.list ?? []).flatMap((r) => {
    const note = notes.find((n) => n.id === r.id);
    return note && !ignored.includes(pairOf(id, r.id)) ? [{ ...r, note }] : [];
  });
  const linked = new Set(wikiLinks(content).map(noteSlug));
  // Seulement celles de cette note : les autres ne la concernent pas.
  const here = ignored.filter((pair) => pair.split('|').includes(id));
  const close = shown.filter((r) => r.strong);
  const unsure = shown.filter((r) => !r.strong);
  const rows = (list: typeof shown) => (
      <ul className="ml-3 border-l-2 border-dashed border-amber-500/70">
        {list.map(({ note, score, reasons, linkable }) => (
          <li key={note.id} aria-label={noteLabel(note)} className="flex items-center pt-2">
            <span className="w-4 shrink-0 border-t-2 border-dashed border-amber-500/70" aria-hidden />
            <div className="flex-1 min-w-0 p-2 rounded-lg border-2 border-dashed border-amber-500/70 bg-gray-900">
              <div className="flex justify-between gap-2">
                <button
                  onClick={() => onOpen(note)}
                  title="Ouvrir cette note"
                  className="min-w-0 font-semibold text-left hover:underline [overflow-wrap:anywhere]"
                >
                  {noteLabel(note)}
                </button>
                <span className="shrink-0 text-amber-300">
                  proche à {Math.round(score * 100)} %
                </span>
              </div>
              <ul className="my-1 text-xs text-gray-300 [overflow-wrap:anywhere]">
                {reasons.map((r) => <li key={r}>{r}</li>)}
              </ul>
              {!linkable && (
                <p className="mb-1 text-xs text-gray-400">
                  Pour la relier, donne-lui d’abord un titre que n’a aucune autre note.
                </p>
              )}
              {linkable && linked.has(noteSlug(note.title)) ? (
                <span className="text-green-400">✓ Reliée, en fin de note</span>
              ) : (
                <div className="flex gap-2">
                  {linkable && (
                    <button
                      onClick={() => onLink(note.title)}
                      title={`Ajoute [[${note.title}]] à la fin de la note`}
                      className={small}
                    >
                      🔗 Relier
                    </button>
                  )}
                  <button
                    onClick={() => ignore([...ignored, pairOf(id, note.id)])}
                    title="Ne plus proposer ce rapprochement"
                    className={small}
                  >
                    Ignorer
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
  );

  return (
    <div className="text-sm">
      <button
        onClick={() => search(ignored)}
        disabled={state === 'busy'}
        className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-60"
      >
        🔎 {state === 'busy' ? 'Recherche…' : found ? 'Chercher à nouveau' : 'Chercher des résonances'}
      </button>
      {state === 'failed' && (
        <p className="mt-2 text-amber-400">La recherche n’a pas pu se charger. Recharge la page, connecté à Internet.</p>
      )}
      {!found && (
        <p className="mt-2 text-gray-400">
          Notes qui parlent de la même chose que celle-ci, sans lien ni tag commun pour le dire.
        </p>
      )}
      {found && !close.length && <p className="mt-3 text-gray-400">Aucune note vraiment proche.</p>}
      {close.length > 0 && (
        <>
          <div className="mt-3 px-3 py-2 rounded-lg border-2 border-blue-400 bg-blue-700 font-bold [overflow-wrap:anywhere]">
            {label}
          </div>
          {rows(close)}
        </>
      )}
      {unsure.length > 0 && (
        <details className="mt-3">
          <summary className="text-gray-400 cursor-pointer hover:text-gray-200">Moins sûr ({unsure.length})</summary>
          {rows(unsure)}
        </details>
      )}
      {found && found.linked + found.tagged > 0 && (
        <p className="mt-3 text-xs text-gray-400">
          Notes écartées : {[
            found.linked && `${found.linked} déjà liée${found.linked > 1 ? 's' : ''}`,
            found.tagged && `${found.tagged} avec un tag commun`,
          ].filter(Boolean).join(', ')}.
        </p>
      )}
      {found && here.length > 0 && (
        <button
          onClick={() => {
            const rest = ignored.filter((pair) => !here.includes(pair));
            ignore(rest);
            search(rest);
          }}
          className="mt-3 text-blue-400 hover:underline"
        >
          Revoir {here.length > 1 ? `les ${here.length} propositions ignorées` : 'la proposition ignorée'}
        </button>
      )}
    </div>
  );
}
