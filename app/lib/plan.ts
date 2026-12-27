import type { Note } from '../types';

export const QUARTERS = [
  { q: 1, months: 'Janvier – Mars' },
  { q: 2, months: 'Avril – Juin' },
  { q: 3, months: 'Juillet – Septembre' },
  { q: 4, months: 'Octobre – Décembre' },
] as const;

/** Place dans le planning, telle qu'enregistrée dans la note : « 2027-T1 ». */
export const planId = (year: number, q: number) => `${year}-T${q}`;

export function planOf(value: unknown): { year: number; q: number } | null {
  const match = typeof value === 'string' && value.match(/^(\d{4})-T([1-4])$/);
  return match ? { year: Number(match[1]), q: Number(match[2]) } : null;
}

/** Trimestre en cours. */
export const currentPlan = (d = new Date()) =>
  planId(d.getFullYear(), Math.floor(d.getMonth() / 3) + 1);

export const planLabel = (value: unknown) => {
  const plan = planOf(value);
  return plan ? `T${plan.q} ${plan.year}` : null;
};

/** Objectifs d'un trimestre, dans l'ordre où ils ont été créés. */
export const goalsIn = (notes: Note[], plan: string): Note[] =>
  notes.filter((n) => n.plan === plan).sort((a, b) => a.createdAt.localeCompare(b.createdAt));

export const GOAL_TEMPLATE = `## Objectif



## Résultats attendus

- 

## Références

- 

## Bilan

`;
