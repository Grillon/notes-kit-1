import { codeRows } from './markdown-utils';

/** Texte de remplacement de [from, to[, puis sélection à poser. */
export type Edit = { from: number; to: number; text: string; start: number; end: number };

const INLINE = {
  bold: { mark: '**', sample: 'texte gras' },
  italic: { mark: '*', sample: 'italique' },
  strike: { mark: '~~', sample: 'texte barré' },
  code: { mark: '`', sample: 'code' },
} as const;

const LINES = {
  h1: '# ',
  h2: '## ',
  h3: '### ',
  bullet: '- ',
  number: '1. ',
  task: '- [ ] ',
  quote: '> ',
} as const;

const BLOCKS = {
  codeblock: { text: '```\ncode\n```', select: [4, 8] },
  table: { text: '| Col1 | Col2 |\n|------|------|\n| A | B |', select: [2, 6] },
  rule: { text: '---\n', select: [4, 4] },
} as const;

export type Format = keyof typeof INLINE | keyof typeof LINES | keyof typeof BLOCKS | 'link';

/** Début de ligne déjà mis en forme : titre, liste, case ou citation. */
const LINE_MARK = /^(#{1,6} |- \[[ xX]\] |[-*+] |\d+\. |> )/;

/** Applique un format à la sélection, ou l'enlève s'il y est déjà. */
export function applyFormat(value: string, start: number, end: number, format: Format): Edit {
  if (format in INLINE) return inline(value, start, end, INLINE[format as keyof typeof INLINE]);
  if (format in LINES) return lines(value, start, end, format as keyof typeof LINES);
  if (format === 'link') {
    const label = value.slice(start, end) || 'texte du lien';
    const from = start + label.length + 3;
    // L'adresse est sélectionnée : il n'y a plus qu'à la coller.
    return { from: start, to: end, text: `[${label}](https://)`, start: from, end: from + 8 };
  }
  const { text, select } = BLOCKS[format as keyof typeof BLOCKS];
  const selected = value.slice(start, end);
  const body = format === 'codeblock' && selected ? `\`\`\`\n${selected}\n\`\`\`` : text;
  const edit = insertBlock(value, start, end, body);
  const at = edit.start - body.length;
  const range = body === text ? select : [4, 4 + selected.length];
  return { ...edit, start: at + range[0], end: at + range[1] };
}

function inline(value: string, start: number, end: number, { mark, sample }: { mark: string; sample: string }): Edit {
  const n = mark.length;
  const char = mark[0];
  const around =
    value.slice(start - n, start) === mark &&
    value.slice(end, end + n) === mark &&
    // « * » au bord de « ** » n'est pas de l'italique.
    (n > 1 || (value[start - 2] !== char && value[end + 1] !== char));
  const selected = value.slice(start, end);
  if (start >= n && around) {
    return { from: start - n, to: end + n, text: selected, start: start - n, end: end - n };
  }
  // Les espaces restent dehors, sinon Markdown ignore les marques.
  const core = selected.trim();
  const lead = core ? selected.indexOf(core) : 0;
  const text = core || sample;
  const from = start + lead;
  return {
    from,
    to: core ? from + core.length : end,
    text: mark + text + mark,
    start: from + n,
    end: from + n + text.length,
  };
}

function lines(value: string, start: number, end: number, format: keyof typeof LINES): Edit {
  const from = value.lastIndexOf('\n', start - 1) + 1;
  // Une sélection qui finit au début d'une ligne ne comprend pas cette ligne.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const next = value.indexOf('\n', last);
  const to = next === -1 ? value.length : next;
  const rows = value.slice(from, to).split('\n');
  const has = (row: string) =>
    format === 'number' ? /^\d+\. /.test(row) : row.match(LINE_MARK)?.[0].replace(/[xX]/, ' ') === LINES[format];
  const filled = rows.filter((r) => r.trim());
  const remove = filled.length > 0 && filled.every(has);
  let count = 0;
  const text = rows
    .map((row) => {
      if (!row.trim() && rows.length > 1) return row;
      const bare = row.replace(LINE_MARK, '');
      if (remove) return bare;
      return (format === 'number' ? `${++count}. ` : LINES[format]) + bare;
    })
    .join('\n');
  const single = rows.length === 1;
  return { from, to, text, start: single ? from + text.length : from, end: from + text.length };
}

/** Insère un bloc séparé du texte voisin par une ligne vide. */
export function insertBlock(value: string, start: number, end: number, block: string): Edit {
  const before = value.slice(0, start);
  const after = value.slice(end);
  const lead = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
  const trail = !after || after.startsWith('\n') ? '' : '\n\n';
  const caret = start + lead.length + block.length;
  return { from: start, to: end, text: lead + block + trail, start: caret, end: caret };
}

/** Insère un mot (tag, lien), détaché du mot qui précède et de celui qui suit. */
export function insertWord(value: string, start: number, end: number, word: string): Edit {
  const lead = start > 0 && !/\s|\(/.test(value[start - 1]) ? ' ' : '';
  const trail = end < value.length && !/[\s.,;:!?)]/.test(value[end]) ? ' ' : '';
  const caret = start + lead.length + word.length;
  return { from: start, to: end, text: lead + word + trail, start: caret, end: caret };
}

/** Écrit un tag : #idée, ou #'tag composé' s'il contient autre chose que des lettres. */
export function tagSyntax(input: string): string {
  const tag = input.trim().replace(/^#/, '').replace(/'/g, '’').replace(/\s+/g, ' ').trim();
  if (!tag) return '';
  return /^[\p{L}\p{M}\p{N}_]+$/u.test(tag) ? `#${tag}` : `#'${tag}'`;
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|(\s*:?-+:?\s*\|)+\s*$/;
const LIST_ROW = /^(\s*(?:> ?)*)([-*+]|\d+[.)])(\s+)(\[[ xX]\](?:\s+|$))?(.*)$/;
const QUOTE_ROW = /^(\s*(?:> ?)+)(.*)$/;

/**
 * Touche Entrée : poursuit la liste, la citation ou le tableau de la ligne.
 * Sur une ligne encore vide, en sort. null : simple retour à la ligne.
 */
export function continueLine(value: string, caret: number): Edit | null {
  const from = value.lastIndexOf('\n', caret - 1) + 1;
  const rows = value.split('\n');
  const i = value.slice(0, from).split('\n').length - 1;
  const row = rows[i];
  const to = from + row.length;
  const column = caret - from;
  if (column === 0 || codeRows(rows)[i]) return null;

  if (TABLE_ROW.test(row)) {
    const above = i > 0 && TABLE_ROW.test(rows[i - 1]);
    const cells = row.trim().replace(/\\\|/g, '').split('|').slice(1, -1);
    const blank = cells.every((c) => !c.trim());
    if (blank && !above) return null;
    // La ligne vide laissée derrière sépare le tableau du texte qui suit.
    if (blank) return { from, to, text: '\n', start: from + 1, end: from + 1 };
    const next = rows[i + 1] ?? '';
    const header = TABLE_RULE.test(next);
    const alone = !above && !TABLE_ROW.test(next) && !TABLE_RULE.test(row);
    const at = header ? to + 1 + next.length : to;
    const lead = alone ? `\n|${' --- |'.repeat(cells.length)}\n` : '\n';
    const start = at + lead.length + 2;
    return { from: at, to: at, text: `${lead}|${'  |'.repeat(cells.length)}`, start, end: start };
  }

  const list = row.match(LIST_ROW);
  const quote = list ? null : row.match(QUOTE_ROW);
  if (!list && !quote) return null;
  const lead = (list ?? quote)![1];
  const content = list ? list[5] : quote![2];
  if (!content.trim()) {
    // Une liste citée s'arrête, la citation continue.
    const text = list && lead.includes('>') ? lead : '';
    return { from, to, text, start: from + text.length, end: from + text.length };
  }
  if (column < row.length - content.length) return null; // dans la marque
  let mark = '';
  if (list) {
    const number = parseInt(list[2], 10);
    mark = (isNaN(number) ? list[2] : `${number + 1}${list[2].slice(-1)}`) + list[3];
    if (list[4]) mark += '[ ] ';
  }
  const text = `\n${lead}${mark}`;
  return { from: caret, to: caret, text, start: caret + text.length, end: caret + text.length };
}
