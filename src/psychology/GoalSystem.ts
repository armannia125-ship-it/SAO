/**
 * Goals (spec §10.2): short- and long-term intentions that are revised as
 * life changes. Goals bias the decision system; they never override hard
 * world rules (a goal cannot make a child reproduce or teleport food).
 */
import type { Goal, Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { isAdult } from '../humans/LifeCycleSystem';

let goalCounter = 0;

export function addGoal(h: Human, kind: 'short' | 'long', text: string, action: string, priority: number, nowDays: number): Goal {
  const goal: Goal = {
    id: `goal_${++goalCounter}_${h.id}`,
    kind,
    text,
    action,
    priority: Math.min(1, Math.max(0, priority)),
    createdDay: nowDays,
  };
  h.goals.push(goal);
  // Keep the list bounded; drop satisfied/oldest low-priority goals.
  if (h.goals.length > 8) {
    h.goals.sort((a, b) => (a.satisfied ? 1 : 0) - (b.satisfied ? 1 : 0) || a.priority - b.priority);
    h.goals = h.goals.slice(-8);
  }
  return goal;
}

/** Generate life-appropriate goals for a human (called on birth & periodically). */
export function generateLifeGoals(h: Human, rng: RNG, nowDays: number): void {
  const adult = isAdult(h, nowDays);
  const p = h.personality;

  if (adult) {
    if (!h.goals.some((g) => g.action === 'find_partner')) {
      addGoal(h, 'long', 'Find a partner and build a family', 'find_partner', 0.3 + p.agreeableness * 0.3, nowDays);
    }
    if (!h.goals.some((g) => g.action === 'build_shelter')) {
      addGoal(h, 'long', 'Build a safe shelter', 'build_shelter', 0.4 + p.conscientiousness * 0.3, nowDays);
    }
    if (p.curiosity > 0.6 && !h.goals.some((g) => g.action === 'explore')) {
      addGoal(h, 'short', 'Explore the surrounding land', 'explore', 0.3 + p.curiosity * 0.4, nowDays);
    }
    if (p.competitiveness > 0.6 && !h.goals.some((g) => g.action === 'master_skill')) {
      addGoal(h, 'long', 'Master a craft', 'master_skill', 0.3 + p.competitiveness * 0.4, nowDays);
    }
  } else {
    if (!h.goals.some((g) => g.action === 'learn')) {
      addGoal(h, 'short', 'Learn from elders and parents', 'learn', 0.5, nowDays);
    }
  }
}

export function satisfyGoals(h: Human, action: string): void {
  for (const g of h.goals) {
    if (g.action === action) g.satisfied = true;
  }
  h.goals = h.goals.filter((g) => !g.satisfied);
}
