/**
 * Human biology (spec §5, §6.6, §23).
 * Needs are *reserves* that deplete in simulation days and are restored by
 * actions. Health is damaged by prolonged deprivation, illness and age;
 * death always has a recorded cause — never a bare random roll.
 *
 * Tuning note (§37 honesty): at the base ratio (1 real second ≈ 1 sim day)
 * "daily" cycles are fast — the world is a timelapse. Decay rates below are
 * chosen so autonomous behaviour stays legible at that ratio.
 */
import type { Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { clamp } from '../core/utils';
import { ageYears, lifeStage } from './LifeCycleSystem';

export interface BiologyContext {
  nowDays: number;
  season: string;
  hasShelter: boolean; // sleeping sheltered tonight
  rng: RNG;
  /** Called when the human dies; the world records it. */
  onDeath: (h: Human, cause: string) => void;
  /** Called when a human falls ill. */
  onIllness: (h: Human, name: string) => void;
}

const ILLNESSES = [
  { name: 'lung fever', duration: [10, 30] },
  { name: 'stomach sickness', duration: [4, 12] },
  { name: 'wound infection', duration: [8, 25] },
  { name: 'winter cough', duration: [6, 18] },
  { name: 'fever', duration: [5, 15] },
];

export class BiologySystem {
  tick(h: Human, dtDays: number, ctx: BiologyContext): void {
    if (!h.alive) return;
    const stage = lifeStage(h, ctx.nowDays);
    const age = ageYears(h, ctx.nowDays);

    // --- Needs depletion (per sim day) ---
    const activityFactor =
      h.activity === 'walking' || h.activity === 'working' || h.activity === 'hunting'
        ? 1.35
        : h.activity === 'sleeping'
          ? 0.55
          : 1.0;
    const childFactor = stage === 'infant' || stage === 'toddler' ? 0.7 : 1.0;

    // Reserves model: nutrition ≈ 40 sim days, hydration ≈ 40.
    // (Playability tuning for the 1-day-per-second timelapse ratio — see README §37.)
    h.nutrition = clamp(h.nutrition - dtDays * (100 / 40) * activityFactor * childFactor, 0, 100);
    h.hydration = clamp(h.hydration - dtDays * (100 / 40) * activityFactor * childFactor, 0, 100);
    // Energy cost is activity-based: walking is cheap, hard labour is costly.
    if (h.activity === 'sleeping') {
      h.energy = clamp(h.energy + dtDays * (100 / 3), 0, 100);
    } else {
      const energyDays =
        h.activity === 'walking' || h.activity === 'exploring' || h.activity === 'migrating' ? 30
        : h.activity === 'gathering' || h.activity === 'building' || h.activity === 'farming' || h.activity === 'hunting' ? 16
        : 18; // idle, socializing, caring, resting...
      h.energy = clamp(h.energy - dtDays * (100 / energyDays) * activityFactor, 0, 100);
    }

    // Pregnancy drains the mother (mild — she must eat a little more).
    if (h.pregnant) {
      h.nutrition = clamp(h.nutrition - dtDays * 1.5, 0, 100);
      h.energy = clamp(h.energy - dtDays * 2, 0, 100);
    }

    // --- Health consequences ---
    let damage = 0;
    let cause = '';
    if (h.hydration < 12) { damage += dtDays * 6; cause = 'dehydration'; }
    if (h.nutrition < 15) { damage += dtDays * 4; cause = 'starvation'; }
    if (h.energy < 4) { damage += dtDays * 2.5; cause = 'exhaustion'; }
    if (ctx.season === 'Winter' && !ctx.hasShelter && h.energy < 30) {
      damage += dtDays * 3; cause = 'exposure to cold';
    }
    if (h.sick) {
      damage += dtDays * 0.4;
      cause = h.sickName ?? 'illness';
      if (ctx.nowDays >= (h.sickUntilDay ?? 0)) {
        // Recovery chance scales with vigour and current health.
        const recoverP = 0.5 + h.genotype.vigour * 0.35 + h.health / 250;
        if (ctx.rng.chance(recoverP)) {
          h.sick = false;
          h.sickUntilDay = undefined;
          h.sickName = undefined;
          h.health = clamp(h.health + 8, 0, 100);
        } else {
          h.sickUntilDay = ctx.nowDays + ctx.rng.range(4, 10);
        }
      }
    }

    // Ageing: after 50 the body slowly declines; vigour slows it.
    const vigour = h.genotype.vigour;
    if (age > 50) {
      damage += dtDays * (0.02 + (age - 50) * 0.004) * (1.3 - vigour);
      if (!cause) cause = 'old age';
    }

    if (damage > 0) {
      h.health = clamp(h.health - damage, 0, 100);
    } else if (h.nutrition > 45 && h.hydration > 45 && h.energy > 30 && !h.sick) {
      h.health = clamp(h.health + dtDays * 4, 0, 100); // gentle recovery
    }

    // --- New illness (cause-linked: low health, winter, crowding) ---
    if (!h.sick && h.alive) {
      let risk = 0.0003;
      if (h.health < 45) risk += 0.0025;
      if (ctx.season === 'Winter') risk += 0.001;
      if (h.nutrition < 30) risk += 0.0015;
      if (ctx.rng.chance(risk * dtDays * 2)) {
        const ill = ctx.rng.pick(ILLNESSES)!;
        h.sick = true;
        h.sickName = ill.name;
        h.sickUntilDay = ctx.nowDays + ctx.rng.range(ill.duration[0], ill.duration[1]);
        ctx.onIllness(h, ill.name);
      }
    }

    // --- Death (always with a cause) ---
    if (h.health <= 0) {
      ctx.onDeath(h, cause || 'failing health');
      return;
    }
    // Frailty death in old age: probability rises steeply with age & low health.
    if (age > 60) {
      const p = dtDays * 0.0006 * Math.pow(age - 55, 1.6) * (1.4 - h.health / 100);
      if (ctx.rng.chance(p)) {
        ctx.onDeath(h, h.sick ? (h.sickName ?? 'illness') : 'old age');
      }
    }
  }

  /** Instant needs restoration from actions (validated by the world). */
  eat(h: Human, amount: number): void {
    h.nutrition = clamp(h.nutrition + amount, 0, 100);
  }

  drink(h: Human, amount: number): void {
    h.hydration = clamp(h.hydration + amount, 0, 100);
  }

  rest(h: Human, amount: number): void {
    h.energy = clamp(h.energy + amount, 0, 100);
  }
}
