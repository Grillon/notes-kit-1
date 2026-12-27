// app/page.tsx
'use client';
import { useState, useMemo } from 'react';
import { storage } from './lib/storage';
import type { Note, ImageData, FileData } from './types';
import { extractTags, noteSlug } from './lib/markdown-utils';
import { useVault } from './hooks/useVault';
import Sidebar from './components/Sidebar';
import NoteEditor from './components/NoteEditor';
import { encryptVault, decryptVault, type PenContainerV1 } from './lib/crypto-pen';



export default function Page() {
  const { notes, setNotes, active, setActive, draft, setDraft, flush, search, setSearch, filtered } =
    useVault();

  const [images, setImages] = useState<ImageData[]>([]);
  const [preview, setPreview] = useState(false);
  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarView, setSidebarView] = useState<'notes' | 'tags'>('notes');
  const [files, setFiles] = useState<FileData[]>([]);


  // === CRUD notes ===
  const createNote = async () => {
    await flush();
    const n = await storage.create();
    const all = await storage.list();
    setNotes(all);
    setSearch(''); // sinon la nouvelle note serait masquée par le filtre
    setActive(n);
  };
  const deleteNote = async () => {
    if (!active) return;
    if (!confirm('Supprimer cette note ?')) return;
    await storage.remove(active.id);
    const all = await storage.list();
    setNotes(all);
    setActive(all[0] ?? null);
  };

  // === Import / export clair ===
  const handleExport = async () => {
    await flush();
    const blob = new Blob([await storage.export()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `portable-notes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const handleImport = async (file: File | null) => {
    if (!file) return;
    try {
      await flush();
      await storage.import(await file.text());
    } catch (err) {
      console.error('Erreur import', err);
      alert("L'import a échoué : fichier invalide ou illisible. Aucune note n'a été modifiée.");
      return;
    }
    const all = await storage.list();
    setNotes(all);
    setActive(all[0] ?? null);
  };

  // === Import / export chiffré ===
  const handleExportEncrypted = async () => {
    const password = prompt("Mot de passe pour chiffrer l'export :");
    if (!password) return;
    await flush();
    const raw = await storage.export();
    const data = JSON.parse(raw);
    const encrypted = await encryptVault(password, data);
    const blob = new Blob([JSON.stringify(encrypted, null, 2)], {
      type: 'application/pen+json',
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `portable-notes-encrypted-${new Date().toISOString().slice(0, 10)}.pen.json`;
    a.click();
  };

  const handleImportEncrypted = async (file: File | null) => {
    if (!file) return;
    const password = prompt('Mot de passe pour déchiffrer :');
    if (!password) return;
    let plain: unknown;
    try {
      const container = JSON.parse(await file.text()) as PenContainerV1;
      plain = await decryptVault(password, container);
    } catch {
      alert('Mot de passe incorrect ou fichier corrompu.');
      return;
    }
    try {
      await flush();
      await storage.import(JSON.stringify(plain));
      const all = await storage.list();
      setNotes(all);
      setActive(all[0] ?? null);
      alert('Import chiffré réussi !');
    } catch (err) {
      console.error('Erreur import chiffré', err);
      alert("Le fichier a bien été déchiffré, mais l'import a échoué.");
    }
  };

  // === Tags globaux ===
  const allTags = useMemo(() => {
    const tagSet = new Set<string>();
    notes.forEach((n) => extractTags(n.content).forEach((t) => tagSet.add(t)));
    return [...tagSet].sort();
  }, [notes]);

  // Lien [[Titre]] cliqué. Si plusieurs notes ont ce titre, la plus récente gagne.
  const openNote = (slug: string) => {
    const target = notes.find((n) => noteSlug(n.title) === slug);
    if (target) setActive(target);
    else alert(`Aucune note ne porte ce titre : ${slug}`);
  };

  // Tag cliqué dans l'éditeur : montrer la liste filtrée, y compris sur mobile.
  const showSearch = (query: string) => {
    setSearch(query);
    setSidebarView('notes');
    setMenuOpen(true);
  };

  return (
    <main className="flex min-h-screen bg-gray-900 text-gray-100 overflow-hidden">
      {/* Panneau gauche */}
      <Sidebar
        notes={filtered}
        active={active}
        onSelect={setActive}
        onCreate={createNote}
        onExport={handleExport}
        onBeforeExport={flush}
        onImport={handleImport}
        onExportEncrypted={handleExportEncrypted}
        onImportEncrypted={handleImportEncrypted}
        search={search}
        setSearch={setSearch}
        allTags={allTags}
        sidebarView={sidebarView}
        setSidebarView={setSidebarView}
        menuOpen={menuOpen}
        setMenuOpen={setMenuOpen}
      />

      {/* Éditeur principal */}
      <section className="flex-1 p-6 mx-auto w-full max-w-none">
        <NoteEditor
          active={active}
          draft={draft}
          setDraft={setDraft}
          deleteNote={deleteNote}
          onOpenNote={openNote}
          preview={preview}
          setPreview={setPreview}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          search={search}
          setSearch={showSearch}
          setImages={setImages}
          images={images}
          files={files}
          setFiles={setFiles}
        />
      </section>
    </main>
  );
}
