import * as THREE from 'three';
import { NPC_CATALOG, PALETTE, type NpcDef } from '@cassino/shared';
import { buildAvatar, type AvatarRig } from './AvatarBuilder.js';
import type { EffectsManager } from './EffectsManager.js';

interface PitocoRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  earL: THREE.Mesh;
  earR: THREE.Mesh;
  legs: THREE.Group[];
  update: (dt: number, elapsed: number, isMoving: boolean, excited: boolean) => void;
  dispose: () => void;
}

interface NpcEntity {
  def: NpcDef;
  root: THREE.Group;
  clickTargets: THREE.Object3D[];
  humanoidRig: AvatarRig | null;
  dogRig: PitocoRig | null;
  pos: THREE.Vector3;
  rotY: number;
  targetX: number;
  targetZ: number;
  pauseTimer: number;
  ambientTimer: number;
  ambientIdx: number;
  activeEmoteId: string | null;
  emoteUntil: number;
  bubbleText: string | null;
  bubbleUntil: number;
  labelEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  roleEl: HTMLDivElement;
  bubbleEl: HTMLDivElement;
}

function shortestAngleLerp(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function buildPitocoDog(): PitocoRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const caramelMat = new THREE.MeshStandardMaterial({ color: '#D98A3A', roughness: 0.55 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#FFF3DC', roughness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#140B24', roughness: 0.25 });
  const shineMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const collarMat = new THREE.MeshStandardMaterial({
    color: PALETTE.neonMagenta,
    emissive: PALETTE.neonMagenta,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    metalness: 0.8,
    roughness: 0.22,
    emissive: '#6B4C00',
    emissiveIntensity: 0.3,
  });

  // Rounded torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.34, 6, 12), caramelMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, 0.36, 0);
  torso.castShadow = true;
  body.add(torso);

  // Cream chest patch
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 8), creamMat);
  chest.scale.set(0.9, 1.0, 0.85);
  chest.position.set(0, 0.35, 0.2);
  body.add(chest);

  // Red/magenta collar + gold VIP tag
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 6, 14), collarMat);
  collar.rotation.x = Math.PI * 0.35;
  collar.position.set(0, 0.43, 0.21);
  body.add(collar);

  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.015, 8), goldMat);
  tag.rotation.x = Math.PI / 2;
  tag.position.set(0, 0.35, 0.34);
  body.add(tag);

  // Head group
  const head = new THREE.Group();
  head.position.set(0, 0.58, 0.25);
  body.add(head);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.19, 16, 12), caramelMat);
  cranium.scale.set(1.02, 0.95, 1.02);
  cranium.castShadow = true;
  head.add(cranium);

  const snout = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.09, 4, 10), creamMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.04, 0.17);
  head.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), darkMat);
  nose.scale.set(1.15, 0.85, 0.9);
  nose.position.set(0, -0.015, 0.255);
  head.add(nose);

  // Cute pink tongue sticking out
  const tongue = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.022, 0.04, 3, 6),
    new THREE.MeshStandardMaterial({ color: PALETTE.neonMagenta, roughness: 0.4 }),
  );
  tongue.position.set(0.02, -0.095, 0.2);
  tongue.rotation.x = 0.45;
  head.add(tongue);

  // Huge glossy puppy eyes with catchlights
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), darkMat);
    eye.position.set(side * 0.075, 0.038, 0.165);
    head.add(eye);

    const shine = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 5), shineMat);
    shine.position.set(side * 0.075 - 0.01, 0.05, 0.196);
    head.add(shine);
  }

  // Floppy ears
  const makeEar = (side: -1 | 1): THREE.Mesh => {
    const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.11, 4, 8), caramelMat);
    ear.position.set(side * 0.165, 0.04, -0.01);
    ear.rotation.z = side * 0.35;
    ear.rotation.x = 0.15;
    head.add(ear);
    return ear;
  };
  const earL = makeEar(-1);
  const earR = makeEar(1);

  // Tiny Golden Cardboard Crown on Pitoco's head
  const crown = new THREE.Group();
  crown.position.set(0, 0.18, 0);
  crown.rotation.z = -0.14;
  const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.06, 10), goldMat);
  crown.add(crownBase);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.075, 4), goldMat);
    spike.position.set(Math.cos(a) * 0.088, 0.06, Math.sin(a) * 0.088);
    crown.add(spike);
  }
  head.add(crown);

  // Wagging tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.27);
  const tailMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.18, 4, 8), caramelMat);
  tailMesh.position.set(0, 0.08, -0.06);
  tailMesh.rotation.x = -0.65;
  tail.add(tailMesh);
  body.add(tail);

  // 4 Articulated Legs
  const legs: THREE.Group[] = [];
  for (const [lx, lz] of [
    [-0.1, 0.16],
    [0.1, 0.16],
    [-0.1, -0.16],
    [0.1, -0.16],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.24, lz);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.14, 4, 8), caramelMat);
    leg.position.y = -0.09;
    pivot.add(leg);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), creamMat);
    paw.scale.set(1, 0.72, 1.25);
    paw.position.set(0, -0.2, 0.015);
    pivot.add(paw);
    body.add(pivot);
    legs.push(pivot);
  }

  // Invisible generous raycast sphere so clicking/aiming at Pitoco feels effortless
  const hitbox = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 8, 6),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitbox.position.set(0, 0.48, 0.05);
  root.add(hitbox);

  const update = (dt: number, elapsed: number, isMoving: boolean, excited: boolean) => {
    const blend = Math.min(1, dt * 14);
    const wagSpeed = excited ? 22 : 10;
    tail.rotation.z = Math.sin(elapsed * wagSpeed) * (excited ? 0.65 : 0.38);

    if (excited) {
      body.position.y = Math.abs(Math.sin(elapsed * 11)) * 0.28;
      body.rotation.y = Math.sin(elapsed * 6) * 0.35;
      head.rotation.z = Math.sin(elapsed * 10) * 0.18;
      earL.rotation.z = -0.55 + Math.sin(elapsed * 14) * 0.2;
      earR.rotation.z = 0.55 - Math.sin(elapsed * 14) * 0.2;
      legs.forEach((leg, i) => {
        leg.rotation.x = Math.sin(elapsed * 16 + i * 1.4) * 0.45;
      });
    } else if (isMoving) {
      const freq = elapsed * 13;
      body.position.y = Math.abs(Math.sin(freq)) * 0.055;
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, blend);
      head.rotation.z = Math.sin(freq * 0.5) * 0.07;
      earL.rotation.z = -0.35 + Math.sin(freq) * 0.14;
      earR.rotation.z = 0.35 - Math.sin(freq) * 0.14;
      legs[0]!.rotation.x = Math.sin(freq) * 0.6;
      legs[3]!.rotation.x = Math.sin(freq) * 0.6;
      legs[1]!.rotation.x = -Math.sin(freq) * 0.6;
      legs[2]!.rotation.x = -Math.sin(freq) * 0.6;
    } else {
      body.position.y = THREE.MathUtils.lerp(body.position.y, Math.sin(elapsed * 3) * 0.015, blend);
      body.rotation.y = THREE.MathUtils.lerp(body.rotation.y, 0, blend);
      head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, Math.sin(elapsed * 1.5) * 0.08, blend);
      earL.rotation.z = -0.35;
      earR.rotation.z = 0.35;
      for (const leg of legs) {
        leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, 0, blend);
      }
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
  };

  return { root, body, head, tail, earL, earR, legs, update, dispose };
}

export class NpcManager {
  private readonly scene: THREE.Scene;
  private readonly overlayEl: HTMLDivElement;
  private readonly effects: EffectsManager;
  private readonly entities: NpcEntity[] = [];
  private readonly projVec = new THREE.Vector3();

  constructor(scene: THREE.Scene, overlayEl: HTMLDivElement, effects: EffectsManager) {
    this.scene = scene;
    this.overlayEl = overlayEl;
    this.effects = effects;

    for (let i = 0; i < NPC_CATALOG.length; i++) {
      this.entities.push(this.spawnNpc(NPC_CATALOG[i]!, i));
    }
  }

  get npcCount(): number {
    return this.entities.length;
  }

  private spawnNpc(def: NpcDef, idx: number): NpcEntity {
    const root = new THREE.Group();
    root.position.set(def.homeX, 0, def.homeZ);
    root.rotation.y = def.facingYaw;
    this.scene.add(root);

    let humanoidRig: AvatarRig | null = null;
    let dogRig: PitocoRig | null = null;
    const clickTargets: THREE.Object3D[] = [];

    if (def.isDog) {
      dogRig = buildPitocoDog();
      root.add(dogRig.root);
      clickTargets.push(dogRig.root);
    } else {
      humanoidRig = buildAvatar(def.avatar);
      root.add(humanoidRig.root);
      clickTargets.push(humanoidRig.root);

      // Extra role-specific handheld prop for Zé da Sinuca & Seu Bira
      if (def.id === 'ze-da-sinuca') {
        const cue = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.026, 1.35, 8),
          new THREE.MeshStandardMaterial({
            color: PALETTE.neonCyan,
            emissive: PALETTE.neonCyan,
            emissiveIntensity: 0.45,
          }),
        );
        cue.position.set(0, -0.42, 0.22);
        cue.rotation.x = 0.72;
        humanoidRig.rightArm.add(cue);
      } else if (def.id === 'seu-bira') {
        // Classic Brazilian copo americano with dois dedos de Água de Bandido (amber liquid in bottom two-fifths)
        const glassGroup = new THREE.Group();
        glassGroup.position.set(0, -0.44, 0.07);

        const glassCup = new THREE.Mesh(
          new THREE.CylinderGeometry(0.056, 0.042, 0.16, 12),
          new THREE.MeshStandardMaterial({
            color: '#F8FAFC',
            transparent: true,
            opacity: 0.48,
            roughness: 0.12,
            metalness: 0.1,
          }),
        );
        glassGroup.add(glassCup);

        const glassRim = new THREE.Mesh(
          new THREE.TorusGeometry(0.056, 0.005, 6, 12),
          new THREE.MeshStandardMaterial({ color: PALETTE.cream, transparent: true, opacity: 0.72 }),
        );
        glassRim.rotation.x = Math.PI / 2;
        glassRim.position.y = 0.078;
        glassGroup.add(glassRim);

        const liquid = new THREE.Mesh(
          new THREE.CylinderGeometry(0.045, 0.036, 0.064, 10),
          new THREE.MeshStandardMaterial({
            color: '#D97706',
            emissive: '#F59E0B',
            emissiveIntensity: 0.45,
            roughness: 0.2,
          }),
        );
        liquid.position.y = -0.044;
        glassGroup.add(liquid);

        humanoidRig.rightArm.add(glassGroup);
      }
    }

    // Floating HTML Nameplate + Role + Ambient Banter Bubble
    const labelEl = document.createElement('div');
    labelEl.style.position = 'absolute';
    labelEl.style.transform = 'translate(-50%, -100%)';
    labelEl.style.display = 'flex';
    labelEl.style.flexDirection = 'column';
    labelEl.style.alignItems = 'center';
    labelEl.style.gap = '2px';
    labelEl.style.whiteSpace = 'nowrap';
    labelEl.style.userSelect = 'none';

    const bubbleEl = document.createElement('div');
    bubbleEl.style.display = 'none';
    bubbleEl.style.maxWidth = '230px';
    bubbleEl.style.whiteSpace = 'normal';
    bubbleEl.style.textAlign = 'center';
    bubbleEl.style.padding = '5px 10px';
    bubbleEl.style.borderRadius = '12px';
    bubbleEl.style.background = '#1C0F36';
    bubbleEl.style.border = `2px solid ${PALETTE.gold}`;
    bubbleEl.style.boxShadow = '2px 2px 0 #000';
    bubbleEl.style.color = PALETTE.cream;
    bubbleEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    bubbleEl.style.fontSize = '11px';
    bubbleEl.style.fontWeight = '700';
    bubbleEl.style.marginBottom = '4px';
    labelEl.appendChild(bubbleEl);

    const nameEl = document.createElement('div');
    nameEl.textContent = `${def.isDog ? '🐾 ' : '💬 '}${def.name}`;
    nameEl.style.padding = '2px 8px';
    nameEl.style.borderRadius = '6px';
    nameEl.style.background = 'rgba(20, 11, 36, 0.9)';
    nameEl.style.border = `2px solid ${PALETTE.gold}`;
    nameEl.style.boxShadow = '2px 2px 0 #000';
    nameEl.style.color = PALETTE.gold;
    nameEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    nameEl.style.fontSize = '12px';
    nameEl.style.fontWeight = '800';
    labelEl.appendChild(nameEl);

    const roleEl = document.createElement('div');
    roleEl.textContent = def.role;
    roleEl.style.padding = '1px 6px';
    roleEl.style.borderRadius = '4px';
    roleEl.style.background = 'rgba(20, 11, 36, 0.8)';
    roleEl.style.color = PALETTE.neonCyan;
    roleEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    roleEl.style.fontSize = '10px';
    roleEl.style.fontWeight = '700';
    labelEl.appendChild(roleEl);

    this.overlayEl.appendChild(labelEl);

    return {
      def,
      root,
      clickTargets,
      humanoidRig,
      dogRig,
      pos: new THREE.Vector3(def.homeX, 0, def.homeZ),
      rotY: def.facingYaw,
      targetX: def.homeX,
      targetZ: def.homeZ,
      pauseTimer: 1.5 + idx * 0.9,
      ambientTimer: 4 + idx * 2.5,
      ambientIdx: idx % def.ambientLines.length,
      activeEmoteId: null,
      emoteUntil: 0,
      bubbleText: null,
      bubbleUntil: 0,
      labelEl,
      nameEl,
      roleEl,
      bubbleEl,
    };
  }

  getClickTargets(): Array<{ npcId: string; targets: THREE.Object3D[] }> {
    return this.entities.map((e) => ({ npcId: e.def.id, targets: e.clickTargets }));
  }

  getDistanceToNpc(npcId: string, x: number, z: number): number {
    const ent = this.entities.find((e) => e.def.id === npcId);
    if (!ent) return Infinity;
    return Math.hypot(x - ent.pos.x, z - ent.pos.z);
  }

  getNearestNpc(x: number, z: number, maxDist = 3.8): string | null {
    let bestId: string | null = null;
    let bestDist = maxDist;
    for (const ent of this.entities) {
      const d = Math.hypot(x - ent.pos.x, z - ent.pos.z);
      if (d <= bestDist) {
        bestDist = d;
        bestId = ent.def.id;
      }
    }
    return bestId;
  }

  getNpcWorldPosition(npcId: string): { x: number; z: number } | null {
    const ent = this.entities.find((e) => e.def.id === npcId);
    return ent ? { x: ent.pos.x, z: ent.pos.z } : null;
  }

  triggerReaction(npcId: string, emoteId: string, bubbleText?: string): void {
    const ent = this.entities.find((e) => e.def.id === npcId);
    if (!ent) return;
    const now = performance.now();
    ent.activeEmoteId = emoteId;
    ent.emoteUntil = now + 2800;

    if (bubbleText) {
      ent.bubbleText = bubbleText;
      ent.bubbleUntil = now + 4500;
    }

    if (ent.def.isDog) {
      this.effects.spawnHeartStarBurst(ent.pos, 16);
    } else {
      this.effects.spawnEmoteBurst(ent.pos, emoteId);
    }
  }

  update(
    dt: number,
    elapsed: number,
    localPos: THREE.Vector3,
    camera: THREE.Camera,
    viewportW: number,
    viewportH: number,
    highlightedNpcId: string | null,
  ): void {
    const now = performance.now();

    for (const ent of this.entities) {
      if (ent.activeEmoteId && now >= ent.emoteUntil) {
        ent.activeEmoteId = null;
      }
      if (ent.bubbleText && now >= ent.bubbleUntil) {
        ent.bubbleText = null;
      }

      // Periodic ambient banter bubble
      ent.ambientTimer -= dt;
      if (ent.ambientTimer <= 0) {
        ent.ambientTimer = 10 + Math.random() * 6;
        if (!ent.bubbleText && ent.def.ambientLines.length > 0) {
          ent.bubbleText = ent.def.ambientLines[ent.ambientIdx % ent.def.ambientLines.length] ?? null;
          ent.bubbleUntil = now + 4200;
          ent.ambientIdx += 1;
        }
      }

      const distToPlayer = Math.hypot(localPos.x - ent.pos.x, localPos.z - ent.pos.z);
      const playerNear = distToPlayer < 5.2;

      let isMoving = false;
      if (playerNear) {
        // Turn attentively toward nearby player
        const lookYaw = Math.atan2(localPos.x - ent.pos.x, localPos.z - ent.pos.z);
        ent.rotY = shortestAngleLerp(ent.rotY, lookYaw, Math.min(1, dt * 6));
      } else if (ent.def.patrolRadius > 0.2 && !ent.activeEmoteId) {
        const dx = ent.targetX - ent.pos.x;
        const dz = ent.targetZ - ent.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.18) {
          const speed = ent.def.isDog ? 2.15 : 1.35;
          ent.pos.x += (dx / dist) * speed * dt;
          ent.pos.z += (dz / dist) * speed * dt;
          const moveYaw = Math.atan2(dx, dz);
          ent.rotY = shortestAngleLerp(ent.rotY, moveYaw, Math.min(1, dt * 8));
          isMoving = true;
        } else {
          ent.pauseTimer -= dt;
          if (ent.pauseTimer <= 0) {
            const ang = Math.random() * Math.PI * 2;
            const rad = (0.35 + Math.random() * 0.65) * ent.def.patrolRadius;
            ent.targetX = ent.def.homeX + Math.cos(ang) * rad;
            ent.targetZ = ent.def.homeZ + Math.sin(ang) * rad;
            ent.pauseTimer = ent.def.isDog ? 1.5 + Math.random() * 2.2 : 2.8 + Math.random() * 3.2;
          } else {
            ent.rotY = shortestAngleLerp(ent.rotY, ent.def.facingYaw, Math.min(1, dt * 2.5));
          }
        }
      }

      ent.root.position.copy(ent.pos);
      ent.root.rotation.y = ent.rotY;

      if (ent.humanoidRig) {
        let idleOverride = ent.activeEmoteId;
        if (!idleOverride && !isMoving && ent.def.id === 'seu-bira') {
          // Subtle bar-tending arm motion
          ent.humanoidRig.rightArm.rotation.x = -0.65 + Math.sin(elapsed * 4.2) * 0.16;
        }
        if (!idleOverride && !isMoving && ent.def.id === 'ze-da-sinuca') {
          ent.humanoidRig.leftArm.rotation.x = -0.45 + Math.sin(elapsed * 3.5) * 0.1;
        }
        ent.humanoidRig.updateAnimation(
          dt,
          elapsed,
          idleOverride ? 'emote' : isMoving ? 'walk' : 'idle',
          isMoving,
          idleOverride,
        );
      } else if (ent.dogRig) {
        ent.dogRig.update(dt, elapsed, isMoving, Boolean(ent.activeEmoteId));
      }

      // Highlight nameplate if aimed / nearby
      const isHighlighted = highlightedNpcId === ent.def.id;
      ent.nameEl.style.borderColor = isHighlighted ? PALETTE.neonCyan : PALETTE.gold;
      ent.nameEl.style.transform = isHighlighted ? 'scale(1.08)' : 'scale(1)';

      if (ent.bubbleText) {
        ent.bubbleEl.textContent = ent.bubbleText;
        ent.bubbleEl.style.display = 'block';
      } else {
        ent.bubbleEl.style.display = 'none';
      }

      if (viewportW > 0 && viewportH > 0) {
        const yOffset = ent.def.isDog ? 1.05 : 2.18;
        this.projVec.set(ent.pos.x, yOffset, ent.pos.z);
        this.projVec.project(camera);
        if (this.projVec.z > 1 || distToPlayer > 28) {
          ent.labelEl.style.display = 'none';
        } else {
          ent.labelEl.style.display = 'flex';
          const sx = (this.projVec.x * 0.5 + 0.5) * viewportW;
          const sy = (-this.projVec.y * 0.5 + 0.5) * viewportH;
          ent.labelEl.style.left = `${sx.toFixed(1)}px`;
          ent.labelEl.style.top = `${sy.toFixed(1)}px`;
        }
      }
    }
  }

  dispose(): void {
    for (const ent of this.entities) {
      this.scene.remove(ent.root);
      ent.humanoidRig?.dispose();
      ent.dogRig?.dispose();
      if (ent.labelEl.parentElement === this.overlayEl) {
        this.overlayEl.removeChild(ent.labelEl);
      }
    }
    this.entities.length = 0;
  }
}
