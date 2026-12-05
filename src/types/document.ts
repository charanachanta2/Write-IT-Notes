export type ThemeMode = 'dark' | 'light';
export type PageSize = 'A4' | 'Letter' | 'Custom';
export type PageOrientation = 'portrait' | 'landscape';

export type AiAction =
  | 'generate'
  | 'continue'
  | 'rewrite'
  | 'improve'
  | 'grammar'
  | 'summarize'
  | 'expand'
  | 'change_tone'
  | 'explain';

export interface PageSettings {
  size: PageSize;
  orientation: PageOrientation;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  pageBackground?: string;
}

export interface WriteItDocument {
  id: string;
  title: string;
  content: Record<string, unknown>; // Tiptap JSON
  plainText: string;
  folderId: string | null;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  ownerId: string;
  format: 'native';
  version: number;
  pageSettings: PageSettings;
  collaboratorAvatar?: string | null;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
}

export interface DocumentRevision {
  id: string;
  documentId: string;
  version: number;
  title: string;
  content: Record<string, unknown>;
  createdAt: string;
  source: 'autosave' | 'manual' | 'ai_apply' | 'restore';
}

export interface AppSettings {
  theme: ThemeMode;
  fontFamily: string;
  fontSize: number;
  localGptEndpoint: string;
  localGptModel: string;
  ekyraWorkspacePath: string;
  mcpEnabled: boolean;
  mcpPort: number;
  autosaveIntervalMs: number;
}

export interface AiPreviewState {
  action: AiAction;
  originalText: string;
  generatedText: string;
  selectionRange: { from: number; to: number } | null;
  model: string;
}

export interface EcosystemStatus {
  localGptConnected: boolean;
  localGptModels: string[];
  mcpServerRunning: boolean;
  mcpPort: number;
  ekyraIdentity: {
    userId: string;
    displayName: string;
    workspacePath: string;
  };
  linkedApps: {
    rynIdeDetected: boolean;
    localGptDetected: boolean;
  };
}

export interface ActivityLogEntry {
  id: string;
  documentId: string;
  actor: 'user' | 'localgpt' | 'mcp_client';
  action: string;
  summary: string;
  createdAt: string;
}
