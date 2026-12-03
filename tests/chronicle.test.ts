import { describe, it, expect } from 'vitest';
import { WorldChronicle } from '../src/history/WorldChronicle';
import { WorldManager } from '../src/world/WorldManager';

describe('World Chronicle (spec §26, §36)', () => {
  it('milestones fire only once', () => {
    const c = new WorldChronicle();
    const first = c.milestone(0, 0, 'first_birth', 'First Birth', 'desc', []);
    const second = c.milestone(10, 0, 'first_birth', 'First Birth', 'desc', []);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
    expect(c.events.length).toBe(1);
  });

  it('events are filterable by category and importance', () => {
    const c = new WorldChronicle();
    c.record(0, 0, 'birth', 'Born', 'a child', [], 0.7);
    c.record(1, 0, 'death', 'Died', 'someone', [], 0.6);
    c.record(2, 0, 'nature', 'Rain', 'weather', [], 0.2);
    expect(c.filter({ category: 'birth' }).length).toBe(1);
    expect(c.filter({ minImportance: 0.5 }).length).toBe(2);
    expect(c.filter({}).length).toBe(3);
  });

  it('world founding is recorded', () => {
    const world = new WorldManager(1111);
    expect(world.chronicle.hasMilestone('founding')).toBe(true);
    expect(world.chronicle.hasMilestone('first_camp')).toBe(true);
    const founding = world.chronicle.filter({ category: 'milestone' });
    expect(founding.length).toBeGreaterThanOrEqual(2);
  });

  it('first death milestone fires on a real death', () => {
    const world = new WorldManager(2222);
    const h = world.aliveHumans()[0];
    h.health = 0.1;
    h.nutrition = 0;
    h.hydration = 0;
    world.tick(10, 0);
    expect(world.chronicle.hasMilestone('first_death')).toBe(true);
  });
});
