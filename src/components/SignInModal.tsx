import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../lib/api';
import type { AccountProbe, AccountStatus } from '../types/account';

const field =
  'w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-line-strong';

/** Optional. Signing in only switches on LocalGPT; writing never needs it. */
export const SignInModal: React.FC<{
  endpoint: string;
  onClose: () => void;
  onStatus: (status: AccountStatus) => void;
}> = ({ endpoint: initialEndpoint, onClose, onStatus }) => {
  const [probe, setProbe] = useState<AccountProbe | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [endpoint, setEndpoint] = useState(initialEndpoint);
  const [showAddress, setShowAddress] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const check = async () => {
      const result = await api.account.probe(endpoint);
      if (!live) return;
      setProbe(result);
      if (result.reachable && !result.accountsExist) setMode('register');
    };
    void check();
    const timer = setInterval(() => void check(), 4000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [endpoint]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const register = mode === 'register';
  const canRegister = probe?.registrationOpen ?? true;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) return setError('Enter your username and password.');
    if (register && password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      const result = await api.account.signIn(mode, username, password, endpoint);
      if (result.ok) {
        onStatus(result.status);
        onClose();
      } else setError(result.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/55 p-4" onMouseDown={onClose}>
      <form
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-line bg-side p-6 text-ink shadow-pop"
      >
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[16px] font-semibold">{register ? 'Create a LocalGPT account' : 'Sign in to LocalGPT'}</h1>
          <button type="button" aria-label="Close" onClick={onClose} className="text-mute hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-mute">
          Only needed for the AI writing tools. You can keep writing without it. The same account works in LocalGPT and RYN IDE.
        </p>

        {probe && !probe.reachable && (
          <p role="alert" className="mt-4 rounded-lg border border-line bg-card p-3 text-xs text-mute">
            Can't reach LocalGPT at {endpoint}. Start LocalGPT first; this window checks again by itself.
          </p>
        )}

        <div className="mt-5 flex gap-1 rounded-lg bg-card p-1 text-xs">
          {(['login', 'register'] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={m === 'register' && !canRegister}
              onClick={() => {
                setMode(m);
                setError('');
              }}
              className={`flex-1 rounded-md px-3 py-1.5 font-medium disabled:opacity-40 ${mode === m ? 'bg-main text-ink shadow-sm' : 'text-mute hover:text-ink'}`}
            >
              {m === 'login' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        {!canRegister && <p className="mt-2 text-[11px] text-mute">New accounts are turned off on this LocalGPT.</p>}

        <div className="mt-4 space-y-3 text-xs">
          <label className="block">
            <span className="mb-1 block text-mute">Username</span>
            <input className={field} value={username} autoComplete="username" autoCapitalize="off" spellCheck={false} autoFocus onChange={(e) => setUsername(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-mute">Password</span>
            <input className={field} type="password" value={password} autoComplete={register ? 'new-password' : 'current-password'} onChange={(e) => setPassword(e.target.value)} />
            {register && <span className="mt-1 block text-[11px] text-mute">At least 8 characters.</span>}
          </label>
          {register && (
            <label className="block">
              <span className="mb-1 block text-mute">Repeat password</span>
              <input className={field} type="password" value={again} autoComplete="new-password" onChange={(e) => setAgain(e.target.value)} />
            </label>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="mt-5 w-full rounded-lg bg-inverse px-4 py-2.5 text-xs font-medium text-inverse-ink disabled:opacity-60">
          {busy ? 'One moment…' : register ? 'Create account' : 'Sign in'}
        </button>

        <button type="button" onClick={() => setShowAddress((v) => !v)} className="mt-4 text-[11px] text-mute underline-offset-2 hover:underline">
          LocalGPT address
        </button>
        {showAddress && <input className={`${field} mt-2`} value={endpoint} aria-label="LocalGPT address" onChange={(e) => setEndpoint(e.target.value)} />}
      </form>
    </div>
  );
};
