'use client';
import { useMemo, useState } from 'react';
import type { Conflict } from '../lib/storage';
import { diffLines, differs, highlight, mergeLines, type Choice, type Version } from '../lib/diff';
import { noteLabel, priorityOf, stageOf } from '../lib/kanban';
import { planLabel } from '../lib/plan';
import Modal from './Modal';

type Props = {
  conflict: Conflict;
  /** Notes qui restent à voir, celle-ci comprise. */
  left: number;
  /** null : passer cette note, sans rien changer. */
  onResolve: (choice: Version | null) => void;
  onSkipAll: () => void;
  onReplaceAll: () => void;
};

type Difference = { label?: string; mine: string[]; theirs: string[] };

/** Lignes communes montrées de part et d'autre d'une différence. */
const CONTEXT = 2;
const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
const action = 'px-3 py-1 rounded bg-gray-700 hover:bg-gray-600';

/** Compare une note modifiée des deux côtés, avec un choix par différence. */
export default function ConflictDialog({ conflict, left, onResolve, onSkipAll, onReplaceAll }: Props) {
  const { local, incoming } = conflict;
  const parts = useMemo(() => diffLines(local.content, incoming.content), [local, incoming]);
  const fields = (['title', 'stage', 'priority', 'plan'] as const).filter((f) => differs[f](local, incoming));
  const show = {
    title: (v: Version) => v.title || '(sans titre)',
    stage: (v: Version) => stageOf(v.stage)?.label ?? 'Hors du kanban',
    priority: (v: Version) => priorityOf(v.priority).label,
    plan: (v: Version) => planLabel(v.plan) ?? 'Hors du planning',
  };
  const labels = { title: 'Titre', stage: 'Étape', priority: 'Priorité', plan: 'Planning' };
  const differences: Difference[] = [
    ...fields.map((f) => ({ label: labels[f], mine: [show[f](local)], theirs: [show[f](incoming)] })),
    ...parts.flatMap((p) => ('mine' in p ? [p] : [])),
  ];
  const [choices, setChoices] = useState<(Choice | undefined)[]>(() => differences.map(() => undefined));
  const chosen = choices.filter(Boolean).length;
  const choose = (i: number, choice: Choice) =>
    setChoices(choices.map((c, j) => (j === i ? choice : c)));
  const chooseAll = (choice: Choice) => setChoices(choices.map(() => choice));

  const apply = () => {
    const side = (f: (typeof fields)[number]) =>
      choices[fields.indexOf(f)] === 'theirs' ? incoming : local;
    onResolve({
      title: side('title').title,
      stage: side('stage').stage,
      priority: side('priority').priority,
      plan: side('plan').plan,
      content: mergeLines(parts, choices.slice(fields.length) as Choice[]),
    });
  };

  const newer = local.updatedAt > incoming.updatedAt ? 'mine' : 'theirs';
  const heads = [
    { side: 'mine', name: 'Cet appareil', note: local, all: 'Tout garder' },
    { side: 'theirs', name: 'Fichier importé', note: incoming, all: 'Tout prendre' },
  ] as const;

  const block = (d: Difference, i: number) => (
    <div key={i} className="my-2">
      {d.label && <div className="text-xs text-gray-400">{d.label}</div>}
      <div role="group" aria-label={`Différence ${i + 1}`} className="grid md:grid-cols-2 gap-1">
        {heads.map(({ side, name }) => {
          const kept = choices[i] === side || choices[i] === 'both';
          const other = side === 'mine' ? d.theirs : d.mine;
          const tint = side === 'mine' ? 'bg-sky-950 border-sky-500' : 'bg-amber-950 border-amber-500';
          const mark = side === 'mine' ? 'bg-sky-700' : 'bg-amber-700';
          return (
            <button
              key={side}
              onClick={() => choose(i, side)}
              aria-pressed={kept}
              title={side === 'mine' ? 'Garder ce côté' : 'Prendre ce côté'}
              className={`p-2 text-left rounded border-2 ${tint} ${
                kept ? '' : choices[i] ? 'border-transparent opacity-40' : 'border-dashed'
              }`}
            >
              <span className="block text-xs text-gray-400">{kept ? '✓ ' : ''}{name}</span>
              {d[side].length === 0 && <span className="italic text-gray-400">(rien)</span>}
              {d[side].map((line, l) => {
                const [head, own, tail] = highlight(line, other[l]);
                return (
                  <span key={l} className="block min-h-5 font-mono whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {head}
                    {own && <mark className={`rounded-sm text-inherit ${mark}`}>{own}</mark>}
                    {tail}
                  </span>
                );
              })}
            </button>
          );
        })}
      </div>
      {!d.label && d.mine.length > 0 && d.theirs.length > 0 && (
        <button
          onClick={() => choose(i, 'both')}
          aria-pressed={choices[i] === 'both'}
          className={`mt-1 px-2 text-xs rounded ${choices[i] === 'both' ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
        >
          Garder les deux
        </button>
      )}
    </div>
  );

  const same = (lines: string[], key: number) => {
    const before = key > 0 ? CONTEXT : 0; // suite de la différence précédente
    const after = key < parts.length - 1 ? CONTEXT : 0;
    const hidden = lines.length - before - after;
    const text = (list: string[]) =>
      list.length > 0 && <div className="px-2 font-mono text-gray-400 whitespace-pre-wrap [overflow-wrap:anywhere]">{list.join('\n')}</div>;
    if (hidden <= 1) return <div key={`s${key}`}>{text(lines)}</div>;
    return (
      <div key={`s${key}`}>
        {text(lines.slice(0, before))}
        <div className="px-2 text-xs text-gray-500">⋯ {hidden} lignes identiques</div>
        {text(lines.slice(lines.length - after))}
      </div>
    );
  };

  return (
    <Modal title={`Deux versions de « ${noteLabel(local)} »`} onClose={onSkipAll} wide>
      <p className="text-sm text-gray-400">
        Cette note a changé ici et dans le fichier. Touchez le côté à garder pour chaque différence.
        {left > 1 && ` Encore ${left} notes à voir.`}
      </p>
      <div className="grid grid-cols-2 gap-1 text-sm">
        {heads.map(({ side, name, note, all }) => (
          <div key={side} className="space-y-1">
            <div className="font-semibold">{name}</div>
            <div className="text-xs text-gray-400">
              {when(note.updatedAt)}
              {newer === side && ' · plus récente'}
            </div>
            <button onClick={() => chooseAll(side)} className={action}>{all}</button>
          </div>
        ))}
      </div>
      <div className="text-sm">
        {differences.slice(0, fields.length).map(block)}
        {(() => {
          let i = fields.length;
          return parts.map((p, key) => ('same' in p ? same(p.same, key) : block(p, i++)));
        })()}
      </div>
      <div className="sticky -bottom-4 -mx-4 -mb-4 p-4 flex flex-wrap items-center gap-2 text-sm bg-gray-900 border-t border-gray-700">
        <button
          onClick={apply}
          disabled={chosen < differences.length}
          className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40"
        >
          Appliquer ({chosen}/{differences.length})
        </button>
        <button onClick={() => onResolve(null)} title="Garder la note telle quelle ; la question reviendra au prochain import" className={action}>
          Passer
        </button>
        {left > 1 && (
          <span className="ml-auto flex gap-2">
            <button onClick={onSkipAll} className={action}>Tout passer</button>
            <button onClick={onReplaceAll} className="px-3 py-1 rounded bg-red-700 hover:bg-red-600">
              Tout remplacer
            </button>
          </span>
        )}
      </div>
    </Modal>
  );
}
