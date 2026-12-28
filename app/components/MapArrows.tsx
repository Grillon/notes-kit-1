import type { Way } from '../lib/outline';

export const COLORS: Record<Way, string> = { out: '#38bdf8', in: '#c084fc', both: '#4ade80' };

/** Pointes de flèche des mindmaps, une par couleur. */
export default function MapArrows() {
  return (
    <defs>
      {(['out', 'in', 'both'] as const).map((way) => (
        <marker key={way} id={`arrow-${way}`} viewBox="0 0 10 10" refX="9" refY="5"
          markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill={COLORS[way]} />
        </marker>
      ))}
    </defs>
  );
}
