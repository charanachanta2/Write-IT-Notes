import React, { useCallback, useEffect, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { Check, Sparkles, X } from 'lucide-react';
import type { AiPreviewState, AppSettings, WriteItDocument } from '../types/document';
import { resolveFontStack } from '../lib/fonts';
import { imageFileToDataUrl, isImageFile } from '../lib/images';
import { useDialogs } from '../lib/dialogs';
import { EXTENSIONS } from '../editor/extensions';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'unsaved' | 'error';

interface EditorCanvasProps {
  document: WriteItDocument | null;
  /** Bumped when the document is changed from outside (MCP, restore) so the editor reloads it. */
  reloadToken: number;
  /** HTML to load instead of the stored content (used right after an import). */
  initialHtml?: string;
  settings: AppSettings;
  focusMode: boolean;
  aiPreview: AiPreviewState | null;
  onContentChange: (docId: string, json: Record<string, unknown>, plainText: string) => void;
  onApplyAiPreview: () => void;
  onDiscardAiPreview: () => void;
  onCreateDoc: () => void;
  onEditorChange: (editor: Editor | null) => void;
}

/** If a document ever holds content the editor can't read, show a message instead of a dead window. */
class EditorBoundary extends React.Component<{ children: React.ReactNode; resetKey: string }, { failed: string | null }> {
  state = { failed: null as string | null };
  static getDerivedStateFromError(err: Error) {
    return { failed: err.message };
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: null });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="rounded-xl border border-line bg-card p-5 text-[13px] text-mute">
        <p className="font-medium text-ink">This document could not be opened.</p>
        <p className="mt-1">{this.state.failed}</p>
        <p className="mt-2">Pick another document, or restore an earlier version from the history panel.</p>
      </div>
    );
  }
}

const DocumentEditor: React.FC<{
  docId: string;
  content: Record<string, unknown> | string;
  fromImport: boolean;
  onContentChange: EditorCanvasProps['onContentChange'];
  onEditorChange: EditorCanvasProps['onEditorChange'];
}> = ({ docId, content, fromImport, onContentChange, onEditorChange }) => {
  const changeRef = useRef(onContentChange);
  changeRef.current = onContentChange;
  const dialogs = useDialogs();
  const editorRef = useRef<Editor | null>(null);

  const addImages = (files: File[]) => {
    void (async () => {
      for (const f of files) {
        try {
          const { src, alt } = await imageFileToDataUrl(f);
          editorRef.current?.chain().focus().setImage({ src, alt }).run();
        } catch (err) {
          await dialogs.alert('Could not add the picture', (err as Error).message);
        }
      }
    })();
  };

  const editor = useEditor(
    {
      extensions: EXTENSIONS,
      content,
      autofocus: fromImport ? false : 'end',
      editorProps: {
        handlePaste: (_view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter(isImageFile);
          if (!files.length) return false;
          addImages(files);
          return true;
        },
        handleDrop: (_view, event) => {
          const files = Array.from((event as DragEvent).dataTransfer?.files ?? []).filter(isImageFile);
          if (!files.length) return false;
          addImages(files);
          return true;
        },
      },
      onCreate: ({ editor: ed }) => {
        editorRef.current = ed;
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

export const EditorCanvas: React.FC<EditorCanvasProps> = ({
  document: doc,
  reloadToken,
  initialHtml,
  settings,
  focusMode,
  aiPreview,
  onContentChange,
  onApplyAiPreview,
  onDiscardAiPreview,
  onCreateDoc,
  onEditorChange,
}) => {
  const scroller = useRef<HTMLDivElement>(null);
  const liveEditor = useRef<Editor | null>(null);
  const reportEditor = useCallback(
    (ed: Editor | null) => {
      liveEditor.current = ed;
      onEditorChange(ed);
    },
    [onEditorChange]
  );

  return (
    <main className={`flex min-w-0 flex-1 flex-col bg-main ${focusMode ? 'focus-mode' : ''}`}>
      {aiPreview && (
        <div className="no-print mx-auto mb-2 mt-3 w-full max-w-[680px] rounded-xl border border-accent/40 bg-accent/10 p-4 text-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium text-accent">
              <Sparkles className="h-4 w-4" />
              <span>
                LocalGPT preview · {aiPreview.action} · {aiPreview.model}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={onApplyAiPreview} className="inline-flex items-center gap-1 rounded-lg bg-inverse px-3 py-1 text-xs font-medium text-inverse-ink">
                <Check className="h-3.5 w-3.5" /> Apply
              </button>
              <button onClick={onDiscardAiPreview} className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1 text-xs text-ink hover:bg-card-hover">
                <X className="h-3.5 w-3.5" /> Discard
              </button>
            </div>
          </div>
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap font-serif text-[15px] leading-relaxed text-ink">{aiPreview.generatedText}</p>
        </div>
      )}

      {doc ? (
        <div
          ref={scroller}
          className="flex-1 cursor-text overflow-y-auto px-8 pt-8"
          // Clicking the empty space around the page puts the cursor in the document.
          onMouseDown={(e) => {
            if (e.target === scroller.current) {
              e.preventDefault();
              liveEditor.current?.commands.focus('end');
            }
          }}
        >
          <div
            className="page mx-auto w-full max-w-[680px]"
            style={{ fontFamily: resolveFontStack(settings.fontFamily), '--page-size': `${settings.fontSize || 17}px` } as React.CSSProperties}
          >
            <EditorBoundary resetKey={`${doc.id}:${reloadToken}`}>
              <DocumentEditor
                key={`${doc.id}:${reloadToken}`}
                docId={doc.id}
                content={initialHtml ?? doc.content}
                fromImport={Boolean(initialHtml)}
                onContentChange={onContentChange}
                onEditorChange={reportEditor}
              />
            </EditorBoundary>
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-mute">
          <p className="font-serif text-lg">Nothing open yet.</p>
          <button onClick={onCreateDoc} className="rounded-full bg-inverse px-5 py-2 text-[13px] font-medium text-inverse-ink">
            New document
          </button>
        </div>
      )}
    </main>
  );
};
