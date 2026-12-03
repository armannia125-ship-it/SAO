/**
 * Genetics engine (spec §8).
 * Simple but extensible inheritance: Mendelian loci for eye/hair colour,
 * polygenic traits (skin, height potential, build, vigour) with environmental
 * influence on the phenotype. No personality trait is ever read off a gene.
 */
import type { Genotype, Phenotype } from '../core/types';
import type { RNG } from '../core/RNG';

export const EYE_COLORS = ['brown', 'hazel', 'amber', 'green', 'blue', 'grey'];
export const HAIR_COLORS = ['black', 'dark brown', 'brown', 'auburn', 'blond', 'red'];

const MUTATION_RATE = 0.02; // per locus per generation

/** Dominance order: lower index = more dominant. */
function expressAllele(a: number, b: number): number {
  return Math.min(a, b);
}

export function phenotypeFromGenotype(g: Genotype): Phenotype {
  return {
    eyeColor: EYE_COLORS[expressAllele(g.eyeAlleles[0], g.eyeAlleles[1])],
    hairColor: HAIR_COLORS[expressAllele(g.hairAlleles[0], g.hairAlleles[1])],
    skinTone: g.skinTone,
    adultHeightCm: g.heightPotentialCm,
    build: g.build,
  };
}

/** Create a random founder genotype (diverse starting gene pool). */
export function randomGenotype(rng: RNG): Genotype {
  const allele = (max: number) => rng.int(0, max - 1);
  return {
    eyeAlleles: [allele(EYE_COLORS.length), allele(EYE_COLORS.length)],
    hairAlleles: [allele(HAIR_COLORS.length), allele(HAIR_COLORS.length)],
    skinTone: rng.range(0.15, 0.85),
    heightPotentialCm: rng.gaussianClamped(168, 9, 145, 195),
    build: rng.range(0.25, 0.8),
    vigour: rng.range(0.4, 0.95),
  };
}

function inheritAllele(rng: RNG, a: number, b: number, max: number): number {
  let v = rng.chance(0.5) ? a : b;
  if (rng.chance(MUTATION_RATE)) v = rng.int(0, max - 1); // new mutation
  return v;
}

function inheritPolygenic(rng: RNG, a: number, b: number, noise: number): number {
  return (a + b) / 2 + rng.gaussian() * noise;
}

/** Child genotype from two parents. */
export function inheritGenotype(rng: RNG, mother: Genotype, father: Genotype): Genotype {
  return {
    eyeAlleles: [
      inheritAllele(rng, mother.eyeAlleles[0], mother.eyeAlleles[1], EYE_COLORS.length),
      inheritAllele(rng, father.eyeAlleles[0], father.eyeAlleles[1], EYE_COLORS.length),
    ],
    hairAlleles: [
      inheritAllele(rng, mother.hairAlleles[0], mother.hairAlleles[1], HAIR_COLORS.length),
      inheritAllele(rng, father.hairAlleles[0], father.hairAlleles[1], HAIR_COLORS.length),
    ],
    skinTone: Math.min(1, Math.max(0, inheritPolygenic(rng, mother.skinTone, father.skinTone, 0.06))),
    heightPotentialCm: Math.min(205, Math.max(135, inheritPolygenic(rng, mother.heightPotentialCm, father.heightPotentialCm, 4))),
    build: Math.min(1, Math.max(0, inheritPolygenic(rng, mother.build, father.build, 0.08))),
    vigour: Math.min(1, Math.max(0, inheritPolygenic(rng, mother.vigour, father.vigour, 0.07))),
  };
}

/**
 * Realised adult height: genetic potential modified by childhood nutrition
 * (spec §8.1 — phenotype = genotype × environment).
 */
export function realisedAdultHeight(g: Genotype, childhoodNutritionAvg: number): number {
  const factor = 0.82 + 0.18 * Math.min(1, Math.max(0, childhoodNutritionAvg / 70));
  return g.heightPotentialCm * factor;
}
