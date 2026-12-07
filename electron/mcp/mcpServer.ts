import crypto from 'node:crypto';
import http from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { WriteItDatabase } from '../db/database';
import type { McpUiEvent } from '../../src/types/api';
import { docToMarkdown, docToPlainText, hasRichNodes, markdownToDoc, type PmNode } from '../../src/lib/markdown';

const MAX_BODY_BYTES = 5 * 1024 * 1024;

/** Replace the first occurrence of `target` inside one text node. Keeps the formatting around it. */
function replaceInNodes(nodes: PmNode[] | undefined, target: string, replacement: string): boolean {
  if (!nodes) return false;
  for (const node of nodes) {
    if (typeof node.text === 'string' && node.text.includes(target)) {
      node.text = node.text.replace(target, () => replacement);
      return true;
    }
    if (replaceInNodes(node.content, target, replacement)) return true;
  }
  return false;
}

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export interface BridgeAuth {
  /** The account signed in to Write It right now, or null. */
  accountId(): string | null;
  /** Which account a caller's token belongs to (asks LocalGPT), or null if invalid. */
  accountOfCaller(token: string): Promise<string | null>;
  /** The local key Claude's connector uses. Works even when nobody is signed in. */
  claudeKey?(): string | null;
}

export type McpEventCallback = (event: McpUiEvent) => void;

/** What the editor window last reported (open document, selection, unsaved changes). */
export interface EditorContextReport {
  documentId: string | null;
  selection: string;
  unsaved: boolean;
}

const CONTEXT_TEXT_LIMIT = 8000;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
});

/** Single source of truth for the tools: the SDK handler, GET /tools and the stdio shim all use it. */
export const TOOL_DEFINITIONS = [
  {
    name: 'create_document',
    description: 'Create a new Write IT document. `text` may be Markdown (headings, lists, - [ ] checklists, tables).',
    inputSchema: obj(
      {
        title: { type: 'string' },
        text: { type: 'string', description: 'Markdown or plain text' },
        isDraft: { type: 'boolean' },
        folderId: { type: ['string', 'null'] },
      },
      ['title']
    ),
  },
  {
    name: 'list_documents',
    description: 'List available Write IT documents',
    inputSchema: obj({ query: { type: 'string' } }),
  },
  {
    name: 'open_document',
    description: 'Open a document in the Write IT editor UI',
    inputSchema: obj({ documentId: { type: 'string' } }, ['documentId']),
  },
  {
    name: 'read_document',
    description: 'Read a document: title, plain text and Markdown (tables, checklists, charts included)',
    inputSchema: obj({ documentId: { type: 'string' } }, ['documentId']),
  },
  {
    name: 'insert_content',
    description: 'Add Markdown or text at the end of a document (a restore point is saved first)',
    inputSchema: obj({ documentId: { type: 'string' }, text: { type: 'string' } }, ['documentId', 'text']),
  },
  {
    name: 'replace_content',
    description: 'Replace text in a document (a restore point is saved first)',
    inputSchema: obj(
      { documentId: { type: 'string' }, targetText: { type: 'string' }, replacementText: { type: 'string' } },
      ['documentId', 'targetText', 'replacementText']
    ),
  },
  {
    name: 'write_document',
    description:
      'Replace the whole body of a document with Markdown (a restore point is saved first). Images and charts in the old body are not kept.',
    inputSchema: obj(
      { documentId: { type: 'string' }, markdown: { type: 'string' }, title: { type: 'string' } },
      ['documentId', 'markdown']
    ),
  },
  {
    name: 'format_document',
    description: 'Update document formatting metadata',
    inputSchema: obj({ documentId: { type: 'string' }, title: { type: 'string' } }, ['documentId']),
  },
  {
    name: 'save_document',
    description: 'Create a manual revision checkpoint for a document',
    inputSchema: obj({ documentId: { type: 'string' } }, ['documentId']),
  },
  {
    name: 'get_context',
    description:
      'What is open in Write IT right now: the open document and its text, the selected text, and recent documents',
    inputSchema: obj({}),
  },
  {
    name: 'export_document',
    description: 'Return document content formatted as markdown or txt',
    inputSchema: obj({ documentId: { type: 'string' }, format: { type: 'string', enum: ['markdown', 'txt'] } }, [
      'documentId',
      'format',
    ]),
  },
  {
    name: 'delete_document',
    description: 'Delete a document (requires confirm: true)',
    inputSchema: obj({ documentId: { type: 'string' }, confirm: { type: 'boolean' } }, ['documentId', 'confirm']),
  },
  {
    name: 'list_folders',
    description: 'List folders',
    inputSchema: obj({}),
  },
  {
    name: 'create_folder',
    description: 'Create a folder',
    inputSchema: obj({ name: { type: 'string' }, parentId: { type: ['string', 'null'] } }, ['name']),
  },
  {
    name: 'delete_folder',
    description:
      'Delete a folder (requires confirm: true). Its documents move out to "no folder" unless deleteDocuments is true.',
    inputSchema: obj(
      { folderId: { type: 'string' }, confirm: { type: 'boolean' }, deleteDocuments: { type: 'boolean' } },
      ['folderId', 'confirm']
    ),
  },
  {
    name: 'move_document',
    description: 'Move a document into a folder (folderId null = no folder)',
    inputSchema: obj({ documentId: { type: 'string' }, folderId: { type: ['string', 'null'] } }, ['documentId']),
  },
] as const;

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Exposes Write IT's controlled document tools over MCP so LocalGPT, RYN-IDE and Claude
 * can read, draft, and edit documents safely.
 */
export class WriteItMcpServer {
  private server: Server;
  private httpServer: http.Server | null = null;
  private running = false;
  private lastError = '';

  constructor(
    private db: WriteItDatabase,
    private onUiEvent?: McpEventCallback,
    private getEditorContext?: () => EditorContextReport | null
  ) {
    this.server = new Server({ name: 'write-it-mcp', version: '2.1.0' }, { capabilities: { tools: {} } });
    this.registerHandlers();
  }

  private registerHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: TOOL_DEFINITIONS as unknown as Array<Record<string, unknown>>,
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args = {} } = request.params;
      const result = await this.executeTool(name, args as Record<string, unknown>);
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    });
  }

  private requireDoc(id: unknown) {
    const doc = this.db.getDocument(str(id));
    if (!doc) throw new Error('Document not found');
    return doc;
  }

  async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'create_document': {
        const title = str(args.title) || 'Untitled Document';
        const text = str(args.text);
        const content = text ? markdownToDoc(text) : { type: 'doc', content: [{ type: 'paragraph' }] };
        const folderId = args.folderId ? str(args.folderId) : null;
        if (folderId && !this.db.getFolder(folderId)) throw new Error('Folder not found');
        const doc = this.db.createDocument({
          title,
          content,
          plainText: docToPlainText(content),
          isDraft: Boolean(args.isDraft),
          folderId,
        });
        this.db.logActivity({
          documentId: doc.id,
          actor: 'mcp_client',
          action: 'create_document',
          summary: `Created "${doc.title}" via MCP`,
        });
        this.onUiEvent?.({ type: 'create_document', documentId: doc.id });
        return { id: doc.id, title: doc.title, updatedAt: doc.updatedAt };
      }

      case 'get_context': {
        const reported = this.getEditorContext?.() ?? null;
        const open = reported?.documentId ? this.db.getDocument(reported.documentId) : null;
        const clip = (text: string) =>
          text.length > CONTEXT_TEXT_LIMIT ? `${text.slice(0, CONTEXT_TEXT_LIMIT)}\n[…cut]` : text;
        return {
          openDocument: open
            ? {
                id: open.id,
                title: open.title,
                plainText: clip(open.plainText),
                markdown: clip(docToMarkdown(open.content)),
                unsaved: Boolean(reported?.unsaved),
                version: open.version,
              }
            : null,
          selection: reported?.selection ? { text: clip(reported.selection) } : null,
          recent: this.db
            .listDocuments()
            .slice(0, 8)
            .map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt })),
        };
      }

      case 'list_documents': {
        const docs = this.db.listDocuments({ query: args.query ? str(args.query) : undefined });
        return docs.map((d) => ({
          id: d.id,
          title: d.title,
          isDraft: d.isDraft,
          folderId: d.folderId,
          updatedAt: d.updatedAt,
          version: d.version,
        }));
      }

      case 'open_document': {
        const doc = this.requireDoc(args.documentId);
        this.onUiEvent?.({ type: 'open_document', documentId: doc.id });
        return { opened: true, id: doc.id, title: doc.title };
      }

      case 'read_document': {
        const doc = this.requireDoc(args.documentId);
        return {
          id: doc.id,
          title: doc.title,
          folderId: doc.folderId,
          plainText: doc.plainText,
          markdown: docToMarkdown(doc.content),
          version: doc.version,
          updatedAt: doc.updatedAt,
        };
      }

      case 'insert_content': {
        const doc = this.requireDoc(args.documentId);
        const text = str(args.text);
        if (!text.trim()) throw new Error('There is no text to insert.');

        // Keep the version from before the change so the user can restore it from History.
        this.db.updateDocument(doc.id, { revisionSource: 'manual' });

        const content = JSON.parse(JSON.stringify(doc.content)) as PmNode;
        if (!Array.isArray(content.content)) content.content = [];
        // Drop a single empty starting paragraph so the new text doesn't follow a blank line.
        if (
          content.content.length === 1 &&
          content.content[0].type === 'paragraph' &&
          !(content.content[0].content ?? []).length
        ) {
          content.content = [];
        }
        content.content.push(...((markdownToDoc(text).content as PmNode[]) ?? []));

        const updated = this.db.updateDocument(doc.id, {
          content: content as Record<string, unknown>,
          plainText: docToPlainText(content),
          revisionSource: 'ai_apply',
        });
        this.onUiEvent?.({ type: 'insert_content', documentId: doc.id, payload: { text } });
        this.db.logActivity({
          documentId: doc.id,
          actor: 'mcp_client',
          action: 'insert_content',
          summary: `Added ${text.length} characters at the end`,
        });
        return { inserted: true, documentId: doc.id, version: updated?.version };
      }

      case 'replace_content': {
        const doc = this.requireDoc(args.documentId);
        const targetText = str(args.targetText);
        const replacementText = str(args.replacementText);
        if (!targetText) throw new Error('targetText is empty.');

        const content = JSON.parse(JSON.stringify(doc.content)) as PmNode;
        let formattingKept = true;
        let nextContent: PmNode = content;

        if (!replaceInNodes(content.content, targetText, replacementText)) {
          const plain = docToPlainText(doc.content);
          if (!plain.includes(targetText)) throw new Error('That text was not found in the document.');
          if (hasRichNodes(doc.content)) {
            throw new Error(
              'That text spans several formatted pieces and the document has tables, images or checklists. Use a shorter, single-style piece of text.'
            );
          }
          // The text spans several formatted pieces: rebuild from plain text.
          nextContent = markdownToDoc(plain.replace(targetText, () => replacementText)) as PmNode;
          formattingKept = false;
        }

        this.db.updateDocument(doc.id, { revisionSource: 'manual' });
        const updated = this.db.updateDocument(doc.id, {
          content: nextContent as Record<string, unknown>,
          plainText: docToPlainText(nextContent),
          revisionSource: 'ai_apply',
        });
        this.onUiEvent?.({ type: 'replace_content', documentId: doc.id });
        this.db.logActivity({
          documentId: doc.id,
          actor: 'mcp_client',
          action: 'replace_content',
          summary: formattingKept ? 'Replaced text' : 'Replaced text (formatting reset)',
        });
        return { replaced: true, documentId: doc.id, formattingKept, version: updated?.version };
      }

      case 'write_document': {
        const doc = this.requireDoc(args.documentId);
        const markdown = str(args.markdown);
        const content = markdownToDoc(markdown);
        this.db.updateDocument(doc.id, { revisionSource: 'manual' });
        const updated = this.db.updateDocument(doc.id, {
          title: args.title ? str(args.title) : undefined,
          content,
          plainText: docToPlainText(content),
          revisionSource: 'ai_apply',
        });
        this.onUiEvent?.({ type: 'replace_content', documentId: doc.id });
        this.db.logActivity({
          documentId: doc.id,
          actor: 'mcp_client',
          action: 'write_document',
          summary: `Rewrote the document (${markdown.length} characters)`,
        });
        return { written: true, documentId: doc.id, version: updated?.version };
      }

      case 'format_document': {
        const docId = str(args.documentId);
        const updated = this.db.updateDocument(docId, {
          title: args.title ? str(args.title) : undefined,
          revisionSource: 'ai_apply',
        });
        if (!updated) throw new Error('Document not found');
        this.onUiEvent?.({ type: 'rename_document', documentId: docId });
        return { id: updated.id, title: updated.title, version: updated.version };
      }

      case 'save_document': {
        const doc = this.requireDoc(args.documentId);
        const saved = this.db.updateDocument(doc.id, { revisionSource: 'manual' });
        this.onUiEvent?.({ type: 'save_document', documentId: doc.id });
        return { saved: true, version: saved?.version };
      }

      case 'export_document': {
        const doc = this.requireDoc(args.documentId);
        return {
          title: doc.title,
          format: args.format,
          content: args.format === 'markdown' ? docToMarkdown(doc.content) : doc.plainText,
        };
      }

      case 'delete_document': {
        if (args.confirm !== true) {
          return {
            deleted: false,
            requiresConfirmation: true,
            message: 'Destructive operation requires confirm: true from the user.',
          };
        }
        const docId = str(args.documentId);
        const deleted = this.db.deleteDocument(docId);
        if (deleted) {
          this.onUiEvent?.({ type: 'delete_document', documentId: docId });
        }
        return { deleted };
      }

      case 'list_folders':
        return this.db.listFolders().map((f) => ({ id: f.id, name: f.name, parentId: f.parentId }));

      case 'create_folder': {
        const name = str(args.name).trim();
        if (!name) throw new Error('Folder name is empty.');
        const parentId = args.parentId ? str(args.parentId) : null;
        if (parentId && !this.db.getFolder(parentId)) throw new Error('Parent folder not found');
        const folder = this.db.createFolder(name, parentId);
        this.onUiEvent?.({ type: 'folders_changed', documentId: '' });
        return { id: folder.id, name: folder.name };
      }

      case 'delete_folder': {
        if (args.confirm !== true) {
          return {
            deleted: false,
            requiresConfirmation: true,
            message: 'Destructive operation requires confirm: true from the user.',
          };
        }
        const result = this.db.deleteFolder(str(args.folderId), { deleteDocuments: args.deleteDocuments === true });
        if (!result.deleted) throw new Error('Folder not found');
        this.onUiEvent?.({ type: 'folders_changed', documentId: '' });
        return result;
      }

      case 'move_document': {
        const doc = this.requireDoc(args.documentId);
        const folderId = args.folderId ? str(args.folderId) : null;
        if (folderId && !this.db.getFolder(folderId)) throw new Error('Folder not found');
        this.db.moveDocument(doc.id, folderId);
        this.onUiEvent?.({ type: 'folders_changed', documentId: '' });
        return { moved: true, documentId: doc.id, folderId };
      }

      default:
        throw new Error(`Unknown MCP tool: ${name}`);
    }
  }

  /**
   * Local HTTP bridge used by Claude (through the stdio connector), LocalGPT and RYN IDE.
   *
   * Callers send a Bearer token: either Write It's own Claude key (works with nobody signed in),
   * or the token LocalGPT issued to them, which must belong to the account signed in to Write It.
   * Browsers are refused outright, so a web page can't reach your documents just because it can
   * reach localhost.
   */
  startHttpBridge(port: number, auth: BridgeAuth): void {
    if (this.httpServer) return;
    const send = (res: http.ServerResponse, code: number, body: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    /** null = allowed, otherwise the error to send. */
    const authorize = async (req: http.IncomingMessage): Promise<{ code: number; error: string } | null> => {
      if (req.headers.origin) return { code: 403, error: 'Browsers are not allowed to call this bridge.' };
      const header = String(req.headers.authorization ?? '');
      const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
      if (!token) return { code: 401, error: 'Missing key. Connect from Write It > Connections.' };

      const claudeKey = auth.claudeKey?.() ?? null;
      if (claudeKey && safeEqual(token, claudeKey)) return null;

      const signedIn = auth.accountId();
      if (!signedIn) return { code: 401, error: 'Invalid key, and nobody is signed in to Write It.' };
      const caller = await auth.accountOfCaller(token);
      if (!caller) return { code: 401, error: 'Sign-in expired or invalid.' };
      if (caller !== signedIn) return { code: 403, error: 'Write It is signed in to a different account.' };
      return null;
    };

    this.httpServer = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/health') {
        // Only an opaque account id is shared: LocalGPT compares it with its own.
        send(res, 200, { status: 'ok', service: 'write-it-mcp', account: auth.accountId() });
        return;
      }

      if (req.method === 'GET' && req.url === '/tools') {
        authorize(req)
          .then((denied) => (denied ? send(res, denied.code, { ok: false, error: denied.error }) : send(res, 200, { ok: true, tools: TOOL_DEFINITIONS })))
          .catch((err) => send(res, 500, { ok: false, error: (err as Error).message }));
        return;
      }

      if (req.method === 'POST' && req.url === '/mcp') {
        if (req.headers.origin) {
          send(res, 403, { ok: false, error: 'Browsers are not allowed to call this bridge.' });
          req.resume();
          return;
        }

        const chunks: Buffer[] = [];
        let size = 0;
        let tooBig = false;

        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) tooBig = true;
          else chunks.push(chunk);
        });

        req.on('end', async () => {
          try {
            if (tooBig) return send(res, 413, { ok: false, error: 'Request too large.' });
            const denied = await authorize(req);
            if (denied) return send(res, denied.code, { ok: false, error: denied.error });

            const payload = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
              tool: string;
              args?: Record<string, unknown>;
            };
            const result = await this.executeTool(payload.tool, payload.args ?? {});
            send(res, 200, { ok: true, result });
          } catch (err) {
            send(res, 400, { ok: false, error: (err as Error).message });
          }
        });
        return;
      }

      res.writeHead(404);
      res.end();
    });

    this.httpServer.on('error', (err: NodeJS.ErrnoException) => {
      this.running = false;
      this.lastError =
        err.code === 'EADDRINUSE'
          ? `Port ${port} is already in use (is another copy of Write It running?). Change the MCP port in Settings.`
          : err.message;
      console.error('[write-it mcp]', this.lastError);
      this.httpServer = null;
    });

    this.httpServer.listen(port, '127.0.0.1', () => {
      this.running = true;
      this.lastError = '';
    });
  }

  isRunning(): boolean {
    return this.running;
  }

  getError(): string {
    return this.lastError;
  }

  stop(): void {
    this.httpServer?.close();
    this.httpServer = null;
    this.running = false;
  }
}
