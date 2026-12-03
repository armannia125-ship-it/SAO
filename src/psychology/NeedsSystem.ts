/**
 * The ten basic needs (spec §5). Each need is 0..100 (100 = fully met).
 * Behaviour is the *conflict* between needs — the decision system weighs
 * them against personality, duties and goals.
 */
import type { Human } from '../core/types';
import { clamp } from '../core/utils';

export interface NeedState {
  food: number;
  water: number;
  sleep: number;
  security: number;
  health: number;
  social: number;
  family: number;
  activity: number;
  rest: number;
  purpose: number;
}

export function computeNeeds(h: Human, ctx: { nearOthers: number; hasShelter: boolean; hasFamily: boolean }): NeedState {
  const e = h.emotions;
  return {
    food: h.nutrition,
    water: h.hydration,
    sleep: h.energy,
    security: clamp(50 + (ctx.hasShelter ? 30 : 0) + (ctx.nearOthers > 0 ? 15 : -10) - e.fear * 0.4, 0, 100),
    health: h.health,
    social: clamp(100 - e.loneliness, 0, 100),
    family: ctx.hasFamily ? clamp(50 + e.belonging * 0.5, 0, 100) : 60,
    activity: clamp(100 - (h.activity === 'idle' ? 40 : 0), 0, 100),
    rest: h.energy,
    purpose: clamp(40 + h.goals.filter((g) => !g.satisfied).length * 8 + e.contentment * 0.2, 0, 100),
  };
}

/** The most urgent need (lowest value), with its urgency weight. */
export function dominantNeed(needs: NeedState): { key: keyof NeedState; value: number } {
  let best: keyof NeedState = 'food';
  let bestVal = Infinity;
  for (const k of Object.keys(needs) as (keyof NeedState)[]) {
    if (needs[k] < bestVal) {
      bestVal = needs[k];
      best = k;
    }
  }
  return { key: best, value: bestVal };
}
