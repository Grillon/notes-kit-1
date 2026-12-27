'use client';
import React, { useEffect, useMemo, useState, useRef } from 'react';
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
import { continueLine, type Edit } from '../lib/markdown-edit';
import MindMap from './MindMap';
import { currentPlan } from '../lib/plan';
import PlanSheet from './PlanSheet';
import NoteIndex from './NoteIndex';
import { notePrefix, stepLines, toggleStep } from '../lib/kanban';
import { rehypeSteps } from '../lib/rehypeSteps';
import CardSheet, { type CardPatch } from './CardSheet';
import NoteToolbar from './NoteToolbar';

type Props = {
  active: Note | null;
  draft: Note | null;
  setDraft: React.Dispatch<React.SetStateAction<Note | null>>;
  deleteNote: () => void;
  onOpenNote: (slug: string) => void;
  /** Titre fini : les liens vers cette note peuvent le suivre. */
  onTitleDone: () => void;
  /** Notes du coffre, pour situer celle-ci dans son index et sa mindmap. */
  notes: Note[];
  onOpen: (n: Note) => void;
  /** Revient à la vue précédente ; absent s'il n'y en a pas. */
  onBack?: () => void;
  /** Note enregistrée, si elle est une carte du kanban. */
  card: Note | null;
  /** Note enregistrée, si elle est au planning annuel. */
  goal: Note | null;
  onCardChange: (patch: CardPatch) => void;
  onShowBoard: () => void;
  folder: string;
  folders: string[];
  onMove: (folder: string) => void;
  noteTitles: string[];
  allTags: string[];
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

/** Contenu de l'aperçu : le texte, son plan, ou ses liens avec les autres notes. */
const PANES = [
  ['text', '📄 Texte'],
  ['index', '📑 Index'],
  ['map', '🧠 Mindmap'],
] as const;

export default function NoteEditor({
  active,
  draft,
  setDraft,
  deleteNote,
  onOpenNote,
  onTitleDone,
  notes,
  onOpen,
  onBack,
  card,
  goal,
  onCardChange,
  onShowBoard,
  folder,
  folders,
  onMove,
  noteTitles,
  allTags,
  setSearch,
  images,
  setImages,
  files,
  setFiles,
}: Props) {
  const [allFiles, setAllFiles] = useState<FileData[]>([]);
  const [allImages, setAllImages] = useState<ImageData[]>([]);
  const [view, setView] = useState<View>('both');
  const [pane, setPane] = useState<(typeof PANES)[number][0]>('text');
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

  // === Modification du texte depuis la barre d'outils ===
  const edit = (change: (value: string, start: number, end: number) => Edit) => {
    const textarea = textAreaRef.current;
    if (!textarea) return;
    const { value, selectionStart, selectionEnd } = textarea;
    const { from, to, text, start, end } = change(value, selectionStart, selectionEnd);
    textarea.focus();
    textarea.setSelectionRange(from, to);
    // insertText garde l'annulation (Ctrl+Z). Impossible si l'éditeur est masqué.
    const inserted =
      document.activeElement === textarea &&
      (text
        ? document.execCommand?.('insertText', false, text)
        : document.execCommand?.('delete'));
    if (!inserted) {
      const content = value.slice(0, from) + text + value.slice(to);
      setDraft((d) => d && { ...d, content });
    }
    // Aussitôt si le texte est en place : la frappe suivante doit tomber juste.
    if (inserted) textarea.setSelectionRange(start, end);
    else requestAnimationFrame(() => textarea.setSelectionRange(start, end));
  };

  // === Entrée : poursuivre la liste, la citation ou le tableau ===
  const enterPressed = useRef(false);
  const continueBlock = (e: Event) => {
    const textarea = textAreaRef.current;
    if (!textarea || textarea.selectionStart !== textarea.selectionEnd) return;
    const change = continueLine(textarea.value, textarea.selectionStart);
    if (!change) return;
    e.preventDefault();
    edit(() => change);
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    enterPressed.current = e.key === 'Enter';
    const plainEnter = e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
    if (plainEnter && !e.nativeEvent.isComposing) continueBlock(e.nativeEvent);
  };
  // Certains claviers Android n'annoncent pas Entrée, seulement son effet.
  // L'évènement onBeforeInput de React n'est pas celui du navigateur.
  useEffect(() => {
    const textarea = textAreaRef.current;
    const onBeforeInput = (e: InputEvent) => {
      if (e.inputType === 'insertLineBreak' && !enterPressed.current) continueBlock(e);
    };
    textarea?.addEventListener('beforeinput', onBeforeInput);
    return () => textarea?.removeEventListener('beforeinput', onBeforeInput);
  });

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

  // === Étapes d'une carte, à cocher dans l'aperçu ===
  const steps = useMemo(
    () => (card && draft ? stepLines(draft.content) : new Set<number>()),
    [card, draft]
  );
  const handleStep = (e: React.FormEvent) => {
    const line = Number((e.target as HTMLElement).dataset.line);
    const change = line && draft ? toggleStep(draft.content, line) : null;
    if (!change) return;
    const { scrollX, scrollY } = window;
    edit(() => change);
    // Écrire dans l'éditeur l'amène à l'écran : on reste sur l'aperçu.
    requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
  };

  if (!draft) return <div className="text-gray-500">Aucune note sélectionnée</div>;
  const shown = { ...draft, stage: card?.stage, plan: goal?.plan };

  return (
    <>
      {/* === Titre === */}
      <div className="flex gap-2 text-2xl border-b border-gray-700 mb-3">
        {onBack && (
          <button onClick={onBack} title="Revenir à la vue précédente" className="text-gray-400 hover:text-gray-200">
            ←
          </button>
        )}
        {(card || goal) && (
          <span className="text-gray-400" title="P : planning, K : kanban">{notePrefix(shown)}</span>
        )}
        <input
          value={draft.title}
          onChange={(e) => setDraft((d) => d && { ...d, title: e.target.value })}
          onBlur={onTitleDone}
          placeholder="Titre..."
          className="flex-1 min-w-0 bg-transparent focus:outline-none"
        />
      </div>

      {goal && <PlanSheet note={goal} onChange={onCardChange} onBack={card ? undefined : onShowBoard} />}
      {card && <CardSheet card={card} onChange={onCardChange} onBack={onShowBoard} />}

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
        onEdit={edit}
        noteTitles={noteTitles}
        allTags={allTags}
        onRemoveImage={handleRemoveImage}
        onRemoveFile={handleRemoveFile}
        onAddToBoard={card ? undefined : () => onCardChange({ stage: 'todo' })}
        onAddToPlan={goal ? undefined : () => onCardChange({ plan: currentPlan() })}
      />

      {/* --- Pied --- */}
      <div className="flex justify-between items-center gap-2 mt-3">
        <span className="text-xs text-gray-400">
          {new Date(draft.updatedAt).toLocaleTimeString()}
        </span>
        <input
          key={`${draft.id}/${folder}`}
          defaultValue={folder}
          list="folders"
          aria-label="Dossier de la note"
          placeholder="📁 Dossier"
          onBlur={(e) => e.target.value.trim() !== folder && onMove(e.target.value.trim())}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="flex-1 min-w-0 max-w-48 px-2 py-1 text-sm bg-gray-800 rounded"
        />
        <datalist id="folders">
          {folders.map((f) => <option key={f} value={f} />)}
        </datalist>
        <div className="ml-auto space-x-2">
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
              onKeyDown={handleKeyDown}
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
          } ${view === 'edit' ? 'md:hidden' : 'md:block'} flex-1 min-w-0 p-3 bg-gray-800 rounded border border-gray-700`}
        >
          <div className="flex justify-end gap-1 mb-2 text-sm">
            {PANES.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setPane(id)}
                aria-pressed={pane === id}
                className={`px-2 py-1 rounded ${pane === id ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {pane === 'index' ? (
            <div className="map-frame">
              <NoteIndex note={shown} notes={notes} onOpen={onOpen} />
            </div>
          ) : pane === 'map' ? (
            <MindMap note={shown} notes={notes} onOpen={onOpen} />
          ) : (
            <div className="markdown-preview overflow-auto" onClick={handlePreviewClick} onChange={handleStep}>
            <ReactMarkdown
              remarkPlugins={[
                remarkGfm,
                remarkAttributes,
                [remarkDownloads, { images: allImages, files: allFiles }],
              ]}
              rehypePlugins={[rehypeHighlight, [rehypeSteps, { lines: steps }]]}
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
          )}
        </div>
      </div>
    </>
  );
}
