import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  ALL_GAME_IDS,
  BODY_SIZE_SCALES,
  EMOTES,
  HALL_BOUNDS,
  PALETTE,
  TABLE_POSITIONS,
  type AvatarConfig,
  type GameTableId,
  type MapZoneId,
  type PlayerAnimState,
  type PlayerState,
  type PlayerTransform,
  type RoomState,
} from '@cassino/shared';
import {
  buildAvatar,
  buildFirstPersonHands,
  type AvatarRig,
  type FirstPersonHandsRig,
} from './AvatarBuilder.js';
import { EffectsManager } from './EffectsManager.js';
import { buildHall, type HallBuildResult, type WorldCollider } from './HallBuilder.js';
import { NpcManager } from './NpcManager.js';
import { loadGraphicsQuality, type GraphicsQuality } from './graphics.js';

export interface CasinoWorldCallbacks {
  onMove: (transform: PlayerTransform) => void;
  onInteractTable: (tableId: GameTableId) => void;
  onNearbyTableChange?: (tableId: GameTableId | null) => void;
  onInteractMirror?: () => void;
  onNearbyMirrorChange?: (near: boolean) => void;
  onNearbyNpcChange?: (npcId: string | null) => void;
  onInteractNpc?: (npcId: string) => void;
  onNearbyPlayerChange?: (playerId: string | null) => void;
  onInteractPlayer?: (playerId: string) => void;
  onNearDanceFloorChange?: (near: boolean) => void;
  onNearbyJukeboxChange?: (near: boolean) => void;
  onInteractJukebox?: () => void;
}

export type CameraMode = 'first-person' | 'third-person';

interface PlayerEntity {
  id: string;
  state: PlayerState;
  rig: AvatarRig;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  rotY: number;
  targetRotY: number;
  anim: PlayerAnimState;
  localEmoteId: string | null;
  localEmoteExpiresAt: number;
  localAnimOverride: PlayerAnimState | null;
  localAnimExpiresAt: number;
  caloteCone: THREE.Mesh | null;
  labelEl: HTMLDivElement;
  nameEl: HTMLDivElement;
  titleEl: HTMLDivElement;
  bubbleEl: HTMLDivElement;
  coinTrailAccum: number;
}

const MOVE_SPEED = 8.2;
const MOVE_SEND_INTERVAL_MS = 55;
const FP_EYE_HEIGHT = 1.58;
const JUMP_SPEED = 8.6;
const GRAVITY = 24;
const CENTER_NDC = new THREE.Vector2(0, 0);

function shortestAngleLerp(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

function getDistanceToGameZone(x: number, z: number, tableId: GameTableId): { dist: number; nearestX: number; nearestZ: number } {
  const def = TABLE_POSITIONS[tableId];
  if (def.stations && def.stations.length > 0) {
    let bestDist = Infinity;
    let nearestX = def.x;
    let nearestZ = def.z;
    for (const st of def.stations) {
      const d = Math.hypot(x - st.x, z - st.z);
      if (d < bestDist) {
        bestDist = d;
        nearestX = st.x;
        nearestZ = st.z;
      }
    }
    return { dist: bestDist, nearestX, nearestZ };
  }
  return {
    dist: Math.hypot(x - def.x, z - def.z),
    nearestX: def.x,
    nearestZ: def.z,
  };
}

export class CasinoWorld {
  private readonly container: HTMLElement;
  private readonly callbacks: CasinoWorldCallbacks;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly hall: HallBuildResult;
  private readonly effects: EffectsManager;
  private readonly npcs: NpcManager;
  private readonly overlayEl: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;

  private readonly players = new Map<string, PlayerEntity>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly projVec = new THREE.Vector3();

  private room: RoomState | null = null;
  private localPlayerId: string | null = null;
  private localPos = new THREE.Vector3(0, 0, 5.2);
  private localRotY = Math.PI;
  private localY = 0;
  private verticalVelocity = 0;
  private localAnim: PlayerAnimState = 'idle';
  private localInitialized = false;
  private localSeatedTable: GameTableId | null = null;

  private fpHands: FirstPersonHandsRig | null = null;
  private fpHandsConfigKey = '';

  private walkTarget: THREE.Vector3 | null = null;
  private pendingInteractTable: GameTableId | null = null;
  private nearbyTable: GameTableId | null = null;
  private nearbyMirror = false;
  private nearbyJukebox = false;
  private nearbyNpc: string | null = null;
  private nearbyPlayer: string | null = null;
  private nearDanceFloor = false;
  private useBloom = true;
  private podiumConfettiTimer = 0;
  private focusedTable: GameTableId | null = null;
  private allInFocusPos: THREE.Vector3 | null = null;
  private allInFocusTimer = 0;

  // Camera state (First-Person by default)
  private cameraMode: CameraMode = 'first-person';
  private cameraYaw = 0;
  private fpPitch = -0.04;
  private tpPitch = 0.56;
  private tpDistance = 8.8;
  private currentLookAt = new THREE.Vector3(0, 1.2, 0);
  private walkBobPhase = 0;

  // Input state
  private readonly pressedKeys = new Set<string>();
  private isPointerDown = false;
  private isDraggingLook = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };
  private lastMoveSentAt = 0;
  private wasMovingLastFrame = false;

  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: CasinoWorldCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
    }

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);

    // Bright, luminous Boteco Vegas backdrop & warm atmospheric depth
    this.scene.background = new THREE.Color('#1D0F38');
    this.scene.fog = new THREE.FogExp2('#1D0F38', 0.0075);

    this.camera = new THREE.PerspectiveCamera(68, w / h, 0.08, 180);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.22;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    container.appendChild(this.renderer.domElement);

    // Cinematic neon glow: subtle bloom turns every neon tube and sign into real light.
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.58, 0.62, 0.82);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.composer.setSize(w, h);

    this.overlayEl = document.createElement('div');
    this.overlayEl.style.position = 'absolute';
    this.overlayEl.style.inset = '0';
    this.overlayEl.style.pointerEvents = 'none';
    this.overlayEl.style.overflow = 'hidden';
    this.overlayEl.style.zIndex = '5';
    container.appendChild(this.overlayEl);

    this.hall = buildHall(this.scene);
    this.effects = new EffectsManager(this.scene);
    this.npcs = new NpcManager(this.scene, this.overlayEl, this.effects);

    this.bindEvents();
    this.setGraphicsQuality(loadGraphicsQuality());
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);

    this.animate();
  }

  private isTypingInUi(): boolean {
    const active = document.activeElement;
    return Boolean(
      active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          (active as HTMLElement).isContentEditable),
    );
  }

  private exitPointerLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore browser/headless pointer lock errors
    }
  }

  private tryRequestPointerLock(): void {
    try {
      const fn = this.renderer.domElement.requestPointerLock;
      if (typeof fn === 'function') {
        const res = fn.call(this.renderer.domElement) as unknown;
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {});
        }
      }
    } catch {
      // Fallback drag look remains active
    }
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    if (this.isTypingInUi()) return;

    const key = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      this.pressedKeys.add(key);
      if (!this.localSeatedTable && !this.focusedTable) {
        this.walkTarget = null;
        this.pendingInteractTable = null;
        this.effects.hideWalkTarget();
      }
    } else if ((e.code === 'Space' || key === ' ' || key === 'spacebar') && !e.repeat) {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'BUTTON') return;
      if (this.localInitialized && !this.localSeatedTable && !this.focusedTable && this.localY <= 0.001) {
        e.preventDefault();
        this.verticalVelocity = JUMP_SPEED;
        this.localY = 0.001;
      }
    } else if (key === 'e' && !e.repeat) {
      if (!this.localSeatedTable && !this.focusedTable && this.room?.phase !== 'finished') {
        if (this.nearbyPlayer && this.callbacks.onInteractPlayer) {
          this.exitPointerLock();
          this.callbacks.onInteractPlayer(this.nearbyPlayer);
        } else if (this.nearbyNpc && this.callbacks.onInteractNpc) {
          this.exitPointerLock();
          this.callbacks.onInteractNpc(this.nearbyNpc);
        } else if (this.nearbyMirror && this.callbacks.onInteractMirror) {
          this.exitPointerLock();
          this.callbacks.onInteractMirror();
        } else if (this.nearbyJukebox && this.callbacks.onInteractJukebox) {
          this.exitPointerLock();
          this.callbacks.onInteractJukebox();
        } else if (this.nearbyTable) {
          this.exitPointerLock();
          this.callbacks.onInteractTable(this.nearbyTable);
        }
      }
    } else if (key === 'v' && !e.repeat) {
      this.setCameraMode(this.cameraMode === 'first-person' ? 'third-person' : 'first-person');
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.pressedKeys.delete(e.key.toLowerCase());
  };

  private readonly onBlur = () => {
    this.pressedKeys.clear();
    this.isPointerDown = false;
    this.isDraggingLook = false;
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (e.target !== this.renderer.domElement) return;
    this.isPointerDown = true;
    this.isDraggingLook = false;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointerPos = { x: e.clientX, y: e.clientY };
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (document.pointerLockElement === this.renderer.domElement) {
      if (this.localSeatedTable || this.focusedTable) return;
      this.cameraYaw -= e.movementX * 0.0024;
      if (this.cameraMode === 'first-person') {
        this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - e.movementY * 0.0022, -0.68, 0.72);
      } else {
        this.tpPitch = THREE.MathUtils.clamp(this.tpPitch + e.movementY * 0.004, 0.25, 1.24);
      }
      return;
    }

    if (!this.isPointerDown) return;
    const dx = e.clientX - this.lastPointerPos.x;
    const dy = e.clientY - this.lastPointerPos.y;
    this.lastPointerPos = { x: e.clientX, y: e.clientY };

    const totalDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (totalDist > 5 || e.buttons === 2) {
      this.isDraggingLook = true;
    }

    if (this.isDraggingLook) {
      this.cameraYaw -= dx * 0.0055;
      if (this.cameraMode === 'first-person') {
        this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * 0.0045, -0.68, 0.72);
      } else {
        this.tpPitch = THREE.MathUtils.clamp(this.tpPitch + dy * 0.0055, 0.25, 1.24);
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    const wasPointerDown = this.isPointerDown;
    const wasDraggingLook = this.isDraggingLook;
    this.isPointerDown = false;
    this.isDraggingLook = false;

    if (
      !wasPointerDown ||
      wasDraggingLook ||
      e.button !== 0 ||
      this.localSeatedTable ||
      this.focusedTable ||
      e.target !== this.renderer.domElement
    ) {
      return;
    }

    if (document.pointerLockElement === this.renderer.domElement) {
      if (this.nearbyPlayer && this.callbacks.onInteractPlayer) {
        this.exitPointerLock();
        this.callbacks.onInteractPlayer(this.nearbyPlayer);
      } else if (this.nearbyNpc && this.callbacks.onInteractNpc) {
        this.exitPointerLock();
        this.callbacks.onInteractNpc(this.nearbyNpc);
      } else if (this.nearbyMirror && this.callbacks.onInteractMirror) {
        this.exitPointerLock();
        this.callbacks.onInteractMirror();
      } else if (this.nearbyJukebox && this.callbacks.onInteractJukebox) {
        this.exitPointerLock();
        this.callbacks.onInteractJukebox();
      } else if (this.nearbyTable) {
        this.exitPointerLock();
        this.callbacks.onInteractTable(this.nearbyTable);
      }
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    if (this.callbacks.onInteractPlayer) {
      for (const [pid, entity] of this.players.entries()) {
        if (pid === this.localPlayerId) continue;
        const hits = this.raycaster.intersectObject(entity.rig.root, true);
        if (hits.length > 0 && Math.hypot(entity.pos.x - this.localPos.x, entity.pos.z - this.localPos.z) <= 5.2) {
          this.callbacks.onInteractPlayer(pid);
          return;
        }
      }
    }

    if (this.callbacks.onInteractNpc) {
      for (const { npcId, targets } of this.npcs.getClickTargets()) {
        const hits = this.raycaster.intersectObjects(targets, true);
        if (hits.length > 0 && this.npcs.getDistanceToNpc(npcId, this.localPos.x, this.localPos.z) <= 5.2) {
          this.callbacks.onInteractNpc(npcId);
          return;
        }
      }
    }

    const mirrorHits = this.raycaster.intersectObjects(this.hall.mirrorClickTargets, true);
    if (mirrorHits.length > 0 && this.callbacks.onInteractMirror) {
      const mDef = TABLE_POSITIONS.mirror;
      const d = Math.hypot(this.localPos.x - mDef.x, this.localPos.z - mDef.z);
      if (d <= mDef.interactRadius + 2.2) {
        this.callbacks.onInteractMirror();
        return;
      }
    }

    const jukeHits = this.raycaster.intersectObjects(this.hall.jukeboxClickTargets, true);
    if (jukeHits.length > 0 && this.callbacks.onInteractJukebox) {
      const jp = this.hall.jukeboxWorldPos;
      if (Math.hypot(this.localPos.x - jp.x, this.localPos.z - jp.z) <= 5.5) {
        this.callbacks.onInteractJukebox();
        return;
      }
    }

    for (const tableId of ALL_GAME_IDS) {
      const targets = this.hall.tableClickTargets.get(tableId);
      if (!targets) continue;
      const hits = this.raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const def = TABLE_POSITIONS[tableId];
        const nearest = getDistanceToGameZone(this.localPos.x, this.localPos.z, tableId);
        if (nearest.dist <= def.interactRadius + 2.2) {
          this.callbacks.onInteractTable(tableId);
          return;
        }
        if (this.cameraMode === 'third-person') {
          const dirX = this.localPos.x - nearest.nearestX;
          const dirZ = this.localPos.z - nearest.nearestZ;
          const len = Math.max(0.01, Math.hypot(dirX, dirZ));
          const stopDist = 2.4;
          this.walkTarget = new THREE.Vector3(
            nearest.nearestX + (dirX / len) * stopDist,
            0,
            nearest.nearestZ + (dirZ / len) * stopDist,
          );
          this.pendingInteractTable = tableId;
          this.effects.showWalkTarget(this.walkTarget.x, this.walkTarget.z);
          return;
        }
      }
    }

    if (this.cameraMode === 'first-person') {
      this.tryRequestPointerLock();
      return;
    }

    const floorHits = this.raycaster.intersectObject(this.hall.floorMesh, false);
    if (floorHits.length > 0) {
      const pt = floorHits[0].point;
      const clamped = this.clampAndCollide(pt.x, pt.z);
      this.walkTarget = new THREE.Vector3(clamped.x, 0, clamped.z);
      this.pendingInteractTable = null;
      this.effects.showWalkTarget(clamped.x, clamped.z);
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.cameraMode === 'third-person') {
      this.tpDistance = THREE.MathUtils.clamp(this.tpDistance + e.deltaY * 0.01, 4.5, 13.5);
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
  }

  private ensureFirstPersonHands(config: AvatarConfig): void {
    const key = JSON.stringify(config);
    if (this.fpHands && this.fpHandsConfigKey === key) return;
    if (this.fpHands) {
      this.camera.remove(this.fpHands.root);
      this.fpHands.dispose();
      this.fpHands = null;
    }
    this.fpHands = buildFirstPersonHands(config);
    this.fpHandsConfigKey = key;
    this.camera.add(this.fpHands.root);
  }

  syncRoom(room: RoomState, localPlayerId: string): void {
    if (this.disposed) return;
    this.room = room;
    this.localPlayerId = localPlayerId;

    const activeIds = new Set(Object.keys(room.players));
    for (const [id, entity] of this.players.entries()) {
      if (!activeIds.has(id)) {
        this.removePlayerEntity(entity);
        this.players.delete(id);
      }
    }

    for (const player of Object.values(room.players)) {
      let entity = this.players.get(player.id);
      const nextKey = JSON.stringify(player.avatar);
      const needsRebuild =
        !entity ||
        entity.rig.configKey !== nextKey ||
        entity.rig.hasBrokeHat !== player.hasBrokeHat ||
        entity.rig.isCaloteiro !== player.isCaloteiro;

      if (needsRebuild) {
        if (entity) {
          const prevPos = entity.pos.clone();
          const prevRotY = entity.rotY;
          const prevLocalEmote = entity.localEmoteId;
          const prevLocalEmoteExp = entity.localEmoteExpiresAt;
          this.removePlayerEntity(entity);
          entity = this.createPlayerEntity(player);
          entity.pos.copy(prevPos);
          entity.rotY = prevRotY;
          entity.localEmoteId = prevLocalEmote;
          entity.localEmoteExpiresAt = prevLocalEmoteExp;
          entity.rig.root.position.copy(prevPos);
          entity.rig.root.rotation.y = prevRotY;
        } else {
          entity = this.createPlayerEntity(player);
        }
        this.players.set(player.id, entity);
      } else if (entity) {
        entity.state = player;
      }

      if (!entity) continue;

      if (player.id === localPlayerId) {
        this.ensureFirstPersonHands(player.avatar);

        const wasSeated = this.localSeatedTable;
        this.localSeatedTable = player.seatedTable;
        if (!this.localInitialized) {
          this.localPos.set(player.transform.x, 0, player.transform.z);
          this.localRotY = player.transform.rotY;
          this.cameraYaw = (player.transform.rotY + Math.PI) % (Math.PI * 2);
          this.localAnim = player.transform.anim;
          this.localInitialized = true;
        } else if (player.seatedTable !== null) {
          this.localPos.set(player.transform.x, 0, player.transform.z);
          this.localRotY = player.transform.rotY;
          this.localAnim = 'sit';
          this.walkTarget = null;
          this.pendingInteractTable = null;
          this.effects.hideWalkTarget();
        } else if (wasSeated !== null && player.seatedTable === null) {
          this.localPos.set(player.transform.x, 0, player.transform.z);
          this.localRotY = player.transform.rotY;
          this.localAnim = 'idle';
        }
        entity.targetPos.copy(this.localPos);
        entity.targetRotY = this.localRotY;
      } else {
        entity.targetPos.set(player.transform.x, 0, player.transform.z);
        entity.targetRotY = player.transform.rotY;
        entity.anim = player.seatedTable ? 'sit' : player.transform.anim;
      }

      this.updatePlayerOverlayText(entity);
    }
  }

  private createPlayerEntity(player: PlayerState): PlayerEntity {
    const rig = buildAvatar(player.avatar, {
      hasBrokeHat: player.hasBrokeHat,
      isCaloteiro: player.isCaloteiro,
    });
    rig.root.position.set(player.transform.x, 0, player.transform.z);
    rig.root.rotation.y = player.transform.rotY;
    this.scene.add(rig.root);

    let caloteCone: THREE.Mesh | null = null;
    if (player.isCaloteiro) {
      caloteCone = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 4.4, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: PALETTE.alertRed,
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      caloteCone.position.y = 2.2;
      rig.root.add(caloteCone);
    }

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
    bubbleEl.style.padding = '4px 10px';
    bubbleEl.style.borderRadius = '999px';
    bubbleEl.style.background = '#140B24';
    bubbleEl.style.border = `2px solid ${PALETTE.neonCyan}`;
    bubbleEl.style.boxShadow = '2px 2px 0 #000';
    bubbleEl.style.color = PALETTE.cream;
    bubbleEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    bubbleEl.style.fontSize = '12px';
    bubbleEl.style.fontWeight = '800';
    bubbleEl.style.marginBottom = '3px';
    labelEl.appendChild(bubbleEl);

    const nameEl = document.createElement('div');
    nameEl.style.padding = '2px 8px';
    nameEl.style.borderRadius = '6px';
    nameEl.style.background = 'rgba(20, 11, 36, 0.88)';
    nameEl.style.border = `2px solid ${player.avatar.color || PALETTE.neonMagenta}`;
    nameEl.style.boxShadow = '2px 2px 0 #000';
    nameEl.style.color = PALETTE.cream;
    nameEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    nameEl.style.fontSize = '12px';
    nameEl.style.fontWeight = '800';
    labelEl.appendChild(nameEl);

    const titleEl = document.createElement('div');
    titleEl.style.padding = '1px 6px';
    titleEl.style.borderRadius = '4px';
    titleEl.style.background = 'rgba(20, 11, 36, 0.8)';
    titleEl.style.fontFamily = '"Plus Jakarta Sans", sans-serif';
    titleEl.style.fontSize = '10px';
    titleEl.style.fontWeight = '700';
    labelEl.appendChild(titleEl);

    this.overlayEl.appendChild(labelEl);

    const entity: PlayerEntity = {
      id: player.id,
      state: player,
      rig,
      pos: new THREE.Vector3(player.transform.x, 0, player.transform.z),
      targetPos: new THREE.Vector3(player.transform.x, 0, player.transform.z),
      rotY: player.transform.rotY,
      targetRotY: player.transform.rotY,
      anim: player.transform.anim,
      localEmoteId: null,
      localEmoteExpiresAt: 0,
      localAnimOverride: null,
      localAnimExpiresAt: 0,
      caloteCone,
      labelEl,
      nameEl,
      titleEl,
      bubbleEl,
      coinTrailAccum: 0,
    };

    this.updatePlayerOverlayText(entity);
    return entity;
  }

  private updatePlayerOverlayText(entity: PlayerEntity): void {
    const p = entity.state;
    const prefix = p.isHost ? '👑 ' : '';
    const suffix = !p.connected ? ' (reconectando...)' : '';
    entity.nameEl.textContent = `${prefix}${p.name}${suffix}`;
    entity.nameEl.style.opacity = p.connected ? '1' : '0.6';
    entity.nameEl.style.borderColor = p.isCaloteiro
      ? PALETTE.alertRed
      : p.avatar.color || PALETTE.neonMagenta;

    entity.titleEl.textContent = p.title;
    if (p.isCaloteiro) {
      entity.titleEl.style.color = PALETTE.alertRed;
    } else if (p.hasBrokeHat) {
      entity.titleEl.style.color = PALETTE.gold;
    } else {
      entity.titleEl.style.color = '#D8B4FE';
    }
  }

  private removePlayerEntity(entity: PlayerEntity): void {
    this.scene.remove(entity.rig.root);
    entity.rig.dispose();
    if (entity.labelEl.parentElement === this.overlayEl) {
      this.overlayEl.removeChild(entity.labelEl);
    }
  }

  setCameraMode(mode: CameraMode): void {
    if (this.disposed) return;
    this.cameraMode = mode;
    if (mode === 'third-person') {
      this.exitPointerLock();
    }
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  triggerChalkAnimation(): void {
    if (this.disposed) return;
    this.fpHands?.triggerChalk();
  }

  triggerNpcReaction(npcId: string, emoteId: string, bubbleText?: string): void {
    if (this.disposed) return;
    this.npcs.triggerReaction(npcId, emoteId, bubbleText);
  }

  teleportToZone(zoneId: MapZoneId): void {
    if (this.disposed) return;
    const def = TABLE_POSITIONS[zoneId];
    if (!def) return;

    this.walkTarget = null;
    this.pendingInteractTable = null;
    this.effects.hideWalkTarget();

    // Stand cleanly outside the zone's stations facing toward the zone center
    const toOriginX = -def.x;
    const toOriginZ = -def.z;
    const len = Math.hypot(toOriginX, toOriginZ);
    const dirX = len > 0.1 ? toOriginX / len : 0;
    const dirZ = len > 0.1 ? toOriginZ / len : 1;
    const offsetDist = def.radius + 1.85;

    const rawX = def.x + dirX * offsetDist;
    const rawZ = def.z + dirZ * offsetDist;
    const safe = this.clampAndCollide(rawX, rawZ);

    this.localPos.set(safe.x, 0, safe.z);
    const lookDx = def.x - safe.x;
    const lookDz = def.z - safe.z;
    this.localRotY = Math.atan2(lookDx, lookDz);
    this.cameraYaw = Math.atan2(-lookDx, -lookDz);
    this.fpPitch = -0.05;
    this.localAnim = 'idle';

    this.callbacks.onMove({
      x: Number(this.localPos.x.toFixed(3)),
      z: Number(this.localPos.z.toFixed(3)),
      rotY: Number(this.localRotY.toFixed(3)),
      anim: 'idle',
    });
  }

  getDebugState(): {
    cameraMode: CameraMode;
    localPos: { x: number; z: number };
    yaw: number;
    activeEmotes: string[];
    playerCount: number;
    gamePodCount: number;
    stationCount: number;
    npcCount: number;
  } {
    const now = Date.now();
    const activeEmotes: string[] = [];
    for (const entity of this.players.values()) {
      if (entity.localEmoteId && now < entity.localEmoteExpiresAt) {
        activeEmotes.push(entity.localEmoteId);
      } else if (entity.state.activeEmote && now < entity.state.activeEmote.expiresAt) {
        activeEmotes.push(entity.state.activeEmote.emoteId);
      }
    }
    return {
      cameraMode: this.cameraMode,
      localPos: {
        x: Number(this.localPos.x.toFixed(2)),
        z: Number(this.localPos.z.toFixed(2)),
      },
      yaw: Number(this.cameraYaw.toFixed(3)),
      activeEmotes,
      playerCount: this.players.size,
      gamePodCount: this.hall.tableClickTargets.size,
      stationCount: this.hall.stationCount,
      npcCount: this.npcs.npcCount,
    };
  }

  triggerAllIn(playerId: string, tableId: GameTableId, suppressCamera: boolean): void {
    if (this.disposed) return;
    const entity = this.players.get(playerId);
    const tablePos = TABLE_POSITIONS[tableId] ?? TABLE_POSITIONS.vault;
    const origin = entity
      ? entity.pos.clone()
      : new THREE.Vector3(tablePos.x, 0, tablePos.z);

    this.effects.spawnAllInRing(origin);
    if (entity) {
      entity.localAnimOverride = 'win';
      entity.localAnimExpiresAt = Date.now() + 1800;
    }

    if (!suppressCamera) {
      this.allInFocusPos = origin.clone();
      this.allInFocusTimer = 2.2;
    }
  }

  triggerEmote(playerId: string, emoteId: string): void {
    if (this.disposed) return;
    const entity = this.players.get(playerId);
    if (!entity) return;
    const dur = emoteId === 'danca-boteco' ? 8000 : 3500;
    entity.localEmoteId = emoteId;
    entity.localEmoteExpiresAt = Date.now() + dur;
    entity.localAnimOverride = 'emote';
    entity.localAnimExpiresAt = Date.now() + dur;

    if (playerId !== this.localPlayerId || this.cameraMode === 'third-person') {
      this.effects.spawnEmoteBurst(entity.pos, emoteId);
    }
  }

  setGraphicsQuality(q: GraphicsQuality): void {
    if (this.disposed) return;
    this.useBloom = q !== 'low';
    this.bloomPass.strength = q === 'high' ? 0.58 : q === 'medium' ? 0.4 : 0;
    this.renderer.shadowMap.enabled = q !== 'low';
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? 1 : q === 'medium' ? Math.min(dpr, 1.4) : Math.min(dpr, 2));
    this.hall.setGraphicsQuality(q);
    this.resize();
  }

  triggerWin(playerId: string, amount: number): void {
    if (this.disposed) return;
    const entity = this.players.get(playerId);
    if (!entity) return;
    const confettiCount = Math.min(55, Math.max(20, Math.round(amount / 35)));
    this.effects.spawnConfetti(entity.pos, confettiCount);
    this.effects.spawnCoinBurst(entity.pos, Math.min(18, Math.max(6, Math.round(amount / 80))));
    entity.localAnimOverride = 'win';
    entity.localAnimExpiresAt = Date.now() + 1700;
  }

  triggerCrashExplosion(): void {
    if (this.disposed) return;
    const rocket = TABLE_POSITIONS.rocket;
    this.hall.triggerRocketCrash();
    this.effects.spawnExplosion(new THREE.Vector3(rocket.x, 0.5, rocket.z), 32);
  }

  triggerCaloteShame(playerId: string): void {
    if (this.disposed) return;
    const entity = this.players.get(playerId);
    if (!entity) return;
    this.effects.spawnRing(entity.pos, PALETTE.alertRed, 4.5, 1.0);
    this.effects.spawnDizzyStars(entity.pos, 5);
    this.effects.addShake(0.16, 0.35);
    entity.localAnimOverride = 'lose';
    entity.localAnimExpiresAt = Date.now() + 2000;
  }

  focusTable(tableId: GameTableId | null): void {
    if (this.disposed) return;
    this.focusedTable = tableId;
    if (tableId) {
      this.exitPointerLock();
      this.walkTarget = null;
      this.pendingInteractTable = null;
      this.effects.hideWalkTarget();
    }
  }

  resize(): void {
    if (this.disposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private clampAndCollide(x: number, z: number): { x: number; z: number } {
    let nx = THREE.MathUtils.clamp(x, HALL_BOUNDS.minX + 0.65, HALL_BOUNDS.maxX - 0.65);
    let nz = THREE.MathUtils.clamp(z, HALL_BOUNDS.minZ + 0.65, HALL_BOUNDS.maxZ - 0.65);

    const playerRadius = 0.42;
    for (const c of this.hall.colliders as WorldCollider[]) {
      const dx = nx - c.x;
      const dz = nz - c.z;
      const minDist = c.radius + playerRadius;
      const distSq = dx * dx + dz * dz;
      if (distSq < minDist * minDist) {
        const dist = Math.max(0.001, Math.sqrt(distSq));
        nx = c.x + (dx / dist) * minDist;
        nz = c.z + (dz / dist) * minDist;
      }
    }

    nx = THREE.MathUtils.clamp(nx, HALL_BOUNDS.minX + 0.65, HALL_BOUNDS.maxX - 0.65);
    nz = THREE.MathUtils.clamp(nz, HALL_BOUNDS.minZ + 0.65, HALL_BOUNDS.maxZ - 0.65);
    return { x: nx, z: nz };
  }

  private updateProximityAndCrosshair(): void {
    const isNearFloor =
      this.localInitialized &&
      this.localSeatedTable === null &&
      this.room?.phase !== 'finished' &&
      Math.hypot(this.localPos.x, this.localPos.z - 16.2) <= 4.2;
    if (isNearFloor !== this.nearDanceFloor) {
      this.nearDanceFloor = isNearFloor;
      this.callbacks.onNearDanceFloorChange?.(isNearFloor);
    }

    if (
      !this.localInitialized ||
      this.localSeatedTable !== null ||
      this.focusedTable !== null ||
      this.room?.phase === 'finished'
    ) {
      if (this.nearbyTable !== null) {
        this.nearbyTable = null;
        this.callbacks.onNearbyTableChange?.(null);
      }
      if (this.nearbyMirror) {
        this.nearbyMirror = false;
        this.callbacks.onNearbyMirrorChange?.(false);
      }
      if (this.nearbyNpc !== null) {
        this.nearbyNpc = null;
        this.callbacks.onNearbyNpcChange?.(null);
      }
      if (this.nearbyPlayer !== null) {
        this.nearbyPlayer = null;
        this.callbacks.onNearbyPlayerChange?.(null);
      }
      return;
    }

    let aimedPlayer: string | null = null;
    let aimedNpc: string | null = null;
    let aimedTable: GameTableId | null = null;
    let aimedMirror = false;
    let aimedJukebox = false;

    if (this.cameraMode === 'first-person') {
      this.raycaster.setFromCamera(CENTER_NDC, this.camera);

      let bestPlayerDist = Infinity;
      for (const [pid, entity] of this.players.entries()) {
        if (pid === this.localPlayerId) continue;
        const hits = this.raycaster.intersectObject(entity.rig.root, true);
        if (hits.length > 0 && hits[0].distance < bestPlayerDist) {
          if (Math.hypot(entity.pos.x - this.localPos.x, entity.pos.z - this.localPos.z) <= 4.8) {
            bestPlayerDist = hits[0].distance;
            aimedPlayer = pid;
          }
        }
      }

      let bestNpcDist = Infinity;
      if (!aimedPlayer) {
        for (const { npcId, targets } of this.npcs.getClickTargets()) {
          const hits = this.raycaster.intersectObjects(targets, true);
          if (hits.length > 0 && hits[0].distance < bestNpcDist) {
            if (this.npcs.getDistanceToNpc(npcId, this.localPos.x, this.localPos.z) <= 5.0) {
              bestNpcDist = hits[0].distance;
              aimedNpc = npcId;
            }
          }
        }
      }

      if (!aimedPlayer && !aimedNpc) {
        const mirrorHits = this.raycaster.intersectObjects(this.hall.mirrorClickTargets, true);
        if (mirrorHits.length > 0) {
          const mDef = TABLE_POSITIONS.mirror;
          if (Math.hypot(this.localPos.x - mDef.x, this.localPos.z - mDef.z) <= mDef.interactRadius + 2.4) {
            aimedMirror = true;
          }
        }
      }

      if (!aimedPlayer && !aimedNpc && !aimedMirror) {
        const jukeHits = this.raycaster.intersectObjects(this.hall.jukeboxClickTargets, true);
        if (jukeHits.length > 0) {
          const jp = this.hall.jukeboxWorldPos;
          if (Math.hypot(this.localPos.x - jp.x, this.localPos.z - jp.z) <= 5.5) {
            aimedJukebox = true;
          }
        }
      }

      if (!aimedPlayer && !aimedNpc && !aimedMirror && !aimedJukebox) {
        let bestHitDist = Infinity;
        for (const id of ALL_GAME_IDS) {
          const targets = this.hall.tableClickTargets.get(id);
          if (!targets) continue;
          const hits = this.raycaster.intersectObjects(targets, true);
          if (hits.length > 0 && hits[0].distance < bestHitDist) {
            const def = TABLE_POSITIONS[id];
            const nearest = getDistanceToGameZone(this.localPos.x, this.localPos.z, id);
            if (nearest.dist <= def.interactRadius + 2.4) {
              bestHitDist = hits[0].distance;
              aimedTable = id;
            }
          }
        }
      }
    }

    const mDef = TABLE_POSITIONS.mirror;
    const mirrorDist = Math.hypot(this.localPos.x - mDef.x, this.localPos.z - mDef.z);
    const nearMirror = aimedMirror || mirrorDist <= mDef.interactRadius;
    const jp = this.hall.jukeboxWorldPos;
    const nearJukebox = aimedJukebox || Math.hypot(this.localPos.x - jp.x, this.localPos.z - jp.z) <= 3.6;

    let closestTable: GameTableId | null = aimedTable;
    if (!closestTable && !aimedMirror && !aimedJukebox && !aimedNpc) {
      let closestDist = Infinity;
      for (const id of ALL_GAME_IDS) {
        const def = TABLE_POSITIONS[id];
        const nearest = getDistanceToGameZone(this.localPos.x, this.localPos.z, id);
        if (nearest.dist <= def.interactRadius && nearest.dist < closestDist) {
          closestDist = nearest.dist;
          closestTable = id;
        }
      }
    }

    let nearPlayerFallback: string | null = null;
    if (!aimedPlayer && !aimedTable && !aimedMirror && !aimedJukebox && !aimedNpc) {
      let bestDist = 3.2;
      for (const [pid, entity] of this.players.entries()) {
        if (pid === this.localPlayerId) continue;
        const d = Math.hypot(entity.pos.x - this.localPos.x, entity.pos.z - this.localPos.z);
        if (d < bestDist) {
          bestDist = d;
          nearPlayerFallback = pid;
        }
      }
    }

    const nearNpcFallback = !aimedPlayer && !nearPlayerFallback && !aimedTable && !aimedMirror && !aimedJukebox
      ? this.npcs.getNearestNpc(this.localPos.x, this.localPos.z, 3.6)
      : null;

    const finalPlayer = aimedPlayer ?? nearPlayerFallback;
    const finalNpc = !finalPlayer ? (aimedNpc ?? (!closestTable && !nearMirror && !nearJukebox ? nearNpcFallback : null)) : null;
    const finalNearMirror = !finalPlayer && !finalNpc && nearMirror && !aimedTable && !aimedJukebox;
    const finalNearJukebox = !finalPlayer && !finalNpc && !finalNearMirror && nearJukebox && !aimedTable;
    const finalTable = !finalPlayer && !finalNpc && !finalNearMirror && !finalNearJukebox ? closestTable : null;

    if (finalPlayer !== this.nearbyPlayer) {
      this.nearbyPlayer = finalPlayer;
      this.callbacks.onNearbyPlayerChange?.(finalPlayer);
    }
    if (finalNpc !== this.nearbyNpc) {
      this.nearbyNpc = finalNpc;
      this.callbacks.onNearbyNpcChange?.(finalNpc);
    }
    if (finalNearMirror !== this.nearbyMirror) {
      this.nearbyMirror = finalNearMirror;
      this.callbacks.onNearbyMirrorChange?.(finalNearMirror);
    }
    if (finalNearJukebox !== this.nearbyJukebox) {
      this.nearbyJukebox = finalNearJukebox;
      this.callbacks.onNearbyJukeboxChange?.(finalNearJukebox);
    }
    if (finalTable !== this.nearbyTable) {
      this.nearbyTable = finalTable;
      this.callbacks.onNearbyTableChange?.(finalTable);
    }
  }

  private updateJump(dt: number): void {
    if (!this.localInitialized || this.localSeatedTable !== null || this.focusedTable !== null) {
      this.localY = 0;
      this.verticalVelocity = 0;
      return;
    }

    if (this.localY <= 0 && this.verticalVelocity === 0) return;

    this.verticalVelocity -= GRAVITY * dt;
    this.localY += this.verticalVelocity * dt;
    if (this.localY <= 0) {
      const hardLanding = this.verticalVelocity < -4.5;
      this.localY = 0;
      this.verticalVelocity = 0;
      if (hardLanding) {
        this.effects.spawnRing(
          new THREE.Vector3(this.localPos.x, 0.06, this.localPos.z),
          PALETTE.cream,
          1.6,
          0.32,
        );
      }
    }
  }

  private updateLocalMovement(dt: number): void {
    if (!this.localInitialized || this.localSeatedTable !== null || this.focusedTable !== null) {
      this.updateProximityAndCrosshair();
      return;
    }

    let moveX = 0;
    let moveZ = 0;

    const forwardX = -Math.sin(this.cameraYaw);
    const forwardZ = -Math.cos(this.cameraYaw);
    const rightX = Math.cos(this.cameraYaw);
    const rightZ = -Math.sin(this.cameraYaw);

    if (this.pressedKeys.has('w') || this.pressedKeys.has('arrowup')) {
      moveX += forwardX;
      moveZ += forwardZ;
    }
    if (this.pressedKeys.has('s') || this.pressedKeys.has('arrowdown')) {
      moveX -= forwardX;
      moveZ -= forwardZ;
    }
    if (this.pressedKeys.has('d') || this.pressedKeys.has('arrowright')) {
      moveX += rightX;
      moveZ += rightZ;
    }
    if (this.pressedKeys.has('a') || this.pressedKeys.has('arrowleft')) {
      moveX -= rightX;
      moveZ -= rightZ;
    }

    let isMoving = false;
    const kbLen = Math.hypot(moveX, moveZ);

    if (kbLen > 0.01) {
      moveX /= kbLen;
      moveZ /= kbLen;
      isMoving = true;
    } else if (this.walkTarget) {
      const dx = this.walkTarget.x - this.localPos.x;
      const dz = this.walkTarget.z - this.localPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.22) {
        moveX = dx / dist;
        moveZ = dz / dist;
        isMoving = true;
      } else {
        this.walkTarget = null;
        this.effects.hideWalkTarget();
        if (this.pendingInteractTable) {
          const tableId = this.pendingInteractTable;
          this.pendingInteractTable = null;
          this.callbacks.onInteractTable(tableId);
        }
      }
    }

    if (isMoving) {
      const next = this.clampAndCollide(
        this.localPos.x + moveX * MOVE_SPEED * dt,
        this.localPos.z + moveZ * MOVE_SPEED * dt,
      );
      this.localPos.set(next.x, 0, next.z);
      this.localRotY =
        this.cameraMode === 'first-person'
          ? (this.cameraYaw + Math.PI) % (Math.PI * 2)
          : Math.atan2(moveX, moveZ);
      this.localAnim = 'walk';
      this.walkBobPhase += dt * 11;

      const now = performance.now();
      if (now - this.lastMoveSentAt >= MOVE_SEND_INTERVAL_MS) {
        this.lastMoveSentAt = now;
        this.callbacks.onMove({
          x: Number(this.localPos.x.toFixed(3)),
          z: Number(this.localPos.z.toFixed(3)),
          rotY: Number(this.localRotY.toFixed(3)),
          anim: 'walk',
        });
      }
      this.wasMovingLastFrame = true;
    } else {
      if (this.cameraMode === 'first-person') {
        this.localRotY = (this.cameraYaw + Math.PI) % (Math.PI * 2);
      }
      if (this.wasMovingLastFrame) {
        this.wasMovingLastFrame = false;
        this.localAnim = 'idle';
        this.callbacks.onMove({
          x: Number(this.localPos.x.toFixed(3)),
          z: Number(this.localPos.z.toFixed(3)),
          rotY: Number(this.localRotY.toFixed(3)),
          anim: 'idle',
        });
      }
    }

    this.updateProximityAndCrosshair();

    const localEntity = this.localPlayerId ? this.players.get(this.localPlayerId) : undefined;
    if (localEntity) {
      localEntity.targetPos.copy(this.localPos);
      localEntity.targetRotY = this.localRotY;
      localEntity.anim = this.localAnim;
    }
  }

  private updatePlayers(dt: number): void {
    const now = Date.now();
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;

    for (const entity of this.players.values()) {
      const isLocal = entity.id === this.localPlayerId;
      if (isLocal && this.localSeatedTable === null) {
        entity.pos.set(this.localPos.x, this.localY, this.localPos.z);
        entity.rotY = shortestAngleLerp(entity.rotY, this.localRotY, Math.min(1, dt * 16));
      } else {
        const lerpAlpha = Math.min(1, dt * 12);
        entity.pos.lerp(entity.targetPos, lerpAlpha);
        entity.rotY = shortestAngleLerp(entity.rotY, entity.targetRotY, lerpAlpha);
      }

      entity.rig.root.position.copy(entity.pos);
      entity.rig.root.rotation.y = entity.rotY;

      const hideLocalBody =
        isLocal &&
        this.cameraMode === 'first-person' &&
        this.allInFocusTimer <= 0;
      entity.rig.root.visible = !hideLocalBody;

      const distToTarget = entity.pos.distanceTo(entity.targetPos);
      const isMoving = isLocal
        ? this.localAnim === 'walk'
        : distToTarget > 0.05 || entity.anim === 'walk';

      let activeEmoteId: string | null = null;
      if (entity.localEmoteId && now < entity.localEmoteExpiresAt) {
        activeEmoteId = entity.localEmoteId;
      } else if (entity.state.activeEmote && now < entity.state.activeEmote.expiresAt) {
        activeEmoteId = entity.state.activeEmote.emoteId;
      }

      let effectiveAnim = entity.anim;
      if (entity.localAnimOverride && now < entity.localAnimExpiresAt) {
        effectiveAnim = entity.localAnimOverride;
      }

      entity.rig.updateAnimation(dt, this.elapsed, effectiveAnim, isMoving, activeEmoteId);

      if (isLocal && this.fpHands) {
        const showHands =
          this.cameraMode === 'first-person' &&
          this.focusedTable === null &&
          this.localSeatedTable === null &&
          this.allInFocusTimer <= 0;
        this.fpHands.root.visible = showHands;
        if (showHands) {
          this.fpHands.update(dt, this.elapsed, isMoving, activeEmoteId);
        }
      }

      if (isMoving && entity.rig.hasCoinTrail && !hideLocalBody) {
        entity.coinTrailAccum += dt;
        if (entity.coinTrailAccum > 0.14) {
          entity.coinTrailAccum = 0;
          this.effects.spawnCoinTrail(entity.pos);
        }
      }

      if (entity.caloteCone) {
        const mat = entity.caloteCone.material as THREE.MeshBasicMaterial;
        mat.opacity = 0.12 + Math.abs(Math.sin(this.elapsed * 7)) * 0.2;
      }

      if (hideLocalBody) {
        entity.labelEl.style.display = 'none';
        continue;
      }

      if (activeEmoteId) {
        const def = EMOTES.find((e) => e.id === activeEmoteId);
        entity.bubbleEl.textContent = def ? `${def.emoji} ${def.label}` : activeEmoteId;
        entity.bubbleEl.style.display = 'block';
      } else {
        entity.bubbleEl.style.display = 'none';
      }

      if (w > 0 && h > 0) {
        const heightScale = BODY_SIZE_SCALES[entity.state.avatar.bodySize]?.height ?? 1;
        this.projVec.set(entity.pos.x, entity.pos.y + 2.18 * heightScale, entity.pos.z);
        this.projVec.project(this.camera);
        if (this.projVec.z > 1) {
          entity.labelEl.style.display = 'none';
        } else {
          entity.labelEl.style.display = 'flex';
          const sx = (this.projVec.x * 0.5 + 0.5) * w;
          const sy = (-this.projVec.y * 0.5 + 0.5) * h;
          entity.labelEl.style.left = `${sx.toFixed(1)}px`;
          entity.labelEl.style.top = `${sy.toFixed(1)}px`;
        }
      }
    }
  }

  private updateCamera(dt: number): void {
    const shake = this.effects.getShakeOffset();

    // Cinematic 3D End-of-Match Podium Orbit Camera
    if (this.room?.phase === 'finished') {
      this.exitPointerLock();
      const target = new THREE.Vector3(0.45, 1.55, 9.8);
      this.currentLookAt.lerp(target, Math.min(1, dt * 4));
      const sweep = Math.sin(this.elapsed * 0.45) * 1.4;
      const desiredCam = new THREE.Vector3(sweep, 2.55, 14.55).add(shake);
      this.camera.position.lerp(desiredCam, Math.min(1, dt * 4));
      this.camera.lookAt(this.currentLookAt);

      this.podiumConfettiTimer -= dt;
      if (this.podiumConfettiTimer <= 0) {
        this.podiumConfettiTimer = 1.65;
        this.effects.spawnConfetti(new THREE.Vector3(0, 2.2, 9.8), 42);
      }
      return;
    }

    if (this.allInFocusTimer > 0 && this.allInFocusPos) {
      this.allInFocusTimer = Math.max(0, this.allInFocusTimer - dt);
      const target = new THREE.Vector3(this.allInFocusPos.x, 1.15, this.allInFocusPos.z);
      this.currentLookAt.lerp(target, Math.min(1, dt * 7));
      const desiredCam = new THREE.Vector3(
        this.currentLookAt.x + Math.sin(this.cameraYaw) * 6.5,
        this.currentLookAt.y + 3.2,
        this.currentLookAt.z + Math.cos(this.cameraYaw) * 6.5,
      ).add(shake);
      this.camera.position.lerp(desiredCam, Math.min(1, dt * 8));
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    if (this.focusedTable && TABLE_POSITIONS[this.focusedTable]) {
      const def = TABLE_POSITIONS[this.focusedTable];
      const nearest = getDistanceToGameZone(this.localPos.x, this.localPos.z, this.focusedTable);
      const lookTarget = new THREE.Vector3(nearest.nearestX, 1.25, nearest.nearestZ);
      const fromPlayerX = this.localPos.x - nearest.nearestX;
      const fromPlayerZ = this.localPos.z - nearest.nearestZ;
      const len = Math.hypot(fromPlayerX, fromPlayerZ);
      const dirX = len > 0.2 ? fromPlayerX / len : Math.sin(def.rotationY);
      const dirZ = len > 0.2 ? fromPlayerZ / len : Math.cos(def.rotationY);
      const seatDist = 3.2;
      const desiredCam = new THREE.Vector3(
        nearest.nearestX + dirX * seatDist,
        2.35,
        nearest.nearestZ + dirZ * seatDist,
      ).add(shake);

      this.currentLookAt.lerp(lookTarget, Math.min(1, dt * 7.5));
      this.camera.position.lerp(desiredCam, Math.min(1, dt * 7.5));
      this.camera.lookAt(this.currentLookAt);
      return;
    }

    if (this.cameraMode === 'first-person') {
      const headBob =
        this.localAnim === 'walk' ? Math.sin(this.walkBobPhase * 2) * 0.045 : 0;
      const eyePos = new THREE.Vector3(
        this.localPos.x,
        FP_EYE_HEIGHT + headBob + this.localY,
        this.localPos.z,
      ).add(shake);
      this.camera.position.lerp(eyePos, Math.min(1, dt * 24));
      this.camera.rotation.set(this.fpPitch, this.cameraYaw, 0, 'YXZ');
      return;
    }

    const desiredTarget = new THREE.Vector3(this.localPos.x, 1.05 + this.localY, this.localPos.z);
    this.currentLookAt.lerp(desiredTarget, Math.min(1, dt * 8));
    const horizDist = Math.cos(this.tpPitch) * this.tpDistance;
    const vertDist = Math.sin(this.tpPitch) * this.tpDistance;
    const camPos = new THREE.Vector3(
      this.currentLookAt.x + Math.sin(this.cameraYaw) * horizDist,
      Math.min(7.2, this.currentLookAt.y + vertDist),
      this.currentLookAt.z + Math.cos(this.cameraYaw) * horizDist,
    ).add(shake);
    camPos.y = Math.min(7.2, camPos.y);
    this.camera.position.copy(camPos);
    this.camera.lookAt(this.currentLookAt);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    this.updateLocalMovement(dt);
    this.updateJump(dt);
    this.hall.update(dt, this.elapsed, this.room);
    this.effects.update(dt);
    this.updateCamera(dt);
    this.updatePlayers(dt);
    this.npcs.update(
      dt,
      this.elapsed,
      this.localPos,
      this.camera,
      this.container.clientWidth,
      this.container.clientHeight,
      this.nearbyNpc,
    );

    if (this.useBloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.exitPointerLock();
    this.resizeObserver.disconnect();
    this.unbindEvents();

    if (this.fpHands) {
      this.camera.remove(this.fpHands.root);
      this.fpHands.dispose();
      this.fpHands = null;
    }

    for (const entity of this.players.values()) {
      this.removePlayerEntity(entity);
    }
    this.players.clear();

    this.effects.dispose();
    this.npcs.dispose();
    this.hall.dispose();
    this.composer.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    if (this.overlayEl.parentElement === this.container) {
      this.container.removeChild(this.overlayEl);
    }
  }
}
