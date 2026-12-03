/**
 * Deterministic seeded PRNG (mulberry32).
 * The whole world is reproducible from a seed — a core requirement for a
 * stable, rule-based simulation (spec §1.4, §36).
 */
export class RNG {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 1;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Uniform integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
  }

  /** True with probability p. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Pick a random element (undefined for empty arrays). */
  pick<T>(arr: readonly T[]): T | undefined {
    if (arr.length === 0) return undefined;
    return arr[Math.floor(this.next() * arr.length)];
  }

  /** Approximately normal value (Box–Muller), mean 0, stddev 1. */
  gaussian(): number {
    let u = 0;
    let v = 0;
    while (u === 0) u = this.next();
    while (v === 0) v = this.next();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  /** Clamped gaussian in [min, max] around mean. */
  gaussianClamped(mean: number, stddev: number, min: number, max: number): number {
    const v = mean + this.gaussian() * stddev;
    return Math.min(max, Math.max(min, v));
  }

  /** Serialize / restore the stream position (for save games). */
  getState(): number {
    return this.state;
  }

  setState(s: number): void {
    this.state = s >>> 0 || 1;
  }
}
