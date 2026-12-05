import http from 'node:http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import type { WriteItDatabase } from '../db/database';

const MAX_BODY_BYTES = 5 * 1024 * 1024;

type PmNode = { type?: string; text?: string; content?: PmNode[]; [key: string]: unknown };

/** A plain-text paragraph per line, as the editor's document format. */
function paragraphsFromText(text: string): PmNode[] {
  return text.split('\n').map((line) => ({
    type: 'paragraph',
    content: line ? [{ type: 'text', text: line }] : [],
  }));
}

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

export interface BridgeAuth {
  /** The account signed in to Write It right now, or null. */
  accountId(): string | null;
  /** Which account a caller's token belongs to (asks LocalGPT), or null if invalid. */
  accountOfCaller(token: string): Promise<string | null>;
}

export type McpEventCallback = (event: {
  type:
    | 'open_document'
    | 'insert_content'
    | 'replace_content'
    | 'create_document'
    | 'rename_document'
    | 'save_document'
    | 'delete_document';
  documentId: string;
  payload?: unknown;
}) => void;

/** What the editor window last reported (open document, selection, unsaved changes). */
export interface EditorContextReport {
  documentId: string | null;
  selection: string;
  unsaved: boolean;
}

const CONTEXT_TEXT_LIMIT = 8000;

/**
 * Exposes Write IT's 10 controlled document tools over MCP so LocalGPT and RYN-IDE
 * can read, draft, and edit authorized documents safely.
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
    this.server = new Server(
      { name: 'write-it-mcp', version: '2.0.0' },
      { capabilities: { tools: {} } }
    );
    this.registerHandlers();
  }

  private registerHandlers(): void {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: 'create_document',
          description: 'Create a new Write IT document',
          inputSchema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              text: { type: 'string' },
              isDraft: { type: 'boolean' },
            },
            required: ['title'],
          },
        },
        {
          name: 'list_documents',
          description: 'List available Write IT documents',
          inputSchema: {
            type: 'object',
            properties: { query: { type: 'string' } },
          },
        },
        {
          name: 'open_document',
          description: 'Open a document in the Write IT editor UI',
          inputSchema: {
            type: 'object',
            properties: { documentId: { type: 'string' } },
            required: ['documentId'],
          },
        },
        {
          name: 'read_document',
          description: 'Read document title and contents',
          inputSchema: {
            type: 'object',
            properties: { documentId: { type: 'string' } },
            required: ['documentId'],
          },
        },
        {
          name: 'insert_content',
          description: 'Add text at the end of a document (a restore point is saved first)',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string' },
              text: { type: 'string' },
            },
            required: ['documentId', 'text'],
          },
        },
        {
          name: 'replace_content',
          description: 'Replace text in a document (a restore point is saved first)',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string' },
              targetText: { type: 'string' },
              replacementText: { type: 'string' },
            },
            required: ['documentId', 'targetText', 'replacementText'],
          },
        },
        {
          name: 'format_document',
          description: 'Update document formatting metadata',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string' },
              title: { type: 'string' },
            },
            required: ['documentId'],
          },
        },
        {
          name: 'save_document',
          description: 'Create a manual revision checkpoint for a document',
          inputSchema: {
            type: 'object',
            properties: { documentId: { type: 'string' } },
            required: ['documentId'],
          },
        },
        {
          name: 'get_context',
          description:
            'What is open in Write IT right now: the open document and its text, the selected text, and recent documents',
          inputSchema: { type: 'object', properties: {} },
        },
        {
          name: 'export_document',
          description: 'Return document content formatted as markdown or txt',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string' },
              format: { type: 'string', enum: ['markdown', 'txt'] },
            },
            required: ['documentId', 'format'],
          },
        },
        {
          name: 'delete_document',
          description: 'Delete a document (requires confirm: true)',
          inputSchema: {
            type: 'object',
            properties: {
              documentId: { type: 'string' },
              confirm: { type: 'boolean' },
            },
            required: ['documentId', 'confirm'],
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args = {} } = request.params;
      const result = await this.executeTool(name, args as Record<string, unknown>);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    });
  }

  async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'create_document': {
        const title = String(args.title || 'Untitled Document');
        const text = String(args.text || '');
        const doc = this.db.createDocument({
          title,
          plainText: text,
          isDraft: Boolean(args.isDraft),
          content: {
            type: 'doc',
            content: text
              ? text.split('\n').map((line) => ({
                  type: 'paragraph',
                  content: line ? [{ type: 'text', text: line }] : [],
                }))
              : [{ type: 'paragraph' }],
          },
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
        const docs = this.db.listDocuments({
          query: args.query ? String(args.query) : undefined,
        });
        return docs.map((d) => ({
          id: d.id,
          title: d.title,
          isDraft: d.isDraft,
          updatedAt: d.updatedAt,
          version: d.version,
        }));
      }

      case 'open_document': {
        const docId = String(args.documentId);
        const doc = this.db.getDocument(docId);
        if (!doc) throw new Error('Document not found');
        this.onUiEvent?.({ type: 'open_document', documentId: docId });
        return { opened: true, id: doc.id, title: doc.title };
      }

      case 'read_document': {
        const doc = this.db.getDocument(String(args.documentId));
        if (!doc) throw new Error('Document not found');
        return {
          id: doc.id,
          title: doc.title,
          plainText: doc.plainText,
          version: doc.version,
          updatedAt: doc.updatedAt,
        };
      }

      case 'insert_content': {
        const docId = String(args.documentId);
        const doc = this.db.getDocument(docId);
        if (!doc) throw new Error('Document not found');
        const text = String(args.text || '');
        if (!text.trim()) throw new Error('There is no text to insert.');

        // Keep the version from before the change so the user can restore it from History.
        this.db.updateDocument(docId, { revisionSource: 'manual' });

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
        content.content.push(...paragraphsFromText(text));

        const updated = this.db.updateDocument(docId, {
          content: content as Record<string, unknown>,
          plainText: doc.plainText ? `${doc.plainText}\n${text}` : text,
          revisionSource: 'ai_apply',
        });
        this.onUiEvent?.({ type: 'insert_content', documentId: docId, payload: { text } });
        this.db.logActivity({
          documentId: docId,
          actor: 'mcp_client',
          action: 'insert_content',
          summary: `Added ${text.length} characters at the end`,
        });
        return { inserted: true, documentId: docId, version: updated?.version };
      }

      case 'replace_content': {
        const docId = String(args.documentId);
        const doc = this.db.getDocument(docId);
        if (!doc) throw new Error('Document not found');
        const targetText = String(args.targetText || '');
        const replacementText = String(args.replacementText ?? '');
        if (!targetText) throw new Error('targetText is empty.');

        const content = JSON.parse(JSON.stringify(doc.content)) as PmNode;
        let formattingKept = true;
        let nextPlain = doc.plainText;
        let nextContent: PmNode = content;

        if (replaceInNodes(content.content, targetText, replacementText)) {
          nextPlain = doc.plainText.includes(targetText)
            ? doc.plainText.replace(targetText, () => replacementText)
            : doc.plainText;
        } else if (doc.plainText.includes(targetText)) {
          // The text spans several formatted pieces: rebuild from plain text.
          nextPlain = doc.plainText.replace(targetText, () => replacementText);
          nextContent = { type: 'doc', content: paragraphsFromText(nextPlain) };
          formattingKept = false;
        } else {
          throw new Error('That text was not found in the document.');
        }

        this.db.updateDocument(docId, { revisionSource: 'manual' });
        const updated = this.db.updateDocument(docId, {
          content: nextContent as Record<string, unknown>,
          plainText: nextPlain,
          revisionSource: 'ai_apply',
        });
        this.onUiEvent?.({ type: 'replace_content', documentId: docId });
        this.db.logActivity({
          documentId: docId,
          actor: 'mcp_client',
          action: 'replace_content',
          summary: formattingKept ? 'Replaced text' : 'Replaced text (formatting reset)',
        });
        return { replaced: true, documentId: docId, formattingKept, version: updated?.version };
      }

      case 'format_document': {
        const docId = String(args.documentId);
        const updated = this.db.updateDocument(docId, {
          title: args.title ? String(args.title) : undefined,
          revisionSource: 'ai_apply',
        });
        if (!updated) throw new Error('Document not found');
        this.onUiEvent?.({ type: 'rename_document', documentId: docId });
        return { id: updated.id, title: updated.title, version: updated.version };
      }

      case 'save_document': {
        const docId = String(args.documentId);
        const doc = this.db.getDocument(docId);
        if (!doc) throw new Error('Document not found');
        const saved = this.db.updateDocument(docId, { revisionSource: 'manual' });
        this.onUiEvent?.({ type: 'save_document', documentId: docId });
        return { saved: true, version: saved?.version };
      }

      case 'export_document': {
        const doc = this.db.getDocument(String(args.documentId));
        if (!doc) throw new Error('Document not found');
        return { title: doc.title, format: args.format, content: doc.plainText };
      }

      case 'delete_document': {
        if (args.confirm !== true) {
          return {
            deleted: false,
            requiresConfirmation: true,
            message: 'Destructive operation requires confirm: true from the user.',
          };
        }
        const docId = String(args.documentId);
        const deleted = this.db.deleteDocument(docId);
        if (deleted) {
          this.onUiEvent?.({ type: 'delete_document', documentId: docId });
          this.db.logActivity({
            documentId: docId,
            actor: 'mcp_client',
            action: 'delete_document',
            summary: 'Deleted document with confirmation',
          });
        }
        return { deleted };
      }

      default:
        throw new Error(`Unknown MCP tool: ${name}`);
    }
  }

  /**
   * Starts a lightweight local JSON-RPC HTTP bridge on 127.0.0.1:<port>/mcp
   * so RYN-IDE and LocalGPT can call Write IT tools locally without cloud deployment.
   */
  /**
   * Local HTTP bridge used by LocalGPT and RYN IDE.
   *
   * Callers must send the Bearer token LocalGPT issued to them, and it must belong to the
   * same account that is signed in to Write It. Browsers are refused outright, so a web
   * page can't reach your documents just because it can reach localhost.
   */
  startHttpBridge(port: number, auth: BridgeAuth): void {
    if (this.httpServer) return;
    const send = (res: http.ServerResponse, code: number, body: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    this.httpServer = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/health') {
        // Only an opaque account id is shared: LocalGPT compares it with its own.
        send(res, 200, { status: 'ok', service: 'write-it-mcp', account: auth.accountId() });
        return;
      }

      if (req.method === 'POST' && req.url === '/mcp') {
        if (req.headers.origin) {
          send(res, 403, { ok: false, error: 'Browsers are not allowed to call this bridge.' });
          req.resume();
          return;
        }

        const header = String(req.headers.authorization ?? '');
        const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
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

            const signedIn = auth.accountId();
            if (!signedIn) {
              return send(res, 401, { ok: false, error: 'Nobody is signed in to Write It.' });
            }
            if (!token) {
              return send(res, 401, { ok: false, error: 'Sign in with your LocalGPT account first.' });
            }
            const caller = await auth.accountOfCaller(token);
            if (!caller) return send(res, 401, { ok: false, error: 'Sign-in expired or invalid.' });
            if (caller !== signedIn) {
              return send(res, 403, { ok: false, error: 'Write It is signed in to a different account.' });
            }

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
