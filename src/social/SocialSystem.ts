/**
 * Social simulation (spec §13, §24): meetings, friendship, trust, conflict,
 * cooperation and romance — all emergent from interaction quality, never
 * from a single "compatibility" number.
 */
import type { Human, Relationship } from '../core/types';
import type { RNG } from '../core/RNG';
import { clamp } from '../core/utils';
import { isAdult } from '../humans/LifeCycleSystem';
import { areCloseKin, type HumanIndex } from '../family/GenealogySystem';
import { applyEmotion } from '../psychology/EmotionSystem';

export interface SocialEvent {
  kind: 'met' | 'friendship' | 'conflict' | 'romance' | 'partnership' | 'reconciliation' | 'death_of_friend';
  a: Human;
  b: Human;
  day: number;
}

export class SocialSystem {
  constructor(private rng: RNG) {}

  getRelationship(a: Human, b: Human): Relationship {
    let r = a.relationships[b.id];
    if (!r) {
      r = {
        otherId: b.id,
        affinity: 0,
        trust: 30,
        familiarity: 0,
        tension: 0,
        interactions: 0,
        lastInteractionDay: 0,
        bond: 'stranger',
      };
      a.relationships[b.id] = r;
    }
    return r;
  }

  /** First meeting: create mutual records. */
  meet(a: Human, b: Human, nowDays: number): SocialEvent | null {
    const ra = this.getRelationship(a, b);
    const rb = this.getRelationship(b, a);
    if (ra.familiarity > 5) return null;
    ra.familiarity = Math.max(ra.familiarity, 20);
    rb.familiarity = Math.max(rb.familiarity, 20);
    ra.affinity = clamp(ra.affinity + this.rng.range(-5, 15) + (a.personality.agreeableness - 0.5) * 10, -100, 100);
    rb.affinity = clamp(rb.affinity + this.rng.range(-5, 15) + (b.personality.agreeableness - 0.5) * 10, -100, 100);
    ra.interactions++;
    rb.interactions++;
    ra.lastInteractionDay = nowDays;
    rb.lastInteractionDay = nowDays;
    applyEmotion(a, 'loneliness', -10);
    applyEmotion(b, 'loneliness', -10);
    return { kind: 'met', a, b, day: nowDays };
  }

  /** A friendly interaction (talk, help, share). */
  friendly(a: Human, b: Human, nowDays: number, quality = 1): void {
    const ra = this.getRelationship(a, b);
    const rb = this.getRelationship(b, a);
    const warmth = (a.personality.agreeableness + b.personality.agreeableness) / 2;
    const dAff = (4 + warmth * 6) * quality;
    ra.affinity = clamp(ra.affinity + dAff, -100, 100);
    rb.affinity = clamp(rb.affinity + dAff, -100, 100);
    ra.trust = clamp(ra.trust + 2.5 * quality, 0, 100);
    rb.trust = clamp(rb.trust + 2.5 * quality, 0, 100);
    ra.familiarity = clamp(ra.familiarity + 4, 0, 100);
    rb.familiarity = clamp(rb.familiarity + 4, 0, 100);
    ra.tension = clamp(ra.tension - 5, 0, 100);
    rb.tension = clamp(rb.tension - 5, 0, 100);
    ra.interactions++;
    rb.interactions++;
    ra.lastInteractionDay = nowDays;
    rb.lastInteractionDay = nowDays;
    applyEmotion(a, 'happiness', 4 * quality);
    applyEmotion(b, 'happiness', 4 * quality);
    applyEmotion(a, 'loneliness', -6);
    applyEmotion(b, 'loneliness', -6);
    this.updateBond(ra);
    this.updateBond(rb);
  }

  /** A conflict (disagreement, resource dispute, personality clash). */
  conflict(a: Human, b: Human, nowDays: number): SocialEvent {
    const ra = this.getRelationship(a, b);
    const rb = this.getRelationship(b, a);
    const heat = 8 + (1 - a.personality.agreeableness) * 10 + (1 - b.personality.agreeableness) * 10;
    ra.affinity = clamp(ra.affinity - heat, -100, 100);
    rb.affinity = clamp(rb.affinity - heat, -100, 100);
    ra.trust = clamp(ra.trust - 6, 0, 100);
    rb.trust = clamp(rb.trust - 6, 0, 100);
    ra.tension = clamp(ra.tension + 12, 0, 100);
    rb.tension = clamp(rb.tension + 12, 0, 100);
    ra.interactions++;
    rb.interactions++;
    ra.lastInteractionDay = nowDays;
    rb.lastInteractionDay = nowDays;
    applyEmotion(a, 'anger', 12);
    applyEmotion(b, 'anger', 12);
    applyEmotion(a, 'anxiety', 6);
    applyEmotion(b, 'anxiety', 6);
    this.updateBond(ra);
    this.updateBond(rb);
    return { kind: 'conflict', a, b, day: nowDays };
  }

  /** Attempt to form a romantic partnership. Returns event or null. */
  tryRomance(a: Human, b: Human, index: HumanIndex, nowDays: number): SocialEvent | null {
    if (a.sex === b.sex) return null;
    if (!isAdult(a, nowDays) || !isAdult(b, nowDays)) return null;
    if (a.partnerId || b.partnerId) return null;
    if (areCloseKin(index, a.id, b.id)) return null; // absolute rule
    const ra = this.getRelationship(a, b);
    const rb = this.getRelationship(b, a);
    // Mutual feelings required — both sides must be above threshold.
    if (ra.affinity < 35 || rb.affinity < 35) return null;
    if (ra.trust < 45 || rb.trust < 45) return null;
    if (ra.tension > 40 || rb.tension > 40) return null;
    if (ra.familiarity < 40 || rb.familiarity < 40) return null;

    a.partnerId = b.id;
    b.partnerId = a.id;
    ra.bond = 'partner';
    rb.bond = 'partner';
    applyEmotion(a, 'affection', 20);
    applyEmotion(b, 'affection', 20);
    applyEmotion(a, 'happiness', 15);
    applyEmotion(b, 'happiness', 15);
    applyEmotion(a, 'loneliness', -20);
    applyEmotion(b, 'loneliness', -20);
    return { kind: 'partnership', a, b, day: nowDays };
  }

  /** End a partnership (mutual decision or breakdown). */
  endPartnership(a: Human, b: Human): void {
    if (a.partnerId === b.id) a.partnerId = undefined;
    if (b.partnerId === a.id) b.partnerId = undefined;
    const ra = a.relationships[b.id];
    const rb = b.relationships[a.id];
    if (ra) ra.bond = 'acquaintance';
    if (rb) rb.bond = 'acquaintance';
    applyEmotion(a, 'sadness', 15);
    applyEmotion(b, 'sadness', 15);
  }

  private updateBond(r: Relationship): void {
    if (r.bond === 'partner') return;
    if (r.affinity >= 55 && r.trust >= 55) r.bond = 'friend';
    else if (r.affinity >= 25) r.bond = 'acquaintance';
    else if (r.affinity <= -30 || r.tension >= 60) r.bond = 'rival';
    else if (r.familiarity > 5) r.bond = 'acquaintance';
  }

  /** Loneliness grows when a human is isolated. */
  tickLoneliness(h: Human, nearOthers: number, dtDays: number): void {
    if (nearOthers === 0) {
      applyEmotion(h, 'loneliness', dtDays * 3 * (0.5 + h.personality.extraversion));
    } else {
      applyEmotion(h, 'loneliness', -dtDays * 6);
    }
  }

  /** Friendship milestone check. */
  friendshipEvent(a: Human, b: Human, nowDays: number): SocialEvent | null {
    const ra = this.getRelationship(a, b);
    if (ra.bond === 'friend' && ra.interactions >= 6 && ra.affinity >= 55) {
      return { kind: 'friendship', a, b, day: nowDays };
    }
    return null;
  }
}
