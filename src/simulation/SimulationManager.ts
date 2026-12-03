/**
 * SimulationManager — the heartbeat (spec §33, §35).
 * Advances the WorldClock from real elapsed time, ticks the world,
 * processes the AI queue, and reports to the renderer/UI.
 * Time is never derived from FPS.
 */
import type { WorldManager } from '../world/WorldManager';
import type { RequestQueue } from '../ai/RequestQueue';

export class SimulationManager {
  private lastFrameMs: number | null = null;
  private lastSaveDays = 0;
  onAutosave: ((daysSinceSave: number) => void) | null = null;
  /** Called every frame with (simDtDays, realDtSeconds) after the tick. */
  onTick: ((simDtDays: number, realDtSeconds: number) => void) | null = null;

  constructor(
    private world: WorldManager,
    private aiQueue: RequestQueue | null,
  ) {}

  update(nowMs: number): void {
    if (this.lastFrameMs === null) {
      this.lastFrameMs = nowMs;
      this.world.clock.resetReference(nowMs);
      return;
    }
    const realDtMs = Math.max(0, nowMs - this.lastFrameMs);
    this.lastFrameMs = nowMs;
    const realDtSeconds = realDtMs / 1000;

    const simDtDays = this.world.clock.advance(nowMs);
    if (simDtDays > 0) {
      this.world.tick(simDtDays, realDtSeconds);
      // AI queue runs in the background; failures never stop the world.
      if (this.aiQueue) {
        void this.aiQueue.process(nowMs);
      }
      const sinceSave = this.world.clock.absoluteDays - this.lastSaveDays;
      if (sinceSave > 30 && this.onAutosave) {
        this.lastSaveDays = this.world.clock.absoluteDays;
        this.onAutosave(sinceSave);
      }
    }
    if (this.onTick) this.onTick(simDtDays, realDtSeconds);
  }

  setSpeed(multiplier: number): void {
    this.world.clock.speed = multiplier;
  }

  setPaused(paused: boolean): void {
    this.world.clock.paused = paused;
  }

  markSaved(): void {
    this.lastSaveDays = this.world.clock.absoluteDays;
  }
}
