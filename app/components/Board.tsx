'use client';
import React, { useState } from 'react';
import type { Note, Stage } from '../types';
import type { FolderFilter } from '../lib/organize';
import { STAGES, cardsIn, priorityOf } from '../lib/kanban';
import { useHandleDrag } from '../hooks/useHandleDrag';
import { planOf } from '../lib/plan';
import type { CardPatch } from './CardSheet';
import FolderSelect from './FolderSelect';
import TitleForm from './TitleForm';
import YearPlan from './YearPlan';

type Props = {
  /** Notes du dossier affiché : les cartes, et celles qui peuvent le devenir. */
  notes: Note[];
  folders: string[];
  folder: FolderFilter;
  setFolder: (f: FolderFilter) => void;
  onOpen: (n: Note) => void;
  onCreate: (stage: Stage, title: string) => void;
  onCreateGoal: (plan: string, title: string) => void;
  onMove: (id: string, patch: CardPatch) => void;
  /** Année affichée du planning. */
  year: number;
  setYear: (year: number) => void;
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

export default function Board({
  notes, folders, folder, setFolder, onOpen, onCreate, onCreateGoal, onMove, year, setYear,
}: Props) {
  const [shown, setShown] = useState<Stage>('todo'); // colonne affichée sur mobile
  const [vertical, setVertical] = useState(savedLayout); // mobile seulement
  const [over, setOver] = useState<string | null>(null); // étape ou trimestre survolé
  const [adding, setAdding] = useState<Stage | null>(null); // colonne où l'on nomme une carte
  /** Dépose une note sur une étape du kanban ou un trimestre du planning. */
  const move = (id: string, target: string) => {
    const patch: CardPatch = planOf(target) ? { plan: target } : { stage: target as Stage };
    const note = notes.find((n) => n.id === id);
    if (note && (patch.plan ? note.plan !== target : note.stage !== target)) onMove(id, patch);
  };
  const touch = useHandleDrag<Note>((n, target) => move(n.id, target));
  const isOver = (target: string) => over === target || touch.over === target;
  const dropZone = (target: string) => ({
    'data-drop': target,
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(CARD)) return;
      e.preventDefault(); // autorise le dépôt
      setOver(target);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
    },
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData(CARD);
      setOver(null);
      if (!id) return;
      e.preventDefault();
      move(id, target);
    },
  });
  // Pas un <button> : Firefox ne sait pas les faire glisser.
  const dragSource = (n: Note) => ({
    role: 'button',
    tabIndex: 0,
    draggable: true,
    style: touch.drag?.item.id === n.id ? { opacity: 0.4 } : undefined,
    onDragStart: (e: React.DragEvent) => {
      if (touch.isDragging()) return e.preventDefault(); // déjà pris par la poignée
      e.dataTransfer.setData(CARD, n.id);
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => setOver(null),
    onClick: () => onOpen(n),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      onOpen(n);
    },
  });
  const grip = (n: Note, title: string) => (
    <span
      {...touch.handle(n)}
      title={title}
      className="md:hidden float-right -m-2 ml-1 px-4 py-4 text-xl leading-none text-gray-400 touch-none select-none cursor-grab"
    >
      ⠿
    </span>
  );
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
              onMove(e.target.value, { stage: 'todo' });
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

      <YearPlan
        notes={notes}
        year={year}
        setYear={setYear}
        onCreate={onCreateGoal}
        dropZone={dropZone}
        dragSource={dragSource}
        grip={(n) => grip(n, 'Glisser vers un autre trimestre')}
        isOver={isOver}
      />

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
              {...dropZone(s.id)}
              className={`${vertical || shown === s.id ? 'flex' : 'hidden'} md:flex flex-col gap-2 ${vertical ? 'min-h-24' : 'min-h-40'} md:min-h-[60vh] md:max-h-[calc(100dvh-7rem)] p-2 rounded-lg ${
                isOver(s.id) ? 'bg-gray-700' : 'bg-gray-800/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <h2 className={`font-semibold ${s.text}`}>
                  {s.label} <span className="text-sm text-gray-400">{cards.length}</span>
                </h2>
                <button
                  onClick={() => setAdding(s.id)}
                  title={`Nouvelle carte : ${s.label}`}
                  className="px-2 rounded bg-gray-700 hover:bg-gray-600"
                >
                  +
                </button>
              </div>
              {adding === s.id && (
                <TitleForm
                  label="Titre de la carte"
                  onSubmit={(title) => onCreate(s.id, title)}
                  onClose={() => setAdding(null)}
                />
              )}
              <div className="flex-1 min-h-0 space-y-2 overflow-y-auto">
                {cards.map((n) => {
                  const priority = priorityOf(n.priority);
                  return (
                    <div
                      key={n.id}
                      {...dragSource(n)}
                      className={`p-2 rounded border-2 ${s.frame} bg-gray-900 hover:bg-gray-800 cursor-pointer`}
                    >
                      {vertical && grip(n, 'Glisser vers une autre étape')}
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
