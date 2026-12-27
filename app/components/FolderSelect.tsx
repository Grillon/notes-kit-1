import type { FolderFilter } from '../lib/organize';

/** Valeur de <option> pour « tous » ; aucun dossier réel ne commence ainsi. */
const ALL = '/tous';

type Props = {
  label: string;
  folders: string[];
  folder: FolderFilter;
  setFolder: (f: FolderFilter) => void;
  className: string;
};

export default function FolderSelect({ label, folders, folder, setFolder, className }: Props) {
  return (
    <select
      aria-label={label}
      value={folder ?? ALL}
      onChange={(e) => setFolder(e.target.value === ALL ? null : e.target.value)}
      className={className}
    >
      <option value={ALL}>📁 Tous</option>
      <option value="">Sans dossier</option>
      {folders.map((f) => (
        <option key={f} value={f}>{f}</option>
      ))}
    </select>
  );
}
