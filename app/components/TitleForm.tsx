'use client';
import { useState } from 'react';

type Props = {
  label: string;
  onSubmit: (title: string) => void;
  onClose: () => void;
};

/** Demande le titre d'une nouvelle carte ou d'un nouvel objectif. */
export default function TitleForm({ label, onSubmit, onClose }: Props) {
  const [title, setTitle] = useState('');
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onSubmit(title.trim());
        onClose();
      }}
    >
      <input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        onBlur={() => !title.trim() && onClose()}
        aria-label={label}
        placeholder={label}
        className="flex-1 min-w-0 px-2 py-1 bg-gray-900 rounded"
      />
      <button type="submit" title="Créer" className="px-2 rounded bg-blue-600 hover:bg-blue-500">
        ✓
      </button>
    </form>
  );
}
