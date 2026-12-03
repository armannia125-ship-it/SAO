import { describe, it, expect } from 'vitest';
import { WorldManager } from '../src/world/WorldManager';
import { simulateOffline } from '../src/simulation/OfflineSimulation';

describe('Persistence & offline simulation (spec §29, §36)', () => {
  it('serialize → deserialize preserves the world', () => {
    const world = new WorldManager(6060);
    // Tick like the real loop: 1 sim day + 1 real second per step.
    for (let i = 0; i < 30; i++) world.tick(1, 1);
    const data = world.serialize();
    const restored = new WorldManager(1); // different seed on purpose
    restored.deserialize(data);
    expect(restored.aliveHumans().length).toBe(world.aliveHumans().length);
    expect(restored.clock.absoluteDays).toBeCloseTo(world.clock.absoluteDays, 6);
    expect(restored.chronicle.events.length).toBe(world.chronicle.events.length);
    // Names & relationships survive.
    const names = restored.aliveHumans().map((h) => h.name).sort();
    expect(names).toEqual(['Arash', 'Kian', 'Mahsa', 'Niloofar']);
  });

  it('offline simulation advances age and processes events', () => {
    const world = new WorldManager(7070);
    const before = world.clock.absoluteDays;
    const result = simulateOffline(world, 3_600_000); // 1 real hour away
    expect(world.clock.absoluteDays).toBeGreaterThan(before);
    // 1 real hour = 10 sim years.
    expect(world.clock.absoluteDays - before).toBeCloseTo(10 * 365.2425, 0);
    expect(result.daysSimulated).toBeGreaterThan(0);
  });

  it('offline simulation never rewinds time', () => {
    const world = new WorldManager(8081);
    world.clock.absoluteDays = 1000;
    simulateOffline(world, 0);
    expect(world.clock.absoluteDays).toBe(1000);
  });

  it('scheduler fires events in deterministic order', () => {
    const world = new WorldManager(9090);
    world.scheduler.schedule(10, 'test', { n: 2 });
    world.scheduler.schedule(5, 'test', { n: 1 });
    world.scheduler.schedule(10, 'test', { n: 3 });
    const due = world.scheduler.processDue(10);
    expect(due.map((e) => e.data.n)).toEqual([1, 2, 3]);
  });
});
