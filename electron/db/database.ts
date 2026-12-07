import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database as SqlJsDatabase, type SqlJsStatic, type SqlValue } from 'sql.js';
import type {
  ActivityLogEntry,
  AppSettings,
  DocumentRevision,
  Folder,
  PageSettings,
  WriteItDocument,
} from '../../src/types/document';
import type { FolderDeleteResult } from '../../src/types/api';
import { docToPlainText } from '../../src/lib/markdown';

const DEFAULT_PAGE_SETTINGS: PageSettings = {
  size: 'A4',
  orientation: 'portrait',
  marginTop: 72,
  marginBottom: 72,
  marginLeft: 72,
  marginRight: 72,
  pageBackground: '#18181c',
};

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  fontFamily: 'Source Serif 4',
  fontSize: 17,
  localGptEndpoint: 'http://127.0.0.1:5000',
  localGptModel: 'auto:writing',
  ekyraWorkspacePath: '',
  mcpEnabled: true,
  mcpPort: 3942,
  autosaveIntervalMs: 800,
  autosaveEnabled: true,
};

export class WriteItDatabase {
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;

  private constructor(
    private SQL: SqlJsStatic,
    private db: SqlJsDatabase,
    private dbPath: string | null
  ) {
    this.prepare();
    this.persistNow();
  }

  /** `dbPath` null keeps everything in memory until relocate() gives it a home. */
  static async create(dbPath: string | null): Promise<WriteItDatabase> {
    const SQL = await initSqlJs();
    const fileBuffer = dbPath && fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : undefined;
    const db = fileBuffer ? new SQL.Database(fileBuffer) : new SQL.Database();
    return new WriteItDatabase(SQL, db, dbPath);
  }

  private prepare(): void {
    this.initSchema();
    this.migrateLegacyPythonNotes();
    this.seedDefaultsIfEmpty();
  }

  getPath(): string | null {
    return this.dbPath;
  }

  /** Coalesces the many small writes of typing into one disk write. */
  private persist(): void {
    this.dirty = true;
    if (!this.dbPath || this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 400);
    this.saveTimer.unref?.();
  }

  /** Writes the database to disk right now, atomically (temp file, then rename). */
  persistNow(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.dbPath) return;
    const dir = path.dirname(this.dbPath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.dbPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(this.db.export()));
    fs.renameSync(tmp, this.dbPath);
    this.dirty = false;
  }

  /**
   * Moves saving to a new file. An existing database there is opened (nothing is overwritten);
   * otherwise the current documents are written there.
   */
  relocate(newPath: string): 'created' | 'copied' | 'opened' {
    const hadPath = Boolean(this.dbPath);
    if (fs.existsSync(newPath)) {
      const loaded = new this.SQL.Database(fs.readFileSync(newPath));
      this.persistNow();
      this.db.close();
      this.db = loaded;
      this.dbPath = newPath;
      this.prepare();
      this.persistNow();
      return 'opened';
    }
    this.dbPath = newPath;
    this.persistNow();
    return hadPath ? 'copied' : 'created';
  }

  private queryAll(sql: string, params: SqlValue[] = []): Array<Record<string, unknown>> {
    const stmt = this.db.prepare(sql);
    stmt.bind(params);
    const rows: Array<Record<string, unknown>> = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as Record<string, unknown>);
    }
    stmt.free();
    return rows;
  }

  private queryOne(sql: string, params: SqlValue[] = []): Record<string, unknown> | undefined {
    const rows = this.queryAll(sql, params);
    return rows[0];
  }

  private run(sql: string, params: SqlValue[] = []): void {
    this.db.run(sql, params);
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS folders (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        parent_id TEXT,
        created_at TEXT NOT NULL,
        owner_id TEXT NOT NULL DEFAULT 'local-user'
      );

      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        plain_text TEXT NOT NULL DEFAULT '',
        folder_id TEXT,
        is_draft INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        owner_id TEXT NOT NULL DEFAULT 'local-user',
        format TEXT NOT NULL DEFAULT 'native',
        version INTEGER NOT NULL DEFAULT 1,
        page_settings TEXT NOT NULL,
        collaborator_avatar TEXT
      );

      CREATE TABLE IF NOT EXISTS revisions (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        version INTEGER NOT NULL,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'autosave'
      );

      CREATE TABLE IF NOT EXISTS ai_activity_log (
        id TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        theme TEXT NOT NULL DEFAULT 'dark',
        font_family TEXT NOT NULL DEFAULT 'Source Serif 4',
        font_size INTEGER NOT NULL DEFAULT 17,
        local_gpt_endpoint TEXT NOT NULL DEFAULT 'http://127.0.0.1:5000',
        local_gpt_model TEXT NOT NULL DEFAULT 'auto:writing',
        ekyra_workspace_path TEXT NOT NULL DEFAULT '',
        mcp_enabled INTEGER NOT NULL DEFAULT 1,
        mcp_port INTEGER NOT NULL DEFAULT 3942,
        autosave_interval_ms INTEGER NOT NULL DEFAULT 800
      );
    `);

    // One-time move to the new default look (serif body font, snappier autosave).
    const version = Number(this.queryOne('PRAGMA user_version')?.user_version ?? 0);
    if (version < 2) {
      this.run(
        "UPDATE app_settings SET font_family = 'Source Serif 4', font_size = 17 WHERE font_family = 'Georgia' AND font_size = 16"
      );
      this.run('UPDATE app_settings SET autosave_interval_ms = 800 WHERE autosave_interval_ms = 1500');
      this.db.exec('PRAGMA user_version = 2');
    }

    // v3: shared LocalGPT account. Folders become per-account, and the old
    // Ollama defaults move to LocalGPT, which picks the writing model itself.
    if (version < 3) {
      const folderColumns = this.queryAll('PRAGMA table_info(folders)').map((c) => String(c.name));
      if (!folderColumns.includes('owner_id')) {
        this.db.exec("ALTER TABLE folders ADD COLUMN owner_id TEXT NOT NULL DEFAULT 'local-user'");
      }
      this.run(
        "UPDATE app_settings SET local_gpt_endpoint = 'http://127.0.0.1:5000' WHERE local_gpt_endpoint = 'http://127.0.0.1:11434'"
      );
      this.run("UPDATE app_settings SET local_gpt_model = 'auto:writing' WHERE local_gpt_model = 'llama3.2'");
      this.db.exec('PRAGMA user_version = 3');
    }

    // v4: autosave can be switched off in Settings.
    if (version < 4) {
      const cols = this.queryAll('PRAGMA table_info(app_settings)').map((c) => String(c.name));
      if (!cols.includes('autosave_enabled')) {
        this.db.exec('ALTER TABLE app_settings ADD COLUMN autosave_enabled INTEGER NOT NULL DEFAULT 1');
      }
      this.db.exec('PRAGMA user_version = 4');
    }
  }

  // ---- creator ----------------------------------------------------------
  /** The signed-in account, recorded as the creator of new documents. The library is per device. */
  private owner: string | null = null;

  setOwner(accountId: string | null): void {
    this.owner = accountId;
  }

  getOwner(): string | null {
    return this.owner;
  }

  /** Documents and folders made before accounts existed go to the first account that signs in. */
  adoptLocalData(accountId: string): number {
    this.run("UPDATE documents SET owner_id = ? WHERE owner_id = 'local-user'", [accountId]);
    const moved = this.db.getRowsModified();
    this.run("UPDATE folders SET owner_id = ? WHERE owner_id = 'local-user'", [accountId]);
    this.persist();
    return moved;
  }

  /** Creator id for new rows; 'local-user' when nobody is signed in. */
  private who(): string {
    return this.owner ?? 'local-user';
  }

  /**
   * Migrates legacy records from the original Python `notes_app.py` SQLite table (`notes`)
   * if an existing `advanced_notes.db` is opened in TypeScript Write IT.
   */
  private migrateLegacyPythonNotes(): void {
    const legacyTable = this.queryOne(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='notes'"
    );
    if (!legacyTable) return;

    const legacyRows = this.queryAll('SELECT id, title, content, created_at, updated_at FROM notes');
    for (const row of legacyRows) {
      const legacyId = `legacy-${String(row.id)}`;
      const plain = String(row.content ?? '');
      const tiptapJson = this.plainTextToTiptapJson(plain);
      const now = new Date().toISOString();
      this.run(
        `INSERT OR IGNORE INTO documents (
          id, title, content, plain_text, folder_id, is_draft,
          created_at, updated_at, owner_id, format, version, page_settings
        ) VALUES (?, ?, ?, ?, NULL, 0, ?, ?, 'local-user', 'native', 1, ?)`,
        [
          legacyId,
          String(row.title || 'Untitled Note'),
          JSON.stringify(tiptapJson),
          plain,
          String(row.created_at || now),
          String(row.updated_at || now),
          JSON.stringify(DEFAULT_PAGE_SETTINGS),
        ]
      );
    }
  }

  private seedDefaultsIfEmpty(): void {
    const settingsRow = this.queryOne('SELECT id FROM app_settings WHERE id = 1');
    if (!settingsRow) {
      this.run(
        `INSERT INTO app_settings (
          id, theme, font_family, font_size, local_gpt_endpoint,
          local_gpt_model, ekyra_workspace_path, mcp_enabled, mcp_port, autosave_interval_ms
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          DEFAULT_SETTINGS.theme,
          DEFAULT_SETTINGS.fontFamily,
          DEFAULT_SETTINGS.fontSize,
          DEFAULT_SETTINGS.localGptEndpoint,
          DEFAULT_SETTINGS.localGptModel,
          DEFAULT_SETTINGS.ekyraWorkspacePath,
          DEFAULT_SETTINGS.mcpEnabled ? 1 : 0,
          DEFAULT_SETTINGS.mcpPort,
          DEFAULT_SETTINGS.autosaveIntervalMs,
        ]
      );
    }

    const docCount = this.queryOne('SELECT COUNT(*) as count FROM documents');
    if (Number(docCount?.count ?? 0) === 0) {
      const now = new Date().toISOString();
      const welcomeContent = {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Welcome to Write IT' }],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'A minimal, distraction-free document editor powered by LocalGPT and connected to RYN-IDE through the EKYRA MCP layer.',
              },
            ],
          },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Select any text to rewrite, expand, summarize, or fix grammar with your offline models—and review every change before applying.',
              },
            ],
          },
        ],
      };

      this.run(
        `INSERT INTO documents (
          id, title, content, plain_text, folder_id, is_draft,
          created_at, updated_at, owner_id, format, version, page_settings
        ) VALUES (?, ?, ?, ?, NULL, 0, ?, ?, 'local-user', 'native', 1, ?)`,
        [
          crypto.randomUUID(),
          'Getting Started',
          JSON.stringify(welcomeContent),
          'Welcome to Write IT\nA minimal, distraction-free document editor powered by LocalGPT.',
          now,
          now,
          JSON.stringify(DEFAULT_PAGE_SETTINGS),
        ]
      );
    }
  }

  private plainTextToTiptapJson(text: string): Record<string, unknown> {
    const paragraphs = text.split(/\r?\n/).map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    }));
    return { type: 'doc', content: paragraphs.length ? paragraphs : [{ type: 'paragraph' }] };
  }

  private mapRowToDoc(row: Record<string, unknown>): WriteItDocument {
    return {
      id: String(row.id),
      title: String(row.title),
      content: JSON.parse(String(row.content)),
      plainText: String(row.plain_text ?? ''),
      folderId: row.folder_id ? String(row.folder_id) : null,
      isDraft: Boolean(row.is_draft),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
      ownerId: String(row.owner_id),
      format: 'native',
      version: Number(row.version),
      pageSettings: JSON.parse(String(row.page_settings)),
      collaboratorAvatar: row.collaborator_avatar ? String(row.collaborator_avatar) : null,
    };
  }

  listDocuments(filter?: { query?: string; folderId?: string | null; draftsOnly?: boolean }): WriteItDocument[] {
    let sql = 'SELECT * FROM documents WHERE 1 = 1';
    const params: SqlValue[] = [];

    if (filter?.query) {
      sql += ' AND LOWER(title) LIKE ?';
      params.push(`%${filter.query.toLowerCase()}%`);
    }
    if (filter?.folderId !== undefined) {
      if (filter.folderId === null) {
        sql += ' AND folder_id IS NULL';
      } else {
        sql += ' AND folder_id = ?';
        params.push(filter.folderId);
      }
    }
    if (filter?.draftsOnly) {
      sql += ' AND is_draft = 1';
    }

    sql += ' ORDER BY updated_at DESC';
    return this.queryAll(sql, params).map((r) => this.mapRowToDoc(r));
  }

  getDocument(id: string): WriteItDocument | null {
    const row = this.queryOne('SELECT * FROM documents WHERE id = ?', [id]);
    return row ? this.mapRowToDoc(row) : null;
  }

  createDocument(input: {
    title?: string;
    content?: Record<string, unknown>;
    plainText?: string;
    folderId?: string | null;
    isDraft?: boolean;
  }): WriteItDocument {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const content = input.content ?? { type: 'doc', content: [{ type: 'paragraph' }] };

    this.run(
      `INSERT INTO documents (
        id, title, content, plain_text, folder_id, is_draft,
        created_at, updated_at, owner_id, format, version, page_settings
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'native', 1, ?)`,
      [
        id,
        input.title || 'Untitled Document',
        JSON.stringify(content),
        input.plainText ?? '',
        input.folderId ?? null,
        input.isDraft ? 1 : 0,
        now,
        now,
        this.who(),
        JSON.stringify(DEFAULT_PAGE_SETTINGS),
      ]
    );
    this.persist();
    return this.getDocument(id)!;
  }

  updateDocument(
    id: string,
    patch: {
      title?: string;
      content?: Record<string, unknown>;
      plainText?: string;
      folderId?: string | null;
      isDraft?: boolean;
      pageSettings?: PageSettings;
      revisionSource?: DocumentRevision['source'];
    }
  ): WriteItDocument | null {
    const existing = this.getDocument(id);
    if (!existing) return null;

    const now = new Date().toISOString();
    const nextVersion = existing.version + 1;
    const nextTitle = patch.title ?? existing.title;
    const nextContent = patch.content ?? existing.content;
    const nextPlain = patch.plainText ?? existing.plainText;
    const nextFolder = patch.folderId !== undefined ? patch.folderId : existing.folderId;
    const nextDraft = patch.isDraft !== undefined ? patch.isDraft : existing.isDraft;
    const nextPageSettings = patch.pageSettings ?? existing.pageSettings;

    this.run(
      `UPDATE documents
       SET title = ?, content = ?, plain_text = ?, folder_id = ?, is_draft = ?,
           updated_at = ?, version = ?, page_settings = ?
       WHERE id = ?`,
      [
        nextTitle,
        JSON.stringify(nextContent),
        nextPlain,
        nextFolder,
        nextDraft ? 1 : 0,
        now,
        nextVersion,
        JSON.stringify(nextPageSettings),
        id,
      ]
    );

    const source = patch.revisionSource ?? 'autosave';
    if (source !== 'autosave' || nextVersion % 5 === 0) {
      this.run(
        `INSERT INTO revisions (id, document_id, version, title, content, created_at, source)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          id,
          nextVersion,
          nextTitle,
          JSON.stringify(nextContent),
          now,
          source,
        ]
      );
    }

    this.run(
      `DELETE FROM revisions WHERE document_id = ? AND id NOT IN (
         SELECT id FROM revisions WHERE document_id = ? ORDER BY version DESC, created_at DESC LIMIT 30)`,
      [id, id]
    );
    this.persist();
    return this.getDocument(id);
  }

  /** Moves a document into a folder (null = no folder). */
  moveDocument(id: string, folderId: string | null): WriteItDocument | null {
    return this.updateDocument(id, { folderId });
  }

  /** Plain text for a document body, including checklist / table / chart / image lines. */
  static plainTextOf(content: Record<string, unknown>): string {
    return docToPlainText(content);
  }

  duplicateDocument(id: string): WriteItDocument | null {
    const existing = this.getDocument(id);
    if (!existing) return null;
    return this.createDocument({
      title: `${existing.title} (Copy)`,
      content: existing.content,
      plainText: existing.plainText,
      folderId: existing.folderId,
      isDraft: existing.isDraft,
    });
  }

  deleteDocument(id: string): boolean {
    this.run('DELETE FROM documents WHERE id = ?', [id]);
    const deleted = this.db.getRowsModified() > 0;
    this.run('DELETE FROM revisions WHERE document_id = ?', [id]);
    this.run('DELETE FROM ai_activity_log WHERE document_id = ?', [id]);
    this.persist();
    return deleted;
  }

  listRevisions(documentId: string): DocumentRevision[] {
    return this.queryAll(
      'SELECT * FROM revisions WHERE document_id = ? ORDER BY version DESC LIMIT 30',
      [documentId]
    ).map((r) => ({
      id: String(r.id),
      documentId: String(r.document_id),
      version: Number(r.version),
      title: String(r.title),
      content: JSON.parse(String(r.content)),
      createdAt: String(r.created_at),
      source: String(r.source) as DocumentRevision['source'],
    }));
  }

  restoreRevision(documentId: string, revisionId: string): WriteItDocument | null {
    const rev = this.queryOne(
      'SELECT * FROM revisions WHERE id = ? AND document_id = ?',
      [revisionId, documentId]
    );
    if (!rev) return null;

    return this.updateDocument(documentId, {
      title: String(rev.title),
      content: JSON.parse(String(rev.content)),
      revisionSource: 'restore',
    });
  }

  listFolders(): Folder[] {
    return this.queryAll('SELECT * FROM folders ORDER BY name ASC').map((r) => ({
      id: String(r.id),
      name: String(r.name),
      parentId: r.parent_id ? String(r.parent_id) : null,
      createdAt: String(r.created_at),
    }));
  }

  createFolder(name: string, parentId: string | null = null): Folder {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    this.run(
      'INSERT INTO folders (id, name, parent_id, created_at, owner_id) VALUES (?, ?, ?, ?, ?)',
      [id, name, parentId, createdAt, this.who()]
    );
    this.persist();
    return { id, name, parentId, createdAt };
  }

  getFolder(id: string): Folder | null {
    const r = this.queryOne('SELECT * FROM folders WHERE id = ?', [id]);
    return r
      ? { id: String(r.id), name: String(r.name), parentId: r.parent_id ? String(r.parent_id) : null, createdAt: String(r.created_at) }
      : null;
  }

  /**
   * Removes a folder. Documents inside move out to "no folder", or are deleted with it.
   * Sub-folders move up to the deleted folder's parent.
   */
  deleteFolder(id: string, opts: { deleteDocuments?: boolean } = {}): FolderDeleteResult {
    const folder = this.getFolder(id);
    if (!folder) return { deleted: false, movedDocs: 0, deletedDocs: 0 };
    const docIds = this.queryAll('SELECT id FROM documents WHERE folder_id = ?', [id]).map((r) => String(r.id));
    let movedDocs = 0;
    let deletedDocs = 0;
    if (opts.deleteDocuments) {
      for (const docId of docIds) if (this.deleteDocument(docId)) deletedDocs += 1;
    } else {
      this.run('UPDATE documents SET folder_id = NULL WHERE folder_id = ?', [id]);
      movedDocs = docIds.length;
    }
    this.run('UPDATE folders SET parent_id = ? WHERE parent_id = ?', [folder.parentId, id]);
    this.run('DELETE FROM folders WHERE id = ?', [id]);
    this.persist();
    return { deleted: true, movedDocs, deletedDocs };
  }

  logActivity(entry: Omit<ActivityLogEntry, 'id' | 'createdAt'>): void {
    this.run(
      'INSERT INTO ai_activity_log (id, document_id, actor, action, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        crypto.randomUUID(),
        entry.documentId,
        entry.actor,
        entry.action,
        entry.summary,
        new Date().toISOString(),
      ]
    );
    this.persist();
  }

  getActivityLog(documentId?: string): ActivityLogEntry[] {
    const rows = documentId
      ? this.queryAll(
          'SELECT * FROM ai_activity_log WHERE document_id = ? ORDER BY created_at DESC LIMIT 50',
          [documentId]
        )
      : this.queryAll(
          'SELECT * FROM ai_activity_log ORDER BY created_at DESC LIMIT 50'
        );

    return rows.map((r) => ({
      id: String(r.id),
      documentId: String(r.document_id),
      actor: String(r.actor) as ActivityLogEntry['actor'],
      action: String(r.action),
      summary: String(r.summary),
      createdAt: String(r.created_at),
    }));
  }

  getSettings(): AppSettings {
    const row = this.queryOne('SELECT * FROM app_settings WHERE id = 1');
    if (!row) return DEFAULT_SETTINGS;
    return {
      theme: (row.theme as AppSettings['theme']) || 'dark',
      fontFamily: String(row.font_family),
      fontSize: Number(row.font_size),
      localGptEndpoint: String(row.local_gpt_endpoint),
      localGptModel: String(row.local_gpt_model),
      ekyraWorkspacePath: String(row.ekyra_workspace_path),
      mcpEnabled: Boolean(row.mcp_enabled),
      mcpPort: Number(row.mcp_port),
      autosaveIntervalMs: Number(row.autosave_interval_ms),
      autosaveEnabled: row.autosave_enabled === undefined ? true : Boolean(row.autosave_enabled),
    };
  }

  saveSettings(patch: Partial<AppSettings>): AppSettings {
    const next = { ...this.getSettings(), ...patch };
    this.run(
      `UPDATE app_settings SET
        theme = ?, font_family = ?, font_size = ?, local_gpt_endpoint = ?,
        local_gpt_model = ?, ekyra_workspace_path = ?, mcp_enabled = ?,
        mcp_port = ?, autosave_interval_ms = ?, autosave_enabled = ?
       WHERE id = 1`,
      [
        next.theme,
        next.fontFamily,
        next.fontSize,
        next.localGptEndpoint,
        next.localGptModel,
        next.ekyraWorkspacePath,
        next.mcpEnabled ? 1 : 0,
        next.mcpPort,
        next.autosaveIntervalMs,
        next.autosaveEnabled ? 1 : 0,
      ]
    );
    this.persist();
    return next;
  }

  close(): void {
    this.persistNow();
    this.db.close();
  }
}

export function resolveDatabasePath(userDataDir: string): string {
  return path.join(userDataDir, 'write_it.db');
}
