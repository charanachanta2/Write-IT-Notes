import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { WriteItDatabase, resolveDatabasePath } from './db/database';
import { EcosystemBridge } from './mcp/ecosystemBridge';
import { AccountError, AccountService, plainSecretStore, type SecretStore } from './account/accountService';
import { LocalGptClient } from './mcp/localGptClient';
import { WriteItMcpServer, type EditorContextReport } from './mcp/mcpServer';
import { ExportService } from './services/exportService';
import { ClaudeConnect } from './claude/claudeConnect';
import type { LibraryChooseResult, LibraryStatus } from '../src/types/document';
import type { AiAction, AppSettings } from '../src/types/document';

let mainWindow: BrowserWindow | null = null;
let db: WriteItDatabase;
let mcpServer: WriteItMcpServer;
let editorContext: EditorContextReport | null = null;
let account: AccountService;
let localGpt: LocalGptClient;
let claude: ClaudeConnect;
/** Folder the user picked for their documents; null until they choose one. */
let libraryPath: string | null = null;
let missingLibraryPath: string | null = null;
const ecosystem = new EcosystemBridge();
const exporter = new ExportService();

/** Encrypts the sign-in token with the operating system's keychain when it is available. */
const electronSecrets: SecretStore = {
  encrypt: (plain) =>
    safeStorage.isEncryptionAvailable()
      ? `enc:${safeStorage.encryptString(plain).toString('base64')}`
      : plainSecretStore.encrypt(plain),
  decrypt: (stored) => {
    if (!stored.startsWith('enc:')) return plainSecretStore.decrypt(stored);
    if (!safeStorage.isEncryptionAvailable()) return null;
    try {
      return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64'));
    } catch {
      return null;
    }
  },
};

/** Signing in is optional: it only unlocks LocalGPT. Documents are per device either way. */
function applyAccount(): void {
  const id = account.accountId();
  db.setOwner(id);
  if (id) ecosystem.setIdentity(id, account.status().user?.username ?? 'Writer');
  mainWindow?.webContents.send('account:changed', account.status());
}

const libraryConfigFile = () => path.join(app.getPath('userData'), 'library.json');

function readLibraryConfig(): string | null {
  try {
    const cfg = JSON.parse(fs.readFileSync(libraryConfigFile(), 'utf-8')) as { path?: string };
    return typeof cfg.path === 'string' && cfg.path ? cfg.path : null;
  } catch {
    return null;
  }
}

const isDirectory = (p: string) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Puts keyboard focus back in the page. Native dialogs can leave it behind on Windows. */
function refocus(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.focus();
  mainWindow.webContents.focus();
}

function libraryStatus(): LibraryStatus {
  return { path: libraryPath, needsSetup: !libraryPath, missingPath: missingLibraryPath };
}

async function loadDevServerWithRetry(win: BrowserWindow, url: string): Promise<void> {
  for (let i = 0; i < 20; i++) {
    try {
      await win.loadURL(url);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: '#0d100f',
    icon: fs.existsSync(path.join(__dirname, '../../build/icon.png')) ? path.join(__dirname, '../../build/icon.png') : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const isDev = process.argv.includes('--dev') || Boolean(process.env.VITE_DEV_SERVER_URL);
  if (isDev) {
    loadDevServerWithRetry(mainWindow, process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  // Keeps typing and clicking working after a dialog closes or the window comes back.
  mainWindow.on('focus', () => mainWindow?.webContents.focus());
}

app.whenReady().then(async () => {
  const legacyPath = resolveDatabasePath(app.getPath('userData'));
  const configured = readLibraryConfig();
  let dbPath: string | null = null;
  if (configured) {
    if (isDirectory(configured)) {
      libraryPath = configured;
      dbPath = path.join(configured, 'write_it.db');
    } else {
      missingLibraryPath = configured; // drive unplugged or folder renamed: ask again
    }
  } else if (fs.existsSync(legacyPath)) {
    dbPath = legacyPath; // documents from before the save-folder prompt stay readable
  }
  db = await WriteItDatabase.create(dbPath);
  const settings = db.getSettings();

  account = new AccountService(
    path.join(app.getPath('userData'), 'account.json'),
    electronSecrets,
    () => ecosystem.localGptEndpoint() ?? db.getSettings().localGptEndpoint
  );
  localGpt = new LocalGptClient(() => account.credentials());
  account.onChange(applyAccount);
  db.setOwner(account.accountId());
  // Confirms the saved sign-in is still valid (revoked from LocalGPT, password changed...).
  void account.validate();

  mcpServer = new WriteItMcpServer(
    db,
    (event) => {
      mainWindow?.webContents.send('mcp:ui-event', event);
    },
    () => editorContext
  );

  claude = new ClaudeConnect({
    userDataDir: app.getPath('userData'),
    getPort: () => db.getSettings().mcpPort,
    isBridgeRunning: () => mcpServer.isRunning(),
    shimSource: path.join(__dirname, 'mcp', 'claudeStdio.js'),
    isPackaged: app.isPackaged,
    execPath: process.execPath,
    storeMode: process.platform === 'win32' && Boolean((process as NodeJS.Process & { windowsStore?: boolean }).windowsStore),
    reveal: (file) => shell.showItemInFolder(file),
  });

  if (settings.mcpEnabled) {
    mcpServer.startHttpBridge(settings.mcpPort, {
      accountId: () => account.accountId(),
      accountOfCaller: (token) => account.accountOfCaller(token),
      claudeKey: () => claude.keyValue(),
    });
    ecosystem.registerWriteIt(settings.mcpPort, db.getPath() ?? '', settings.ekyraWorkspacePath);
  }

  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  mcpServer?.stop();
  db?.close();
  if (process.platform !== 'darwin') app.quit();
});

function registerIpcHandlers(): void {
  ipcMain.handle('account:status', () => account.status());
  ipcMain.handle('account:probe', (_e, endpoint?: string) => account.probe(endpoint));
  ipcMain.handle(
    'account:sign-in',
    async (_e, mode: 'login' | 'register', username: string, password: string, endpoint?: string) => {
      try {
        return { ok: true as const, status: await account.signIn(mode, username, password, endpoint) };
      } catch (error) {
        const message = error instanceof AccountError ? error.message : 'Could not sign in.';
        return { ok: false as const, error: message };
      }
    }
  );
  ipcMain.handle('account:sign-out', () => account.signOut());

  ipcMain.handle('docs:list', (_e, filter) => db.listDocuments(filter));
  ipcMain.handle('docs:get', (_e, id: string) => db.getDocument(id));
  ipcMain.handle('docs:create', (_e, input) => db.createDocument(input));
  ipcMain.handle('docs:update', (_e, id: string, patch) => db.updateDocument(id, patch));
  ipcMain.handle('docs:duplicate', (_e, id: string) => db.duplicateDocument(id));
  ipcMain.handle('docs:delete', (_e, id: string) => db.deleteDocument(id));
  ipcMain.handle('docs:revisions', (_e, id: string) => db.listRevisions(id));
  ipcMain.handle('docs:restore', (_e, docId: string, revId: string) =>
    db.restoreRevision(docId, revId)
  );

  ipcMain.handle('folders:list', () => db.listFolders());
  ipcMain.handle('folders:create', (_e, name: string, parentId?: string | null) =>
    db.createFolder(name, parentId ?? null)
  );

  ipcMain.handle('folders:delete', (_e, id: string, opts?: { deleteDocuments?: boolean }) =>
    db.deleteFolder(id, opts)
  );

  ipcMain.handle('library:status', () => libraryStatus());
  ipcMain.handle('library:choose', async (): Promise<LibraryChooseResult> => {
    if (!mainWindow) return { canceled: true };
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose where Write It saves your documents',
      defaultPath: app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    refocus();
    if (picked.canceled || !picked.filePaths.length) return { canceled: true };
    const folder = picked.filePaths[0];
    try {
      // Make sure we can really write there before moving anything.
      const probe = path.join(folder, `.write-it-test-${process.pid}`);
      fs.writeFileSync(probe, 'ok');
      fs.rmSync(probe, { force: true });
    } catch {
      return { ok: false, error: "Write It can't save to that folder. Pick another one, or check its permissions." };
    }
    try {
      const target = path.join(folder, 'write_it.db');
      const mode = db.getPath() === target ? 'opened' : db.relocate(target);
      libraryPath = folder;
      missingLibraryPath = null;
      fs.mkdirSync(app.getPath('userData'), { recursive: true });
      fs.writeFileSync(libraryConfigFile(), JSON.stringify({ path: folder }), 'utf-8');
      const settings = db.getSettings();
      ecosystem.registerWriteIt(settings.mcpPort, target, settings.ekyraWorkspacePath);
      return { ok: true, path: folder, mode };
    } catch (err) {
      return { ok: false, error: `Couldn't start saving there: ${(err as Error).message}` };
    }
  });
  ipcMain.handle('library:reveal', async () => {
    if (libraryPath) await shell.openPath(libraryPath);
  });

  ipcMain.handle('claude:status', () => claude.status());
  ipcMain.handle('claude:connect', () => claude.connect());
  ipcMain.handle('claude:disconnect', () => claude.disconnect());

  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettings>) => {
    const saved = db.saveSettings(patch);
    ecosystem.registerWriteIt(saved.mcpPort, db.getPath() ?? '', saved.ekyraWorkspacePath);
    return saved;
  });

  ipcMain.handle('ai:run', async (_e, payload: {
    documentId: string;
    action: AiAction;
    text: string;
    prompt?: string;
    tone?: string;
  }) => {
    const settings = db.getSettings();
    const result = await localGpt.runAction({
      ...payload,
      model: settings.localGptModel,
    });
    db.logActivity({
      documentId: payload.documentId,
      actor: 'localgpt',
      action: payload.action,
      summary: `Generated preview (${result.length} chars) using ${settings.localGptModel}`,
    });
    return { text: result, model: settings.localGptModel };
  });

  ipcMain.on('context:update', (_event, context: EditorContextReport) => {
    editorContext = {
      documentId: typeof context?.documentId === 'string' ? context.documentId : null,
      selection: typeof context?.selection === 'string' ? context.selection : '',
      unsaved: Boolean(context?.unsaved),
    };
  });

  ipcMain.handle('ecosystem:status', async () => {
    const settings = db.getSettings();
    const health = await localGpt.checkHealth(account.status().endpoint);
    return ecosystem.getStatus(
      health.connected,
      health.models,
      mcpServer.isRunning(),
      settings.mcpPort
    );
  });

  ipcMain.handle('activity:list', (_e, documentId?: string) => db.getActivityLog(documentId));

  ipcMain.handle('file:export', async (_e, payload: {
    format: 'docx' | 'pdf' | 'markdown' | 'txt';
    title: string;
    plainText: string;
    html: string;
    json?: Record<string, unknown>;
  }) => {
    if (!mainWindow) return { canceled: true };
    const safeTitle = payload.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'Document';
    const fileName = `${safeTitle}.${payload.format === 'markdown' ? 'md' : payload.format}`;
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: libraryPath ? path.join(libraryPath, fileName) : fileName,
    });
    refocus();
    if (canceled || !filePath) return { canceled: true };

    if (payload.format === 'docx') await exporter.exportToDocx(payload.title, payload.plainText, filePath, payload.json);
    if (payload.format === 'pdf') await exporter.exportToPdf(mainWindow, filePath);
    if (payload.format === 'markdown') exporter.exportToMarkdown(payload.html, filePath, payload.json);
    if (payload.format === 'txt') exporter.exportToTxt(payload.plainText, filePath);

    return { canceled: false, filePath };
  });

  ipcMain.handle('file:import', async () => {
    if (!mainWindow) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      defaultPath: libraryPath ?? undefined,
      filters: [{ name: 'Documents', extensions: ['docx', 'md', 'txt'] }],
    });
    refocus();
    if (canceled || !filePaths.length) return null;
    return exporter.importFile(filePaths[0]);
  });
}
