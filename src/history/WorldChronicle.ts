/**
 * World Chronicle (spec §26): the permanent, filterable history of the world.
 * Milestones ("first birth", "first village"...) are detected from real
 * events, never scripted.
 */
import type { WorldEvent } from '../core/types';

export class WorldChronicle {
  events: WorldEvent[] = [];
  private seenMilestones = new Set<string>();

  record(
    day: number,
    year: number,
    category: WorldEvent['category'],
    title: string,
    description: string,
    actorIds: string[] = [],
    importance = 0.5,
    milestone?: string,
  ): WorldEvent | null {
    if (milestone) {
      if (this.seenMilestones.has(milestone)) return null;
      this.seenMilestones.add(milestone);
    }
    const ev: WorldEvent = {
      id: `ev_${this.events.length + 1}`,
      day,
      year,
      category,
      title,
      description,
      actorIds,
      importance,
      milestone,
    };
    this.events.push(ev);
    return ev;
  }

  /** Milestone helper: records only the first time. */
  milestone(day: number, year: number, key: string, title: string, description: string, actorIds: string[] = []): WorldEvent | null {
    return this.record(day, year, 'milestone', title, description, actorIds, 0.95, key);
  }

  hasMilestone(key: string): boolean {
    return this.seenMilestones.has(key);
  }

  filter(opts: { category?: string; minImportance?: number; yearFrom?: number; yearTo?: number; actorId?: string }): WorldEvent[] {
    return this.events.filter((e) => {
      if (opts.category && e.category !== opts.category) return false;
      if (opts.minImportance !== undefined && e.importance < opts.minImportance) return false;
      if (opts.yearFrom !== undefined && e.year < opts.yearFrom) return false;
      if (opts.yearTo !== undefined && e.year > opts.yearTo) return false;
      if (opts.actorId && !e.actorIds.includes(opts.actorId)) return false;
      return true;
    });
  }

  serialize(): { events: WorldEvent[]; milestones: string[] } {
    return { events: this.events.map((e) => ({ ...e, actorIds: [...e.actorIds] })), milestones: [...this.seenMilestones] };
  }

  deserialize(d: { events: WorldEvent[]; milestones: string[] }): void {
    this.events = d.events;
    this.seenMilestones = new Set(d.milestones);
  }
}
