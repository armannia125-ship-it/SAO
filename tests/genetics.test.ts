import { describe, it, expect } from 'vitest';
import { RNG } from '../src/core/RNG';
import {
  randomGenotype, inheritGenotype, phenotypeFromGenotype, realisedAdultHeight,
} from '../src/humans/GeneticsSystem';

describe('Genetics (spec §8, §36)', () => {
  it('child alleles come from parents (mutations are rare)', () => {
    const rng = new RNG(42);
    const mother = randomGenotype(rng);
    const father = randomGenotype(rng);
    const parentAlleles = new Set([
      mother.eyeAlleles[0], mother.eyeAlleles[1], father.eyeAlleles[0], father.eyeAlleles[1],
    ]);
    let total = 0;
    let inherited = 0;
    for (let i = 0; i < 500; i++) {
      const child = inheritGenotype(rng, mother, father);
      for (const a of child.eyeAlleles) {
        total++;
        if (parentAlleles.has(a)) inherited++;
      }
    }
    // Mutation rate is 2% per allele → >90% must be inherited.
    expect(inherited / total).toBeGreaterThan(0.9);
  });

  it('polygenic traits stay near the parental midpoint', () => {
    const rng = new RNG(7);
    const mother = randomGenotype(rng);
    const father = randomGenotype(rng);
    let sum = 0;
    const N = 500;
    for (let i = 0; i < N; i++) {
      sum += inheritGenotype(rng, mother, father).heightPotentialCm;
    }
    const avg = sum / N;
    const mid = (mother.heightPotentialCm + father.heightPotentialCm) / 2;
    expect(Math.abs(avg - mid)).toBeLessThan(2);
  });

  it('phenotype expresses dominant alleles (lower index dominates)', () => {
    const g = {
      eyeAlleles: [4, 5] as [number, number], // blue (4) over grey (5)
      hairAlleles: [5, 5] as [number, number], // red
      skinTone: 0.5, heightPotentialCm: 170, build: 0.5, vigour: 0.7,
    };
    const p = phenotypeFromGenotype(g);
    expect(p.eyeColor).toBe('blue');
    expect(p.hairColor).toBe('red');
    // Brown (0) dominates blue (4).
    const g2 = { ...g, eyeAlleles: [0, 4] as [number, number] };
    expect(phenotypeFromGenotype(g2).eyeColor).toBe('brown');
  });

  it('childhood nutrition affects realised height (genotype × environment)', () => {
    const g = { ...randomGenotype(new RNG(1)), heightPotentialCm: 180 };
    const wellFed = realisedAdultHeight(g, 90);
    const starved = realisedAdultHeight(g, 10);
    expect(wellFed).toBeGreaterThan(starved);
    expect(wellFed).toBeCloseTo(180, 0);
  });

  it('traits stay within biological bounds', () => {
    const rng = new RNG(99);
    for (let i = 0; i < 1000; i++) {
      const c = inheritGenotype(rng, randomGenotype(rng), randomGenotype(rng));
      expect(c.skinTone).toBeGreaterThanOrEqual(0);
      expect(c.skinTone).toBeLessThanOrEqual(1);
      expect(c.heightPotentialCm).toBeGreaterThanOrEqual(135);
      expect(c.heightPotentialCm).toBeLessThanOrEqual(205);
      expect(c.build).toBeGreaterThanOrEqual(0);
      expect(c.build).toBeLessThanOrEqual(1);
    }
  });
});
