import type { Note } from '../types';
import type { CardPatch } from './CardSheet';
import { QUARTERS, planId, planOf } from '../lib/plan';

type Props = {
  note: Note;
  onChange: (patch: CardPatch) => void;
  /** Absent si la fiche du kanban propose déjà ce retour. */
  onBack?: () => void;
};

/** Place d'une note dans le planning annuel, en tête de la note. */
export default function PlanSheet({ note, onChange, onBack }: Props) {
  const { year, q } = planOf(note.plan)!;
  const now = new Date().getFullYear();
  const first = Math.min(year, now - 1);
  const years = Array.from({ length: Math.max(year, now + 5) - first + 1 }, (_, i) => first + i);
  const select = 'px-2 py-1 rounded bg-gray-800';
  return (
    <div className="mb-3 p-3 flex flex-wrap items-center gap-2 rounded-lg border-2 border-gray-600 text-sm">
      {onBack && (
        <button onClick={onBack} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700">
          ← Planning
        </button>
      )}
      <span aria-hidden>🎯</span>
      <select
        aria-label="Trimestre"
        value={q}
        onChange={(e) => onChange({ plan: planId(year, Number(e.target.value)) })}
        className={select}
      >
        {QUARTERS.map((t) => <option key={t.q} value={t.q}>T{t.q} · {t.months}</option>)}
      </select>
      <select
        aria-label="Année"
        value={year}
        onChange={(e) => onChange({ plan: planId(Number(e.target.value), q) })}
        className={select}
      >
        {years.map((y) => <option key={y}>{y}</option>)}
      </select>
      <button
        onClick={() => onChange({ plan: null })}
        title="La note quitte le planning, sans être supprimée"
        className="ml-auto text-gray-400 hover:text-gray-200 hover:underline"
      >
        Retirer du planning
      </button>
    </div>
  );
}
