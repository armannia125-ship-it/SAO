import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/RNG';
import { BiologySystem } from '../src/humans/BiologySystem';
import { WorldManager } from '../src/world/WorldManager';
import { DAYS_PER_YEAR } from '../src/core/WorldClock';
import type { Human } from '../src/core/types';

function makeHuman(): Human {
  return {
    id: 'test', name: 'Test', sex: 'male', birthDay: -30 * DAYS_PER_YEAR,
    generation: 0, alive: true,
    genotype: { eyeAlleles: [0, 1], hairAlleles: [1, 2], skinTone: 0.5, heightPotentialCm: 170, build: 0.5, vigour: 0.8 },
    phenotype: { eyeColor: 'brown', hairColor: 'brown', skinTone: 0.5, adultHeightCm: 170, build: 0.5 },
    heightCm: 170, weightKg: 70, health: 90, nutrition: 90, hydration: 90,
    energy: 90, immune: 90, sick: false, needsCare: false,
    personality: {} as Human['personality'], emotions: {} as Human['emotions'], goals: [],
    childrenIds: [], relationships: {}, memories: [], knowledge: [], skills: {},
    position: { x: 0, z: 0 }, heading: 0, activity: 'idle', locationId: 'x',
    lastAiDay: 0, lodTier: 0, visualSeed: 1,
  } as Human;
}

describe('Biology (spec §5, §6.6, §36)', () => {
  const bio = new BiologySystem();
  const ctx = (rng: RNG, deaths: string[]) => ({
    nowDays: 0, season: 'Summer', hasShelter: true, rng,
    onDeath: (_h: Human, cause: string) => deaths.push(cause),
    onIllness: () => {},
  });

  it('needs deplete over sim days', () => {
    const h = makeHuman();
    const deaths: string[] = [];
    bio.tick(h, 5, ctx(new RNG(1), deaths));
    expect(h.nutrition).toBeLessThan(90);
    expect(h.hydration).toBeLessThan(90);
    expect(h.energy).toBeLessThan(90);
  });

  it('sleeping restores energy', () => {
    const h = makeHuman();
    h.energy = 20;
    h.activity = 'sleeping';
    bio.tick(h, 1, ctx(new RNG(2), []));
    expect(h.energy).toBeGreaterThan(20);
  });

  it('starvation damages health and eventually kills with a cause', () => {
    const h = makeHuman();
    h.nutrition = 0;
    h.hydration = 0;
    h.health = 10;
    const deaths: string[] = [];
    bio.tick(h, 10, ctx(new RNG(3), deaths));
    expect(deaths.length).toBeGreaterThan(0);
    expect(['starvation', 'dehydration', 'exhaustion']).toContain(deaths[0]);
  });

  it('death is recorded in the world with a cause', () => {
    const world = new WorldManager(4242);
    const h = world.aliveHumans()[0];
    h.health = 0.5;
    h.nutrition = 0;
    h.hydration = 0;
    world.tick(5, 0);
    expect(h.alive).toBe(false);
    expect(h.causeOfDeath).toBeDefined();
    expect(world.counters.deaths).toBeGreaterThanOrEqual(1);
    const deathEvents = world.chronicle.filter({ category: 'death' });
    expect(deathEvents.length).toBeGreaterThanOrEqual(1);
  });

  it('old age increases frailty', () => {
    const world = new WorldManager(8080);
    const h = world.aliveHumans()[0];
    h.birthDay = -85 * DAYS_PER_YEAR;
    h.health = 60;
    let died = false;
    for (let i = 0; i < 200 && !died; i++) {
      // Keep needs topped up so only ageing can kill.
      h.nutrition = 90;
      h.hydration = 90;
      h.energy = 90;
      world.tick(30, 0);
      died = !h.alive;
    }
    expect(died).toBe(true);
    expect(h.causeOfDeath).toBeDefined();
  });
});
