'use client';
import React from 'react';
import type { Note } from '../types';
import type { FolderFilter, Sort } from '../lib/organize';
import { noteLabel } from '../lib/kanban';
import FolderSelect from './FolderSelect';
import PairDropLink from './PairDropLink';
import VaultStatus from './VaultStatus';

export type SidebarView = 'notes' | 'tags' | 'trash';

type Props = {
  /** Notes à afficher, déjà filtrées et triées. */
  notes: Note[];
  trash: Note[];
  active: Note | null;
  onSelect: (n: Note) => void;
  onCreate: () => void;
  /** Exporte la note donnée, ou ouvre le choix complet. */
  onExport: (noteId?: string) => void;
  onImport: (f: File | null) => void;
  onTogglePin: (n: Note) => void;
  onRestore: (n: Note) => void;
  onDeleteForever: (n: Note) => void;
  onEmptyTrash: () => void;
  search: string;
  setSearch: (s: string) => void;
  onShowTag: (tag: string) => void;
  folders: string[];
  folder: FolderFilter;
  setFolder: (f: FolderFilter) => void;
  onRenameFolder: (name: string) => void;
  sort: Sort;
  setSort: (s: Sort) => void;
  allTags: string[];
  sidebarView: SidebarView;
  setSidebarView: (v: SidebarView) => void;
  /** Vrai quand le kanban remplace l'éditeur. */
  boardOpen: boolean;
  onShowBoard: () => void;
  menuOpen: boolean;
  setMenuOpen: (v: boolean) => void;
};

const iconButton = 'text-xs px-2 py-1 rounded bg-gray-700 hover:bg-gray-600';

export default function Sidebar(p: Props) {
  const tabs: [SidebarView, string][] = [
    ['notes', '🗒️ Notes'],
    ['tags', '🏷️ Tags'],
    ['trash', `🗑️${p.trash.length ? ` ${p.trash.length}` : ''}`],
  ];

  return (
    <>
      {/* === Bouton burger (mobile) === */}
      <div className="md:hidden fixed top-3 right-3 z-20">
        <button
          onClick={() => p.setMenuOpen(!p.menuOpen)}
          title="Menu"
          className="p-2 rounded bg-gray-800 hover:bg-gray-700"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={2}
            stroke="currentColor"
            className="w-6 h-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d={
                p.menuOpen
                  ? 'M6 18L18 6M6 6l12 12' // croix
                  : 'M4 6h16M4 12h16M4 18h16' // trois barres
              }
            />
          </svg>
        </button>
      </div>

      {/* === Sidebar === */}
      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-20
          w-72 shrink-0 h-dvh flex flex-col gap-2 bg-gray-900 border-r border-gray-800 p-3
          transform transition-transform duration-300
          ${p.menuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        {/* --- Version déployée --- */}
        <div className="text-xs text-gray-400">
          Portable Notes v{process.env.APP_VERSION}
          {process.env.APP_COMMIT && ` · ${process.env.APP_COMMIT}`}
          {process.env.APP_DEV && <span className="ml-1 font-bold text-amber-400">TEST</span>}
        </div>

        <VaultStatus onExport={() => p.onExport()} />

        {/* --- Onglets --- */}
        <div className="flex gap-2">
          {tabs.map(([view, label]) => (
            <button
              key={view}
              onClick={() => p.setSidebarView(view)}
              title={view === 'trash' ? 'Corbeille' : undefined}
              className={`py-1 px-2 rounded ${view === 'trash' ? '' : 'flex-1'} ${
                p.sidebarView === view ? 'bg-blue-600' : 'bg-gray-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          onClick={() => {
            p.onShowBoard();
            p.setMenuOpen(false);
          }}
          aria-pressed={p.boardOpen}
          className={`w-full py-1 rounded ${p.boardOpen ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700'}`}
        >
          📋 Kanban
        </button>

        {/* --- Actions principales --- */}
        <button onClick={p.onCreate} className="w-full py-2 bg-blue-600 rounded hover:bg-blue-500">
          + Nouvelle note
        </button>
        <div className="flex gap-2">
          <button
            onClick={() => p.onExport()}
            className="flex-1 py-1 bg-gray-800 rounded hover:bg-gray-700"
          >
            🔐 Exporter
          </button>
          <label className="flex-1 py-1 bg-gray-800 rounded text-center cursor-pointer hover:bg-gray-700">
            ⤒ Importer
            <input
              type="file"
              accept=".json,application/json,application/pen+json"
              className="hidden"
              onChange={(e) => {
                p.onImport(e.target.files?.[0] ?? null);
                e.target.value = ''; // permet de rechoisir le même fichier
              }}
            />
          </label>
        </div>
        <PairDropLink className="text-xs text-center text-blue-400 hover:underline">
          ⇄ Envoyer ou recevoir avec PairDrop
        </PairDropLink>

        {p.sidebarView === 'notes' && (
          <>
            {/* --- Recherche, dossier, tri --- */}
            <div className="relative w-full">
              <input
                value={p.search}
                onChange={(e) => p.setSearch(e.target.value)}
                placeholder="Rechercher..."
                className="w-full px-2 py-1 bg-gray-800 rounded pr-8"
              />
              {p.search && (
                <button
                  onClick={() => p.setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-red-400"
                  title="Effacer"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="flex gap-2 text-sm">
              <FolderSelect
                label="Dossier"
                folders={p.folders}
                folder={p.folder}
                setFolder={p.setFolder}
                className="flex-1 min-w-0 px-1 py-1 bg-gray-800 rounded"
              />
              {p.folder && (
                <button
                  onClick={() => p.onRenameFolder(p.folder!)}
                  title="Renommer ce dossier"
                  className={iconButton}
                >
                  ✎
                </button>
              )}
              <select
                aria-label="Tri"
                value={p.sort}
                onChange={(e) => p.setSort(e.target.value as Sort)}
                className="flex-1 min-w-0 px-1 py-1 bg-gray-800 rounded"
              >
                <option value="recent">Récentes</option>
                <option value="oldest">Anciennes</option>
                <option value="title">Titre A→Z</option>
              </select>
            </div>
          </>
        )}

        {/* --- Liste --- */}
        <div className="flex-1 min-h-0 space-y-1 overflow-y-auto">
          {p.sidebarView === 'notes' &&
            (p.notes.length === 0 && (p.search || p.folder !== null) ? (
              <div className="p-2 text-sm text-gray-400">Aucun résultat</div>
            ) : (
              p.notes.map((n) => (
                <div
                  key={n.id}
                  className={`p-2 rounded cursor-pointer flex gap-1 justify-between items-center ${
                    p.active?.id === n.id ? 'bg-blue-700' : 'hover:bg-gray-800'
                  }`}
                >
                  <div
                    className="flex-1 min-w-0"
                    onClick={() => {
                      p.onSelect(n);
                      p.setMenuOpen(false);
                    }}
                  >
                    <div className="font-semibold truncate">{noteLabel(n)}</div>
                    <div className="text-xs text-gray-400 truncate">
                      {new Date(n.updatedAt).toLocaleDateString()}
                      {n.folder && ` · 📁 ${n.folder}`}
                    </div>
                  </div>
                  <button
                    onClick={() => p.onTogglePin(n)}
                    title={n.pinned ? 'Désépingler' : 'Épingler en haut'}
                    aria-pressed={!!n.pinned}
                    className={`${iconButton} ${n.pinned ? '' : 'opacity-40 hover:opacity-100'}`}
                  >
                    📌
                  </button>
                  <button
                    onClick={() => p.onExport(n.id)}
                    title="Exporter cette note"
                    className={`${iconButton} text-blue-300`}
                  >
                    ⤓
                  </button>
                </div>
              ))
            ))}

          {p.sidebarView === 'tags' &&
            p.allTags.map((tag) => (
              <div
                key={tag}
                onClick={() => p.onShowTag(tag)}
                className="p-2 rounded cursor-pointer hover:bg-gray-800 text-blue-400"
              >
                #{tag}
              </div>
            ))}

          {p.sidebarView === 'trash' && (
            <>
              {p.trash.length === 0 ? (
                <div className="p-2 text-sm text-gray-400">La corbeille est vide</div>
              ) : (
                <button onClick={p.onEmptyTrash} className="w-full py-1 text-sm rounded bg-red-600 hover:bg-red-500">
                  Vider la corbeille
                </button>
              )}
              {p.trash.map((n) => (
                <div key={n.id} className="p-2 rounded flex gap-1 items-center hover:bg-gray-800">
                  <div className="flex-1 min-w-0">
                    <div className="truncate">{noteLabel(n)}</div>
                    <div className="text-xs text-gray-400 truncate">{n.content.slice(0, 60)}</div>
                  </div>
                  <button onClick={() => p.onRestore(n)} title="Restaurer" className={iconButton}>
                    ↩
                  </button>
                  <button
                    onClick={() => p.onDeleteForever(n)}
                    title="Supprimer définitivement"
                    className={`${iconButton} text-red-300`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
