/**
 * Action validation (spec §10.1, §28): the AI may only *propose*.
 * Every proposal is checked against world rules before execution.
 * The AI can never change age, genetics, births, deaths, resources or
 * family relations directly.
 */
import type { Action, Human } from '../core/types';
import { isAdult, isDependent } from '../humans/LifeCycleSystem';
import { areCloseKin, type HumanIndex } from '../family/GenealogySystem';

const KNOWN_ACTIONS = new Set([
  'idle', 'eat_from_stockpile', 'gather_food', 'gather_wood', 'gather_stone',
  'drink', 'sleep', 'rest', 'socialize', 'court', 'bond', 'care_child',
  'build', 'farm', 'hunt', 'explore', 'practice_skill', 'play', 'learn',
  'migrate', 'teach', 'resolve_conflict', 'return_home',
]);

export interface ValidationResult {
  ok: boolean;
  reason?: string;
  action?: Action;
}

export class ActionValidator {
  validate(h: Human, proposed: unknown, index: HumanIndex, nowDays: number): ValidationResult {
    if (!proposed || typeof proposed !== 'object') return { ok: false, reason: 'not an object' };
    const p = proposed as Record<string, unknown>;
    const type = typeof p.type === 'string' ? p.type : '';
    if (!KNOWN_ACTIONS.has(type)) return { ok: false, reason: `unknown action "${type}"` };

    // Hard world rules — no AI output can override these.
    if (type === 'court' || type === 'bond') {
      if (!isAdult(h, nowDays)) return { ok: false, reason: 'minors cannot court' };
      const targetId = typeof p.targetId === 'string' ? p.targetId : undefined;
      if (targetId) {
        const target = index.get(targetId);
        if (!target) return { ok: false, reason: 'target does not exist' };
        if (!isAdult(target, nowDays)) return { ok: false, reason: 'target is a minor' };
        if (areCloseKin(index, h.id, targetId)) return { ok: false, reason: 'close kin' };
      }
    }
    if (type === 'hunt' && isDependent(h, nowDays)) {
      return { ok: false, reason: 'dependents cannot hunt' };
    }
    if (type === 'build' && !isAdult(h, nowDays)) {
      return { ok: false, reason: 'minors cannot build' };
    }

    const action: Action = {
      type,
      targetId: typeof p.targetId === 'string' ? p.targetId : undefined,
      targetPos:
        p.targetPos && typeof p.targetPos === 'object'
          ? { x: Number((p.targetPos as { x?: unknown }).x) || 0, z: Number((p.targetPos as { z?: unknown }).z) || 0 }
          : undefined,
      durationDays: typeof p.durationDays === 'number' ? Math.min(2, Math.max(0.05, p.durationDays)) : 0.3,
      elapsedDays: 0,
      reason: typeof p.reason === 'string' ? p.reason.slice(0, 200) : undefined,
    };
    return { ok: true, action };
  }
}
