import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/RNG';
import { DecisionSystem } from '../src/psychology/DecisionSystem';
import { ActionValidator } from '../src/ai/ActionValidator';
import { WorldManager } from '../src/world/WorldManager';
import { DAYS_PER_YEAR } from '../src/core/WorldClock';
import type { Human } from '../src/core/types';

describe('Decision-making & AI validation (spec §10, §27, §36)', () => {
  it('a starving human chooses to eat or gather food', () => {
    const world = new WorldManager(2024);
    const h = world.aliveHumans()[0];
    h.nutrition = 5;
    h.hydration = 90;
    h.energy = 90;
    const ctx = {
      rng: new RNG(5), nowDays: 0, nearby: [],
      foodPatchPos: { x: 10, z: 10 }, waterPos: { x: 0, z: 0 },
      stockpileFood: 0, hasShelter: false, dependentChildren: [],
      isNight: false, isWinter: false,
    };
    const action = world.decision.decide(h, ctx as never);
    expect(['gather_food', 'eat_from_stockpile', 'hunt']).toContain(action.type);
  });

  it('a dehydrated human chooses to drink', () => {
    const world = new WorldManager(2025);
    const h = world.aliveHumans()[0];
    h.hydration = 5;
    h.nutrition = 90;
    h.energy = 90;
    const ctx = {
      rng: new RNG(6), nowDays: 0, nearby: [],
      waterPos: { x: 5, z: 5 }, stockpileFood: 0, hasShelter: false,
      dependentChildren: [], isNight: false, isWinter: false,
    };
    const action = world.decision.decide(h, ctx as never);
    expect(action.type).toBe('drink');
  });

  it('an exhausted human chooses to sleep', () => {
    const world = new WorldManager(2026);
    const h = world.aliveHumans()[0];
    h.energy = 3;
    h.nutrition = 90;
    h.hydration = 90;
    const ctx = {
      rng: new RNG(7), nowDays: 0, nearby: [],
      stockpileFood: 0, hasShelter: true, dependentChildren: [],
      isNight: false, isWinter: false,
    };
    const action = world.decision.decide(h, ctx as never);
    expect(action.type).toBe('sleep');
  });

  it('AI cannot propose unknown actions', () => {
    const validator = new ActionValidator();
    const world = new WorldManager(2027);
    const h = world.aliveHumans()[0];
    const res = validator.validate(h, { type: 'teleport_to_moon' }, world.index, 0);
    expect(res.ok).toBe(false);
  });

  it('AI cannot make a minor court', () => {
    const validator = new ActionValidator();
    const world = new WorldManager(2028);
    const h = world.aliveHumans()[0];
    h.birthDay = -10 * DAYS_PER_YEAR; // 10 years old
    const other = world.aliveHumans()[1];
    const res = validator.validate(h, { type: 'court', targetId: other.id }, world.index, 0);
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('minor');
  });

  it('AI cannot arrange close-kin unions', () => {
    const validator = new ActionValidator();
    const world = new WorldManager(2029);
    const [a, b] = world.aliveHumans();
    a.birthDay = -25 * DAYS_PER_YEAR;
    b.birthDay = -24 * DAYS_PER_YEAR;
    b.motherId = a.id; // parent–child
    a.childrenIds.push(b.id);
    const res = validator.validate(a, { type: 'court', targetId: b.id }, world.index, 0);
    expect(res.ok).toBe(false);
  });

  it('valid AI proposals pass validation with clamped duration', () => {
    const validator = new ActionValidator();
    const world = new WorldManager(2030);
    const h = world.aliveHumans()[0];
    h.birthDay = -25 * DAYS_PER_YEAR;
    const res = validator.validate(h, { type: 'gather_food', durationDays: 99 }, world.index, 0);
    expect(res.ok).toBe(true);
    expect(res.action!.durationDays).toBeLessThanOrEqual(2);
  });

  it('DecisionSystem is deterministic given the same seed', () => {
    const run = () => {
      const world = new WorldManager(7777);
      const h = world.aliveHumans()[0];
      h.nutrition = 40;
      const ctx = {
        rng: new RNG(11), nowDays: 0, nearby: world.aliveHumans().slice(1),
        foodPatchPos: { x: 10, z: 10 }, stockpileFood: 5, hasShelter: true,
        dependentChildren: [], isNight: false, isWinter: false,
      };
      return world.decision.decide(h, ctx as never).type;
    };
    expect(run()).toBe(run());
  });
});
