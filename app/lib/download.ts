/** Propose le téléchargement d'un contenu, puis libère sa mémoire. */
export function download(content: string, type: string, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  // Laisse au navigateur le temps de lire le fichier.
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
