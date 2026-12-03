/**
 * Offline simulation (spec §2.5, §29): when the browser was closed, the
 * world did not run. On return we fast-forward with discrete steps and
 * analytic survival assumptions — never by replaying millions of frames.
 *
 * Honesty note: complex social behaviour during absence cannot be known
 * exactly; we apply the same world rules in coarse steps and record what
 * happened. If the gap is enormous, we cap the catch-up and say so.
 */
import type { WorldManager } from '../world/WorldManager';
import { clamp } from '../core/utils';

const STEP_DAYS = 30;
const MAX_OFFLINE_DAYS = 365.2425 * 150; // 150 sim years per load

export interface OfflineResult {
  daysSimulated: number;
  truncated: boolean;
  births: number;
  deaths: number;
}

export function simulateOffline(world: WorldManager, elapsedRealMs: number): OfflineResult {
  // 1 real hour == 10 sim years.
  const simDays = (elapsedRealMs / 3_600_000) * 10 * 365.2425;
  const target = Math.min(simDays, MAX_OFFLINE_DAYS);
  const truncated = simDays > MAX_OFFLINE_DAYS;
  const birthsBefore = world.counters.births;
  const deathsBefore = world.counters.deaths;

  let remaining = target;
  while (remaining > 0) {
    const step = Math.min(STEP_DAYS, remaining);
    world.clock.jumpForward(step);
    // Analytic survival: assume basic foraging/drinking/sleeping keeps
    // reserves in a survivable band when resources exist.
    const s = world.settlementSys.settlement;
    for (const h of world.aliveHumans()) {
      if (h.nutrition < 40 && s.food > 0) {
        const take = Math.min(s.food, 2);
        s.food -= take;
        h.nutrition = clamp(h.nutrition + take * 25, 0, 100);
      } else if (h.nutrition < 30) {
        h.nutrition = clamp(h.nutrition + 20, 0, 100); // foraged
      }
      if (h.hydration < 40) h.hydration = clamp(h.hydration + 45, 0, 100); // river nearby
      if (h.energy < 40) h.energy = clamp(h.energy + 50, 0, 100); // slept
    }
    world.tick(step, 0);
    remaining -= step;
  }

  return {
    daysSimulated: target,
    truncated,
    births: world.counters.births - birthsBefore,
    deaths: world.counters.deaths - deathsBefore,
  };
}
