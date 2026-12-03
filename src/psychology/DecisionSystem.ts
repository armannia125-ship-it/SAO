/**
 * Local autonomous decision-making (spec §10.1, §27.2 "Local Autonomous
 * Agent" + FallbackBrain). Utility scoring over candidate actions, biased
 * by needs, personality, goals, memories and relationships.
 *
 * This brain never touches world state directly — it *proposes* an Action;
 * the SimulationManager validates and executes it.
 */
import type { Action, Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { isAdult, isDependent, lifeStage } from '../humans/LifeCycleSystem';
import { computeNeeds } from './NeedsSystem';
import { mood } from './EmotionSystem';
import { clamp } from '../core/utils';

export interface DecisionContext {
  rng: RNG;
  nowDays: number;
  /** Humans within interaction range. */
  nearby: Human[];
  /** Nearest known food patch position, if any. */
  foodPatchPos?: { x: number; z: number };
  waterPos?: { x: number; z: number };
  woodPos?: { x: number; z: number };
  stonePos?: { x: number; z: number };
  gamePos?: { x: number; z: number };
  /** Settlement stockpile (shared). */
  stockpileFood: number;
  stockpileWood: number;
  stockpileStone: number;
  /** Is there a completed shelter/hut to sleep in? */
  hasShelter: boolean;
  /** Is there any useful building the settlement still lacks? */
  expansionNeeded: boolean;
  /** Dependent children needing care. */
  dependentChildren: Human[];
  /** Unfinished construction site. */
  constructionSite?: { x: number; z: number; kind: string };
  /** Farm ready to plant / harvest. */
  farmAction?: 'plant' | 'harvest';
  farmPos?: { x: number; z: number };
  /** Night time? */
  isNight: boolean;
  /** Winter? */
  isWinter: boolean;
  /** Settlement (home) position. */
  homePos: { x: number; z: number };
  distToHome: number;
  /** Nearest living parent's position (for dependent children). */
  nearestParentPos?: { x: number; z: number };
  distToParent: number;
}

interface Candidate {
  action: Action;
  score: number;
}

/** Unmet-care urgency 0..~100: higher means the child needs a parent most. */
function careNeed(c: Human): number {
  const hydrationGap = 100 - c.hydration;
  const nutritionGap = 100 - c.nutrition;
  const healthGap = 100 - c.health;
  // Infants/toddlers need constant attention.
  const base = (hydrationGap * 1.2 + nutritionGap + healthGap * 0.8) / 3;
  return base;
}

export class DecisionSystem {
  /** Choose the best action for a human right now. */
  decide(h: Human, ctx: DecisionContext): Action {
    const stage = lifeStage(h, ctx.nowDays);
    const p = h.personality;
    const needs = computeNeeds(h, {
      nearOthers: ctx.nearby.length,
      hasShelter: ctx.hasShelter,
      hasFamily: !!h.partnerId || h.childrenIds.length > 0,
    });
    const candidates: Candidate[] = [];
    const add = (type: string, score: number, extra: Partial<Action> = {}) => {
      if (score <= 0.01) return;
      candidates.push({
        score: score * (0.85 + ctx.rng.next() * 0.3), // bounded unpredictability
        action: { type, durationDays: 0.15, elapsedDays: 0, ...extra },
      });
    };

    const adult = isAdult(h, ctx.nowDays);
    const dependent = isDependent(h, ctx.nowDays);

    // --- Survival needs dominate, but personality can override (spec §5) ---
    let hungerUrgency = (100 - needs.food) / 100;
    const thirstUrgency = (100 - needs.water) / 100;
    const sleepUrgency = (100 - needs.sleep) / 100;
    // Pregnancy makes food urgent — the mother must eat for two.
    if (h.pregnant) hungerUrgency = Math.min(1, hungerUrgency + 0.25);
    // Critical dehydration/starvation: water/food outrank everything else.
    const criticalThirst = h.hydration < 22;
    const criticalHunger = h.nutrition < 18;

    // Critical survival override: when a vital need is failing, ONLY
    // survival actions are considered — nobody socialises while starving.
    const survivalCritical = h.nutrition < 35 || h.hydration < 35 || h.energy < 20;

    if (thirstUrgency > 0.3 && ctx.waterPos) {
      add('drink', criticalThirst ? 8.0 : thirstUrgency * 1.7, { targetPos: ctx.waterPos, durationDays: 0.1 });
    }
    if (hungerUrgency > 0.15) {
      const hungerBoost = criticalHunger ? 2.2 : 1.0;
      if (ctx.stockpileFood > 0) {
        // Eating from the stockpile is instant and always available — when
        // starving it must outrank a gather expedition to a distant patch.
        add('eat_from_stockpile', criticalHunger ? 7.0 : hungerUrgency * 1.8, { durationDays: 0.08 });
      }
      if (ctx.foodPatchPos && !dependent) {
        // Food is the foundation — gathering outranks most other work.
        // (Dependents are fed by caregivers and the stockpile, never
        //  sent foraging — expeditions kill children.)
        add('gather_food', hungerUrgency * 2.5 * hungerBoost, { targetPos: ctx.foodPatchPos, durationDays: 0.35 });
      }
      if (ctx.gamePos && adult && h.skills['hunting'] !== undefined) {
        add('hunt', hungerUrgency * 0.9 * (0.5 + (h.skills['hunting'] ?? 0) / 100), {
          targetPos: ctx.gamePos, durationDays: 0.8,
        });
      }
    }
    if (sleepUrgency > 0.5 || (ctx.isNight && sleepUrgency > 0.25)) {
      const shelterBonus = ctx.hasShelter ? 1 : 0.55;
      add('sleep', sleepUrgency * 1.4 * shelterBonus, { durationDays: 0.7 });
    }
    // Critical exhaustion dominates everything — collapse beats starvation.
    if (h.energy < 12) {
      add('sleep', 2.4, { durationDays: 0.7 });
    }
    if (ctx.isWinter && !ctx.hasShelter && sleepUrgency > 0.2) {
      add('sleep', 0.9, { durationDays: 0.7 }); // huddle for warmth
    }

    // --- Care duties (parents prioritise children over comfort) ---
    if (ctx.dependentChildren.length > 0 && adult) {
      // Care targets the NEEDIEST child, not the first in the list.
      const needy = ctx.dependentChildren.reduce((worst, c) =>
        careNeed(c) > careNeed(worst) ? c : worst,
      );
      const critical = needy.hydration < 35 || needy.nutrition < 35 || needy.health < 50;
      const careUrgency = critical ? 2.2 : needy.nutrition < 60 || needy.health < 70 ? 1.2 : 0.5;
      add('care_child', careUrgency * (0.6 + p.empathy * 0.6), {
        targetId: needy.id, durationDays: 0.3,
      });
    }
    if (dependent && stage !== 'infant') {
      add('play', 0.25 + p.extraversion * 0.2, { durationDays: 0.3 });
      add('learn', 0.3 + p.curiosity * 0.3, { durationDays: 0.4 });
      // Older children can drink and eat a little themselves.
      if (ctx.waterPos && h.hydration < 60) {
        add('drink', (100 - h.hydration) / 100 * 1.2, { targetPos: ctx.waterPos, durationDays: 0.1 });
      }
    }
    // Dependent children stay near their parents — wandering off is deadly.
    // (Infants cannot walk; they are carried — the engine glues them to their mother.)
    if (dependent && stage !== 'infant' && ctx.nearestParentPos && ctx.distToParent > 12) {
      add('return_home', 1.1, { targetPos: ctx.nearestParentPos, durationDays: 0.2 });
    }

    // --- Home pull: people drift back to camp when far away and secure.
    // This keeps families together, food shared and partners near each other.
    if (ctx.distToHome > 18 && h.nutrition > 40 && h.hydration > 40 && h.energy > 40) {
      const pull = Math.min(1.3, 0.45 + ctx.distToHome / 70);
      add('return_home', pull, { targetPos: ctx.homePos, durationDays: 0.2 });
    }

    // --- Social life ---
    if (ctx.nearby.length > 0 && !dependent) {
      const socialNeed = (100 - needs.social) / 100;
      add('socialize', 0.15 + socialNeed * 0.5 * (0.4 + p.extraversion * 0.8), { durationDays: 0.25 });
      if (adult && !h.partnerId) {
        // Loneliness and the need to belong (spec §7.1) pull single people
        // toward courtship — without it, camp life scores higher and
        // partnerships never form.
        const lonelinessPull = Math.min(1.1, (h.emotions.loneliness ?? 30) / 55);
        const singleNearby = ctx.nearby.some((o) => o.sex !== h.sex && isAdult(o, ctx.nowDays) && !o.partnerId);
        add('court', 0.12 + p.agreeableness * 0.22 + lonelinessPull * (singleNearby ? 1.0 : 0.3) + (mood(h) > 10 ? 0.1 : 0), { durationDays: 0.3 });
      }
      if (adult && h.partnerId) {
        add('bond', 0.2 + p.agreeableness * 0.3, { durationDays: 0.2 });
      }
    }

    // --- Productive work (adults) ---
    if (adult) {
      if (ctx.constructionSite) {
        add('build', 0.4 + p.conscientiousness * 0.4, {
          targetPos: ctx.constructionSite, durationDays: 0.6,
        });
      } else if (!ctx.hasShelter && ctx.stockpileWood >= 8 && ctx.stockpileStone >= 2) {
        // No shelter yet and resources are ready: starting construction is
        // a priority (especially before winter).
        const winterBoost = ctx.isWinter ? 0.5 : 0.15;
        add('build', 0.3 + p.conscientiousness * 0.3 + winterBoost, { durationDays: 0.6 });
      } else if (ctx.hasShelter && ctx.expansionNeeded && ctx.stockpileWood >= 14 && ctx.stockpileStone >= 3) {
        // Camp is standing — the community gradually expands it
        // (huts, storage, a farm, a well) when materials allow.
        const winterBoost = ctx.isWinter ? 0.3 : 0;
        add('build', 0.2 + p.conscientiousness * 0.25 + winterBoost, { durationDays: 0.6 });
      }
      if (ctx.farmAction === 'plant') {
        add('farm', 0.5, { targetPos: ctx.farmPos, durationDays: 0.4 });
      } else if (ctx.farmAction === 'harvest') {
        add('farm', 0.7, { targetPos: ctx.farmPos, durationDays: 0.4 });
      }
      if (ctx.woodPos) {
        // Gathering wood is urgent when the settlement lacks building material.
        const woodNeed = ctx.stockpileWood < 8 ? 0.4 : ctx.stockpileWood < 16 ? 0.18 : 0.06;
        add('gather_wood', woodNeed + p.perseverance * 0.15, { targetPos: ctx.woodPos, durationDays: 0.4 });
      }
      if (ctx.stonePos) {
        add('gather_stone', 0.12, { targetPos: ctx.stonePos, durationDays: 0.4 });
      }
      // Exploration & mastery — curiosity-driven, but only near home.
      if (p.curiosity > 0.55 && h.nutrition > 45 && h.hydration > 45 && h.energy > 45 && ctx.distToHome < 25) {
        add('explore', (p.curiosity - 0.4) * 0.8, { durationDays: 0.8 });
      }
      if (p.competitiveness > 0.5) {
        add('practice_skill', (p.competitiveness - 0.3) * 0.5, { durationDays: 0.5 });
      }
      // Rest when nothing else matters.
      if (hungerUrgency < 0.3 && thirstUrgency < 0.3 && sleepUrgency < 0.3) {
        add('rest', 0.1 + (1 - p.extraversion) * 0.15, { durationDays: 0.3 });
      }
    }

    // Infants/toddlers: mostly sleep, cry for care, play.
    if (stage === 'infant' || stage === 'toddler') {
      add('sleep', 0.8, { durationDays: 0.5 });
      add('play', 0.3, { durationDays: 0.2 });
    }

    // Infants and toddlers cannot survive alone — they are carried by their
    // parents. Strip every action that requires independent movement; they
    // only idle, sleep, play and feed near their caregiver.
    if (stage === 'infant' || stage === 'toddler') {
      for (let i = candidates.length - 1; i >= 0; i--) {
        if (candidates[i].action.targetPos) candidates.splice(i, 1);
      }
    }

    // Goal bias: goals nudge scores toward their action type.
    for (const g of h.goals) {
      if (g.satisfied) continue;
      for (const c of candidates) {
        if (c.action.type === g.action) c.score += g.priority * 0.5;
      }
    }

    // Survival override: when a vital need is failing, only survival
    // actions are eligible — nobody socialises or builds while starving.
    let pool = candidates;
    if (survivalCritical) {
      const survivalOnly = candidates.filter((c) =>
        ['drink', 'eat_from_stockpile', 'gather_food', 'hunt', 'sleep', 'care_child'].includes(c.action.type),
      );
      if (survivalOnly.length > 0) pool = survivalOnly;
    }
    pool.sort((a, b) => b.score - a.score);
    const best = pool[0];
    if (best) return best.action;
    return { type: 'idle', durationDays: 0.2, elapsedDays: 0 };
  }

  /** How often (in sim days) this human re-decides. */
  decisionInterval(h: Human): number {
    // Children decide more often; elders less.
    const stage = lifeStage(h, 0); // placeholder, overridden by caller with real age
    void stage;
    return 0.25;
  }
}

export { clamp };
