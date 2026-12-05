import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AccountProbe, AccountStatus } from '../types/account';

interface AuthGateProps {
  status: AccountStatus;
  onStatus: (status: AccountStatus) => void;
}

const field =
  'w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] text-ink outline-none focus:border-line-strong';

/** Shown until someone is signed in. One LocalGPT account works in Write It, RYN IDE and LocalGPT. */
export const AuthGate: React.FC<AuthGateProps> = ({ status, onStatus }) => {
  const [probe, setProbe] = useState<AccountProbe | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [endpoint, setEndpoint] = useState(status.endpoint);
  const [showAddress, setShowAddress] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (address: string) => {
    const result = await api.account.probe(address);
    setProbe(result);
    // First ever account on this LocalGPT: go straight to creating it.
    if (result.reachable && !result.accountsExist) setMode('register');
    return result;
  };

  useEffect(() => {
    void check(endpoint);
    const timer = setInterval(() => void check(endpoint), 4000);
    return () => clearInterval(timer);
  }, [endpoint]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (result.ok) onStatus(result.status);
      else setError(result.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-side p-6 text-ink">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-line bg-main p-7 shadow-pop">
        <h1 className="text-lg font-semibold">{register ? 'Create your account' : 'Sign in to Write It'}</h1>
        <p className="mt-1 text-xs leading-relaxed text-mute">
          {register
            ? 'This creates one account on LocalGPT. Use the same username and password in RYN IDE.'
            : 'Use your LocalGPT account. It is the same one you use in LocalGPT and RYN IDE.'}
        </p>

        {probe && !probe.reachable && (
          <p role="alert" className="mt-4 rounded-lg border border-line bg-card p-3 text-xs text-mute">
            Can't reach LocalGPT at {endpoint}. Start LocalGPT first; this page checks again by itself.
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
              className={`flex-1 rounded-md px-3 py-1.5 font-medium disabled:opacity-40 ${
                mode === m ? 'bg-main text-ink shadow-sm' : 'text-mute hover:text-ink'
              }`}
            >
              {m === 'login' ? 'Sign in' : 'Create account'}
            </button>
          ))}
        </div>
        {!canRegister && (
          <p className="mt-2 text-[11px] text-mute">New accounts are turned off on this LocalGPT.</p>
        )}

        <div className="mt-4 space-y-3 text-xs">
          <label className="block">
            <span className="mb-1 block text-mute">Username</span>
            <input
              className={field}
              value={username}
              autoComplete="username"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              onChange={(e) => setUsername(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-mute">Password</span>
            <input
              className={field}
              type="password"
              value={password}
              autoComplete={register ? 'new-password' : 'current-password'}
              onChange={(e) => setPassword(e.target.value)}
            />
            {register && <span className="mt-1 block text-[11px] text-mute">At least 8 characters.</span>}
          </label>
          {register && (
            <label className="block">
              <span className="mb-1 block text-mute">Repeat password</span>
              <input
                className={field}
                type="password"
                value={again}
                autoComplete="new-password"
                onChange={(e) => setAgain(e.target.value)}
              />
            </label>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 text-xs text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          className="mt-5 w-full rounded-lg bg-inverse px-4 py-2.5 text-xs font-medium text-inverse-ink disabled:opacity-60"
        >
          {busy ? 'One moment…' : register ? 'Create account' : 'Sign in'}
        </button>

        <button
          type="button"
          onClick={() => setShowAddress((v) => !v)}
          className="mt-4 text-[11px] text-mute underline-offset-2 hover:underline"
        >
          LocalGPT address
        </button>
        {showAddress && (
          <input
            className={`${field} mt-2`}
            value={endpoint}
            aria-label="LocalGPT address"
            onChange={(e) => setEndpoint(e.target.value)}
          />
        )}
      </form>
    </div>
  );
};
