'use client';
import { useEffect, useRef, useState } from 'react';

type Drag<Item> = { item: Item; x: number; y: number };

/** Distance au bord de l'écran à partir de laquelle la page défile. */
const EDGE = 90;

/**
 * Glisser-déposer par une poignée, au doigt comme à la souris. Le glisser natif
 * des navigateurs mobiles demande un appui long et gêne le défilement.
 * La cible est l'élément sous le doigt qui porte data-drop.
 */
export function useHandleDrag<Item>(onDrop: (item: Item, target: string) => void) {
  const [drag, setDrag] = useState<Drag<Item> | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const point = useRef<{ x: number; y: number } | null>(null); // null : rien ne glisse

  const targetAt = (x: number, y: number) =>
    document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')?.dataset.drop ?? null;

  const stop = () => {
    point.current = null;
    setDrag(null);
    setOver(null);
  };

  // Près du bord, la page défile pour atteindre les autres étapes.
  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    let frame = requestAnimationFrame(function scroll() {
      const at = point.current;
      if (at) {
        const step = at.y < EDGE ? -8 : at.y > window.innerHeight - EDGE ? 8 : 0;
        if (step) {
          window.scrollBy(0, step);
          setOver(targetAt(at.x, at.y));
        }
      }
      frame = requestAnimationFrame(scroll);
    });
    return () => cancelAnimationFrame(frame);
  }, [dragging]);

  /** À poser sur la poignée, avec la classe touch-none. */
  const handle = (item: Item) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 || point.current) return;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      point.current = { x: e.clientX, y: e.clientY };
      setDrag({ item, ...point.current });
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!point.current) return;
      point.current = { x: e.clientX, y: e.clientY };
      setDrag({ item, ...point.current });
      setOver(targetAt(e.clientX, e.clientY));
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (!point.current) return;
      const target = targetAt(e.clientX, e.clientY);
      stop();
      if (target) onDrop(item, target);
    },
    onPointerCancel: stop,
    onClick: (e: React.MouseEvent) => e.stopPropagation(), // n'ouvre pas la carte
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return { drag, over, handle, isDragging: () => point.current !== null };
}
