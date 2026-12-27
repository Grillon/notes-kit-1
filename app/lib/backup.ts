'use client';
import { useSyncExternalStore } from 'react';

/** Date du dernier export du coffre entier, propre à cet appareil. */
const KEY = process.env.APP_DEV ? 'portable-notes-dev-backup' : 'portable-notes-backup';
const CHANGED = 'portable-notes-backup';

export function markBackup() {
  try {
    localStorage.setItem(KEY, new Date().toISOString());
  } catch {} // stockage bloqué : la date restera inconnue
  window.dispatchEvent(new Event(CHANGED));
}

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const subscribe = (notify: () => void) => {
  window.addEventListener(CHANGED, notify);
  window.addEventListener('storage', notify); // export fait dans un autre onglet
  return () => {
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener('storage', notify);
  };
};

/** null : jamais. undefined : page pas encore prête (rendu statique). */
export const useBackupDate = () =>
  useSyncExternalStore<string | null | undefined>(subscribe, read, () => undefined);
