/**
 * Main menu (spec §32): New World / Continue / Fullscreen / About.
 */
import { bindFullscreenButton, toggleFullscreen } from './Fullscreen';

export class MainMenu {
  private root: HTMLElement;
  onNewWorld: () => void = () => {};
  onContinue: () => void = () => {};

  constructor(parent: HTMLElement, hasSave: boolean) {
    this.root = document.createElement('div');
    this.root.id = 'main-menu';
    this.root.innerHTML = `
      <div class="menu-title">PROJECT GENESIS</div>
      <div class="menu-sub">
        A living world. Four people wake in an unknown valley — no home, no tools, no history.
        They will meet, cooperate, quarrel, fall in love, have children, build, farm, and one day
        their descendants will inherit a civilisation. You are only the observer.
        <br><br>
        <b>Time:</b> 1 real hour = 10 world years. The world runs itself.
      </div>
      <button class="menu-btn primary" id="menu-new">🌍 New World</button>
      <button class="menu-btn" id="menu-continue" ${hasSave ? '' : 'disabled'}>▶ Continue World</button>
      <button class="menu-btn" id="menu-fullscreen" title="Hide Chrome's tab bar and address bar">⛶ Fullscreen (no browser chrome)</button>
      <div class="menu-note">
        Tip: press <kbd>F11</kbd> or the ⛶ button any time — fullscreen drops the entire browser UI.
        Install the app from the address bar (⋮ → Install PROJECT GENESIS) for a permanent chromeless window.
        <br><br>
        Frontend-only simulation (Babylon.js + IndexedDB). Optional AI brains via Coarena —
        the world works fully offline with local autonomous agents. This is a simulation,
        not a conscious society; characters behave believably but do not truly feel.
      </div>
    `;
    parent.appendChild(this.root);
    this.root.querySelector('#menu-new')?.addEventListener('click', () => this.onNewWorld());
    this.root.querySelector('#menu-continue')?.addEventListener('click', () => this.onContinue());
    const fsBtn = this.root.querySelector<HTMLButtonElement>('#menu-fullscreen');
    if (fsBtn) {
      fsBtn.addEventListener('click', () => void toggleFullscreen());
      bindFullscreenButton(fsBtn);
    }
  }

  hide(): void {
    this.root.classList.add('hidden');
  }

  show(): void {
    this.root.classList.remove('hidden');
  }
}
