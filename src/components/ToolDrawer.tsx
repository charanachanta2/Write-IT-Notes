import React, { useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Download, Upload, X } from 'lucide-react';
import type { AiAction, AppSettings, DocumentRevision, EcosystemStatus, WriteItDocument } from '../types/document';
import type { AccountStatus } from '../types/account';
import type { ExportFormat } from '../types/api';
import { countWords } from '../lib/fonts';
import { isDesktop } from '../lib/api';
import { useEditorTick } from '../lib/useEditorTick';
import type { ToolPanel } from './TopBar';
import { ConnectPanel } from './ConnectPanel';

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

const TITLES: Record<ToolPanel, string> = {
  ai: 'LocalGPT',
  outline: 'Outline',
  revisions: 'Version history',
  export: 'Import & export',
  connect: 'Connections',
  info: 'Info & shortcuts',
};

const SHORTCUTS: Array<[string, string]> = [
  ['Ctrl/Cmd + S', 'Save a checkpoint'],
  ['Ctrl/Cmd + B', 'Bold'],
  ['Ctrl/Cmd + I', 'Italic'],
  ['Ctrl/Cmd + U', 'Underline'],
  ['Ctrl/Cmd + Z', 'Undo'],
  ['Ctrl/Cmd + Shift + Z', 'Redo'],
  ['Ctrl/Cmd + Shift + 9', 'To-do list'],
  ['Esc', 'Leave focus mode'],
];

const sectionLabel = 'mb-1.5 mt-4 text-[11px] font-medium uppercase tracking-wider text-faint first:mt-0';
const field =
  'w-full rounded-lg border border-line bg-card px-2.5 py-2 text-[12.5px] text-ink outline-none placeholder:text-faint focus:border-line-strong';

interface Props {
  panel: ToolPanel;
  editor: Editor | null;
  document: WriteItDocument | null;
  revisions: DocumentRevision[];
  ecosystemStatus: EcosystemStatus | null;
  account: AccountStatus | null;
  aiLoading: boolean;
  settings: AppSettings;
  onSaveSettings: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
  onRunAi: (action: AiAction, prompt?: string, tone?: string) => void;
  onExport: (format: ExportFormat) => void;
  onImport: () => void;
  onRestoreRevision: (id: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

/** Slides in beside the page when a tool is chosen from the top bar. */
export const ToolDrawer: React.FC<Props> = (p) => {
  const [aiPrompt, setAiPrompt] = useState('');
  const [tone, setTone] = useState('Professional');
  useEditorTick(p.editor);

  const headings: Array<{ level: number; text: string; pos: number }> = [];
  p.editor?.state.doc.descendants((node, pos) => {
    if (node.type.name === 'heading') headings.push({ level: Number(node.attrs.level || 1), text: node.textContent || 'Untitled heading', pos });
  });

  const text = p.editor?.getText() ?? p.document?.plainText ?? '';
  const words = countWords(text);
  const signedIn = Boolean(p.account?.signedIn);

  return (
    <aside className="no-print flex w-[300px] shrink-0 flex-col border-l border-line bg-side">
      <div className="flex items-center justify-between px-5 pb-3 pt-4">
        <h3 className="text-[13px] font-semibold text-ink">{TITLES[p.panel]}</h3>
        <button aria-label="Close panel" onClick={p.onClose} className="rounded-md p-1 text-mute hover:bg-card-hover hover:text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-5 text-[12.5px]">
        {p.panel === 'outline' &&
          (headings.length === 0 ? (
            <p className="text-mute">Add headings and they will show up here.</p>
          ) : (
            <ul className="space-y-0.5">
              {headings.map((h, i) => (
                <li key={i}>
                  <button
                    onClick={() => p.editor?.chain().focus().setTextSelection(h.pos + 1).scrollIntoView().run()}
                    style={{ paddingLeft: `${(h.level - 1) * 14 + 8}px` }}
                    className="w-full truncate rounded-md py-1.5 pr-2 text-left text-ink hover:bg-card-hover"
                  >
                    {h.text}
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {p.panel === 'ai' &&
          (!isDesktop ? (
            <p className="text-mute">LocalGPT is available in the desktop app.</p>
          ) : !signedIn ? (
            <div className="space-y-3">
              <p className="text-mute">
                The AI writing tools run on your own LocalGPT. Sign in with your LocalGPT account to use them. Everything else in Write It works without signing in.
              </p>
              <button onClick={p.onSignIn} className="w-full rounded-lg bg-inverse px-3 py-2 text-[12.5px] font-medium text-inverse-ink hover:opacity-90">
                Sign in to LocalGPT
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-lg border border-line bg-card p-2.5">
                <span className="text-mute">LocalGPT</span>
                <span className={p.ecosystemStatus?.localGptConnected ? 'text-emerald-500' : 'text-amber-500'}>
                  {p.ecosystemStatus?.localGptConnected ? 'Connected' : 'Offline'}
                </span>
              </div>
              <p className="text-mute">Select text first to work on just that part; otherwise the whole document is used.</p>
              <textarea value={aiPrompt} onChange={(e) => setAiPrompt(e.target.value)} placeholder="Instruction (optional for rewrite / grammar)…" rows={3} className={`${field} resize-none`} />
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
                    disabled={p.aiLoading || !p.editor}
                    onClick={() => p.onRunAi(a.id, aiPrompt, tone)}
                    className="rounded-lg border border-line bg-card px-2.5 py-2 text-left text-ink hover:border-line-strong hover:bg-card-hover disabled:opacity-50"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              {p.aiLoading && <p className="text-mute">Thinking…</p>}

              <div className={sectionLabel}>LocalGPT settings</div>
              <label className="block text-mute">
                <span className="mb-1 block">Address</span>
                <input
                  key={`addr-${p.settings.localGptEndpoint}`}
                  defaultValue={p.settings.localGptEndpoint}
                  onBlur={(e) => e.target.value.trim() !== p.settings.localGptEndpoint && p.onSaveSettings({ localGptEndpoint: e.target.value.trim() })}
                  className={field}
                />
              </label>
              <label className="block text-mute">
                <span className="mb-1 block">Model (auto:writing picks for you)</span>
                <input
                  key={`model-${p.settings.localGptModel}`}
                  defaultValue={p.settings.localGptModel}
                  onBlur={(e) => e.target.value.trim() !== p.settings.localGptModel && p.onSaveSettings({ localGptModel: e.target.value.trim() })}
                  className={field}
                />
              </label>
            </div>
          ))}

        {p.panel === 'connect' && <ConnectPanel account={p.account} ecosystem={p.ecosystemStatus} onSignIn={p.onSignIn} onSignOut={p.onSignOut} />}

        {p.panel === 'export' && (
          <div className="space-y-2">
            <button onClick={p.onImport} className="flex w-full items-center gap-2 rounded-lg border border-line bg-card px-3 py-2.5 text-ink hover:bg-card-hover">
              <Upload className="h-3.5 w-3.5" /> Import DOCX / MD / TXT
            </button>
            <div className={sectionLabel}>Export as</div>
            {(['docx', 'pdf', 'markdown', 'txt'] as const).map((fmt) => (
              <button
                key={fmt}
                disabled={!p.document}
                onClick={() => p.onExport(fmt)}
                className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2.5 text-ink hover:bg-card-hover disabled:opacity-50"
              >
                <span className="uppercase">{fmt}</span>
                <Download className="h-3.5 w-3.5 text-mute" />
              </button>
            ))}
          </div>
        )}

        {p.panel === 'revisions' &&
          (p.revisions.length === 0 ? (
            <p className="text-mute">No checkpoints yet. Press Ctrl/Cmd + S to save one for {p.document?.title ?? 'this document'}.</p>
          ) : (
            <ul className="space-y-2">
              {p.revisions.map((rev) => (
                <li key={rev.id} className="flex items-center justify-between rounded-lg border border-line p-2.5">
                  <div>
                    <div className="font-medium text-ink">v{rev.version}</div>
                    <div className="text-[11px] text-mute">
                      {new Date(rev.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} · {rev.source}
                    </div>
                  </div>
                  <button onClick={() => p.onRestoreRevision(rev.id)} className="rounded-md border border-line px-2 py-1 text-[11px] text-ink hover:bg-card-hover">
                    Restore
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {p.panel === 'info' && (
          <>
            <dl className="space-y-3">
              {(
                [
                  ['Words', String(words)],
                  ['Characters', String(text.length)],
                  ['Reading time', `${Math.max(1, Math.round(words / 230))} min`],
                  ['Created', p.document ? new Date(p.document.createdAt).toLocaleString() : '—'],
                  ['Last edited', p.document ? new Date(p.document.updatedAt).toLocaleString() : '—'],
                  ['Version', p.document ? `v${p.document.version}` : '—'],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="text-mute">{k}</dt>
                  <dd className="text-right text-ink">{v}</dd>
                </div>
              ))}
            </dl>
            <div className={sectionLabel}>Shortcuts</div>
            <ul className="space-y-2.5">
              {SHORTCUTS.map(([k, v]) => (
                <li key={k} className="flex items-center justify-between gap-3">
                  <span className="text-mute">{v}</span>
                  <kbd className="rounded-md border border-line bg-card px-1.5 py-0.5 text-[11px] text-ink">{k}</kbd>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </aside>
  );
};
