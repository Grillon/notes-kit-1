'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { storage } from '../lib/storage';
import type { Note } from '../types';
import { extractTags, renameLinks } from '../lib/markdown-utils';
import { inFolder, sortNotes, type FolderFilter, type Sort } from '../lib/organize';
import { clearRescue, isNewRescue, restoreRescues, saveRescue } from '../lib/rescue';
import { searchNotes } from '../lib/search';

/**
 * Hook principal de gestion des notes (vault)
 * - Charge les notes depuis IndexedDB
 * - Gère la note active et son brouillon
 * - Assure l’autosave différée
 * - Fournit la recherche et le filtrage
 */
export function useVault() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [active, setActiveNote] = useState<Note | null>(null);
  const [draft, setDraft] = useState<Note | null>(null);
  const [trash, setTrash] = useState<Note[]>([]);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState<FolderFilter>(null);
  const [sort, setSort] = useState<Sort>('recent');

  const saved = useRef<Note | null>(null); // dernière version enregistrée de la note active
  const pending = useRef<Note | null>(null); // brouillon modifié, pas encore enregistré

  /* === Relit les notes et la corbeille === */
  const refresh = useCallback(async () => {
    const [all, deleted] = await Promise.all([storage.list(), storage.listTrash()]);
    setNotes(all);
    setTrash(deleted);
    return all;
  }, []);

  /* === Enregistrement immédiat du brouillon en attente === */
  const flush = useCallback(async () => {
    const d = pending.current;
    if (!d) return;
    pending.current = null;
    saved.current = d;
    const patch = { title: d.title, content: d.content, tags: extractTags(d.content) };
    // La liste est à jour sans attendre la base : rouvrir la note aussitôt
    // ne doit pas ramener l'ancienne version.
    setNotes((all) => all.map((n) => (n.id === d.id ? { ...n, ...patch } : n)));
    await storage.update(d.id, patch);
    clearRescue(d.id);
    setNotes(await storage.list());
  }, []);

  /* === Titre fini : les liens [[Titre]] des autres notes le suivent === */
  const syncLinks = useCallback(async () => {
    await flush();
    const renames = await storage.syncLinks();
    if (!renames.length) return;
    // La note ouverte peut contenir ces liens : sans cela, son prochain
    // enregistrement remettrait les anciens.
    const fix = (n: Note | null) =>
      n && { ...n, content: renames.reduce((text, r) => renameLinks(text, r.from, r.to), n.content) };
    saved.current = fix(saved.current);
    setDraft(fix);
    setNotes(await storage.list());
  }, [flush]);

  /* === Onglet fermé, rechargé ou mis en arrière-plan : ne pas attendre 600 ms === */
  useEffect(() => {
    const onLeave = () => {
      if (pending.current) saveRescue(pending.current);
      void flush();
    };
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return;
      onLeave();
      void syncLinks();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onLeave);
    };
  }, [flush, syncLinks]);

  /* === Changement de note active === */
  const setActive = useCallback(
    (note: Note | null) => {
      // Même note avec une saisie en cours : le brouillon est plus récent.
      if (note && pending.current?.id === note.id) return;
      void syncLinks(); // enregistre d'abord la note quittée
      saved.current = note;
      setActiveNote(note);
      setDraft(note ? { ...note } : null);
    },
    [syncLinks]
  );

  /* === Chargement initial === */
  useEffect(() => {
    (async () => {
      await restoreRescues(await storage.list());
      await storage.syncLinks(); // renommage interrompu par une fermeture
      setActive((await refresh())[0] ?? null);
    })();
  }, [refresh, setActive]);

  /* === Copie de secours arrivée après l'ouverture : l'onglet fermé était lent === */
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const recover = async () => {
      await flush();
      if (!(await restoreRescues(await storage.list()))) return;
      const all = await refresh();
      const fresh = all.find((n) => n.id === saved.current?.id);
      if (fresh && !pending.current && fresh.content + fresh.title !== saved.current!.content + saved.current!.title) {
        setActive(fresh);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (!isNewRescue(e)) return;
      clearTimeout(timer);
      // Un onglet encore ouvert enregistre lui-même, puis retire sa copie.
      timer = setTimeout(recover, 1000);
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      clearTimeout(timer);
    };
  }, [flush, refresh, setActive]);

  /* === Autosave différée (brouillon → DB), seulement si le texte a changé === */
  useEffect(() => {
    const s = saved.current;
    const changed =
      draft && (draft.id !== s?.id || draft.title !== s.title || draft.content !== s.content);
    pending.current = changed ? draft : null;
    if (!changed) return;
    const t = setTimeout(flush, 600);
    return () => clearTimeout(t);
  }, [draft, flush]);

  /* === Notes affichées : dossier, recherche, puis tri === */
  const filtered = useMemo(
    () => sortNotes(searchNotes(inFolder(notes, folder), search), sort),
    [notes, folder, search, sort]
  );

  return {
    notes,
    trash,
    refresh,
    active,
    setActive,
    draft,
    setDraft,
    flush,
    syncLinks,
    search,
    setSearch,
    folder,
    setFolder,
    sort,
    setSort,
    filtered,
  };
}
