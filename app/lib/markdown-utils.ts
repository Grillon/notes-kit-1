// app/lib/markdown-utils.ts

/** Extrait les tags # ou #'tag composé' d’un texte */
export function extractTags(text: string): string[] {
  const regex = /#'([^']+)'|#([\p{L}\p{M}\p{N}_]+)/gu;
  const tags = new Set<string>();
  let match;
  while ((match = regex.exec(text)) !== null) {
    // « page#ancre » et « https://site/#ancre » ne sont pas des tags.
    if (/[\p{L}\p{N}_/&?=.-]$/u.test(text.slice(Math.max(0, match.index - 2), match.index))) continue;
    const tag = match[1] || match[2];
    if (tag) tags.add(tag.trim().toLowerCase());
  }
  return [...tags];
}

/** Forme d'un titre utilisée dans les liens : "Ma Note" → "ma-note" */
export const noteSlug = (title: string) => title.trim().toLowerCase().replace(/\s+/g, '-');

/** Transforme [[Titre]] → [Titre](note:titre), sauf dans le code */
export function renderMarkdown(text: string): string {
  return text.replace(/(```[\s\S]*?```|`[^`\n]*`)|\[\[(.+?)\]\]/g, (_, code, name) => {
    if (code) return code;
    // Un titre peut contenir des caractères qui couperaient le lien, comme « ) ».
    const target = encodeURIComponent(noteSlug(name)).replace(/[()]/g, (c) =>
      c === '(' ? '%28' : '%29'
    );
    return `[${name}](note:${target})`;
  });
}

/** Titre visé par un lien `note:`, ou null pour un autre lien */
export function noteLinkTarget(href: string | null | undefined): string | null {
  if (!href?.startsWith('note:')) return null;
  try {
    return decodeURIComponent(href.slice('note:'.length));
  } catch {
    return href.slice('note:'.length);
  }
}
