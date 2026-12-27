'use client';
import { useEffect, useState } from 'react';
import { useBackupDate } from '../lib/backup';
import { day } from '../lib/dates';

const ASKED = 'portable-notes-persist-asked'; // commun à /dev : la réponse vaut pour tout le site
const MONTH = 30 * 24 * 3600 * 1000;

/** Dernier export complet, et protection des données par le navigateur. */
export default function VaultStatus({ onExport }: { onExport: () => void }) {
  const backup = useBackupDate();
  const [safe, setSafe] = useState<boolean | null>(null); // null : inconnu
  const [now] = useState(Date.now);

  useEffect(() => {
    if (!navigator.storage?.persist) return;
    (async () => {
      const already = await navigator.storage.persisted();
      setSafe(already);
      if (already || localStorage.getItem(ASKED)) return;
      localStorage.setItem(ASKED, '1');
      // Firefox pose la question : la réponse peut ne jamais venir.
      if (await navigator.storage.persist()) setSafe(true);
    })().catch((err) => console.error('Protection des données indisponible', err));
  }, []);

  const protect = async () => {
    if (await navigator.storage.persist()) setSafe(true);
    else {
      alert(
        "Le navigateur refuse pour l'instant : il pourrait effacer vos notes s'il manque de place. " +
          "Installer l'application ou l'ajouter aux favoris l'aide à accepter. En attendant, exportez régulièrement."
      );
    }
  };

  const old = !backup || now - new Date(backup).getTime() > MONTH;
  return (
    <div className="flex flex-wrap gap-x-2 text-xs text-gray-400">
      {backup !== undefined && (
        <button
          onClick={onExport}
          title="Dernier export du coffre entier, depuis cet appareil"
          className={`hover:underline ${old ? 'text-amber-400' : ''}`}
        >
          Export complet : {backup ? day(new Date(backup)) : 'jamais'}
        </button>
      )}
      {safe && <span title="Le navigateur n'effacera pas vos notes de lui-même">🛡️ protégé</span>}
      {safe === false && (
        <button
          onClick={protect}
          title="Demander au navigateur de ne pas effacer vos notes de lui-même"
          className="text-amber-400 hover:underline"
        >
          🛡️ Protéger
        </button>
      )}
    </div>
  );
}
