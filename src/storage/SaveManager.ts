/**
 * Save / load / export / import (spec §29).
 * Versioned snapshots; the API key is NEVER part of a save.
 */
import type { WorldManager } from '../world/WorldManager';
import { IndexedDBManager } from './IndexedDBManager';

const SAVE_KEY = 'world_state';
export const SAVE_VERSION = 1;

export class SaveManager {
  private idb = new IndexedDBManager();

  constructor(private world: WorldManager, private seed: number) {}

  async save(): Promise<void> {
    const data = this.world.serialize();
    data.seed = this.seed;
    data.version = SAVE_VERSION;
    await this.idb.put(SAVE_KEY, data);
  }

  async load(): Promise<{ found: boolean; elapsedRealMs: number }> {
    const data = await this.idb.get<ReturnType<WorldManager['serialize']>>(SAVE_KEY);
    if (!data) return { found: false, elapsedRealMs: 0 };
    this.world.deserialize(data);
    const elapsedRealMs = Math.max(0, Date.now() - (data.savedAtRealMs ?? Date.now()));
    return { found: true, elapsedRealMs };
  }

  async hasSave(): Promise<boolean> {
    return this.idb.has(SAVE_KEY);
  }

  async deleteSave(): Promise<void> {
    await this.idb.delete(SAVE_KEY);
  }

  /** Download the world as JSON. */
  exportJSON(): void {
    const data = this.world.serialize();
    data.seed = this.seed;
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `genesis-world-year${this.world.clock.year + 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /** Import a previously exported world. */
  async importJSON(file: File): Promise<boolean> {
    try {
      const text = await file.text();
      const data = JSON.parse(text) as ReturnType<WorldManager['serialize']>;
      if (!data || !Array.isArray(data.humans) || typeof data.clockDays !== 'number') return false;
      this.world.deserialize(data);
      await this.save();
      return true;
    } catch {
      return false;
    }
  }
}
