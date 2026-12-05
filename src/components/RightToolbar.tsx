import React, { useEffect, useReducer, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  CircleHelp,
  Code,
  Download,
  Highlighter,
  Info,
  Italic,
  Layers,
  Link2,
  List,
  ListOrdered,
  Minus,
  Network,
  PanelRightClose,
  Plus,
  Quote,
  Redo2,
  Settings,
  Sparkles,
  Strikethrough,
  Table,
  Type,
  Underline,
  Undo2,
  Upload,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AiAction, DocumentRevision, EcosystemStatus, WriteItDocument } from '../types/document';
import type { ExportFormat } from '../types/api';
import { countWords } from '../lib/fonts';

export type ToolPanel =
  | 'formatting'
  | 'ai'
  | 'outline'
  | 'ecosystem'
  | 'revisions'
  | 'export'
  | 'info'
  | 'help';

interface RightToolbarProps {
  editor: Editor | null;
  document: WriteItDocument | null;
  revisions: DocumentRevision[];
  ecosystemStatus: EcosystemStatus | null;
  aiLoading: boolean;
  activePanel: ToolPanel | null;
  onPanelChange: (p: ToolPanel | null) => void;
  onRunAi: (action: AiAction, prompt?: string, tone?: string) => void;
  onExport: (format: ExportFormat) => void;
  onImport: () => void;
  onRestoreRevision: (revisionId: string) => void;
  onOpenSettings: () => void;
  onNewDoc: () => void;
  onCollapse: () => void;
}

const AI_ACTIONS: Array<{ id: AiAction; label: string }> = [
  { id: 'generate', label: 'Generate' },
  { id: 'continue', label: 'Continue' },
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'improve', label: 'Improve' },
  { id: 'grammar', label: 'Fix grammar' },
  { id: 'summarize', label: 'Summarize' },
  { id: 'expand', label: 'Expand' },
  { id: 'change_tone', label: 'Change tone' },
  { id: 'explain', label: 'Explain' },
];

const RAIL: Array<{ id: ToolPanel; title: string; icon: LucideIcon }> = [
  { id: 'formatting', title: 'Text formatting', icon: Type },
  { id: 'ai', title: 'LocalGPT assistant', icon: Sparkles },
  { id: 'outline', title: 'Outline', icon: BookOpen },
  { id: 'ecosystem', title: 'EKYRA & MCP', icon: Network },
  { id: 'revisions', title: 'Version history', icon: Layers },
  { id: 'export', title: 'Import & export', icon: Upload },
  { id: 'info', title: 'Document info', icon: Info },
  { id: 'help', title: 'Shortcuts', icon: CircleHelp },
];

const PANEL_TITLES: Record<ToolPanel, string> = {
  formatting: 'Formatting',
  ai: 'LocalGPT',
  outline: 'Outline',
  ecosystem: 'EKYRA ecosystem',
  revisions: 'Version history',
  export: 'Import & export',
  info: 'Document info',
  help: 'Keyboard shortcuts',
};

/** Re-render whenever the editor's selection or content changes so active states stay correct. */
function useEditorTick(editor: Editor | null) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!editor) return;
    editor.on('transaction', tick);
    return () => void editor.off('transaction', tick);
  }, [editor]);
}

const cell = (active: boolean) =>
  `flex items-center justify-center rounded-lg border p-2 text-[12px] font-semibold transition-colors ${
    active
      ? 'border-line-strong bg-card-hover text-ink'
      : 'border-line text-mute hover:bg-card-hover hover:text-ink'
  }`;

const sectionLabel = 'mb-1.5 mt-4 text-[11px] font-medium uppercase tracking-wider text-faint first:mt-0';
const field =
  'w-full rounded-lg border border-line bg-card px-2.5 py-2 text-[12.5px] text-ink outline-none placeholder:text-faint focus:border-line-strong';

const FormattingPanel: React.FC<{ editor: Editor }> = ({ editor }) => {
  const chain = () => editor.chain().focus();
  const marks: Array<[string, LucideIcon, () => void, string]> = [
    ['bold', Bold, () => chain().toggleBold().run(), 'Bold'],
    ['italic', Italic, () => chain().toggleItalic().run(), 'Italic'],
    ['underline', Underline, () => chain().toggleUnderline().run(), 'Underline'],
    ['strike', Strikethrough, () => chain().toggleStrike().run(), 'Strikethrough'],
  ];
  const setLink = () => {
    const prev = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Link URL (leave empty to remove):', prev ?? 'https://');
    if (url === null) return;
    if (!url.trim()) chain().extendMarkRange('link').unsetLink().run();
    else chain().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  return (
    <div>
      <div className={sectionLabel}>Style</div>
      <div className="grid grid-cols-4 gap-1.5">
        {marks.map(([name, Icon, run, title]) => (
          <button key={name} title={title} onClick={run} className={cell(editor.isActive(name))}>
            <Icon className="h-4 w-4" />
          </button>
        ))}
      </div>
      <div className="mt-1.5 grid grid-cols-4 gap-1.5">
        <button title="Highlight" onClick={() => chain().toggleHighlight().run()} className={cell(editor.isActive('highlight'))}>
          <Highlighter className="h-4 w-4" />
        </button>
        <button title="Link" onClick={setLink} className={cell(editor.isActive('link'))}>
          <Link2 className="h-4 w-4" />
        </button>
        <button title="Inline code" onClick={() => chain().toggleCode().run()} className={cell(editor.isActive('code'))}>
          <Code className="h-4 w-4" />
        </button>
        <button title="Quote" onClick={() => chain().toggleBlockquote().run()} className={cell(editor.isActive('blockquote'))}>
          <Quote className="h-4 w-4" />
        </button>
      </div>

      <div className={sectionLabel}>Paragraph</div>
      <div className="grid grid-cols-4 gap-1.5">
        <button onClick={() => chain().setParagraph().run()} className={cell(editor.isActive('paragraph'))}>
          P
        </button>
        {([1, 2, 3] as const).map((lvl) => (
          <button
            key={lvl}
            onClick={() => chain().toggleHeading({ level: lvl }).run()}
            className={cell(editor.isActive('heading', { level: lvl }))}
          >
            H{lvl}
          </button>
        ))}
      </div>

      <div className={sectionLabel}>Align</div>
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['left', AlignLeft],
            ['center', AlignCenter],
            ['right', AlignRight],
          ] as const
        ).map(([dir, Icon]) => (
          <button
            key={dir}
            title={`Align ${dir}`}
            onClick={() => chain().setTextAlign(dir).run()}
            className={cell(editor.isActive({ textAlign: dir }))}
          >
            <Icon className="h-4 w-4" />
          </button>
        ))}
      </div>

      <div className={sectionLabel}>Insert</div>
      <div className="grid grid-cols-4 gap-1.5">
        <button title="Bullet list" onClick={() => chain().toggleBulletList().run()} className={cell(editor.isActive('bulletList'))}>
          <List className="h-4 w-4" />
        </button>
        <button title="Numbered list" onClick={() => chain().toggleOrderedList().run()} className={cell(editor.isActive('orderedList'))}>
          <ListOrdered className="h-4 w-4" />
        </button>
        <button
          title="Table"
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          className={cell(editor.isActive('table'))}
        >
          <Table className="h-4 w-4" />
        </button>
        <button title="Divider" onClick={() => chain().setHorizontalRule().run()} className={cell(false)}>
          <Minus className="h-4 w-4" />
        </button>
      </div>

      <div className={sectionLabel}>History</div>
      <div className="grid grid-cols-2 gap-1.5">
        <button title="Undo" disabled={!editor.can().undo()} onClick={() => chain().undo().run()} className={`${cell(false)} disabled:opacity-40`}>
          <Undo2 className="h-4 w-4" />
        </button>
        <button title="Redo" disabled={!editor.can().redo()} onClick={() => chain().redo().run()} className={`${cell(false)} disabled:opacity-40`}>
          <Redo2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl/Cmd + S', 'Save a checkpoint'],
  ['Ctrl/Cmd + B', 'Bold'],
  ['Ctrl/Cmd + I', 'Italic'],
  ['Ctrl/Cmd + U', 'Underline'],
  ['Ctrl/Cmd + Z', 'Undo'],
  ['Ctrl/Cmd + Shift + Z', 'Redo'],
  ['Ctrl/Cmd + Alt + 1–3', 'Headings'],
  ['Esc', 'Leave focus mode'],
];

export const RightToolbar: React.FC<RightToolbarProps> = ({
  editor,
  document: doc,
  revisions,
  ecosystemStatus,
  aiLoading,
  activePanel,
  onPanelChange,
  onRunAi,
  onExport,
  onImport,
  onRestoreRevision,
  onOpenSettings,
  onNewDoc,
  onCollapse,
}) => {
  const [aiPrompt, setAiPrompt] = useState('');
  const [tone, setTone] = useState('Professional');
  useEditorTick(editor);

  const toggle = (p: ToolPanel) => onPanelChange(activePanel === p ? null : p);

  const headings: Array<{ level: number; text: string; pos: number }> = [];
  editor?.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      headings.push({ level: Number(node.attrs.level || 1), text: node.textContent || 'Untitled heading', pos });
    }
  });

  const text = editor?.getText() ?? doc?.plainText ?? '';
  const words = countWords(text);

  return (
    <div className="no-print flex h-full shrink-0 bg-side">
      {activePanel && (
        <aside className="flex w-72 flex-col border-r border-line">
          <div className="flex items-center justify-between px-5 pb-3 pt-5">
            <h3 className="text-[13px] font-semibold text-ink">{PANEL_TITLES[activePanel]}</h3>
            <button aria-label="Close panel" onClick={() => onPanelChange(null)} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-5 text-[12.5px]">
            {activePanel === 'formatting' &&
              (editor ? <FormattingPanel editor={editor} /> : <p className="text-mute">Open a document to format it.</p>)}

            {activePanel === 'outline' &&
              (headings.length === 0 ? (
                <p className="text-mute">Add headings (H1–H3) and they will show up here.</p>
              ) : (
                <ul className="space-y-0.5">
                  {headings.map((h, i) => (
                    <li key={i}>
                      <button
                        onClick={() => editor?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run()}
                        style={{ paddingLeft: `${(h.level - 1) * 14 + 8}px` }}
                        className="w-full truncate rounded-md py-1.5 pr-2 text-left text-ink hover:bg-card-hover"
                      >
                        {h.text}
                      </button>
                    </li>
                  ))}
                </ul>
              ))}

            {activePanel === 'ai' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-line bg-card p-2.5">
                  <span className="text-mute">LocalGPT</span>
                  <span className={ecosystemStatus?.localGptConnected ? 'text-emerald-500' : 'text-amber-500'}>
                    {ecosystemStatus?.localGptConnected ? 'Connected' : 'Offline'}
                  </span>
                </div>
                <p className="text-mute">Select text first to work on just that part; otherwise the whole document is used.</p>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder="Instruction (optional for rewrite / grammar)…"
                  rows={3}
                  className={`${field} resize-none`}
                />
                <select value={tone} onChange={(e) => setTone(e.target.value)} className={field}>
                  {['Professional', 'Academic', 'Casual', 'Concise'].map((t) => (
                    <option key={t} value={t}>
                      Tone: {t}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  {AI_ACTIONS.map((a) => (
                    <button
                      key={a.id}
                      disabled={aiLoading || !editor}
                      onClick={() => onRunAi(a.id, aiPrompt, tone)}
                      className="rounded-lg border border-line bg-card px-2.5 py-2 text-left text-ink hover:border-line-strong hover:bg-card-hover disabled:opacity-50"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
                {aiLoading && <p className="text-mute">Thinking…</p>}
              </div>
            )}

            {activePanel === 'ecosystem' && (
              <div className="space-y-3">
                <div className="rounded-lg border border-line bg-card p-3">
                  <div className="font-medium text-ink">MCP server</div>
                  <div className="mt-1 text-mute">
                    {ecosystemStatus?.mcpServerRunning ? `Running on 127.0.0.1:${ecosystemStatus.mcpPort}` : 'Not running'}
                  </div>
                </div>
                <div className="rounded-lg border border-line bg-card p-3">
                  <div className="font-medium text-ink">Linked apps</div>
                  <ul className="mt-1.5 space-y-1 text-mute">
                    <li>LocalGPT: {ecosystemStatus?.linkedApps.localGptDetected ? 'Detected' : 'Not detected'}</li>
                    <li>RYN-IDE: {ecosystemStatus?.linkedApps.rynIdeDetected ? 'Linked' : 'Standby'}</li>
                  </ul>
                </div>
              </div>
            )}

            {activePanel === 'export' && (
              <div className="space-y-2">
                <button
                  onClick={onImport}
                  className="flex w-full items-center gap-2 rounded-lg border border-line bg-card px-3 py-2.5 text-ink hover:bg-card-hover"
                >
                  <Upload className="h-3.5 w-3.5" /> Import DOCX / MD / TXT
                </button>
                <div className={sectionLabel}>Export as</div>
                {(['docx', 'pdf', 'markdown', 'txt'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    disabled={!doc}
                    onClick={() => onExport(fmt)}
                    className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2.5 text-ink hover:bg-card-hover disabled:opacity-50"
                  >
                    <span className="uppercase">{fmt}</span>
                    <Download className="h-3.5 w-3.5 text-mute" />
                  </button>
                ))}
              </div>
            )}

            {activePanel === 'revisions' &&
              (revisions.length === 0 ? (
                <p className="text-mute">
                  No checkpoints yet. Press Ctrl/Cmd + S to save one for {doc?.title ?? 'this document'}.
                </p>
              ) : (
                <ul className="space-y-2">
                  {revisions.map((rev) => (
                    <li key={rev.id} className="flex items-center justify-between rounded-lg border border-line p-2.5">
                      <div>
                        <div className="font-medium text-ink">v{rev.version}</div>
                        <div className="text-[11px] text-mute">
                          {new Date(rev.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {rev.source}
                        </div>
                      </div>
                      <button
                        onClick={() => onRestoreRevision(rev.id)}
                        className="rounded-md border border-line px-2 py-1 text-[11px] text-ink hover:bg-card-hover"
                      >
                        Restore
                      </button>
                    </li>
                  ))}
                </ul>
              ))}

            {activePanel === 'info' && (
              <dl className="space-y-3">
                {(
                  [
                    ['Words', String(words)],
                    ['Characters', String(text.length)],
                    ['Reading time', `${Math.max(1, Math.round(words / 230))} min`],
                    ['Created', doc ? new Date(doc.createdAt).toLocaleString() : '—'],
                    ['Last edited', doc ? new Date(doc.updatedAt).toLocaleString() : '—'],
                    ['Version', doc ? `v${doc.version}` : '—'],
                  ] as const
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-mute">{k}</dt>
                    <dd className="text-right text-ink">{v}</dd>
                  </div>
                ))}
              </dl>
            )}

            {activePanel === 'help' && (
              <ul className="space-y-2.5">
                {SHORTCUTS.map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between gap-3">
                    <span className="text-mute">{v}</span>
                    <kbd className="rounded-md border border-line bg-card px-1.5 py-0.5 text-[11px] text-ink">{k}</kbd>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      )}

      {/* Icon rail */}
      <div className="flex w-[68px] flex-col items-center justify-between py-5">
        <button title="Collapse toolbar" onClick={onCollapse} className="rounded-lg p-1.5 text-mute hover:bg-card-hover hover:text-ink">
          <PanelRightClose className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center gap-3">
          {RAIL.map(({ id, title, icon: Icon }) => (
            <button
              key={id}
              title={title}
              aria-pressed={activePanel === id}
              onClick={() => toggle(id)}
              className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                activePanel === id
                  ? 'border-line-strong bg-card-hover text-ink'
                  : 'border-line bg-card text-mute hover:border-line-strong/60 hover:text-ink'
              }`}
            >
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
            </button>
          ))}
          <button
            title="Settings"
            onClick={onOpenSettings}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-card text-mute transition-colors hover:border-line-strong/60 hover:text-ink"
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </button>
        </div>

        <button
          title="New document"
          onClick={onNewDoc}
          className="flex h-11 w-11 items-center justify-center rounded-xl bg-inverse text-inverse-ink shadow-pop hover:opacity-90"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
};
