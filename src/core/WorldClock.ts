/**
 * WorldClock — the single source of time for EVERY system (spec §2).
 *
 *   1 real hour  ==  10 simulation years
 *
 * All ages, pregnancies, seasons, growth, hunger, construction, crops and
 * history are derived from this clock. Nothing uses FPS counters.
 * Time is advanced from real elapsed time against a stable reference, so
 * changing the system clock backwards never moves the world backwards.
 */
export const SIMULATION_YEARS_PER_REAL_HOUR = 10;
export const DAYS_PER_YEAR = 365.2425;
export const SIMULATION_DAYS_PER_REAL_SECOND =
  (SIMULATION_YEARS_PER_REAL_HOUR * DAYS_PER_YEAR) / 3600; // ≈ 1.01456
export const SIMULATION_DAYS_PER_REAL_MINUTE =
  SIMULATION_DAYS_PER_REAL_SECOND * 60;

export type Season = 'Spring' | 'Summer' | 'Autumn' | 'Winter';

export const MONTH_NAMES = [
  'Thawmoon', 'Bloommoon', 'Seedmoon', 'Sunmoon', 'Highsun',
  'Harvestmoon', 'Ambermoon', 'Frostmoon', 'Snowmoon', 'Deepmoon',
  'Wolfmoon', 'Eldermoon',
];

export class WorldClock {
  /** Absolute simulation time in days since the founding (Day 0). */
  absoluteDays = 0;
  /** Time multiplier: 1 == base ratio (10 sim years / real hour). */
  speed = 1;
  paused = false;

  private lastRealMs: number | null = null;

  /** Advance using real elapsed time. Safe against system-clock jumps. */
  advance(realNowMs: number): number {
    if (this.lastRealMs === null) {
      this.lastRealMs = realNowMs;
      return 0;
    }
    let dtMs = realNowMs - this.lastRealMs;
    this.lastRealMs = realNowMs;
    if (dtMs < 0) dtMs = 0; // system clock went backwards — never rewind the world
    if (dtMs > 60_000) dtMs = 60_000; // tab was suspended; offline sim handles the gap
    if (this.paused) return 0;
    const deltaDays = (dtMs / 1000) * SIMULATION_DAYS_PER_REAL_SECOND * this.speed;
    this.absoluteDays += deltaDays;
    return deltaDays;
  }

  /** Directly move the clock forward (offline fast-forward, tests). */
  jumpForward(days: number): void {
    if (days > 0) this.absoluteDays += days;
  }

  resetReference(realNowMs: number): void {
    this.lastRealMs = realNowMs;
  }

  get year(): number {
    return Math.floor(this.absoluteDays / DAYS_PER_YEAR);
  }

  /** 0-based day within the current year. */
  get dayOfYear(): number {
    return Math.floor(this.absoluteDays - this.year * DAYS_PER_YEAR);
  }

  get month(): number {
    return Math.min(11, Math.floor(this.dayOfYear / (DAYS_PER_YEAR / 12)));
  }

  get day(): number {
    return Math.floor(this.dayOfYear - this.month * (DAYS_PER_YEAR / 12)) + 1;
  }

  /** 0..24 simulation hour of day. */
  get hour(): number {
    return (this.absoluteDays % 1) * 24;
  }

  get minute(): number {
    return Math.floor((this.hour % 1) * 60);
  }

  get season(): Season {
    const d = this.dayOfYear;
    const q = DAYS_PER_YEAR / 4;
    if (d < q) return 'Spring';
    if (d < q * 2) return 'Summer';
    if (d < q * 3) return 'Autumn';
    return 'Winter';
  }

  /** 0..1 progress through the current season. */
  get seasonProgress(): number {
    const q = DAYS_PER_YEAR / 4;
    return (this.dayOfYear % q) / q;
  }

  /** True during daylight hours (06:00–19:00). */
  get isDaytime(): boolean {
    return this.hour >= 6 && this.hour < 19;
  }

  /** Sun elevation factor -1..1 (negative at night). */
  get sunElevation(): number {
    const t = (this.hour - 6) / 12; // 0 at 06:00, 1 at 18:00
    return Math.sin(t * Math.PI);
  }

  formatDate(): string {
    return `Year ${this.year + 1}, ${MONTH_NAMES[this.month]} ${this.day}`;
  }

  formatTime(): string {
    const h = Math.floor(this.hour);
    const m = this.minute;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  /** Age in years for someone born at absolute day `birthDay`. */
  ageYears(birthDay: number): number {
    return Math.max(0, (this.absoluteDays - birthDay) / DAYS_PER_YEAR);
  }

  serialize(): { absoluteDays: number; speed: number; paused: boolean } {
    return { absoluteDays: this.absoluteDays, speed: this.speed, paused: this.paused };
  }

  deserialize(data: { absoluteDays: number; speed: number; paused: boolean }): void {
    this.absoluteDays = data.absoluteDays;
    this.speed = data.speed;
    this.paused = data.paused;
  }
}
