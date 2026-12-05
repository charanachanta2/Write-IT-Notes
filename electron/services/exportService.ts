import { Document, Packer, Paragraph, TextRun } from 'docx';
import { BrowserWindow } from 'electron';
import fs from 'node:fs';
import mammoth from 'mammoth';
import TurndownService from 'turndown';

const turndown = new TurndownService({ headingStyle: 'atx' });

export class ExportService {
  async exportToDocx(title: string, plainText: string, filePath: string): Promise<void> {
    const paragraphs = plainText.split(/\r?\n/).map(
      (line) =>
        new Paragraph({
          children: [new TextRun(line)],
        })
    );

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: [
            new Paragraph({ children: [new TextRun({ text: title, bold: true, size: 32 })] }),
            ...paragraphs,
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    fs.writeFileSync(filePath, buffer);
  }

  async exportToPdf(win: BrowserWindow, filePath: string): Promise<void> {
    const pdfBuffer = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
    });
    fs.writeFileSync(filePath, pdfBuffer);
  }

  exportToMarkdown(htmlContent: string, filePath: string): void {
    const md = turndown.turndown(htmlContent);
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
      .map((line) => `<p>${line || '<br/>'}</p>`)
      .join('');
    return { title: baseName, html, plainText: raw };
  }
}
