import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings } from '../types/document';
import { FONT_OPTIONS } from '../lib/fonts';
import { isDesktop } from '../lib/api';
import type { AccountStatus } from '../types/account';

interface SettingsModalProps {
  settings: AppSettings;
  account: AccountStatus;
  onSignOut: () => void;
  onSave: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
}

const input =
  'w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-line-strong';

export const SettingsModal: React.FC<SettingsModalProps> = ({ settings, account, onSignOut, onSave, onClose }) => {
  const [form, setForm] = useState<AppSettings>(settings);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fonts = FONT_OPTIONS.some((f) => f.label === form.fontFamily)
    ? FONT_OPTIONS
    : [{ label: form.fontFamily, stack: '' }, ...FONT_OPTIONS];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={onClose}>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-line bg-side p-6 text-ink shadow-pop"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-base font-semibold">Settings</h2>
          <button aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 text-xs">
          {isDesktop && account.user && (
            <div className="flex items-center justify-between rounded-lg border border-line bg-card p-3">
              <div>
                <div className="font-medium text-ink">{account.user.username}</div>
                <div className="text-mute">
                  {account.offline ? 'LocalGPT is not running right now.' : 'Signed in with your LocalGPT account.'}
                </div>
              </div>
              <button
                onClick={onSignOut}
                className="rounded-lg border border-line px-3 py-1.5 text-ink hover:bg-card-hover"
              >
                Sign out
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-mute">Editor font</span>
              <select value={form.fontFamily} onChange={(e) => setForm({ ...form, fontFamily: e.target.value })} className={input}>
                {fonts.map((f) => (
                  <option key={f.label} value={f.label}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-mute">Font size (px)</span>
              <input
                type="number"
                min={12}
                max={28}
                value={form.fontSize}
                onChange={(e) => setForm({ ...form, fontSize: Number(e.target.value) })}
                className={input}
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-mute">Autosave delay (ms)</span>
            <input
              type="number"
              min={300}
              step={100}
              value={form.autosaveIntervalMs}
              onChange={(e) => setForm({ ...form, autosaveIntervalMs: Number(e.target.value) })}
              className={input}
            />
          </label>

          {isDesktop ? (
            <>
              <label className="block">
                <span className="mb-1 block text-mute">LocalGPT address</span>
                <input
                  type="text"
                  value={form.localGptEndpoint}
                  onChange={(e) => setForm({ ...form, localGptEndpoint: e.target.value })}
                  className={input}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-mute">Model (auto:writing picks for you)</span>
                  <input
                    type="text"
                    value={form.localGptModel}
                    onChange={(e) => setForm({ ...form, localGptModel: e.target.value })}
                    className={input}
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-mute">MCP port</span>
                  <input
                    type="number"
                    value={form.mcpPort}
                    onChange={(e) => setForm({ ...form, mcpPort: Number(e.target.value) })}
                    className={input}
                  />
                </label>
              </div>
            </>
          ) : (
            <p className="rounded-lg border border-line bg-card p-3 text-mute">
              You are running in a browser, so documents are stored in this browser only. LocalGPT and MCP settings
              appear in the desktop app.
            </p>
          )}
        </div>

        <div className="mt-6 flex justify-end gap-2">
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
    </div>
  );
};
