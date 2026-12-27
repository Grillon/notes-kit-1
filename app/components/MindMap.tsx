'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Note } from '../types';
import { noteLabel } from '../lib/kanban';
import { around, neighbours } from '../lib/outline';

type Props = {
  /** Note affichée, avec sa saisie en cours. */
  note: Note;
  notes: Note[];
  onOpen: (n: Note) => void;
};

const COLORS = { out: '#38bdf8', in: '#c084fc', both: '#4ade80' };
const WAYS = { out: 'Citée par cette note', in: 'Cite cette note', both: 'Se citent mutuellement' };
const HEIGHT = 48; // d'une note

/** Liens d'une seule note : celles qu'elle cite et celles qui la citent. */
export default function MindMap({ note, notes, onOpen }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  useEffect(() => {
    if (!frame.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([e]) => {
      if (e.contentRect.width) setWidth(e.contentRect.width); // 0 : aperçu masqué
    });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);

  const linked = useMemo(() => neighbours(notes, note), [notes, note]);
  // Trois notes de front tiennent toujours, même sur téléphone.
  const box = { w: Math.min(150, (width - 32) / 3), h: HEIGHT };
  const spots = around(linked.length, Math.min(width, 640), box);
  const height = 2 * Math.max(60, ...spots.map((s) => Math.abs(s.y))) + HEIGHT + 8;
  const place = (x: number, y: number) => ({
    left: width / 2 + x - box.w / 2,
    top: height / 2 + y - HEIGHT / 2,
    width: box.w,
    height: HEIGHT,
  });
  const text = <span className="line-clamp-2 [overflow-wrap:anywhere]">{noteLabel(note)}</span>;

  return (
    <div role="group" aria-label="Mindmap de la note">
      <div ref={frame} className="relative overflow-hidden" style={{ height }}>
        <svg width={width} height={height} className="absolute inset-0" aria-hidden>
          <defs>
            {(['out', 'in', 'both'] as const).map((way) => (
              <marker key={way} id={`arrow-${way}`} viewBox="0 0 10 10" refX="9" refY="5"
                markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0L10 5L0 10z" fill={COLORS[way]} />
              </marker>
            ))}
          </defs>
          {spots.map(({ x, y }, i) => {
            const { way, note: target } = linked[i];
            // Part du sommet du cadre à celui de l'autre, sans passer dessous.
            const edge = Math.min(box.w / 2 / Math.abs(x || 1e-9), HEIGHT / 2 / Math.abs(y || 1e-9));
            const [cx, cy] = [width / 2, height / 2];
            return (
              <line
                key={i}
                x1={cx + x * edge}
                y1={cy + y * edge}
                x2={cx + x * (1 - edge)}
                y2={cy + y * (1 - edge)}
                stroke={COLORS[way]}
                strokeWidth={2}
                strokeDasharray={target ? undefined : '4 4'}
                markerStart={way === 'out' ? undefined : `url(#arrow-${way})`}
                markerEnd={way === 'in' ? undefined : `url(#arrow-${way})`}
              />
            );
          })}
        </svg>
        <div className="map-node bg-blue-700 border-blue-400 font-bold" style={place(0, 0)}>{text}</div>
        {linked.map(({ title, note: target, way }, i) => {
          const style = { ...place(spots[i].x, spots[i].y), borderColor: COLORS[way] };
          return target ? (
            <button
              key={target.id}
              onClick={() => onOpen(target)}
              title={`${noteLabel(target)} — ${WAYS[way]}`}
              className="map-node bg-gray-900 hover:bg-gray-700"
              style={style}
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{noteLabel(target)}</span>
            </button>
          ) : (
            <div
              key={`?${title}`}
              title="Aucune note ne porte ce titre"
              className="map-node bg-gray-900 border-dashed opacity-60"
              style={style}
            >
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{title}</span>
            </div>
          );
        })}
      </div>
      {linked.length ? (
        <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
          {(['out', 'in', 'both'] as const)
            .filter((way) => linked.some((l) => l.way === way))
            .map((way) => (
              <span key={way} style={{ color: COLORS[way] }}>● {WAYS[way]}</span>
            ))}
        </p>
      ) : (
        <p className="text-sm text-gray-400">
          Aucun lien pour l’instant. Ajoutez-en depuis l’onglet « Tags et liens ».
        </p>
      )}
    </div>
  );
}
