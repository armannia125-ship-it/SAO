/**
 * Climate & weather (spec §15): seasonal temperature curves, rain,
 * drought and storms — smooth patterns, not per-frame randomness.
 * Weather affects crops, water, health, travel and mood.
 */
import type { RNG } from '../core/RNG';
import { clamp } from '../core/utils';
import type { Season } from '../core/WorldClock';

export interface WeatherState {
  temperatureC: number; // -15..38
  rain: number; // 0..1 intensity
  wind: number; // 0..1
  storm: boolean;
  drought: boolean;
  snow: boolean;
}

export class ClimateSystem {
  weather: WeatherState = {
    temperatureC: 15, rain: 0, wind: 0.3, storm: false, drought: false, snow: false,
  };
  /** Slowly-evolving "climate memory" so weather has patterns. */
  private moisture = 0.5;
  private heat = 0.5;

  tick(dtDays: number, season: Season, seasonProgress: number, rng: RNG): void {
    // Seasonal temperature baseline.
    const seasonal =
      season === 'Spring' ? 8 + seasonProgress * 10
      : season === 'Summer' ? 20 + Math.sin(seasonProgress * Math.PI) * 8
      : season === 'Autumn' ? 16 - seasonProgress * 12
      : 2 - seasonProgress * 8;

    // Climate memory drifts (droughts and wet spells last weeks).
    this.moisture = clamp(this.moisture + (rng.next() - 0.5) * dtDays * 0.15, 0, 1);
    this.heat = clamp(this.heat + (rng.next() - 0.5) * dtDays * 0.1, 0, 1);

    const rainBase =
      season === 'Spring' ? 0.45
      : season === 'Summer' ? 0.25
      : season === 'Autumn' ? 0.5
      : 0.35;
    let rain = clamp(rainBase * this.moisture * 1.6 + (rng.next() - 0.5) * 0.3, 0, 1);
    if (season === 'Winter') rain *= 0.6;

    const storm = rain > 0.75 && rng.chance(0.02 * dtDays * 10);
    const drought = this.moisture < 0.18 && season === 'Summer';
    if (drought) rain *= 0.3;

    this.weather = {
      temperatureC: seasonal + (this.heat - 0.5) * 6 + (rng.next() - 0.5) * 3,
      rain,
      wind: clamp(0.3 + rng.next() * 0.4 + (storm ? 0.5 : 0), 0, 1),
      storm,
      drought,
      snow: season === 'Winter' && this.weather.temperatureC < 2 && rain > 0.2,
    };
  }

  /** Crop growth multiplier from current weather. */
  growthFactor(): number {
    let f = 1;
    if (this.weather.drought) f *= 0.4;
    if (this.weather.rain > 0.6) f *= 0.8; // waterlogged
    if (this.weather.temperatureC < 4) f *= 0.5;
    if (this.weather.storm) f *= 0.7;
    return f;
  }

  describe(): string {
    const w = this.weather;
    if (w.storm) return 'Storm';
    if (w.snow) return 'Snowfall';
    if (w.drought) return 'Drought';
    if (w.rain > 0.6) return 'Heavy rain';
    if (w.rain > 0.25) return 'Rain';
    if (w.temperatureC > 28) return 'Scorching heat';
    if (w.temperatureC < 0) return 'Bitter cold';
    if (w.wind > 0.7) return 'Windy';
    return 'Clear';
  }
}
