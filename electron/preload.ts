import { contextBridge, ipcRenderer } from 'electron';
import type { AiAction, AppSettings } from '../src/types/document';

export const writeItApi = {
  account: {
    status: () => ipcRenderer.invoke('account:status'),
    probe: (endpoint?: string) => ipcRenderer.invoke('account:probe', endpoint),
    signIn: (mode: 'login' | 'register', username: string, password: string, endpoint?: string) =>
      ipcRenderer.invoke('account:sign-in', mode, username, password, endpoint),
    signOut: () => ipcRenderer.invoke('account:sign-out'),
    onChange: (callback: (status: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => callback(data);
      ipcRenderer.on('account:changed', listener);
      return () => ipcRenderer.removeListener('account:changed', listener);
    },
  },
  docs: {
    list: (filter?: { query?: string; folderId?: string | null; draftsOnly?: boolean }) =>
      ipcRenderer.invoke('docs:list', filter),
    get: (id: string) => ipcRenderer.invoke('docs:get', id),
    create: (input: { title?: string; content?: Record<string, unknown>; plainText?: string; isDraft?: boolean }) =>
      ipcRenderer.invoke('docs:create', input),
    update: (id: string, patch: Record<string, unknown>) =>
      ipcRenderer.invoke('docs:update', id, patch),
    duplicate: (id: string) => ipcRenderer.invoke('docs:duplicate', id),
    delete: (id: string) => ipcRenderer.invoke('docs:delete', id),
    revisions: (id: string) => ipcRenderer.invoke('docs:revisions', id),
    restore: (docId: string, revId: string) => ipcRenderer.invoke('docs:restore', docId, revId),
  },
  folders: {
    list: () => ipcRenderer.invoke('folders:list'),
    create: (name: string, parentId?: string | null) =>
      ipcRenderer.invoke('folders:create', name, parentId),
    delete: (id: string, opts?: { deleteDocuments?: boolean }) => ipcRenderer.invoke('folders:delete', id, opts),
  },
  library: {
    status: () => ipcRenderer.invoke('library:status'),
    choose: () => ipcRenderer.invoke('library:choose'),
    reveal: () => ipcRenderer.invoke('library:reveal'),
  },
  claude: {
    status: () => ipcRenderer.invoke('claude:status'),
    connect: () => ipcRenderer.invoke('claude:connect'),
    disconnect: () => ipcRenderer.invoke('claude:disconnect'),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', patch),
  },
  ai: {
    run: (payload: {
      documentId: string;
      action: AiAction;
      text: string;
      prompt?: string;
      tone?: string;
    }) => ipcRenderer.invoke('ai:run', payload),
  },
  context: {
    update: (context: unknown) => ipcRenderer.send('context:update', context),
  },
  ecosystem: {
    status: () => ipcRenderer.invoke('ecosystem:status'),
    activity: (documentId?: string) => ipcRenderer.invoke('activity:list', documentId),
    onMcpEvent: (callback: (event: unknown) => void) => {
      const listener = (_e: unknown, data: unknown) => callback(data);
      ipcRenderer.on('mcp:ui-event', listener);
      return () => ipcRenderer.removeListener('mcp:ui-event', listener);
    },
  },
  file: {
    export: (payload: {
      format: 'docx' | 'pdf' | 'markdown' | 'txt';
      title: string;
      plainText: string;
      html: string;
      json?: Record<string, unknown>;
    }) => ipcRenderer.invoke('file:export', payload),
    import: () => ipcRenderer.invoke('file:import'),
  },
};

contextBridge.exposeInMainWorld('writeIt', writeItApi);
