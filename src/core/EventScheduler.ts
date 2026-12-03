/**
 * Discrete-event scheduler (spec §2.6).
 * Future happenings — births, deaths, crop readiness, construction
 * completion, season turns — are scheduled on the WorldClock and fired
 * in a deterministic order (time, then insertion sequence).
 */
export interface ScheduledEvent {
  id: number;
  /** Absolute simulation day when the event fires. */
  time: number;
  type: string;
  data: Record<string, unknown>;
  seq: number;
}

export class EventScheduler {
  private events: ScheduledEvent[] = [];
  private nextId = 1;
  private seq = 0;

  schedule(time: number, type: string, data: Record<string, unknown> = {}): number {
    const ev: ScheduledEvent = { id: this.nextId++, time, type, data, seq: this.seq++ };
    // Insert keeping the queue sorted by (time, seq).
    let lo = 0;
    let hi = this.events.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const m = this.events[mid];
      if (m.time < time || (m.time === time && m.seq < ev.seq)) lo = mid + 1;
      else hi = mid;
    }
    this.events.splice(lo, 0, ev);
    return ev.id;
  }

  cancel(id: number): boolean {
    const i = this.events.findIndex((e) => e.id === id);
    if (i >= 0) {
      this.events.splice(i, 1);
      return true;
    }
    return false;
  }

  /** Remove and return all events due at or before `nowDays`, in order. */
  processDue(nowDays: number): ScheduledEvent[] {
    const due: ScheduledEvent[] = [];
    while (this.events.length > 0 && this.events[0].time <= nowDays) {
      due.push(this.events.shift()!);
    }
    return due;
  }

  peekNext(): ScheduledEvent | undefined {
    return this.events[0];
  }

  get size(): number {
    return this.events.length;
  }

  clear(): void {
    this.events = [];
  }

  serialize(): ScheduledEvent[] {
    return this.events.map((e) => ({ ...e, data: { ...e.data } }));
  }

  deserialize(events: ScheduledEvent[]): void {
    this.events = events.map((e) => ({ ...e, data: { ...e.data } }));
    this.events.sort((a, b) => a.time - b.time || a.seq - b.seq);
    this.nextId = this.events.reduce((m, e) => Math.max(m, e.id + 1), 1);
    this.seq = this.events.reduce((m, e) => Math.max(m, e.seq + 1), 0);
  }
}
