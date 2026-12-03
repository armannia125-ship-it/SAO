/**
 * Settlements (spec §19, §24): camp → village → town.
 * Status is earned through population, buildings and shared life —
 * never granted by a population number alone.
 */
import type { Building, Human, Settlement } from '../core/types';
import type { RNG } from '../core/RNG';
import { isAdult } from '../humans/LifeCycleSystem';
import { clamp } from '../core/utils';

export const BUILDING_COSTS: Record<Building['kind'], { wood: number; stone: number; days: number }> = {
  firepit: { wood: 2, stone: 1, days: 0.5 },
  shelter: { wood: 8, stone: 2, days: 2 },
  hut: { wood: 14, stone: 4, days: 3.5 },
  storage: { wood: 10, stone: 3, days: 2.5 },
  farm: { wood: 4, stone: 0, days: 1.5 },
  well: { wood: 6, stone: 8, days: 3 },
};

export class SettlementSystem {
  settlement: Settlement;

  constructor(private rng: RNG) {
    this.settlement = {
      id: 'settlement_1',
      name: 'First Camp',
      kind: 'camp',
      position: { x: 8, z: 6 },
      buildings: [],
      food: 20,
      wood: 4,
      stone: 2,
      seeds: 2,
      foundedDay: 0,
      traditions: [],
      vocabulary: ['fire', 'river', 'food', 'sleep', 'friend'],
    };
  }

  adults(humans: Human[], nowDays: number): Human[] {
    return humans.filter((h) => h.alive && isAdult(h, nowDays));
  }

  /** Start construction of a building (resources are reserved). */
  startConstruction(kind: Building['kind'], position: { x: number; z: number }): Building | null {
    const cost = BUILDING_COSTS[kind];
    if (this.settlement.wood < cost.wood || this.settlement.stone < cost.stone) return null;
    this.settlement.wood -= cost.wood;
    this.settlement.stone -= cost.stone;
    const b: Building = {
      id: `building_${this.settlement.buildings.length + 1}_${kind}`,
      kind,
      position,
      progress: 0,
      complete: false,
      durability: 100,
    };
    if (kind === 'farm') b.crop = { planted: false, growth: 0, ready: false };
    this.settlement.buildings.push(b);
    return b;
  }

  /** Spoilage + decay of stored food (spec §18: produce decays). */
  tickSpoilage(dtDays: number): void {
    // ~1.2% of stored food spoils per sim day of storage... too fast — use
    // a slow daily rot: about 40% of the stockpile per 30 days.
    const rot = 1 - Math.pow(0.6, dtDays / 30);
    this.settlement.food = clamp(this.settlement.food * (1 - rot), 0, Infinity);
  }

  /** Advance construction; returns completed buildings. */
  tickConstruction(dtDays: number): Building[] {
    const done: Building[] = [];
    for (const b of this.settlement.buildings) {
      if (b.complete) {
        b.durability = clamp(b.durability - dtDays * 0.05, 0, 100);
        continue;
      }
      const cost = BUILDING_COSTS[b.kind];
      b.progress = clamp(b.progress + dtDays / cost.days, 0, 1);
      if (b.progress >= 1) {
        b.complete = true;
        b.builtDay = b.builtDay ?? 0;
        done.push(b);
      }
    }
    return done;
  }

  hasShelter(): boolean {
    return this.settlement.buildings.some((b) => b.complete && (b.kind === 'shelter' || b.kind === 'hut'));
  }

  /** Emergent leadership: the most trusted adult becomes elder/chief. */
  updateLeadership(humans: Human[], nowDays: number): Human | undefined {
    const adults = this.adults(humans, nowDays);
    if (adults.length < 5) return undefined;
    // Leadership score: trust received from others + skill + age wisdom.
    let best: Human | undefined;
    let bestScore = -Infinity;
    for (const cand of adults) {
      let trustReceived = 0;
      let count = 0;
      for (const other of adults) {
        if (other.id === cand.id) continue;
        const r = other.relationships[cand.id];
        if (r) {
          trustReceived += r.trust;
          count++;
        }
      }
      const avgTrust = count > 0 ? trustReceived / count : 30;
      const skill = Object.values(cand.skills).reduce((s, v) => s + v, 0) / 4;
      const score = avgTrust * 0.6 + skill * 0.3 + cand.personality.conscientiousness * 10;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    if (best && bestScore > 45) {
      this.settlement.leaderId = best.id;
      return best;
    }
    return undefined;
  }

  /** Settlement rank from real conditions (spec §24). */
  updateRank(humans: Human[], nowDays: number): void {
    const pop = humans.filter((h) => h.alive).length;
    const completed = this.settlement.buildings.filter((b) => b.complete).length;
    if (this.settlement.kind === 'camp' && pop >= 4 && completed >= 2) {
      this.settlement.kind = 'village';
    } else if (this.settlement.kind === 'village' && pop >= 12 && completed >= 5) {
      this.settlement.kind = 'town';
    }
  }

  serialize(): Settlement {
    return JSON.parse(JSON.stringify(this.settlement));
  }

  deserialize(s: Settlement): void {
    this.settlement = s;
  }
}
