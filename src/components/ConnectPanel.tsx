import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api, isDesktop } from '../lib/api';
import type { AccountStatus } from '../types/account';
import type { ClaudeConnectStatus, EcosystemStatus } from '../types/document';

const card = 'rounded-lg border border-line bg-card p-3';
const action = 'rounded-lg border border-line px-3 py-1.5 text-[12px] text-ink hover:bg-card-hover disabled:opacity-50';
const primary = 'rounded-lg bg-inverse px-3 py-1.5 text-[12px] font-medium text-inverse-ink hover:opacity-90 disabled:opacity-50';

const CopyButton: React.FC<{ text: string; label: string }> = ({ text, label }) => {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`${action} inline-flex items-center gap-1.5`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: the text is visible to copy by hand */
        }
      }}
    >
      {done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {done ? 'Copied' : label}
    </button>
  );
};

export const ConnectPanel: React.FC<{
  account: AccountStatus | null;
  ecosystem: EcosystemStatus | null;
  onSignIn: () => void;
  onSignOut: () => void;
}> = ({ account, ecosystem, onSignIn, onSignOut }) => {
  const [claude, setClaude] = useState<ClaudeConnectStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [showJson, setShowJson] = useState(false);

  const refresh = useCallback(() => api.claude.status().then(setClaude).catch(() => undefined), []);
  useEffect(() => void refresh(), [refresh]);

  const run = async (fn: () => ReturnType<typeof api.claude.connect>) => {
    setBusy(true);
    setNote(null);
    try {
      const res = await fn();
      if (res.ok) {
        setClaude(res.status);
        setNote({ ok: true, text: res.message });
      } else setNote({ ok: false, text: res.error });
    } finally {
      setBusy(false);
    }
  };

  if (!isDesktop) {
    return <p className="text-mute">Claude and LocalGPT connections are in the desktop app.</p>;
  }

  return (
    <div className="space-y-3">
      <div className={card}>
        <div className="flex items-center justify-between">
          <div className="font-medium text-ink">Claude</div>
          <span className={claude?.connected ? 'text-emerald-500' : 'text-mute'}>
            {claude?.connected ? (claude.upToDate ? 'Added' : 'Needs update') : 'Not added'}
          </span>
        </div>
        <p className="mt-1.5 text-mute">
          Lets Claude read, write and organise your documents. It is added to Claude's own config file, like RYN IDE.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(!claude?.connected || !claude.upToDate) && (
            <button disabled={busy} className={primary} onClick={() => run(api.claude.connect)}>
              {claude?.connected ? 'Update Claude config' : 'Add to Claude'}
            </button>
          )}
          {claude?.connected && (
            <button disabled={busy} className={action} onClick={() => run(api.claude.disconnect)}>
              Remove
            </button>
          )}
        </div>
        {note && (
          <p role="status" className={`mt-2 ${note.ok ? 'text-mute' : 'text-danger'}`}>
            {note.text}
          </p>
        )}
        {claude && (
          <>
            {!claude.bridgeRunning && (
              <p className="mt-2 text-danger">Write It's local connection is not running, so Claude can't reach your documents. Check the MCP port in Settings.</p>
            )}
            <p className="mt-2 break-all text-[11px] text-faint">{claude.configPath}</p>
            <p className="mt-2 text-[11px] text-mute">Restart Claude Desktop after adding. Write It must be open for Claude to use it.</p>
            <button className="mt-2 text-[11.5px] text-mute underline-offset-2 hover:underline" onClick={() => setShowJson((v) => !v)}>
              {showJson ? 'Hide' : 'Set it up by hand'}
            </button>
            {showJson && (
              <div className="mt-2 space-y-2">
                <p className="text-mute">Paste this inside your Claude Desktop config:</p>
                <pre className="max-h-48 overflow-auto rounded-md border border-line bg-main p-2 text-[10.5px] leading-snug text-ink">{claude.snippet}</pre>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={claude.snippet} label="Copy config" />
                  <CopyButton text={claude.claudeCodeCommand} label="Copy Claude Code command" />
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <div className={card}>
        <div className="flex items-center justify-between">
          <div className="font-medium text-ink">LocalGPT</div>
          <span className={ecosystem?.localGptConnected ? 'text-emerald-500' : 'text-mute'}>
            {ecosystem?.localGptConnected ? 'Running' : 'Not running'}
          </span>
        </div>
        <p className="mt-1.5 text-mute">Optional. Sign in only if you want the offline AI writing tools.</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="truncate text-mute">{account?.signedIn ? `Signed in as ${account.user?.username}` : 'Not signed in'}</span>
          {account?.signedIn ? (
            <button className={action} onClick={onSignOut}>Sign out</button>
          ) : (
            <button className={primary} onClick={onSignIn}>Sign in</button>
          )}
        </div>
      </div>

      <div className={card}>
        <div className="font-medium text-ink">Local connection</div>
        <div className="mt-1 text-mute">
          {ecosystem?.mcpServerRunning ? `Running on 127.0.0.1:${ecosystem.mcpPort}` : 'Not running'}
        </div>
        <div className="mt-1 text-mute">RYN IDE: {ecosystem?.linkedApps.rynIdeDetected ? 'Linked' : 'Standby'}</div>
      </div>
    </div>
  );
};
