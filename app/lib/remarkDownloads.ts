import { visit } from 'unist-util-visit';
import type { Link, Root } from 'mdast';

type Named = { id?: number; name: string };

/** Fait télécharger, sous leur nom, les liens `file:ID` et `image:ID`. */
export function remarkDownloads({ images, files }: { images: Named[]; files: Named[] }) {
  return (tree: Root) => {
    visit(tree, 'link', (node: Link) => {
      const m = node.url.match(/^(image|file):(\d+)$/);
      if (!m) return;
      const item = (m[1] === 'image' ? images : files).find((i) => i.id === Number(m[2]));
      node.data = { ...node.data, hProperties: { download: item?.name || `${m[1]}-${m[2]}` } };
    });
  };
}
