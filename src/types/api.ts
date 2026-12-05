import type { AccountProbe, AccountStatus } from './account';
import type {
  ActivityLogEntry,
  AiAction,
  AppSettings,
  DocumentRevision,
  EcosystemStatus,
  Folder,
  WriteItDocument,
} from './document';

export type ExportFormat = 'docx' | 'pdf' | 'markdown' | 'txt';

export interface DocFilter {
  query?: string;
  folderId?: string | null;
  draftsOnly?: boolean;
}

export interface DocUpdatePatch {
  title?: string;
  content?: Record<string, unknown>;
  plainText?: string;
  folderId?: string | null;
  isDraft?: boolean;
  revisionSource?: DocumentRevision['source'];
}

export interface ImportedFile {
  title: string;
  html: string;
  plainText: string;
}

export interface McpUiEvent {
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
}

/** What the editor reports so LocalGPT can answer "what is open?". */
export interface EditorContext {
  documentId: string | null;
  selection: string;
  unsaved: boolean;
}

/** The single API surface the React UI talks to (Electron IPC or the browser fallback). */
export type SignInResult = { ok: true; status: AccountStatus } | { ok: false; error: string };

export interface WriteItApi {
  account: {
    status(): Promise<AccountStatus>;
    probe(endpoint?: string): Promise<AccountProbe>;
    signIn(mode: 'login' | 'register', username: string, password: string, endpoint?: string): Promise<SignInResult>;
    signOut(): Promise<AccountStatus>;
    onChange(callback: (status: AccountStatus) => void): () => void;
  };
  docs: {
    list(filter?: DocFilter): Promise<WriteItDocument[]>;
    get(id: string): Promise<WriteItDocument | null>;
    create(input: {
      title?: string;
      content?: Record<string, unknown>;
      plainText?: string;
      folderId?: string | null;
      isDraft?: boolean;
    }): Promise<WriteItDocument>;
    update(id: string, patch: DocUpdatePatch): Promise<WriteItDocument | null>;
    duplicate(id: string): Promise<WriteItDocument | null>;
    delete(id: string): Promise<boolean>;
    revisions(id: string): Promise<DocumentRevision[]>;
    restore(docId: string, revId: string): Promise<WriteItDocument | null>;
  };
  folders: {
    list(): Promise<Folder[]>;
    create(name: string, parentId?: string | null): Promise<Folder>;
  };
  settings: {
    get(): Promise<AppSettings>;
    save(patch: Partial<AppSettings>): Promise<AppSettings>;
  };
  ai: {
    run(payload: {
      documentId: string;
      action: AiAction;
      text: string;
      prompt?: string;
      tone?: string;
    }): Promise<{ text: string; model: string }>;
  };
  context: {
    update(context: EditorContext): void;
  };
  ecosystem: {
    status(): Promise<EcosystemStatus>;
    activity(documentId?: string): Promise<ActivityLogEntry[]>;
    onMcpEvent(callback: (event: McpUiEvent) => void): () => void;
  };
  file: {
    export(payload: {
      format: ExportFormat;
      title: string;
      plainText: string;
      html: string;
    }): Promise<{ canceled: boolean; filePath?: string }>;
    import(): Promise<ImportedFile | null>;
  };
}
