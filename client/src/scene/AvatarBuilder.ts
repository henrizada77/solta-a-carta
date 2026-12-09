import * as THREE from 'three';
import {
  BODY_SIZE_SCALES,
  PALETTE,
  type AvatarConfig,
  type EyeStyleId,
  type MaterialFinishId,
  type MouthStyleId,
  type PlayerAnimState,
} from '@cassino/shared';

export interface AvatarRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  torso: THREE.Mesh;
  head: THREE.Mesh;
  facePatch: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  petGroup: THREE.Group | null;
  caloteGroup: THREE.Group | null;
  brokeHatMesh: THREE.Group | null;
  configKey: string;
  hasBrokeHat: boolean;
  isCaloteiro: boolean;
  petKind: string | null;
  hasCoinTrail: boolean;
  updateAnimation: (
    dt: number,
    elapsed: number,
    anim: PlayerAnimState,
    isMoving: boolean,
    emoteId: string | null,
  ) => void;
  dispose: () => void;
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  triggerChalk: () => void;
  update: (dt: number, elapsed: number, isMoving: boolean, emoteId: string | null) => void;
  dispose: () => void;
}

const FINISH_CACHE = new Map<string, THREE.CanvasTexture>();
const MOUTH_CACHE = new Map<string, THREE.CanvasTexture>();

function createSunsetTexture(baseHex: string): THREE.CanvasTexture {
  const key = `sunset:${baseHex}`;
  const existing = FINISH_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, PALETTE.neonMagenta);
  grad.addColorStop(0.5, baseHex);
  grad.addColorStop(1, PALETTE.gold);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  FINISH_CACHE.set(key, tex);
  return tex;
}

function createTileTexture(baseHex: string): THREE.CanvasTexture {
  const key = `tile:${baseHex}`;
  const existing = FINISH_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = PALETTE.cream;
  ctx.fillRect(0, 0, 128, 128);

  const size = 32;
  for (let y = 0; y < 128; y += size) {
    for (let x = 0; x < 128; x += size) {
      const even = ((x / size) + (y / size)) % 2 === 0;
      ctx.fillStyle = even ? baseHex : PALETTE.neonCyan;
      ctx.beginPath();
      ctx.moveTo(x + size / 2, y + 3);
      ctx.lineTo(x + size - 3, y + size / 2);
      ctx.lineTo(x + size / 2, y + size - 3);
      ctx.lineTo(x + 3, y + size / 2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = PALETTE.bgHall;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, size, size);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  FINISH_CACHE.set(key, tex);
  return tex;
}

function createOutfitTexture(outfitId: string | undefined, baseHex: string): THREE.CanvasTexture | null {
  if (!outfitId) return null;
  const key = `outfit:${outfitId}:${baseHex}`;
  const existing = FINISH_CACHE.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (outfitId === 'camisa-florida') {
    ctx.fillStyle = '#0D9488';
    ctx.fillRect(0, 0, 128, 128);
    const colors = [PALETTE.neonMagenta, PALETTE.gold, '#FF6B2B', PALETTE.cream];
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = colors[i % colors.length];
      const cx = ((i * 37) % 112) + 8;
      const cy = ((i * 53) % 112) + 8;
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(ang) * 5, cy + Math.sin(ang) * 5, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = PALETTE.gold;
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (outfitId === 'regata-banca-fc') {
    ctx.fillStyle = PALETTE.cream;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = baseHex;
    for (let x = 0; x < 128; x += 24) {
      ctx.fillRect(x, 0, 12, 128);
    }
    ctx.fillStyle = PALETTE.bgHall;
    ctx.fillRect(36, 36, 56, 52);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('10', 64, 64);
  } else if (outfitId === 'camisa-legging') {
    ctx.fillStyle = '#1E1B4B';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = PALETTE.neonMagenta;
    ctx.lineWidth = 6;
    for (let y = -32; y < 160; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y + 32);
      ctx.stroke();
    }
    ctx.strokeStyle = PALETTE.neonCyan;
    ctx.lineWidth = 3;
    for (let y = -20; y < 160; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y + 20);
      ctx.lineTo(128, y - 12);
      ctx.stroke();
    }
  } else if (outfitId === 'paleto-do-dono') {
    ctx.fillStyle = PALETTE.neonMagenta;
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = PALETTE.cream;
    ctx.beginPath();
    ctx.moveTo(48, 0);
    ctx.lineTo(80, 0);
    ctx.lineTo(64, 68);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = PALETTE.bgHall;
    ctx.fillRect(42, 0, 8, 72);
    ctx.fillRect(78, 0, 8, 72);
    ctx.fillStyle = PALETTE.gold;
    ctx.beginPath();
    ctx.arc(64, 82, 4, 0, Math.PI * 2);
    ctx.arc(64, 102, 4, 0, Math.PI * 2);
    ctx.fill();
  } else {
    return null;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  FINISH_CACHE.set(key, tex);
  return tex;
}

function createBodyMaterial(
  colorHex: string,
  finish: MaterialFinishId,
  outfitTex: THREE.CanvasTexture | null = null,
): THREE.MeshStandardMaterial {
  const baseColor = new THREE.Color(colorHex || PALETTE.neonMagenta);
  const rimEmissive = baseColor.clone().multiplyScalar(0.16);

  if (outfitTex) {
    return new THREE.MeshStandardMaterial({
      map: outfitTex,
      roughness: finish === 'neon' ? 0.25 : 0.38,
      metalness: finish === 'gold' ? 0.45 : 0.12,
      emissive: finish === 'neon' ? baseColor : rimEmissive,
      emissiveIntensity: finish === 'neon' ? 0.38 : 0.42,
    });
  }

  switch (finish) {
    case 'neon':
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.65,
        roughness: 0.2,
        metalness: 0.1,
      });
    case 'gold': {
      const goldTint = baseColor.clone().lerp(new THREE.Color(PALETTE.gold), 0.72);
      return new THREE.MeshStandardMaterial({
        color: goldTint,
        metalness: 0.85,
        roughness: 0.18,
        emissive: new THREE.Color('#6B4C00'),
        emissiveIntensity: 0.3,
      });
    }
    case 'sunset':
      return new THREE.MeshStandardMaterial({
        map: createSunsetTexture(colorHex),
        roughness: 0.3,
        metalness: 0.12,
        emissive: new THREE.Color(PALETTE.neonMagenta),
        emissiveIntensity: 0.18,
      });
    case 'tile':
      return new THREE.MeshStandardMaterial({
        map: createTileTexture(colorHex),
        roughness: 0.18,
        metalness: 0.08,
      });
    case 'matte':
    default:
      return new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.36,
        metalness: 0.06,
        emissive: rimEmissive,
        emissiveIntensity: 0.5,
      });
  }
}

function createStarMesh(radius: number, colorHex: string): THREE.Mesh {
  const shape = new THREE.Shape();
  const spikes = 5;
  const inner = radius * 0.46;
  for (let i = 0; i < spikes * 2; i++) {
    const r = i % 2 === 0 ? radius : inner;
    const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: false });
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.45,
    roughness: 0.25,
  });
  return new THREE.Mesh(geo, mat);
}

/** Crisp 512x512 mouth texture mapped on non-clipping front face patch (polygonOffset enabled) */
export function createMouthTexture(mouthStyle: MouthStyleId): THREE.CanvasTexture {
  const existing = MOUTH_CACHE.get(mouthStyle);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 512);

  const mouthY = 342;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (mouthStyle) {
    case 'grin': {
      // Mouth interior
      ctx.fillStyle = '#140B24';
      ctx.beginPath();
      ctx.arc(256, mouthY - 24, 84, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.closePath();
      ctx.fill();

      // Teeth row
      ctx.fillStyle = '#FFF8E7';
      ctx.beginPath();
      ctx.arc(256, mouthY - 24, 74, 0.16 * Math.PI, 0.84 * Math.PI);
      ctx.closePath();
      ctx.fill();

      // Tooth separations
      ctx.strokeStyle = 'rgba(20, 11, 36, 0.28)';
      ctx.lineWidth = 3;
      for (let i = -2; i <= 2; i++) {
        const a = Math.PI * 0.5 + i * 0.2;
        ctx.beginPath();
        ctx.moveTo(256 + Math.cos(a) * 74, mouthY - 24 + Math.sin(a) * 74);
        ctx.lineTo(256 + Math.cos(a) * 57, mouthY - 24 + Math.sin(a) * 57);
        ctx.stroke();
      }

      // Tongue hint
      ctx.fillStyle = 'rgba(255, 46, 136, 0.55)';
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 34, 34, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Lip line
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(256, mouthY - 24, 84, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();
      break;
    }
    case 'poker': {
      // Slight smirk instead of a dead straight line
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(186, mouthY + 12);
      ctx.quadraticCurveTo(256, mouthY - 6, 330, mouthY + 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(20, 11, 36, 0.3)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(206, mouthY + 26);
      ctx.quadraticCurveTo(256, mouthY + 18, 308, mouthY + 22);
      ctx.stroke();
      break;
    }
    case 'shout': {
      // Open mouth
      ctx.fillStyle = '#140B24';
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 10, 56, 64, 0, 0, Math.PI * 2);
      ctx.fill();

      // Throat shading
      ctx.fillStyle = 'rgba(59, 13, 36, 0.9)';
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 34, 38, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tongue
      ctx.fillStyle = PALETTE.neonMagenta;
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 50, 30, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(250, mouthY + 45, 12, 6, -0.3, 0, Math.PI * 2);
      ctx.fill();

      // Upper teeth
      ctx.fillStyle = '#FFF8E7';
      ctx.beginPath();
      ctx.moveTo(208, mouthY - 40);
      ctx.quadraticCurveTo(256, mouthY - 20, 304, mouthY - 40);
      ctx.lineTo(304, mouthY - 56);
      ctx.lineTo(208, mouthY - 56);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 11, 36, 0.25)';
      ctx.lineWidth = 3;
      for (let i = 1; i < 5; i++) {
        const x = 208 + i * 24;
        ctx.beginPath();
        ctx.moveTo(x, mouthY - 52);
        ctx.lineTo(x, mouthY - 40);
        ctx.stroke();
      }

      // Lip outline
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(256, mouthY + 10, 56, 64, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'toothpick': {
      // Confident crooked smirk with a highlighted lip
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(186, mouthY + 6);
      ctx.quadraticCurveTo(256, mouthY + 26, 324, mouthY - 10);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 248, 231, 0.45)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(196, mouthY + 2);
      ctx.quadraticCurveTo(256, mouthY + 18, 314, mouthY - 12);
      ctx.stroke();

      // Corner dimple
      ctx.fillStyle = '#140B24';
      ctx.beginPath();
      ctx.arc(320, mouthY - 6, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'tongue': {
      // Smile outline
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.arc(256, mouthY - 20, 76, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();

      // Tongue
      ctx.fillStyle = PALETTE.neonMagenta;
      ctx.strokeStyle = '#140B24';
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.roundRect(260, mouthY + 12, 54, 64, 28);
      ctx.fill();
      ctx.stroke();

      // Tongue highlight + centre crease
      ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(276, mouthY + 36, 10, 16, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20, 11, 36, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(287, mouthY + 24);
      ctx.lineTo(287, mouthY + 62);
      ctx.stroke();
      break;
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  MOUTH_CACHE.set(mouthStyle, tex);
  return tex;
}

/** Huge, non-clipping 3D sculpted eyes & eyebrows protruding cleanly at z ≈ 0.285..0.325 on r=0.31 head */
function buildSculptedEyes(eyeStyle: EyeStyleId): THREE.Group {
  const group = new THREE.Group();
  const scleraMat = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.15,
    emissive: '#FFFFFF',
    emissiveIntensity: 0.12,
  });
  const irisMat = new THREE.MeshStandardMaterial({ color: '#140B24', roughness: 0.12 });
  const shineMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
  const browMat = new THREE.MeshStandardMaterial({ color: '#140B24', roughness: 0.55 });
  const goldMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    emissive: PALETTE.gold,
    emissiveIntensity: 0.5,
    metalness: 0.7,
    roughness: 0.2,
  });

  const leftX = -0.108;
  const rightX = 0.108;
  const eyeY = 0.032;
  const eyeZ = 0.286;

  // Sculpted 3D eyebrows
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.078, 3, 6), browMat);
    brow.rotation.z = Math.PI / 2;
    if (eyeStyle === 'suspicious') {
      brow.rotation.z += side * -0.28;
      brow.position.set(side * 0.108, eyeY + 0.088, 0.282);
    } else if (eyeStyle === 'wide' || eyeStyle === 'broke') {
      brow.rotation.z += side * 0.22;
      brow.position.set(side * 0.108, eyeY + 0.118, 0.274);
    } else {
      brow.rotation.z += side * 0.1;
      brow.position.set(side * 0.108, eyeY + 0.102, 0.278);
    }
    group.add(brow);
  }

  const addGlossyEye = (ex: number, scale = 1, pupilScale = 1, halfLid = false) => {
    const socket = new THREE.Group();
    socket.position.set(ex, eyeY, eyeZ);
    socket.rotation.y = ex < 0 ? -0.22 : 0.22;

    // Eyeball
    const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.074 * scale, 18, 12), scleraMat);
    sclera.scale.set(1.0, 1.1, 0.58);
    socket.add(sclera);

    // Iris ring gets a warm inner tint so the eye reads as a real iris, not a dot.
    const irisRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.043 * pupilScale, 0.009 * pupilScale, 8, 18),
      new THREE.MeshStandardMaterial({ color: '#3B2A6B', roughness: 0.3 }),
    );
    irisRing.scale.set(1, 1.1, 1);
    irisRing.position.z = 0.032 * scale;
    socket.add(irisRing);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.046 * pupilScale, 14, 10), irisMat);
    iris.scale.set(1.0, 1.1, 0.5);
    iris.position.set(halfLid ? 0.012 : 0, 0, 0.032 * scale);
    socket.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.026 * pupilScale, 12, 8), irisMat);
    pupil.scale.set(1, 1.08, 0.5);
    pupil.position.set(halfLid ? 0.012 : 0, 0, 0.044 * scale);
    socket.add(pupil);

    const shineBig = new THREE.Mesh(new THREE.SphereGeometry(0.015 * pupilScale, 8, 6), shineMat);
    shineBig.position.set(-0.017 * pupilScale, 0.02 * pupilScale, 0.05 * scale);
    socket.add(shineBig);

    const shineSmall = new THREE.Mesh(new THREE.SphereGeometry(0.0075 * pupilScale, 6, 5), shineMat);
    shineSmall.position.set(0.015 * pupilScale, -0.015 * pupilScale, 0.05 * scale);
    socket.add(shineSmall);

    // Upper lid rim gives the eye an eyelid instead of a floating sphere.
    const lidRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.072 * scale, 0.009, 6, 16, Math.PI * 1.05),
      browMat,
    );
    lidRim.rotation.z = Math.PI * 0.97;
    lidRim.scale.set(1, 1.08, 1);
    lidRim.position.z = 0.014;
    socket.add(lidRim);

    if (halfLid) {
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.062, 0.085), browMat);
      lid.position.set(0, 0.044, 0.02);
      socket.add(lid);
    }

    group.add(socket);
  };

  switch (eyeStyle) {
    case 'classic':
      addGlossyEye(leftX, 1.0, 1.0);
      addGlossyEye(rightX, 1.0, 1.0);
      break;
    case 'suspicious':
      addGlossyEye(leftX, 0.96, 0.9, true);
      addGlossyEye(rightX, 0.96, 0.9, true);
      break;
    case 'wide':
      addGlossyEye(leftX, 1.18, 0.55);
      addGlossyEye(rightX, 1.18, 0.55);
      break;
    case 'dollar': {
      for (const ex of [leftX, rightX]) {
        const socket = new THREE.Group();
        socket.position.set(ex, eyeY, eyeZ);
        socket.rotation.y = ex < 0 ? -0.22 : 0.22;
        const bg = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), irisMat);
        bg.scale.set(1, 1.1, 0.45);
        socket.add(bg);
        const vert = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.11, 0.03), goldMat);
        vert.position.z = 0.025;
        socket.add(vert);
        const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.02, 0.03), goldMat);
        topBar.position.set(0, 0.032, 0.025);
        const midBar = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.02, 0.03), goldMat);
        midBar.position.set(0, 0, 0.025);
        const botBar = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.02, 0.03), goldMat);
        botBar.position.set(0, -0.032, 0.025);
        socket.add(topBar, midBar, botBar);
        group.add(socket);
      }
      break;
    }
    case 'star': {
      for (const ex of [leftX, rightX]) {
        const socket = new THREE.Group();
        socket.position.set(ex, eyeY, eyeZ);
        socket.rotation.y = ex < 0 ? -0.22 : 0.22;
        const bg = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 8), scleraMat);
        bg.scale.set(1, 1.1, 0.45);
        socket.add(bg);
        const star = createStarMesh(0.062, PALETTE.gold);
        star.position.z = 0.022;
        socket.add(star);
        group.add(socket);
      }
      break;
    }
    case 'broke': {
      const redMat = new THREE.MeshStandardMaterial({
        color: PALETTE.alertRed,
        emissive: PALETTE.alertRed,
        emissiveIntensity: 0.35,
      });
      for (const ex of [leftX, rightX]) {
        const socket = new THREE.Group();
        socket.position.set(ex, eyeY, eyeZ + 0.015);
        socket.rotation.y = ex < 0 ? -0.22 : 0.22;
        for (const angle of [Math.PI / 4, -Math.PI / 4]) {
          const bar = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.095, 3, 6), redMat);
          bar.rotation.z = angle;
          socket.add(bar);
        }
        group.add(socket);
      }
      break;
    }
    case 'wink': {
      addGlossyEye(leftX, 1.0, 1.0);
      const winkSocket = new THREE.Group();
      winkSocket.position.set(rightX, eyeY, eyeZ + 0.015);
      winkSocket.rotation.y = 0.22;
      const top = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.068, 3, 6), browMat);
      top.rotation.z = 1.15;
      top.position.set(0, 0.02, 0);
      const bot = new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.068, 3, 6), browMat);
      bot.rotation.z = -1.15;
      bot.position.set(0, -0.02, 0);
      winkSocket.add(top, bot);
      group.add(winkSocket);
      break;
    }
  }

  // Sockets are the animatable eyeball groups (brows are flat meshes) — used for blinking.
  group.userData.sockets = group.children.filter((child) => child instanceof THREE.Group);
  return group;
}

const EMOTE_EXPRESSIONS: Record<string, [EyeStyleId, MouthStyleId]> = {
  'to-de-olho': ['suspicious', 'poker'],
  'e-mentira': ['suspicious', 'shout'],
  'cade-dinheiro': ['dollar', 'shout'],
  'vai-que-e-tua': ['star', 'grin'],
  quebrei: ['broke', 'shout'],
  'ta-bom-eu-sei': ['wink', 'tongue'],
  'ai-meu-deus': ['wide', 'shout'],
  'fala-dono': ['star', 'grin'],
};

function buildHair(hairId: string | undefined, baseColor: string): THREE.Group | null {
  if (!hairId) return null;
  const group = new THREE.Group();
  const hairColor = new THREE.Color(baseColor);
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor.clone().multiplyScalar(0.6),
    roughness: 0.58,
    metalness: 0.05,
    emissive: hairColor.clone().multiplyScalar(0.14),
    emissiveIntensity: 0.5,
  });

  // Shared skull cap so every hairstyle covers the scalp the same way.
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.325, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    hairMat,
  );
  cap.position.y = 0.02;
  cap.scale.set(1.01, 1.02, 1.03);
  group.add(cap);

  switch (hairId) {
    case 'topete-guarana': {
      for (let i = 0; i < 3; i++) {
        const tuft = new THREE.Mesh(
          new THREE.ConeGeometry(0.085 - i * 0.018, 0.24 + i * 0.03, 6),
          hairMat,
        );
        tuft.position.set(-0.05 + i * 0.06, 0.3 + i * 0.02, 0.03);
        tuft.rotation.z = -0.25 + i * 0.18;
        tuft.rotation.x = -0.2;
        group.add(tuft);
      }
      break;
    }
    case 'juba-leao': {
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2;
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), hairMat);
        puff.position.set(
          Math.cos(angle) * 0.27,
          0.06 + Math.sin(i * 1.7) * 0.03,
          Math.sin(angle) * 0.27,
        );
        puff.scale.set(1, 0.92, 1);
        group.add(puff);
      }
      const crest = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hairMat);
      crest.position.set(0, 0.28, -0.02);
      group.add(crest);
      break;
    }
    case 'franja-boteco': {
      for (let i = 0; i < 5; i++) {
        const strand = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.16, 4), hairMat);
        strand.position.set(-0.17 + i * 0.085, 0.16, 0.245);
        strand.rotation.x = 2.9;
        strand.rotation.z = (i - 2) * 0.16;
        group.add(strand);
      }
      break;
    }
    default:
      break;
  }

  return group;
}

function buildHeadCosmetic(
  headId: string | undefined,
  baseColor: string,
  hasBrokeHat: boolean,
): THREE.Group | null {
  // Head radius is 0.31
  if (hasBrokeHat) {
    const group = new THREE.Group();
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.27, 0.46, 10),
      new THREE.MeshStandardMaterial({ color: '#78716C', roughness: 0.85 }),
    );
    cone.position.y = 0.38;
    cone.rotation.z = 0.14;
    group.add(cone);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.245, 0.268, 0.08, 10),
      new THREE.MeshStandardMaterial({
        color: PALETTE.alertRed,
        emissive: PALETTE.alertRed,
        emissiveIntensity: 0.45,
      }),
    );
    band.position.y = 0.22;
    band.rotation.z = 0.14;
    group.add(band);
    return group;
  }

  if (!headId) return null;
  const group = new THREE.Group();

  switch (headId) {
    case 'bone-aba-torta': {
      const capMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.4 });
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.324, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        capMat,
      );
      crown.position.y = 0.04;
      group.add(crown);
      const button = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 8, 6),
        new THREE.MeshStandardMaterial({ color: PALETTE.gold }),
      );
      button.position.y = 0.365;
      group.add(button);
      // Curved visor instead of a flat plank
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.3, 0.035, 18, 1, false, -0.9, 1.8),
        new THREE.MeshStandardMaterial({ color: PALETTE.neonCyan, roughness: 0.35 }),
      );
      brim.position.set(0.02, 0.14, 0.16);
      brim.rotation.x = 0.28;
      brim.rotation.y = 0.06;
      group.add(brim);

      const visorTrim = new THREE.Mesh(
        new THREE.TorusGeometry(0.29, 0.012, 6, 20, 1.7),
        new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.4 }),
      );
      visorTrim.position.set(0.02, 0.14, 0.16);
      visorTrim.rotation.x = Math.PI / 2 + 0.28;
      visorTrim.rotation.z = -0.9;
      group.add(visorTrim);
      break;
    }
    case 'bandana-ninja': {
      const bandMat = new THREE.MeshStandardMaterial({
        color: PALETTE.neonMagenta,
        emissive: PALETTE.neonMagenta,
        emissiveIntensity: 0.32,
        roughness: 0.38,
      });
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.322, 0.322, 0.1, 16), bandMat);
      band.position.y = 0.13;
      group.add(band);
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.075, 0.04),
        new THREE.MeshStandardMaterial({ color: PALETTE.cream, metalness: 0.75, roughness: 0.2 }),
      );
      plate.position.set(0, 0.135, 0.312);
      group.add(plate);
      for (const side of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.28, 0.03), bandMat);
        tail.position.set(side * 0.09, 0.06, -0.34);
        tail.rotation.x = 0.52;
        tail.rotation.z = side * 0.35;
        group.add(tail);
      }
      break;
    }
    case 'bucket-hat-neon': {
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.31, 0.22, 14),
        new THREE.MeshStandardMaterial({ color: '#1E1B4B', roughness: 0.42 }),
      );
      crown.position.y = 0.28;
      group.add(crown);
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.31, 0.44, 0.065, 14),
        new THREE.MeshStandardMaterial({
          color: PALETTE.neonCyan,
          emissive: PALETTE.neonCyan,
          emissiveIntensity: 0.42,
          roughness: 0.25,
        }),
      );
      brim.position.y = 0.17;
      group.add(brim);
      break;
    }
    case 'cartola-magico': {
      const darkMat = new THREE.MeshStandardMaterial({ color: PALETTE.bgHall, roughness: 0.42 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.04, 16), darkMat);
      brim.position.y = 0.23;
      group.add(brim);
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.26, 0.26, 0.08, 16),
        new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.75, roughness: 0.22 }),
      );
      band.position.y = 0.28;
      group.add(band);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.245, 0.36, 16), darkMat);
      top.position.y = 0.46;
      group.add(top);

      // Satin shine + ribbon bow
      const sheen = new THREE.Mesh(
        new THREE.CylinderGeometry(0.268, 0.268, 0.055, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: '#6D28D9', transparent: true, opacity: 0.45 }),
      );
      sheen.position.y = 0.56;
      group.add(sheen);

      const bowMat = new THREE.MeshStandardMaterial({
        color: PALETTE.neonMagenta,
        emissive: PALETTE.neonMagenta,
        emissiveIntensity: 0.35,
        roughness: 0.3,
      });
      for (const side of [-1, 1]) {
        const bow = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), bowMat);
        bow.scale.set(1.25, 0.78, 0.8);
        bow.position.set(side * 0.07, 0.31, 0.27);
        group.add(bow);
      }
      break;
    }
    case 'coroa-papelao': {
      const goldMat = new THREE.MeshStandardMaterial({
        color: PALETTE.gold,
        metalness: 0.72,
        roughness: 0.26,
        emissive: '#6B4C00',
        emissiveIntensity: 0.3,
      });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.25, 0.12, 12), goldMat);
      base.position.y = 0.28;
      group.add(base);
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.262, 0.022, 6, 20),
        new THREE.MeshStandardMaterial({ color: '#B45309', metalness: 0.8, roughness: 0.3 }),
      );
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.235;
      group.add(band);

      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.16, 4), goldMat);
        spike.position.set(Math.cos(a) * 0.21, 0.4, Math.sin(a) * 0.21);
        group.add(spike);

        const jewel = new THREE.Mesh(
          new THREE.SphereGeometry(0.028, 8, 6),
          new THREE.MeshStandardMaterial({
            color: i % 2 === 0 ? PALETTE.neonMagenta : PALETTE.neonCyan,
            emissive: i % 2 === 0 ? PALETTE.neonMagenta : PALETTE.neonCyan,
            emissiveIntensity: 0.55,
            roughness: 0.25,
          }),
        );
        jewel.position.set(Math.cos(a) * 0.262, 0.235, Math.sin(a) * 0.262);
        group.add(jewel);
      }
      group.rotation.z = -0.1;
      break;
    }
  }
  return group;
}

function buildFaceCosmetic(faceId: string | undefined): THREE.Group | null {
  if (!faceId) return null;
  const group = new THREE.Group();

  switch (faceId) {
    case 'bigode-agiota': {
      const mat = new THREE.MeshStandardMaterial({ color: '#271A14', roughness: 0.75 });
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.11, 4, 8), mat);
        wing.position.set(side * 0.072, -0.055, 0.315);
        wing.rotation.z = Math.PI / 2 + side * -0.28;
        group.add(wing);
      }
      break;
    }
    case 'oculos-juliete': {
      const lensMat = new THREE.MeshStandardMaterial({
        color: PALETTE.neonMagenta,
        emissive: PALETTE.neonCyan,
        emissiveIntensity: 0.55,
        metalness: 0.85,
        roughness: 0.14,
      });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.125, 0.07), lensMat);
      visor.position.set(0, 0.035, 0.325);
      group.add(visor);
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.46, 0.032, 0.32),
        new THREE.MeshStandardMaterial({ color: PALETTE.cream, metalness: 0.65, roughness: 0.25 }),
      );
      frame.position.set(0, 0.09, 0.16);
      group.add(frame);
      break;
    }
    case 'oculos-pixelado': {
      const darkMat = new THREE.MeshStandardMaterial({ color: '#09090B', roughness: 0.25 });
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.055), darkMat);
      bridge.position.set(0, 0.06, 0.335);
      group.add(bridge);
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.1, 0.055), darkMat);
        lens.position.set(side * 0.115, 0.025, 0.335);
        group.add(lens);
        const shine = new THREE.Mesh(
          new THREE.BoxGeometry(0.048, 0.028, 0.06),
          new THREE.MeshBasicMaterial({ color: PALETTE.cream }),
        );
        shine.position.set(side * 0.115 - 0.025, 0.04, 0.338);
        group.add(shine);
      }
      break;
    }
    case 'monoculo-milionario': {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.082, 0.016, 8, 16),
        new THREE.MeshStandardMaterial({ color: PALETTE.gold, metalness: 0.9, roughness: 0.18 }),
      );
      ring.position.set(0.11, 0.035, 0.328);
      group.add(ring);
      const glass = new THREE.Mesh(
        new THREE.CircleGeometry(0.072, 14),
        new THREE.MeshStandardMaterial({
          color: PALETTE.neonCyan,
          transparent: true,
          opacity: 0.35,
          roughness: 0.1,
        }),
      );
      glass.position.set(0.11, 0.035, 0.328);
      group.add(glass);
      break;
    }
    case 'oculos-aviador-dourado': {
      const goldMat = new THREE.MeshStandardMaterial({
        color: PALETTE.gold,
        metalness: 0.92,
        roughness: 0.16,
      });
      const amber = new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        emissive: '#B45309',
        emissiveIntensity: 0.35,
        metalness: 0.7,
        roughness: 0.1,
        transparent: true,
        opacity: 0.85,
      });
      for (const side of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.011, 8, 20), goldMat);
        rim.scale.set(1.25, 1, 1);
        rim.position.set(side * 0.11, 0.036, 0.325);
        group.add(rim);

        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.072, 18), amber);
        lens.scale.set(1.25, 1, 1);
        lens.position.set(side * 0.11, 0.036, 0.322);
        group.add(lens);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.02), goldMat);
        arm.position.set(side * 0.275, 0.052, 0.24);
        arm.rotation.y = side * 0.5;
        group.add(arm);
      }
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.014, 0.02), goldMat);
      bridge.position.set(0, 0.05, 0.33);
      group.add(bridge);
      break;
    }
    case 'piercing-sobrancelha': {
      const silver = new THREE.MeshStandardMaterial({
        color: '#E5E7EB',
        metalness: 0.95,
        roughness: 0.12,
      });
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 14), silver);
      hoop.position.set(-0.15, 0.152, 0.276);
      hoop.rotation.x = -0.4;
      hoop.rotation.y = -0.35;
      group.add(hoop);

      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), silver);
      stud.position.set(0.155, 0.145, 0.274);
      group.add(stud);
      break;
    }
  }

  return group;
}

function buildPetMesh(petId: string): THREE.Group {
  const group = new THREE.Group();

  if (petId === 'tigrinho-pelucia') {
    const orangeMat = new THREE.MeshStandardMaterial({ color: '#FF7A1A', roughness: 0.5 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: '#140B24', roughness: 0.75 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.15, 4, 10), orangeMat);
    body.rotation.x = Math.PI / 2;
    body.position.y = 0.14;
    group.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), orangeMat);
    head.position.set(0, 0.29, 0.1);
    group.add(head);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.08, 4), orangeMat);
      ear.position.set(side * 0.075, 0.41, 0.1);
      group.add(ear);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.045), stripeMat);
      stripe.position.set(0, 0.16, side * 0.05);
      group.add(stripe);
    }
  } else if (petId === 'caramelo-lowpoly') {
    const caramelMat = new THREE.MeshStandardMaterial({ color: '#D9822B', roughness: 0.58 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1F1612', roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.34), caramelMat);
    body.position.y = 0.16;
    group.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.17, 0.18), caramelMat);
    head.position.set(0, 0.28, 0.15);
    group.add(head);
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.1), caramelMat);
    snout.position.set(0, 0.24, 0.25);
    group.add(snout);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.03), darkMat);
    nose.position.set(0, 0.26, 0.3);
    group.add(nose);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.15, 0.04), caramelMat);
    tail.position.set(0, 0.24, -0.18);
    tail.rotation.x = -0.6;
    group.add(tail);
    for (const [lx, lz] of [
      [-0.07, 0.1],
      [0.07, 0.1],
      [-0.07, -0.1],
      [0.07, -0.1],
    ]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.05), caramelMat);
      leg.position.set(lx, 0.06, lz);
      group.add(leg);
    }
  } else {
    const die = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.24, 0.24),
      new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.3 }),
    );
    die.position.y = 0.2;
    group.add(die);
    const pipMat = new THREE.MeshBasicMaterial({ color: PALETTE.bgHall });
    const pip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.25), pipMat);
    pip.position.y = 0.2;
    group.add(pip);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.12, 5),
        new THREE.MeshStandardMaterial({ color: PALETTE.neonCyan }),
      );
      leg.position.set(side * 0.06, 0.06, 0);
      group.add(leg);
    }
  }

  return group;
}

function buildCaloteChain(): THREE.Group {
  const group = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({
    color: PALETTE.alertRed,
    emissive: PALETTE.alertRed,
    emissiveIntensity: 0.78,
    roughness: 0.28,
    metalness: 0.45,
  });

  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 0), redMat);
  ball.position.set(-0.38, 0.19, -0.36);
  group.add(ball);

  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 5), redMat);
  chain.position.set(-0.23, 0.16, -0.18);
  chain.rotation.z = 0.9;
  chain.rotation.y = 0.75;
  group.add(chain);

  return group;
}

export function buildAvatar(
  config: AvatarConfig,
  options?: { hasBrokeHat?: boolean; isCaloteiro?: boolean },
): AvatarRig {
  const hasBrokeHat = Boolean(options?.hasBrokeHat);
  const isCaloteiro = Boolean(options?.isCaloteiro);
  const sizeScale = BODY_SIZE_SCALES[config.bodySize] ?? BODY_SIZE_SCALES.md;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(sizeScale.radius, sizeScale.height, sizeScale.radius);
  root.add(bodyGroup);

  const outfitTex = createOutfitTexture(config.equipped.outfit, config.color);
  const torsoMat = createBodyMaterial(config.color, config.materialFinish, outfitTex);

  // Skin is independent from the outfit colour so avatars stop looking monochrome.
  const skinHex = config.skinTone || config.color;
  const skinBase = new THREE.Color(skinHex);
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinBase,
    roughness: 0.46,
    metalness: 0.03,
    emissive: skinBase.clone().multiplyScalar(0.09),
    emissiveIntensity: 0.5,
  });
  const gloveMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.3 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#1E1B4B', roughness: 0.55 });
  const goldBuckleMat = new THREE.MeshStandardMaterial({
    color: PALETTE.gold,
    metalness: 0.85,
    roughness: 0.2,
  });

  // Sculpted Hoodie / Jacket Torso + Rounded Hem + Belt & Gold Buckle
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.42, 6, 14), torsoMat);
  torso.position.y = 0.77;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const hem = new THREE.Mesh(
    new THREE.TorusGeometry(0.24, 0.04, 8, 16),
    new THREE.MeshStandardMaterial({ color: '#1E1B4B', roughness: 0.45 }),
  );
  hem.rotation.x = Math.PI / 2;
  hem.position.y = 0.56;
  bodyGroup.add(hem);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.045), goldBuckleMat);
  buckle.position.set(0, 0.56, 0.26);
  bodyGroup.add(buckle);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.2, 0.042, 8, 16),
    new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.4 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.09;
  bodyGroup.add(collar);

  // Bigger Glossy Vinyl-Toy Head (r = 0.31) + Side Ears
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.31, 24, 20), skinMat);
  head.scale.set(1.05, 0.98, 1.02);
  head.position.y = 1.44;
  head.castShadow = true;
  bodyGroup.add(head);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), skinMat);
    ear.scale.set(0.62, 1, 0.86);
    ear.position.set(side * 0.305, -0.01, 0);
    head.add(ear);

    const innerEar = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 8),
      new THREE.MeshStandardMaterial({
        color: skinBase.clone().multiplyScalar(0.72),
        roughness: 0.6,
      }),
    );
    innerEar.scale.set(0.45, 1, 0.8);
    innerEar.position.set(side * 0.328, -0.012, 0.006);
    head.add(innerEar);
  }

  // Rosy 3D cheek blush discs
  const blushMat = new THREE.MeshBasicMaterial({
    color: PALETTE.neonMagenta,
    transparent: true,
    opacity: 0.42,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const side of [-1, 1]) {
    const blush = new THREE.Mesh(new THREE.CircleGeometry(0.045, 14), blushMat);
    blush.position.set(side * 0.165, -0.042, 0.268);
    blush.rotation.y = side * 0.48;
    head.add(blush);
  }

  // Glossy vinyl button nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), skinMat);
  nose.scale.set(0.88, 0.92, 1.18);
  nose.position.set(0, 0.004, 0.3);
  head.add(nose);

  // HUGE 3D Sculpted Eyes + Eyebrows
  let activeEyeStyle: EyeStyleId = config.eyeStyle;
  let eyeGroup = buildSculptedEyes(activeEyeStyle);
  head.add(eyeGroup);

  // Non-clipping Mouth Patch (24x20 segments, r = 0.318, polygonOffset)
  let activeMouthStyle: MouthStyleId = config.mouthStyle;
  const mouthMat = new THREE.MeshBasicMaterial({
    map: createMouthTexture(activeMouthStyle),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const facePatch = new THREE.Mesh(
    new THREE.SphereGeometry(0.318, 24, 20, Math.PI * 0.5 - 0.62, 1.24, Math.PI * 0.5 - 0.55, 1.1),
    mouthMat,
  );
  head.add(facePatch);

  // Optional 3D toothpick mesh for 'toothpick' mouth
  let toothpickMesh: THREE.Mesh | null = null;
  if (config.mouthStyle === 'toothpick') {
    toothpickMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.006, 0.14, 6),
      new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.4 }),
    );
    toothpickMesh.position.set(0.11, -0.105, 0.31);
    toothpickMesh.rotation.z = -1.15;
    toothpickMesh.rotation.x = 0.4;
    head.add(toothpickMesh);
  }

  if (config.equipped.outfit === 'paleto-do-dono') {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.068, 0.045), goldBuckleMat);
    tie.position.set(0, 1.07, 0.25);
    tie.rotation.z = 0.12;
    bodyGroup.add(tie);
  }

  const hairGroup = buildHair(config.equipped.hair, config.color);
  if (hairGroup) head.add(hairGroup);

  const headCosmetic = buildHeadCosmetic(config.equipped.head, config.color, hasBrokeHat);
  if (headCosmetic) head.add(headCosmetic);

  const faceCosmetic = buildFaceCosmetic(config.equipped.face);
  if (faceCosmetic) head.add(faceCosmetic);

  // Thicker Smooth Arms, Cuffs & Cute Rounded Gloves
  const makeArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, 1.0, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), skinMat);
    pivot.add(shoulder);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 4, 10), skinMat);
    arm.position.y = -0.18;
    arm.castShadow = true;
    pivot.add(arm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.048, 10), pantsMat);
    cuff.position.y = -0.31;
    pivot.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), skinMat);
    hand.scale.set(1, 0.95, 1.05);
    hand.position.y = -0.38;
    pivot.add(hand);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.032, 3, 8), skinMat);
    thumb.position.set(side * -0.062, -0.395, 0.032);
    thumb.rotation.z = side * 0.95;
    thumb.rotation.x = 0.38;
    pivot.add(thumb);

    const wristband = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.013, 6, 14), gloveMat);
    wristband.rotation.x = Math.PI / 2;
    wristband.position.y = -0.335;
    pivot.add(wristband);

    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  bodyGroup.add(leftArm, rightArm);

  // Thicker Legs & Chunky Two-Tone Sneakers
  const sneakerBodyMat = new THREE.MeshStandardMaterial({ color: config.color, roughness: 0.35 });
  const sneakerSoleMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.38 });
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, 0.46, 0);

    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.22, 4, 10), pantsMat);
    leg.position.y = -0.16;
    leg.castShadow = true;
    pivot.add(leg);

    const ankle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.066, 0.05, 10), sneakerSoleMat);
    ankle.position.y = -0.315;
    pivot.add(ankle);

    const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.1, 4, 12), sneakerBodyMat);
    shoeUpper.rotation.x = Math.PI / 2;
    shoeUpper.scale.set(1.02, 1, 0.9);
    shoeUpper.position.set(0, -0.358, 0.048);
    pivot.add(shoeUpper);

    const toeCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 9), sneakerSoleMat);
    toeCap.scale.set(1, 0.78, 0.72);
    toeCap.position.set(0, -0.362, 0.128);
    pivot.add(toeCap);

    const shoeSole = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.13, 3, 10), sneakerSoleMat);
    shoeSole.rotation.x = Math.PI / 2;
    shoeSole.scale.set(1.55, 1, 1);
    shoeSole.position.set(0, -0.415, 0.048);
    pivot.add(shoeSole);

    return pivot;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyGroup.add(leftLeg, rightLeg);

  // Accessories (refitted to r=0.31 / thicker torso)
  if (config.equipped.accessory === 'colar-dado-gigante') {
    const chain = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.02, 6, 14), goldBuckleMat);
    chain.rotation.x = Math.PI / 2 + 0.3;
    chain.position.set(0, 1.07, 0.06);
    bodyGroup.add(chain);
    const die = new THREE.Mesh(
      new THREE.BoxGeometry(0.125, 0.125, 0.125),
      new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.3 }),
    );
    die.position.set(0, 0.93, 0.29);
    die.rotation.y = 0.4;
    bodyGroup.add(die);
  } else if (config.equipped.accessory === 'relogio-ouro-falso') {
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.08, 10), goldBuckleMat);
    watch.position.y = -0.31;
    rightArm.add(watch);
  } else if (config.equipped.accessory === 'taco-sinuca-neon') {
    const cue = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.035, 1.35, 8),
      new THREE.MeshStandardMaterial({
        color: PALETTE.neonCyan,
        emissive: PALETTE.neonCyan,
        emissiveIntensity: 0.52,
        roughness: 0.28,
      }),
    );
    cue.position.set(0, 0.88, -0.3);
    cue.rotation.z = 0.55;
    bodyGroup.add(cue);
  }

  const petKind = config.equipped.pet ?? null;
  let petGroup: THREE.Group | null = null;
  if (petKind) {
    petGroup = buildPetMesh(petKind);
    petGroup.position.set(0.68, 0, -0.35);
    root.add(petGroup);
  }

  let caloteGroup: THREE.Group | null = null;
  if (isCaloteiro) {
    caloteGroup = buildCaloteChain();
    root.add(caloteGroup);
  }

  let currentActiveEmote: string | null = null;
  let nextBlinkAt = performance.now() + 1800 + Math.random() * 2800;
  let blinkEndsAt = 0;

  const setFaceExpression = (eye: EyeStyleId, mouth: MouthStyleId) => {
    if (eye !== activeEyeStyle) {
      activeEyeStyle = eye;
      head.remove(eyeGroup);
      eyeGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
      eyeGroup = buildSculptedEyes(eye);
      head.add(eyeGroup);
    }
    if (mouth !== activeMouthStyle) {
      activeMouthStyle = mouth;
      mouthMat.map = createMouthTexture(mouth);
      mouthMat.needsUpdate = true;
      if (toothpickMesh) toothpickMesh.visible = mouth === 'toothpick';
    }
  };

  const updateAnimation = (
    dt: number,
    elapsed: number,
    anim: PlayerAnimState,
    isMoving: boolean,
    emoteId: string | null,
  ) => {
    const effectiveAnim: PlayerAnimState = isMoving && !emoteId ? 'walk' : anim;

    if (emoteId !== currentActiveEmote) {
      currentActiveEmote = emoteId;
      const expr = emoteId ? EMOTE_EXPRESSIONS[emoteId] : undefined;
      if (expr) setFaceExpression(expr[0], expr[1]);
      else setFaceExpression(config.eyeStyle, config.mouthStyle);
    }

    // Cartoon blink with a little random delay so every avatar feels alive.
    const nowMs = performance.now();
    if (nowMs >= nextBlinkAt) {
      blinkEndsAt = nowMs + 120;
      nextBlinkAt = nowMs + 2200 + Math.random() * 3800;
    }
    const blinkTarget = nowMs < blinkEndsAt ? 0.12 : 1;
    const blinkBlend = Math.min(1, dt * 26);
    for (const socket of (eyeGroup.userData.sockets as THREE.Group[] | undefined) ?? []) {
      socket.scale.y = THREE.MathUtils.lerp(socket.scale.y, blinkTarget, blinkBlend);
    }

    let targetBodyY = 0;
    let targetBodyRotX = 0;
    let targetBodyRotY = 0;
    let targetBodyRotZ = 0;
    let leftArmX = 0;
    let rightArmX = 0;
    let leftArmZ = 0.16;
    let rightArmZ = -0.16;
    let leftLegX = 0;
    let rightLegX = 0;
    let headRotX = 0;
    let headRotY = 0;
    let headRotZ = 0;

    if (emoteId) {
      switch (emoteId) {
        case 'to-de-olho': {
          targetBodyRotX = 0.16;
          rightArmX = -2.0;
          rightArmZ = -0.45;
          leftArmX = 0.25;
          headRotY = Math.sin(elapsed * 4.5) * 0.42;
          break;
        }
        case 'e-mentira': {
          targetBodyRotX = 0.22;
          rightArmX = -1.65;
          rightArmZ = -0.1 + Math.sin(elapsed * 14) * 0.12;
          leftArmZ = 0.5;
          headRotY = Math.sin(elapsed * 12) * 0.24;
          break;
        }
        case 'cade-dinheiro': {
          targetBodyY = Math.abs(Math.sin(elapsed * 10)) * 0.12;
          leftArmX = -1.15 + Math.sin(elapsed * 14) * 0.35;
          rightArmX = -1.15 - Math.sin(elapsed * 14) * 0.35;
          leftArmZ = 0.35;
          rightArmZ = -0.35;
          headRotZ = Math.sin(elapsed * 7) * 0.14;
          break;
        }
        case 'vai-que-e-tua': {
          targetBodyY = Math.abs(Math.sin(elapsed * 9.5)) * 0.28;
          leftArmZ = 2.6 + Math.sin(elapsed * 12) * 0.3;
          rightArmZ = -2.6 - Math.sin(elapsed * 12) * 0.3;
          targetBodyRotY = Math.sin(elapsed * 4.5) * 0.25;
          break;
        }
        case 'quebrei': {
          targetBodyY = -0.22;
          targetBodyRotX = 0.28;
          leftLegX = -0.35;
          rightLegX = -0.35;
          leftArmX = -2.4;
          rightArmX = -2.4;
          leftArmZ = -0.35;
          rightArmZ = 0.35;
          headRotX = 0.35;
          break;
        }
        case 'ta-bom-eu-sei': {
          leftArmZ = 0.95 + Math.sin(elapsed * 4) * 0.12;
          rightArmZ = -0.95 - Math.sin(elapsed * 4) * 0.12;
          leftArmX = -0.45;
          rightArmX = -0.45;
          headRotZ = 0.28 * Math.sin(elapsed * 3.5);
          break;
        }
        case 'ai-meu-deus': {
          targetBodyY = Math.abs(Math.sin(elapsed * 12)) * 0.18;
          leftArmX = -2.1;
          rightArmX = -2.1;
          leftArmZ = -0.25;
          rightArmZ = 0.25;
          headRotZ = Math.sin(elapsed * 14) * 0.18;
          break;
        }
        case 'fala-dono': {
          targetBodyY = Math.abs(Math.sin(elapsed * 6)) * 0.09;
          rightArmX = -1.85;
          rightArmZ = -0.3 + Math.sin(elapsed * 8) * 0.2;
          leftArmZ = 0.45;
          headRotX = -0.15;
          break;
        }
        default: {
          targetBodyY = Math.sin(elapsed * 7) * 0.08;
          leftArmZ = 1.4;
          rightArmZ = -1.4;
        }
      }
    } else if (effectiveAnim === 'walk') {
      const freq = elapsed * 10;
      const swing = Math.sin(freq) * 0.68;
      leftLegX = swing;
      rightLegX = -swing;
      leftArmX = -swing * 0.85;
      rightArmX = swing * 0.85;
      targetBodyY = Math.abs(Math.sin(freq)) * 0.065;
    } else if (effectiveAnim === 'sit') {
      targetBodyY = -0.24;
      leftLegX = -1.15;
      rightLegX = -1.15;
      leftArmX = -0.45;
      rightArmX = -0.45;
    } else if (effectiveAnim === 'win') {
      targetBodyY = Math.abs(Math.sin(elapsed * 8.5)) * 0.26;
      leftArmZ = 2.6;
      rightArmZ = -2.6;
      headRotZ = Math.sin(elapsed * 10) * 0.14;
    } else if (effectiveAnim === 'lose') {
      targetBodyY = -0.16;
      targetBodyRotX = 0.24;
      leftArmX = 0.3;
      rightArmX = 0.3;
      headRotZ = 0.22;
    } else {
      targetBodyY = Math.sin(elapsed * 2.6) * 0.025;
      leftArmZ = 0.16 + Math.sin(elapsed * 2.6) * 0.03;
      rightArmZ = -0.16 - Math.sin(elapsed * 2.6) * 0.03;
      leftArmX = Math.sin(elapsed * 1.7) * 0.05;
      rightArmX = -Math.sin(elapsed * 1.7) * 0.05;
      headRotY = Math.sin(elapsed * 0.85) * 0.18;
      headRotZ = Math.sin(elapsed * 0.62) * 0.05;
    }

    const blend = Math.min(1, dt * 15);
    bodyGroup.position.y = THREE.MathUtils.lerp(bodyGroup.position.y, targetBodyY, blend);
    bodyGroup.rotation.x = THREE.MathUtils.lerp(bodyGroup.rotation.x, targetBodyRotX, blend);
    bodyGroup.rotation.y = THREE.MathUtils.lerp(bodyGroup.rotation.y, targetBodyRotY, blend);
    bodyGroup.rotation.z = THREE.MathUtils.lerp(bodyGroup.rotation.z, targetBodyRotZ, blend);
    leftArm.rotation.x = THREE.MathUtils.lerp(leftArm.rotation.x, leftArmX, blend);
    rightArm.rotation.x = THREE.MathUtils.lerp(rightArm.rotation.x, rightArmX, blend);
    leftArm.rotation.z = THREE.MathUtils.lerp(leftArm.rotation.z, leftArmZ, blend);
    rightArm.rotation.z = THREE.MathUtils.lerp(rightArm.rotation.z, rightArmZ, blend);
    leftLeg.rotation.x = THREE.MathUtils.lerp(leftLeg.rotation.x, leftLegX, blend);
    rightLeg.rotation.x = THREE.MathUtils.lerp(rightLeg.rotation.x, rightLegX, blend);
    head.rotation.x = THREE.MathUtils.lerp(head.rotation.x, headRotX, blend);
    head.rotation.y = THREE.MathUtils.lerp(head.rotation.y, headRotY, blend);
    head.rotation.z = THREE.MathUtils.lerp(head.rotation.z, headRotZ, blend);

    // Breathing squash on the torso
    const breathe = 0.5 + 0.5 * Math.sin(elapsed * 2.2);
    torso.scale.set(1 + breathe * 0.014, 1 + breathe * 0.02, 1 + breathe * 0.014);

    if (petGroup) {
      const bob = Math.abs(Math.sin(elapsed * 4.5)) * 0.12;
      petGroup.position.y = bob;
      petGroup.rotation.y = Math.sin(elapsed * 2) * 0.38;
    }
    if (caloteGroup) {
      caloteGroup.rotation.y = Math.sin(elapsed * 1.8) * 0.12;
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

  return {
    root,
    bodyGroup,
    torso,
    head,
    facePatch,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    petGroup,
    caloteGroup,
    brokeHatMesh: headCosmetic,
    configKey: JSON.stringify(config),
    hasBrokeHat,
    isCaloteiro,
    petKind,
    hasCoinTrail: config.equipped.effect === 'rastro-fichas',
    updateAnimation,
    dispose,
  };
}

export function buildFirstPersonHands(config: AvatarConfig): FirstPersonHandsRig {
  const root = new THREE.Group();
  const sleeveMat = createBodyMaterial(config.color, config.materialFinish, null);
  const cuffMat = new THREE.MeshStandardMaterial({ color: PALETTE.bgHall, roughness: 0.45 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.3 });

  const makeHand = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.34, -0.26, -0.46);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.072, 0.34, 10), sleeveMat);
    forearm.rotation.x = Math.PI * 0.36;
    forearm.rotation.z = side * -0.18;
    pivot.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.048, 10), cuffMat);
    cuff.rotation.x = Math.PI * 0.36;
    cuff.rotation.z = side * -0.18;
    cuff.position.set(side * -0.025, 0.06, -0.12);
    pivot.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), gloveMat);
    hand.position.set(side * -0.035, 0.085, -0.17);
    pivot.add(hand);

    if (side === 1 && config.equipped.accessory === 'relogio-ouro-falso') {
      const watch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.078, 0.078, 0.06, 10),
        new THREE.MeshStandardMaterial({
          color: PALETTE.gold,
          metalness: 0.9,
          roughness: 0.16,
          emissive: '#6B4C00',
          emissiveIntensity: 0.4,
        }),
      );
      watch.rotation.x = Math.PI * 0.36;
      watch.position.set(-0.02, 0.045, -0.09);
      pivot.add(watch);
    }

    return pivot;
  };

  const leftHand = makeHand(-1);
  const rightHand = makeHand(1);
  root.add(leftHand, rightHand);

  // Blue chalk cube prop on right hand during triggerChalk()
  const chalkCube = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.055, 0.055),
    new THREE.MeshStandardMaterial({
      color: '#00B4FF',
      emissive: '#00F0FF',
      emissiveIntensity: 0.45,
      roughness: 0.6,
    }),
  );
  chalkCube.position.set(-0.035, 0.12, -0.19);
  chalkCube.visible = false;
  rightHand.add(chalkCube);

  let chalkUntil = 0;

  const triggerChalk = () => {
    chalkUntil = performance.now() + 1400;
  };

  const update = (dt: number, elapsed: number, isMoving: boolean, emoteId: string | null) => {
    const blend = Math.min(1, dt * 14);
    const isChalking = performance.now() < chalkUntil;
    chalkCube.visible = isChalking;

    let ly = -0.26;
    let ry = -0.26;
    let lz = -0.46;
    let rz = -0.46;
    let lrx = 0;
    let rrx = 0;

    if (isChalking) {
      ly = -0.14;
      lz = -0.42;
      ry = -0.12 + Math.sin(elapsed * 26) * 0.04;
      rz = -0.4 + Math.cos(elapsed * 26) * 0.04;
      lrx = 0.25;
      rrx = 0.45;
    } else if (emoteId) {
      if (emoteId === 'vai-que-e-tua' || emoteId === 'ai-meu-deus') {
        ly = -0.12 + Math.abs(Math.sin(elapsed * 10)) * 0.08;
        ry = -0.12 + Math.abs(Math.cos(elapsed * 10)) * 0.08;
        lrx = 0.45;
        rrx = 0.45;
      } else if (emoteId === 'e-mentira' || emoteId === 'fala-dono') {
        ry = -0.14;
        rz = -0.62;
        rrx = 0.38;
      } else {
        ly = -0.18 + Math.sin(elapsed * 10) * 0.05;
        ry = -0.18 - Math.sin(elapsed * 10) * 0.05;
      }
    } else if (isMoving) {
      ly = -0.26 + Math.sin(elapsed * 11) * 0.032;
      ry = -0.26 - Math.sin(elapsed * 11) * 0.032;
      lz = -0.46 + Math.cos(elapsed * 11) * 0.028;
      rz = -0.46 - Math.cos(elapsed * 11) * 0.028;
    } else {
      ly = -0.26 + Math.sin(elapsed * 2.4) * 0.009;
      ry = -0.26 + Math.sin(elapsed * 2.4 + 0.5) * 0.009;
    }

    leftHand.position.y = THREE.MathUtils.lerp(leftHand.position.y, ly, blend);
    rightHand.position.y = THREE.MathUtils.lerp(rightHand.position.y, ry, blend);
    leftHand.position.z = THREE.MathUtils.lerp(leftHand.position.z, lz, blend);
    rightHand.position.z = THREE.MathUtils.lerp(rightHand.position.z, rz, blend);
    leftHand.rotation.x = THREE.MathUtils.lerp(leftHand.rotation.x, lrx, blend);
    rightHand.rotation.x = THREE.MathUtils.lerp(rightHand.rotation.x, rrx, blend);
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

  return { root, triggerChalk, update, dispose };
}
