import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings, LibraryStatus } from '../types/document';
import { FONT_GROUPS, FONT_OPTIONS, resolveFontStack } from '../lib/fonts';
import { api, isDesktop } from '../lib/api';
import type { AccountStatus } from '../types/account';
import { Dropdown, type DropdownOption } from './Dropdown';
import { LegalViewer, type LegalTab } from './LegalDialog';

interface SettingsModalProps {
  settings: AppSettings;
  account: AccountStatus | null;
  library: LibraryStatus | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onLibraryChanged: () => void;
  onSave: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

const input =
  'w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-line-strong';
const box = 'rounded-lg border border-line bg-card p-3';
const ghost = 'rounded-lg border border-line px-3 py-1.5 text-ink hover:bg-card-hover';

const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string }> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-line-strong/60'}`}
  >
    <span
      className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-main shadow transition-transform ${checked ? 'translate-x-5' : ''}`}
    />
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  account,
  library,
  onSignIn,
  onSignOut,
  onLibraryChanged,
  onSave,
  onClose,
}) => {
  const [form, setForm] = useState<AppSettings>(settings);
  const [libError, setLibError] = useState('');
  const [legal, setLegal] = useState<LegalTab | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !legal && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, legal]);

  const fontOptions: DropdownOption[] = [
    ...FONT_GROUPS.flatMap((group) =>
      FONT_OPTIONS.filter((f) => f.group === group).map((f) => ({
        value: f.label,
        label: f.label,
        group,
        preview: (
          <span className="text-[14.5px]" style={{ fontFamily: f.stack }}>
            {f.label}
          </span>
        ),
      }))
    ),
  ];
  if (!FONT_OPTIONS.some((f) => f.label === form.fontFamily)) {
    fontOptions.unshift({ value: form.fontFamily, label: form.fontFamily });
  }

  const size = Math.min(28, Math.max(12, form.fontSize || 17));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-side p-6 text-ink shadow-pop"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">Settings</h2>
          <button aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
          {isDesktop && (
            <div className={box}>
              <div className="font-medium text-ink">Save location</div>
              <div className="mt-0.5 break-all text-mute">{library?.path ?? 'Not chosen yet'}</div>
              <div className="mt-2 flex gap-2">
                <button
                  className={ghost}
                  onClick={async () => {
                    setLibError('');
                    const res = await api.library.choose();
                    if ('ok' in res && res.ok) onLibraryChanged();
                    else if ('ok' in res && !res.ok) setLibError(res.error);
                  }}
                >
                  Change…
                </button>
                {library?.path && (
                  <button className={ghost} onClick={() => void api.library.reveal()}>
                    Open folder
                  </button>
                )}
              </div>
              {libError && <p className="mt-2 text-danger">{libError}</p>}
            </div>
          )}

          {isDesktop && (
            <div className={`${box} flex items-center justify-between gap-3`}>
              <div>
                <div className="font-medium text-ink">{account?.signedIn ? account.user?.username : 'LocalGPT sign-in'}</div>
                <div className="text-mute">
                  {account?.signedIn
                    ? 'Signed in. The LocalGPT button is in the top bar.'
                    : 'Optional. Signing in adds the LocalGPT button to the top bar.'}
                </div>
              </div>
              {account?.signedIn ? (
                <button onClick={onSignOut} className={ghost}>
                  Sign out
                </button>
              ) : (
                <button onClick={onSignIn} className="rounded-lg bg-inverse px-3 py-1.5 font-medium text-inverse-ink hover:opacity-90">
                  Sign in
                </button>
              )}
            </div>
          )}

          <div className={`${box} flex items-center justify-between gap-3`}>
            <div>
              <div className="font-medium text-ink">Autosave</div>
              <div className="text-mute">
                {form.autosaveEnabled
                  ? 'Saves a moment after you stop typing.'
                  : 'Off. Saves when you press Ctrl+S or Save, switch documents, or close the app.'}
              </div>
            </div>
            <Switch checked={form.autosaveEnabled} label="Autosave" onChange={(v) => setForm({ ...form, autosaveEnabled: v })} />
          </div>

          <div className="grid grid-cols-[1fr_auto] items-end gap-3">
            <div>
              <span className="mb-1 block text-mute">Editor font</span>
              <Dropdown
                ariaLabel="Editor font"
                value={form.fontFamily}
                options={fontOptions}
                onChange={(v) => setForm({ ...form, fontFamily: v })}
                className="h-9 w-full px-3 text-[13px]"
                buttonLabel={<span style={{ fontFamily: resolveFontStack(form.fontFamily) }}>{form.fontFamily}</span>}
              />
            </div>
            <div>
              <span className="mb-1 block text-mute">Size</span>
              <div className="flex h-9 items-center rounded-lg border border-line bg-card">
                <button aria-label="Smaller" className="px-2.5 text-mute hover:text-ink disabled:opacity-30" disabled={size <= 12} onClick={() => setForm({ ...form, fontSize: size - 1 })}>
                  −
                </button>
                <span className="w-9 text-center text-[13px] text-ink">{size}</span>
                <button aria-label="Larger" className="px-2.5 text-mute hover:text-ink disabled:opacity-30" disabled={size >= 28} onClick={() => setForm({ ...form, fontSize: size + 1 })}>
                  +
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-line bg-main p-4" style={{ fontFamily: resolveFontStack(form.fontFamily), fontSize: size }}>
            The quick brown fox jumps over the lazy dog.
          </div>

          <div className="flex gap-2">
            <button className={ghost} onClick={() => setLegal('privacy')}>
              Privacy Policy
            </button>
            <button className={ghost} onClick={() => setLegal('terms')}>
              Terms & Conditions
            </button>
          </div>

          {isDesktop && (
            <details className="text-mute">
              <summary className="cursor-pointer select-none hover:text-ink">Advanced</summary>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block">Autosave delay (ms)</span>
                  <input
                    type="number"
                    min={300}
                    step={100}
                    value={form.autosaveIntervalMs}
                    onChange={(e) => setForm({ ...form, autosaveIntervalMs: Number(e.target.value) })}
                    className={input}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block">Connection port (restart to apply)</span>
                  <input type="number" value={form.mcpPort} onChange={(e) => setForm({ ...form, mcpPort: Number(e.target.value) })} className={input} />
                </label>
              </div>
            </details>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-line px-4 py-2 text-xs text-ink hover:bg-card-hover">
            Cancel
          </button>
          <button
            onClick={() => {
              onSave(form);
              onClose();
            }}
            className="rounded-lg bg-inverse px-4 py-2 text-xs font-medium text-inverse-ink"
          >
            Save
          </button>
        </div>
      </div>
      {legal && <LegalViewer initial={legal} onClose={() => setLegal(null)} />}
    </div>
  );
};
