'use client';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWidth } from '../hooks/useWidth';
import type { Note } from '../types';
import { noteLabel } from '../lib/kanban';
import { follow, levelMap } from '../lib/levels';
import { BOX, linkGraph } from '../lib/tree';
import MapArrows, { COLORS } from './MapArrows';

type Props = {
  /** Note ouverte. */
  id: string;
  label: string;
  /** Notes du coffre, saisie en cours comprise. */
  notes: Note[];
  depth: number;
  onOpen: (n: Note) => void;
};

const WAYS = { in: 'Notes qui citent', out: 'Notes citées', both: 'Se citent mutuellement' };

/** Niveaux de liens. La carte reste en place d'une note à l'autre : seul l'éclairage change. */
export default function LevelMap({ id, label, notes, depth, onOpen }: Props) {
  const { frame, width } = useWidth();
  const arrows = useId();
  const graph = useMemo(() => linkGraph(notes), [notes]);
  // Notes ouvertes depuis la carte, celle de départ en premier.
  const [walk, setWalk] = useState({ id, trail: [id] });
  const moved = walk.id !== id;
  const trail = moved ? follow(graph, walk.trail, id, depth) : walk.trail;
  if (moved) setWalk({ id, trail });
  const map = useMemo(() => levelMap(graph, trail, id, depth, width), [graph, trail, id, depth, width]);

  // La note cliquée reste sous le doigt, même si la page ou la carte s'agrandit.
  const picked = useRef<{ key: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const box = frame.current;
    const node = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !node) return;
    const from = picked.current;
    picked.current = null;
    if (from?.key === id) {
      const now = node.getBoundingClientRect();
      box.scrollBy?.(now.left - from.x, 0);
      if (now.top !== from.y) window.scrollBy(0, now.top - from.y);
      // Colonne ajoutée à gauche sans rien à faire défiler : la carte se décale en douceur.
      const { left: x, top: y } = node.getBoundingClientRect();
      if (Math.abs(x - from.x) > 1 || Math.abs(y - from.y) > 1) {
        box.firstElementChild?.animate?.(
          [{ transform: `translate(${from.x - x}px, ${from.y - y}px)` }, { transform: 'none' }],
          { duration: 400, easing: 'ease-in-out' }
        );
      }
    }
    // Puis la carte ne glisse que si des voisines sont hors de vue, et du strict nécessaire.
    const edges = (nodes: HTMLElement[]) => [
      Math.min(...nodes.map((n) => n.offsetLeft)),
      Math.max(...nodes.map((n) => n.offsetLeft + n.offsetWidth)) + 8, // marges du cadre
    ];
    const room = box.clientWidth;
    let [start, end] = edges([...box.querySelectorAll<HTMLElement>('.map-node:not([data-far])')]);
    if (end - start > room) [start, end] = edges([node]);
    const left = Math.min(start, Math.max(box.scrollLeft, end - room));
    if (left !== box.scrollLeft) box.scrollTo?.({ left, behavior: from ? 'smooth' : 'auto' });
  }, [frame, id, width, depth]);

  if (map.spots.length < 2) {
    return (
      <p className="text-sm text-gray-400">
        Aucun lien pour l’instant. Ajoutez-en depuis l’onglet « Tags et liens ».
      </p>
    );
  }
  return (
    <>
      <div ref={frame} className="map-frame p-1">
        <div className="relative" style={{ width: map.width, height: map.height }}>
          <svg width={map.width} height={map.height} className="absolute inset-0" aria-hidden>
            <MapArrows id={arrows} />
            {map.edges.map(({ key, path, way, color, far, dashed }) => (
              <path
                key={key}
                d={path}
                fill="none"
                stroke={COLORS[color]}
                strokeWidth={2}
                opacity={far ? 0.25 : 1}
                strokeDasharray={dashed ? '4 4' : undefined}
                markerStart={way !== 'out' ? `url(#${arrows}-${color})` : undefined}
                markerEnd={way !== 'in' ? `url(#${arrows}-${color})` : undefined}
              />
            ))}
          </svg>
          {map.spots.map(({ key, label: name, note, x, y, w, way, open, far }) => {
            const style = { left: x, top: y, width: w, height: BOX, borderColor: way && COLORS[way] };
            const text = open ? label : note ? noteLabel(note) : name;
            const clamped = <span className="line-clamp-2 [overflow-wrap:anywhere]">{text}</span>;
            if (open) {
              return (
                <div
                  key={key}
                  aria-current="true"
                  className="map-node bg-blue-700 border-blue-300 font-bold ring-4 ring-blue-500/40"
                  style={style}
                >
                  {clamped}
                </div>
              );
            }
            if (!note) {
              return (
                <div
                  key={key}
                  title="Aucune note ne porte ce titre"
                  data-far={far || undefined}
                  className={`map-node bg-gray-900 border-dashed ${far ? 'opacity-25' : 'opacity-60'}`}
                  style={style}
                >
                  {clamped}
                </div>
              );
            }
            return (
              <button
                key={key}
                onClick={(e) => {
                  const { left, top } = e.currentTarget.getBoundingClientRect();
                  picked.current = { key, x: left, y: top };
                  onOpen(note);
                }}
                title={text}
                data-far={far || undefined}
                className={`map-node bg-gray-900 border-gray-500 hover:bg-gray-700 hover:opacity-100 ${far ? 'opacity-35' : ''}`}
                style={style}
              >
                {clamped}
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-4 text-xs">
        {(['in', 'out', 'both'] as const)
          .filter((way) => map.edges.some((e) => e.color === way && !e.far))
          .map((way) => (
            <span key={way} style={{ color: COLORS[way] }}>● {WAYS[way]}</span>
          ))}
      </p>
      {/* Sous la carte : son apparition ne doit pas la décaler. */}
      {trail.length > 1 && (
        <button
          onClick={() => setWalk({ id, trail: [id] })}
          title="Efface les notes en transparence et redessine la carte autour de la note ouverte"
          className="mt-2 text-sm text-blue-400 hover:underline"
        >
          ↺ Repartir de cette note
        </button>
      )}
    </>
  );
}
