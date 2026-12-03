/**
 * Ecosystem & food web (spec §14): plants → herbivores → predators →
 * decomposers → soil → plants. Resources are finite; overharvesting
 * depletes patches and slows regrowth.
 */
import type { ResourcePatch } from '../core/types';
import type { RNG } from '../core/RNG';
import { clamp } from '../core/utils';
import { Terrain, WORLD_HALF } from './Terrain';

export class Ecosystem {
  patches: ResourcePatch[] = [];
  /** Animal population (abstracted herds, not individual agents). */
  rabbits = 24;
  deer = 10;
  wolves = 3;

  constructor(private terrain: Terrain, private rng: RNG) {}

  /** Scatter resource patches across the valley (deterministic). */
  generate(): void {
    this.patches = [];
    const place = (kind: ResourcePatch['kind'], count: number, nearWater: boolean, minH: number, maxH: number) => {
      let placed = 0;
      let guard = 0;
      while (placed < count && guard++ < 400) {
        const x = this.rng.range(-WORLD_HALF + 20, WORLD_HALF - 20);
        const z = this.rng.range(-WORLD_HALF + 20, WORLD_HALF - 20);
        const h = this.terrain.heightAt(x, z);
        if (h < minH || h > maxH) continue;
        if (nearWater && !this.nearWater(x, z, 25)) continue;
        if (!nearWater && this.terrain.isWater(x, z)) continue;
        this.patches.push({
          id: `patch_${kind}_${placed}`,
          kind,
          position: { x, z },
          amount: this.rng.range(0.6, 1),
          regrowRate: kind === 'berries' ? 0.055 : kind === 'trees' ? 0.004 : kind === 'stone' ? 0.001 : 0.01,
        });
        placed++;
      }
    };
    place('berries', 55, true, 1.2, 14);
    // Guarantee forage near the first camp so survival is possible from day one.
    for (let i = 0; i < 9; i++) {
      const x = 8 + this.rng.range(-15, 15);
      const z = 6 + this.rng.range(-15, 15);
      const h = this.terrain.heightAt(x, z);
      if (h > 1.2 && !this.terrain.isWater(x, z)) {
        this.patches.push({
          id: `patch_berries_camp_${i}`,
          kind: 'berries',
          position: { x, z },
          amount: this.rng.range(0.8, 1),
          regrowRate: 0.07,
        });
      }
    }
    place('trees', 55, false, 1.2, 20);
    // Timber and stone near camp so building never requires long expeditions.
    for (let i = 0; i < 4; i++) {
      const x = 8 + this.rng.range(-20, 20);
      const z = 6 + this.rng.range(-20, 20);
      const h = this.terrain.heightAt(x, z);
      if (h > 1.2 && !this.terrain.isWater(x, z)) {
        this.patches.push({ id: `patch_trees_camp_${i}`, kind: 'trees', position: { x, z }, amount: this.rng.range(0.7, 1), regrowRate: 0.004 });
      }
    }
    for (let i = 0; i < 2; i++) {
      const x = 8 + this.rng.range(-25, 25);
      const z = 6 + this.rng.range(-25, 25);
      const h = this.terrain.heightAt(x, z);
      if (h > 2 && !this.terrain.isWater(x, z)) {
        this.patches.push({ id: `patch_stone_camp_${i}`, kind: 'stone', position: { x, z }, amount: this.rng.range(0.7, 1), regrowRate: 0.001 });
      }
    }
    place('stone', 8, false, 4, 30);
    place('water', 3, true, 0, 3);
    place('game', 6, false, 1.2, 16);
  }

  /**
   * Find the nearest drinkable water cell (river/lake) to a position.
   * Water is the river itself — not a fixed set of patches — so nobody
   * has to cross the valley to drink.
   */
  findWater(x: number, z: number): { x: number; z: number } | undefined {
    if (this.terrain.isWater(x, z)) return { x, z };
    // Fine angular sampling close in (ponds/streams are narrow), coarser far out.
    for (let r = 2; r <= 120; r += r <= 24 ? 2 : 4) {
      const steps = r <= 24 ? 24 : 16;
      for (let a = 0; a < Math.PI * 2; a += (Math.PI * 2) / steps) {
        const nx = x + Math.cos(a) * r;
        const nz = z + Math.sin(a) * r;
        if (this.terrain.isWater(nx, nz)) return { x: nx, z: nz };
      }
    }
    return undefined;
  }

  private nearWater(x: number, z: number, radius: number): boolean {
    for (let dx = -radius; dx <= radius; dx += 8) {
      for (let dz = -radius; dz <= radius; dz += 8) {
        if (this.terrain.isWater(x + dx, z + dz)) return true;
      }
    }
    return false;
  }

  nearest(kind: ResourcePatch['kind'], x: number, z: number, minAmount = 0.15): ResourcePatch | undefined {
    let best: ResourcePatch | undefined;
    let bestD = Infinity;
    for (const p of this.patches) {
      if (p.kind !== kind || p.amount < minAmount) continue;
      const d = (p.position.x - x) ** 2 + (p.position.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  tick(dtDays: number, season: string, growthFactor: number): void {
    for (const p of this.patches) {
      if (p.amount >= 1) continue;
      let rate = p.regrowRate * growthFactor;
      if (season === 'Winter') rate *= 0.3;
      if (season === 'Spring' || season === 'Summer') rate *= 1.4;
      // Overharvested patches recover more slowly (depleted soil).
      if (p.amount < 0.2) rate *= 0.5;
      p.amount = clamp(p.amount + rate * dtDays, 0, 1);
    }
    // Prey dynamics: rabbits breed, wolves cull them.
    this.rabbits = clamp(this.rabbits + dtDays * 0.25 - this.wolves * dtDays * 0.06, 0, 60);
    this.deer = clamp(this.deer + dtDays * 0.08 - this.wolves * dtDays * 0.02, 0, 30);
    this.wolves = clamp(this.wolves + (this.rabbits > 20 ? dtDays * 0.01 : -dtDays * 0.02), 0, 8);
  }

  /** Harvest from a patch; returns yield (0..1). Skill improves yield. */
  harvest(patch: ResourcePatch, skill: number): number {
    const take = Math.min(patch.amount, 0.5 + skill / 150);
    patch.amount = clamp(patch.amount - take, 0, 1);
    return take;
  }

  serialize(): { patches: ResourcePatch[]; rabbits: number; deer: number; wolves: number } {
    return {
      patches: this.patches.map((p) => ({ ...p, position: { ...p.position } })),
      rabbits: this.rabbits, deer: this.deer, wolves: this.wolves,
    };
  }

  deserialize(data: { patches: ResourcePatch[]; rabbits: number; deer: number; wolves: number }): void {
    this.patches = data.patches;
    this.rabbits = data.rabbits;
    this.deer = data.deer;
    this.wolves = data.wolves;
  }
}
