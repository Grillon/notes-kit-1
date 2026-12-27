import { useEffect, useState } from 'react';

/**
 * URL d'affichage de chaque pièce jointe, par id. Elles sont libérées quand la
 * liste change ou que le composant disparaît. `items` doit être stable.
 */
export function useObjectURLs(items: { id?: number; data: Blob }[]): Map<number, string> {
  const [urls, setUrls] = useState<Map<number, string>>(new Map());
  useEffect(() => {
    const next = new Map<number, string>();
    for (const { id, data } of items) if (id != null) next.set(id, URL.createObjectURL(data));
    // Créer ces URL est un effet de bord : impossible pendant le rendu.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(next);
    return () => next.forEach((url) => URL.revokeObjectURL(url));
  }, [items]);
  return urls;
}
