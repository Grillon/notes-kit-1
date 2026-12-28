import { useEffect, useRef, useState } from 'react';

/** Largeur d'un cadre, suivie quand il change de taille. */
export function useWidth() {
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
  return { frame, width };
}
