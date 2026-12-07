import React from 'react';
import {
  AlertCircle,
  BookOpen,
  Cable,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  Plus,
  Settings,
  Sparkles,
  Save,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import type { WriteItDocument } from '../types/document';
import type { SaveStatus } from './EditorCanvas';
import { TitleInput } from './TitleInput';

export type ToolPanel = 'ai' | 'outline' | 'revisions' | 'export' | 'connect' | 'info';

export const TOOLS: Array<{ id: ToolPanel; title: string; icon: LucideIcon }> = [
  { id: 'ai', title: 'LocalGPT assistant', icon: Sparkles },
  { id: 'outline', title: 'Outline', icon: BookOpen },
  { id: 'revisions', title: 'Version history', icon: Layers },
  { id: 'export', title: 'Import & export', icon: Upload },
  { id: 'connect', title: 'Connections (Claude, LocalGPT)', icon: Cable },
  { id: 'info', title: 'Info & shortcuts', icon: Info },
];

const iconBtn =
  'flex h-8 w-8 items-center justify-center rounded-lg text-mute transition-colors hover:bg-card-hover hover:text-ink';

interface TopBarProps {
  doc: WriteItDocument | null;
  saveStatus: SaveStatus;
  /** Autosave is off: show a Save button. */
  manualSave: boolean;
  onSave: () => void;
  /** LocalGPT is only offered once the user has signed in. */
  localGptAvailable: boolean;
  focusMode: boolean;
  sidebarCollapsed: boolean;
  activePanel: ToolPanel | null;
  onPanelChange: (p: ToolPanel | null) => void;
  onExpandSidebar: () => void;
  onToggleFocusMode: () => void;
  onTitleChange: (t: string) => void;
  onOpenSettings: () => void;
  onNewDoc: () => void;
}

/** The old right-hand tool rail now lives here, along the top. */
export const TopBar: React.FC<TopBarProps> = ({
  doc,
  saveStatus,
  manualSave,
  onSave,
  localGptAvailable,
  focusMode,
  sidebarCollapsed,
  activePanel,
  onPanelChange,
  onExpandSidebar,
  onToggleFocusMode,
  onTitleChange,
  onOpenSettings,
  onNewDoc,
}) => {
  const statusText = { idle: '', saving: 'Saving…', saved: 'Saved', unsaved: 'Unsaved changes', error: 'Not saved' }[saveStatus];

  return (
    <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 px-4">
      <div className="flex min-w-0 items-center gap-2">
        {!focusMode && sidebarCollapsed && (
          <button title="Show sidebar" aria-label="Show sidebar" onClick={onExpandSidebar} className={iconBtn}>
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}
        {doc && (
          <>
            <TitleInput key={doc.id} value={doc.title} onCommit={onTitleChange} />
            <span
              aria-live="polite"
              className={`flex shrink-0 items-center gap-1 text-[11.5px] ${saveStatus === 'error' ? 'text-danger' : 'text-mute'}`}
            >
              {saveStatus === 'error' && <AlertCircle className="h-3 w-3" />}
              {statusText}
            </span>
            {manualSave && (
              <button
                onClick={onSave}
                disabled={saveStatus === 'saved' || saveStatus === 'idle'}
                className="ml-1 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[12px] text-ink hover:bg-card-hover disabled:opacity-40"
              >
                <Save className="h-3.5 w-3.5" /> Save
              </button>
            )}
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {!focusMode &&
          TOOLS.filter((t) => t.id !== 'ai' || localGptAvailable).map(({ id, title, icon: Icon }) => (
            <button
              key={id}
              title={title}
              aria-label={title}
              aria-pressed={activePanel === id}
              onClick={() => onPanelChange(activePanel === id ? null : id)}
              className={`${iconBtn} ${activePanel === id ? '!bg-card-hover !text-ink' : ''}`}
            >
              <Icon className="h-[17px] w-[17px]" strokeWidth={1.8} />
            </button>
          ))}
        {!focusMode && <span className="mx-1.5 h-5 w-px bg-line" />}
        {!focusMode && (
          <button title="Settings" aria-label="Settings" onClick={onOpenSettings} className={iconBtn}>
            <Settings className="h-[17px] w-[17px]" strokeWidth={1.8} />
          </button>
        )}
        <button
          title={focusMode ? 'Leave focus mode (Esc)' : 'Focus mode'}
          aria-label="Focus mode"
          onClick={onToggleFocusMode}
          className={iconBtn}
        >
          {focusMode ? <Minimize2 className="h-[17px] w-[17px]" /> : <Maximize2 className="h-[17px] w-[17px]" />}
        </button>
        {!focusMode && (
          <button
            title="New document"
            onClick={onNewDoc}
            className="ml-2 inline-flex h-8 items-center gap-1.5 rounded-lg bg-inverse px-3 text-[12.5px] font-medium text-inverse-ink hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> New
          </button>
        )}
      </div>
    </header>
  );
};
