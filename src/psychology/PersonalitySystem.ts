/**
 * Personality (spec §4.1): Big Five + behavioural traits.
 * These are *tendencies* that bias decisions — never deterministic scripts.
 * They drift slowly with life experience (spec §4.1: "they change with
 * experience and life conditions").
 */
import type { Personality } from '../core/types';
import type { RNG } from '../core/RNG';
import { clamp } from '../core/utils';

export function randomPersonality(rng: RNG): Personality {
  const n = () => rng.gaussianClamped(0.5, 0.22, 0.02, 0.98);
  return {
    openness: n(),
    conscientiousness: n(),
    extraversion: n(),
    agreeableness: n(),
    neuroticism: n(),
    riskTaking: n(),
    curiosity: n(),
    patience: n(),
    perseverance: n(),
    empathy: n(),
    independence: n(),
    competitiveness: n(),
    trustworthiness: n(),
    adaptability: n(),
    cooperativeness: n(),
    threatSensitivity: n(),
  };
}

/** Slow drift from experience: traits move a little toward what life rewards. */
export function driftPersonality(p: Personality, rng: RNG, dtYears: number): void {
  const step = 0.002 * dtYears;
  const keys = Object.keys(p) as (keyof Personality)[];
  for (const k of keys) {
    p[k] = clamp(p[k] + rng.gaussian() * step, 0.02, 0.98);
  }
}
