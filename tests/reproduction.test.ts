import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/RNG';
import { WorldManager } from '../src/world/WorldManager';
import { PREGNANCY_DAYS } from '../src/humans/ReproductionSystem';
import { DAYS_PER_YEAR } from '../src/core/WorldClock';
import type { Human } from '../src/core/types';

function adult(h: Human, ageYears: number): Human {
  h.birthDay = -ageYears * DAYS_PER_YEAR;
  h.health = 90;
  h.nutrition = 90;
  h.hydration = 90;
  h.energy = 90;
  return h;
}

describe('Reproduction & birth (spec §7, §36)', () => {
  it('world starts with exactly 4 unrelated adult founders', () => {
    const world = new WorldManager(1234);
    const alive = world.aliveHumans();
    expect(alive.length).toBe(4);
    expect(alive.filter((h) => h.sex === 'male').length).toBe(2);
    expect(alive.filter((h) => h.sex === 'female').length).toBe(2);
    for (const h of alive) {
      expect(h.motherId).toBeUndefined();
      expect(h.fatherId).toBeUndefined();
      expect(h.partnerId).toBeUndefined();
    }
    const ages = alive.map((h) => (0 - h.birthDay) / DAYS_PER_YEAR).sort();
    expect(ages[0]).toBeCloseTo(21, 0);
    expect(ages[3]).toBeCloseTo(24, 0);
  });

  it('pregnancy lasts ~273 sim days on the WorldClock', () => {
    expect(PREGNANCY_DAYS).toBe(273);
    // 273 days at the base ratio ≈ 4.5 real minutes.
    const realMinutes = PREGNANCY_DAYS / 1.01456 / 60;
    expect(realMinutes).toBeCloseTo(4.48, 1);
  });

  it('conception requires mutual consent and partnership', () => {
    const world = new WorldManager(555);
    const [m1, m2, f1, f2] = world.aliveHumans();
    const female = m1.sex === 'female' ? m1 : m2;
    const male = m1.sex === 'male' ? m1 : m2;
    adult(female, 25);
    adult(male, 26);
    // Not partners yet → no conception.
    const ctx = (world as unknown as { reproductionContext: () => unknown }).reproductionContext();
    const conceived = world.reproduction.tryConceive(female, male, ctx as never);
    expect(conceived).toBe(false);
    expect(female.pregnant).toBeUndefined();
    void f1; void f2;
  });

  it('minors can never conceive', () => {
    const world = new WorldManager(777);
    const female = world.aliveHumans().find((h) => h.sex === 'female')!;
    const male = world.aliveHumans().find((h) => h.sex === 'male')!;
    adult(female, 15); // minor
    adult(male, 25);
    female.partnerId = male.id;
    male.partnerId = female.id;
    const ctx = (world as unknown as { reproductionContext: () => unknown }).reproductionContext();
    expect(world.reproduction.tryConceive(female, male, ctx as never)).toBe(false);
  });

  it('birth creates a child with both parents recorded', () => {
    const world = new WorldManager(999);
    const female = world.aliveHumans().find((h) => h.sex === 'female')!;
    const male = world.aliveHumans().find((h) => h.sex === 'male')!;
    adult(female, 25);
    adult(male, 26);
    female.partnerId = male.id;
    male.partnerId = female.id;
    female.pregnant = { partnerId: male.id, conceptionDay: 0, dueDay: 273, trimester: 3 };
    world.clock.absoluteDays = 273;
    const ctx = (world as unknown as { reproductionContext: () => unknown }).reproductionContext();
    const child = world.reproduction.giveBirth(female, ctx as never);
    expect(child).not.toBeNull();
    expect(child!.motherId).toBe(female.id);
    expect(child!.fatherId).toBe(male.id);
    expect(child!.generation).toBe(1);
    expect(female.childrenIds).toContain(child!.id);
    expect(male.childrenIds).toContain(child!.id);
    expect(child!.alive).toBe(true);
  });

  it('close kin cannot reproduce even if partnered', () => {
    const world = new WorldManager(31337);
    const female = world.aliveHumans().find((h) => h.sex === 'female')!;
    const male = world.aliveHumans().find((h) => h.sex === 'male')!;
    adult(female, 25);
    adult(male, 26);
    // Force a parent–child link.
    female.motherId = male.id;
    male.childrenIds.push(female.id);
    female.partnerId = male.id;
    male.partnerId = female.id;
    const ctx = (world as unknown as { reproductionContext: () => unknown }).reproductionContext();
    expect(world.reproduction.tryConceive(female, male, ctx as never)).toBe(false);
  });
});
