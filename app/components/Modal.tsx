'use client';
import { useEffect } from 'react';

export default function Modal({
  title,
  onClose,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? 'max-w-5xl' : 'max-w-md'} max-h-full overflow-y-auto rounded-lg border border-gray-700 bg-gray-900 p-4 space-y-3`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} title="Fermer" className="px-2 text-gray-400 hover:text-gray-100">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
