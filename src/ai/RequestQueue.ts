/**
 * AI request scheduling (spec §27.1): priority queue, per-character
 * cooldown, global rate budget. The AI is consulted for important
 * decisions only — never per-frame, never per-character-per-tick.
 */
import type { RNG } from '../core/RNG';

export interface AIRequest {
  id: string;
  characterId: string;
  priority: number; // higher = sooner
  enqueuedDay: number;
  run: () => Promise<void>;
}

export interface AIRequestRecord {
  id: string;
  characterId: string;
  day: number;
  ok: boolean;
  latencyMs: number;
  tokensUsed?: number;
  error?: string;
}

export class RequestQueue {
  private queue: AIRequest[] = [];
  private lastRequestByChar = new Map<string, number>();
  private requestTimesReal: number[] = []; // real timestamps for rate limiting
  history: AIRequestRecord[] = [];
  totalTokens = 0;
  private counter = 0;

  constructor(
    private rng: RNG,
    private maxPerMinute: number,
    private cooldownDays: number,
  ) {}

  setBudget(maxPerMinute: number, cooldownDays: number): void {
    this.maxPerMinute = maxPerMinute;
    this.cooldownDays = cooldownDays;
  }

  /** Enqueue if the character is off cooldown. Returns false if rejected. */
  enqueue(req: Omit<AIRequest, 'id'>): boolean {
    const last = this.lastRequestByChar.get(req.characterId);
    if (last !== undefined && req.enqueuedDay - last < this.cooldownDays) return false;
    this.queue.push({ ...req, id: `ai_${++this.counter}` });
    this.queue.sort((a, b) => b.priority - a.priority || a.enqueuedDay - b.enqueuedDay);
    return true;
  }

  /** Run due requests within the rate budget. */
  async process(nowRealMs: number): Promise<void> {
    this.requestTimesReal = this.requestTimesReal.filter((t) => nowRealMs - t < 60_000);
    while (this.queue.length > 0 && this.requestTimesReal.length < this.maxPerMinute) {
      const req = this.queue.shift()!;
      this.requestTimesReal.push(nowRealMs);
      this.lastRequestByChar.set(req.characterId, req.enqueuedDay);
      try {
        await req.run();
      } catch (err) {
        console.error('[RequestQueue] AI request failed', err);
      }
    }
  }

  get pending(): number {
    return this.queue.length;
  }

  record(rec: AIRequestRecord): void {
    this.history.push(rec);
    if (rec.tokensUsed) this.totalTokens += rec.tokensUsed;
    if (this.history.length > 100) this.history = this.history.slice(-100);
  }
}
