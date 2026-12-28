'use client';
import { useMemo } from 'react';
import { useWidth } from '../hooks/useWidth';
import { BOX, layout, type Twig } from '../lib/tree';

type Props = {
  root: Twig;
  twigs: Twig[];
  /** Note ouverte, si elle figure dans l'arbre. */
  openId?: string;
  onPick: (twig: Twig) => void;
};

/** Mindmap des tags, en arbre : en colonnes, ou de haut en bas quand la place manque. */
export default function TreeMap({ root, twigs, openId, onPick }: Props) {
  const { frame, width } = useWidth();
  const { spots, edges, height } = useMemo(() => layout(root, twigs, width), [root, twigs, width]);
  return (
    <div ref={frame} className="relative overflow-hidden" style={{ height }}>
      <svg width={width} height={height} className="absolute inset-0" aria-hidden>
        {edges.map(({ key, path }) => (
          <path key={key} d={path} fill="none" stroke="#6b7280" strokeWidth={2} />
        ))}
      </svg>
      {spots.map(({ twig, x, y, w }) => {
        const style = { left: x, top: y, width: w, height: BOX };
        const text = <span className="line-clamp-2 [overflow-wrap:anywhere]">{twig.label}</span>;
        if (twig === root) {
          return (
            <div key="root" className="map-node bg-blue-700 border-blue-400 font-bold" style={style}>{text}</div>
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
