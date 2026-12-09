import * as THREE from 'three';
import { BODY_SIZE_SCALES, PALETTE, type AvatarConfig } from '@cassino/shared';
import { buildAvatar, type AvatarRig } from './AvatarBuilder.js';

export type PortraitMood = 'idle' | 'win' | 'lose';

/**
 * Tiny shared 3D portrait of the local player used inside the minigame panels.
 *
 * There is exactly one WebGL renderer for the whole app (the canvas is moved
 * between panels), so opening a game never leaks a GL context.
 */
export class AvatarPortrait {
  private static instance: AvatarPortrait | null = null;

  static shared(): AvatarPortrait {
    if (!AvatarPortrait.instance) {
      AvatarPortrait.instance = new AvatarPortrait();
    }
    return AvatarPortrait.instance;
  }

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement;
  private readonly pivot = new THREE.Group();

  private rig: AvatarRig | null = null;
  private rigKey = '';
  private host: HTMLElement | null = null;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private mood: PortraitMood = 'idle';
  private moodUntil = 0;

  private constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.32;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'eg-portrait-canvas';
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
    this.camera.position.set(0, 1.62, 2.35);
    this.camera.lookAt(0, 1.32, 0);

    this.scene.add(new THREE.HemisphereLight('#F3E8FF', '#4C1D95', 1.7));
    this.scene.add(new THREE.AmbientLight('#DDD6FE', 0.5));

    const key = new THREE.DirectionalLight('#FFF8E7', 1.9);
    key.position.set(1.6, 3.2, 2.6);
    this.scene.add(key);

    const rimMagenta = new THREE.PointLight(PALETTE.neonMagenta, 6, 8, 1.4);
    rimMagenta.position.set(-1.4, 1.7, -1.2);
    this.scene.add(rimMagenta);

    const rimCyan = new THREE.PointLight(PALETTE.neonCyan, 6, 8, 1.4);
    rimCyan.position.set(1.4, 1.3, -1);
    this.scene.add(rimCyan);

    this.scene.add(this.pivot);
  }

  /** Move the portrait canvas into a panel slot and start rendering there. */
  attach(host: HTMLElement): void {
    if (this.host === host) {
      this.startLoop();
      return;
    }
    if (this.canvas.parentElement && this.canvas.parentElement !== host) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.host = host;
    host.appendChild(this.canvas);
    this.resize();
    this.startLoop();
  }

  detach(): void {
    this.stopLoop();
    if (this.canvas.parentElement) {
      this.canvas.parentElement.removeChild(this.canvas);
    }
    this.host = null;
  }

  setAvatar(config: AvatarConfig): void {
    const key = JSON.stringify(config);
    if (key === this.rigKey && this.rig) return;
    this.rigKey = key;

    if (this.rig) {
      this.pivot.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildAvatar(config);
    this.pivot.add(this.rig.root);

    const baseScale = BODY_SIZE_SCALES[config.bodySize]?.height ?? 1;
    const hScale = config.heightScale ?? 1;
    const headShift = ((config.headScale ?? 1) - 1) * 0.25;
    this.camera.lookAt(0, 1.32 * baseScale * hScale + headShift, 0);
  }

  react(mood: PortraitMood): void {
    this.mood = mood;
    this.moodUntil = performance.now() + (mood === 'idle' ? 0 : 1700);
  }

  private resize(): void {
    if (!this.host) return;
    const w = Math.max(1, this.host.clientWidth || 56);
    const h = Math.max(1, this.host.clientHeight || 56);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private startLoop(): void {
    if (this.rafId) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  private tick = (): void => {
    if (!this.host) {
      this.rafId = 0;
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (this.mood !== 'idle' && now > this.moodUntil) {
      this.mood = 'idle';
    }

    if (this.rig) {
      // Gentle three-quarter turn so the face stays readable in a small avatar.
      this.pivot.rotation.y = Math.sin(this.elapsed * 0.7) * 0.22;
      this.rig.updateAnimation(
        dt,
        this.elapsed,
        this.mood === 'win' ? 'win' : this.mood === 'lose' ? 'lose' : 'idle',
        false,
        null,
      );
    }

    this.renderer.render(this.scene, this.camera);
  };
}
