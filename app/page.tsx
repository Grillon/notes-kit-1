// app/page.tsx
'use client';
import { useState, useMemo } from 'react';
import { storage, type ImportResult } from './lib/storage';
import type { Note, ImageData, FileData, Stage } from './types';
import { extractTags, findNote } from './lib/markdown-utils';
import { CARD_TEMPLATE, stageOf } from './lib/kanban';
import { inFolder, listFolders } from './lib/organize';
import type { PenContainerV1 } from './lib/crypto-pen';
import { useNoteHistory, type View } from './hooks/useNoteHistory';
import { useVault } from './hooks/useVault';
import Sidebar, { type SidebarView } from './components/Sidebar';
import Board from './components/Board';
import type { CardPatch } from './components/CardSheet';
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

  const [boardOpen, setBoardOpen] = useState(false);

  // === Retour à la vue précédente ===
  const showView = async ({ note, board }: View) => {
    // Note supprimée depuis : rien n'est sélectionné. setActive enregistre la
    // saisie en cours ; attendre avant lui rouvrirait la version précédente.
    setActive(notes.find((n) => n.id === note) ?? null);
    if (board) await flush();
    setBoardOpen(board);
    setMenuOpen(false);
  };
  const history = useNoteHistory({ note: active?.id ?? null, board: boardOpen }, showView);

  /** Ouvre une note, en quittant le kanban s'il est affiché. */
  const open = (n: Note | null) => {
    history.push({ note: n?.id ?? null, board: false });
    setActive(n);
    setBoardOpen(false);
  };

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
    open(n);
  };

  // === Kanban ===
  const showBoard = async () => {
    await flush(); // le titre en cours de saisie figure sur la carte
    history.push({ note: active?.id ?? null, board: true });
    setBoardOpen(true);
  };
  const createCard = async (stage: Stage, title: string) => {
    await flush();
    await storage.create(folder || undefined, {
      title,
      stage,
      priority: 'normal',
      content: CARD_TEMPLATE,
    });
    await refresh();
  };
  const changeCard = async (id: string, patch: CardPatch) => {
    await flush();
    await storage.update(id, patch);
    await refresh();
  };

  const trashNote = async () => {
    if (!active) return;
    await flush();
    await storage.organize(active.id, { deletedAt: new Date().toISOString() });
    await refresh();
    // Pas de note de remplacement : un second clic la supprimerait à son tour.
    setActive(null);
    const board = !!stageOf(current?.stage);
    history.replace({ note: null, board });
    setBoardOpen(board);
  };
  const restoreNote = async (n: Note) => {
    await flush();
    await storage.organize(n.id, { deletedAt: undefined });
    const all = await refresh();
    showAll();
    open(all.find((x) => x.id === n.id) ?? null);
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
    open(all[0] ?? null);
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
    const target = findNote(notes, slug);
    if (target) open(target);
    else alert(`Aucune note ne porte ce titre : ${slug}`);
  };

  // Tag cliqué dans l'éditeur : montrer la liste filtrée, y compris sur mobile.
  const showSearch = (query: string) => {
    showAll();
    setSearch(query);
    setMenuOpen(true);
  };

  // Rangement à jour : active et draft datent de l'ouverture de la note.
  const current = notes.find((n) => n.id === active?.id);

  return (
    <main className="flex min-h-screen bg-gray-900 text-gray-100 overflow-hidden">
      {/* Panneau gauche */}
      <Sidebar
        notes={filtered}
        trash={trash}
        active={active}
        onSelect={open}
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
        boardOpen={boardOpen}
        onShowBoard={showBoard}
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
      />

      {/* Éditeur principal */}
      <section className="flex-1 min-w-0 p-6 mx-auto w-full max-w-none">
        {boardOpen && (
          <Board
            notes={inFolder(notes, folder)}
            folders={folders}
            folder={folder}
            setFolder={setFolder}
            onOpen={open}
            onCreate={createCard}
            onMove={(id, stage) => changeCard(id, { stage })}
          />
        )}
        {/* Masqué, pas retiré : la vue choisie est gardée. */}
        <div hidden={boardOpen}>
          <NoteEditor
            active={active}
            draft={draft}
            setDraft={setDraft}
            deleteNote={trashNote}
            card={stageOf(current?.stage) ? current! : null}
            onCardChange={(patch) => active && changeCard(active.id, patch)}
            onShowBoard={showBoard}
            folder={current?.folder ?? ''}
            folders={folders}
            onMove={(to) => active && moveNote(active.id, to)}
            noteTitles={noteTitles}
            allTags={allTags}
            onOpenNote={openNote}
            notes={notes}
            onOpen={open}
            onBack={history.canGoBack ? () => window.history.back() : undefined}
            setSearch={showSearch}
            setImages={setImages}
            images={images}
            files={files}
            setFiles={setFiles}
          />
        </div>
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
