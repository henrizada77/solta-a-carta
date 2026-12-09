export const POOL_TABLE_W = 680;
export const POOL_TABLE_H = 360;
export const POOL_RAIL = 32;
export const POOL_BALL_R = 11;
export const POOL_POCKET_R = 22;

export interface PoolPocketDef {
  id: number;
  x: number;
  y: number;
  label: string;
}

export const POOL_POCKETS: readonly PoolPocketDef[] = [
  { id: 0, x: POOL_RAIL + 3, y: POOL_RAIL + 3, label: 'Sup-Esq' },
  { id: 1, x: POOL_TABLE_W / 2, y: POOL_RAIL - 2, label: 'Sup-Meio' },
  { id: 2, x: POOL_TABLE_W - POOL_RAIL - 3, y: POOL_RAIL + 3, label: 'Sup-Dir' },
  { id: 3, x: POOL_RAIL + 3, y: POOL_TABLE_H - POOL_RAIL - 3, label: 'Inf-Esq' },
  { id: 4, x: POOL_TABLE_W / 2, y: POOL_TABLE_H - POOL_RAIL + 2, label: 'Inf-Meio' },
  { id: 5, x: POOL_TABLE_W - POOL_RAIL - 3, y: POOL_TABLE_H - POOL_RAIL - 3, label: 'Inf-Dir' },
];

export type PoolBallGroup = 'cue' | 'solid' | 'stripe' | 'eight';

export interface PoolBallState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  stripe: boolean;
  pocketed: boolean;
  group: PoolBallGroup;
}

export interface PoolSimResult {
  endBalls: PoolBallState[];
  pocketedIds: number[];
  pocketMap: Record<number, number>;
  firstHitId: number | null;
  scratched: boolean;
  hitCushion: boolean;
  steps: number;
}

export interface PoolAimPreview {
  impactX: number;
  impactY: number;
  hitBallId: number | null;
  targetDirX: number;
  targetDirY: number;
  cueDeflectX: number;
  cueDeflectY: number;
}

export function clonePoolBalls(balls: readonly PoolBallState[]): PoolBallState[] {
  return balls.map((b) => ({ ...b }));
}

export function createInitialPoolRack(): PoolBallState[] {
  const cx = 472;
  const cy = POOL_TABLE_H / 2;
  const dx = POOL_BALL_R * 1.82;
  const dy = POOL_BALL_R * 2.15;

  return [
    {
      id: 0,
      x: 175,
      y: cy,
      vx: 0,
      vy: 0,
      color: '#FFF8E7',
      stripe: false,
      pocketed: false,
      group: 'cue',
    },
    // Row 1 (lead ball)
    {
      id: 1,
      x: cx - dx,
      y: cy,
      vx: 0,
      vy: 0,
      color: '#FFD13B',
      stripe: false,
      pocketed: false,
      group: 'solid',
    },
    // Row 2
    {
      id: 9,
      x: cx,
      y: cy - dy * 0.52,
      vx: 0,
      vy: 0,
      color: '#FF6B2B',
      stripe: true,
      pocketed: false,
      group: 'stripe',
    },
    {
      id: 2,
      x: cx,
      y: cy + dy * 0.52,
      vx: 0,
      vy: 0,
      color: '#00F0FF',
      stripe: false,
      pocketed: false,
      group: 'solid',
    },
    // Row 3 (8-ball dead center)
    {
      id: 10,
      x: cx + dx,
      y: cy - dy,
      vx: 0,
      vy: 0,
      color: '#A855F7',
      stripe: true,
      pocketed: false,
      group: 'stripe',
    },
    {
      id: 8,
      x: cx + dx,
      y: cy,
      vx: 0,
      vy: 0,
      color: '#18181B',
      stripe: false,
      pocketed: false,
      group: 'eight',
    },
    {
      id: 3,
      x: cx + dx,
      y: cy + dy,
      vx: 0,
      vy: 0,
      color: '#FF2E88',
      stripe: false,
      pocketed: false,
      group: 'solid',
    },
    // Back anchor stripe
    {
      id: 11,
      x: cx + dx * 2,
      y: cy,
      vx: 0,
      vy: 0,
      color: '#22C55E',
      stripe: true,
      pocketed: false,
      group: 'stripe',
    },
  ];
}

export function findSafeCueSpot(balls: readonly PoolBallState[]): { x: number; y: number } {
  const candidates: Array<[number, number]> = [
    [175, POOL_TABLE_H / 2],
    [140, POOL_TABLE_H / 2],
    [175, POOL_TABLE_H / 2 - 44],
    [175, POOL_TABLE_H / 2 + 44],
    [135, POOL_TABLE_H / 2 - 56],
    [135, POOL_TABLE_H / 2 + 56],
    [215, POOL_TABLE_H / 2],
  ];
  for (const [cx, cy] of candidates) {
    const blocked = balls.some(
      (b) => b.id !== 0 && !b.pocketed && Math.hypot(b.x - cx, b.y - cy) < POOL_BALL_R * 2.25,
    );
    if (!blocked) return { x: cx, y: cy };
  }
  return { x: 110, y: POOL_TABLE_H / 2 };
}

export interface StepPoolTickResult {
  moving: boolean;
  newlyPocketed: Array<{ ballId: number; pocketIndex: number }>;
  ballClacks: number;
  cushionHits: number;
  firstHitId: number | null;
}

export function stepPoolBalls(balls: PoolBallState[], friction = 0.985): StepPoolTickResult {
  const minX = POOL_RAIL + POOL_BALL_R;
  const maxX = POOL_TABLE_W - POOL_RAIL - POOL_BALL_R;
  const minY = POOL_RAIL + POOL_BALL_R;
  const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R;
  const substeps = 2;

  const newlyPocketed: Array<{ ballId: number; pocketIndex: number }> = [];
  let ballClacks = 0;
  let cushionHits = 0;
  let firstHitId: number | null = null;

  for (let sub = 0; sub < substeps; sub++) {
    for (const b of balls) {
      if (b.pocketed) continue;
      b.x += b.vx / substeps;
      b.y += b.vy / substeps;

      // Pocket capture check before wall bounce
      let pocketedNow = false;
      for (const p of POOL_POCKETS) {
        if (Math.hypot(b.x - p.x, b.y - p.y) < POOL_POCKET_R) {
          b.pocketed = true;
          b.vx = 0;
          b.vy = 0;
          b.x = p.x;
          b.y = p.y;
          newlyPocketed.push({ ballId: b.id, pocketIndex: p.id });
          pocketedNow = true;
          break;
        }
      }
      if (pocketedNow) continue;

      // Cushion bounce
      if (b.x < minX) {
        b.x = minX;
        b.vx = Math.abs(b.vx) * 0.82;
        cushionHits += 1;
      } else if (b.x > maxX) {
        b.x = maxX;
        b.vx = -Math.abs(b.vx) * 0.82;
        cushionHits += 1;
      }
      if (b.y < minY) {
        b.y = minY;
        b.vy = Math.abs(b.vy) * 0.82;
        cushionHits += 1;
      } else if (b.y > maxY) {
        b.y = maxY;
        b.vy = -Math.abs(b.vy) * 0.82;
        cushionHits += 1;
      }
    }

    // Equal-mass elastic circle-circle collisions
    const minDist = POOL_BALL_R * 2;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (a.pocketed) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]!;
        if (b.pocketed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 0 || dist >= minDist) continue;

        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.505;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal < 0) {
          const restitution = 0.94;
          const jImpulse = (-(1 + restitution) * velAlongNormal) / 2;
          a.vx -= jImpulse * nx;
          a.vy -= jImpulse * ny;
          b.vx += jImpulse * nx;
          b.vy += jImpulse * ny;
          ballClacks += 1;
          if (firstHitId === null) {
            if (a.id === 0) firstHitId = b.id;
            else if (b.id === 0) firstHitId = a.id;
          }
        }
      }
    }
  }

  let moving = false;
  for (const b of balls) {
    if (b.pocketed) continue;
    b.vx *= friction;
    b.vy *= friction;
    if (Math.hypot(b.vx, b.vy) < 0.055) {
      b.vx = 0;
      b.vy = 0;
    } else {
      moving = true;
    }
  }

  return { moving, newlyPocketed, ballClacks, cushionHits, firstHitId };
}

export function simulatePoolShot(
  initialBalls: readonly PoolBallState[],
  angle: number,
  rawPower: number,
): PoolSimResult {
  const power = Math.min(1, Math.max(0.08, Number.isFinite(rawPower) ? rawPower : 0.6));
  const safeAngle = Number.isFinite(angle) ? angle : 0;
  const balls = clonePoolBalls(initialBalls);
  const cue = balls.find((b) => b.id === 0);
  if (cue) {
    if (cue.pocketed) {
      const spot = findSafeCueSpot(balls);
      cue.x = spot.x;
      cue.y = spot.y;
      cue.pocketed = false;
    }
    const speed = 4.6 + power * 18.4;
    cue.vx = Math.cos(safeAngle) * speed;
    cue.vy = Math.sin(safeAngle) * speed;
  }

  const pocketedIds: number[] = [];
  const pocketMap: Record<number, number> = {};
  let firstHitId: number | null = null;
  let hitCushion = false;
  let steps = 0;

  for (let s = 0; s < 440; s++) {
    steps = s + 1;
    const tick = stepPoolBalls(balls);
    if (firstHitId === null && tick.firstHitId !== null) {
      firstHitId = tick.firstHitId;
    }
    if (tick.cushionHits > 0) hitCushion = true;
    for (const p of tick.newlyPocketed) {
      if (!pocketedIds.includes(p.ballId)) {
        pocketedIds.push(p.ballId);
        pocketMap[p.ballId] = p.pocketIndex;
      }
    }
    if (!tick.moving) break;
  }

  for (const b of balls) {
    b.vx = 0;
    b.vy = 0;
  }

  return {
    endBalls: balls,
    pocketedIds,
    pocketMap,
    firstHitId,
    scratched: pocketedIds.includes(0),
    hitCushion,
    steps,
  };
}

export function computeAimPreview(
  balls: readonly PoolBallState[],
  angle: number,
): PoolAimPreview {
  const cue = balls.find((b) => b.id === 0);
  const cx = cue?.x ?? 175;
  const cy = cue?.y ?? POOL_TABLE_H / 2;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  let bestT = Infinity;
  let hitBall: PoolBallState | null = null;
  const sumR = POOL_BALL_R * 2;

  for (const b of balls) {
    if (b.id === 0 || b.pocketed) continue;
    const ocx = cx - b.x;
    const ocy = cy - b.y;
    const bCoef = ocx * dx + ocy * dy;
    const cCoef = ocx * ocx + ocy * ocy - sumR * sumR;
    const disc = bCoef * bCoef - cCoef;
    if (disc < 0) continue;
    const t = -bCoef - Math.sqrt(disc);
    if (t > 0 && t < bestT) {
      bestT = t;
      hitBall = b;
    }
  }

  // Wall distance fallback
  const minX = POOL_RAIL + POOL_BALL_R;
  const maxX = POOL_TABLE_W - POOL_RAIL - POOL_BALL_R;
  const minY = POOL_RAIL + POOL_BALL_R;
  const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R;
  let wallT = 600;
  if (dx > 1e-5) wallT = Math.min(wallT, (maxX - cx) / dx);
  else if (dx < -1e-5) wallT = Math.min(wallT, (minX - cx) / dx);
  if (dy > 1e-5) wallT = Math.min(wallT, (maxY - cy) / dy);
  else if (dy < -1e-5) wallT = Math.min(wallT, (minY - cy) / dy);

  if (hitBall && bestT <= wallT) {
    const impactX = cx + dx * bestT;
    const impactY = cy + dy * bestT;
    const tLen = Math.hypot(hitBall.x - impactX, hitBall.y - impactY) || 1;
    const tx = (hitBall.x - impactX) / tLen;
    const ty = (hitBall.y - impactY) / tLen;
    // Perpendicular cue deflection direction
    const dot = dx * tx + dy * ty;
    let qx = dx - dot * tx;
    let qy = dy - dot * ty;
    const qLen = Math.hypot(qx, qy);
    if (qLen > 0.05) {
      qx /= qLen;
      qy /= qLen;
    } else {
      qx = 0;
      qy = 0;
    }
    return {
      impactX,
      impactY,
      hitBallId: hitBall.id,
      targetDirX: tx,
      targetDirY: ty,
      cueDeflectX: qx,
      cueDeflectY: qy,
    };
  }

  const clampedT = Math.max(0, wallT);
  return {
    impactX: cx + dx * clampedT,
    impactY: cy + dy * clampedT,
    hitBallId: null,
    targetDirX: 0,
    targetDirY: 0,
    cueDeflectX: 0,
    cueDeflectY: 0,
  };
}

export function computeNpcPoolShot(
  balls: readonly PoolBallState[],
  targetGroup: 'solid' | 'stripe' | 'eight',
): { angle: number; power: number; calledPocket: number } {
  const cue = balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue) {
    return { angle: 0, power: 0.62, calledPocket: 2 };
  }

  let targets = balls.filter((b) => !b.pocketed && b.group === targetGroup);
  if (targets.length === 0) {
    targets = balls.filter((b) => !b.pocketed && b.group === 'eight');
  }
  if (targets.length === 0) {
    targets = balls.filter((b) => !b.pocketed && b.id !== 0);
  }

  let bestScore = -Infinity;
  let bestAngle = 0;
  let bestPower = 0.66;
  let bestPocket = 2;

  for (const ball of targets) {
    for (const pocket of POOL_POCKETS) {
      const toPocketX = pocket.x - ball.x;
      const toPocketY = pocket.y - ball.y;
      const distToPocket = Math.hypot(toPocketX, toPocketY) || 1;
      const dirX = toPocketX / distToPocket;
      const dirY = toPocketY / distToPocket;

      // Ghost cue contact point behind target ball
      const ghostX = ball.x - dirX * (POOL_BALL_R * 2);
      const ghostY = ball.y - dirY * (POOL_BALL_R * 2);
      const toGhostX = ghostX - cue.x;
      const toGhostY = ghostY - cue.y;
      const distCueToGhost = Math.hypot(toGhostX, toGhostY) || 1;
      const cueDirX = toGhostX / distCueToGhost;
      const cueDirY = toGhostY / distCueToGhost;

      // Straighter cut angles score much higher
      const alignment = cueDirX * dirX + cueDirY * dirY;
      if (alignment < 0.15) continue;

      const shotAngle = Math.atan2(toGhostY, toGhostX);
      const preview = computeAimPreview(balls, shotAngle);
      const clearLine = preview.hitBallId === ball.id ? 2.5 : -2.0;
      const score = alignment * 4 + clearLine - (distToPocket + distCueToGhost) / 280;

      if (score > bestScore) {
        bestScore = score;
        bestAngle = shotAngle;
        bestPower = Math.min(0.86, Math.max(0.45, 0.44 + (distToPocket + distCueToGhost) / 680));
        bestPocket = pocket.id;
      }
    }
  }

  if (bestScore === -Infinity && targets[0]) {
    bestAngle = Math.atan2(targets[0].y - cue.y, targets[0].x - cue.x);
  }

  // Slight realistic boteco jitter so Zé plays well without being an unbreakable aimbot
  const jitter = (Math.random() - 0.5) * 0.075;
  return {
    angle: Number((bestAngle + jitter).toFixed(3)),
    power: Number(bestPower.toFixed(2)),
    calledPocket: bestPocket,
  };
}
