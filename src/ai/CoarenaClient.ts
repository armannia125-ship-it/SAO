/**
 * Coarena API client (spec §27): OpenAI-compatible POST /chat/completions.
 *
 * SECURITY NOTE (§37): this is a frontend-only app, so the API key lives in
 * browser memory and is extractable by anyone with devtools. Never hardcode
 * a key in source, never log it. Default: memory-only (not persisted).
 * If Coarena blocks browser CORS, a user-owned proxy is required — the app
 * does not create one without explicit user consent.
 */
import type { AISettings } from '../core/types';

export interface AIResponse {
  ok: boolean;
  status: number;
  content?: string;
  error?: string;
  latencyMs: number;
  tokensUsed?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class CoarenaClient {
  constructor(private settings: AISettings) {}

  updateSettings(s: AISettings): void {
    this.settings = s;
  }

  async chat(messages: ChatMessage[], timeoutMs = 20000): Promise<AIResponse> {
    const { baseUrl, model, apiKey, temperature } = this.settings;
    if (!apiKey) return { ok: false, status: 0, error: 'No API key configured', latencyMs: 0 };
    const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          response_format: { type: 'json_object' },
        }),
        signal: controller.signal,
      });
      const latencyMs = performance.now() - started;
      if (!res.ok) {
        let detail = '';
        try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ }
        return { ok: false, status: res.status, error: `HTTP ${res.status} ${detail}`, latencyMs };
      }
      const json = await res.json();
      const content: string | undefined =
        json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.text;
      const tokensUsed: number | undefined = json?.usage?.total_tokens;
      if (!content) return { ok: false, status: res.status, error: 'Empty model response', latencyMs };
      return { ok: true, status: res.status, content, latencyMs, tokensUsed };
    } catch (err) {
      const latencyMs = performance.now() - started;
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, status: 0, error: msg.includes('abort') ? 'Request timed out' : msg, latencyMs };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Lightweight connectivity test (no key is ever logged). */
  async testConnection(): Promise<AIResponse> {
    return this.chat([
      { role: 'system', content: 'You are a connectivity probe. Reply with a JSON object only.' },
      { role: 'user', content: 'Reply with {"status":"ok"}' },
    ], 12000);
  }
}
