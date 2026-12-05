import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AccountStatus, AccountUser } from '../../src/types/account';

/** Keeps the sign-in token unreadable on disk (Electron's safeStorage; injectable for tests). */
export interface SecretStore {
  encrypt(plain: string): string;
  decrypt(stored: string): string | null;
}

export const plainSecretStore: SecretStore = {
  encrypt: (plain) => `plain:${Buffer.from(plain, 'utf-8').toString('base64')}`,
  decrypt: (stored) =>
    stored.startsWith('plain:') ? Buffer.from(stored.slice(6), 'base64').toString('utf-8') : null,
};

interface Saved {
  endpoint: string;
  user: AccountUser;
  token: string; // encrypted
}

export class AccountError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const CALLER_CACHE_OK_MS = 30_000;
const CALLER_CACHE_BAD_MS = 5_000;

/**
 * One account for LocalGPT, Write It and RYN IDE. LocalGPT is the identity server:
 * this app registers or signs in there and keeps its own revocable token (never a
 * password, never a token shared with the other apps).
 */
export class AccountService {
  private saved: Saved | null = null;
  private offline = false;
  private listeners = new Set<(status: AccountStatus) => void>();
  private callerCache = new Map<string, { id: string | null; until: number }>();

  constructor(
    private file: string,
    private secrets: SecretStore,
    private defaultEndpoint: () => string,
    private appId = 'write-it'
  ) {
    this.load();
  }

  // ---- persistence ----
  private load(): void {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8')) as Saved;
      if (raw?.user?.id && raw.token && raw.endpoint) this.saved = raw;
    } catch {
      this.saved = null;
    }
  }

  private persist(): void {
    if (!this.saved) {
      fs.rmSync(this.file, { force: true });
      return;
    }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.saved), { encoding: 'utf-8', mode: 0o600 });
  }

  onChange(listener: (status: AccountStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const status = this.status();
    this.listeners.forEach((l) => l(status));
  }

  // ---- state ----
  status(): AccountStatus {
    return {
      signedIn: Boolean(this.saved),
      user: this.saved?.user ?? null,
      endpoint: this.saved?.endpoint ?? this.defaultEndpoint(),
      offline: this.offline,
    };
  }

  /** The signed-in account's id, or null. Documents are scoped to this. */
  accountId(): string | null {
    return this.saved?.user.id ?? null;
  }

  /** Endpoint and token for calling LocalGPT, or null if signed out. */
  credentials(): { endpoint: string; token: string } | null {
    if (!this.saved) return null;
    const token = this.secrets.decrypt(this.saved.token);
    return token ? { endpoint: this.saved.endpoint, token } : null;
  }

  // ---- LocalGPT calls ----
  private async call(
    endpoint: string,
    route: string,
    init: { method?: string; body?: unknown; token?: string } = {}
  ): Promise<{ status: number; data: Record<string, any> }> {
    const base = endpoint.replace(/\/+$/, '');
    let res: Response;
    try {
      res = await fetch(`${base}${route}`, {
        method: init.method ?? 'GET',
        headers: {
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new AccountError(
        `Can't reach LocalGPT at ${base}. Start LocalGPT, then try again.`,
        503
      );
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    return { status: res.status, data };
  }

  async signIn(
    mode: 'login' | 'register',
    username: string,
    password: string,
    endpoint?: string
  ): Promise<AccountStatus> {
    const target = (endpoint || this.defaultEndpoint()).trim();
    if (!/^https?:\/\//i.test(target)) {
      throw new AccountError('The LocalGPT address must start with http:// or https://');
    }
    const { status, data } = await this.call(target, `/api/auth/${mode}`, {
      method: 'POST',
      body: { username: username.trim(), password, app: this.appId, device: os.hostname() },
    });
    if (status !== 200 || !data.token || !data.user?.id) {
      throw new AccountError(
        String(data.error || `LocalGPT refused the ${mode === 'login' ? 'sign-in' : 'registration'}.`),
        status || 400
      );
    }
    this.saved = {
      endpoint: target,
      user: { id: String(data.user.id), username: String(data.user.username) },
      token: this.secrets.encrypt(String(data.token)),
    };
    this.offline = false;
    this.persist();
    this.emit();
    return this.status();
  }

  async signOut(): Promise<AccountStatus> {
    const creds = this.credentials();
    if (creds) {
      // Revoke on the server so the token is dead everywhere; ignore failures (offline).
      await this.call(creds.endpoint, '/api/auth/logout', { method: 'POST', token: creds.token }).catch(() => null);
    }
    this.saved = null;
    this.callerCache.clear();
    this.persist();
    this.emit();
    return this.status();
  }

  /**
   * Checks the stored token is still good. Revoked or expired -> signed out.
   * LocalGPT simply not running -> stay signed in, flagged offline.
   */
  async validate(): Promise<AccountStatus> {
    const creds = this.credentials();
    if (!this.saved || !creds) {
      if (this.saved) {
        this.saved = null;
        this.persist();
        this.emit();
      }
      return this.status();
    }
    try {
      const { status, data } = await this.call(creds.endpoint, '/api/auth/me', { token: creds.token });
      if (status === 401) {
        this.saved = null;
        this.persist();
      } else if (status === 200 && data.user?.id) {
        this.saved.user = { id: String(data.user.id), username: String(data.user.username) };
        this.persist();
      }
      this.offline = false;
    } catch {
      this.offline = true;
    }
    this.emit();
    return this.status();
  }

  /** Is someone allowed to register on this LocalGPT? Used by the sign-in screen. */
  async probe(endpoint?: string): Promise<{ reachable: boolean; accountsExist: boolean; registrationOpen: boolean }> {
    try {
      const { status, data } = await this.call(endpoint || this.defaultEndpoint(), '/api/ecosystem/ping');
      if (status !== 200 || data.service !== 'localgpt') {
        return { reachable: false, accountsExist: true, registrationOpen: false };
      }
      return {
        reachable: true,
        accountsExist: Boolean(data.accounts?.exists),
        registrationOpen: Boolean(data.accounts?.registration_open),
      };
    } catch {
      return { reachable: false, accountsExist: true, registrationOpen: false };
    }
  }

  /**
   * For the MCP bridge: which LocalGPT account does this caller's token belong to?
   * Asks LocalGPT (so revocation is honoured) with a short cache to keep calls fast.
   */
  async accountOfCaller(token: string): Promise<string | null> {
    const hit = this.callerCache.get(token);
    if (hit && hit.until > Date.now()) return hit.id;
    const endpoint = this.saved?.endpoint ?? this.defaultEndpoint();
    let id: string | null = null;
    try {
      const { status, data } = await this.call(endpoint, '/api/auth/me', { token });
      if (status === 200 && data.user?.id) id = String(data.user.id);
    } catch {
      id = null;
    }
    this.callerCache.set(token, { id, until: Date.now() + (id ? CALLER_CACHE_OK_MS : CALLER_CACHE_BAD_MS) });
    if (this.callerCache.size > 50) this.callerCache.clear();
    return id;
  }
}
