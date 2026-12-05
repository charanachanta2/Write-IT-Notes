import type { AiAction } from '../../src/types/document';

export interface LocalGptRequest {
  action: AiAction;
  text: string;
  prompt?: string;
  tone?: string;
  model: string;
}

export type LocalGptCredentials = { endpoint: string; token: string };

export class LocalGptError extends Error {
  constructor(message: string, public code: 'signed_out' | 'offline' | 'failed' = 'failed') {
    super(message);
  }
}

const ACTION_INSTRUCTIONS: Record<AiAction, string> = {
  generate: 'Generate well-structured, engaging document content based on the prompt below.',
  continue: 'Continue writing seamlessly from the end of the provided text, matching its voice and style.',
  rewrite: 'Rewrite the selected text to be clearer and more compelling while preserving its meaning.',
  improve: 'Improve the clarity, flow, and prose quality of the selected text.',
  grammar: 'Correct all grammatical, spelling, and punctuation errors in the selected text without changing its voice.',
  summarize: 'Summarize the provided text concisely, capturing the core points.',
  expand: 'Expand on the provided text with deeper detail, examples, and supporting context.',
  change_tone: 'Rewrite the selected text in the requested tone while preserving the core message.',
  explain: 'Explain the selected text clearly and concisely for the reader.',
};

export class LocalGptClient {
  /** Supplies the signed-in account's address and token (null when signed out). */
  constructor(private credentials: () => LocalGptCredentials | null) {}

  /** Is LocalGPT running, and which models can this account use? */
  async checkHealth(endpoint: string): Promise<{ connected: boolean; models: string[] }> {
    const base = endpoint.replace(/\/$/, '');
    try {
      const ping = await fetch(`${base}/api/ecosystem/ping`, { signal: AbortSignal.timeout(2000) });
      const info = (await ping.json().catch(() => ({}))) as { service?: string };
      if (!ping.ok || info.service !== 'localgpt') return { connected: false, models: [] };
    } catch {
      return { connected: false, models: [] };
    }

    const creds = this.credentials();
    if (!creds) return { connected: true, models: [] };
    try {
      const res = await fetch(`${base}/v1/models`, {
        headers: { Authorization: `Bearer ${creds.token}` },
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ id: string }> };
        return { connected: true, models: (data.data ?? []).map((m) => m.id) };
      }
    } catch {
      // running, but the model list isn't available right now
    }
    return { connected: true, models: [] };
  }

  async runAction(req: LocalGptRequest): Promise<string> {
    const creds = this.credentials();
    if (!creds) throw new LocalGptError('Sign in to use LocalGPT.', 'signed_out');
    const base = creds.endpoint.replace(/\/$/, '');

    const systemPrompt = [
      'You are LocalGPT, an offline writing assistant integrated into Write IT.',
      ACTION_INSTRUCTIONS[req.action],
      req.tone ? `Target tone: ${req.tone}.` : '',
      'Return only the resulting text without meta-commentary or markdown wrappers unless requested.',
    ]
      .filter(Boolean)
      .join(' ');

    const userContent = req.prompt ? `${req.prompt}\n\n---\nContext:\n${req.text}` : req.text;

    let res: Response;
    try {
      res = await fetch(`${base}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${creds.token}` },
        body: JSON.stringify({
          // LocalGPT maps "auto:writing" (or any name it doesn't know) to the writing model.
          model: req.model || 'auto:writing',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
          temperature: 0.4,
        }),
        signal: AbortSignal.timeout(10 * 60 * 1000),
      });
    } catch {
      throw new LocalGptError(`Can't reach LocalGPT at ${base}. Start LocalGPT and try again.`, 'offline');
    }

    if (res.status === 401) {
      throw new LocalGptError('Your LocalGPT sign-in expired. Sign in again.', 'signed_out');
    }
    const data = (await res.json().catch(() => ({}))) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string } | string;
    };
    if (!res.ok) {
      const detail = typeof data.error === 'string' ? data.error : data.error?.message;
      throw new LocalGptError(detail || `LocalGPT returned HTTP ${res.status}.`);
    }
    const out = data.choices?.[0]?.message?.content?.trim();
    if (!out) throw new LocalGptError('LocalGPT returned an empty answer.');
    return out;
  }
}
