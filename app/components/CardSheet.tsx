import type { Note, Priority, Stage } from '../types';
import { PRIORITIES, STAGES, priorityOf, stageOf } from '../lib/kanban';

export type CardPatch = { stage?: Stage | null; priority?: Priority; plan?: string | null };

type Props = {
  card: Note;
  onChange: (patch: CardPatch) => void;
  onBack: () => void;
};

const date = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });

/** Définition d'une carte du kanban, en tête de sa note. */
export default function CardSheet({ card, onChange, onBack }: Props) {
  const stage = stageOf(card.stage)!;
  const priority = priorityOf(card.priority);
  const field = 'flex items-center gap-2';
  return (
    <div className={`mb-3 p-3 rounded-lg border-2 ${stage.frame} text-sm`}>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className={field}>
          <span className="text-gray-400">Étape</span>
          <select
            value={stage.id}
            onChange={(e) => onChange({ stage: e.target.value as Stage })}
            className={`px-2 py-1 rounded bg-gray-800 ${stage.text}`}
          >
            {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label className={field}>
          <span className="text-gray-400">Priorité</span>
          <select
            value={priority.id}
            onChange={(e) => onChange({ priority: e.target.value as Priority })}
            className={`px-2 py-1 rounded ${priority.badge}`}
          >
            {PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <div className={field}>
          <span className="text-gray-400">Créée</span> {date(card.createdAt)}
        </div>
        <div className={field}>
          <span className="text-gray-400">Modifiée</span> {date(card.updatedAt)}
        </div>
      </div>
      <div className="flex justify-between mt-3">
        <button onClick={onBack} className="px-3 py-1 rounded bg-gray-800 hover:bg-gray-700">
          ← Kanban
        </button>
        <button
          onClick={() => onChange({ stage: null })}
          title="La carte redevient une simple note"
          className="text-gray-400 hover:text-gray-200 hover:underline"
        >
          Retirer du kanban
        </button>
      </div>
    </div>
  );
}
