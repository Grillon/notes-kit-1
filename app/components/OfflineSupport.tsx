'use client';
import { useEffect } from 'react';

/** Active le mode hors ligne (service worker généré par scripts/build-sw.mjs). */
export default function OfflineSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const base = process.env.APP_BASE_PATH ?? '';
    navigator.serviceWorker
      .register(`${base}/sw.js`, { scope: `${base}/`, updateViaCache: 'none' })
      .catch((err) => console.error('Mode hors ligne indisponible', err));
  }, []);
  return null;
}
