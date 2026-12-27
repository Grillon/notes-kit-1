'use client';
import React, { useState } from 'react';
import type { Note } from '../types';
import { stageOf } from '../lib/kanban';
import { QUARTERS, currentPlan, goalsIn, planId, planLabel } from '../lib/plan';
import TitleForm from './TitleForm';

type Props = {
  notes: Note[];
  year: number;
  setYear: (year: number) => void;
  onCreate: (plan: string, title: string) => void;
  /** Glisser-déposer, partagé avec le kanban. */
  dropZone: (target: string) => React.HTMLAttributes<HTMLElement>;
  dragSource: (n: Note) => React.HTMLAttributes<HTMLElement>;
  grip: (n: Note) => React.ReactNode;
  isOver: (target: string) => boolean;
};

const OPEN = process.env.APP_DEV ? 'portable-notes-dev-plan' : 'portable-notes-plan';
/** Dernier choix, sinon ouvert sur ordinateur et replié sur téléphone. */
const savedOpen = () => {
  try {
    const saved = localStorage.getItem(OPEN);
    if (saved) return saved === 'open';
  } catch {}
  return window.innerWidth >= 768;
};
const arrow = 'px-2 rounded bg-gray-700 hover:bg-gray-600';

/** Planning annuel : les objectifs de l'année, par trimestre. */
export default function YearPlan({ notes, year, setYear, onCreate, dropZone, dragSource, grip, isOver }: Props) {
  const [open, setOpen] = useState(savedOpen);
  const [adding, setAdding] = useState<string | null>(null); // trimestre où l'on nomme un objectif
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(OPEN, open ? 'closed' : 'open');
    } catch {} // choix non retenu : sans gravité
  };
  const goals = QUARTERS.map(({ q }) => goalsIn(notes, planId(year, q)));
  const total = goals.flat().length;
  const done = goals.flat().filter((n) => n.stage === 'done').length;

  return (
    <section aria-label="Planning annuel" className="mb-4 p-2 rounded-lg border border-gray-700">
      <div className="flex items-center gap-2">
        <button onClick={toggle} aria-expanded={open} className="flex-1 min-w-0 text-left">
          <span className="text-gray-400">{open ? '▾' : '▸'}</span>{' '}
          <span className="font-semibold">🎯 Planning {year}</span>{' '}
          <span className="text-sm text-gray-400">
            {total} objectif{total > 1 ? 's' : ''}
            {done > 0 && `, ${done} fait${done > 1 ? 's' : ''}`}
          </span>
        </button>
        <button onClick={() => setYear(year - 1)} title="Année précédente" className={arrow}>‹</button>
        <button onClick={() => setYear(year + 1)} title="Année suivante" className={arrow}>›</button>
      </div>

      {open && (
        <div className="grid md:grid-cols-2 gap-2 mt-2">
          {QUARTERS.map(({ q, months }, i) => {
            const plan = planId(year, q);
            const now = plan === currentPlan();
            return (
              <section
                key={plan}
                aria-label={planLabel(plan)!}
                {...dropZone(plan)}
                className={`p-2 min-h-20 space-y-2 rounded-lg border ${now ? 'border-blue-500' : 'border-gray-700'} ${
                  isOver(plan) ? 'bg-gray-700' : 'bg-gray-800/50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">
                    T{q} <span className="text-sm font-normal text-gray-400">· {months}{now && ' · en cours'}</span>
                  </h2>
                  <button
                    onClick={() => setAdding(plan)}
                    title={`Nouvel objectif : T${q}`}
                    className="px-2 rounded bg-gray-700 hover:bg-gray-600"
                  >
                    +
                  </button>
                </div>
                {adding === plan && (
                  <TitleForm
                    label="Titre de l'objectif"
                    onSubmit={(title) => onCreate(plan, title)}
                    onClose={() => setAdding(null)}
                  />
                )}
                {goals[i].map((n) => {
                  // Un objectif lancé prend la couleur de son étape au kanban.
                  const stage = stageOf(n.stage);
                  return (
                    <div
                      key={n.id}
                      {...dragSource(n)}
                      className={`p-2 rounded border-2 ${stage?.frame ?? 'border-gray-600'} bg-gray-900 hover:bg-gray-800 cursor-pointer`}
                    >
                      {grip(n)}
                      <span className="break-words">{n.title || '(sans titre)'}</span>
                      {stage && <span className={`ml-2 text-xs ${stage.text}`}>{stage.label}</span>}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
