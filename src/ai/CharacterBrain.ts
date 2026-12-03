/**
 * Character brain (spec §10, §27.2): three tiers —
 *  - Active Cognitive Agent: near the camera / important decisions → AI.
 *  - Local Autonomous Agent: utility decision-making (DecisionSystem).
 *  - Background Population: reduced frequency.
 * The AI proposes; ActionValidator disposes; FallbackBrain covers outages.
 */
import type { Action, Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { DecisionSystem, type DecisionContext } from '../psychology/DecisionSystem';
import { CoarenaClient } from './CoarenaClient';
import { PromptBuilder, type BrainContext } from './PromptBuilder';
import { ActionValidator } from './ActionValidator';
import type { RequestQueue } from './RequestQueue';
import type { HumanIndex } from '../family/GenealogySystem';

export interface BrainDeps {
  rng: RNG;
  decision: DecisionSystem;
  client: CoarenaClient;
  promptBuilder: PromptBuilder;
  validator: ActionValidator;
  queue: RequestQueue;
  index: HumanIndex;
  aiEnabled: boolean;
  aiFrequency: number;
  /** Is this character near the camera / in an important situation? */
  isImportant: (h: Human) => boolean;
  onAiDecision: (h: Human, action: Action, reason: string) => void;
  onAiMemory: (h: Human, summary: string, importance: number) => void;
}

export class CharacterBrain {
  constructor(private deps: BrainDeps) {}

  /** Decide the next action for a human. May enqueue an AI consultation. */
  decide(h: Human, ctx: DecisionContext, brainCtx: BrainContext, nowDays: number): Action {
    const local = this.deps.decision.decide(h, ctx);

    // Consult the AI only for important decisions, within budget.
    const important = this.deps.isImportant(h) || this.isMajorDecision(local);
    if (this.deps.aiEnabled && important && this.deps.rng.chance(this.deps.aiFrequency)) {
      const enqueued = this.deps.queue.enqueue({
        characterId: h.id,
        priority: important ? 10 : 1,
        enqueuedDay: nowDays,
        run: async () => {
          await this.consultAI(h, brainCtx, nowDays);
        },
      });
      if (enqueued) {
        // Until the AI answers, the local brain's choice stands.
        return local;
      }
    }
    return local;
  }

  private isMajorDecision(a: Action): boolean {
    return ['migrate', 'build', 'court', 'resolve_conflict', 'teach'].includes(a.type);
  }

  private async consultAI(h: Human, brainCtx: BrainContext, nowDays: number): Promise<void> {
    const { client, promptBuilder, validator, queue } = this.deps;
    const res = await client.chat([
      { role: 'system', content: promptBuilder.buildSystemPrompt() },
      { role: 'user', content: promptBuilder.buildUserPrompt(h, brainCtx, nowDays) },
    ]);
    queue.record({
      id: `rec_${h.id}_${nowDays.toFixed(1)}`,
      characterId: h.id,
      day: nowDays,
      ok: res.ok,
      latencyMs: res.latencyMs,
      tokensUsed: res.tokensUsed,
      error: res.error,
    });
    if (!res.ok || !res.content) return; // fallback brain already decided

    let parsed: unknown;
    try {
      parsed = JSON.parse(res.content);
    } catch {
      return; // malformed output — ignore, local brain stands
    }
    const obj = parsed as Record<string, unknown>;
    const proposed = (obj.action as Record<string, unknown>) ?? obj;
    const validation = validator.validate(h, proposed, this.deps.index, nowDays);
    if (validation.ok && validation.action) {
      // The AI's proposal becomes the character's next action.
      h.currentAction = validation.action;
      this.deps.onAiDecision(h, validation.action, validation.action.reason ?? 'AI decision');
    }
    // Memory candidates from the AI become episodic memories (validated shape).
    const mems = obj.memoryCandidates;
    if (Array.isArray(mems)) {
      for (const m of mems.slice(0, 3)) {
        const mm = m as Record<string, unknown>;
        if (typeof mm.summary === 'string' && typeof mm.importance === 'number') {
          this.deps.onAiMemory(h, mm.summary.slice(0, 240), Math.min(1, Math.max(0, mm.importance)));
        }
      }
    }
    // Emotional state hints nudge the character's emotions (bounded).
    const emo = obj.emotionalState as Record<string, unknown> | undefined;
    if (emo) {
      const nudge = (key: 'fear' | 'anxiety' | 'happiness', v: unknown) => {
        if (typeof v === 'number') {
          const target = Math.min(100, Math.max(0, v * 100));
          h.emotions[key] = h.emotions[key] * 0.7 + target * 0.3;
        }
      };
      nudge('fear', emo.fear);
      nudge('anxiety', emo.stress);
      nudge('happiness', emo.curiosity);
    }
  }
}
