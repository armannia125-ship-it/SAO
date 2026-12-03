/**
 * EnvironmentRenderer — trees, rocks, berry bushes, buildings and fire.
 * Static nature is instanced for performance; buildings are rebuilt when
 * the settlement changes.
 */
import {
  Scene, MeshBuilder, StandardMaterial, Color3, Mesh, Vector3, PointLight,
} from '@babylonjs/core';
import type { Terrain } from '../world/Terrain';
import { WORLD_HALF } from '../world/Terrain';
import type { Ecosystem } from '../world/Ecosystem';
import type { Building } from '../core/types';
import { RNG } from '../core/RNG';

export class EnvironmentRenderer {
  private buildingMeshes = new Map<string, Mesh>();
  private fireLight: PointLight | null = null;
  private fireMesh: Mesh | null = null;
  private rng = new RNG(12345);

  constructor(private scene: Scene, private terrain: Terrain, ecosystem: Ecosystem) {
    this.buildNature(ecosystem);
  }

  private buildNature(ecosystem: Ecosystem): void {
    const trunkMat = new StandardMaterial('trunkMat', this.scene);
    trunkMat.diffuseColor = new Color3(0.35, 0.25, 0.15);
    const leafMat = new StandardMaterial('leafMat', this.scene);
    leafMat.diffuseColor = new Color3(0.18, 0.42, 0.16);
    const rockMat = new StandardMaterial('rockMat', this.scene);
    rockMat.diffuseColor = new Color3(0.45, 0.44, 0.42);
    const berryMat = new StandardMaterial('berryMat', this.scene);
    berryMat.diffuseColor = new Color3(0.3, 0.5, 0.2);
    const berryFruitMat = new StandardMaterial('berryFruitMat', this.scene);
    berryFruitMat.diffuseColor = new Color3(0.7, 0.15, 0.25);
    berryFruitMat.emissiveColor = new Color3(0.2, 0.02, 0.05);

    // Trees from ecosystem patches + scatter.
    const trunk = MeshBuilder.CreateCylinder('trunk', { diameter: 0.5, height: 3 }, this.scene);
    trunk.material = trunkMat;
    trunk.isVisible = false;
    const canopy = MeshBuilder.CreateSphere('canopy', { diameter: 3.4, segments: 8 }, this.scene);
    canopy.material = leafMat;
    canopy.isVisible = false;
    const treePositions: Array<{ x: number; z: number; s: number }> = [];
    for (const p of ecosystem.patches) {
      if (p.kind === 'trees') {
        for (let i = 0; i < 6; i++) {
          treePositions.push({
            x: p.position.x + this.rng.range(-8, 8),
            z: p.position.z + this.rng.range(-8, 8),
            s: this.rng.range(0.7, 1.4),
          });
        }
      }
    }
    for (let i = 0; i < 160; i++) {
      const x = this.rng.range(-WORLD_HALF + 15, WORLD_HALF - 15);
      const z = this.rng.range(-WORLD_HALF + 15, WORLD_HALF - 15);
      const h = this.terrain.heightAt(x, z);
      if (h < 1.3 || h > 18 || this.terrain.slopeAt(x, z) > 0.55) continue;
      treePositions.push({ x, z, s: this.rng.range(0.6, 1.5) });
    }
    for (const t of treePositions) {
      const y = this.terrain.heightAt(t.x, t.z);
      const ti = trunk.createInstance(`trunk_${t.x.toFixed(0)}_${t.z.toFixed(0)}`);
      ti.position = new Vector3(t.x, y + 1.5 * t.s, t.z);
      ti.scaling = new Vector3(t.s, t.s, t.s);
      ti.receiveShadows = true;
      const ci = canopy.createInstance(`canopy_${t.x.toFixed(0)}_${t.z.toFixed(0)}`);
      ci.position = new Vector3(t.x, y + (3 + 1.2) * t.s, t.z);
      ci.scaling = new Vector3(t.s, t.s * 1.2, t.s);
      ci.receiveShadows = true;
    }

    // Rocks.
    const rock = MeshBuilder.CreateIcoSphere('rock', { radius: 0.8, subdivisions: 1 }, this.scene);
    rock.material = rockMat;
    rock.isVisible = false;
    for (const p of ecosystem.patches) {
      if (p.kind !== 'stone') continue;
      for (let i = 0; i < 5; i++) {
        const x = p.position.x + this.rng.range(-6, 6);
        const z = p.position.z + this.rng.range(-6, 6);
        const ri = rock.createInstance(`rock_${x.toFixed(0)}_${z.toFixed(0)}`);
        ri.position = new Vector3(x, this.terrain.heightAt(x, z) + 0.4, z);
        const s = this.rng.range(0.5, 1.6);
        ri.scaling = new Vector3(s, s * 0.7, s);
        ri.rotation.y = this.rng.range(0, Math.PI * 2);
        ri.receiveShadows = true;
      }
    }

    // Berry bushes with fruit.
    const bush = MeshBuilder.CreateSphere('bush', { diameter: 1.8, segments: 8 }, this.scene);
    bush.material = berryMat;
    bush.isVisible = false;
    const fruit = MeshBuilder.CreateSphere('fruit', { diameter: 0.35, segments: 6 }, this.scene);
    fruit.material = berryFruitMat;
    fruit.isVisible = false;
    for (const p of ecosystem.patches) {
      if (p.kind !== 'berries') continue;
      const y = this.terrain.heightAt(p.position.x, p.position.z);
      const bi = bush.createInstance(`bush_${p.id}`);
      bi.position = new Vector3(p.position.x, y + 0.7, p.position.z);
      bi.receiveShadows = true;
      for (let i = 0; i < 4; i++) {
        const fi = fruit.createInstance(`fruit_${p.id}_${i}`);
        fi.position = new Vector3(
          p.position.x + this.rng.range(-0.8, 0.8),
          y + this.rng.range(0.5, 1.2),
          p.position.z + this.rng.range(-0.8, 0.8),
        );
      }
    }
  }

  /** Sync building meshes with the settlement (add new, remove gone). */
  syncBuildings(buildings: Building[]): void {
    const seen = new Set<string>();
    for (const b of buildings) {
      seen.add(b.id);
      if (this.buildingMeshes.has(b.id)) continue;
      const mesh = this.buildBuilding(b);
      this.buildingMeshes.set(b.id, mesh);
    }
    for (const [id, mesh] of this.buildingMeshes) {
      if (!seen.has(id)) {
        mesh.dispose();
        this.buildingMeshes.delete(id);
      }
    }
  }

  private buildBuilding(b: Building): Mesh {
    const y = this.terrain.heightAt(b.position.x, b.position.z);
    let mesh: Mesh;
    const woodMat = new StandardMaterial(`wood_${b.id}`, this.scene);
    woodMat.diffuseColor = new Color3(0.5, 0.38, 0.22);
    const stoneMat = new StandardMaterial(`stone_${b.id}`, this.scene);
    stoneMat.diffuseColor = new Color3(0.55, 0.54, 0.5);
    const roofMat = new StandardMaterial(`roof_${b.id}`, this.scene);
    roofMat.diffuseColor = new Color3(0.6, 0.3, 0.15);

    switch (b.kind) {
      case 'shelter': {
        mesh = MeshBuilder.CreateBox(b.id, { width: 3, height: 2.2, depth: 2.6 }, this.scene);
        mesh.material = woodMat;
        const roof = MeshBuilder.CreateCylinder(`${b.id}_roof`, { diameterTop: 0.2, diameterBottom: 3.6, height: 1.2, tessellation: 4 }, this.scene);
        roof.material = roofMat;
        roof.position = new Vector3(b.position.x, y + 2.8, b.position.z);
        roof.rotation.y = Math.PI / 4;
        roof.receiveShadows = true;
        break;
      }
      case 'hut': {
        mesh = MeshBuilder.CreateBox(b.id, { width: 4.5, height: 3, depth: 4 }, this.scene);
        mesh.material = woodMat;
        const roof = MeshBuilder.CreateCylinder(`${b.id}_roof`, { diameterTop: 0.3, diameterBottom: 5.4, height: 1.8, tessellation: 4 }, this.scene);
        roof.material = roofMat;
        roof.position = new Vector3(b.position.x, y + 3.9, b.position.z);
        roof.rotation.y = Math.PI / 4;
        roof.receiveShadows = true;
        break;
      }
      case 'storage': {
        mesh = MeshBuilder.CreateBox(b.id, { width: 3.4, height: 2.4, depth: 3 }, this.scene);
        mesh.material = stoneMat;
        break;
      }
      case 'farm': {
        mesh = MeshBuilder.CreateBox(b.id, { width: 6, height: 0.3, depth: 6 }, this.scene);
        const soilMat = new StandardMaterial(`soil_${b.id}`, this.scene);
        soilMat.diffuseColor = new Color3(0.3, 0.22, 0.14);
        mesh.material = soilMat;
        break;
      }
      case 'well': {
        mesh = MeshBuilder.CreateCylinder(b.id, { diameter: 1.6, height: 1 }, this.scene);
        mesh.material = stoneMat;
        break;
      }
      case 'firepit':
      default: {
        mesh = MeshBuilder.CreateCylinder(b.id, { diameter: 1.8, height: 0.4 }, this.scene);
        mesh.material = stoneMat;
        break;
      }
    }
    mesh.position = new Vector3(b.position.x, y + (b.kind === 'farm' ? 0.15 : 1), b.position.z);
    if (b.kind === 'shelter' || b.kind === 'hut') mesh.position.y = y + 1.1;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    // Construction-in-progress buildings are translucent.
    if (!b.complete) {
      const m = mesh.material as StandardMaterial;
      m.alpha = 0.55;
    }
    return mesh;
  }

  /** Firepit glow (created once, positioned at the settlement). */
  ensureFire(x: number, z: number): void {
    if (this.fireLight) {
      this.fireLight.position = new Vector3(x, this.terrain.heightAt(x, z) + 1.2, z);
      return;
    }
    this.fireLight = new PointLight('fire', new Vector3(x, this.terrain.heightAt(x, z) + 1.2, z), this.scene);
    this.fireLight.diffuse = new Color3(1, 0.55, 0.2);
    this.fireLight.intensity = 1.2;
    const fireMat = new StandardMaterial('fireMat', this.scene);
    fireMat.emissiveColor = new Color3(1, 0.5, 0.1);
    fireMat.disableLighting = true;
    this.fireMesh = MeshBuilder.CreateCylinder('fireCone', { diameterTop: 0.02, diameterBottom: 0.7, height: 1.1 }, this.scene);
    this.fireMesh.material = fireMat;
    this.fireMesh.position = this.fireLight.position.clone();
    this.fireMesh.isPickable = false;
  }

  /** Flicker the fire (call per frame). */
  tickFire(time: number): void {
    if (!this.fireLight || !this.fireMesh) return;
    const flicker = 1 + Math.sin(time * 13) * 0.15 + Math.sin(time * 29) * 0.1;
    this.fireLight.intensity = 1.2 * flicker;
    this.fireMesh.scaling.y = flicker;
    this.fireMesh.rotation.y = time * 2;
  }
}
