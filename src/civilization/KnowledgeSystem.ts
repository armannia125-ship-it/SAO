/**
 * Knowledge & education (spec §22): skills grow through practice,
 * observation and teaching. If knowledge lives in one person, their death
 * can erase it — a real pressure on civilisation's path.
 */
import type { Human } from '../core/types';
import { isAdult } from '../humans/LifeCycleSystem';
import type { HumanIndex } from '../family/GenealogySystem';

export const SKILLS = [
  'foraging', 'hunting', 'building', 'farming', 'toolmaking',
  'medicine', 'storytelling', 'navigation', 'childcare', 'leadership',
] as const;

export class KnowledgeSystem {
  /** Practice a skill (work action). */
  practice(h: Human, skill: string, amount: number): void {
    h.skills[skill] = Math.min(100, (h.skills[skill] ?? 0) + amount);
  }

  /**
   * Teaching: a child near a skilled adult learns. Returns the skill
   * taught, or null. Teaching is the main engine of cultural transmission.
   */
  teach(index: HumanIndex, child: Human, nowDays: number): string | null {
    if (isAdult(child, nowDays)) return null;
    // Find a nearby skilled adult (within ~15m).
    let best: { adult: Human; skill: string; level: number } | null = null;
    for (const other of index.values()) {
      if (!other.alive || other.id === child.id || !isAdult(other, nowDays)) continue;
      const d2 = (other.position.x - child.position.x) ** 2 + (other.position.z - child.position.z) ** 2;
      if (d2 > 225) continue;
      for (const [skill, level] of Object.entries(other.skills)) {
        if (level > 25 && (!best || level > best.level)) {
          best = { adult: other, skill, level };
        }
      }
    }
    if (!best) return null;
    const gain = 1.5 + best.level / 40;
    child.skills[best.skill] = Math.min(100, (child.skills[best.skill] ?? 0) + gain);
    return best.skill;
  }

  /** Community knowledge: skills held by at least one living person. */
  communityKnowledge(humans: Human[]): Record<string, number> {
    const result: Record<string, number> = {};
    for (const skill of SKILLS) {
      let max = 0;
      let holders = 0;
      for (const h of humans) {
        if (!h.alive) continue;
        const v = h.skills[skill] ?? 0;
        if (v > max) max = v;
        if (v > 25) holders++;
      }
      result[skill] = holders > 0 ? max : 0;
    }
    return result;
  }
}
