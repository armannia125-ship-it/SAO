/**
 * Procedural heightfield terrain (spec §16): a valley with a river,
 * hills and a small lake. Deterministic from the world seed.
 * The same height function drives rendering AND gameplay (movement cost,
 * water placement, resource placement) so the world is self-consistent.
 */
import { RNG } from '../core/RNG';
import { clamp } from '../core/utils';

export const WORLD_SIZE = 220; // metres across (compact valley — see README §37)
export const WORLD_HALF = WORLD_SIZE / 2;

export class Terrain {
  readonly size = WORLD_SIZE;
  private heights: Float32Array;
  private grid = 129; // heightfield resolution

  constructor(seed: number) {
    const rng = new RNG(seed ^ 0x9e3779b9);
    // Value-noise octaves on a coarse grid, sampled bilinearly.
    const coarse = 17;
    const coarseVals = new Float32Array(coarse * coarse);
    for (let i = 0; i < coarseVals.length; i++) coarseVals[i] = rng.next();
    this.heights = new Float32Array(this.grid * this.grid);

    const sample = (gx: number, gz: number): number => {
      const fx = (gx / (this.grid - 1)) * (coarse - 1);
      const fz = (gz / (this.grid - 1)) * (coarse - 1);
      const x0 = Math.floor(fx);
      const z0 = Math.floor(fz);
      const x1 = Math.min(coarse - 1, x0 + 1);
      const z1 = Math.min(coarse - 1, z0 + 1);
      const tx = fx - x0;
      const tz = fz - z0;
      const v00 = coarseVals[z0 * coarse + x0];
      const v10 = coarseVals[z0 * coarse + x1];
      const v01 = coarseVals[z1 * coarse + x0];
      const v11 = coarseVals[z1 * coarse + x1];
      return v00 + (v10 - v00) * tx + (v01 - v00) * tz + (v00 - v10 - v01 + v11) * tx * tz;
    };

    for (let gz = 0; gz < this.grid; gz++) {
      for (let gx = 0; gx < this.grid; gx++) {
        const nx = gx / (this.grid - 1);
        const nz = gz / (this.grid - 1);
        // Valley bowl: low in the middle, rising toward edges.
        const dx = nx - 0.5;
        const dz = nz - 0.5;
        const bowl = (dx * dx + dz * dz) * 4; // 0 centre → ~1 at corners
        let h = sample(gx, gz) * 6 + bowl * 26;
        // Carve a river channel running north–south through the valley.
        // The channel bottom (0.3) sits below the water level (1.0).
        const riverX = 0.52 + Math.sin(nz * Math.PI * 2.2) * 0.06;
        const riverDist = Math.abs(nx - riverX);
        if (riverDist < 0.05) {
          h = Math.min(h, 0.3 - riverDist * 12);
        }
        // Lake basins (south-west and east) — water redundancy across the valley.
        const lakeD = Math.hypot(nx - 0.3, nz - 0.78);
        if (lakeD < 0.09) h = Math.min(h, 0.6);
        const lakeD2 = Math.hypot(nx - 0.82, nz - 0.35);
        if (lakeD2 < 0.08) h = Math.min(h, 0.6);
        // Camp pond — a permanent water source right by the settlement (x≈3, z≈10).
        const pondD = Math.hypot(nx - 0.515, nz - 0.545);
        if (pondD < 0.028) h = Math.min(h, 0.5);
        this.heights[gz * this.grid + gx] = h;
      }
    }
  }

  /** Height at world position (x, z) in metres, centred on 0. */
  heightAt(x: number, z: number): number {
    const gx = clamp((x + WORLD_HALF) / WORLD_SIZE, 0, 1) * (this.grid - 1);
    const gz = clamp((z + WORLD_HALF) / WORLD_SIZE, 0, 1) * (this.grid - 1);
    const x0 = Math.floor(gx);
    const z0 = Math.floor(gz);
    const x1 = Math.min(this.grid - 1, x0 + 1);
    const z1 = Math.min(this.grid - 1, z0 + 1);
    const tx = gx - x0;
    const tz = gz - z0;
    const h00 = this.heights[z0 * this.grid + x0];
    const h10 = this.heights[z0 * this.grid + x1];
    const h01 = this.heights[z1 * this.grid + x0];
    const h11 = this.heights[z1 * this.grid + x1];
    return h00 + (h10 - h00) * tx + (h01 - h00) * tz + (h00 - h10 - h01 + h11) * tx * tz;
  }

  /** Water level: river/lake surface height. */
  waterLevel = 1.0;

  isWater(x: number, z: number): boolean {
    return this.heightAt(x, z) < this.waterLevel - 0.15;
  }

  /** Slope 0..1 (0 flat, 1 steep). */
  slopeAt(x: number, z: number): number {
    const e = 2;
    const dx = this.heightAt(x + e, z) - this.heightAt(x - e, z);
    const dz = this.heightAt(x, z + e) - this.heightAt(x, z - e);
    return clamp(Math.hypot(dx, dz) / (2 * e), 0, 1);
  }

  /** Movement cost multiplier for a position (water & steep = slow). */
  moveCost(x: number, z: number): number {
    if (this.isWater(x, z)) return 3.2;
    return 1 + this.slopeAt(x, z) * 2.2;
  }

  /** Raw heightfield for the renderer. */
  getHeightfield(): { data: Float32Array; grid: number } {
    return { data: this.heights, grid: this.grid };
  }
}
