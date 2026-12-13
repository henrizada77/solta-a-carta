export const POOL_TABLE_W = 680;
export const POOL_TABLE_H = 360;
export const POOL_RAIL = 32;
export const POOL_BALL_R = 10.5;
export const POOL_POCKET_R = 20;
export const POOL_KITCHEN_MAX_X = 185;
export const POOL_FOOT_SPOT_X = 468;
export const POOL_FOOT_SPOT_Y = POOL_TABLE_H / 2;

export type PoolBallInHandMode = 'none' | 'kitchen' | 'anywhere';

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

const BALL_COLORS: Record<number, string> = {
  0: '#FFF8E7',
  1: '#FACC15',
  2: '#2563EB',
  3: '#EF4444',
  4: '#7C3AED',
  5: '#F97316',
  6: '#16A34A',
  7: '#991B1B',
  8: '#111827',
  9: '#FACC15',
  10: '#2563EB',
  11: '#EF4444',
  12: '#7C3AED',
  13: '#F97316',
  14: '#16A34A',
  15: '#991B1B',
};

const RACK_ROWS: readonly (readonly number[])[] = [
  [1],
  [9, 2],
  [10, 8, 3],
  [4, 11, 5, 12],
  [6, 13, 7, 14, 15],
];

export function computePoolShotSpeed(rawPower: number): number {
  const power = Math.min(1, Math.max(0.08, Number.isFinite(rawPower) ? rawPower : 0.6));
  return 4.5 + power * 21.5;
}

export function clonePoolBalls(balls: readonly PoolBallState[]): PoolBallState[] {
  return balls.map((b) => ({ ...b }));
}

export function createInitialPoolRack(): PoolBallState[] {
  const balls: PoolBallState[] = [
    {
      id: 0,
      x: 172,
      y: POOL_FOOT_SPOT_Y,
      vx: 0,
      vy: 0,
      color: BALL_COLORS[0]!,
      stripe: false,
      pocketed: false,
      group: 'cue',
    },
  ];

  const dx = POOL_BALL_R * Math.sqrt(3) * 1.03;
  const dy = POOL_BALL_R * 2.06;

  RACK_ROWS.forEach((row, rowIdx) => {
    const x = POOL_FOOT_SPOT_X + rowIdx * dx;
    const startY = POOL_FOOT_SPOT_Y - ((row.length - 1) * dy) / 2;
    row.forEach((id, colIdx) => {
      balls.push({
        id,
        x: Number(x.toFixed(2)),
        y: Number((startY + colIdx * dy).toFixed(2)),
        vx: 0,
        vy: 0,
        color: BALL_COLORS[id] ?? '#FFD13B',
        stripe: id >= 9,
        pocketed: false,
        group: id === 8 ? 'eight' : id <= 7 ? 'solid' : 'stripe',
      });
    });
  });

  return balls;
}

export function isValidCuePosition(
  balls: readonly PoolBallState[],
  x: number,
  y: number,
  kitchenOnly = false,
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const minX = POOL_RAIL + POOL_BALL_R + 2;
  const maxX = kitchenOnly ? POOL_KITCHEN_MAX_X : POOL_TABLE_W - POOL_RAIL - POOL_BALL_R - 2;
  const minY = POOL_RAIL + POOL_BALL_R + 2;
  const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R - 2;

  if (x < minX || x > maxX || y < minY || y > maxY) return false;

  for (const p of POOL_POCKETS) {
    if (Math.hypot(x - p.x, y - p.y) < POOL_POCKET_R + POOL_BALL_R * 0.6) {
      return false;
    }
  }

  for (const b of balls) {
    if (b.id === 0 || b.pocketed) continue;
    if (Math.hypot(x - b.x, y - b.y) < POOL_BALL_R * 2.08) {
      return false;
    }
  }

  return true;
}

export function findSafeCueSpot(
  balls: readonly PoolBallState[],
  kitchenOnly = false,
): { x: number; y: number } {
  const candidates: Array<[number, number]> = [
    [172, POOL_FOOT_SPOT_Y],
    [140, POOL_FOOT_SPOT_Y],
    [172, POOL_FOOT_SPOT_Y - 46],
    [172, POOL_FOOT_SPOT_Y + 46],
    [130, POOL_FOOT_SPOT_Y - 60],
    [130, POOL_FOOT_SPOT_Y + 60],
    [100, POOL_FOOT_SPOT_Y],
  ];
  if (!kitchenOnly) {
    candidates.push(
      [260, POOL_FOOT_SPOT_Y],
      [340, POOL_FOOT_SPOT_Y - 70],
      [340, POOL_FOOT_SPOT_Y + 70],
      [420, POOL_FOOT_SPOT_Y - 85],
      [420, POOL_FOOT_SPOT_Y + 85],
    );
  }
  for (const [cx, cy] of candidates) {
    if (isValidCuePosition(balls, cx, cy, kitchenOnly)) {
      return { x: cx, y: cy };
    }
  }
  const minX = POOL_RAIL + POOL_BALL_R + 4;
  const maxX = kitchenOnly ? POOL_KITCHEN_MAX_X : POOL_TABLE_W - POOL_RAIL - POOL_BALL_R - 4;
  for (let gx = minX; gx <= maxX; gx += 18) {
    for (let gy = POOL_RAIL + POOL_BALL_R + 6; gy <= POOL_TABLE_H - POOL_RAIL - POOL_BALL_R - 6; gy += 18) {
      if (isValidCuePosition(balls, gx, gy, kitchenOnly)) {
        return { x: gx, y: gy };
      }
    }
  }
  return { x: 110, y: POOL_FOOT_SPOT_Y };
}

export function clampCuePosition(
  balls: readonly PoolBallState[],
  rawX: number,
  rawY: number,
  kitchenOnly = false,
): { x: number; y: number } {
  const minX = POOL_RAIL + POOL_BALL_R + 2;
  const maxX = kitchenOnly ? POOL_KITCHEN_MAX_X : POOL_TABLE_W - POOL_RAIL - POOL_BALL_R - 2;
  const minY = POOL_RAIL + POOL_BALL_R + 2;
  const maxY = POOL_TABLE_H - POOL_RAIL - POOL_BALL_R - 2;

  const baseX = Math.min(maxX, Math.max(minX, Number.isFinite(rawX) ? rawX : 172));
  const baseY = Math.min(maxY, Math.max(minY, Number.isFinite(rawY) ? rawY : POOL_FOOT_SPOT_Y));

  if (isValidCuePosition(balls, baseX, baseY, kitchenOnly)) {
    return { x: Number(baseX.toFixed(1)), y: Number(baseY.toFixed(1)) };
  }

  // Search spiral rings around requested position for nearest legal spot
  for (let r = 8; r <= 72; r += 8) {
    for (let k = 0; k < 12; k++) {
      const ang = (k / 12) * Math.PI * 2;
      const nx = Math.min(maxX, Math.max(minX, baseX + Math.cos(ang) * r));
      const ny = Math.min(maxY, Math.max(minY, baseY + Math.sin(ang) * r));
      if (isValidCuePosition(balls, nx, ny, kitchenOnly)) {
        return { x: Number(nx.toFixed(1)), y: Number(ny.toFixed(1)) };
      }
    }
  }

  return findSafeCueSpot(balls, kitchenOnly);
}

export function respotEightBall(balls: PoolBallState[]): void {
  const eight = balls.find((b) => b.id === 8);
  if (!eight) return;
  for (let offsetX = 0; offsetX <= 120; offsetX += POOL_BALL_R * 2.15) {
    const cx = POOL_FOOT_SPOT_X + offsetX;
    if (cx > POOL_TABLE_W - POOL_RAIL - POOL_BALL_R - 6) break;
    const blocked = balls.some(
      (b) =>
        b.id !== 8 &&
        !b.pocketed &&
        Math.hypot(b.x - cx, b.y - POOL_FOOT_SPOT_Y) < POOL_BALL_R * 2.08,
    );
    if (!blocked) {
      eight.x = Number(cx.toFixed(1));
      eight.y = POOL_FOOT_SPOT_Y;
      eight.vx = 0;
      eight.vy = 0;
      eight.pocketed = false;
      return;
    }
  }
  const safe = findSafeCueSpot(balls, false);
  eight.x = safe.x;
  eight.y = safe.y;
  eight.vx = 0;
  eight.vy = 0;
  eight.pocketed = false;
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
  const substeps = 3;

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
    const speed = computePoolShotSpeed(rawPower);
    cue.vx = Math.cos(safeAngle) * speed;
    cue.vy = Math.sin(safeAngle) * speed;
  }

  const pocketedIds: number[] = [];
  const pocketMap: Record<number, number> = {};
  let firstHitId: number | null = null;
  let hitCushion = false;
  let steps = 0;

  for (let s = 0; s < 520; s++) {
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
  const cx = cue?.x ?? 172;
  const cy = cue?.y ?? POOL_FOOT_SPOT_Y;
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
  let wallT = 680;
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

function selectNpcTargetBalls(
  balls: readonly PoolBallState[],
  targetGroup: 'open' | 'solid' | 'stripe' | 'eight',
): PoolBallState[] {
  if (targetGroup === 'open') {
    const open = balls.filter((b) => !b.pocketed && (b.group === 'solid' || b.group === 'stripe'));
    if (open.length > 0) return open;
  }
  let targets = balls.filter((b) => !b.pocketed && b.group === targetGroup);
  if (targets.length === 0) {
    targets = balls.filter((b) => !b.pocketed && b.group === 'eight');
  }
  if (targets.length === 0) {
    targets = balls.filter((b) => !b.pocketed && b.id !== 0);
  }
  return targets;
}

export function findBestCuePlacementForNpc(
  balls: readonly PoolBallState[],
  targetGroup: 'open' | 'solid' | 'stripe' | 'eight',
): { x: number; y: number } {
  const targets = selectNpcTargetBalls(balls, targetGroup);
  let bestScore = -Infinity;
  let bestSpot: { x: number; y: number } | null = null;

  for (const ball of targets) {
    for (const pocket of POOL_POCKETS) {
      const toPocketX = pocket.x - ball.x;
      const toPocketY = pocket.y - ball.y;
      const dist = Math.hypot(toPocketX, toPocketY) || 1;
      const dirX = toPocketX / dist;
      const dirY = toPocketY / dist;
      const ghostX = ball.x - dirX * (POOL_BALL_R * 2);
      const ghostY = ball.y - dirY * (POOL_BALL_R * 2);

      for (const standoff of [56, 86, 120]) {
        const cx = ghostX - dirX * standoff;
        const cy = ghostY - dirY * standoff;
        if (!isValidCuePosition(balls, cx, cy, false)) continue;
        const probe = clonePoolBalls(balls);
        const cue = probe.find((b) => b.id === 0);
        if (cue) {
          cue.x = cx;
          cue.y = cy;
          cue.pocketed = false;
        }
        const preview = computeAimPreview(probe, Math.atan2(dirY, dirX));
        const clearLine = preview.hitBallId === ball.id ? 4 : -4;
        const score = clearLine - dist / 240;
        if (score > bestScore) {
          bestScore = score;
          bestSpot = { x: Number(cx.toFixed(1)), y: Number(cy.toFixed(1)) };
        }
      }
    }
  }

  return bestSpot ?? findSafeCueSpot(balls, false);
}

export function computeNpcPoolShot(
  balls: readonly PoolBallState[],
  targetGroup: 'open' | 'solid' | 'stripe' | 'eight',
): { angle: number; power: number; calledPocket: number } {
  const cue = balls.find((b) => b.id === 0 && !b.pocketed);
  if (!cue) {
    return { angle: 0, power: 0.62, calledPocket: 2 };
  }

  const targets = selectNpcTargetBalls(balls, targetGroup);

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
      if (alignment < 0.12) continue;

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
  const jitter = (Math.random() - 0.5) * 0.065;
  return {
    angle: Number((bestAngle + jitter).toFixed(3)),
    power: Number(bestPower.toFixed(2)),
    calledPocket: bestPocket,
  };
}
