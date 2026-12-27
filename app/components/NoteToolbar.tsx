// app/components/NoteToolbar.tsx
'use client';
import { useState } from 'react';
import type { ImageData, FileData } from '../types';
import { day, time } from '../lib/dates';
import {
  applyFormat,
  insertBlock,
  insertWord,
  tagSyntax,
  type Edit,
  type Format,
} from '../lib/markdown-edit';

const FORMATS: { label: string; title: string; format: Format; className?: string }[] = [
  { label: 'H1', title: 'Grand titre', format: 'h1' },
  { label: 'H2', title: 'Titre', format: 'h2' },
  { label: 'H3', title: 'Sous-titre', format: 'h3' },
  { label: 'B', title: 'Gras', format: 'bold', className: 'font-bold' },
  { label: 'I', title: 'Italique', format: 'italic', className: 'italic' },
  { label: 'S', title: 'Barré', format: 'strike', className: 'line-through' },
  { label: '• Liste', title: 'Liste à puces', format: 'bullet' },
  { label: '1. Liste', title: 'Liste numérotée', format: 'number' },
  { label: '☑ Tâche', title: 'Case à cocher', format: 'task' },
  { label: '❝ Citation', title: 'Citation', format: 'quote' },
  { label: '<>', title: 'Code dans le texte', format: 'code' },
  { label: '{ } Bloc', title: 'Bloc de code', format: 'codeblock' },
  { label: 'Table', title: 'Tableau', format: 'table' },
  { label: '― Ligne', title: 'Ligne de séparation', format: 'rule' },
  { label: '🔗 Lien', title: 'Lien web', format: 'link' },
];
const TABS = {
  markdown: ['📝', 'Markdown'],
  links: ['🏷️', 'Tags et liens'],
  images: ['🖼️', 'Images'],
  files: ['📎', 'Fichiers'],
};
const SIZES = [
  ['', 'Taille réelle'],
  ['width=100px', 'Petite'],
  ['width=200px', 'Moyenne'],
  ['width=400px', 'Grande'],
  ['width=100%', 'Pleine largeur'],
];
const POSITIONS = [
  ['', 'Dans le texte'],
  ['align=left', 'À gauche'],
  ['align=center', 'Centrée'],
  ['align=right', 'À droite'],
  ['float=left', 'Texte autour, à gauche'],
  ['float=right', 'Texte autour, à droite'],
];
/** Un crochet dans le nom couperait le lien Markdown. */
const label = (name: string) => name.replace(/[[\]]/g, '');
const field = 'px-2 py-1 text-sm bg-gray-900 rounded border border-gray-700';
const action = 'px-2 py-1 text-sm bg-gray-700 rounded hover:bg-gray-600 disabled:opacity-40';


interface NoteToolbarProps {
  images: ImageData[];
  files: FileData[];
  allImages?: ImageData[];
  allFiles?: FileData[];
  imageURLs: Map<number, string>;
  imageDownloads: Map<number, string>;
  fileDownloads: Map<number, string>;
  onAddImage: (file: File) => void;
  onAddFile: (file: File) => void;
  onEdit: (change: (value: string, start: number, end: number) => Edit) => void;
  noteTitles: string[];
  allTags: string[];
  onRemoveImage: (id: number) => void;
  onRemoveFile: (id: number) => void;
  /** Absent si la note est déjà une carte. */
  onAddToBoard?: () => void;
  /** Absent si la note est déjà au planning. */
  onAddToPlan?: () => void;
}


export default function NoteToolbar({
  images,
  files,
  allImages,
  allFiles,
  imageURLs,
  imageDownloads,
  fileDownloads,
  onAddImage,
  onAddFile,
  onEdit,
  noteTitles,
  allTags,
  onRemoveImage,
  onRemoveFile,
  onAddToBoard,
  onAddToPlan,
}: NoteToolbarProps) {
  const [tab, setTab] = useState<keyof typeof TABS>('markdown');
  const [tag, setTag] = useState('');
  const [target, setTarget] = useState('');
  const [size, setSize] = useState('width=200px');
  const [position, setPosition] = useState('align=center');
  const insert = (word: string) => onEdit((v, start, end) => insertWord(v, start, end, word));
  const [showAll, setShowAll] = useState(false);
  const [showAllImages, setShowAllImages] = useState(false);

  return (
    <div className="bg-gray-800/95 backdrop-blur-sm rounded-lg p-2 mb-3 sticky top-0 z-10 shadow-md h-52 flex flex-col">
      {/* === Onglets === */}
      <div className="flex shrink-0 sm:gap-2 mb-2 border-b border-gray-700">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-2 sm:px-3 py-1 rounded-t text-sm font-medium whitespace-nowrap ${
              tab === t ? 'bg-gray-900 text-blue-400' : 'text-gray-400 hover:text-blue-300'
            }`}
          >
            {/* Sur mobile, les quatre onglets tiennent sans les icônes. */}
            <span className="hidden sm:inline">{TABS[t][0]} </span>
            {TABS[t][1]}
          </button>
        ))}
      </div>

      {/* === Contenu des onglets === */}
      <div className="h-full overflow-y-auto p-2">
        {/* --- Onglet Markdown --- */}
        {tab === 'markdown' && (
          <div className="flex flex-wrap gap-2">
            {FORMATS.map((f) => (
              <button
                key={f.format}
                title={f.title}
                onClick={() => onEdit((v, start, end) => applyFormat(v, start, end, f.format))}
                className={`${action} ${f.className ?? ''}`}
              >
                {f.label}
              </button>
            ))}
            <button title="Date du jour" onClick={() => insert(day())} className={action}>📅</button>
            <button title="Heure actuelle" onClick={() => insert(time())} className={action}>🕒</button>
            {onAddToBoard && (
              <button title="Ajouter au kanban" onClick={onAddToBoard} className={action}>+ 📋</button>
            )}
            {onAddToPlan && (
              <button title="Ajouter au planning, au trimestre en cours" onClick={onAddToPlan} className={action}>+ 🎯</button>
            )}
          </div>
        )}

        {/* --- Onglet Tags et liens --- */}
        {tab === 'links' && (
          <div className="space-y-3">
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                insert(tagSyntax(tag));
                setTag('');
              }}
            >
              <input value={tag} onChange={(e) => setTag(e.target.value)} list="tags"
                aria-label="Tag" placeholder="Tag nouveau ou existant" className={`${field} flex-1 min-w-0`} />
              <datalist id="tags">
                {allTags.map((t) => <option key={t} value={t} />)}
              </datalist>
              <button type="submit" disabled={!tagSyntax(tag)} className={action}>+ Tag</button>
            </form>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                insert(`[[${target}]]`);
                setTarget('');
              }}
            >
              <select value={target} onChange={(e) => setTarget(e.target.value)}
                aria-label="Note à lier" className={`${field} flex-1 min-w-0`}>
                <option value="">Lien vers une note…</option>
                {noteTitles.map((t) => <option key={t}>{t}</option>)}
              </select>
              <button type="submit" disabled={!target} className={action}>+ Lien</button>
            </form>
            <button title="Lien web" className={action}
              onClick={() => onEdit((v, start, end) => applyFormat(v, start, end, 'link'))}>
              🔗 Lien web
            </button>
          </div>
        )}

        {tab === 'images' && (
  <div className="space-y-2">
    {/* === Barre supérieure : ajouter + switch "Tout" === */}
    <div className="flex justify-between items-center">
      <label className="bg-gray-700 px-3 py-1 rounded cursor-pointer inline-block hover:bg-gray-600">
        📷 Ajouter une image
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.[0]) onAddImage(e.target.files[0]);
            e.target.value = ''; // permet de rechoisir le même fichier
          }}
        />
      </label>

      <label className="flex items-center text-sm gap-1 cursor-pointer select-none">
        <input
          type="checkbox"
          checked={showAllImages}
          onChange={() => setShowAllImages(!showAllImages)}
          className="accent-blue-500"
        />
        Tout
      </label>
    </div>

    {/* === Taille et position à l'insertion === */}
    <div className="flex flex-wrap gap-2">
      <select aria-label="Taille de l'image" value={size} onChange={(e) => setSize(e.target.value)} className={field}>
        {SIZES.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
      <select aria-label="Position de l'image" value={position} onChange={(e) => setPosition(e.target.value)} className={field}>
        {POSITIONS.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </div>

    {/* === Liste d’images === */}
    <div className="flex flex-wrap gap-3 overflow-y-auto max-h-40">
      {(showAllImages ? allImages ?? [] : images).map((img) => {
        const blobUrl = imageURLs.get(img.id!);
        return (
          <div
            key={img.id}
            className="relative border border-gray-700 rounded p-1 flex flex-col items-center bg-gray-900"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- image locale, rien à optimiser */}
            <img
              src={blobUrl}
              alt={img.name}
              className="h-16 w-16 object-cover rounded"
            />
            <div className="flex gap-1 mt-1">
              <button
                title="Insérer dans la note"
                onClick={() => {
                  const attrs = [size, position].filter(Boolean).join(' ');
                  const code = `![${label(img.name)}](image:${img.id})${attrs && `{${attrs}}`}`;
                  onEdit((v, start, end) => (position ? insertBlock : insertWord)(v, start, end, code));
                }}
                className="text-xs bg-blue-600 px-2 py-0.5 rounded hover:bg-blue-500"
              >
                ↳
              </button>
              <a
                title="Télécharger"
                href={imageDownloads.get(img.id!)}
                download={img.name || `image-${img.id}`}
                className="text-xs bg-green-600 px-2 py-0.5 rounded hover:bg-green-500"
              >
                ⤓
              </a>
              <button
                title="Supprimer"
                onClick={() => onRemoveImage(img.id!)}
                className="text-xs bg-red-600 px-2 py-0.5 rounded hover:bg-red-500"
              >
                ✕
              </button>
            </div>
          </div>
        );
      })}
    </div>
  </div>
)}

        {/* --- Onglet Fichiers --- */}
        {tab === 'files' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm text-gray-300 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={showAll}
                  onChange={(e) => setShowAll(e.target.checked)}
                  className="accent-blue-500"
                />
                Afficher tout
              </label>
              <label className="bg-gray-700 px-3 py-1 rounded cursor-pointer inline-block hover:bg-gray-600">
                📎 Ajouter un fichier
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) onAddFile(e.target.files[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-3">
              {(showAll ? allFiles ?? [] : files).map((f) => {
                const blobUrl = fileDownloads.get(f.id!);
                return (
                  <div
                    key={f.id}
                    className="relative border border-gray-700 rounded p-2 flex flex-col items-center bg-gray-900"
                  >
                    <div className="truncate max-w-[100px] text-xs text-gray-300">
                      {f.name}
                    </div>
                    <div className="flex gap-1 mt-1">
                      <button
                        title="Insérer dans la note"
                        onClick={() => insert(`[${label(f.name)}](file:${f.id})`)}
                        className="text-xs bg-blue-600 px-2 py-0.5 rounded hover:bg-blue-500"
                      >
                        ↳
                      </button>
                      <a
                        title="Télécharger"
                        href={blobUrl}
                        download={f.name || `file-${f.id}`}
                        className="text-xs bg-green-600 px-2 py-0.5 rounded hover:bg-green-500"
                      >
                        ⤓
                      </a>
                      <button
                        title="Supprimer"
                        onClick={() => onRemoveFile(f.id!)}
                        className="text-xs bg-red-600 px-2 py-0.5 rounded hover:bg-red-500"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
