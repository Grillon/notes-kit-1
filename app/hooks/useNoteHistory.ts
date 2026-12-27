'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Ce qui est affiché : une note, ou le kanban. */
export type View = { note: string | null; board: boolean };
/** depth : nombre de vues derrière celle-ci. À 0, reculer quitterait l'application. */
type Entry = View & { depth: number };

const entry = (): Entry | undefined => window.history.state?.vault;
/** Garde l'état que Next y range : sans lui, il recharge la page au retour. */
const withEntry = (vault: Entry) => ({ ...window.history.state, vault });
const same = (a: View, b: View) => a.board === b.board && (a.board || a.note === b.note);

/**
 * Inscrit les vues dans l'historique du navigateur : son bouton Retour et le
 * geste du téléphone ramènent à la note précédente. L'adresse ne change pas.
 */
export function useNoteHistory(view: View, show: (view: View) => void) {
  const [depth, setDepth] = useState(0);
  const latest = useRef({ view, show });
  useEffect(() => {
    latest.current = { view, show };
  });

  useEffect(() => {
    const onPop = () => {
      const target = entry();
      if (!target) return; // une ancre dans la page, par exemple
      setDepth(target.depth);
      latest.current.show(target);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** Ajoute une vue. À appeler avant de l'afficher. */
  const push = useCallback((next: View) => {
    const { view } = latest.current;
    if (same(view, next)) return;
    const at = entry()?.depth ?? 0;
    // L'entrée quittée reçoit la vue réelle : la première n'en a pas encore.
    window.history.replaceState(withEntry({ ...view, depth: at }), '');
    window.history.pushState(withEntry({ ...next, depth: at + 1 }), '');
    setDepth(at + 1);
  }, []);

  /** Remplace la vue affichée, quand sa note vient d'être supprimée. */
  const replace = useCallback((next: View) => {
    window.history.replaceState(withEntry({ ...next, depth: entry()?.depth ?? 0 }), '');
  }, []);

  return { push, replace, canGoBack: depth > 0 };
}
