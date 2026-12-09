import * as THREE from 'three';
import {
  ALL_GAME_IDS,
  HALL_BOUNDS,
  PALETTE,
  TABLE_POSITIONS,
  WING_THEMES,
  type DonoMood,
  type GameTableId,
  type MvpTableId,
  type RoomState,
} from '@cassino/shared';

export interface WorldCollider {
  x: number;
  z: number;
  radius: number;
}

export interface HallBuildResult {
  root: THREE.Group;
  floorMesh: THREE.Mesh;
  tableClickTargets: Map<GameTableId, THREE.Object3D[]>;
  mirrorClickTargets: THREE.Object3D[];
  jukeboxClickTargets: THREE.Object3D[];
  jukeboxWorldPos: THREE.Vector3;
  colliders: WorldCollider[];
  stationCount: number;
  update: (dt: number, elapsed: number, room: RoomState | null) => void;
  triggerRocketCrash: () => void;
  dispose: () => void;
}

function createCarpetTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // Rich bright wine carpet (#5B193C)
  ctx.fillStyle = '#5B193C';
  ctx.fillRect(0, 0, 256, 256);

  // Vibrant Art-Deco geometric trim in #FFD13B & neon accents
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      ctx.strokeStyle = 'rgba(255, 209, 59, 0.42)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 32, y + 4);
      ctx.lineTo(x + 60, y + 32);
      ctx.lineTo(x + 32, y + 60);
      ctx.lineTo(x + 4, y + 32);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 46, 136, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + 32, y + 32, 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0, 240, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(x + 32, y + 32, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 20);
  return tex;
}

function createMoteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,248,231,0.8)');
  grad.addColorStop(1, 'rgba(255,248,231,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(32, 32, 30, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(
  text: string,
  colorHex: string,
  subtitle?: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#180B30';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 9;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.shadowColor = colorHex;
  ctx.shadowBlur = 20;
  ctx.fillStyle = PALETTE.cream;
  ctx.font = 'bold 46px "Bungee", Impact, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, subtitle ? 62 : 80);

  if (subtitle) {
    ctx.shadowBlur = 10;
    ctx.fillStyle = colorHex;
    ctx.font = 'bold 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(subtitle, 256, 118);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWheelTexture(
  slices: number,
  palette: readonly string[],
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  for (let i = 0; i < slices; i++) {
    const start = (i / slices) * Math.PI * 2;
    const end = ((i + 1) / slices) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 124, start, end);
    ctx.closePath();
    ctx.fillStyle = palette[i % palette.length];
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.fillStyle = '#2E1844';
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDartboardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#1D0F38';
  ctx.fillRect(0, 0, 256, 256);

  const rings = [
    { r: 118, c: PALETTE.cream },
    { r: 96, c: '#18181B' },
    { r: 72, c: PALETTE.neonCyan },
    { r: 48, c: PALETTE.gold },
    { r: 24, c: PALETTE.alertRed },
  ];
  for (const ring of rings) {
    ctx.fillStyle = ring.c;
    ctx.beginPath();
    ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#140B24';
  ctx.fillRect(cx - 14, cy - 8, 28, 7);
  ctx.fillRect(cx - 10, cy + 4, 20, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildPlasticChair(colorHex: string): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), mat);
  seat.position.y = 0.44;
  seat.castShadow = true;
  group.add(seat);

  const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.06), mat);
  back.position.set(0, 0.67, -0.18);
  group.add(back);

  for (const [lx, lz] of [
    [-0.16, -0.16],
    [0.16, -0.16],
    [-0.16, 0.16],
    [0.16, 0.16],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.024, 0.44, 5), mat);
    leg.position.set(lx, 0.22, lz);
    group.add(leg);
  }
  return group;
}

function createNeonSignBoard(
  text: string,
  colorHex: string,
  width: number,
  height: number,
  subtitle?: string,
): { mesh: THREE.Mesh; texture: THREE.CanvasTexture } {
  const texture = createSignTexture(text, colorHex, subtitle);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#271445', roughness: 0.4 });
  const faceMat = new THREE.MeshBasicMaterial({ map: texture });
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, 0.14),
    [frameMat, frameMat, frameMat, frameMat, faceMat, faceMat],
  );
  return { mesh, texture };
}

function buildNeonPalm(accentHex: string): THREE.Group {
  const group = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: '#5B21B6',
    emissive: accentHex,
    emissiveIntensity: 0.22,
    roughness: 0.45,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.72,
    roughness: 0.3,
  });

  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.15 - i * 0.02, 0.2 - i * 0.02, 1.25, 6), trunkMat);
    seg.position.set(i * 0.08, 0.6 + i * 1.15, 0);
    seg.rotation.z = -i * 0.05;
    group.add(seg);
  }

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 1.65), leafMat);
    leaf.position.set(0.25 + Math.sin(a) * 0.78, 4.85, Math.cos(a) * 0.78);
    leaf.rotation.y = a;
    leaf.rotation.x = 0.32;
    group.add(leaf);
  }
  return group;
}

export function buildHall(scene: THREE.Scene): HallBuildResult {
  const root = new THREE.Group();
  scene.add(root);

  const disposables: Array<{ dispose: () => void }> = [];
  const tableClickTargets = new Map<GameTableId, THREE.Object3D[]>();
  const mirrorClickTargets: THREE.Object3D[] = [];
  const jukeboxClickTargets: THREE.Object3D[] = [];
  const colliders: WorldCollider[] = [];
  const animatedUpdates: Array<(dt: number, elapsed: number, room: RoomState | null) => void> = [];

  // 1. Bright, Lush, Luminous Lighting (Three.js r172 decay=1 for vibrant illumination)
  const hemi = new THREE.HemisphereLight('#F3E8FF', '#6D28D9', 2.2);
  root.add(hemi);

  const ambient = new THREE.AmbientLight('#DDD6FE', 0.85);
  root.add(ambient);

  const dirLight = new THREE.DirectionalLight('#FFF8E7', 2.0);
  dirLight.position.set(18, 34, 22);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(1024, 1024);
  dirLight.shadow.camera.near = 2;
  dirLight.shadow.camera.far = 100;
  dirLight.shadow.camera.left = -45;
  dirLight.shadow.camera.right = 45;
  dirLight.shadow.camera.top = 42;
  dirLight.shadow.camera.bottom = -42;
  root.add(dirLight);

  const vaultPoint = new THREE.PointLight(PALETTE.gold, 28, 48, 1);
  vaultPoint.position.set(0, 6.5, 0);
  root.add(vaultPoint);

  for (const wing of Object.values(WING_THEMES)) {
    const wp = new THREE.PointLight(wing.accentColor, 22, 46, 1);
    wp.position.set(wing.x, 6.0, wing.z);
    root.add(wp);
  }

  const camarimLight = new THREE.PointLight('#FFF8E7', 18, 42, 1);
  camarimLight.position.set(TABLE_POSITIONS.mirror.x, 4.5, TABLE_POSITIONS.mirror.z + 1.5);
  root.add(camarimLight);

  // 2. Floor (Bright #5B193C Art-Deco Carpet across 84x76 hall)
  const width = HALL_BOUNDS.maxX - HALL_BOUNDS.minX + 4;
  const depth = HALL_BOUNDS.maxZ - HALL_BOUNDS.minZ + 4;
  const carpetTex = createCarpetTexture();
  disposables.push(carpetTex);

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({
      map: carpetTex,
      roughness: 0.72,
      metalness: 0.05,
    }),
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Glowing colored floor walkway strips radiating from Central Vault to all 5 Wings
  for (const wing of Object.values(WING_THEMES)) {
    const dist = Math.hypot(wing.x, wing.z);
    const angle = Math.atan2(wing.x, wing.z);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.035, Math.max(2, dist - 4.4)),
      new THREE.MeshBasicMaterial({ color: wing.accentColor }),
    );
    strip.position.set(wing.x * 0.5, 0.018, wing.z * 0.5);
    strip.rotation.y = angle;
    root.add(strip);
  }

  // 3. Perimeter Walls (#2D1652 with double neon trim + illuminated neon wall murals)
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#2D1652',
    roughness: 0.7,
    metalness: 0.08,
  });
  const wallHeight = 9.0;
  const halfW = width / 2;
  const halfD = depth / 2;

  const addWall = (w: number, x: number, z: number, rotY: number, trimHex: string) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, wallHeight, 0.6), wallMat);
    wall.position.set(x, wallHeight / 2, z);
    wall.rotation.y = rotY;
    wall.receiveShadow = true;
    root.add(wall);

    const trimTop = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.8, 0.2, 0.68),
      new THREE.MeshBasicMaterial({ color: trimHex }),
    );
    trimTop.position.set(x, 5.8, z);
    trimTop.rotation.y = rotY;
    root.add(trimTop);

    const trimLow = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.8, 0.14, 0.66),
      new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
    );
    trimLow.position.set(x, 0.28, z);
    trimLow.rotation.y = rotY;
    root.add(trimLow);
  };

  addWall(width, 0, -halfD, 0, PALETTE.neonCyan);
  addWall(width, 0, halfD, 0, PALETTE.neonMagenta);
  addWall(depth, -halfW, 0, Math.PI / 2, PALETTE.winGreen);
  addWall(depth, halfW, 0, Math.PI / 2, PALETTE.gold);

  // Framed parody casino posters on walls with brass corner studs
  const wallMurals = [
    { x: 0, y: 6.4, z: -halfD + 0.45, rotY: 0, w: 14, h: 2.3, t: 'SOLTA A CARTA!', sub: 'MEGA SALÃO BOTECO VEGAS • 40 ESTAÇÕES', c: PALETTE.neonMagenta },
    { x: 0, y: 6.4, z: halfD - 0.45, rotY: Math.PI, w: 12, h: 2.1, t: 'SOLTA A CARTA!', sub: 'FICHAS DE MENTIRA • RESENHA DE VERDADE', c: PALETTE.gold },
    { x: -halfW + 0.45, y: 4.5, z: -12, rotY: Math.PI / 2, w: 7, h: 1.7, t: 'SOLTA A CARTA!', sub: '21 É QUASE 22 • BLEFE LIBERADO', c: PALETTE.winGreen },
    { x: -halfW + 0.45, y: 4.5, z: 12, rotY: Math.PI / 2, w: 7, h: 1.7, t: 'PROIBIDO RETRANCA', sub: '5% DIRETO PRO COFRE CENTRAL', c: PALETTE.neonCyan },
    { x: halfW - 0.45, y: 4.5, z: -12, rotY: -Math.PI / 2, w: 7, h: 1.7, t: 'AGIOTA OFICIAL 30%', sub: 'FIADO SÓ PRO DONO DA CASA', c: PALETTE.gold },
    { x: halfW - 0.45, y: 4.5, z: 12, rotY: -Math.PI / 2, w: 7, h: 1.7, t: 'GIZ AZUL NA SINUCA', sub: 'CAPRICHA PRA NÃO FURAR O PANO', c: PALETTE.neonMagenta },
  ];
  const brassMat = new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.88, roughness: 0.2 });
  for (const m of wallMurals) {
    const posterGroup = new THREE.Group();
    posterGroup.position.set(m.x, m.y, m.z);
    posterGroup.rotation.y = m.rotY;

    const frameBack = new THREE.Mesh(
      new THREE.BoxGeometry(m.w + 0.4, m.h + 0.4, 0.08),
      new THREE.MeshStandardMaterial({ color: '#451A03', roughness: 0.55 }),
    );
    frameBack.position.z = -0.05;
    posterGroup.add(frameBack);

    const sign = createNeonSignBoard(m.t, m.c, m.w, m.h, m.sub);
    disposables.push(sign.texture);
    posterGroup.add(sign.mesh);

    for (const [sx, sy] of [
      [-m.w * 0.5 - 0.1, -m.h * 0.5 - 0.1],
      [m.w * 0.5 + 0.1, -m.h * 0.5 - 0.1],
      [-m.w * 0.5 - 0.1, m.h * 0.5 + 0.1],
      [m.w * 0.5 + 0.1, m.h * 0.5 + 0.1],
    ]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), brassMat);
      stud.position.set(sx, sy, 0.03);
      posterGroup.add(stud);
    }
    root.add(posterGroup);
  }

  // Ribbed Art-Deco Neon Columns with Brass Bases/Capitals & Palms
  for (const [cx, cz, accent] of [
    [-11, -9, PALETTE.neonMagenta],
    [11, -9, PALETTE.gold],
    [-11, 9, PALETTE.winGreen],
    [11, 9, PALETTE.neonCyan],
  ] as const) {
    const colGroup = new THREE.Group();
    colGroup.position.set(cx, 0, cz);
    root.add(colGroup);
    colliders.push({ x: cx, z: cz, radius: 0.8 });

    const basePlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.45, 12), brassMat);
    basePlinth.position.y = 0.225;
    colGroup.add(basePlinth);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.54, 7.9, 12),
      new THREE.MeshStandardMaterial({ color: '#3B1E6E', roughness: 0.28, metalness: 0.25 }),
    );
    shaft.position.y = 4.4;
    colGroup.add(shaft);

    // 6 vertical Art-Deco ribs around column
    const ribMat = new THREE.MeshBasicMaterial({ color: accent });
    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.06, 7.6, 0.08), ribMat);
      rib.position.set(Math.cos(a) * 0.51, 4.4, Math.sin(a) * 0.51);
      rib.rotation.y = -a;
      colGroup.add(rib);
    }

    const capital = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.52, 0.55, 12), brassMat);
    capital.position.y = 8.55;
    colGroup.add(capital);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.065, 6, 18), ribMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 3.8;
    colGroup.add(ring);

    const palm = buildNeonPalm(accent);
    palm.position.set(cx * 3.1, 0, cz * 2.9);
    root.add(palm);
  }

  // Hanging Glass Pendant Lamps with Glowing Filament Bulbs + Ceiling Neon Chandeliers
  const glassShadeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.neonCyan,
    transparent: true,
    opacity: 0.35,
    roughness: 0.1,
    metalness: 0.2,
  });
  const filamentMat = new THREE.MeshBasicMaterial({ color: '#FEF08A' });
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const lx = Math.cos(ang) * 18;
    const lz = Math.sin(ang) * 16;

    const ch = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.09, 6, 22),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? PALETTE.neonCyan : PALETTE.gold }),
    );
    ch.rotation.x = Math.PI / 2;
    ch.position.set(lx, 8.2, lz);
    root.add(ch);

    // Suspended glass pendant bulb at chandelier center
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6), brassMat);
    cord.position.set(lx, 7.2, lz);
    root.add(cord);

    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.42, 12, 1, true), glassShadeMat);
    shade.position.set(lx, 6.0, lz);
    root.add(shade);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), filamentMat);
    bulb.position.set(lx, 5.9, lz);
    root.add(bulb);
  }

  // 3b. Floating neon dust motes — tiny sparkles that catch the bloom for extra magic
  const MOTE_COUNT = 320;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const moteColors = new Float32Array(MOTE_COUNT * 3);
  const moteBaseY = new Float32Array(MOTE_COUNT);
  const motePhase = new Float32Array(MOTE_COUNT);
  const moteDriftX = new Float32Array(MOTE_COUNT);
  const moteDriftZ = new Float32Array(MOTE_COUNT);
  const motePalette = [PALETTE.gold, PALETTE.neonCyan, PALETTE.neonMagenta, PALETTE.cream];
  const moteColor = new THREE.Color();

  for (let i = 0; i < MOTE_COUNT; i++) {
    const x = HALL_BOUNDS.minX + Math.random() * (HALL_BOUNDS.maxX - HALL_BOUNDS.minX);
    const z = HALL_BOUNDS.minZ + Math.random() * (HALL_BOUNDS.maxZ - HALL_BOUNDS.minZ);
    const y = 0.6 + Math.random() * 7.2;
    motePositions[i * 3] = x;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = z;
    moteBaseY[i] = y;
    motePhase[i] = Math.random() * Math.PI * 2;
    moteDriftX[i] = (Math.random() - 0.5) * 0.16;
    moteDriftZ[i] = (Math.random() - 0.5) * 0.16;
    moteColor.set(motePalette[i % motePalette.length]!);
    moteColors[i * 3] = moteColor.r;
    moteColors[i * 3 + 1] = moteColor.g;
    moteColors[i * 3 + 2] = moteColor.b;
  }

  const moteTexture = createMoteTexture();
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  moteGeometry.setAttribute('color', new THREE.BufferAttribute(moteColors, 3));
  const moteMaterial = new THREE.PointsMaterial({
    size: 0.26,
    map: moteTexture,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const motes = new THREE.Points(moteGeometry, moteMaterial);
  motes.frustumCulled = false;
  root.add(motes);
  disposables.push(moteTexture, moteGeometry, moteMaterial);

  animatedUpdates.push((dt, elapsed) => {
    const pos = moteGeometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    for (let i = 0; i < MOTE_COUNT; i++) {
      arr[i * 3] += moteDriftX[i]! * dt;
      arr[i * 3 + 2] += moteDriftZ[i]! * dt;
      arr[i * 3 + 1] = moteBaseY[i]! + Math.sin(elapsed * 0.9 + motePhase[i]!) * 0.32;
      if (arr[i * 3]! < HALL_BOUNDS.minX) arr[i * 3] = HALL_BOUNDS.maxX;
      else if (arr[i * 3]! > HALL_BOUNDS.maxX) arr[i * 3] = HALL_BOUNDS.minX;
      if (arr[i * 3 + 2]! < HALL_BOUNDS.minZ) arr[i * 3 + 2] = HALL_BOUNDS.maxZ;
      else if (arr[i * 3 + 2]! > HALL_BOUNDS.maxZ) arr[i * 3 + 2] = HALL_BOUNDS.minZ;
    }
    pos.needsUpdate = true;
  });

  // 4. 5 Themed Wing Entrance Arches
  for (const wing of Object.values(WING_THEMES)) {
    const archGroup = new THREE.Group();
    const dirX = wing.x / Math.max(1, Math.hypot(wing.x, wing.z));
    const dirZ = wing.z / Math.max(1, Math.hypot(wing.x, wing.z));
    archGroup.position.set(dirX * 9.5, 0, dirZ * 9.5);
    archGroup.rotation.y = Math.atan2(dirX, dirZ);
    root.add(archGroup);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: '#311A5A',
      emissive: wing.accentColor,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.8, 0.36), pillarMat);
      p.position.set(side * 2.7, 2.4, 0);
      archGroup.add(p);
    }

    const wingSign = createNeonSignBoard(wing.name.toUpperCase(), wing.accentColor, 5.8, 1.2, wing.subtitle);
    disposables.push(wingSign.texture);
    wingSign.mesh.position.set(0, 4.9, 0);
    archGroup.add(wingSign.mesh);
  }

  // 5. Central Golden Vault Rotunda (0,0) + Dono da Casa Mascot
  const vaultPos = TABLE_POSITIONS.vault;
  const vaultGroup = new THREE.Group();
  vaultGroup.position.set(vaultPos.x, 0, vaultPos.z);
  root.add(vaultGroup);
  colliders.push({ x: vaultPos.x, z: vaultPos.z, radius: vaultPos.radius * 0.85 });

  const stageBase = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 3.8, 0.44, 18),
    new THREE.MeshStandardMaterial({ color: '#341354', roughness: 0.45 }),
  );
  stageBase.position.y = 0.22;
  stageBase.receiveShadow = true;
  vaultGroup.add(stageBase);

  const stageTrim = new THREE.Mesh(
    new THREE.TorusGeometry(3.45, 0.1, 6, 28),
    new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
  );
  stageTrim.rotation.x = Math.PI / 2;
  stageTrim.position.y = 0.44;
  vaultGroup.add(stageTrim);

  const goldSafeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    metalness: 0.85,
    roughness: 0.2,
    emissive: '#6B4C00',
    emissiveIntensity: 0.32,
  });

  const safeBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 2.4, 1.85), goldSafeMat);
  safeBody.position.set(-0.55, 1.62, -0.35);
  safeBody.castShadow = true;
  vaultGroup.add(safeBody);

  const safeDoor = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 1.9, 0.14),
    new THREE.MeshStandardMaterial({ color: '#FACC15', metalness: 0.9, roughness: 0.18 }),
  );
  safeDoor.position.set(-0.55, 1.62, 0.6);
  vaultGroup.add(safeDoor);

  const safeWheel = new THREE.Group();
  safeWheel.position.set(-0.55, 1.62, 0.72);
  const wheelRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.055, 6, 14),
    new THREE.MeshStandardMaterial({ color: PALETTE.bgHall, metalness: 0.8, roughness: 0.2 }),
  );
  safeWheel.add(wheelRing);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.07, 0.05),
      new THREE.MeshStandardMaterial({ color: PALETTE.bgHall }),
    );
    spoke.rotation.z = (i * Math.PI) / 4;
    safeWheel.add(spoke);
  }
  vaultGroup.add(safeWheel);

  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.22), goldSafeMat);
    bar.position.set(-2.0 + (i % 2) * 0.3, 0.54 + Math.floor(i / 2) * 0.18, 1.0);
    vaultGroup.add(bar);
  }

  const holoRing1 = new THREE.Mesh(
    new THREE.TorusGeometry(2.7, 0.055, 6, 28),
    new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
  );
  holoRing1.position.y = 4.8;
  vaultGroup.add(holoRing1);

  const holoRing2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.25, 0.05, 6, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.neonCyan }),
  );
  holoRing2.position.y = 4.8;
  vaultGroup.add(holoRing2);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 5.4, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? PALETTE.gold : PALETTE.neonMagenta }),
    );
    pillar.position.set(Math.cos(ang) * 3.1, 2.9, Math.sin(ang) * 3.1);
    vaultGroup.add(pillar);
  }

  // Velvet rope stanchions (brass posts + draped magenta ropes) around Vault perimeter
  const stanchionCount = 8;
  const stanchionRadius = 3.95;
  const ropeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.neonMagenta,
    roughness: 0.65,
    emissive: PALETTE.neonMagenta,
    emissiveIntensity: 0.15,
  });
  for (let i = 0; i < stanchionCount; i++) {
    const a1 = (i / stanchionCount) * Math.PI * 2;
    const a2 = ((i + 1) / stanchionCount) * Math.PI * 2;
    const p1x = Math.cos(a1) * stanchionRadius;
    const p1z = Math.sin(a1) * stanchionRadius;

    const postBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.08, 10), brassMat);
    postBase.position.set(p1x, 0.04, p1z);
    vaultGroup.add(postBase);

    const postShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.92, 8), brassMat);
    postShaft.position.set(p1x, 0.5, p1z);
    vaultGroup.add(postShaft);

    const postFinial = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), brassMat);
    postFinial.position.set(p1x, 0.98, p1z);
    vaultGroup.add(postFinial);

    // Leave front entrance gap between posts 1 and 2
    if (i !== 1) {
      const p2x = Math.cos(a2) * stanchionRadius;
      const p2z = Math.sin(a2) * stanchionRadius;
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(p1x, 0.82, p1z),
        new THREE.Vector3((p1x + p2x) * 0.5, 0.6, (p1z + p2z) * 0.5),
        new THREE.Vector3(p2x, 0.82, p2z),
      );
      const rope = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.035, 6, false), ropeMat);
      vaultGroup.add(rope);
    }
  }

  const vaultSign = createNeonSignBoard('COFRE CENTRAL', PALETTE.gold, 4.2, 1.15, 'RODADA DE COFRE');
  disposables.push(vaultSign.texture);
  vaultSign.mesh.position.set(0, 4.0, 0);
  vaultGroup.add(vaultSign.mesh);

  // Expressive Dono da Casa Mascot on Stage
  const donoGroup = new THREE.Group();
  donoGroup.position.set(1.45, 0.44, 0.6);
  donoGroup.rotation.y = -0.35;
  vaultGroup.add(donoGroup);

  const donoSuitMat = new THREE.MeshStandardMaterial({
    color: PALETTE.neonMagenta,
    emissive: PALETTE.neonMagenta,
    emissiveIntensity: 0.28,
    metalness: 0.25,
    roughness: 0.32,
  });
  const donoTorso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.54, 4, 10), donoSuitMat);
  donoTorso.position.y = 0.85;
  donoGroup.add(donoTorso);

  const donoHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.27, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#FDE68A', roughness: 0.45 }),
  );
  donoHead.position.y = 1.56;
  donoGroup.add(donoHead);

  const donoShades = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.095, 0.08),
    new THREE.MeshStandardMaterial({
      color: PALETTE.neonCyan,
      emissive: PALETTE.neonCyan,
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.15,
    }),
  );
  donoShades.position.set(0, 0.04, 0.25);
  donoHead.add(donoShades);

  const donoMustache = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.06, 0.06),
    new THREE.MeshStandardMaterial({ color: '#1F1612', roughness: 0.8 }),
  );
  donoMustache.position.set(0, -0.05, 0.25);
  donoHead.add(donoMustache);

  const donoHatBrim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.04, 12),
    new THREE.MeshStandardMaterial({ color: PALETTE.bgHall, roughness: 0.45 }),
  );
  donoHatBrim.position.y = 0.21;
  donoHead.add(donoHatBrim);
  const donoHatTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.21, 0.32, 12),
    new THREE.MeshStandardMaterial({ color: PALETTE.bgHall, roughness: 0.45 }),
  );
  donoHatTop.position.y = 0.37;
  donoHead.add(donoHatTop);
  const donoHatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.07, 12), goldSafeMat);
  donoHatBand.position.y = 0.25;
  donoHead.add(donoHatBand);

  const donoLeftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.42, 6), donoSuitMat);
  donoLeftArm.position.set(-0.38, 0.96, 0);
  donoLeftArm.rotation.z = 0.4;
  donoGroup.add(donoLeftArm);

  const donoRightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.42, 6), donoSuitMat);
  donoRightArm.position.set(0.38, 1.08, 0.1);
  donoRightArm.rotation.z = -1.1;
  donoGroup.add(donoRightArm);

  const micHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.24, 8), goldSafeMat);
  micHandle.position.set(0.53, 1.18, 0.14);
  micHandle.rotation.z = -0.35;
  donoGroup.add(micHandle);

  const mic = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), goldSafeMat);
  mic.position.set(0.58, 1.29, 0.16);
  donoGroup.add(mic);

  // 6. VIP Bar do Dono: Checkered Tile Apron, Barstools, Brass Beer Tap Tower, Backlit Bottles & Jukebox
  const barPos = TABLE_POSITIONS.bar;
  const barGroup = new THREE.Group();
  barGroup.position.set(barPos.x, 0, barPos.z);
  barGroup.rotation.y = barPos.rotationY;
  root.add(barGroup);
  colliders.push({ x: barPos.x, z: barPos.z, radius: 2.6 });

  const barCounter = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 1.15, 1.45),
    new THREE.MeshStandardMaterial({ color: '#5E1B42', roughness: 0.5 }),
  );
  barCounter.position.set(0, 0.575, 0);
  barCounter.castShadow = true;
  barGroup.add(barCounter);

  // Checkered tile bar apron on front (+Z)
  for (let col = 0; col < 10; col++) {
    for (let row = 0; row < 2; row++) {
      const tile = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.42, 0.04),
        new THREE.MeshStandardMaterial({
          color: (col + row) % 2 === 0 ? PALETTE.cream : '#1E1B4B',
          roughness: 0.2,
        }),
      );
      tile.position.set(-2.35 + col * 0.52, 0.35 + row * 0.44, 0.74);
      barGroup.add(tile);
    }
  }

  const barTop = new THREE.Mesh(
    new THREE.BoxGeometry(5.8, 0.1, 1.65),
    new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.55, roughness: 0.25 }),
  );
  barTop.position.set(0, 1.2, 0);
  barGroup.add(barTop);

  // Brass Beer Tap Tower on bar counter
  const tapBase = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), brassMat);
  tapBase.position.set(1.55, 1.52, 0.15);
  barGroup.add(tapBase);
  const tapBridge = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.14), brassMat);
  tapBridge.position.set(1.55, 1.82, 0.15);
  barGroup.add(tapBridge);
  for (const hx of [1.38, 1.55, 1.72]) {
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.018, 0.2, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.neonMagenta }),
    );
    handle.position.set(hx, 1.94, 0.2);
    handle.rotation.x = 0.25;
    barGroup.add(handle);
  }

  // Barstools with chrome footrests & red cushions along front of bar
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#E5E7EB', metalness: 0.9, roughness: 0.15 });
  const cushionMat = new THREE.MeshStandardMaterial({ color: PALETTE.alertRed, roughness: 0.45 });
  for (let i = 0; i < 4; i++) {
    const sx = -1.9 + i * 1.25;
    const stoolPost = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.74, 8), chromeMat);
    stoolPost.position.set(sx, 0.37, 1.22);
    barGroup.add(stoolPost);
    const footRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 6, 14), chromeMat);
    footRing.rotation.x = Math.PI / 2;
    footRing.position.set(sx, 0.28, 1.22);
    barGroup.add(footRing);
    const cushion = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.12, 12), cushionMat);
    cushion.position.set(sx, 0.78, 1.22);
    barGroup.add(cushion);
  }

  const shelf = new THREE.Mesh(
    new THREE.BoxGeometry(5.0, 2.3, 0.35),
    new THREE.MeshStandardMaterial({
      color: '#2E1454',
      emissive: PALETTE.neonCyan,
      emissiveIntensity: 0.22,
    }),
  );
  shelf.position.set(0, 1.45, -1.4);
  barGroup.add(shelf);

  const bottleColors = [PALETTE.neonMagenta, PALETTE.neonCyan, PALETTE.winGreen, PALETTE.gold];
  for (let i = 0; i < 6; i++) {
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.09, 0.4, 7),
      new THREE.MeshStandardMaterial({
        color: bottleColors[i % bottleColors.length],
        emissive: bottleColors[i % bottleColors.length],
        emissiveIntensity: 0.48,
        roughness: 0.2,
      }),
    );
    bottle.position.set(-1.7 + i * 0.68, 1.46, -0.2);
    barGroup.add(bottle);

    // Backlit shelf bottles
    const backBottle = bottle.clone();
    backBottle.position.set(-1.6 + i * 0.64, 1.95, -1.15);
    barGroup.add(backBottle);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.045, 0.14, 7),
      new THREE.MeshStandardMaterial({ color: PALETTE.cream, transparent: true, opacity: 0.78 }),
    );
    glass.position.set(-1.5 + i * 0.6, 1.32, 0.35);
    barGroup.add(glass);
  }

  // Detailed Neon Jukebox
  const jukebox = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 2.1, 0.8),
    new THREE.MeshStandardMaterial({ color: '#4A1238', roughness: 0.4 }),
  );
  jukebox.position.set(-3.55, 1.05, -0.5);
  barGroup.add(jukebox);
  const jukeGrille = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.9, 0.06),
    new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.75, roughness: 0.25 }),
  );
  jukeGrille.position.set(-3.55, 0.85, -0.09);
  barGroup.add(jukeGrille);
  const jukeArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.095, 6, 16, Math.PI),
    new THREE.MeshBasicMaterial({ color: PALETTE.neonMagenta }),
  );
  jukeArch.position.set(-3.55, 2.1, -0.08);
  barGroup.add(jukeArch);
  jukeboxClickTargets.push(jukebox, jukeGrille, jukeArch);
  const jukeboxWorldPos = new THREE.Vector3(barPos.x - 3.55, 1.2, barPos.z - 0.5);

  const barSign = createNeonSignBoard('BAR DO DONO', PALETTE.neonCyan, 4.0, 1.0, 'ÁGUA DE BANDIDO & JUKEBOX');
  disposables.push(barSign.texture);
  barSign.mesh.position.set(0, 3.25, -1.2);
  barGroup.add(barSign.mesh);

  // 7. Camarim / Espelho de Customização (TABLE_POSITIONS.mirror)
  const mirrorPos = TABLE_POSITIONS.mirror;
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(mirrorPos.x, 0, mirrorPos.z);
  mirrorGroup.rotation.y = mirrorPos.rotationY;
  root.add(mirrorGroup);
  colliders.push({ x: mirrorPos.x, z: mirrorPos.z, radius: 1.55 });

  const mirrorPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(1.5, 1.65, 0.24, 16),
    new THREE.MeshStandardMaterial({ color: '#3A1963', roughness: 0.4 }),
  );
  mirrorPedestal.position.y = 0.12;
  mirrorGroup.add(mirrorPedestal);

  const mirrorFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.3, 2.9, 0.22),
    new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.78, roughness: 0.22 }),
  );
  mirrorFrame.position.set(0, 1.65, -0.2);
  mirrorGroup.add(mirrorFrame);

  const mirrorGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 2.48),
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: PALETTE.neonCyan,
      emissiveIntensity: 0.35,
      metalness: 0.9,
      roughness: 0.08,
    }),
  );
  mirrorGlass.position.set(0, 1.65, -0.08);
  mirrorGroup.add(mirrorGlass);

  const bulbMat = new THREE.MeshBasicMaterial({ color: PALETTE.cream });
  for (let i = 0; i < 6; i++) {
    for (const sx of [-1.02, 1.02]) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 6), bulbMat);
      bulb.position.set(sx, 0.48 + i * 0.46, -0.05);
      mirrorGroup.add(bulb);
    }
  }

  const mirrorSign = createNeonSignBoard('CAMARIM', PALETTE.neonMagenta, 2.7, 0.82, '[E] CUSTOMIZAR AVATAR');
  disposables.push(mirrorSign.texture);
  mirrorSign.mesh.position.set(0, 3.55, -0.15);
  mirrorGroup.add(mirrorSign.mesh);

  mirrorClickTargets.push(mirrorPedestal, mirrorFrame, mirrorGlass, mirrorSign.mesh);

  // 8. ALL 40 TWIN STATIONS (2 per game x 20 games)
  const rocketVehicles: Array<{ vehicle: THREE.Group; flame: THREE.Mesh }> = [];
  let crashFlashTimer = 0;
  let stationCount = 0;

  const createBaseTable = (
    group: THREE.Group,
    pedestalColor: string,
    topColor: string,
    rimColor: string,
    radius = 1.48,
  ): THREE.Mesh => {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.88, radius, 0.84, 14),
      new THREE.MeshStandardMaterial({ color: pedestalColor, roughness: 0.52 }),
    );
    base.position.y = 0.42;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const top = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.72 }),
    );
    top.position.y = 0.87;
    top.receiveShadow = true;
    group.add(top);

    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(radius + 0.04, 0.085, 6, 20),
      new THREE.MeshStandardMaterial({
        color: rimColor,
        emissive: rimColor,
        emissiveIntensity: 0.52,
        roughness: 0.28,
      }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.88;
    group.add(rim);

    return base;
  };

  for (const gameId of ALL_GAME_IDS) {
    const def = TABLE_POSITIONS[gameId];
    const wingAccent = def.ala ? WING_THEMES[def.ala].accentColor : PALETTE.neonMagenta;
    const stations =
      def.stations && def.stations.length > 0
        ? def.stations
        : [{ id: `${gameId}-1`, label: def.shortLabel ?? def.label, x: def.x, z: def.z, rotationY: def.rotationY }];

    const clickMeshes: THREE.Object3D[] = [];

    // Place the 6 chairs around the twin stations
    for (const seat of def.seats ?? []) {
      const chair = buildPlasticChair(wingAccent);
      chair.position.set(seat.x, 0, seat.z);
      chair.rotation.y = seat.rotY;
      root.add(chair);
    }

    for (const station of stations) {
      stationCount += 1;
      const podGroup = new THREE.Group();
      podGroup.position.set(station.x, 0, station.z);
      podGroup.rotation.y = station.rotationY;
      root.add(podGroup);

      colliders.push({ x: station.x, z: station.z, radius: 1.52 });

      const sign = createNeonSignBoard(station.label.toUpperCase(), wingAccent, 2.35, 0.7, def.label);
      disposables.push(sign.texture);
      sign.mesh.position.set(0, 2.85, 0);
      podGroup.add(sign.mesh);
      clickMeshes.push(sign.mesh);

      switch (gameId) {
        case 'roulette':
        case 'chaos-roulette':
        case 'zodiac-boteco': {
          const isChaos = gameId === 'chaos-roulette';
          const isZodiac = gameId === 'zodiac-boteco';
          const base = createBaseTable(
            podGroup,
            isChaos ? '#27272A' : '#581C38',
            isZodiac ? '#1E1B4B' : '#15803D',
            wingAccent,
            1.46,
          );
          clickMeshes.push(base);

          const wheelTex = createWheelTexture(
            isZodiac ? 12 : 18,
            isChaos
              ? [PALETTE.gold, '#18181B', PALETTE.alertRed, PALETTE.neonMagenta]
              : isZodiac
                ? [PALETTE.neonCyan, '#312E81', PALETTE.gold, '#1E1B4B']
                : [PALETTE.feltGreen, '#DC2626', '#18181B', '#DC2626', '#18181B'],
          );
          disposables.push(wheelTex);

          const spinner = new THREE.Group();
          spinner.position.y = 0.92;
          podGroup.add(spinner);

          const disk = new THREE.Mesh(
            new THREE.CylinderGeometry(1.15, 1.15, 0.09, 20),
            new THREE.MeshStandardMaterial({ map: wheelTex, roughness: 0.3 }),
          );
          spinner.add(disk);
          clickMeshes.push(disk);

          // Golden bevel frets
          const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 6, 20), goldSafeMat);
          innerRim.rotation.x = Math.PI / 2;
          innerRim.position.y = 0.05;
          spinner.add(innerRim);

          const turret = new THREE.Mesh(
            new THREE.ConeGeometry(0.24, 0.38, 8),
            isChaos
              ? new THREE.MeshStandardMaterial({
                  color: PALETTE.alertRed,
                  emissive: PALETTE.alertRed,
                  emissiveIntensity: 0.65,
                })
              : goldSafeMat,
          );
          turret.position.y = 0.22;
          spinner.add(turret);

          const ball = new THREE.Mesh(
            new THREE.SphereGeometry(0.075, 8, 6),
            new THREE.MeshBasicMaterial({ color: PALETTE.cream }),
          );
          ball.position.set(0.86, 0.08, 0);
          spinner.add(ball);

          animatedUpdates.push((dt, elapsed, room) => {
            const speed =
              gameId === 'roulette' && room?.tables.roulette.phase === 'spinning' ? 9.5 : 1.05;
            spinner.rotation.y += dt * speed;
            ball.position.x = Math.cos(-elapsed * speed * 1.6) * 0.86;
            ball.position.z = Math.sin(-elapsed * speed * 1.6) * 0.86;
          });
          break;
        }

        case 'shame-wheel': {
          const ped = createBaseTable(podGroup, '#3B1D75', '#1E1B4B', PALETTE.gold, 1.25);
          clickMeshes.push(ped);

          const stand = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.55, 0.24), goldSafeMat);
          stand.position.set(0, 1.5, -0.2);
          podGroup.add(stand);

          const wheelTex = createWheelTexture(12, [
            PALETTE.neonMagenta,
            PALETTE.gold,
            PALETTE.alertRed,
            PALETTE.neonCyan,
          ]);
          disposables.push(wheelTex);
          const verticalWheel = new THREE.Mesh(
            new THREE.CylinderGeometry(0.95, 0.95, 0.14, 20),
            new THREE.MeshStandardMaterial({ map: wheelTex, roughness: 0.3 }),
          );
          verticalWheel.rotation.x = Math.PI / 2;
          verticalWheel.position.set(0, 1.9, 0.05);
          podGroup.add(verticalWheel);
          clickMeshes.push(verticalWheel);

          animatedUpdates.push((dt) => {
            verticalWheel.rotation.y += dt * 1.45;
          });
          break;
        }

        case 'dado-zoeiro':
        case 'dados-calcada':
        case 'dado-mentiroso': {
          const isCalcada = gameId === 'dados-calcada';
          const isPerudo = gameId === 'dado-mentiroso';
          const base = createBaseTable(
            podGroup,
            isCalcada ? '#52525B' : '#4C1D3D',
            isCalcada ? '#71717A' : PALETTE.feltGreen,
            wingAccent,
            1.38,
          );
          clickMeshes.push(base);

          const dieGeo = new THREE.BoxGeometry(0.36, 0.36, 0.36);
          const dieMat = new THREE.MeshStandardMaterial({
            color: PALETTE.cream,
            emissive: wingAccent,
            emissiveIntensity: 0.2,
            roughness: 0.22,
          });
          const d1 = new THREE.Mesh(dieGeo, dieMat);
          d1.position.set(-0.32, 1.15, 0);
          const d2 = new THREE.Mesh(dieGeo, dieMat);
          d2.position.set(0.32, 1.15, 0.14);
          podGroup.add(d1, d2);
          clickMeshes.push(d1, d2);

          if (isPerudo) {
            const cupMat = new THREE.MeshStandardMaterial({ color: '#92400E', roughness: 0.65 });
            for (const sx of [-0.75, 0.75]) {
              const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.35, 10), cupMat);
              cup.position.set(sx, 1.08, -0.25);
              podGroup.add(cup);
            }
          }

          animatedUpdates.push((dt, elapsed) => {
            d1.rotation.x += dt * 1.2;
            d1.rotation.y += dt * 0.9;
            d1.position.y = 1.18 + Math.abs(Math.sin(elapsed * 2.5)) * 0.12;
            d2.rotation.z -= dt * 1.0;
            d2.position.y = 1.18 + Math.abs(Math.cos(elapsed * 2.5)) * 0.12;
          });
          break;
        }

        case 'corrida-caramelos': {
          const base = createBaseTable(podGroup, '#6B2F0E', '#16A34A', PALETTE.gold, 1.56);
          clickMeshes.push(base);

          const trackRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.12, 0.22, 4, 22),
            new THREE.MeshStandardMaterial({ color: '#92400E', roughness: 0.85 }),
          );
          trackRing.rotation.x = Math.PI / 2;
          trackRing.position.y = 0.92;
          podGroup.add(trackRing);

          const dogs: THREE.Mesh[] = [];
          const dogColors = ['#D9822B', '#FDE68A', '#FB923C', '#A16207'];
          for (let i = 0; i < 4; i++) {
            const dog = new THREE.Mesh(
              new THREE.BoxGeometry(0.15, 0.13, 0.25),
              new THREE.MeshStandardMaterial({ color: dogColors[i], roughness: 0.55 }),
            );
            podGroup.add(dog);
            dogs.push(dog);
          }

          animatedUpdates.push((_dt, elapsed) => {
            dogs.forEach((dog, idx) => {
              const a = elapsed * (1.55 + idx * 0.22) + idx * 1.4;
              const r = 0.95 + idx * 0.1;
              dog.position.set(Math.cos(a) * r, 1.05 + Math.abs(Math.sin(elapsed * 12 + idx)) * 0.05, Math.sin(a) * r);
              dog.rotation.y = -a;
            });
          });
          break;
        }

        case 'blackjack':
        case 'poquer-galpao': {
          // Multi-tier beveled pedestal & padded armrest + dealer shoe
          const base = createBaseTable(
            podGroup,
            gameId === 'poquer-galpao' ? '#78350F' : '#2D1652',
            PALETTE.feltGreen,
            PALETTE.gold,
            1.48,
          );
          clickMeshes.push(base);

          const armrest = new THREE.Mesh(
            new THREE.TorusGeometry(1.5, 0.12, 8, 22),
            new THREE.MeshStandardMaterial({ color: '#3F1D2B', roughness: 0.65 }),
          );
          armrest.rotation.x = Math.PI / 2;
          armrest.position.y = 0.91;
          podGroup.add(armrest);

          // Betting circles & 3D chip stacks
          const circleMat = new THREE.MeshBasicMaterial({ color: PALETTE.gold });
          for (const bx of [-0.55, 0, 0.55]) {
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.15, 16), circleMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(bx, 0.915, 0.65);
            podGroup.add(ring);
          }
          for (let cs = 0; cs < 3; cs++) {
            const chipStack = new THREE.Mesh(
              new THREE.CylinderGeometry(0.1, 0.1, 0.12 + cs * 0.04, 10),
              new THREE.MeshStandardMaterial({ color: cs % 2 === 0 ? PALETTE.neonMagenta : PALETTE.neonCyan }),
            );
            chipStack.position.set(0.55 + cs * 0.22, 0.97 + cs * 0.02, -0.25);
            podGroup.add(chipStack);
          }

          // Dealer shoe + fanned cards
          const cardMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.35 });
          const shoe = new THREE.Mesh(
            new THREE.BoxGeometry(0.28, 0.2, 0.42),
            new THREE.MeshStandardMaterial({ color: '#18181B', roughness: 0.35 }),
          );
          shoe.position.set(-0.62, 1.01, -0.35);
          shoe.rotation.y = 0.35;
          podGroup.add(shoe);
          for (let i = 0; i < 4; i++) {
            const card = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.28), cardMat);
            card.position.set(-0.2 + i * 0.22, 0.93, 0.2);
            card.rotation.y = (i - 1.5) * 0.18;
            podGroup.add(card);
          }
          break;
        }

        case 'truco-relampago': {
          const plasticMat = new THREE.MeshStandardMaterial({ color: PALETTE.gold, roughness: 0.32 });
          const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 1.75), plasticMat);
          top.position.y = 0.85;
          podGroup.add(top);
          clickMeshes.push(top);

          for (const [lx, lz] of [
            [-0.72, -0.72],
            [0.72, -0.72],
            [-0.72, 0.72],
            [0.72, 0.72],
          ]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.85, 6), plasticMat);
            leg.position.set(lx, 0.425, lz);
            podGroup.add(leg);
          }

          const cardMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.32 });
          for (let i = 0; i < 3; i++) {
            const card = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.38), cardMat);
            card.position.set(-0.28 + i * 0.28, 0.91, 0);
            card.rotation.y = (i - 1) * 0.28;
            podGroup.add(card);
          }
          break;
        }

        case 'passa-a-bomba': {
          const base = createBaseTable(podGroup, '#27272A', '#3B185F', PALETTE.alertRed, 1.38);
          clickMeshes.push(base);

          const bomb = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 12, 10),
            new THREE.MeshStandardMaterial({ color: '#18181B', metalness: 0.55, roughness: 0.28 }),
          );
          bomb.position.y = 1.24;
          podGroup.add(bomb);
          clickMeshes.push(bomb);

          const spark = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.11, 0),
            new THREE.MeshBasicMaterial({ color: PALETTE.alertRed }),
          );
          spark.position.set(0.12, 1.6, 0);
          podGroup.add(spark);

          animatedUpdates.push((_dt, elapsed) => {
            bomb.scale.setScalar(1 + Math.abs(Math.sin(elapsed * 7)) * 0.14);
            spark.rotation.y = elapsed * 10;
            spark.scale.setScalar(0.8 + Math.sin(elapsed * 20) * 0.4);
          });
          break;
        }

        case 'rocket': {
          const padBase = new THREE.Mesh(
            new THREE.CylinderGeometry(1.6, 1.9, 0.32, 14),
            new THREE.MeshStandardMaterial({ color: '#272262', metalness: 0.45, roughness: 0.4 }),
          );
          padBase.position.y = 0.16;
          podGroup.add(padBase);
          clickMeshes.push(padBase);

          const padRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.48, 0.08, 6, 20),
            new THREE.MeshBasicMaterial({ color: PALETTE.neonCyan }),
          );
          padRing.rotation.x = Math.PI / 2;
          padRing.position.y = 0.34;
          podGroup.add(padRing);

          // Truss rocket gantry tower
          const gantryMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.7, roughness: 0.35 });
          for (const gx of [-1.05, -0.7]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 6), gantryMat);
            post.position.set(gx, 1.4, -0.45);
            podGroup.add(post);
          }
          const gantryArm = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.12), gantryMat);
          gantryArm.position.set(-0.55, 2.1, -0.25);
          podGroup.add(gantryArm);

          const rocketVehicle = new THREE.Group();
          rocketVehicle.position.y = 0.36;
          podGroup.add(rocketVehicle);

          const hull = new THREE.Mesh(
            new THREE.CylinderGeometry(0.36, 0.48, 1.45, 10),
            new THREE.MeshStandardMaterial({ color: PALETTE.cream, metalness: 0.45, roughness: 0.32 }),
          );
          hull.position.y = 0.94;
          rocketVehicle.add(hull);
          clickMeshes.push(hull);

          const nose = new THREE.Mesh(
            new THREE.ConeGeometry(0.36, 0.65, 10),
            new THREE.MeshStandardMaterial({
              color: PALETTE.neonMagenta,
              emissive: PALETTE.neonMagenta,
              emissiveIntensity: 0.35,
            }),
          );
          nose.position.y = 1.98;
          rocketVehicle.add(nose);
          clickMeshes.push(nose);

          const win = new THREE.Mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10),
            new THREE.MeshStandardMaterial({
              color: PALETTE.neonCyan,
              emissive: PALETTE.neonCyan,
              emissiveIntensity: 0.8,
            }),
          );
          win.rotation.x = Math.PI / 2;
          win.position.set(0, 1.15, 0.4);
          rocketVehicle.add(win);

          for (let i = 0; i < 3; i++) {
            const fin = new THREE.Mesh(
              new THREE.BoxGeometry(0.09, 0.48, 0.38),
              new THREE.MeshStandardMaterial({ color: PALETTE.alertRed, roughness: 0.4 }),
            );
            const ang = (i / 3) * Math.PI * 2;
            fin.position.set(Math.sin(ang) * 0.46, 0.4, Math.cos(ang) * 0.46);
            fin.rotation.y = ang;
            rocketVehicle.add(fin);
          }

          const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.32, 0.82, 8),
            new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
          );
          flame.rotation.x = Math.PI;
          flame.position.y = -0.15;
          flame.visible = false;
          rocketVehicle.add(flame);

          rocketVehicles.push({ vehicle: rocketVehicle, flame });
          break;
        }

        case 'campo-minado': {
          const base = createBaseTable(podGroup, '#272262', '#1E293B', PALETTE.neonCyan, 1.42);
          clickMeshes.push(base);

          const safeMat = new THREE.MeshStandardMaterial({
            color: PALETTE.neonCyan,
            emissive: PALETTE.neonCyan,
            emissiveIntensity: 0.48,
          });
          const mineMat = new THREE.MeshStandardMaterial({
            color: PALETTE.alertRed,
            emissive: PALETTE.alertRed,
            emissiveIntensity: 0.65,
          });
          for (let r = 0; r < 5; r++) {
            for (let c = 0; c < 5; c++) {
              const isMine = (r === 1 && c === 3) || (r === 3 && c === 1);
              const tile = new THREE.Mesh(
                new THREE.BoxGeometry(0.24, 0.06, 0.24),
                isMine ? mineMat : safeMat,
              );
              tile.position.set((c - 2) * 0.29, 0.94, (r - 2) * 0.29);
              podGroup.add(tile);
            }
          }
          break;
        }

        case 'plinko-gambiarra': {
          const base = createBaseTable(podGroup, '#272262', '#3B185F', PALETTE.neonCyan, 1.32);
          clickMeshes.push(base);

          const board = new THREE.Mesh(
            new THREE.BoxGeometry(1.55, 1.75, 0.14),
            new THREE.MeshStandardMaterial({ color: '#1E1138', roughness: 0.4 }),
          );
          board.position.set(0, 1.72, -0.12);
          podGroup.add(board);
          clickMeshes.push(board);

          const pegMat = new THREE.MeshBasicMaterial({ color: PALETTE.gold });
          for (let row = 0; row < 4; row++) {
            for (let col = 0; col <= row + 2; col++) {
              const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.12, 6), pegMat);
              peg.rotation.x = Math.PI / 2;
              peg.position.set((col - (row + 2) / 2) * 0.25, 2.25 - row * 0.3, -0.02);
              podGroup.add(peg);
            }
          }
          // Prize bins at bottom
          for (let b = 0; b < 5; b++) {
            const bin = new THREE.Mesh(
              new THREE.BoxGeometry(0.24, 0.18, 0.18),
              new THREE.MeshStandardMaterial({
                color: b === 2 ? PALETTE.neonMagenta : PALETTE.neonCyan,
                emissive: b === 2 ? PALETTE.neonMagenta : PALETTE.neonCyan,
                emissiveIntensity: 0.35,
              }),
            );
            bin.position.set((b - 2) * 0.28, 0.98, 0);
            podGroup.add(bin);
          }

          const chip = new THREE.Mesh(
            new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10),
            new THREE.MeshBasicMaterial({ color: PALETTE.neonMagenta }),
          );
          chip.rotation.x = Math.PI / 2;
          podGroup.add(chip);

          animatedUpdates.push((_dt, elapsed) => {
            const t = (elapsed * 0.85) % 1;
            chip.position.set(Math.sin(t * 14) * 0.42, 2.38 - t * 1.25, 0);
          });
          break;
        }

        case 'torre-engradado': {
          const base = createBaseTable(podGroup, '#3B185F', '#272262', PALETTE.gold, 1.32);
          clickMeshes.push(base);

          const crateColors = [PALETTE.gold, PALETTE.neonCyan, PALETTE.neonMagenta, PALETTE.winGreen];
          const bottleNeckMat = new THREE.MeshStandardMaterial({ color: '#16A34A', roughness: 0.25 });
          for (let i = 0; i < 6; i++) {
            const cx = Math.sin(i * 1.3) * 0.05;
            const cy = 1.05 + i * 0.28;
            const cz = Math.cos(i * 1.7) * 0.05;
            const crate = new THREE.Mesh(
              new THREE.BoxGeometry(0.56, 0.28, 0.56),
              new THREE.MeshStandardMaterial({
                color: crateColors[i % crateColors.length],
                roughness: 0.42,
              }),
            );
            crate.position.set(cx, cy, cz);
            crate.rotation.y = i * 0.22;
            podGroup.add(crate);
            clickMeshes.push(crate);

            // Bottles peeking out of the top crate
            if (i === 5) {
              for (const [bx, bz] of [
                [-0.14, -0.14],
                [0.14, -0.14],
                [-0.14, 0.14],
                [0.14, 0.14],
              ]) {
                const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.22, 6), bottleNeckMat);
                bottle.position.set(cx + bx, cy + 0.18, cz + bz);
                podGroup.add(bottle);
              }
            }
          }
          break;
        }

        case 'tigrao-sortudo':
        case 'bichao-3000': {
          const isTiger = gameId === 'tigrao-sortudo';
          const cabinetColor = isTiger ? '#F97316' : '#9333EA';
          const cabinet = new THREE.Mesh(
            new THREE.BoxGeometry(1.38, 2.15, 0.98),
            new THREE.MeshStandardMaterial({
              color: cabinetColor,
              emissive: cabinetColor,
              emissiveIntensity: 0.3,
              roughness: 0.32,
            }),
          );
          cabinet.position.y = 1.075;
          cabinet.castShadow = true;
          podGroup.add(cabinet);
          clickMeshes.push(cabinet);

          // Angled illuminated belly glass + button deck + crown topper
          const bellyGlass = new THREE.Mesh(
            new THREE.BoxGeometry(1.16, 0.55, 0.08),
            new THREE.MeshStandardMaterial({
              color: PALETTE.neonMagenta,
              emissive: PALETTE.neonMagenta,
              emissiveIntensity: 0.35,
              roughness: 0.18,
            }),
          );
          bellyGlass.position.set(0, 0.56, 0.49);
          bellyGlass.rotation.x = -0.12;
          podGroup.add(bellyGlass);

          const buttonDeck = new THREE.Mesh(
            new THREE.BoxGeometry(1.22, 0.14, 0.32),
            new THREE.MeshStandardMaterial({ color: '#1E1B4B', roughness: 0.35 }),
          );
          buttonDeck.position.set(0, 0.95, 0.58);
          buttonDeck.rotation.x = 0.22;
          podGroup.add(buttonDeck);
          for (let b = 0; b < 3; b++) {
            const btn = new THREE.Mesh(
              new THREE.CylinderGeometry(0.06, 0.06, 0.04, 8),
              new THREE.MeshBasicMaterial({ color: b === 1 ? PALETTE.gold : PALETTE.neonCyan }),
            );
            btn.position.set((b - 1) * 0.28, 1.03, 0.62);
            podGroup.add(btn);
          }

          const crownTop = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.32, 6), goldSafeMat);
          crownTop.position.set(0, 2.3, 0);
          podGroup.add(crownTop);

          // Chrome pull lever with red ball knob
          const leverArm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.62, 6), chromeMat);
          leverArm.position.set(0.78, 1.45, 0.1);
          leverArm.rotation.z = -0.25;
          podGroup.add(leverArm);
          const leverKnob = new THREE.Mesh(
            new THREE.SphereGeometry(0.09, 10, 8),
            new THREE.MeshStandardMaterial({ color: PALETTE.alertRed, emissive: PALETTE.alertRed, emissiveIntensity: 0.45 }),
          );
          leverKnob.position.set(0.86, 1.74, 0.1);
          podGroup.add(leverKnob);

          const screen = new THREE.Mesh(
            new THREE.BoxGeometry(1.12, 0.72, 0.12),
            new THREE.MeshBasicMaterial({ color: '#09090B' }),
          );
          screen.position.set(0, 1.46, 0.45);
          podGroup.add(screen);

          const reels: THREE.Mesh[] = [];
          const reelColors = [PALETTE.gold, PALETTE.neonMagenta, PALETTE.neonCyan];
          for (let i = 0; i < 3; i++) {
            const reel = new THREE.Mesh(
              new THREE.CylinderGeometry(0.21, 0.21, 0.24, 12),
              new THREE.MeshStandardMaterial({
                color: reelColors[i],
                emissive: reelColors[i],
                emissiveIntensity: 0.48,
              }),
            );
            reel.rotation.z = Math.PI / 2;
            reel.position.set((i - 1) * 0.33, 1.46, 0.48);
            podGroup.add(reel);
            reels.push(reel);
          }

          animatedUpdates.push((dt) => {
            reels.forEach((r, idx) => {
              r.rotation.x += dt * (2.5 + idx * 0.9);
            });
          });
          break;
        }

        case 'sinuca-boteco': {
          const woodMat = new THREE.MeshStandardMaterial({ color: '#7C2D12', roughness: 0.52 });
          const poolBase = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.26, 1.52), woodMat);
          poolBase.position.y = 0.76;
          poolBase.castShadow = true;
          podGroup.add(poolBase);
          clickMeshes.push(poolBase);

          // Brass corners
          for (const [bx, bz] of [
            [-1.24, -0.7],
            [1.24, -0.7],
            [-1.24, 0.7],
            [1.24, 0.7],
          ]) {
            const corner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.18), brassMat);
            corner.position.set(bx, 0.78, bz);
            podGroup.add(corner);
          }

          for (const [lx, lz] of [
            [-1.05, -0.58],
            [1.05, -0.58],
            [-1.05, 0.58],
            [1.05, 0.58],
          ]) {
            const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.64, 0.15), woodMat);
            leg.position.set(lx, 0.32, lz);
            podGroup.add(leg);
          }

          const poolFelt = new THREE.Mesh(
            new THREE.BoxGeometry(2.32, 0.04, 1.24),
            new THREE.MeshStandardMaterial({ color: PALETTE.feltGreen, roughness: 0.8 }),
          );
          poolFelt.position.y = 0.91;
          podGroup.add(poolFelt);
          clickMeshes.push(poolFelt);

          const pocketMat = new THREE.MeshBasicMaterial({ color: '#09090B' });
          for (const [px, pz] of [
            [-1.1, -0.56],
            [0, -0.58],
            [1.1, -0.56],
            [-1.1, 0.56],
            [0, 0.58],
            [1.1, 0.56],
          ]) {
            const pocket = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 8), pocketMat);
            pocket.position.set(px, 0.92, pz);
            podGroup.add(pocket);
          }

          const ballColors = [PALETTE.cream, PALETTE.gold, PALETTE.neonMagenta, PALETTE.neonCyan, '#18181B', PALETTE.alertRed];
          for (let i = 0; i < 6; i++) {
            const ball = new THREE.Mesh(
              new THREE.SphereGeometry(0.052, 8, 6),
              new THREE.MeshStandardMaterial({ color: ballColors[i], roughness: 0.2 }),
            );
            ball.position.set(i === 0 ? -0.65 : 0.4 + (i % 3) * 0.11, 0.975, i === 0 ? 0 : (Math.floor(i / 3) - 0.5) * 0.12);
            podGroup.add(ball);
          }

          const cue = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 1.4, 6), goldSafeMat);
          cue.position.set(-1.35, 0.72, 0.48);
          cue.rotation.z = -0.28;
          podGroup.add(cue);

          // Overhead 3-shade emerald billiard lamp
          const lampBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 0.08), brassMat);
          lampBar.position.set(0, 2.38, 0);
          podGroup.add(lampBar);
          for (const sx of [-0.58, 0, 0.58]) {
            const lampShade = new THREE.Mesh(
              new THREE.ConeGeometry(0.28, 0.22, 8),
              new THREE.MeshStandardMaterial({
                color: PALETTE.feltGreen,
                emissive: PALETTE.winGreen,
                emissiveIntensity: 0.35,
              }),
            );
            lampShade.position.set(sx, 2.25, 0);
            podGroup.add(lampShade);
          }
          break;
        }

        case 'dardo-no-dono': {
          const ped = createBaseTable(podGroup, '#3B1D75', '#1E1B4B', PALETTE.neonMagenta, 1.15);
          clickMeshes.push(ped);

          const stand = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, 1.4, 0.22),
            new THREE.MeshStandardMaterial({ color: '#312E81' }),
          );
          stand.position.set(0, 1.5, -0.24);
          podGroup.add(stand);

          // Hinged wooden dartboard cabinet with mini scoreboard doors
          const cabWood = new THREE.MeshStandardMaterial({ color: '#7C2D12', roughness: 0.55 });
          const cabBack = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.65, 0.12), cabWood);
          cabBack.position.set(0, 1.9, -0.08);
          podGroup.add(cabBack);
          for (const side of [-1, 1]) {
            const door = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.55, 0.08), cabWood);
            door.position.set(side * 0.96, 1.9, 0.06);
            door.rotation.y = side * -0.45;
            podGroup.add(door);
          }

          const dartTex = createDartboardTexture();
          disposables.push(dartTex);
          const board = new THREE.Mesh(
            new THREE.CylinderGeometry(0.72, 0.72, 0.1, 20),
            new THREE.MeshStandardMaterial({ map: dartTex, roughness: 0.35 }),
          );
          board.rotation.x = Math.PI / 2;
          board.position.set(0, 1.9, 0.03);
          podGroup.add(board);
          clickMeshes.push(board);

          const dart = new THREE.Mesh(
            new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6),
            new THREE.MeshBasicMaterial({ color: PALETTE.neonCyan }),
          );
          dart.rotation.x = Math.PI / 2;
          dart.position.set(0.15, 1.96, 0.18);
          podGroup.add(dart);

          animatedUpdates.push((dt) => {
            board.rotation.y += dt * 1.1;
          });
          break;
        }
      }
    }

    tableClickTargets.set(gameId, clickMeshes);
  }

  // 9. Dynamic Golden Spotlight Pillar for room.hotTable
  const hotPillarGroup = new THREE.Group();
  hotPillarGroup.visible = false;
  root.add(hotPillarGroup);

  const hotBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 3.6, 8.2, 18, 1, true),
    new THREE.MeshBasicMaterial({
      color: PALETTE.gold,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  hotBeam.position.y = 4.1;
  hotPillarGroup.add(hotBeam);

  const hotHalo = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.09, 6, 24),
    new THREE.MeshBasicMaterial({ color: PALETTE.gold }),
  );
  hotHalo.rotation.x = Math.PI / 2;
  hotHalo.position.y = 4.3;
  hotPillarGroup.add(hotHalo);

  const hotSign = createNeonSignBoard('MESA QUENTE', PALETTE.gold, 3.2, 0.85, '2X COFRE!');
  disposables.push(hotSign.texture);
  hotSign.mesh.position.y = 5.0;
  hotPillarGroup.add(hotSign.mesh);

  const triggerRocketCrash = () => {
    crashFlashTimer = 1.6;
    for (const r of rocketVehicles) {
      r.vehicle.visible = false;
      r.flame.visible = false;
    }
  };

  const getMoodColor = (mood: DonoMood): string => {
    switch (mood) {
      case 'bravo':
        return PALETTE.alertRed;
      case 'animado':
        return PALETTE.gold;
      case 'cansado':
        return '#94A3B8';
      case 'zoeiro':
      default:
        return PALETTE.neonMagenta;
    }
  };

  const update = (dt: number, elapsed: number, room: RoomState | null) => {
    const vaultActive = room?.phase === 'vault_event' || Boolean(room?.vaultEvent?.active);
    safeWheel.rotation.z += dt * (vaultActive ? 2.6 : 0.5);
    stageTrim.scale.setScalar(vaultActive ? 1 + Math.sin(elapsed * 8) * 0.04 : 1);

    holoRing1.rotation.x = Math.PI / 2 + Math.sin(elapsed * 1.1) * 0.35;
    holoRing1.rotation.y = elapsed * 0.9;
    holoRing2.rotation.x = Math.PI / 2 - Math.cos(elapsed * 1.3) * 0.4;
    holoRing2.rotation.z = -elapsed * 1.2;

    const moodSpeed = room?.donoMood === 'bravo' ? 8 : room?.donoMood === 'cansado' ? 1.8 : 4;
    donoGroup.position.y = 0.44 + Math.abs(Math.sin(elapsed * moodSpeed)) * 0.08;
    donoRightArm.rotation.z = -1.1 + Math.sin(elapsed * moodSpeed * 1.4) * 0.25;
    donoSuitMat.color.lerp(new THREE.Color(getMoodColor(room?.donoMood ?? 'zoeiro')), Math.min(1, dt * 4));

    if (crashFlashTimer > 0) crashFlashTimer = Math.max(0, crashFlashTimer - dt);
    const rocketPhase = room?.tables.rocket.phase;
    for (const r of rocketVehicles) {
      if (rocketPhase === 'flying' && crashFlashTimer <= 0) {
        const mult = room?.tables.rocket.currentMultiplier ?? 1;
        const targetY = Math.min(2.6, 0.36 + (mult - 1) * 0.35);
        r.vehicle.position.y = THREE.MathUtils.lerp(r.vehicle.position.y, targetY, Math.min(1, dt * 6));
        r.vehicle.position.x = Math.sin(elapsed * 32) * 0.04;
        r.flame.visible = true;
        r.flame.scale.set(1, 0.9 + Math.sin(elapsed * 30) * 0.35, 1);
      } else if (rocketPhase === 'crashed' || crashFlashTimer > 0) {
        r.vehicle.visible = false;
        r.flame.visible = false;
      } else {
        r.vehicle.visible = true;
        r.vehicle.position.y = THREE.MathUtils.lerp(
          r.vehicle.position.y,
          0.36 + Math.sin(elapsed * 2) * 0.04,
          Math.min(1, dt * 6),
        );
        r.vehicle.position.x = 0;
        r.flame.visible = false;
      }
    }

    for (const fn of animatedUpdates) {
      fn(dt, elapsed, room);
    }

    const hotTable: MvpTableId | null = room?.hotTable ?? null;
    if (hotTable && TABLE_POSITIONS[hotTable]) {
      const target = TABLE_POSITIONS[hotTable];
      hotPillarGroup.visible = true;
      hotPillarGroup.position.set(target.x, 0, target.z);
      hotHalo.rotation.z = elapsed * 1.6;
      hotSign.mesh.rotation.y = elapsed * 0.9;
      (hotBeam.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.sin(elapsed * 4) * 0.06;
    } else {
      hotPillarGroup.visible = false;
    }
  };

  const dispose = () => {
    for (const d of disposables) {
      d.dispose();
    }
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m.dispose();
      }
    });
  };

  return {
    root,
    floorMesh,
    tableClickTargets,
    mirrorClickTargets,
    jukeboxClickTargets,
    jukeboxWorldPos,
    colliders,
    stationCount,
    update,
    triggerRocketCrash,
    dispose,
  };
}
