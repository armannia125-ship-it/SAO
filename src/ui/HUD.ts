/**
 * HUD (spec §32): date, season, weather, population, generation,
 * births/deaths, simulation speed, AI status, toasts.
 */
import type { WorldManager } from '../world/WorldManager';

export class HUD {
  private root: HTMLElement;
  private dateEl: HTMLElement;
  private statsEl: HTMLElement;
  private aiDot: HTMLElement;
  private aiLabel: HTMLElement;
  private toastsEl: HTMLElement;
  private speedBtns: HTMLButtonElement[] = [];
  private toastTimer = new Map<string, number>();

  constructor(parent: HTMLElement, private world: WorldManager, private onSpeed: (speed: number, paused: boolean) => void) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <div class="hud-block hud-date"><span id="hud-date"></span></div>
      <div class="hud-block" id="hud-stats"></div>
      <div class="hud-spacer"></div>
      <div class="hud-block" id="hud-speeds"></div>
      <div id="ai-status"><span id="ai-dot"></span><span id="ai-label">AI off</span></div>
    `;
    parent.appendChild(this.root);
    this.dateEl = this.root.querySelector('#hud-date')!;
    this.statsEl = this.root.querySelector('#hud-stats')!;
    this.aiDot = this.root.querySelector('#ai-dot')!;
    this.aiLabel = this.root.querySelector('#ai-label')!;

    const speeds = this.root.querySelector('#hud-speeds')!;
    const defs: Array<[string, number, boolean]> = [
      ['⏸', 1, true], ['1×', 1, false], ['2×', 2, false], ['5×', 5, false], ['10×', 10, false],
    ];
    for (const [label, speed, paused] of defs) {
      const b = document.createElement('button');
      b.className = 'speed-btn' + (paused ? ' active' : '');
      b.textContent = label;
      b.title = paused ? 'Pause' : `${speed}× speed`;
      b.addEventListener('click', () => {
        this.onSpeed(speed, paused);
        for (const x of this.speedBtns) x.classList.remove('active');
        b.classList.add('active');
      });
      speeds.appendChild(b);
      this.speedBtns.push(b);
    }

    this.toastsEl = document.createElement('div');
    this.toastsEl.id = 'toasts';
    parent.appendChild(this.toastsEl);
  }

  setAIStatus(state: 'off' | 'on' | 'error', label: string): void {
    this.aiDot.className = state === 'on' ? 'on' : state === 'error' ? 'err' : '';
    this.aiLabel.textContent = label;
  }

  toast(text: string, kind: 'info' | 'birth' | 'death' = 'info'): void {
    const key = text;
    const existing = this.toastTimer.get(key);
    if (existing && Date.now() - existing < 4000) return;
    this.toastTimer.set(key, Date.now());
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = text;
    this.toastsEl.appendChild(el);
    setTimeout(() => el.remove(), 5200);
    while (this.toastsEl.children.length > 4) this.toastsEl.firstChild?.remove();
  }

  update(): void {
    const c = this.world.clock;
    const stats = this.world.populationStats(c.absoluteDays);
    const s = this.world.settlementSys.settlement;
    this.dateEl.innerHTML = `${c.formatDate()} · ${c.formatTime()}<br><span class="sub">${c.season} · ${this.world.climate.describe()} · ${s.name} (${s.kind})</span>`;
    this.statsEl.innerHTML = `
      <div class="hud-stat"><div class="v">${stats.alive}</div><div class="l">Alive</div></div>
      <div class="hud-stat"><div class="v">${stats.currentGeneration}</div><div class="l">Generation</div></div>
      <div class="hud-stat"><div class="v">${stats.births}</div><div class="l">Births</div></div>
      <div class="hud-stat"><div class="v">${stats.deaths}</div><div class="l">Deaths</div></div>
      <div class="hud-stat"><div class="v">${Math.round(s.food)}</div><div class="l">Food</div></div>
    `;
  }
}
