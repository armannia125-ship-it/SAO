import { describe, it, expect } from 'vitest';
import {
  WorldClock,
  SIMULATION_YEARS_PER_REAL_HOUR,
  SIMULATION_DAYS_PER_REAL_SECOND,
  DAYS_PER_YEAR,
} from '../src/core/WorldClock';

describe('WorldClock — time law (spec §2, §36)', () => {
  it('1 real hour == exactly 10 simulation years', () => {
    const clock = new WorldClock();
    clock.resetReference(0);
    // Advance in 60 realistic one-minute steps (the clock caps single
    // steps at 60s to survive tab suspension — see WorldClock.advance).
    for (let i = 1; i <= 60; i++) clock.advance(i * 60_000);
    expect(clock.absoluteDays).toBeCloseTo(10 * DAYS_PER_YEAR, 6);
    expect(clock.year).toBe(10);
    expect(SIMULATION_YEARS_PER_REAL_HOUR).toBe(10);
  });

  it('1 real second ≈ 1.0146 sim days', () => {
    expect(SIMULATION_DAYS_PER_REAL_SECOND).toBeCloseTo(1.01456, 4);
    const clock = new WorldClock();
    clock.resetReference(0);
    clock.advance(1000);
    expect(clock.absoluteDays).toBeCloseTo(1.01456, 4);
  });

  it('pause stops all time', () => {
    const clock = new WorldClock();
    clock.resetReference(0);
    clock.paused = true;
    const d = clock.advance(60_000);
    expect(d).toBe(0);
    expect(clock.absoluteDays).toBe(0);
  });

  it('speed multiplier scales without jumps', () => {
    const clock = new WorldClock();
    clock.resetReference(0);
    clock.speed = 10;
    clock.advance(1000); // +1 real second at 10×
    expect(clock.absoluteDays).toBeCloseTo(10.1456, 3);
    clock.speed = 1;
    clock.advance(3000); // +2 more real seconds at 1×
    expect(clock.absoluteDays).toBeCloseTo(10.1456 + 2.029, 3);
  });

  it('system clock going backwards never rewinds the world', () => {
    const clock = new WorldClock();
    clock.resetReference(10_000);
    clock.advance(11_000);
    const after = clock.absoluteDays;
    clock.advance(5_000); // clock jumped backwards
    expect(clock.absoluteDays).toBe(after);
  });

  it('age is continuous, not yearly integers', () => {
    const clock = new WorldClock();
    clock.absoluteDays = 100.5;
    const age = clock.ageYears(0);
    expect(age).toBeCloseTo(100.5 / DAYS_PER_YEAR, 6);
    expect(age % 1).not.toBe(0);
  });

  it('season cycles through the year', () => {
    const clock = new WorldClock();
    clock.absoluteDays = 0;
    expect(clock.season).toBe('Spring');
    clock.absoluteDays = DAYS_PER_YEAR / 4 + 1;
    expect(clock.season).toBe('Summer');
    clock.absoluteDays = DAYS_PER_YEAR / 2 + 1;
    expect(clock.season).toBe('Autumn');
    clock.absoluteDays = (3 * DAYS_PER_YEAR) / 4 + 1;
    expect(clock.season).toBe('Winter');
  });
});
