/**
 * Pedigree & kinship (spec §9, §8.2).
 * Relatedness is computed from the actual parent graph — used both for the
 * genealogy view and to block reproduction between close kin.
 */
import type { Human } from '../core/types';

export type HumanIndex = Map<string, Human>;

/** All ancestors of `id` (breadth-first over parent links). */
export function ancestors(index: HumanIndex, id: string, maxDepth = 12): Map<string, number> {
  const result = new Map<string, number>();
  const queue: Array<[string, number]> = [[id, 0]];
  const seen = new Set<string>([id]);
  while (queue.length > 0) {
    const [cur, depth] = queue.shift()!;
    if (depth >= maxDepth) continue;
    const h = index.get(cur);
    if (!h) continue;
    for (const parentId of [h.motherId, h.fatherId]) {
      if (!parentId || seen.has(parentId)) continue;
      seen.add(parentId);
      result.set(parentId, depth + 1);
      queue.push([parentId, depth + 1]);
    }
  }
  return result;
}

/** All descendants of `id`. */
export function descendants(index: HumanIndex, id: string, maxDepth = 12): Map<string, number> {
  const result = new Map<string, number>();
  const queue: Array<[string, number]> = [[id, 0]];
  const seen = new Set<string>([id]);
  while (queue.length > 0) {
    const [cur, depth] = queue.shift()!;
    if (depth >= maxDepth) continue;
    const h = index.get(cur);
    if (!h) continue;
    for (const childId of h.childrenIds) {
      if (seen.has(childId)) continue;
      seen.add(childId);
      result.set(childId, depth + 1);
      queue.push([childId, depth + 1]);
    }
  }
  return result;
}

/**
 * Coefficient of relatedness (0..1) between two humans, from shared
 * ancestors: r = Σ (1/2)^(d1+d2) over common ancestors.
 * Parent–child = 0.5, full siblings = 0.5, first cousins = 0.125.
 */
export function relatedness(index: HumanIndex, a: string, b: string): number {
  if (a === b) return 1;
  const ancA = ancestors(index, a);
  const ancB = ancestors(index, b);
  let r = 0;
  const consider = (da: number, db: number) => {
    r += Math.pow(0.5, da + db);
  };
  // One person is an ancestor of the other (covers parent–child = 0.5,
  // grandparent–grandchild = 0.25, ...).
  const depthBInA = ancA.get(b);
  if (depthBInA !== undefined) consider(depthBInA, 0);
  const depthAInB = ancB.get(a);
  if (depthAInB !== undefined) consider(0, depthAInB);
  // Shared ancestors (covers full siblings = 0.5, cousins, ...).
  for (const [commonId, da] of ancA) {
    const db = ancB.get(commonId);
    if (db !== undefined) consider(da, db);
  }
  return Math.min(1, r);
}

/** Close-kin reproduction threshold (spec §8.2): r ≥ 0.25 is blocked. */
export const KIN_BLOCK_THRESHOLD = 0.25;

export function areCloseKin(index: HumanIndex, a: string, b: string): boolean {
  return relatedness(index, a, b) >= KIN_BLOCK_THRESHOLD;
}

/** Inbreeding coefficient of a hypothetical child of a×b (for warnings). */
export function childInbreeding(index: HumanIndex, a: string, b: string): number {
  return relatedness(index, a, b) / 2;
}

/** Generation number = longest path to a founder. */
export function generationOf(index: HumanIndex, id: string): number {
  const h = index.get(id);
  if (!h) return 0;
  if (!h.motherId && !h.fatherId) return 0;
  const gm = h.motherId ? generationOf(index, h.motherId) : 0;
  const gf = h.fatherId ? generationOf(index, h.fatherId) : 0;
  return Math.max(gm, gf) + 1;
}
