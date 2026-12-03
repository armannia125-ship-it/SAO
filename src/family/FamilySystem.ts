/**
 * Families (spec §9): couples, households, childcare and kinship queries.
 * A "family" is a couple (or single parent) plus their dependent children
 * sharing a home. Care is a real mechanic: neglected children suffer.
 */
import type { Human } from '../core/types';
import { isDependent, ageYears } from '../humans/LifeCycleSystem';
import type { HumanIndex } from './GenealogySystem';

export interface FamilyUnit {
  id: string;
  parentIds: string[];
  childIds: string[];
  homeBuildingId?: string;
}

export class FamilySystem {
  private families = new Map<string, FamilyUnit>();
  private counter = 0;

  /** Find or create the family unit for a couple. */
  ensureFamily(motherId: string, fatherId: string): FamilyUnit {
    for (const f of this.families.values()) {
      if (f.parentIds.includes(motherId) && f.parentIds.includes(fatherId)) return f;
    }
    const fam: FamilyUnit = {
      id: `family_${++this.counter}`,
      parentIds: [motherId, fatherId],
      childIds: [],
    };
    this.families.set(fam.id, fam);
    return fam;
  }

  familyOf(index: HumanIndex, humanId: string): FamilyUnit | undefined {
    const h = index.get(humanId);
    if (!h) return undefined;
    if (h.familyId) return this.families.get(h.familyId);
    return undefined;
  }

  /** Dependent children of a human. */
  dependentChildren(index: HumanIndex, parentId: string, nowDays: number): Human[] {
    const h = index.get(parentId);
    if (!h) return [];
    return h.childrenIds
      .map((id) => index.get(id))
      .filter((c): c is Human => !!c && c.alive && isDependent(c, nowDays));
  }

  /** Parents of a human (alive ones). */
  parents(index: HumanIndex, humanId: string): Human[] {
    const h = index.get(humanId);
    if (!h) return [];
    return [h.motherId, h.fatherId]
      .filter((id): id is string => !!id)
      .map((id) => index.get(id))
      .filter((p): p is Human => !!p && p.alive);
  }

  /** Siblings (full + half). */
  siblings(index: HumanIndex, humanId: string): Human[] {
    const h = index.get(humanId);
    if (!h) return [];
    const ids = new Set<string>();
    for (const pid of [h.motherId, h.fatherId]) {
      const p = pid ? index.get(pid) : undefined;
      if (p) for (const c of p.childrenIds) if (c !== humanId) ids.add(c);
    }
    return [...ids].map((id) => index.get(id)).filter((s): s is Human => !!s);
  }

  /**
   * Care pressure: how much unmet care a child has right now.
   * 0 = fully cared for, 1 = neglected. Used by biology/social systems.
   */
  careDeficit(index: HumanIndex, childId: string, nowDays: number): number {
    const child = index.get(childId);
    if (!child || !child.alive || !isDependent(child, nowDays)) return 0;
    const parents = this.parents(index, childId);
    if (parents.length === 0) return 1; // orphaned
    const age = ageYears(child, nowDays);
    const need = age < 1 ? 1 : age < 3 ? 0.7 : 0.4;
    // A parent counts as available if alive, not exhausted, not far away.
    const available = parents.filter(
      (p) => p.energy > 25 && p.health > 30 && !p.sick,
    ).length;
    if (available === 0) return need;
    return need * (available === 1 ? 0.35 : 0.1);
  }

  serialize(): FamilyUnit[] {
    return [...this.families.values()].map((f) => ({ ...f, parentIds: [...f.parentIds], childIds: [...f.childIds] }));
  }

  deserialize(families: FamilyUnit[]): void {
    this.families = new Map(families.map((f) => [f.id, f]));
    this.counter = families.length;
  }
}
