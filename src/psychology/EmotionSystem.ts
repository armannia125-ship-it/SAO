/**
 * Emotional state (spec §4.1, §10). Emotions are continuous values that
 * respond to needs, events and relationships — and decay back toward a
 * personality-driven baseline.
 */
import type { Emotions, Human, Personality } from '../core/types';
import { clamp } from '../core/utils';

export function baselineEmotions(p: Personality): Emotions {
  return {
    happiness: 45 + p.extraversion * 20 - p.neuroticism * 10,
    sadness: 15 + p.neuroticism * 15,
    fear: 10 + p.threatSensitivity * 25,
    anger: 10 + (1 - p.agreeableness) * 20,
    anxiety: 10 + p.neuroticism * 30,
    affection: 30 + p.agreeableness * 30,
    trust: 30 + p.trustworthiness * 30,
    belonging: 40,
    loneliness: 15 + (1 - p.extraversion) * 25,
    jealousy: 8 + p.competitiveness * 20,
    contentment: 40 + p.patience * 20,
  };
}

export function tickEmotions(h: Human, dtDays: number): void {
  const e = h.emotions;
  const base = baselineEmotions(h.personality);
  const relax = Math.min(1, dtDays * 0.5); // drift back toward baseline

  // Needs push emotions around.
  const hungry = h.nutrition < 35;
  const thirsty = h.hydration < 35;
  const tired = h.energy < 30;
  const sick = h.sick;
  const lonely = h.emotions.loneliness > 60;

  const targets: Partial<Emotions> = {
    happiness: base.happiness - (hungry ? 15 : 0) - (thirsty ? 12 : 0) - (tired ? 10 : 0) - (sick ? 20 : 0),
    anxiety: base.anxiety + (hungry ? 15 : 0) + (thirsty ? 10 : 0) + (sick ? 18 : 0),
    fear: base.fear + (sick ? 12 : 0),
    anger: base.anger + (hungry ? 10 : 0) + (tired ? 8 : 0),
    loneliness: lonely ? 55 : base.loneliness,
    contentment: base.contentment - (hungry || thirsty || tired ? 15 : 0),
  };

  for (const k of Object.keys(targets) as (keyof Emotions)[]) {
    const t = clamp(targets[k]!, 0, 100);
    e[k] = clamp(e[k] + (t - e[k]) * relax, 0, 100);
  }
}

export function applyEmotion(h: Human, key: keyof Emotions, delta: number): void {
  h.emotions[key] = clamp(h.emotions[key] + delta, 0, 100);
}

/** Overall mood -100..100 used by decision-making. */
export function mood(h: Human): number {
  const e = h.emotions;
  return (
    e.happiness + e.contentment + e.affection + e.belonging
    - e.sadness - e.fear - e.anger - e.anxiety - e.loneliness
  ) / 4;
}
