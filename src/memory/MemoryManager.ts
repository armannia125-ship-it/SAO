/**
 * Long-term memory (spec §11): episodic, social, family, emotional,
 * semantic and procedural stores per character, with consolidation so
 * memory does not grow without bound.
 */
import type { Human, Memory, MemoryKind } from '../core/types';

let memoryCounter = 0;
const MAX_MEMORIES = 60;

export class MemoryManager {
  add(
    h: Human,
    kind: MemoryKind,
    summary: string,
    importance: number,
    nowDays: number,
    relatedIds: string[] = [],
    confidence = 1,
  ): Memory {
    const mem: Memory = {
      id: `mem_${++memoryCounter}`,
      kind,
      summary,
      importance: Math.min(1, Math.max(0, importance)),
      day: nowDays,
      relatedIds,
      confidence,
    };
    h.memories.push(mem);
    if (h.memories.length > MAX_MEMORIES) this.consolidate(h);
    return mem;
  }

  /** Merge old low-importance memories into compact summaries. */
  consolidate(h: Human): void {
    const sorted = [...h.memories].sort((a, b) => a.day - b.day);
    const low = sorted.filter((m) => m.importance < 0.35);
    const keep = sorted.filter((m) => m.importance >= 0.35);
    if (low.length < 8) return;
    const byKind = new Map<MemoryKind, Memory[]>();
    for (const m of low) {
      const arr = byKind.get(m.kind) ?? [];
      arr.push(m);
      byKind.set(m.kind, arr);
    }
    const summaries: Memory[] = [];
    for (const [kind, arr] of byKind) {
      if (arr.length < 3) {
        summaries.push(...arr);
        continue;
      }
      const first = arr[0];
      const last = arr[arr.length - 1];
      summaries.push({
        id: `mem_${++memoryCounter}`,
        kind,
        summary: `${arr.length} everyday ${kind} memories (earliest: "${first.summary}", latest: "${last.summary}")`,
        importance: 0.3,
        day: last.day,
        relatedIds: [],
        confidence: 0.9,
      });
    }
    h.memories = [...keep, ...summaries].sort((a, b) => a.day - b.day);
  }

  /** Most relevant memories for a prompt / decision (recency × importance). */
  retrieve(h: Human, nowDays: number, limit: number, kinds?: MemoryKind[]): Memory[] {
    let pool = h.memories;
    if (kinds) pool = pool.filter((m) => kinds.includes(m.kind));
    return [...pool]
      .map((m) => ({
        m,
        score: m.importance * 0.7 + Math.max(0, 1 - (nowDays - m.day) / 3650) * 0.3,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => x.m);
  }

  /** Semantic knowledge: learned topics with levels. */
  learn(h: Human, topic: string, amount: number, source: 'experience' | 'taught' | 'observed' | 'told', nowDays: number): void {
    let entry = h.knowledge.find((k) => k.topic === topic);
    if (!entry) {
      entry = { topic, level: 0, source, day: nowDays };
      h.knowledge.push(entry);
    }
    entry.level = Math.min(100, entry.level + amount);
    entry.day = nowDays;
    if (source === 'taught' || source === 'experience') entry.source = source;
  }

  knowledgeLevel(h: Human, topic: string): number {
    return h.knowledge.find((k) => k.topic === topic)?.level ?? 0;
  }
}
