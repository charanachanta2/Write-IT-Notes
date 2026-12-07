import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

/**
 * In-app dialogs. The browser's own confirm() / alert() / prompt() are NOT used anywhere:
 * in Electron they steal keyboard focus from the page and the editor stops accepting clicks
 * and typing until the window is switched away and back.
 */

export interface Choice {
  id: string;
  label: string;
  danger?: boolean;
}

interface ChooseOptions {
  title: string;
  message?: React.ReactNode;
  choices: Choice[];
  cancelLabel?: string;
}

interface PromptOptions {
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  /** Lets the user submit an empty value (e.g. to remove a link). */
  allowEmpty?: boolean;
}

interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

interface Dialogs {
  /** Resolves with the chosen id, or null when dismissed. */
  choose(opts: ChooseOptions): Promise<string | null>;
  confirm(opts: ConfirmOptions): Promise<boolean>;
  /** Resolves with the text, or null when dismissed. */
  prompt(opts: PromptOptions): Promise<string | null>;
  alert(title: string, message?: React.ReactNode): Promise<void>;
}

type Active =
  | { kind: 'choose'; opts: ChooseOptions; resolve: (v: string | null) => void }
  | { kind: 'prompt'; opts: PromptOptions; resolve: (v: string | null) => void };

const Ctx = createContext<Dialogs | null>(null);

export const useDialogs = (): Dialogs => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDialogs needs <DialogProvider>');
  return ctx;
};

const btn = 'rounded-lg px-3.5 py-2 text-[12.5px] font-medium transition-colors';

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<Active[]>([]);
  const active = queue[0] ?? null;

  const push = useCallback((item: Active) => setQueue((q) => [...q, item]), []);
  const finish = (value: string | null) => {
    active?.resolve(value);
    setQueue((q) => q.slice(1));
  };

  const api = useMemo<Dialogs>(
    () => ({
      choose: (opts) => new Promise((resolve) => push({ kind: 'choose', opts, resolve })),
      confirm: (opts) =>
        new Promise<boolean>((resolve) =>
          push({
            kind: 'choose',
            opts: {
              title: opts.title,
              message: opts.message,
              choices: [{ id: 'yes', label: opts.confirmLabel ?? 'OK', danger: opts.danger }],
            },
            resolve: (v) => resolve(v === 'yes'),
          })
        ),
      prompt: (opts) => new Promise((resolve) => push({ kind: 'prompt', opts, resolve })),
      alert: (title, message) =>
        new Promise<void>((resolve) =>
          push({
            kind: 'choose',
            opts: { title, message, choices: [{ id: 'ok', label: 'OK' }], cancelLabel: '' },
            resolve: () => resolve(),
          })
        ),
    }),
    [push]
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {active && <DialogView key={queue.length + active.opts.title} active={active} onFinish={finish} />}
    </Ctx.Provider>
  );
};

const DialogView: React.FC<{ active: Active; onFinish: (v: string | null) => void }> = ({ active, onFinish }) => {
  const [text, setText] = useState(active.kind === 'prompt' ? active.opts.initial ?? '' : '');
  const inputRef = useRef<HTMLInputElement>(null);
  const firstBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (active.kind === 'prompt') {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      firstBtn.current?.focus();
    }
  }, [active]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onFinish(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onFinish]);

  const submitPrompt = () => {
    if (active.kind !== 'prompt') return;
    if (!text.trim() && !active.opts.allowEmpty) return;
    onFinish(text.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
      onMouseDown={() => onFinish(null)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={active.opts.title}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-line bg-side p-5 text-ink shadow-pop"
      >
        <h2 className="text-[15px] font-semibold leading-snug">{active.opts.title}</h2>

        {active.kind === 'choose' && active.opts.message && (
          <div className="mt-2 text-[13px] leading-relaxed text-mute">{active.opts.message}</div>
        )}

        {active.kind === 'prompt' && (
          <form
            className="mt-3"
            onSubmit={(e) => {
              e.preventDefault();
              submitPrompt();
            }}
          >
            {active.opts.label && <label className="mb-1 block text-xs text-mute">{active.opts.label}</label>}
            <input
              ref={inputRef}
              value={text}
              placeholder={active.opts.placeholder}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-line-strong"
            />
          </form>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {active.kind === 'choose' ? (
            <>
              {active.opts.cancelLabel !== '' && (
                <button
                  onClick={() => onFinish(null)}
                  className={`${btn} border border-line text-ink hover:bg-card-hover`}
                >
                  {active.opts.cancelLabel ?? 'Cancel'}
                </button>
              )}
              {active.opts.choices.map((c, i) => (
                <button
                  key={c.id}
                  ref={i === 0 ? firstBtn : undefined}
                  onClick={() => onFinish(c.id)}
                  className={`${btn} ${
                    c.danger
                      ? 'border border-danger/50 text-danger hover:bg-danger/10'
                      : 'bg-inverse text-inverse-ink hover:opacity-90'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </>
          ) : (
            <>
              <button onClick={() => onFinish(null)} className={`${btn} border border-line text-ink hover:bg-card-hover`}>
                Cancel
              </button>
              <button onClick={submitPrompt} className={`${btn} bg-inverse text-inverse-ink hover:opacity-90`}>
                {active.opts.confirmLabel ?? 'OK'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
