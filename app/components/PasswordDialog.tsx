'use client';
import { useState } from 'react';
import { decryptVault, type PenContainerV1 } from '../lib/crypto-pen';
import Modal from './Modal';

type Props = {
  container: PenContainerV1;
  onDecrypted: (plain: unknown) => void;
  onClose: () => void;
};

/** Demande le mot de passe d'un fichier chiffré, autant de fois que nécessaire. */
export default function PasswordDialog({ container, onDecrypted, onClose }: Props) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    let plain: unknown;
    try {
      plain = await decryptVault(password, container);
    } catch {
      setError('Mot de passe incorrect ou fichier corrompu.');
      setBusy(false);
      return;
    }
    onDecrypted(plain);
  };

  return (
    <Modal title="Importer un fichier chiffré" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm">
          Mot de passe du fichier
          <input type="password" autoComplete="off" autoFocus required value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-2 py-1 bg-gray-800 rounded border border-gray-700" />
        </label>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <button type="submit" disabled={busy}
          className="w-full py-2 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-50">
          {busy ? 'Déchiffrement…' : 'Importer'}
        </button>
      </form>
    </Modal>
  );
}
