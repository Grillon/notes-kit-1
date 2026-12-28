import type { Way } from '../lib/outline';

export const COLORS: Record<Way, string> = { out: '#38bdf8', in: '#c084fc', both: '#4ade80' };

/**
 * Pointes de flèche d'une mindmap, une par couleur. id : propre à chacune, car deux
 * mindmaps peuvent être affichées côte à côte.
 */
export default function MapArrows({ id }: { id: string }) {
  return (
    <defs>
      {(['out', 'in', 'both'] as const).map((way) => (
        <marker key={way} id={`${id}-${way}`} viewBox="0 0 10 10" refX="9" refY="5"
          markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill={COLORS[way]} />
        </marker>
      ))}
    </defs>
  );
}
