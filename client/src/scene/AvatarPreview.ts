import * as THREE from 'three';
import { PALETTE, type AvatarConfig } from '@cassino/shared';
import { buildAvatar, type AvatarRig } from './AvatarBuilder.js';

export class AvatarPreview {
  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly pedestalGroup = new THREE.Group();
  private readonly neonRingOuter: THREE.Mesh;
  private readonly resizeObserver: ResizeObserver;

  private avatarRig: AvatarRig | null = null;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private manualYaw = 0.2;
  private isDragging = false;
  private lastPointerX = 0;
  private disposed = false;

  private previewEmoteId: string | null = null;
  private previewEmoteUntil = 0;

  private readonly onPointerDown = (e: PointerEvent) => {
    this.isDragging = true;
    this.lastPointerX = e.clientX;
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastPointerX;
    this.lastPointerX = e.clientX;
    this.manualYaw += dx * 0.012;
  };

  private readonly onPointerUp = () => {
    this.isDragging = false;
  };

  constructor(container: HTMLElement, initialConfig: AvatarConfig) {
    this.container = container;

    const w = Math.max(container.clientWidth, 240);
    const h = Math.max(container.clientHeight, 240);

    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 30);
    this.camera.position.set(0, 1.4, 3.65);
    this.camera.lookAt(0, 0.96, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    // Bright 3-point neon studio lighting
    const hemi = new THREE.HemisphereLight('#F3E8FF', '#4C1D95', 1.85);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight('#DDD6FE', 0.65);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight('#FFF8E7', 1.8);
    keyLight.position.set(2.4, 4.2, 3.5);
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#E9D5FF', 0.85);
    fillLight.position.set(-2.5, 2.2, 2.8);
    this.scene.add(fillLight);

    const rimMagenta = new THREE.PointLight(PALETTE.neonMagenta, 12, 10, 1);
    rimMagenta.position.set(-2.2, 2.1, -1.6);
    this.scene.add(rimMagenta);

    const rimCyan = new THREE.PointLight(PALETTE.neonCyan, 12, 10, 1);
    rimCyan.position.set(2.2, 1.7, -1.2);
    this.scene.add(rimCyan);

    // Glowing Neon Rotating Turntable Pedestal
    const baseDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 1.0, 0.14, 28),
      new THREE.MeshStandardMaterial({
        color: '#341354',
        emissive: '#4C1D95',
        emissiveIntensity: 0.35,
        metalness: 0.4,
        roughness: 0.25,
      }),
    );
    baseDisk.position.y = -0.07;
    this.pedestalGroup.add(baseDisk);

    this.neonRingOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.036, 8, 32),
      new THREE.MeshBasicMaterial({ color: PALETTE.neonMagenta }),
    );
    this.neonRingOuter.rotation.x = Math.PI / 2;
    this.neonRingOuter.position.y = 0.005;
    this.pedestalGroup.add(this.neonRingOuter);

    const neonRingInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.65, 0.022, 6, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.neonCyan }),
    );
    neonRingInner.rotation.x = Math.PI / 2;
    neonRingInner.position.y = 0.008;
    this.pedestalGroup.add(neonRingInner);

    this.scene.add(this.pedestalGroup);

    this.updateConfig(initialConfig);

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  updateConfig(config: AvatarConfig): void {
    if (this.disposed) return;
    if (this.avatarRig) {
      this.scene.remove(this.avatarRig.root);
      this.avatarRig.dispose();
      this.avatarRig = null;
    }
    this.avatarRig = buildAvatar(config);
    this.avatarRig.root.rotation.y = this.manualYaw;
    this.scene.add(this.avatarRig.root);
  }

  playEmotePreview(emoteId: string): void {
    if (this.disposed) return;
    this.previewEmoteId = emoteId;
    this.previewEmoteUntil = performance.now() + 2600;
  }

  resize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.previewEmoteId && now >= this.previewEmoteUntil) {
      this.previewEmoteId = null;
    }

    if (this.avatarRig) {
      if (!this.isDragging && !this.previewEmoteId) {
        this.manualYaw += dt * 0.48;
      } else if (this.previewEmoteId && !this.isDragging) {
        this.manualYaw = THREE.MathUtils.lerp(this.manualYaw, Math.sin(this.elapsed * 2) * 0.16, Math.min(1, dt * 6));
      }
      this.avatarRig.root.rotation.y = this.manualYaw;
      this.avatarRig.updateAnimation(
        dt,
        this.elapsed,
        this.previewEmoteId ? 'emote' : 'idle',
        false,
        this.previewEmoteId,
      );
    }

    this.pedestalGroup.rotation.y += dt * 0.55;
    this.neonRingOuter.scale.setScalar(1 + Math.sin(this.elapsed * 3.5) * 0.02);

    // Slow studio dolly keeps the showcase feeling alive.
    this.camera.position.y = 1.4 + Math.sin(this.elapsed * 0.75) * 0.045;
    this.camera.lookAt(0, 0.96, 0);

    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    if (this.avatarRig) {
      this.scene.remove(this.avatarRig.root);
      this.avatarRig.dispose();
      this.avatarRig = null;
    }

    this.pedestalGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
