'use client';
import React, { useEffect, useState, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/github-dark.css';
import { extractTags, noteLinkTarget, renderMarkdown } from '../lib/markdown-utils';
import type { Note, ImageData } from '../types';
import type { FileData } from '../lib/storage';
import { storage } from '../lib/storage';
import { remarkAttributes } from '../lib/remarkAttributes';
import { useObjectURLs } from '../hooks/useObjectURLs';
import { remarkDownloads } from '../lib/remarkDownloads';
import NoteToolbar from './NoteToolbar';

type Props = {
  active: Note | null;
  draft: Note | null;
  setDraft: React.Dispatch<React.SetStateAction<Note | null>>;
  deleteNote: () => void;
  onOpenNote: (slug: string) => void;
  setSearch: (s: string) => void;
  images: ImageData[];
  setImages: (imgs: ImageData[]) => void;
  files: FileData[];
  setFiles: (f: FileData[]) => void;
};

/** Vue sur grand écran. Sur mobile, ce sont les onglets Édition / Aperçu. */
type View = 'edit' | 'both' | 'preview';
const NEXT_VIEW = { edit: 'both', both: 'preview', preview: 'edit' } as const;
const VIEW_LABEL = { edit: 'édition', both: 'les deux', preview: 'aperçu' };

export default function NoteEditor({
  active,
  draft,
  setDraft,
  deleteNote,
  onOpenNote,
  setSearch,
  images,
  setImages,
  files,
  setFiles,
}: Props) {
  const [allFiles, setAllFiles] = useState<FileData[]>([]);
  const [allImages, setAllImages] = useState<ImageData[]>([]);
  const [view, setView] = useState<View>('both');
  const [mobileTab, setMobileTab] = useState<'edit' | 'preview'>('edit');
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null);

  // Charger images et fichiers liés
  useEffect(() => {
    let current = true; // faux dès qu'on change de note : résultat périmé
    (async () => {
      const [imgs, fls, everyImage, everyFile] = active?.id
        ? await Promise.all([
            storage.listImages(active.id),
            storage.listFiles(active.id),
            storage.listAllImages(),
            storage.listAllFiles(),
          ])
        : [[], [], [], []];
      if (!current) return;
      setImages(imgs);
      setFiles(fls);
      setAllImages(everyImage);
      setAllFiles(everyFile);
    })();
    return () => {
      current = false;
    };
  }, [active, setImages, setFiles]);

  // Toutes les pièces connues : une note peut citer celles d'une autre.
  const imageURLs = useObjectURLs(allImages);
  // Une pièce ouverte dans l'onglet s'exécuterait sur l'adresse du site et
  // pourrait lire les notes. Ce type oblige le navigateur à la télécharger.
  const imageDownloads = useObjectURLs(allImages, 'application/octet-stream');
  const fileDownloads = useObjectURLs(allFiles, 'application/octet-stream');

  // === Insertion au curseur ===
  const insertAtCursor = (snippet: string) => {
    if (!textAreaRef.current) return;
    const textarea = textAreaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;
    const newValue = value.slice(0, start) + snippet + value.slice(end);
    setDraft((d) => d && { ...d, content: newValue });
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.selectionStart = textarea.selectionEnd = start + snippet.length;
    });
  };

  // === Gestion images ===
  const handleAddImage = async (file: File) => {
    if (!active?.id) return;
    await storage.addImage(active.id, file);
    setImages(await storage.listImages(active.id));
    setAllImages(await storage.listAllImages());
  };
  const handleRemoveImage = async (id: number) => {
    await storage.removeImage(id);
    if (active?.id) setImages(await storage.listImages(active.id));
    setAllImages(await storage.listAllImages());
  };

  // === Gestion fichiers ===
  const handleAddFile = async (file: File) => {
    if (!active?.id) return;
    await storage.addFile(active.id, file);
    setFiles(await storage.listFiles(active.id));
    setAllFiles(await storage.listAllFiles());
  };
  const handleRemoveFile = async (id: number) => {
    await storage.removeFile(id);
    if (active?.id) setFiles(await storage.listFiles(active.id));
    setAllFiles(await storage.listAllFiles());
  };

  // === Liens [[Titre]] de l'aperçu ===
  const handlePreviewClick = (e: React.MouseEvent) => {
    const link = (e.target as Element).closest('a');
    const target = noteLinkTarget(link?.getAttribute('href'));
    if (target === null) return;
    e.preventDefault();
    onOpenNote(target);
  };

  if (!draft) return <div className="text-gray-500">Aucune note sélectionnée</div>;

  return (
    <>
      {/* === Titre === */}
      <input
        value={draft.title}
        onChange={(e) => setDraft((d) => d && { ...d, title: e.target.value })}
        placeholder="Titre..."
        className="w-full text-2xl bg-transparent border-b border-gray-700 focus:outline-none mb-3"
      />

      {/* === Toolbar === */}
      <NoteToolbar
        key={active?.id}
        images={images}
        files={files}
        allImages={allImages}
        allFiles={allFiles}
        imageURLs={imageURLs}
        imageDownloads={imageDownloads}
        fileDownloads={fileDownloads}
        onAddImage={handleAddImage}
        onAddFile={handleAddFile}
        onInsertText={insertAtCursor} // insertion au curseur
        onRemoveImage={handleRemoveImage}
        onRemoveFile={handleRemoveFile}
      />

      {/* --- Pied --- */}
      <div className="flex justify-between mt-3">
        <span className="text-xs text-gray-400">
          {new Date(draft.updatedAt).toLocaleTimeString()}
        </span>
        <div className="space-x-2">
          <button
            onClick={() => setView(NEXT_VIEW[view])}
            title="Changer de vue : édition, les deux, aperçu"
            className="hidden md:inline-block px-3 py-1 text-sm bg-gray-800 rounded hover:bg-gray-700"
          >
            View : {VIEW_LABEL[view]}
          </button>
          <button
            onClick={deleteNote}
            className="px-3 py-1 text-sm bg-red-600 rounded hover:bg-red-500"
          >
            Supprimer
          </button>
        </div>
      </div>

      {/* === Zone d’édition / preview === */}
      <div className="flex flex-col md:flex-row gap-4 mt-4">
        {/* Édition */}
        <div className={`flex-1 ${view === 'preview' ? 'md:hidden' : ''}`}>
          <div className="flex md:hidden justify-around mb-2 border-b border-gray-700">
            <button
              onClick={() => setMobileTab('edit')}
              className={`flex-1 py-2 ${
                mobileTab === 'edit'
                  ? 'border-b-2 border-blue-500 text-blue-400'
                  : 'text-gray-400'
              }`}
            >
              ✍️ Édition
            </button>
            <button
              onClick={() => setMobileTab('preview')}
              className={`flex-1 py-2 ${
                mobileTab === 'preview'
                  ? 'border-b-2 border-blue-500 text-blue-400'
                  : 'text-gray-400'
              }`}
            >
              👁️ Aperçu
            </button>
          </div>

          <div className={`${mobileTab === 'edit' ? 'block' : 'hidden'} md:block`}>
            <textarea
              ref={textAreaRef}
              value={draft.content}
              onChange={(e) => setDraft((d) => d && { ...d, content: e.target.value })}
              placeholder="Contenu (Markdown)..."
              rows={16}
              className="w-full p-2 bg-gray-800 rounded-lg focus:outline-none"
            />
            {extractTags(draft.content).length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {extractTags(draft.content).map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setSearch('#' + tag)}
                    className="px-2 py-1 text-sm bg-gray-800 rounded hover:bg-gray-700 text-blue-400 border border-gray-700"
                  >
                    #{tag}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Preview */}
        <div
          className={`${
            mobileTab === 'preview' ? 'block' : 'hidden'
          } ${view === 'edit' ? 'md:hidden' : 'md:block'} flex-1 p-3 bg-gray-800 rounded border border-gray-700 markdown-preview overflow-auto`}
          onClick={handlePreviewClick}
        >
          <ReactMarkdown
            remarkPlugins={[
              remarkGfm,
              remarkAttributes,
              [remarkDownloads, { images: allImages, files: allFiles }],
            ]}
            rehypePlugins={[rehypeHighlight]}
            urlTransform={(src, key) => {
              const s = src.trim();
              if (!s) return null;
              if (s.startsWith('image:')) {
                const urls = key === 'src' ? imageURLs : imageDownloads;
                return urls.get(Number(s.slice(6))) ?? null;
              }
              if (s.startsWith('file:')) return fileDownloads.get(Number(s.slice(5))) ?? null;
              return s;
            }}
          >
            {renderMarkdown(draft.content)}
          </ReactMarkdown>
          <div className="mt-4 flex flex-wrap gap-2">
            {extractTags(draft.content).map((tag) => (
              <button
                key={tag}
                onClick={() => setSearch('#' + tag)}
                className="px-2 py-1 text-sm bg-gray-800 rounded hover:bg-gray-700 text-blue-400 border border-gray-700"
              >
                #{tag}
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
