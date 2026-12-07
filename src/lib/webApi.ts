import TurndownService from 'turndown';
import type {
  AppSettings,
  DocumentRevision,
  Folder,
  PageSettings,
  WriteItDocument,
} from '../types/document';
import type { WriteItApi } from '../types/api';
import { docToMarkdown, docToPlainText } from './markdown';

/**
 * Browser fallback used when the app runs without Electron (e.g. `npm run dev` opened in a
 * normal browser). Everything is stored in localStorage so writing and saving still work.
 */

const KEY = 'writeit.v1';
const turndown = new TurndownService({ headingStyle: 'atx' });

interface Store {
  docs: WriteItDocument[];
  revisions: DocumentRevision[];
  folders: Folder[];
  settings: AppSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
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

const PAGE: PageSettings = {
  size: 'A4',
  orientation: 'portrait',
  marginTop: 72,
  marginBottom: 72,
  marginLeft: 72,
  marginRight: 72,
};

const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const emptyDoc = () => ({ type: 'doc', content: [{ type: 'paragraph' }] });

function welcomeDoc(): WriteItDocument {
  const now = new Date().toISOString();
  const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  return {
    id: uid(),
    title: 'Getting Started',
    content: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Welcome to Write IT' }] },
        p('A quiet place to write. Click anywhere here and start typing — everything saves automatically.'),
        p('Press Ctrl/Cmd + S to save a checkpoint you can restore later from Version history in the top bar.'),
        p('Use Focus mode (top bar) to hide everything except the page. Press Esc to come back.'),
      ],
    },
    plainText: 'Welcome to Write IT',
    folderId: null,
    isDraft: false,
    createdAt: now,
    updatedAt: now,
    ownerId: 'local-user',
    format: 'native',
    version: 1,
    pageSettings: PAGE,
    collaboratorAvatar: null,
  };
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Store;
      parsed.settings = { ...DEFAULT_SETTINGS, ...parsed.settings };
      return parsed;
    }
  } catch {
    /* fall through to a fresh store */
  }
  return { docs: [welcomeDoc()], revisions: [], folders: [], settings: { ...DEFAULT_SETTINGS } };
}

let memory: Store | null = null;
const store = (): Store => (memory ??= load());

function persist(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store()));
  } catch (err) {
    console.error('Write IT: could not save to localStorage', err);
    throw new Error('Could not save — browser storage is full or blocked.');
  }
}

function download(name: string, data: string, mime: string) {
  const url = URL.createObjectURL(new Blob([data], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (s: string) => s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Document';

export const webApi: WriteItApi = {
  docs: {
    async list(filter) {
      let docs = [...store().docs];
      if (filter?.query) {
        const q = filter.query.toLowerCase();
        docs = docs.filter((d) => d.title.toLowerCase().includes(q) || d.plainText.toLowerCase().includes(q));
      }
      if (filter?.folderId !== undefined) docs = docs.filter((d) => d.folderId === filter.folderId);
      if (filter?.draftsOnly) docs = docs.filter((d) => d.isDraft);
      return docs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async get(id) {
      return store().docs.find((d) => d.id === id) ?? null;
    },
    async create(input) {
      const now = new Date().toISOString();
      const doc: WriteItDocument = {
        id: uid(),
        title: input.title || 'Untitled Document',
        content: input.content ?? emptyDoc(),
        plainText: input.plainText ?? '',
        folderId: input.folderId ?? null,
        isDraft: Boolean(input.isDraft),
        createdAt: now,
        updatedAt: now,
        ownerId: 'local-user',
        format: 'native',
        version: 1,
        pageSettings: PAGE,
        collaboratorAvatar: null,
      };
      store().docs.unshift(doc);
      persist();
      return doc;
    },
    async update(id, patch) {
      const s = store();
      const doc = s.docs.find((d) => d.id === id);
      if (!doc) return null;
      if (patch.title !== undefined) doc.title = patch.title;
      if (patch.content !== undefined) doc.content = patch.content;
      if (patch.plainText !== undefined) doc.plainText = patch.plainText;
      if (patch.folderId !== undefined) doc.folderId = patch.folderId;
      if (patch.isDraft !== undefined) doc.isDraft = patch.isDraft;
      doc.updatedAt = new Date().toISOString();
      doc.version += 1;
      const source = patch.revisionSource ?? 'autosave';
      if (source !== 'autosave' || doc.version % 5 === 0) {
        s.revisions.unshift({
          id: uid(),
          documentId: id,
          version: doc.version,
          title: doc.title,
          content: doc.content,
          createdAt: doc.updatedAt,
          source,
        });
        s.revisions = s.revisions.slice(0, 300);
      }
      persist();
      return { ...doc };
    },
    async duplicate(id) {
      const doc = store().docs.find((d) => d.id === id);
      if (!doc) return null;
      return webApi.docs.create({
        title: `${doc.title} (Copy)`,
        content: JSON.parse(JSON.stringify(doc.content)),
        plainText: doc.plainText,
        folderId: doc.folderId,
        isDraft: doc.isDraft,
      });
    },
    async delete(id) {
      const s = store();
      const before = s.docs.length;
      s.docs = s.docs.filter((d) => d.id !== id);
      s.revisions = s.revisions.filter((r) => r.documentId !== id);
      persist();
      return s.docs.length < before;
    },
    async revisions(id) {
      return store()
        .revisions.filter((r) => r.documentId === id)
        .slice(0, 30);
    },
    async restore(docId, revId) {
      const rev = store().revisions.find((r) => r.id === revId && r.documentId === docId);
      if (!rev) return null;
      return webApi.docs.update(docId, {
        title: rev.title,
        content: rev.content,
        revisionSource: 'restore',
      });
    },
  },
  folders: {
    async list() {
      return [...store().folders].sort((a, b) => a.name.localeCompare(b.name));
    },
    async create(name, parentId = null) {
      const f: Folder = { id: uid(), name, parentId, createdAt: new Date().toISOString() };
      store().folders.push(f);
      persist();
      return f;
    },
    async delete(id, opts) {
      const s = store();
      const target = s.folders.find((f) => f.id === id);
      if (!target) return { deleted: false, movedDocs: 0, deletedDocs: 0 };
      const inside = s.docs.filter((d) => d.folderId === id);
      if (opts?.deleteDocuments) {
        const gone = new Set(inside.map((d) => d.id));
        s.docs = s.docs.filter((d) => !gone.has(d.id));
        s.revisions = s.revisions.filter((r) => !gone.has(r.documentId));
      } else {
        inside.forEach((d) => (d.folderId = null));
      }
      s.folders.forEach((f) => f.parentId === id && (f.parentId = target.parentId));
      s.folders = s.folders.filter((f) => f.id !== id);
      persist();
      return {
        deleted: true,
        movedDocs: opts?.deleteDocuments ? 0 : inside.length,
        deletedDocs: opts?.deleteDocuments ? inside.length : 0,
      };
    },
  },
  library: {
    async status() {
      return { path: null, needsSetup: false, missingPath: null };
    },
    async choose() {
      return { ok: false as const, error: 'Choosing a save folder is available in the desktop app.' };
    },
    async reveal() {
      /* nothing to open in the browser */
    },
  },
  claude: {
    async status() {
      return {
        available: false,
        configPath: '',
        configExists: false,
        connected: false,
        upToDate: false,
        serverName: 'write-it',
        snippet: '',
        claudeCodeCommand: '',
        bridgeRunning: false,
        port: store().settings.mcpPort,
      };
    },
    async connect() {
      return { ok: false as const, error: 'Connecting Claude is available in the desktop app.' };
    },
    async disconnect() {
      return { ok: false as const, error: 'Connecting Claude is available in the desktop app.' };
    },
  },
  settings: {
    async get() {
      return { ...store().settings };
    },
    async save(patch) {
      store().settings = { ...store().settings, ...patch };
      persist();
      return { ...store().settings };
    },
  },
  ai: {
    async run() {
      throw new Error('LocalGPT is only available in the desktop (Electron) app.');
    },
  },
  // The browser preview keeps documents in this browser only, so it has no account.
  account: {
    async status() {
      return { signedIn: false, user: null, endpoint: store().settings.localGptEndpoint, offline: false };
    },
    async probe() {
      return { reachable: false, accountsExist: true, registrationOpen: false };
    },
    async signIn() {
      return { ok: false as const, error: 'Sign in is available in the desktop app.' };
    },
    async signOut() {
      return { signedIn: false, user: null, endpoint: '', offline: false };
    },
    onChange() {
      return () => undefined;
    },
  },
  context: {
    update() {
      /* no bridge in the browser preview */
    },
  },
  ecosystem: {
    async status() {
      return {
        localGptConnected: false,
        localGptModels: [],
        mcpServerRunning: false,
        mcpPort: store().settings.mcpPort,
        ekyraIdentity: { userId: 'local-user', displayName: 'You', workspacePath: '' },
        linkedApps: { rynIdeDetected: false, localGptDetected: false },
      };
    },
    async activity() {
      return [];
    },
    onMcpEvent() {
      return () => undefined;
    },
  },
  file: {
    async export({ format, title, plainText, html, json }) {
      const name = safeName(title);
      if (format === 'txt') download(`${name}.txt`, json ? docToPlainText(json) : plainText, 'text/plain');
      else if (format === 'markdown')
        download(`${name}.md`, json ? docToMarkdown(json) : turndown.turndown(html), 'text/markdown');
      else if (format === 'pdf') window.print();
      else
        download(
          `${name}.html`,
          `<!doctype html><meta charset="utf-8"><title>${title}</title>${html}`,
          'text/html'
        );
      return { canceled: false };
    },
    async import() {
      return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.md,.txt,.html';
        input.onchange = async () => {
          const file = input.files?.[0];
          if (!file) return resolve(null);
          const raw = await file.text();
          const title = file.name.replace(/\.[^.]+$/, '') || 'Imported Document';
          const html = file.name.endsWith('.html')
            ? raw
            : raw
                .split(/\r?\n/)
                .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;') || '<br/>'}</p>`)
                .join('');
          resolve({ title, html, plainText: raw });
        };
        input.addEventListener('cancel', () => resolve(null));
        input.click();
      });
    },
  },
};
