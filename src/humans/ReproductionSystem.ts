/**
 * Reproduction, pregnancy and birth (spec §7).
 * Hard rules enforced here regardless of what any AI suggests:
 *  - only adults of fertile age,
 *  - mutual consent (both partners must want a child),
 *  - no close-kin unions,
 *  - pregnancy lasts ~273 sim days on the WorldClock,
 *  - every birth creates a full independent record.
 */
import type { Human } from '../core/types';
import type { RNG } from '../core/RNG';
import { isFertileAge } from './LifeCycleSystem';
import { areCloseKin, type HumanIndex } from '../family/GenealogySystem';
import { inheritGenotype, phenotypeFromGenotype } from './GeneticsSystem';

export const PREGNANCY_DAYS = 273; // ≈ 9 sim months ≈ 4.5 real minutes at 1x

export interface ReproductionContext {
  index: HumanIndex;
  rng: RNG;
  nowDays: number;
  /** Does this human currently want a child? (goal / decision system) */
  wantsChild: (h: Human) => boolean;
  onConception: (mother: Human, father: Human) => void;
  onBirth: (child: Human, mother: Human, father: Human) => void;
  onMiscarriage: (mother: Human, cause: string) => void;
  createChild: (data: {
    name: string;
    sex: 'male' | 'female';
    genotype: Human['genotype'];
    motherId: string;
    fatherId: string;
    birthDay: number;
    generation: number;
  }) => Human;
  generateName: (sex: 'male' | 'female') => string;
}

export class ReproductionSystem {
  /** Daily conception attempt for a cohabiting couple. */
  tryConceive(mother: Human, father: Human, ctx: ReproductionContext): boolean {
    if (mother.sex !== 'female' || father.sex !== 'male') return false;
    if (!mother.alive || !father.alive) return false;
    if (mother.pregnant) return false;
    if (!isFertileAge(mother, ctx.nowDays) || !isFertileAge(father, ctx.nowDays)) return false;
    if (mother.health < 40 || father.health < 30) return false;
    if (mother.nutrition < 25) return false; // too malnourished
    // Mutual consent — both must want a child.
    if (!ctx.wantsChild(mother) || !ctx.wantsChild(father)) return false;
    // Kinship rule — absolute.
    if (areCloseKin(ctx.index, mother.id, father.id)) return false;
    // They must actually be partners.
    if (mother.partnerId !== father.id || father.partnerId !== mother.id) return false;

    // Base chance per day of cohabitation, reduced by age/health.
    let p = 0.035;
    if (mother.health < 60) p *= 0.6;
    if (ctx.rng.chance(p)) {
      mother.pregnant = {
        partnerId: father.id,
        conceptionDay: ctx.nowDays,
        dueDay: ctx.nowDays + PREGNANCY_DAYS,
        trimester: 1,
      };
      ctx.onConception(mother, father);
      return true;
    }
    return false;
  }

  /** Advance pregnancy; returns true when a birth is due. */
  checkPregnancy(mother: Human, ctx: ReproductionContext): boolean {
    const pg = mother.pregnant;
    if (!pg) return false;
    const elapsed = ctx.nowDays - pg.conceptionDay;
    pg.trimester = elapsed < PREGNANCY_DAYS / 3 ? 1 : elapsed < (2 * PREGNANCY_DAYS) / 3 ? 2 : 3;

    // Miscarriage risk under severe deprivation/illness (cause-linked).
    if (mother.sick || mother.nutrition < 10 || mother.hydration < 8) {
      if (ctx.rng.chance(0.01)) {
        const cause = mother.sick ? mother.sickName ?? 'illness' : 'severe deprivation';
        mother.pregnant = undefined;
        ctx.onMiscarriage(mother, cause);
        return false;
      }
    }
    return ctx.nowDays >= pg.dueDay;
  }

  /** Perform the birth: creates the child record and family links. */
  giveBirth(mother: Human, ctx: ReproductionContext): Human | null {
    const pg = mother.pregnant;
    if (!pg) return null;
    const father = ctx.index.get(pg.partnerId);
    if (!father) return null;
    mother.pregnant = undefined;

    const sex: 'male' | 'female' = ctx.rng.chance(0.5) ? 'male' : 'female';
    const genotype = inheritGenotype(ctx.rng, mother.genotype, father.genotype);
    const generation = Math.max(mother.generation, father.generation) + 1;
    const child = ctx.createChild({
      name: ctx.generateName(sex),
      sex,
      genotype,
      motherId: mother.id,
      fatherId: father.id,
      birthDay: ctx.nowDays,
      generation,
    });
    child.phenotype = phenotypeFromGenotype(genotype);
    mother.childrenIds.push(child.id);
    father.childrenIds.push(child.id);
    ctx.onBirth(child, mother, father);
    return child;
  }
}
