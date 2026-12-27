'use client';
import { useMemo, useState } from 'react';
import type { Note } from '../types';
import { encryptVault } from '../lib/crypto-pen';
import { download } from '../lib/download';
import { extractTags } from '../lib/markdown-utils';
import { inFolder } from '../lib/organize';
import { markBackup } from '../lib/backup';
import { noteLabel } from '../lib/kanban';
import Modal from './Modal';
import PairDropLink from './PairDropLink';

type Scope = 'all' | 'folder' | 'tag' | 'notes';

type Props = {
  notes: Note[];
  folders: string[];
  tags: string[];
  /** Note choisie d'avance, depuis son bouton d'export. */
  initialNote: string | null;
  /** Contenu JSON des notes choisies, ou de tout le coffre. */
  onExport: (ids?: string[]) => Promise<string>;
  onClose: () => void;
};

const field = 'w-full px-2 py-1 bg-gray-800 rounded border border-gray-700';

export default function ExportDialog({ notes, folders, tags, initialNote, onExport, onClose }: Props) {
  const [scope, setScope] = useState<Scope>(initialNote ? 'notes' : 'all');
  const [folder, setFolder] = useState(folders[0] ?? '');
  const [tag, setTag] = useState(tags[0] ?? '');
  const [checked, setChecked] = useState<Set<string>>(new Set(initialNote ? [initialNote] : []));
  const [plain, setPlain] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<File | null>(null);

  const selected = useMemo(() => {
    if (scope === 'all') return notes;
    if (scope === 'folder') return inFolder(notes, folder);
    if (scope === 'tag') return notes.filter((n) => extractTags(n.content).includes(tag));
    return notes.filter((n) => checked.has(n.id));
  }, [scope, notes, folder, tag, checked]);

  const toggle = (id: string) => {
    const next = new Set(checked);
    if (!next.delete(id)) next.add(id);
    setChecked(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!plain && password !== confirmation) {
      setError('Les deux mots de passe sont différents.');
      return;
    }
    setBusy(true);
    try {
      const json = await onExport(scope === 'all' ? undefined : selected.map((n) => n.id));
      const content = plain
        ? json
        : JSON.stringify(await encryptVault(password, JSON.parse(json)), null, 2);
      const type = plain ? 'application/json' : 'application/pen+json';
      // Le nom ne dit rien du contenu : il est visible pendant le transfert.
      const date = new Date().toISOString().slice(0, 10);
      const name = `portable-notes-${date}${plain ? '' : '.pen'}.json`;
      download(content, type, name);
      if (scope === 'all') markBackup();
      setDone(new File([content], name, { type }));
    } catch (err) {
      console.error('Erreur export', err);
      setError("L'export a échoué.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [done] });
    const share = () =>
      navigator.share({ files: [done] }).catch((err: Error) => {
        if (err.name !== 'AbortError') setError("L'appareil a refusé ce partage. Utilisez PairDrop.");
      });
    return (
      <Modal title="Fichier prêt à envoyer" onClose={onClose}>
        <p>
          <strong className="break-all">{done.name}</strong> est dans vos téléchargements.
        </p>
        <p className="text-sm">Pour l&apos;envoyer à un autre appareil avec PairDrop :</p>
        <ol className="list-decimal pl-5 space-y-1 text-sm text-gray-400">
          <li>Ouvrez PairDrop sur les deux appareils.</li>
          <li>Cliquez sur l&apos;icône de l&apos;autre appareil et choisissez le fichier.</li>
          <li>Sur l&apos;autre appareil, acceptez, puis importez le fichier reçu.</li>
        </ol>
        <p className="text-sm text-gray-400">
          Rien n&apos;arrive ? Un VPN peut bloquer l&apos;envoi : coupez-le le temps du transfert.
        </p>
        <p className="text-sm text-gray-400">
          {plain
            ? 'Attention : ce fichier est lisible par toute personne qui le reçoit.'
            : 'Donnez le mot de passe par un autre moyen.'}
        </p>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <PairDropLink className="px-3 py-1 rounded bg-blue-600 hover:bg-blue-500">
            Ouvrir PairDrop
          </PairDropLink>
          {canShare && (
            <button onClick={share} className="px-3 py-1 rounded bg-gray-700 hover:bg-gray-600">
              Partager…
            </button>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Exporter" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm">
          Quoi
          <select value={scope} onChange={(e) => setScope(e.target.value as Scope)} className={field}>
            <option value="all">Tout le coffre</option>
            {folders.length > 0 && <option value="folder">Un dossier</option>}
            {tags.length > 0 && <option value="tag">Un tag</option>}
            <option value="notes">Des notes choisies</option>
          </select>
        </label>

        {scope === 'folder' && (
          <select aria-label="Dossier à exporter" value={folder} onChange={(e) => setFolder(e.target.value)} className={field}>
            {folders.map((f) => <option key={f}>{f}</option>)}
          </select>
        )}
        {scope === 'tag' && (
          <select aria-label="Tag à exporter" value={tag} onChange={(e) => setTag(e.target.value)} className={field}>
            {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
          </select>
        )}
        {scope === 'notes' && (
          <div className="max-h-48 overflow-y-auto rounded border border-gray-700 p-2 space-y-1">
            {notes.map((n) => (
              <label key={n.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={checked.has(n.id)} onChange={() => toggle(n.id)} />
                <span className="truncate">{noteLabel(n)}</span>
              </label>
            ))}
          </div>
        )}
        <p className="text-xs text-gray-400">
          {selected.length} note{selected.length > 1 ? 's' : ''}, images et fichiers compris. La
          corbeille n’est jamais exportée.
        </p>

        {!plain && (
          <>
            <label className="block text-sm">
              Mot de passe
              <input type="password" autoComplete="new-password" required value={password}
                onChange={(e) => setPassword(e.target.value)} className={field} />
            </label>
            <label className="block text-sm">
              Confirmer le mot de passe
              <input type="password" autoComplete="new-password" required value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)} className={field} />
            </label>
            <p className="text-xs text-gray-400">
              Sans ce mot de passe, le fichier est définitivement illisible.
            </p>
          </>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input type="checkbox" checked={plain} onChange={(e) => setPlain(e.target.checked)} />
          Exporter sans chiffrement
        </label>
        {plain && (
          <p className="text-sm text-amber-400">Toute personne qui a ce fichier pourra lire vos notes.</p>
        )}
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy || selected.length === 0}
          className="w-full py-2 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50">
          {busy ? 'Préparation…' : plain ? 'Exporter en clair' : '🔐 Exporter'}
        </button>
      </form>
    </Modal>
  );
}
