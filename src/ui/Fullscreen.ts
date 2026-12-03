/**
 * Fullscreen helpers (spec §30/§31): the observer can ask Chrome to drop its
 * tab bar, address bar and bookmarks — a true chromeless view of the living
 * world via the Fullscreen API. iOS Safari supports it on iPad; on iPhone
 * the request may be refused silently (the PWA manifest still enables
 * "Add to Home Screen" → standalone chromeless window).
 */

interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element;
  webkitExitFullscreen?: () => void | Promise<void>;
}
interface FullscreenElement extends HTMLElement {
  webkitRequestFullscreen?: () => void | Promise<void>;
}

export function isFullscreen(): boolean {
  const d = document as FullscreenDocument;
  return Boolean(document.fullscreenElement ?? d.webkitFullscreenElement);
}

export async function toggleFullscreen(): Promise<void> {
  const d = document as FullscreenDocument;
  const el = document.documentElement as FullscreenElement;
  try {
    if (isFullscreen()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else d.webkitExitFullscreen?.();
    } else if (el.requestFullscreen) {
      await el.requestFullscreen();
    } else {
      el.webkitRequestFullscreen?.();
    }
  } catch {
    // Refused (e.g. iPhone Safari for arbitrary elements) — no crash, no logs.
  }
}

/** Keep a button's glyph/title in sync with the real fullscreen state. */
export function bindFullscreenButton(btn: HTMLButtonElement): void {
  const sync = () => {
    const on = isFullscreen();
    btn.textContent = on ? '⤡' : '⛶';
    btn.title = on ? 'Exit fullscreen' : 'Fullscreen (hide browser chrome)';
    btn.classList.toggle('active', on);
  };
  document.addEventListener('fullscreenchange', sync);
  document.addEventListener('webkitfullscreenchange', sync);
  sync();
}
