import React, { useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableHeader from '@tiptap/extension-table-header';
import TableCell from '@tiptap/extension-table-cell';
import Placeholder from '@tiptap/extension-placeholder';
import { AlertCircle, Check, FileText, PanelLeftOpen, PanelRightOpen, Sparkles, X } from 'lucide-react';
import type { AiPreviewState, AppSettings, WriteItDocument } from '../types/document';
import { resolveFontStack } from '../lib/fonts';
import { Avatar } from './Avatar';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

interface EditorCanvasProps {
  document: WriteItDocument | null;
  /** Bumped when the document is changed from outside (MCP, restore) so the editor reloads it. */
  reloadToken: number;
  /** HTML to load instead of the stored content (used right after an import). */
  initialHtml?: string;
  settings: AppSettings;
  focusMode: boolean;
  sidebarCollapsed: boolean;
  railCollapsed: boolean;
  saveStatus: SaveStatus;
  aiPreview: AiPreviewState | null;
  onToggleFocusMode: () => void;
  onExpandSidebar: () => void;
  onExpandRail: () => void;
  onTitleChange: (title: string) => void;
  onContentChange: (docId: string, json: Record<string, unknown>, plainText: string) => void;
  onApplyAiPreview: () => void;
  onDiscardAiPreview: () => void;
  onCreateDoc: () => void;
  onEditorChange: (editor: Editor | null) => void;
}

const EXTENSIONS = [
  StarterKit,
  Underline,
  TextStyle,
  Color,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Link.configure({ openOnClick: false, autolink: true }),
  Image,
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader,
  TableCell,
  Placeholder.configure({ placeholder: 'Start writing, or select text to ask LocalGPT…' }),
];

/**
 * One editor instance per document (the parent gives it a `key`). That removes the old bug where the
 * change handler stayed bound to the first render — before any document was selected — so nothing saved.
 */
const DocumentEditor: React.FC<{
  docId: string;
  content: Record<string, unknown> | string;
  fromImport: boolean;
  onContentChange: EditorCanvasProps['onContentChange'];
  onEditorChange: EditorCanvasProps['onEditorChange'];
}> = ({ docId, content, fromImport, onContentChange, onEditorChange }) => {
  const changeRef = useRef(onContentChange);
  changeRef.current = onContentChange;

  const editor = useEditor(
    {
      extensions: EXTENSIONS,
      content,
      autofocus: fromImport ? false : 'end',
      onCreate: ({ editor: ed }) => {
        // Imported HTML is not in the database yet — persist it right away.
        if (fromImport) changeRef.current(docId, ed.getJSON() as Record<string, unknown>, ed.getText());
      },
      onUpdate: ({ editor: ed }) => {
        changeRef.current(docId, ed.getJSON() as Record<string, unknown>, ed.getText());
      },
    },
    []
  );

  useEffect(() => {
    onEditorChange(editor);
    return () => onEditorChange(null);
  }, [editor, onEditorChange]);

  return <EditorContent editor={editor} />;
};

const TitleInput: React.FC<{ value: string; onCommit: (t: string) => void }> = ({ value, onCommit }) => {
  const [text, setText] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Follow renames made elsewhere (sidebar), but never fight the user while they type.
  useEffect(() => {
    if (document.activeElement !== ref.current) setText(value);
  }, [value]);

  const latest = useRef({ text, value, onCommit });
  latest.current = { text, value, onCommit };

  const commit = (t: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (t !== value) onCommit(t.trim() || 'Untitled');
  };

  // Switching documents within the debounce window must not lose the rename.
  useEffect(
    () => () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      const { text: t, value: v, onCommit: c } = latest.current;
      if (t !== v) c(t.trim() || 'Untitled');
    },
    []
  );

  return (
    <span className="doc-title">
      <input
        ref={ref}
        value={text}
        spellCheck={false}
        aria-label="Document title"
        onChange={(e) => {
          setText(e.target.value);
          if (timer.current) clearTimeout(timer.current);
          const t = e.target.value;
          timer.current = setTimeout(() => commit(t), 500);
        }}
        onBlur={() => commit(text)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        className="bg-transparent text-[14px] font-medium text-ink outline-none"
      />
    </span>
  );
};

const iconBtn =
  'rounded-lg p-1.5 text-mute transition-colors hover:bg-card-hover hover:text-ink';

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  document: doc,
  reloadToken,
  initialHtml,
  settings,
  focusMode,
  sidebarCollapsed,
  railCollapsed,
  saveStatus,
  aiPreview,
  onToggleFocusMode,
  onExpandSidebar,
  onExpandRail,
  onTitleChange,
  onContentChange,
  onApplyAiPreview,
  onDiscardAiPreview,
  onCreateDoc,
  onEditorChange,
}) => {
  const statusText =
    saveStatus === 'saving'
      ? 'Saving…'
      : saveStatus === 'saved'
      ? 'Saved'
      : saveStatus === 'error'
      ? 'Not saved'
      : '';

  return (
    <main className={`flex min-w-0 flex-1 flex-col bg-main ${focusMode ? 'focus-mode' : ''}`}>
      <header className="no-print flex h-16 shrink-0 items-center justify-between px-8">
        <div className="flex min-w-0 items-center gap-2">
          {!focusMode && sidebarCollapsed && (
            <button title="Expand sidebar" onClick={onExpandSidebar} className={`${iconBtn} -ml-2 mr-1`}>
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          )}
          {doc && (
            <>
              <FileText className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.8} />
              <TitleInput key={doc.id} value={doc.title} onCommit={onTitleChange} />
              <span
                aria-live="polite"
                className={`ml-2 flex items-center gap-1 text-[11.5px] ${
                  saveStatus === 'error' ? 'text-danger' : 'text-mute'
                }`}
              >
                {saveStatus === 'error' && <AlertCircle className="h-3 w-3" />}
                {statusText}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          {doc && <Avatar seed={doc.id} src={doc.collaboratorAvatar} size={30} />}
          <button
            onClick={onToggleFocusMode}
            className="rounded-full border border-line-strong px-4 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-card-hover"
          >
            {focusMode ? 'Exit focus mode' : 'Focus mode'}
          </button>
          {!focusMode && railCollapsed && (
            <button title="Expand toolbar" onClick={onExpandRail} className={`${iconBtn} -mr-2`}>
              <PanelRightOpen className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {aiPreview && (
        <div className="no-print mx-auto mb-2 w-full max-w-[680px] rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-accent">
              <Sparkles className="h-4 w-4" />
              <span>
                LocalGPT preview · {aiPreview.action} · {aiPreview.model}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onApplyAiPreview}
                className="inline-flex items-center gap-1 rounded-lg bg-inverse px-3 py-1 text-xs font-medium text-inverse-ink"
              >
                <Check className="h-3.5 w-3.5" /> Apply
              </button>
              <button
                onClick={onDiscardAiPreview}
                className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs text-ink hover:bg-card-hover"
              >
                <X className="h-3.5 w-3.5" /> Discard
              </button>
            </div>
          </div>
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-ink">
            {aiPreview.generatedText}
          </p>
        </div>
      )}

      {doc ? (
        <div className="flex-1 overflow-y-auto px-8 pt-6">
          <div
            className="page mx-auto w-full max-w-[640px]"
            style={
              {
                fontFamily: resolveFontStack(settings.fontFamily),
                '--page-size': `${settings.fontSize || 17}px`,
              } as React.CSSProperties
            }
          >
            <DocumentEditor
              key={`${doc.id}:${reloadToken}`}
              docId={doc.id}
              content={initialHtml ?? doc.content}
              fromImport={Boolean(initialHtml)}
              onContentChange={onContentChange}
              onEditorChange={onEditorChange}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-mute">
          <p className="font-serif text-lg">Nothing open yet.</p>
          <button
            onClick={onCreateDoc}
            className="rounded-full bg-inverse px-5 py-2 text-[13px] font-medium text-inverse-ink"
          >
            New document
          </button>
        </div>
      )}
    </main>
  );
};
