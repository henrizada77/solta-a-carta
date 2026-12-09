import * as THREE from 'three';
import { EMOTES, PALETTE } from '@cassino/shared';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
  gravity: number;
  scaleDecay: boolean;
  orbitCenter?: THREE.Vector3;
  orbitAngle?: number;
  orbitRadius?: number;
  orbitSpeed?: number;
}

interface ExpandingRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

function createStarShapeGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const spikes = 5;
  const outerR = 0.12;
  const innerR = 0.055;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
}

export class EffectsManager {
  private readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly rings: ExpandingRing[] = [];

  private readonly confettiGeo = new THREE.BoxGeometry(0.14, 0.04, 0.14);
  private readonly smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);
  private readonly coinGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.035, 8);
  private readonly ringGeo = new THREE.RingGeometry(0.6, 0.85, 24);
  private readonly starGeo = createStarShapeGeo();

  private readonly confettiMats: THREE.MeshBasicMaterial[];
  private readonly coinMat: THREE.MeshStandardMaterial;
  private readonly starMat: THREE.MeshBasicMaterial;

  private walkMarker: THREE.Mesh;
  private walkMarkerAge = 99;

  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);

    this.confettiMats = [
      new THREE.MeshBasicMaterial({ color: PALETTE.neonMagenta }),
      new THREE.MeshBasicMaterial({ color: PALETTE.neonCyan }),
      new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
      new THREE.MeshBasicMaterial({ color: PALETTE.winGreen }),
      new THREE.MeshBasicMaterial({ color: PALETTE.cream }),
    ];

    this.coinMat = new THREE.MeshStandardMaterial({
      color: PALETTE.gold,
      emissive: '#6B4C00',
      emissiveIntensity: 0.45,
      metalness: 0.8,
      roughness: 0.25,
    });

    this.starMat = new THREE.MeshBasicMaterial({ color: PALETTE.gold });

    this.walkMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 20),
      new THREE.MeshBasicMaterial({
        color: PALETTE.neonCyan,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      }),
    );
    this.walkMarker.rotation.x = -Math.PI / 2;
    this.walkMarker.position.y = 0.03;
    this.walkMarker.visible = false;
    this.group.add(this.walkMarker);
  }

  showWalkTarget(x: number, z: number): void {
    this.walkMarker.position.set(x, 0.03, z);
    this.walkMarker.visible = true;
    this.walkMarker.scale.setScalar(1);
    this.walkMarkerAge = 0;
  }

  hideWalkTarget(): void {
    this.walkMarker.visible = false;
  }

  addShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeDuration = Math.max(this.shakeDuration - this.shakeTimer, duration);
    this.shakeTimer = 0;
  }

  getShakeOffset(): THREE.Vector3 {
    if (this.shakeTimer >= this.shakeDuration || this.shakeDuration <= 0) {
      return new THREE.Vector3(0, 0, 0);
    }
    const falloff = 1 - this.shakeTimer / this.shakeDuration;
    const amp = this.shakeIntensity * falloff;
    return new THREE.Vector3(
      (Math.random() - 0.5) * 2 * amp,
      (Math.random() - 0.5) * 1.4 * amp,
      (Math.random() - 0.5) * 2 * amp,
    );
  }

  spawnConfetti(origin: THREE.Vector3, count = 34): void {
    for (let i = 0; i < count; i++) {
      const mat = this.confettiMats[i % this.confettiMats.length];
      const mesh = new THREE.Mesh(this.confettiGeo, mat);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.8,
        origin.y + 1.4 + Math.random() * 0.5,
        origin.z + (Math.random() - 0.5) * 0.8,
      );
      this.group.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.6 + Math.random() * 3.4;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          3.4 + Math.random() * 3.5,
          Math.sin(angle) * speed,
        ),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
          (Math.random() - 0.5) * 12,
        ),
        age: 0,
        maxAge: 1.4 + Math.random() * 0.8,
        gravity: 6.8,
        scaleDecay: false,
      });
    }
  }

  spawnCoinBurst(origin: THREE.Vector3, count = 12): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      mesh.position.set(origin.x, origin.y + 1.1, origin.z);
      this.group.add(mesh);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 1.2 + Math.random() * 2.2;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          2.8 + Math.random() * 2.5,
          Math.sin(angle) * speed,
        ),
        rotVel: new THREE.Vector3(8, 10, 4),
        age: 0,
        maxAge: 1.0 + Math.random() * 0.4,
        gravity: 8.5,
        scaleDecay: true,
      });
    }
  }

  spawnCoinTrail(origin: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
    mesh.scale.setScalar(0.65);
    mesh.position.set(
      origin.x + (Math.random() - 0.5) * 0.35,
      0.35 + Math.random() * 0.25,
      origin.z + (Math.random() - 0.5) * 0.35,
    );
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(0, 0.8 + Math.random() * 0.5, 0),
      rotVel: new THREE.Vector3(3, 8, 2),
      age: 0,
      maxAge: 0.65,
      gravity: 1.5,
      scaleDecay: true,
    });
  }

  spawnDizzyStars(origin: THREE.Vector3, count = 5): void {
    const center = origin.clone();
    center.y += 1.95;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.starGeo, this.starMat);
      const orbitAngle = (i / count) * Math.PI * 2;
      const orbitRadius = 0.44;
      mesh.position.set(
        center.x + Math.cos(orbitAngle) * orbitRadius,
        center.y,
        center.z + Math.sin(orbitAngle) * orbitRadius,
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(0, 0.15, 0),
        rotVel: new THREE.Vector3(0, 6, 0),
        age: 0,
        maxAge: 1.8,
        gravity: 0,
        scaleDecay: true,
        orbitCenter: center,
        orbitAngle,
        orbitRadius,
        orbitSpeed: 4.5,
      });
    }
  }

  spawnHeartStarBurst(origin: THREE.Vector3, count = 14): void {
    for (let i = 0; i < count; i++) {
      const isPink = i % 2 === 0;
      const mat = isPink
        ? this.confettiMats[0]!
        : this.starMat;
      const mesh = new THREE.Mesh(this.starGeo, mat);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.5,
        origin.y + 0.7 + Math.random() * 0.3,
        origin.z + (Math.random() - 0.5) * 0.5,
      );
      mesh.scale.setScalar(1.25);
      this.group.add(mesh);
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 0.8 + Math.random() * 1.4;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * speed, 2.2 + Math.random() * 1.6, Math.sin(angle) * speed),
        rotVel: new THREE.Vector3(2, 6, 3),
        age: 0,
        maxAge: 1.15 + Math.random() * 0.35,
        gravity: 2.2,
        scaleDecay: true,
      });
    }
    this.spawnRing(origin, PALETTE.neonMagenta, 2.6, 0.7);
  }

  spawnEmoteBurst(origin: THREE.Vector3, emoteId: string): void {
    const def = EMOTES.find((e) => e.id === emoteId);
    const cat = def?.category ?? 'reacao';
    if (emoteId === 'vai-que-e-tua' || cat === 'celebracao') {
      this.spawnConfetti(origin, 22);
      this.spawnCoinBurst(origin, 8);
    } else if (emoteId === 'cade-dinheiro') {
      this.spawnCoinBurst(origin, 10);
      this.spawnRing(origin, PALETTE.gold, 2.8, 0.65);
    } else if (cat === 'derrota' || emoteId === 'ai-meu-deus') {
      this.spawnDizzyStars(origin, 5);
    } else if (emoteId === 'e-mentira') {
      this.spawnRing(origin, PALETTE.neonMagenta, 3.0, 0.7);
    } else if (emoteId === 'fala-dono') {
      this.spawnRing(origin, PALETTE.neonCyan, 3.2, 0.75);
    } else {
      this.spawnRing(origin, PALETTE.neonCyan, 2.4, 0.6);
    }
  }

  spawnExplosion(origin: THREE.Vector3, count = 28): void {
    const colors = [PALETTE.alertRed, '#FF6B2B', PALETTE.gold, '#3F3F46'];
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colors[i % colors.length],
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(this.smokeGeo, mat);
      mesh.position.set(
        origin.x + (Math.random() - 0.5) * 0.9,
        origin.y + 1.2 + Math.random() * 1.2,
        origin.z + (Math.random() - 0.5) * 0.9,
      );
      this.group.add(mesh);
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.0 + Math.random() * 4.5;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          2.2 + Math.random() * 4.5,
          Math.sin(angle) * speed,
        ),
        rotVel: new THREE.Vector3(4, 4, 4),
        age: 0,
        maxAge: 0.95 + Math.random() * 0.5,
        gravity: 3.2,
        scaleDecay: true,
      });
    }
    this.spawnRing(origin, PALETTE.alertRed, 5.5, 0.7);
    this.addShake(0.28, 0.45);
  }

  spawnAllInRing(origin: THREE.Vector3): void {
    this.spawnRing(origin, PALETTE.neonMagenta, 4.2, 0.85);
    this.spawnConfetti(origin, 24);
    this.addShake(0.18, 0.35);
  }

  spawnRing(origin: THREE.Vector3, colorHex: string, maxScale: number, maxAge: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(origin.x, 0.06, origin.z);
    this.group.add(mesh);
    this.rings.push({ mesh, age: 0, maxAge, maxScale });
  }

  update(dt: number): void {
    if (this.shakeTimer < this.shakeDuration) {
      this.shakeTimer += dt;
      if (this.shakeTimer >= this.shakeDuration) {
        this.shakeIntensity = 0;
        this.shakeDuration = 0;
      }
    }

    if (this.walkMarker.visible) {
      this.walkMarkerAge += dt;
      const mat = this.walkMarker.material as THREE.MeshBasicMaterial;
      const pulse = 1 + Math.sin(this.walkMarkerAge * 8) * 0.14;
      this.walkMarker.scale.setScalar(pulse);
      mat.opacity = Math.max(0, 0.85 - this.walkMarkerAge * 0.45);
      if (mat.opacity <= 0.02) {
        this.walkMarker.visible = false;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.group.remove(p.mesh);
        const mat = p.mesh.material as THREE.Material;
        if (
          !this.confettiMats.includes(mat as THREE.MeshBasicMaterial) &&
          mat !== this.coinMat &&
          mat !== this.starMat
        ) {
          mat.dispose();
        }
        this.particles.splice(i, 1);
        continue;
      }

      if (p.orbitCenter && p.orbitAngle !== undefined && p.orbitRadius !== undefined && p.orbitSpeed !== undefined) {
        p.orbitAngle += p.orbitSpeed * dt;
        p.orbitCenter.y += p.vel.y * dt;
        p.mesh.position.set(
          p.orbitCenter.x + Math.cos(p.orbitAngle) * p.orbitRadius,
          p.orbitCenter.y,
          p.orbitCenter.z + Math.sin(p.orbitAngle) * p.orbitRadius,
        );
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.05) {
          p.mesh.position.y = 0.05;
          p.vel.y *= -0.35;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
      }

      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;

      if (p.scaleDecay) {
        const s = Math.max(0.05, 1 - p.age / p.maxAge);
        p.mesh.scale.setScalar(s);
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        this.group.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const scale = 1 + t * (r.maxScale - 1);
      r.mesh.scale.setScalar(scale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - t);
    }
  }

  dispose(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      const mat = p.mesh.material as THREE.Material;
      if (
        !this.confettiMats.includes(mat as THREE.MeshBasicMaterial) &&
        mat !== this.coinMat &&
        mat !== this.starMat
      ) {
        mat.dispose();
      }
    }
    this.particles.length = 0;

    for (const r of this.rings) {
      this.group.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;

    this.confettiGeo.dispose();
    this.smokeGeo.dispose();
    this.coinGeo.dispose();
    this.ringGeo.dispose();
    this.starGeo.dispose();
    for (const m of this.confettiMats) m.dispose();
    this.coinMat.dispose();
    this.starMat.dispose();
    this.walkMarker.geometry.dispose();
    (this.walkMarker.material as THREE.Material).dispose();
  }
}
