'use client';
import { useId, useMemo } from 'react';
import { useWidth } from '../hooks/useWidth';
import { BOX, isMissing, layout, type Twig } from '../lib/tree';
import MapArrows, { COLORS } from './MapArrows';

type Props = {
  root: Twig;
  above?: Twig[];
  below: Twig[];
  /** Répartir below des deux côtés si la place le permet. */
  split?: boolean;
  /** Note ouverte, si elle figure dans l'arbre. */
  openId?: string;
  onPick: (twig: Twig) => void;
};

const NONE: Twig[] = [];

/** Mindmap en arbre : en colonnes, ou de haut en bas quand la place manque. */
export default function TreeMap({ root, above = NONE, below, split, openId, onPick }: Props) {
  const { frame, width } = useWidth();
  const arrows = useId();
  const { spots, edges, height } = useMemo(
    () => layout(root, above, below, width, split),
    [root, above, below, width, split]
  );
  return (
    <div ref={frame} className="relative overflow-hidden" style={{ height }}>
      <svg width={width} height={height} className="absolute inset-0" aria-hidden>
        <MapArrows id={arrows} />
        {edges.map(({ key, path, way, dashed }) => (
          <path
            key={key}
            d={path}
            fill="none"
            stroke={way ? COLORS[way] : '#6b7280'}
            strokeWidth={2}
            strokeDasharray={dashed ? '4 4' : undefined}
            markerStart={way && way !== 'out' ? `url(#${arrows}-${way})` : undefined}
            markerEnd={way && way !== 'in' ? `url(#${arrows}-${way})` : undefined}
          />
        ))}
      </svg>
      {spots.map(({ twig, x, y, w }) => {
        const style = { left: x, top: y, width: w, height: BOX, borderColor: twig.way && COLORS[twig.way] };
        const text = <span className="line-clamp-2 [overflow-wrap:anywhere]">{twig.label}</span>;
        if (twig === root) {
          return (
            <div key="root" className="map-node bg-blue-700 border-blue-400 font-bold" style={style}>{text}</div>
          );
        }
        if (isMissing(twig)) {
          return (
            <div
              key={twig.key}
              title="Aucune note ne porte ce titre"
              className="map-node bg-gray-900 border-dashed opacity-60"
              style={style}
            >
              {text}
            </div>
          );
        }
        return (
          <button
            key={twig.key}
            onClick={() => onPick(twig)}
            title={twig.tag ? `Toutes les notes ${twig.label}` : twig.label}
            className={`map-node hover:bg-gray-700 ${
              twig.tag ? 'bg-gray-800 border-amber-500 text-amber-300'
              : twig.more ? 'bg-gray-800 border-gray-600 text-gray-300'
              : twig.note?.id === openId ? 'bg-gray-900 border-blue-400'
              : 'bg-gray-900 border-gray-500'
            }`}
            style={style}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}
