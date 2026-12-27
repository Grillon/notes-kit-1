import { visit } from 'unist-util-visit';

type Element = {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: Element[];
  position?: { start: { line: number } };
};

/** Rend cliquables les cases des lignes données et y inscrit leur ligne (data-line). */
export function rehypeSteps({ lines }: { lines: Set<number> }) {
  return (tree: Element) => {
    visit(tree as never, 'element', (li: Element) => {
      const line = li.position?.start.line;
      if (li.tagName !== 'li' || !line || !lines.has(line)) return;
      // Dans une liste aérée, la case est dans un paragraphe.
      const first = [...(li.children ?? [])].find((c) => c.type === 'element');
      const box = first?.tagName === 'p' ? first.children?.find((c) => c.tagName === 'input') : first;
      if (box?.tagName !== 'input') return;
      const { checked } = box.properties!;
      box.properties = {
        type: 'checkbox',
        checked: !!checked,
        readOnly: true,
        dataLine: String(line),
        ariaLabel: checked ? 'Remettre à faire' : 'Marquer comme effectuée',
        className: ['cursor-pointer'],
      };
    });
  };
}
