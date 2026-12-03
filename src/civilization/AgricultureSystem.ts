/**
 * Agriculture (spec §18): seeds → planting → growth → harvest → storage.
 * Crops need the right season, water and knowledge; yields feed the
 * settlement stockpile. Farming must be *discovered* — knowledge gates it.
 */
import type { Building, Settlement } from '../core/types';
import { clamp } from '../core/utils';

export const CROP_DAYS = 75; // full growth in sim days

export class AgricultureSystem {
  /** Try to plant seeds in a farm building. */
  plant(settlement: Settlement, farm: Building, farmerSkill: number, season: string): boolean {
    if (!farm.crop || farm.crop.planted) return false;
    if (season === 'Winter') return false; // frozen ground
    if (settlement.seeds < 2) return false;
    // Knowledge gate: below skill 10 the attempt usually fails (trial & error).
    if (farmerSkill < 10 && Math.random() < 0.5) return false;
    settlement.seeds -= 2;
    farm.crop.planted = true;
    farm.crop.growth = 0;
    farm.crop.ready = false;
    return true;
  }

  tick(settlement: Settlement, dtDays: number, growthFactor: number, season: string): Building[] {
    const harvested: Building[] = [];
    for (const b of settlement.buildings) {
      const crop = b.crop;
      if (!crop || !crop.planted || crop.ready) continue;
      if (season === 'Winter') continue; // dormant
      crop.growth = clamp(crop.growth + (dtDays / CROP_DAYS) * growthFactor, 0, 1);
      if (crop.growth >= 1) {
        crop.ready = true;
        harvested.push(b);
      }
    }
    return harvested;
  }

  /** Harvest a ready crop into the stockpile. Returns food gained. */
  harvest(settlement: Settlement, farm: Building, skill: number): number {
    const crop = farm.crop;
    if (!crop || !crop.ready) return 0;
    const yieldAmount = 6 + skill / 8; // 6..18 food
    settlement.food += yieldAmount;
    settlement.seeds += 2; // seed saving
    crop.planted = false;
    crop.growth = 0;
    crop.ready = false;
    return yieldAmount;
  }
}
