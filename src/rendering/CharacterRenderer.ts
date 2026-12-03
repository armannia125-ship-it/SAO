/**
 * CharacterRenderer — procedural human avatars (spec §30).
 * Body scale follows age; colours follow genetics; animation follows the
 * character's real activity. Far characters render simplified (LOD).
 */
import {
  Scene, MeshBuilder, StandardMaterial, Color3, Mesh, TransformNode, Vector3,
} from '@babylonjs/core';
import type { Human } from '../core/types';
import { bodyScale } from '../humans/LifeCycleSystem';
import { angleLerp, clamp } from '../core/utils';

interface Avatar {
  root: TransformNode;
  body: Mesh;
  head: Mesh;
  hair: Mesh;
  armL: Mesh;
  armR: Mesh;
  legL: Mesh;
  legR: Mesh;
  walkPhase: number;
  displayedHeading: number;
}

const HAIR_RGB: Record<string, Color3> = {
  black: new Color3(0.08, 0.07, 0.07),
  'dark brown': new Color3(0.2, 0.13, 0.08),
  brown: new Color3(0.35, 0.22, 0.12),
  auburn: new Color3(0.45, 0.2, 0.08),
  blond: new Color3(0.85, 0.7, 0.4),
  red: new Color3(0.6, 0.25, 0.1),
};

function skinColor(tone: number): Color3 {
  // tone 0 = pale → 1 = deep
  return new Color3(lerp(0.95, 0.45, tone), lerp(0.8, 0.3, tone), lerp(0.68, 0.2, tone));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class CharacterRenderer {
  private avatars = new Map<string, Avatar>();
  private time = 0;

  constructor(private scene: Scene) {}

  private createAvatar(h: Human): Avatar {
    const root = new TransformNode(`avatar_${h.id}`, this.scene);
    const skin = skinColor(h.phenotype.skinTone);
    const hair = HAIR_RGB[h.phenotype.hairColor] ?? HAIR_RGB.brown;
    const cloth = h.sex === 'male'
      ? new Color3(0.25 + (h.visualSeed % 40) / 100, 0.3, 0.45)
      : new Color3(0.5, 0.3 + (h.visualSeed % 30) / 100, 0.35);

    const bodyMat = new StandardMaterial(`body_${h.id}`, this.scene);
    bodyMat.diffuseColor = cloth;
    const skinMat = new StandardMaterial(`skin_${h.id}`, this.scene);
    skinMat.diffuseColor = skin;
    const hairMat = new StandardMaterial(`hair_${h.id}`, this.scene);
    hairMat.diffuseColor = hair;

    const body = MeshBuilder.CreateCapsule(`body_${h.id}`, { height: 1.05, radius: 0.26 }, this.scene);
    body.material = bodyMat;
    body.position.y = 0.95;
    body.parent = root;
    body.receiveShadows = true;

    const head = MeshBuilder.CreateSphere(`head_${h.id}`, { diameter: 0.42, segments: 10 }, this.scene);
    head.material = skinMat;
    head.position.y = 1.72;
    head.parent = root;

    const hairMesh = MeshBuilder.CreateSphere(`hair_${h.id}`, { diameter: 0.46, segments: 10 }, this.scene);
    hairMesh.material = hairMat;
    hairMesh.position.y = 1.78;
    hairMesh.scaling.y = 0.75;
    hairMesh.parent = root;

    const mkLimb = (name: string, x: number, y: number, len: number, r: number, mat: StandardMaterial): Mesh => {
      const m = MeshBuilder.CreateCylinder(name, { diameter: r * 2, height: len }, this.scene);
      m.material = mat;
      m.position = new Vector3(x, y, 0);
      m.parent = root;
      return m;
    };
    const armL = mkLimb(`armL_${h.id}`, -0.36, 1.15, 0.62, 0.07, skinMat);
    const armR = mkLimb(`armR_${h.id}`, 0.36, 1.15, 0.62, 0.07, skinMat);
    const legL = mkLimb(`legL_${h.id}`, -0.14, 0.42, 0.8, 0.09, bodyMat);
    const legR = mkLimb(`legR_${h.id}`, 0.14, 0.42, 0.8, 0.09, bodyMat);

    for (const m of [body, head, hairMesh]) {
      m.metadata = { humanId: h.id };
    }
    return { root, body, head, hair: hairMesh, armL, armR, legL, legR, walkPhase: Math.random() * 10, displayedHeading: h.heading };
  }

  /** Sync avatars with the human population. */
  sync(humans: Human[], nowDays: number, terrainHeight: (x: number, z: number) => number, realDt: number): void {
    this.time += realDt;
    const seen = new Set<string>();
    for (const h of humans) {
      if (!h.alive) continue;
      seen.add(h.id);
      let av = this.avatars.get(h.id);
      if (!av) {
        av = this.createAvatar(h);
        this.avatars.set(h.id, av);
      }
      const scale = bodyScale(h, nowDays);
      av.root.scaling = new Vector3(scale, scale, scale);
      av.root.position = new Vector3(h.position.x, terrainHeight(h.position.x, h.position.z), h.position.z);
      av.displayedHeading = angleLerp(av.displayedHeading, h.heading, Math.min(1, realDt * 8));
      av.root.rotation.y = av.displayedHeading;

      const far = h.lodTier >= 1;
      av.armL.setEnabled(!far);
      av.armR.setEnabled(!far);
      av.legL.setEnabled(!far);
      av.legR.setEnabled(!far);
      av.hair.setEnabled(!far);

      this.animate(av, h, far);
    }
    for (const [id, av] of this.avatars) {
      if (!seen.has(id)) {
        av.root.dispose();
        this.avatars.delete(id);
      }
    }
  }

  private animate(av: Avatar, h: Human, far: boolean): void {
    const act = h.activity;
    if (act === 'sleeping') {
      // Lying down.
      av.root.rotation.x = -Math.PI / 2 * 0.85;
      av.root.position.y += 0.3;
      av.armL.rotation.x = 0.2;
      av.armR.rotation.x = 0.2;
      return;
    }
    av.root.rotation.x = 0;
    if (act === 'walking' || act === 'exploring' || act === 'migrating') {
      av.walkPhase += 0.22;
      const s = Math.sin(av.walkPhase);
      av.root.position.y += Math.abs(Math.sin(av.walkPhase)) * 0.06;
      if (!far) {
        av.armL.rotation.x = s * 0.6;
        av.armR.rotation.x = -s * 0.6;
        av.legL.rotation.x = -s * 0.5;
        av.legR.rotation.x = s * 0.5;
      }
    } else if (act === 'gathering' || act === 'building' || act === 'farming' || act === 'hunting') {
      const s = Math.sin(this.time * 6 + av.walkPhase);
      av.armR.rotation.x = -0.8 + s * 0.5;
      av.armL.rotation.x = -0.4 + Math.cos(this.time * 6) * 0.3;
      av.root.rotation.x = 0.15;
    } else if (act === 'eating' || act === 'drinking') {
      av.armR.rotation.x = -1.2 + Math.sin(this.time * 3) * 0.3;
      av.armL.rotation.x = -0.2;
    } else if (act === 'socializing' || act === 'caring') {
      av.armL.rotation.x = -0.5 + Math.sin(this.time * 2.2) * 0.15;
      av.armR.rotation.x = -0.5 + Math.cos(this.time * 2.2) * 0.15;
    } else if (act === 'playing') {
      av.root.position.y += Math.abs(Math.sin(this.time * 5 + av.walkPhase)) * 0.12;
      av.armL.rotation.x = Math.sin(this.time * 5) * 0.8;
      av.armR.rotation.x = -Math.sin(this.time * 5) * 0.8;
    } else {
      // Idle breathing.
      av.root.position.y += Math.sin(this.time * 1.6 + av.walkPhase) * 0.015;
      av.armL.rotation.x = Math.sin(this.time * 1.6) * 0.05;
      av.armR.rotation.x = -Math.sin(this.time * 1.6) * 0.05;
    }
    // Elder stoop.
    if (h.activity !== 'sleeping' && clamp((h as Human).health, 0, 100) < 30) {
      av.root.rotation.x = 0.12;
    }
  }

  /** Pick a human from a screen position (for click-to-select). */
  pick(x: number, y: number): string | null {
    const hit = this.scene.pick(x, y);
    if (hit?.pickedMesh?.metadata?.humanId) return hit.pickedMesh.metadata.humanId as string;
    return null;
  }

  getAvatarPosition(id: string): Vector3 | null {
    const av = this.avatars.get(id);
    return av ? av.root.position.clone() : null;
  }
}
