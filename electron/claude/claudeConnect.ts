import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ClaudeConnectResult, ClaudeConnectStatus } from '../../src/types/document';

const SERVER_NAME = 'write-it';

export interface ClaudeConnectOptions {
  userDataDir: string;
  getPort: () => number;
  isBridgeRunning: () => boolean;
  /** Compiled claudeStdio.js inside the app. */
  shimSource: string;
  isPackaged: boolean;
  execPath: string;
  /**
   * True when running as a Microsoft Store (AppX/MSIX) package. Windows quietly redirects such an app's
   * writes under %APPDATA% into a private copy that other programs never see, so Claude's config can't be
   * edited directly. In that case Write It prepares a one-click script instead.
   */
  storeMode?: boolean;
  /** Where to put files other programs must read (defaults to the user's home folder). Store mode only. */
  homeDir?: string;
  /** Shows a file in the system file manager. */
  reveal?: (file: string) => void;
}

interface ServerEntry {
  command: string;
  args: string[];
  env: Record<string, string>;
}

/** Where Claude Desktop keeps its config on this operating system. */
export function claudeConfigPath(): string {
  if (process.env.WRITE_IT_CLAUDE_CONFIG) return process.env.WRITE_IT_CLAUDE_CONFIG;
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'Claude', 'claude_desktop_config.json');
}

/**
 * Every Claude Desktop config on this computer. Claude from the Microsoft Store keeps its config inside its own
 * package folder, not in %APPDATA%\\Claude, so both places have to be checked.
 */
export function claudeConfigCandidates(): string[] {
  const main = claudeConfigPath();
  if (process.platform !== 'win32' || process.env.WRITE_IT_CLAUDE_CONFIG) return [main];
  const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const others: string[] = [];
  try {
    for (const name of fs.readdirSync(path.join(local, 'Packages'))) {
      if (!/claude/i.test(name)) continue;
      const file = path.join(local, 'Packages', name, 'LocalCache', 'Roaming', 'Claude', 'claude_desktop_config.json');
      if (fs.existsSync(path.dirname(file))) others.push(file);
    }
  } catch {
    /* no Store packages */
  }
  // Newer Claude Desktop builds keep the config in %LOCALAPPDATA%\Claude-Data\<package id>\ .
  try {
    const root = path.join(local, 'Claude-Data');
    for (const name of fs.readdirSync(root)) {
      const dir = path.join(root, name);
      if (fs.statSync(dir).isDirectory()) others.push(path.join(dir, 'claude_desktop_config.json'));
    }
  } catch {
    /* no Claude-Data folder */
  }
  // %APPDATA%\Claude is only a target when it already exists or nothing else was found.
  return fs.existsSync(path.dirname(main)) || !others.length ? [main, ...others] : others;
}

/**
 * Run by double-clicking "Add Write It to Claude.cmd" (outside the Store package, so Windows doesn't redirect
 * its writes). Plain Node, no dependencies. It uses the same node.exe that runs it as the connector's command,
 * so Claude never depends on PATH, adds the entry to every Claude config it can find (classic install and the
 * Store/MSIX install), and checks that the connector can really talk to Write It.
 */
const INSTALL_JS = String.raw`'use strict';
// Write It -> Claude Desktop installer. Plain Node, no dependencies.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const here = __dirname;
const entry = JSON.parse(fs.readFileSync(path.join(here, 'entry.json'), 'utf8').replace(/^\uFEFF/, ''));
entry.command = process.execPath; // the node.exe running this script, so Claude never depends on PATH

const roaming = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
const targets = [];
const addTarget = (file) => { if (!targets.some((t) => same(t, file))) targets.push(file); };

const explicit = process.argv.slice(2).filter(Boolean);
if (explicit.length) {
  // A path (or a folder) given on the command line wins over automatic detection.
  for (const p of explicit) {
    const isDir = fs.existsSync(p) && fs.statSync(p).isDirectory();
    addTarget(path.resolve(isDir ? path.join(p, 'claude_desktop_config.json') : p));
  }
} else {
  // 1. Claude Desktop from the Microsoft Store: %LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude
  try {
    for (const name of fs.readdirSync(path.join(local, 'Packages'))) {
      if (!/claude/i.test(name)) continue;
      const d = path.join(local, 'Packages', name, 'LocalCache', 'Roaming', 'Claude');
      if (fs.existsSync(d)) addTarget(path.join(d, 'claude_desktop_config.json'));
    }
  } catch (e) { /* no Store packages */ }
  // 2. Newer builds: %LOCALAPPDATA%\Claude-Data\<package id>\claude_desktop_config.json
  try {
    const root = path.join(local, 'Claude-Data');
    for (const name of fs.readdirSync(root)) {
      const d = path.join(root, name);
      if (fs.statSync(d).isDirectory()) addTarget(path.join(d, 'claude_desktop_config.json'));
    }
  } catch (e) { /* no Claude-Data folder */ }
  // 3. Classic installer: %APPDATA%\Claude (created only if nothing else was found)
  const classic = path.join(roaming, 'Claude');
  if (fs.existsSync(classic) || !targets.length) addTarget(path.join(classic, 'claude_desktop_config.json'));
}

let done = 0;
for (const file of targets) {
  let cfg = {};
  try {
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
      cfg = raw.trim() ? JSON.parse(raw) : {};
      if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('not a JSON object');
      if (!fs.existsSync(file + '.write-it-backup')) fs.copyFileSync(file, file + '.write-it-backup');
    }
  } catch (e) { console.log('Skipped (' + e.message + '): ' + file); continue; }
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    cfg.mcpServers = Object.assign({}, cfg.mcpServers, { 'write-it': entry });
    const tmp = file + '.write-it.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
    // Read it back: this is what Claude will see.
    const back = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    if (!back.mcpServers || !back.mcpServers['write-it']) throw new Error('entry missing after writing');
    console.log('Added Write It to: ' + file);
    done++;
  } catch (e) { console.log('Could not write ' + file + ': ' + e.message); }
}
if (!done) {
  console.log('Could not update any Claude config.');
  console.log('You can name the file yourself: node "' + path.join(here, 'add-to-claude.js') + '" "C:\\path\\to\\claude_desktop_config.json"');
  process.exit(1);
}

// End-to-end check: start the connector exactly as Claude will and ask it for its tools.
const child = cp.spawn(entry.command, entry.args, { env: Object.assign({}, process.env, entry.env), stdio: ['pipe', 'pipe', 'pipe'] });
let out = '', err = '', finished = false;
const finish = (line) => {
  if (finished) return;
  finished = true;
  console.log(line);
  try { child.kill(); } catch (e) { /* already gone */ }
  console.log('');
  console.log('Now fully quit Claude Desktop (right-click its tray icon > Quit, not just close the window), then open it again.');
  console.log('In Claude, Settings > Developer should list "write-it" as running.');
  setTimeout(() => process.exit(0), 100);
};
child.on('error', (e) => finish('Check FAILED: could not start the connector (' + e.message + ').'));
child.stderr.on('data', (d) => { err += d; });
child.stdout.on('data', (d) => {
  out += d;
  for (const line of out.split('\n')) {
    let m; try { m = JSON.parse(line); } catch (e) { continue; }
    if (m.id === 2 && m.result && Array.isArray(m.result.tools)) {
      const names = m.result.tools.map((t) => t.name);
      if (names.length === 1 && names[0] === 'write_it_status') {
        finish('Check: the connector starts, but it could not reach Write It. Open Write It, make sure Connections shows the local connection as running, then restart Claude.' + (err ? ' (' + err.trim().split('\n').pop() + ')' : ''));
      } else {
        finish('Check OK: the connector started and Write It offers ' + names.length + ' tools.');
      }
    }
  }
});
setTimeout(() => finish('Check: no answer from the connector within 10 seconds.' + (err ? ' ' + err.trim().split('\n').pop() : '')), 10000);
const send = (o) => child.stdin.write(JSON.stringify(o) + '\n');
send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'write-it-installer', version: '1' } } });
send({ jsonrpc: '2.0', method: 'notifications/initialized' });
send({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
`;

const INSTALL_CMD = [
  '@echo off',
  'where node >nul 2>nul',
  'if errorlevel 1 (',
  '  echo Node.js was not found on this computer. Claude needs it to run the Write It connector.',
  '  echo Install it from https://nodejs.org ^(or run: winget install OpenJS.NodeJS.LTS^), then double-click this file again.',
  '  pause',
  '  exit /b 1',
  ')',
  'node "%~dp0add-to-claude.js" %*',
  'pause',
  '',
].join('\r\n');

const quote = (s: string) => (/[\s"']/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);

/**
 * Lets Claude Desktop and Claude Code work with Write It's documents.
 * Writes a tiny connector next to the app data, plus a key only this computer can read,
 * and adds one "write-it" entry to Claude's config without touching anything else in it.
 */
export class ClaudeConnect {
  private dir: string;
  private keyFile: string;
  private shimPath: string;

  constructor(private opts: ClaudeConnectOptions) {
    this.dir = opts.storeMode
      ? path.join(opts.homeDir ?? os.homedir(), '.write-it', 'claude-mcp')
      : path.join(opts.userDataDir, 'claude-mcp');
    this.keyFile = path.join(this.dir, 'key');
    this.shimPath = path.join(this.dir, 'write-it-mcp.js');
  }

  /** Creates the key on first use. The bridge accepts this key from the connector. */
  keyValue(): string {
    try {
      const existing = fs.readFileSync(this.keyFile, 'utf-8').trim();
      if (existing) return existing;
    } catch {
      /* create below */
    }
    fs.mkdirSync(this.dir, { recursive: true });
    const key = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(this.keyFile, key, { encoding: 'utf-8', mode: 0o600 });
    return key;
  }

  private desiredEntry(): ServerEntry {
    return {
      // A Store package's exe sits in a protected folder other apps can't run, so use Node there.
      command: this.opts.isPackaged && !this.opts.storeMode ? this.opts.execPath : 'node',
      args: [this.shimPath],
      env: {
        WRITE_IT_URL: `http://127.0.0.1:${this.opts.getPort()}`,
        WRITE_IT_KEY_FILE: this.keyFile,
        ...(this.opts.isPackaged && !this.opts.storeMode ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      },
    };
  }

  private installShim(): void {
    this.keyValue();
    fs.mkdirSync(this.dir, { recursive: true });
    fs.writeFileSync(this.shimPath, fs.readFileSync(this.opts.shimSource));
  }

  /** null = file missing, 'invalid' = exists but is not valid JSON. */
  private readConfig(file: string): Record<string, any> | null | 'invalid' {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf-8');
    if (!raw.trim()) return {};
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : 'invalid';
    } catch {
      return 'invalid';
    }
  }

  /** Store mode rewrites `command` to the absolute node.exe it found, so that part must not count as a mismatch. */
  private sameEntry(have: ServerEntry, want: ServerEntry): boolean {
    const strip = (e: ServerEntry) => JSON.stringify({ args: e.args, env: e.env, ...(this.opts.storeMode ? {} : { command: e.command }) });
    return strip(have) === strip(want);
  }

  status(): ClaudeConnectStatus {
    const candidates = claudeConfigCandidates();
    const want = this.desiredEntry();
    let configPath = candidates[0];
    let configExists = false;
    let entry: ServerEntry | undefined;
    for (const file of candidates) {
      const config = this.readConfig(file);
      if (config !== null) configExists = true;
      const here = config && config !== 'invalid' ? (config.mcpServers?.[SERVER_NAME] as ServerEntry | undefined) : undefined;
      if (here && (!entry || this.sameEntry(here, want))) {
        entry = here;
        configPath = file;
      }
    }
    const snippet = JSON.stringify({ mcpServers: { [SERVER_NAME]: want } }, null, 2);
    const envFlags = Object.entries(want.env).map(([k, v]) => `--env ${quote(`${k}=${v}`)}`);
    return {
      available: true,
      configPath,
      configExists,
      connected: Boolean(entry),
      upToDate: Boolean(entry) && this.sameEntry(entry as ServerEntry, want),
      serverName: SERVER_NAME,
      snippet,
      claudeCodeCommand: `claude mcp add ${SERVER_NAME} ${envFlags.join(' ')} -- ${quote(want.command)} ${quote(this.shimPath)}`,
      bridgeRunning: this.opts.isBridgeRunning(),
      port: this.opts.getPort(),
    };
  }

  private writeAtomic(file: string, data: string): void {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, data, 'utf-8');
    fs.renameSync(tmp, file);
  }

  /** Store mode: writes entry.json + a script the user double-clicks (it runs outside the package). */
  private prepareInstaller(): string {
    this.installShim();
    fs.writeFileSync(path.join(this.dir, 'entry.json'), JSON.stringify(this.desiredEntry(), null, 2), 'utf-8');
    fs.writeFileSync(path.join(this.dir, 'add-to-claude.js'), INSTALL_JS, 'utf-8');
    for (const stale of ['add-to-claude.ps1']) fs.rmSync(path.join(this.dir, stale), { force: true });
    const cmd = path.join(this.dir, 'Add Write It to Claude.cmd');
    fs.writeFileSync(cmd, INSTALL_CMD, 'utf-8');
    return cmd;
  }

  connect(): ClaudeConnectResult {
    if (this.opts.storeMode) {
      try {
        const cmd = this.prepareInstaller();
        this.opts.reveal?.(cmd);
        return {
          ok: true,
          status: this.status(),
          message:
            'A folder just opened. Double-click "Add Write It to Claude.cmd" in it and read what it prints, then fully quit and reopen Claude Desktop. (Windows stops Store apps from editing Claude\'s config directly. Node.js must be installed.)',
        };
      } catch (err) {
        return { ok: false, error: `Couldn't prepare the Claude setup: ${(err as Error).message}` };
      }
    }
    try {
      const targets = claudeConfigCandidates().filter((f, i) => i === 0 || fs.existsSync(f) || fs.existsSync(path.dirname(f)));
      this.installShim();
      let written = 0;
      let invalid = '';
      for (const file of targets) {
        const config = this.readConfig(file);
        if (config === 'invalid') {
          invalid = file;
          continue;
        }
        const next: Record<string, any> = config ?? {};
        const backup = `${file}.write-it-backup`;
        if (config && !fs.existsSync(backup)) fs.copyFileSync(file, backup);
        next.mcpServers = { ...(next.mcpServers ?? {}), [SERVER_NAME]: this.desiredEntry() };
        this.writeAtomic(file, `${JSON.stringify(next, null, 2)}\n`);
        written++;
      }
      if (!written) {
        return {
          ok: false,
          error: `Claude's config file isn't valid JSON, so Write It left it alone: ${invalid}. Fix or delete it, or paste the config by hand.`,
        };
      }
      return { ok: true, status: this.status(), message: 'Added to Claude. Fully quit and reopen Claude Desktop to start using it.' };
    } catch (err) {
      return { ok: false, error: `Couldn't update Claude's config: ${(err as Error).message}` };
    }
  }

  disconnect(): ClaudeConnectResult {
    try {
      for (const file of claudeConfigCandidates()) {
        const config = this.readConfig(file);
        if (config === 'invalid') {
          return { ok: false, error: `Claude's config file isn't valid JSON, so Write It left it alone: ${file}.` };
        }
        if (config?.mcpServers?.[SERVER_NAME]) {
          delete config.mcpServers[SERVER_NAME];
          this.writeAtomic(file, `${JSON.stringify(config, null, 2)}\n`);
        }
      }
      return { ok: true, status: this.status(), message: 'Removed from Claude. Restart Claude Desktop to apply.' };
    } catch (err) {
      return { ok: false, error: `Couldn't update Claude's config: ${(err as Error).message}` };
    }
  }
}
