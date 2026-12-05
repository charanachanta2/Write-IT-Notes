import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import path from 'node:path';
import { WriteItDatabase, resolveDatabasePath } from './db/database';
import { EcosystemBridge } from './mcp/ecosystemBridge';
import { AccountError, AccountService, plainSecretStore, type SecretStore } from './account/accountService';
import { LocalGptClient } from './mcp/localGptClient';
import { WriteItMcpServer, type EditorContextReport } from './mcp/mcpServer';
import { ExportService } from './services/exportService';
import type { AiAction, AppSettings } from '../src/types/document';

let mainWindow: BrowserWindow | null = null;
let db: WriteItDatabase;
let mcpServer: WriteItMcpServer;
let editorContext: EditorContextReport | null = null;
let account: AccountService;
let localGpt: LocalGptClient;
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

/** Shows this account's documents; moves pre-account documents to the first account. */
function applyAccount(): void {
  const id = account.accountId();
  db.setOwner(id);
  if (id) {
    db.adoptLocalData(id);
    ecosystem.setIdentity(id, account.status().user?.username ?? 'Writer');
  }
  mainWindow?.webContents.send('account:changed', account.status());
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
    backgroundColor: '#08080a',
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
}

app.whenReady().then(async () => {
  const dbPath = resolveDatabasePath(app.getPath('userData'));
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
  if (account.accountId()) db.adoptLocalData(account.accountId()!);
  // Confirms the saved sign-in is still valid (revoked from LocalGPT, password changed...).
  void account.validate();

  mcpServer = new WriteItMcpServer(
    db,
    (event) => {
      mainWindow?.webContents.send('mcp:ui-event', event);
    },
    () => editorContext
  );

  if (settings.mcpEnabled) {
    mcpServer.startHttpBridge(settings.mcpPort, {
      accountId: () => account.accountId(),
      accountOfCaller: (token) => account.accountOfCaller(token),
    });
    ecosystem.registerWriteIt(settings.mcpPort, dbPath, settings.ekyraWorkspacePath);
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

  ipcMain.handle('settings:get', () => db.getSettings());
  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettings>) => {
    const saved = db.saveSettings(patch);
    ecosystem.registerWriteIt(
      saved.mcpPort,
      resolveDatabasePath(app.getPath('userData')),
      saved.ekyraWorkspacePath
    );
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
  }) => {
    if (!mainWindow) return { canceled: true };
    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `${payload.title}.${payload.format === 'markdown' ? 'md' : payload.format}`,
    });
    if (canceled || !filePath) return { canceled: true };

    if (payload.format === 'docx') await exporter.exportToDocx(payload.title, payload.plainText, filePath);
    if (payload.format === 'pdf') await exporter.exportToPdf(mainWindow, filePath);
    if (payload.format === 'markdown') exporter.exportToMarkdown(payload.html, filePath);
    if (payload.format === 'txt') exporter.exportToTxt(payload.plainText, filePath);

    return { canceled: false, filePath };
  });

  ipcMain.handle('file:import', async () => {
    if (!mainWindow) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Documents', extensions: ['docx', 'md', 'txt'] }],
    });
    if (canceled || !filePaths.length) return null;
    return exporter.importFile(filePaths[0]);
  });
}
