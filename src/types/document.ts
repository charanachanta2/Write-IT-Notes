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
  /** When false, nothing is saved until the user presses Save / Ctrl+S (or switches document or closes). */
  autosaveEnabled: boolean;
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

/* ───────── Rich content shared by the editor, the MCP tools and the exporters ───────── */

export type ChartKind = 'bar' | 'line' | 'pie';

/** Attributes of the editor's `chart` node. Stored as-is in the document JSON. */
export interface ChartData {
  chartType: ChartKind;
  title: string;
  labels: string[];
  series: Array<{ name: string; values: number[] }>;
}

/* ───────── Where documents are saved ───────── */

export interface LibraryStatus {
  /** Folder that holds the documents database. null until the user picks one. */
  path: string | null;
  /** True until the user has chosen a save folder (desktop app only). */
  needsSetup: boolean;
  /** A previously chosen folder that can no longer be found (drive unplugged, renamed...). */
  missingPath: string | null;
}

export type LibraryChooseResult =
  | { canceled: true }
  | { ok: true; path: string; mode: 'created' | 'copied' | 'opened' }
  | { ok: false; error: string };

/* ───────── Claude (Desktop / Code) connection ───────── */

export interface ClaudeConnectStatus {
  /** False in the browser preview. */
  available: boolean;
  /** Full path of claude_desktop_config.json on this computer. */
  configPath: string;
  configExists: boolean;
  /** A "write-it" entry exists in Claude's config. */
  connected: boolean;
  /** That entry already matches what Write It would write now. */
  upToDate: boolean;
  serverName: string;
  /** The JSON users can paste inside "mcpServers" by hand. */
  snippet: string;
  /** One-line command for Claude Code. */
  claudeCodeCommand: string;
  /** Write It's local bridge is listening, which Claude needs to reach the documents. */
  bridgeRunning: boolean;
  port: number;
}

export type ClaudeConnectResult =
  | { ok: true; status: ClaudeConnectStatus; message: string }
  | { ok: false; error: string };
