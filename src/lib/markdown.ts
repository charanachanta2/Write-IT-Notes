/**
 * Markdown <-> Tiptap JSON, plus a plain-text view of a document.
 * Pure TypeScript with no Node or DOM imports, so the Electron main process and the
 * renderer share it. Node shapes match the editor: paragraph, heading, bulletList,
 * orderedList, taskList, listItem, taskItem, blockquote, codeBlock, horizontalRule,
 * table(+Row/Header/Cell), image, chart.
 */

export interface PmNode {
  type?: string;
  text?: string;
  attrs?: Record<string, any>;
  marks?: Array<{ type: string; attrs?: Record<string, any> }>;
  content?: PmNode[];
  [key: string]: unknown;
}

export interface MarkdownOptions {
  /** Where an image points in the output. Without it a harmless `image` placeholder is used. */
  imageSrc?: (src: string, alt: string, index: number) => string;
}

const RICH_TYPES = new Set(['table', 'image', 'chart', 'taskList']);

/** Does this document hold anything a plain `getText()` would lose? */
export function hasRichNodes(node: PmNode | undefined | null): boolean {
  if (!node) return false;
  if (node.type && RICH_TYPES.has(node.type)) return true;
  return (node.content ?? []).some(hasRichNodes);
}

/* ───────────────────────── Document -> Markdown ───────────────────────── */

const escapeCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function inlineToMarkdown(nodes: PmNode[] | undefined): string {
  let out = '';
  for (const n of nodes ?? []) {
    if (n.type === 'hardBreak') {
      out += '  \n';
      continue;
    }
    if (typeof n.text !== 'string') continue;
    let t = n.text;
    const marks = (n.marks ?? []).map((m) => m.type);
    if (marks.includes('code')) {
      t = `\`${t}\``;
    } else {
      if (marks.includes('bold')) t = `**${t}**`;
      if (marks.includes('italic')) t = `*${t}*`;
      if (marks.includes('strike')) t = `~~${t}~~`;
    }
    const link = (n.marks ?? []).find((m) => m.type === 'link');
    if (link?.attrs?.href) t = `[${t}](${link.attrs.href})`;
    out += t;
  }
  return out;
}

function chartRows(attrs: Record<string, any>): string[][] {
  const labels: string[] = Array.isArray(attrs.labels) ? attrs.labels.map(String) : [];
  const series: Array<{ name: string; values: number[] }> = Array.isArray(attrs.series) ? attrs.series : [];
  const rows: string[][] = [['', ...series.map((s) => String(s.name ?? ''))]];
  labels.forEach((label, i) => rows.push([label, ...series.map((s) => String(s.values?.[i] ?? ''))]));
  return rows;
}

function rowsToTable(rows: string[][]): string {
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => Array.from({ length: width }, (_, i) => escapeCell(r[i] ?? ''));
  const line = (r: string[]) => `| ${pad(r).join(' | ')} |`;
  return [line(rows[0]), `| ${Array(width).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n');
}

function cellText(cell: PmNode): string {
  return (cell.content ?? [])
    .map((b) => inlineToMarkdown(b.content))
    .filter(Boolean)
    .join(' ');
}

export function docToMarkdown(doc: PmNode | Record<string, unknown>, opts: MarkdownOptions = {}): string {
  let imageIndex = 0;

  const blocks = (nodes: PmNode[] | undefined): string =>
    (nodes ?? [])
      .map(block)
      .filter((s) => s !== '')
      .join('\n\n');

  const list = (node: PmNode, indent: string): string => {
    const ordered = node.type === 'orderedList';
    const task = node.type === 'taskList';
    return (node.content ?? [])
      .map((item, i) => {
        const marker = task ? `- [${item.attrs?.checked ? 'x' : ' '}] ` : ordered ? `${i + 1}. ` : '- ';
        const pad = indent + ' '.repeat(marker.length);
        const parts = (item.content ?? []).map((child) => {
          if (child.type === 'bulletList' || child.type === 'orderedList' || child.type === 'taskList') {
            return list(child, pad);
          }
          return block(child);
        });
        const [first = '', ...rest] = parts;
        const firstLines = first.split('\n');
        const head = `${indent}${marker}${firstLines[0]}`;
        const tail = firstLines.slice(1).map((l) => `${pad}${l}`);
        const more = rest.map((r) => (r.startsWith(pad) ? r : r.split('\n').map((l) => `${pad}${l}`).join('\n')));
        return [head, ...tail, ...more].join('\n');
      })
      .join('\n');
  };

  function block(node: PmNode): string {
    switch (node.type) {
      case 'paragraph':
        return inlineToMarkdown(node.content);
      case 'heading':
        return `${'#'.repeat(Math.min(6, Math.max(1, Number(node.attrs?.level) || 1)))} ${inlineToMarkdown(node.content)}`;
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return list(node, '');
      case 'blockquote':
        return blocks(node.content)
          .split('\n')
          .map((l) => `> ${l}`.trimEnd())
          .join('\n');
      case 'codeBlock':
        return `\`\`\`${node.attrs?.language ?? ''}\n${(node.content ?? []).map((c) => c.text ?? '').join('')}\n\`\`\``;
      case 'horizontalRule':
        return '---';
      case 'table':
        return rowsToTable(
          (node.content ?? []).map((row) => (row.content ?? []).map((cell) => cellText(cell)))
        );
      case 'image': {
        const alt = String(node.attrs?.alt ?? '');
        const src = String(node.attrs?.src ?? '');
        const out = opts.imageSrc ? opts.imageSrc(src, alt, imageIndex) : 'image';
        imageIndex += 1;
        return `![${alt}](${out})`;
      }
      case 'chart': {
        const a = node.attrs ?? {};
        const title = a.title ? `**${a.title}** (${a.chartType ?? 'chart'} chart)` : `(${a.chartType ?? 'chart'} chart)`;
        return `${title}\n\n${rowsToTable(chartRows(a))}`;
      }
      default:
        return node.content ? blocks(node.content) : inlineToMarkdown([node]);
    }
  }

  return blocks((doc as PmNode).content);
}

/* ───────────────────────── Document -> plain text ───────────────────────── */

function inlineText(nodes: PmNode[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === 'hardBreak' ? '\n' : n.text ?? '')).join('');
}

export function docToPlainText(doc: PmNode | Record<string, unknown>): string {
  const lines: string[] = [];

  const walk = (node: PmNode, prefix = '') => {
    switch (node.type) {
      case 'paragraph':
      case 'heading':
        lines.push(prefix + inlineText(node.content));
        break;
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        (node.content ?? []).forEach((item, i) => {
          const marker =
            node.type === 'taskList' ? (item.attrs?.checked ? '[x] ' : '[ ] ') : node.type === 'orderedList' ? `${i + 1}. ` : '- ';
          let first = true;
          for (const child of item.content ?? []) {
            walk(child, first ? prefix + marker : prefix + '  ');
            first = false;
          }
        });
        break;
      case 'table':
        for (const row of node.content ?? []) {
          lines.push(prefix + (row.content ?? []).map((cell) => cellText(cell).replace(/\*\*|~~/g, '')).join(' | '));
        }
        break;
      case 'image':
        lines.push(`${prefix}[Image${node.attrs?.alt ? `: ${node.attrs.alt}` : ''}]`);
        break;
      case 'chart': {
        const a = node.attrs ?? {};
        const labels: string[] = a.labels ?? [];
        const series: Array<{ name: string; values: number[] }> = a.series ?? [];
        const data = labels
          .map((l, i) => `${l}: ${series.map((s) => `${series.length > 1 ? `${s.name}=` : ''}${s.values?.[i] ?? ''}`).join(', ')}`)
          .join('; ');
        lines.push(`${prefix}[Chart: ${a.title || a.chartType || 'chart'}] ${data}`.trimEnd());
        break;
      }
      case 'horizontalRule':
        lines.push('---');
        break;
      case 'codeBlock':
        lines.push(prefix + inlineText(node.content));
        break;
      default:
        (node.content ?? []).forEach((c) => walk(c, prefix));
    }
  };

  ((doc as PmNode).content ?? []).forEach((n) => walk(n));
  return lines.join('\n');
}

/* ───────────────────────── Markdown -> Document ───────────────────────── */

type Mark = { type: string; attrs?: Record<string, any> };

const INLINE_RE = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*|__[^_\n]+?__)|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*|_[^_\s][^_\n]*?_)|(\[[^\]\n]+\]\([^)\s]+\))/;

function parseInline(text: string, marks: Mark[] = []): PmNode[] {
  const out: PmNode[] = [];
  const push = (t: string, m: Mark[]) => {
    if (!t) return;
    out.push(m.length ? { type: 'text', text: t, marks: m } : { type: 'text', text: t });
  };
  let rest = text;
  while (rest) {
    const match = INLINE_RE.exec(rest);
    if (!match) {
      push(rest, marks);
      break;
    }
    push(rest.slice(0, match.index), marks);
    const token = match[0];
    if (match[1]) push(token.slice(1, -1), [...marks, { type: 'code' }]);
    else if (match[2]) out.push(...parseInline(token.slice(2, -2), [...marks, { type: 'bold' }]));
    else if (match[3]) out.push(...parseInline(token.slice(2, -2), [...marks, { type: 'strike' }]));
    else if (match[4]) out.push(...parseInline(token.slice(1, -1), [...marks, { type: 'italic' }]));
    else {
      const m = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)!;
      out.push(...parseInline(m[1], [...marks, { type: 'link', attrs: { href: m[2] } }]));
    }
    rest = rest.slice(match.index + token.length);
  }
  return out;
}

const paragraph = (text: string): PmNode => {
  const parts = text.split('\n');
  const content: PmNode[] = [];
  parts.forEach((line, i) => {
    if (i > 0) content.push({ type: 'hardBreak' });
    content.push(...parseInline(line.trim()));
  });
  return content.length ? { type: 'paragraph', content } : { type: 'paragraph' };
};

const FENCE = /^\s*```(\w*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

const splitRow = (line: string): string[] => {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
};

interface ListLine {
  indent: number;
  ordered: boolean;
  task: boolean;
  checked: boolean;
  text: string;
}

function buildList(items: ListLine[], start: number): [PmNode, number] {
  const base = items[start].indent;
  const kind = items[start].task ? 'task' : items[start].ordered ? 'ordered' : 'bullet';
  const kindOf = (l: ListLine) => (l.task ? 'task' : l.ordered ? 'ordered' : 'bullet');
  const children: PmNode[] = [];
  let i = start;
  while (i < items.length && items[i].indent >= base) {
    if (items[i].indent === base && kindOf(items[i]) !== kind) break;
    const it = items[i];
    const item: PmNode = {
      type: it.task ? 'taskItem' : 'listItem',
      ...(it.task ? { attrs: { checked: it.checked } } : {}),
      content: [paragraph(it.text)],
    };
    i += 1;
    while (i < items.length && items[i].indent > base) {
      const [nested, next] = buildList(items, i);
      item.content!.push(nested);
      i = next;
    }
    children.push(item);
  }
  const type = kind === 'task' ? 'taskList' : kind === 'ordered' ? 'orderedList' : 'bulletList';
  return [{ type, content: children }, i];
}

function parseBlocks(lines: string[]): PmNode[] {
  const out: PmNode[] = [];
  let i = 0;
  const startsBlock = (l: string, next?: string) =>
    FENCE.test(l) || HEADING.test(l) || HR.test(l) || LIST.test(l) || /^\s*>/.test(l) || IMAGE_LINE.test(l) ||
    (l.includes('|') && next !== undefined && TABLE_SEP.test(next));

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      i += 1;
      out.push({
        type: 'codeBlock',
        ...(fence[1] ? { attrs: { language: fence[1] } } : {}),
        content: code.length ? [{ type: 'text', text: code.join('\n') }] : [],
      });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      const content = parseInline(heading[2]);
      out.push({ type: 'heading', attrs: { level: heading[1].length }, ...(content.length ? { content } : {}) });
      i += 1;
      continue;
    }

    if (HR.test(line) && !LIST.test(line)) {
      out.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    const img = IMAGE_LINE.exec(line);
    if (img) {
      out.push({ type: 'image', attrs: { src: img[2], alt: img[1], title: null, width: null } });
      i += 1;
      continue;
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1])) {
      const rows: string[][] = [splitRow(line)];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) rows.push(splitRow(lines[i++]));
      const width = Math.max(...rows.map((r) => r.length));
      out.push({
        type: 'table',
        content: rows.map((r, ri) => ({
          type: 'tableRow',
          content: Array.from({ length: width }, (_, ci) => ({
            type: ri === 0 ? 'tableHeader' : 'tableCell',
            attrs: { colspan: 1, rowspan: 1, colwidth: null },
            content: [paragraph(r[ci] ?? '')],
          })),
        })),
      });
      continue;
    }

    if (/^\s*>/.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''));
      const inner = parseBlocks(quoted);
      out.push({ type: 'blockquote', content: inner.length ? inner : [{ type: 'paragraph' }] });
      continue;
    }

    if (LIST.test(line)) {
      const items: ListLine[] = [];
      while (i < lines.length) {
        const m = LIST.exec(lines[i]);
        if (m) {
          const task = /^\[([ xX])\]\s+/.exec(m[3]);
          items.push({
            indent: m[1].replace(/\t/g, '    ').length,
            ordered: /\d/.test(m[2]),
            task: Boolean(task),
            checked: task ? task[1].toLowerCase() === 'x' : false,
            text: task ? m[3].slice(task[0].length) : m[3],
          });
          i += 1;
        } else if (lines[i].trim() && /^\s+\S/.test(lines[i]) && items.length) {
          items[items.length - 1].text += `\n${lines[i].trim()}`; // wrapped item text
          i += 1;
        } else break;
      }
      let at = 0;
      while (at < items.length) {
        const [node, next] = buildList(items, at);
        out.push(node);
        at = next;
      }
      continue;
    }

    const para: string[] = [line];
    i += 1;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1])) para.push(lines[i++]);
    out.push(paragraph(para.join('\n')));
  }
  return out;
}

export function markdownToDoc(md: string): Record<string, unknown> {
  const content = parseBlocks(md.replace(/\r\n?/g, '\n').split('\n'));
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}
