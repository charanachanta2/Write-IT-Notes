/**
 * Write It's connector for Claude Desktop / Claude Code.
 *
 * Claude launches this file as a stdio MCP server. It has no dependencies: it speaks
 * newline-delimited JSON-RPC on stdin/stdout and forwards tool calls to the Write It app
 * running on this computer (http://127.0.0.1:<port>), using a local key read from a file.
 *
 *   WRITE_IT_URL       default http://127.0.0.1:3942
 *   WRITE_IT_KEY_FILE  file holding the key (read on every call, so it never needs a restart)
 *
 * Only JSON-RPC may go to stdout. Everything else goes to stderr.
 */
import fs from 'node:fs';
import http from 'node:http';
import readline from 'node:readline';

const BASE = (process.env.WRITE_IT_URL || 'http://127.0.0.1:3942').replace(/\/+$/, '');
const KEY_FILE = process.env.WRITE_IT_KEY_FILE || '';
const DEFAULT_PROTOCOL = '2024-11-05';

type Json = Record<string, any>;

const NOT_RUNNING =
  'Write It is not running. Open the Write It app on this computer (its connector must be switched on in Write It > Connections), then try again.';

function readKey(): string {
  try {
    return fs.readFileSync(KEY_FILE, 'utf-8').trim();
  } catch {
    return '';
  }
}

function request(method: 'GET' | 'POST', route: string, body?: unknown): Promise<{ status: number; data: Json }> {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    const req = http.request(
      `${BASE}${route}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${readKey()}`,
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        },
        timeout: 60_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode ?? 0, data: JSON.parse(Buffer.concat(chunks).toString('utf-8')) });
          } catch {
            resolve({ status: res.statusCode ?? 0, data: {} });
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function reply(id: unknown, result: unknown): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
}

function fail(id: unknown, code: number, message: string): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } })}\n`);
}

const toolText = (text: string, isError = false) => ({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) });

async function listTools(): Promise<unknown[]> {
  try {
    const { status, data } = await request('GET', '/tools');
    if (status === 200 && Array.isArray(data.tools)) return data.tools;
    process.stderr.write(`[write-it] /tools answered ${status}: ${data.error ?? ''}\n`);
  } catch (err) {
    process.stderr.write(`[write-it] cannot reach Write It: ${(err as Error).message}\n`);
  }
  // Keep Claude able to show something useful even if the app is closed.
  return [
    {
      name: 'write_it_status',
      description: 'Check whether the Write It app is running and reachable.',
      inputSchema: { type: 'object', properties: {} },
    },
  ];
}

async function callTool(name: string, args: Json) {
  if (name === 'write_it_status') {
    try {
      const { status, data } = await request('GET', '/tools');
      return status === 200
        ? toolText('Write It is running and connected.')
        : toolText(String(data.error || `Write It answered HTTP ${status}.`), true);
    } catch {
      return toolText(NOT_RUNNING, true);
    }
  }
  try {
    const { status, data } = await request('POST', '/mcp', { tool: name, args });
    if (status === 200 && data.ok) return toolText(JSON.stringify(data.result, null, 2));
    return toolText(String(data.error || `Write It answered HTTP ${status}.`), true);
  } catch {
    return toolText(NOT_RUNNING, true);
  }
}

async function handle(msg: Json): Promise<void> {
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;
  try {
    switch (method) {
      case 'initialize':
        reply(id, {
          protocolVersion: typeof params?.protocolVersion === 'string' ? params.protocolVersion : DEFAULT_PROTOCOL,
          capabilities: { tools: {} },
          serverInfo: { name: 'write-it', version: '2.1.0' },
        });
        return;
      case 'ping':
        reply(id, {});
        return;
      case 'tools/list':
        reply(id, { tools: await listTools() });
        return;
      case 'tools/call':
        reply(id, await callTool(String(params?.name ?? ''), (params?.arguments as Json) ?? {}));
        return;
      default:
        if (!isNotification) fail(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    if (!isNotification) fail(id, -32603, (err as Error).message);
  }
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg: Json;
  try {
    msg = JSON.parse(line);
  } catch {
    fail(null, -32700, 'Parse error');
    return;
  }
  void handle(msg);
});
rl.on('close', () => process.exit(0));
