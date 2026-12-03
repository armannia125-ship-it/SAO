/**
 * Life-cycle stages (spec §6). Stage is derived from continuous age —
 * never from a yearly integer counter.
 */
import type { Human, LifeStage } from '../core/types';
import { DAYS_PER_YEAR } from '../core/WorldClock';

export function ageYears(h: Human, nowDays: number): number {
  return Math.max(0, (nowDays - h.birthDay) / DAYS_PER_YEAR);
}

export function lifeStage(h: Human, nowDays: number): LifeStage {
  const a = ageYears(h, nowDays);
  if (a < 1) return 'infant';
  if (a < 3) return 'toddler';
  if (a < 13) return 'child';
  if (a < 18) return 'adolescent';
  if (a < 50) return 'adult';
  return 'elder';
}

export function isAdult(h: Human, nowDays: number): boolean {
  return ageYears(h, nowDays) >= 18;
}

export function isChild(h: Human, nowDays: number): boolean {
  return ageYears(h, nowDays) < 13;
}

export function isDependent(h: Human, nowDays: number): boolean {
  return ageYears(h, nowDays) < 16;
}

/** Fertile age window (spec §7.3). */
export function isFertileAge(h: Human, nowDays: number): boolean {
  const a = ageYears(h, nowDays);
  return h.sex === 'female' ? a >= 18 && a <= 45 : a >= 18 && a <= 60;
}

/** Body scale for the renderer: infant ≈ 0.35 → adult 1.0. */
export function bodyScale(h: Human, nowDays: number): number {
  const a = ageYears(h, nowDays);
  if (a < 1) return 0.35 + a * 0.25;
  if (a < 3) return 0.6 + ((a - 1) / 2) * 0.15;
  if (a < 13) return 0.75 + ((a - 3) / 10) * 0.2;
  if (a < 18) return 0.95 + ((a - 13) / 5) * 0.05;
  return 1.0;
}

/** Height in cm at current age (growth curve toward adult height). */
export function growthHeightCm(h: Human, nowDays: number): number {
  const a = ageYears(h, nowDays);
  const adult = h.phenotype.adultHeightCm;
  if (a >= 18) return adult;
  // Rough human growth curve: fast in infancy, plateau in adolescence.
  const frac = 1 - Math.exp(-a * 0.55);
  const birth = adult * 0.28;
  return birth + (adult - birth) * Math.min(1, frac / 0.97);
}

/** Weight in kg at current age. */
export function growthWeightKg(h: Human, nowDays: number): number {
  const a = ageYears(h, nowDays);
  const hM = growthHeightCm(h, nowDays) / 100;
  const bmi = 14 + h.phenotype.build * 6 + (a > 40 ? 1.5 : 0);
  if (a < 1) return 3.5 + a * 6;
  return bmi * hM * hM;
}
