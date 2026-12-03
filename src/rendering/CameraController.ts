/**
 * CameraController — orbit / pan / zoom / follow / top-down (spec §31).
 * Observer mode: the player watches; the world does not need them.
 */
import { FreeCamera, Vector3 } from '@babylonjs/core';
import { clamp } from '../core/utils';

export type CameraMode = 'free' | 'follow' | 'topdown';

export class CameraController {
  mode: CameraMode = 'free';
  target = new Vector3(8, 2, 6);
  yaw = Math.PI * 0.75;
  pitch = 0.6; // radians above horizon
  distance = 55;
  followId: string | null = null;

  private keys = new Set<string>();
  private dragging = false;
  private lastX = 0;
  private lastY = 0;

  constructor(private camera: FreeCamera, private canvas: HTMLCanvasElement) {
    canvas.addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    canvas.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 0 || e.button === 2) {
        this.dragging = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      }
    });
    window.addEventListener('pointerup', () => (this.dragging = false));
    canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw -= dx * 0.005;
      this.pitch = clamp(this.pitch + dy * 0.005, 0.08, 1.45);
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = clamp(this.distance + e.deltaY * 0.08, 6, 260);
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** Was the last pointer interaction a drag (not a click)? */
  wasDrag(dx: number, dy: number): boolean {
    return Math.hypot(dx, dy) > 5;
  }

  follow(id: string | null): void {
    this.followId = id;
    this.mode = id ? 'follow' : 'free';
  }

  setTopDown(on: boolean): void {
    this.mode = on ? 'topdown' : 'free';
    if (on) this.pitch = 1.45;
  }

  update(realDt: number, followPos: Vector3 | null): void {
    // WASD / arrows pan the target (in free mode).
    if (this.mode === 'free') {
      const speed = 30 * realDt * (this.keys.has('shift') ? 2.5 : 1);
      const fwd = new Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      const right = new Vector3(fwd.z, 0, -fwd.x);
      if (this.keys.has('w') || this.keys.has('arrowup')) this.target.add(fwd.scale(speed));
      if (this.keys.has('s') || this.keys.has('arrowdown')) this.target.add(fwd.scale(-speed));
      if (this.keys.has('a') || this.keys.has('arrowleft')) this.target.add(right.scale(speed));
      if (this.keys.has('d') || this.keys.has('arrowright')) this.target.add(right.scale(-speed));
      this.target.x = clamp(this.target.x, -110, 110);
      this.target.z = clamp(this.target.z, -110, 110);
    } else if (this.mode === 'follow' && followPos) {
      this.target.copyFrom(Vector3.Lerp(this.target, followPos, Math.min(1, realDt * 4)));
    }

    const offset = new Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).scale(this.distance);
    this.camera.position = this.target.add(offset);
    this.camera.setTarget(this.target);
  }
}
