// app/page.tsx
'use client';
import { useState, useMemo } from 'react';
import { storage, type ImportResult } from './lib/storage';
import type { Note, ImageData, FileData } from './types';
import { extractTags, noteSlug } from './lib/markdown-utils';
import { listFolders } from './lib/organize';
import type { PenContainerV1 } from './lib/crypto-pen';
import { useVault } from './hooks/useVault';
import Sidebar, { type SidebarView } from './components/Sidebar';
import NoteEditor from './components/NoteEditor';
import ExportDialog from './components/ExportDialog';
import PasswordDialog from './components/PasswordDialog';

export default function Page() {
  const {
    notes, trash, refresh, active, setActive, draft, setDraft, flush,
    search, setSearch, folder, setFolder, sort, setSort, filtered,
  } = useVault();

  const [images, setImages] = useState<ImageData[]>([]);
  const [files, setFiles] = useState<FileData[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarView, setSidebarView] = useState<SidebarView>('notes');
  const [exporting, setExporting] = useState<{ note: string | null } | null>(null);
  const [locked, setLocked] = useState<PenContainerV1 | null>(null); // fichier à déchiffrer

  /** Montre la liste entière, pour ne pas masquer ce qui vient d'arriver. */
  const showAll = () => {
    setSearch('');
    setFolder(null);
    setSidebarView('notes');
  };

  // === Notes ===
  const createNote = async () => {
    await flush();
    const n = await storage.create(folder || undefined); // dans le dossier affiché
    await refresh();
    setSearch('');
    setSidebarView('notes');
    setActive(n);
  };
  const trashNote = async () => {
    if (!active) return;
    await flush();
    await storage.organize(active.id, { deletedAt: new Date().toISOString() });
    await refresh();
    setActive(filtered.find((n) => n.id !== active.id) ?? null);
  };
  const restoreNote = async (n: Note) => {
    await flush();
    await storage.organize(n.id, { deletedAt: undefined });
    const all = await refresh();
    showAll();
    setActive(all.find((x) => x.id === n.id) ?? null);
  };
  const deleteForever = async (doomed: Note[], question: string) => {
    if (!confirm(`${question} Cette action est irréversible.`)) return;
    for (const n of doomed) await storage.remove(n.id);
    await refresh();
  };
  const togglePin = async (n: Note) => {
    await storage.organize(n.id, { pinned: !n.pinned || undefined });
    await refresh();
  };
  const moveNote = async (id: string, to: string) => {
    await storage.organize(id, { folder: to || undefined });
    const all = await refresh();
    // Le dossier affiché vient de perdre sa dernière note.
    if (folder && !all.some((n) => n.folder === folder)) setFolder(null);
  };
  const renameFolder = async (from: string) => {
    const to = prompt('Nouveau nom du dossier (vide pour le retirer) :', from)?.trim();
    if (to === undefined || to === from) return;
    await storage.renameFolder(from, to);
    await refresh();
    setFolder(to || null);
  };

  // === Export et import ===
  const exportNotes = async (ids?: string[]) => {
    await flush();
    return storage.export(ids);
  };
  const importPlain = async (json: string) => {
    let result: ImportResult;
    try {
      await flush();
      result = await storage.import(json);
    } catch (err) {
      console.error('Erreur import', err);
      alert("L'import a échoué : ce fichier n'est pas un export valide. Aucune note n'a été modifiée.");
      return;
    }
    const all = await refresh();
    showAll();
    setActive(all[0] ?? null);
    alert(
      `Import réussi : ${result.added} ajoutée(s), ${result.updated} mise(s) à jour, ` +
        `${result.restored} sortie(s) de la corbeille, ${result.unchanged} déjà à jour.`
    );
  };
  const importFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    let content: { format?: string } | null = null;
    try {
      content = JSON.parse(text);
    } catch {} // signalé par importPlain
    if (content?.format === 'pen') setLocked(content as PenContainerV1);
    else await importPlain(text);
  };

  // === Tags globaux ===
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    notes.forEach((n) => extractTags(n.content).forEach((t) => tagSet.add(t)));
    return [...tagSet].sort();
  }, [notes]);

  const folders = useMemo(() => listFolders(notes), [notes]);
  const noteTitles = useMemo(
    () => [...new Set(notes.map((n) => n.title.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr')),
    [notes]
  );

  // Lien [[Titre]] cliqué. Si plusieurs notes ont ce titre, la plus récente gagne.
  const openNote = (slug: string) => {
    const target = notes.find((n) => noteSlug(n.title) === slug);
    if (target) setActive(target);
    else alert(`Aucune note ne porte ce titre : ${slug}`);
  };

  // Tag cliqué dans l'éditeur : montrer la liste filtrée, y compris sur mobile.
  const showSearch = (query: string) => {
    showAll();
    setSearch(query);
    setMenuOpen(true);
  };

  return (
    <main className="flex min-h-screen bg-gray-900 text-gray-100 overflow-hidden">
      {/* Panneau gauche */}
      <Sidebar
        notes={filtered}
        trash={trash}
        active={active}
        onSelect={setActive}
        onCreate={createNote}
        onExport={(id) => setExporting({ note: id ?? null })}
        onImport={importFile}
        onTogglePin={togglePin}
        onRestore={restoreNote}
        onDeleteForever={(n) =>
          deleteForever([n], `Supprimer définitivement « ${n.title || 'sans titre'} » ?`)
        }
        onEmptyTrash={() => deleteForever(trash, `Supprimer définitivement ${trash.length} note(s) ?`)}
        search={search}
        setSearch={setSearch}
        onShowTag={(tag) => {
          showAll();
          setSearch('#' + tag);
        }}
        folders={folders}
        folder={folder}
        setFolder={setFolder}
        onRenameFolder={renameFolder}
        sort={sort}
        setSort={setSort}
        allTags={allTags}
        sidebarView={sidebarView}
        setSidebarView={setSidebarView}
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
      />

      {/* Éditeur principal */}
      <section className="flex-1 min-w-0 p-6 mx-auto w-full max-w-none">
        <NoteEditor
          active={active}
          draft={draft}
          setDraft={setDraft}
          deleteNote={trashNote}
          folder={notes.find((n) => n.id === active?.id)?.folder ?? ''}
          folders={folders}
          onMove={(to) => active && moveNote(active.id, to)}
          noteTitles={noteTitles}
          allTags={allTags}
          onOpenNote={openNote}
          setSearch={showSearch}
          setImages={setImages}
          images={images}
          files={files}
          setFiles={setFiles}
        />
      </section>

      {exporting && (
        <ExportDialog
          notes={notes}
          folders={folders}
          tags={allTags}
          initialNote={exporting.note}
          onExport={exportNotes}
          onClose={() => setExporting(null)}
        />
      )}
      {locked && (
        <PasswordDialog
          container={locked}
          onClose={() => setLocked(null)}
          onDecrypted={(plain) => {
            setLocked(null);
            void importPlain(JSON.stringify(plain));
          }}
        />
      )}
    </main>
  );
}
