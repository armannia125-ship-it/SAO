/**
 * SceneManager — Babylon.js scene, lights, sky, terrain, water, day/night.
 * The renderer reads the WorldClock for the sun; it never owns time.
 */
import {
  Engine, Scene, FreeCamera, Vector3, HemisphericLight, DirectionalLight,
  MeshBuilder, StandardMaterial, Color3, Color4, Mesh, ShadowGenerator,
  VertexData, VertexBuffer, DynamicTexture, ParticleSystem, Texture,
} from '@babylonjs/core';
import type { Terrain } from '../world/Terrain';
import { WORLD_SIZE } from '../world/Terrain';
import type { WorldClock } from '../core/WorldClock';
import { clamp, lerp } from '../core/utils';

export class SceneManager {
  engine: Engine;
  scene: Scene;
  camera: FreeCamera;
  private hemi: HemisphericLight;
  private sun: DirectionalLight;
  private moon: DirectionalLight;
  private terrainMesh: Mesh;
  private waterMesh: Mesh;
  private sunMesh: Mesh;
  private moonMesh: Mesh;
  private stars: Mesh[] = [];
  private rainSystem: ParticleSystem | null = null;
  private quality: 'low' | 'medium' | 'high' = 'high';

  constructor(private canvas: HTMLCanvasElement, private terrain: Terrain) {
    this.engine = new Engine(canvas, true, { adaptToDeviceRatio: true, stencil: true }, true);
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.53, 0.75, 0.95, 1);
    this.scene.fogMode = 1; // exponential
    this.scene.fogDensity = 0.0016;
    this.scene.fogColor = new Color3(0.7, 0.8, 0.9);

    this.camera = new FreeCamera('camera', new Vector3(40, 30, 40), this.scene);
    this.camera.setTarget(new Vector3(0, 2, 0));
    this.camera.minZ = 0.5;
    this.camera.maxZ = 1200;

    this.hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    this.hemi.intensity = 0.7;
    this.hemi.groundColor = new Color3(0.3, 0.35, 0.25);

    this.sun = new DirectionalLight('sun', new Vector3(-0.5, -1, -0.3), this.scene);
    this.sun.intensity = 1.1;
    this.sun.position = new Vector3(60, 80, 40);
    const shadowGen = new ShadowGenerator(2048, this.sun);
    shadowGen.useBlurExponentialShadowMap = true;
    shadowGen.blurKernel = 2;
    this.sun.shadowMinZ = 1;
    this.sun.shadowMaxZ = 400;

    this.moon = new DirectionalLight('moon', new Vector3(0.4, -1, 0.2), this.scene);
    this.moon.intensity = 0;
    this.moon.position = new Vector3(-50, 60, -30);

    this.terrainMesh = this.buildTerrain();
    this.waterMesh = this.buildWater();
    this.sunMesh = this.buildCelestial('sunMesh', new Color3(1, 0.9, 0.6), 6);
    this.moonMesh = this.buildCelestial('moonMesh', new Color3(0.85, 0.9, 1), 4);
    this.buildStars();
    this.buildRain();
  }

  private buildTerrain(): Mesh {
    const ground = MeshBuilder.CreateGround('terrain', { width: WORLD_SIZE, height: WORLD_SIZE, subdivisions: 128 }, this.scene);
    const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
    const indices = ground.getIndices()!;
    const colors = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const z = positions[i + 2];
      const h = this.terrain.heightAt(x, z);
      positions[i + 1] = h;
      // Vertex colours by height/moisture: sand near water, grass, rock, snow.
      const c = this.terrainColor(x, z, h);
      colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b;
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.updateVerticesData(VertexBuffer.NormalKind, normals);
    ground.setVerticesData(VertexBuffer.ColorKind, colors);
    const mat = new StandardMaterial('terrainMat', this.scene);
    mat.diffuseColor = new Color3(1, 1, 1);
    mat.specularColor = new Color3(0.05, 0.05, 0.05);
    ground.material = mat;
    ground.receiveShadows = true;
    return ground;
  }

  private terrainColor(x: number, z: number, h: number): Color3 {
    const wl = this.terrain.waterLevel;
    if (h < wl + 0.4) return new Color3(0.76, 0.7, 0.5); // sand
    if (h > 22) return new Color3(0.85, 0.86, 0.88); // snow/rock high
    if (h > 14) return new Color3(0.45, 0.42, 0.38); // rock
    // Grass with variation; greener near water.
    const nearWater = this.terrain.isWater(x + 6, z) || this.terrain.isWater(x - 6, z) || this.terrain.isWater(x, z + 6) || this.terrain.isWater(x, z - 6);
    const base = nearWater ? new Color3(0.25, 0.5, 0.22) : new Color3(0.32, 0.52, 0.24);
    const v = 0.9 + ((Math.sin(x * 0.35) + Math.cos(z * 0.3)) * 0.05);
    return new Color3(base.r * v, base.g * v, base.b * v);
  }

  private buildWater(): Mesh {
    const water = MeshBuilder.CreateGround('water', { width: WORLD_SIZE, height: WORLD_SIZE, subdivisions: 1 }, this.scene);
    water.position.y = this.terrain.waterLevel;
    const mat = new StandardMaterial('waterMat', this.scene);
    mat.diffuseColor = new Color3(0.1, 0.35, 0.55);
    mat.specularColor = new Color3(0.6, 0.7, 0.8);
    mat.alpha = 0.82;
    mat.emissiveColor = new Color3(0.02, 0.08, 0.12);
    water.material = mat;
    return water;
  }

  private buildCelestial(name: string, color: Color3, radius: number): Mesh {
    const m = MeshBuilder.CreateSphere(name, { diameter: radius * 2, segments: 16 }, this.scene);
    const mat = new StandardMaterial(`${name}Mat`, this.scene);
    mat.emissiveColor = color;
    mat.diffuseColor = color;
    mat.disableLighting = true;
    m.material = mat;
    m.isPickable = false;
    return m;
  }

  private buildStars(): void {
    const mat = new StandardMaterial('starMat', this.scene);
    mat.emissiveColor = new Color3(1, 1, 1);
    mat.disableLighting = true;
    for (let i = 0; i < 220; i++) {
      const angle = Math.random() * Math.PI * 2;
      const elev = Math.random() * Math.PI * 0.45 + 0.1;
      const r = 520;
      const star = MeshBuilder.CreateSphere(`star_${i}`, { diameter: Math.random() * 1.6 + 0.6, segments: 4 }, this.scene);
      star.position = new Vector3(Math.cos(angle) * Math.cos(elev) * r, Math.sin(elev) * r, Math.sin(angle) * Math.cos(elev) * r);
      star.material = mat;
      star.isPickable = false;
      star.setEnabled(false);
      this.stars.push(star);
    }
  }

  private buildRain(): void {
    // Soft round sprite generated on a canvas — no external assets.
    const tex = new DynamicTexture('rainSprite', { width: 16, height: 16 }, this.scene, true);
    const ctx = tex.getContext();
    const grad = ctx.createRadialGradient(8, 8, 0, 8, 8, 8);
    grad.addColorStop(0, 'rgba(180,200,230,0.9)');
    grad.addColorStop(1, 'rgba(180,200,230,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 16);
    tex.update();
    const ps = new ParticleSystem('rain', 1200, this.scene);
    ps.particleTexture = tex;
    ps.emitter = new Vector3(0, 60, 0);
    ps.minEmitBox = new Vector3(-120, 0, -120);
    ps.maxEmitBox = new Vector3(120, 0, 120);
    ps.direction1 = new Vector3(-0.5, -8, -0.5);
    ps.direction2 = new Vector3(0.5, -8, 0.5);
    ps.minLifeTime = 1.2;
    ps.maxLifeTime = 2;
    ps.minSize = 0.4;
    ps.maxSize = 0.9;
    ps.emitRate = 500;
    ps.start();
    ps.stop();
    this.rainSystem = ps;
  }

  /** Update sun/sky from the world clock. */
  updateSky(clock: WorldClock, weather: { rain: number; snow: boolean; storm: boolean }): void {
    const hour = clock.hour;
    const dayT = (hour - 6) / 12; // 0 at 06:00 → 1 at 18:00
    const elev = Math.sin(dayT * Math.PI); // -1..1
    const azimuth = dayT * Math.PI;
    const R = 160;
    const sunPos = new Vector3(Math.cos(azimuth) * R, Math.sin(azimuth) * R, 60);
    this.sun.position = sunPos;
    this.sun.direction = sunPos.scale(-1).normalize();
    this.sun.intensity = clamp(elev, 0, 1) * 1.15;
    this.sunMesh.position = sunPos.scale(3.2);
    this.sunMesh.setEnabled(elev > -0.15);

    const moonPos = new Vector3(-Math.cos(azimuth) * R, -Math.sin(azimuth) * R, -40);
    this.moon.position = moonPos;
    this.moon.direction = moonPos.scale(-1).normalize();
    this.moon.intensity = clamp(-elev, 0, 1) * 0.25;
    this.moonMesh.position = moonPos.scale(3.2);
    this.moonMesh.setEnabled(elev < 0.15);

    const dayFactor = clamp(elev * 1.6 + 0.25, 0, 1);
    const duskFactor = clamp(1 - Math.abs(elev) * 2.2, 0, 1);
    this.hemi.intensity = lerp(0.12, 0.75, dayFactor);
    // Sky colour: day blue → dusk orange → night dark.
    const daySky = new Color4(0.53, 0.75, 0.95, 1);
    const duskSky = new Color4(0.98, 0.55, 0.35, 1);
    const nightSky = new Color4(0.03, 0.05, 0.12, 1);
    let sky = nightSky.clone();
    sky = Color4.Lerp(nightSky, daySky, dayFactor);
    sky = Color4.Lerp(sky, duskSky, duskFactor * 0.55);
    if (weather.rain > 0.3 || weather.snow) {
      sky = Color4.Lerp(sky, new Color4(0.45, 0.5, 0.58, 1), 0.5);
    }
    this.scene.clearColor = sky;
    this.scene.fogColor = new Color3(sky.r, sky.g, sky.b);
    this.scene.fogDensity = weather.rain > 0.5 ? 0.004 : 0.0016;

    const night = elev < 0.05;
    for (const s of this.stars) s.setEnabled(night && weather.rain < 0.3);
    if (this.rainSystem) {
      const wantRain = weather.rain > 0.25;
      if (wantRain && !this.rainSystem.isStarted()) this.rainSystem.start();
      if (!wantRain && this.rainSystem.isStarted()) this.rainSystem.stop();
      this.rainSystem.emitRate = Math.round(weather.rain * 700);
    }
  }

  setQuality(q: 'low' | 'medium' | 'high'): void {
    this.quality = q;
    const ratio = q === 'low' ? 0.75 : q === 'medium' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.engine.setHardwareScalingLevel(1 / ratio);
  }

  getQuality(): 'low' | 'medium' | 'high' {
    return this.quality;
  }

  render(): void {
    this.engine.runRenderLoop(() => this.scene.render());
  }

  dispose(): void {
    this.engine.dispose();
  }
}

export { Texture };
