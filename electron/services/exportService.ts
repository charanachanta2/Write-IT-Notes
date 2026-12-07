import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import mammoth from 'mammoth';
import TurndownService from 'turndown';
import { docToMarkdown, type PmNode } from '../../src/lib/markdown';

const turndown = new TurndownService({ headingStyle: 'atx' });

const MAX_IMAGE_WIDTH = 600;
const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
  HeadingLevel.HEADING_6,
];
const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};
const THIN = { style: BorderStyle.SINGLE, size: 4, color: '999999' };

type Block = Paragraph | Table;
interface Ctx {
  /** List nesting depth. */
  level: number;
  /** Extra left indent, in twips. */
  indent: number;
  quote: boolean;
  /** Which numbered list instance (so each list restarts at 1). */
  instance: number;
}

/** Width and height of a PNG, JPEG or GIF without decoding it. */
export function imageSize(buf: Buffer): { width: number; height: number; type: 'png' | 'jpg' | 'gif' } | null {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), type: 'png' };
  }
  if (buf.length > 10 && buf.toString('ascii', 0, 3) === 'GIF') {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8), type: 'gif' };
  }
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7), type: 'jpg' };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return { width: 4, height: 3, type: 'jpg' };
  }
  return null;
}

function inlineRuns(nodes: PmNode[] | undefined, bold = false): Array<TextRun | ExternalHyperlink> {
  const out: Array<TextRun | ExternalHyperlink> = [];
  for (const n of nodes ?? []) {
    if (n.type === 'hardBreak') {
      out.push(new TextRun({ break: 1 }));
      continue;
    }
    if (typeof n.text !== 'string') continue;
    const marks = new Map((n.marks ?? []).map((m) => [m.type, m.attrs ?? {}]));
    const link = marks.get('link');
    const run = new TextRun({
      text: n.text,
      bold: bold || marks.has('bold'),
      italics: marks.has('italic'),
      underline: marks.has('underline') || link ? {} : undefined,
      strike: marks.has('strike'),
      font: marks.has('code') ? 'Consolas' : undefined,
      highlight: marks.has('highlight') ? 'yellow' : undefined,
      color: link ? '0563C1' : undefined,
    });
    out.push(link?.href ? new ExternalHyperlink({ link: String(link.href), children: [run] }) : run);
  }
  return out;
}

const chartTable = (attrs: Record<string, any>): Table => {
  const labels: string[] = attrs.labels ?? [];
  const series: Array<{ name: string; values: number[] }> = attrs.series ?? [];
  const header = ['', ...series.map((s) => s.name)];
  const rows = [header, ...labels.map((l, i) => [l, ...series.map((s) => String(s.values?.[i] ?? ''))])];
  return simpleTable(rows);
};

function simpleTable(rows: string[][]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      (cells, ri) =>
        new TableRow({
          children: cells.map(
            (text) =>
              new TableCell({
                borders: { top: THIN, bottom: THIN, left: THIN, right: THIN },
                shading: ri === 0 ? { type: ShadingType.CLEAR, fill: 'EEEEEE', color: 'auto' } : undefined,
                children: [new Paragraph({ children: [new TextRun({ text, bold: ri === 0 })] })],
              })
          ),
        })
    ),
  });
}

let numberedInstances = 0;

function blocksToDocx(nodes: PmNode[] | undefined, ctx: Ctx): Block[] {
  const out: Block[] = [];
  const base = (extra: Record<string, unknown> = {}) => ({
    indent: ctx.indent ? { left: ctx.indent } : undefined,
    border: ctx.quote ? { left: { style: BorderStyle.SINGLE, size: 12, color: '999999', space: 8 } } : undefined,
    ...extra,
  });

  for (const node of nodes ?? []) {
    switch (node.type) {
      case 'paragraph':
        out.push(
          new Paragraph({
            children: inlineRuns(node.content),
            alignment: node.attrs?.textAlign ? ALIGN[String(node.attrs.textAlign)] : undefined,
            ...base(),
          })
        );
        break;
      case 'heading':
        out.push(
          new Paragraph({
            heading: HEADINGS[Math.min(5, Math.max(0, Number(node.attrs?.level || 1) - 1))],
            children: inlineRuns(node.content, true),
            alignment: node.attrs?.textAlign ? ALIGN[String(node.attrs.textAlign)] : undefined,
            ...base(),
          })
        );
        break;
      case 'bulletList':
      case 'orderedList':
      case 'taskList': {
        const instance = node.type === 'orderedList' ? ++numberedInstances : ctx.instance;
        for (const item of node.content ?? []) {
          const [first, ...rest] = item.content ?? [];
          const inner: Ctx = { ...ctx, level: ctx.level + 1, instance };
          const text = first?.type === 'paragraph' ? first.content : undefined;
          const left = ctx.indent + 360 * (ctx.level + 1);
          if (node.type === 'taskList') {
            const box = item.attrs?.checked ? '☑ ' : '☐ ';
            out.push(
              new Paragraph({
                children: [new TextRun(box), ...inlineRuns(text)],
                indent: { left, hanging: 280 },
              })
            );
          } else if (node.type === 'orderedList') {
            out.push(
              new Paragraph({
                children: inlineRuns(text),
                numbering: { reference: 'ordered', level: Math.min(ctx.level, 5), instance },
                indent: ctx.indent ? { left: ctx.indent + 360 * (ctx.level + 1), hanging: 360 } : undefined,
              })
            );
          } else {
            out.push(
              new Paragraph({
                children: inlineRuns(text),
                bullet: { level: Math.min(ctx.level, 5) },
                indent: ctx.indent ? { left: ctx.indent + 360 * (ctx.level + 1), hanging: 360 } : undefined,
              })
            );
          }
          out.push(
            ...blocksToDocx(first && first.type !== 'paragraph' ? [first, ...rest] : rest, {
              ...inner,
              indent: ctx.indent + 360 * (ctx.level + 1),
            })
          );
        }
        break;
      }
      case 'blockquote':
        out.push(...blocksToDocx(node.content, { ...ctx, indent: ctx.indent + 480, quote: true }));
        break;
      case 'codeBlock': {
        const code = (node.content ?? []).map((c) => c.text ?? '').join('');
        for (const line of code.split('\n')) {
          out.push(
            new Paragraph({
              children: [new TextRun({ text: line, font: 'Consolas', size: 20 })],
              shading: { type: ShadingType.CLEAR, fill: 'F3F3F3', color: 'auto' },
              ...base(),
            })
          );
        }
        break;
      }
      case 'horizontalRule':
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: '999999', space: 1 } } }));
        break;
      case 'table':
        out.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: (node.content ?? []).map(
              (row) =>
                new TableRow({
                  children: (row.content ?? []).map((cell) => {
                    const header = cell.type === 'tableHeader';
                    const kids = blocksToDocx(cell.content, { level: 0, indent: 0, quote: false, instance: 0 });
                    return new TableCell({
                      borders: { top: THIN, bottom: THIN, left: THIN, right: THIN },
                      shading: header ? { type: ShadingType.CLEAR, fill: 'EEEEEE', color: 'auto' } : undefined,
                      columnSpan: Number(cell.attrs?.colspan) > 1 ? Number(cell.attrs?.colspan) : undefined,
                      children: (kids.length ? kids : [new Paragraph('')]).filter((k): k is Paragraph => k instanceof Paragraph),
                    });
                  }),
                })
            ),
          })
        );
        out.push(new Paragraph(''));
        break;
      case 'image': {
        const src = String(node.attrs?.src ?? '');
        const alt = String(node.attrs?.alt ?? '');
        const m = /^data:image\/[\w+.-]+;base64,(.+)$/s.exec(src);
        const buf = m ? Buffer.from(m[1], 'base64') : null;
        const size = buf ? imageSize(buf) : null;
        if (buf && size) {
          const wanted = Number(node.attrs?.width) || size.width;
          const width = Math.min(MAX_IMAGE_WIDTH, wanted, size.width || MAX_IMAGE_WIDTH);
          const height = Math.round(width * (size.height / (size.width || 1)));
          out.push(
            new Paragraph({
              children: [new ImageRun({ data: buf, transformation: { width, height }, altText: { name: alt || 'image', description: alt, title: alt } })],
              ...base(),
            })
          );
        } else {
          out.push(new Paragraph({ children: [new TextRun({ text: `[Image${alt ? `: ${alt}` : ''}]`, italics: true })] }));
        }
        break;
      }
      case 'chart': {
        const a = node.attrs ?? {};
        out.push(new Paragraph({ children: [new TextRun({ text: String(a.title || 'Chart'), bold: true })] }));
        out.push(chartTable(a));
        out.push(new Paragraph(''));
        break;
      }
      default:
        if (node.content) out.push(...blocksToDocx(node.content, ctx));
    }
  }
  return out;
}

const dataUrlExt: Record<string, string> = { png: 'png', jpeg: 'jpg', jpg: 'jpg', gif: 'gif', webp: 'webp', 'svg+xml': 'svg' };

export class ExportService {
  async exportToDocx(
    title: string,
    plainText: string,
    filePath: string,
    json?: Record<string, unknown>
  ): Promise<void> {
    const ctx: Ctx = { level: 0, indent: 0, quote: false, instance: 0 };
    const body: Block[] = json
      ? blocksToDocx((json as PmNode).content, ctx)
      : plainText.split(/\r?\n/).map((line) => new Paragraph({ children: [new TextRun(line)] }));

    const doc = new Document({
      numbering: {
        config: [
          {
            reference: 'ordered',
            levels: Array.from({ length: 6 }, (_, level) => ({
              level,
              format: level % 2 ? LevelFormat.LOWER_LETTER : LevelFormat.DECIMAL,
              text: `%${level + 1}.`,
              alignment: AlignmentType.START,
              style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 } } },
            })),
          },
        ],
      },
      sections: [
        {
          properties: {},
          children: [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: title, bold: true })] }), ...body],
        },
      ],
    });

    fs.writeFileSync(filePath, await Packer.toBuffer(doc));
  }

  async exportToPdf(win: BrowserWindow, filePath: string): Promise<void> {
    const pdfBuffer = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
    fs.writeFileSync(filePath, pdfBuffer);
  }

  /** Markdown with images saved next to the file (`<name>-images/`) instead of inlined. */
  exportToMarkdown(htmlContent: string, filePath: string, json?: Record<string, unknown>): void {
    if (!json) {
      fs.writeFileSync(filePath, turndown.turndown(htmlContent), 'utf-8');
      return;
    }
    const stem = path.basename(filePath).replace(/\.[^.]+$/, '');
    const dirName = `${stem}-images`;
    const dir = path.join(path.dirname(filePath), dirName);
    const md = docToMarkdown(json, {
      imageSrc: (src, _alt, index) => {
        const m = /^data:image\/([\w+.-]+);base64,(.+)$/s.exec(src);
        if (!m) return src === 'image' ? 'image' : src;
        fs.mkdirSync(dir, { recursive: true });
        const name = `image-${index + 1}.${dataUrlExt[m[1]] ?? 'png'}`;
        fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
        return `${encodeURI(dirName)}/${name}`;
      },
    });
    fs.writeFileSync(filePath, md, 'utf-8');
  }

  exportToTxt(plainText: string, filePath: string): void {
    fs.writeFileSync(filePath, plainText, 'utf-8');
  }

  async importFile(filePath: string): Promise<{ title: string; html: string; plainText: string }> {
    const ext = filePath.split('.').pop()?.toLowerCase();
    const baseName = filePath.split(/[/\\]/).pop()?.replace(/\.[^.]+$/, '') || 'Imported Document';

    if (ext === 'docx') {
      const result = await mammoth.convertToHtml({ path: filePath });
      const textResult = await mammoth.extractRawText({ path: filePath });
      return { title: baseName, html: result.value, plainText: textResult.value };
    }

    const raw = fs.readFileSync(filePath, 'utf-8');
    const html = raw
      .split(/\r?\n/)
      .map((line) => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;') || '<br/>'}</p>`)
      .join('');
    return { title: baseName, html, plainText: raw };
  }
}
