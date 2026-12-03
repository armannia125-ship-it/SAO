import { describe, it, expect } from 'vitest';
import type { Human } from '../src/core/types';
import {
  relatedness, areCloseKin, ancestors, descendants, generationOf, type HumanIndex,
} from '../src/family/GenealogySystem';

function human(id: string, motherId?: string, fatherId?: string): Human {
  return {
    id, name: id, sex: 'male', birthDay: 0, generation: 0, alive: true,
    genotype: {} as Human['genotype'], phenotype: {} as Human['phenotype'],
    heightCm: 170, weightKg: 70, health: 90, nutrition: 90, hydration: 90,
    energy: 90, immune: 90, sick: false, needsCare: false,
    personality: {} as Human['personality'], emotions: {} as Human['emotions'], goals: [],
    motherId, fatherId, childrenIds: [], relationships: {}, memories: [],
    knowledge: [], skills: {}, position: { x: 0, z: 0 }, heading: 0,
    activity: 'idle', locationId: 'x', lastAiDay: 0, lodTier: 0, visualSeed: 1,
  } as Human;
}

describe('Genealogy & kinship (spec §9, §36)', () => {
  // Founders A (F) & B (M) → children C, D (siblings). C + E → F.
  const A = human('A');
  const B = human('B');
  const C = human('C', 'A', 'B');
  const D = human('D', 'A', 'B');
  const E = human('E');
  const F = human('F', 'C', 'E');
  A.childrenIds = ['C', 'D'];
  B.childrenIds = ['C', 'D'];
  C.childrenIds = ['F'];
  E.childrenIds = ['F'];
  const index: HumanIndex = new Map([A, B, C, D, E, F].map((h) => [h.id, h]));

  it('parent–child relatedness is 0.5', () => {
    expect(relatedness(index, 'A', 'C')).toBeCloseTo(0.5, 6);
    expect(relatedness(index, 'C', 'A')).toBeCloseTo(0.5, 6);
  });

  it('full siblings are 0.5', () => {
    expect(relatedness(index, 'C', 'D')).toBeCloseTo(0.5, 6);
  });

  it('unrelated founders are 0', () => {
    expect(relatedness(index, 'A', 'E')).toBe(0);
    expect(relatedness(index, 'B', 'E')).toBe(0);
  });

  it('grandparent–grandchild is 0.25', () => {
    expect(relatedness(index, 'A', 'F')).toBeCloseTo(0.25, 6);
  });

  it('close kin are blocked from reproduction', () => {
    expect(areCloseKin(index, 'C', 'D')).toBe(true); // siblings
    expect(areCloseKin(index, 'A', 'C')).toBe(true); // parent–child
    expect(areCloseKin(index, 'A', 'E')).toBe(false); // unrelated
    expect(areCloseKin(index, 'C', 'E')).toBe(false); // unrelated
  });

  it('ancestors and descendants resolve', () => {
    expect(ancestors(index, 'F').size).toBe(4); // C, E, A, B
    expect(descendants(index, 'A').size).toBe(3); // C, D, F
    expect(generationOf(index, 'F')).toBe(2);
    expect(generationOf(index, 'A')).toBe(0);
  });
});
