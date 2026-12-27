'use client';
import React, { useState } from 'react';
import type { Note, Stage } from '../types';
import type { FolderFilter } from '../lib/organize';
import { STAGES, cardsIn, priorityOf } from '../lib/kanban';
import { useHandleDrag } from '../hooks/useHandleDrag';
import FolderSelect from './FolderSelect';

type Props = {
  /** Notes du dossier affiché : les cartes, et celles qui peuvent le devenir. */
  notes: Note[];
  folders: string[];
  folder: FolderFilter;
  setFolder: (f: FolderFilter) => void;
  onOpen: (n: Note) => void;
  onCreate: (stage: Stage, title: string) => void;
  onMove: (id: string, stage: Stage) => void;
};

/** Type propre aux cartes : un fichier ou un texte glissé ici est ignoré. */
const CARD = 'application/x-portable-notes-card';

/** Disposition sur mobile : une étape à la fois, ou toutes l'une sous l'autre. */
const LAYOUT = process.env.APP_DEV ? 'portable-notes-dev-board' : 'portable-notes-board';
const savedLayout = () => {
  try {
    return localStorage.getItem(LAYOUT) === 'vertical';
  } catch {
    return false;
  }
};

export default function Board({ notes, folders, folder, setFolder, onOpen, onCreate, onMove }: Props) {
  const [shown, setShown] = useState<Stage>('todo'); // colonne affichée sur mobile
  const [vertical, setVertical] = useState(savedLayout); // mobile seulement
  const [over, setOver] = useState<Stage | null>(null); // colonne survolée par une carte
  const [adding, setAdding] = useState<Stage | null>(null); // colonne où l'on nomme une carte
  const [title, setTitle] = useState('');
  const move = (id: string, stage: Stage) => {
    if (notes.find((n) => n.id === id)?.stage !== stage) onMove(id, stage);
  };
  const touch = useHandleDrag<Note>((n, stage) => move(n.id, stage as Stage));
  const toggleLayout = () => {
    setVertical(!vertical);
    try {
      localStorage.setItem(LAYOUT, vertical ? 'horizontal' : 'vertical');
    } catch {} // choix non retenu : sans gravité
  };
  const others = notes.filter((n) => !n.stage).sort((a, b) => a.title.localeCompare(b.title, 'fr'));

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-4 pr-12 md:pr-0">
        <h1 className="text-2xl mr-auto">Kanban</h1>
        <FolderSelect
          label="Dossier du kanban"
          folders={folders}
          folder={folder}
          setFolder={setFolder}
          className="max-w-40 px-2 py-1 text-sm bg-gray-800 rounded"
        />
        {others.length > 0 && (
          <select
            aria-label="Ajouter une note au kanban"
            value=""
            onChange={(e) => {
              onMove(e.target.value, 'todo');
              setShown('todo');
            }}
            className="max-w-48 px-2 py-1 text-sm bg-gray-800 rounded"
          >
            <option value="">+ Note existante</option>
            {others.map((n) => (
              <option key={n.id} value={n.id}>{n.title || '(sans titre)'}</option>
            ))}
          </select>
        )}
        <button
          onClick={toggleLayout}
          title="Une étape à la fois, ou toutes l'une sous l'autre"
          className="md:hidden px-2 py-1 text-sm bg-gray-800 rounded"
        >
          Vue : {vertical ? 'verticale' : 'horizontale'}
        </button>
      </div>

      {/* Mobile : une colonne à la fois */}
      <div className={`${vertical ? 'hidden' : 'flex'} md:hidden mb-3 border-b border-gray-700 text-sm`}>
        {STAGES.map((s) => (
          <button
            key={s.id}
            onClick={() => setShown(s.id)}
            aria-pressed={shown === s.id}
            className={`flex-1 py-2 ${shown === s.id ? `border-b-2 ${s.frame} ${s.text}` : 'text-gray-400'}`}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 md:space-y-0 md:grid md:grid-cols-[repeat(4,minmax(9rem,1fr))] md:gap-3 md:overflow-x-auto">
        {STAGES.map((s) => {
          const cards = cardsIn(notes, s.id);
          return (
            <section
              key={s.id}
              aria-label={s.label}
              data-drop={s.id}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes(CARD)) return;
                e.preventDefault(); // autorise le dépôt
                setOver(s.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                const id = e.dataTransfer.getData(CARD);
                setOver(null);
                if (!id) return;
                e.preventDefault();
                move(id, s.id);
              }}
              className={`${vertical || shown === s.id ? 'flex' : 'hidden'} md:flex flex-col gap-2 ${vertical ? 'min-h-24' : 'min-h-40'} md:min-h-[60vh] md:max-h-[calc(100dvh-7rem)] p-2 rounded-lg ${
                over === s.id || touch.over === s.id ? 'bg-gray-700' : 'bg-gray-800/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className={`font-semibold ${s.text}`}>
                  {s.label} <span className="text-sm text-gray-400">{cards.length}</span>
                </h2>
                <button
                  onClick={() => {
                    setTitle('');
                    setAdding(s.id);
                  }}
                  title={`Nouvelle carte : ${s.label}`}
                  className="px-2 rounded bg-gray-700 hover:bg-gray-600"
                >
                  +
                </button>
              </div>
              {adding === s.id && (
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!title.trim()) return;
                    onCreate(s.id, title.trim());
                    setAdding(null);
                  }}
                >
                  <input
                    autoFocus
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setAdding(null)}
                    onBlur={() => !title.trim() && setAdding(null)}
                    aria-label="Titre de la carte"
                    placeholder="Titre de la carte"
                    className="flex-1 min-w-0 px-2 py-1 bg-gray-900 rounded"
                  />
                  <button type="submit" title="Créer la carte" className="px-2 rounded bg-blue-600 hover:bg-blue-500">
                    ✓
                  </button>
                </form>
              )}
              <div className="flex-1 min-h-0 space-y-2 overflow-y-auto">
                {cards.map((n) => {
                  const priority = priorityOf(n.priority);
                  return (
                    // Pas un <button> : Firefox ne sait pas les faire glisser.
                    <div
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => {
                        if (touch.isDragging()) return e.preventDefault(); // déjà pris par la poignée
                        e.dataTransfer.setData(CARD, n.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => setOver(null)}
                      onClick={() => onOpen(n)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' && e.key !== ' ') return;
                        e.preventDefault();
                        onOpen(n);
                      }}
                      className={`p-2 rounded border-2 ${s.frame} bg-gray-900 hover:bg-gray-800 cursor-pointer ${
                        touch.drag?.item.id === n.id ? 'opacity-40' : ''
                      }`}
                    >
                      {vertical && (
                        <span
                          {...touch.handle(n)}
                          title="Glisser vers une autre étape"
                          className="md:hidden float-right -m-2 ml-1 px-4 py-4 text-xl leading-none text-gray-400 touch-none select-none cursor-grab"
                        >
                          ⠿
                        </span>
                      )}
                      <div className="font-semibold break-words">{n.title || '(sans titre)'}</div>
                      <span className={`inline-block mt-1 px-2 rounded-full text-xs ${priority.badge}`}>
                        {priority.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Carte tenue sous le doigt */}
      {touch.drag && (
        <div
          style={{ left: touch.drag.x, top: touch.drag.y }}
          className="fixed z-30 pointer-events-none -translate-x-3/4 -translate-y-1/2 max-w-60 truncate px-3 py-2 rounded border-2 border-blue-500 bg-gray-900 font-semibold shadow-lg"
        >
          {touch.drag.item.title || '(sans titre)'}
        </div>
      )}
    </div>
  );
}
