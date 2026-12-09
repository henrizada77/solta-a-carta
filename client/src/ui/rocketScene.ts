import type { RocketState } from '@cassino/shared';

/**
 * Canvas painter for the rocket (crash) table.
 * Extracted from TablePanels so the render loop stays small and the scene is testable.
 * World size is fixed at 440x185 CSS px and scaled by devicePixelRatio.
 */

export const ROCKET_W = 440;
export const ROCKET_H = 185;

export interface RocketSceneState {
  localId: string;
  /** timestamp of the first crashed frame, so the explosion animates once */
  crashAt: number;
}

export interface RocketSceneOptions {
  rate: number;
  isTurbo: boolean;
  mult: number;
  elapsedSec: number;
  state: RocketSceneState;
}

export function drawRocketScene(
  canvas: HTMLCanvasElement,
  rk: RocketState,
  opts: RocketSceneOptions,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = ROCKET_W;
  const h = ROCKET_H;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const { rate, isTurbo, mult, elapsedSec, state } = opts;
  const now = performance.now();
  if (rk.phase === 'crashed') {
    if (state.crashAt === 0) state.crashAt = now;
  } else {
    state.crashAt = 0;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  /* ---------------- night sky ---------------- */
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0d0524');
  sky.addColorStop(0.45, '#241056');
  sky.addColorStop(0.8, '#3b1a6b');
  sky.addColorStop(1, '#170a30');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const moonX = w - 62;
  const moonY = 34;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, 52);
  moonGlow.addColorStop(0, 'rgba(255, 240, 200, 0.5)');
  moonGlow.addColorStop(1, 'rgba(255, 240, 200, 0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(moonX - 60, moonY - 60, 120, 120);
  ctx.fillStyle = '#fff4d6';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(36, 16, 86, 0.92)';
  ctx.beginPath();
  ctx.arc(moonX + 6, moonY - 4, 10, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 54; i++) {
    const spd = 6 + (i % 5) * 5;
    const sx = (((i * 97 - elapsedSec * spd) % w) + w) % w;
    const sy = ((i * 53) % (h - 52)) + 4;
    const twinkle = 0.45 + 0.45 * Math.sin(now / 540 + i * 1.7);
    ctx.globalAlpha = twinkle * (i % 7 === 0 ? 0.9 : 0.5);
    ctx.fillStyle = i % 9 === 0 ? '#FFD13B' : '#DFF6FF';
    const size = i % 7 === 0 ? 2 : 1.4;
    ctx.fillRect(sx, sy, size, size);
  }
  ctx.globalAlpha = 1;

  const haze = ctx.createLinearGradient(0, h - 58, 0, h - 18);
  haze.addColorStop(0, 'rgba(255, 46, 136, 0)');
  haze.addColorStop(1, 'rgba(255, 46, 136, 0.22)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, h - 58, w, 40);

  // ground + launch pad
  ctx.fillStyle = '#0a0416';
  ctx.beginPath();
  ctx.moveTo(0, h - 16);
  for (let x = 0; x <= w; x += 20) {
    ctx.lineTo(x, h - 18 - Math.sin(x / 46) * 4);
  }
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(0, 240, 255, 0.18)';
  ctx.fillRect(16, h - 22, 46, 5);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.55)';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(18 + i * 9, h - 21, 4, 2);
  }

  ctx.strokeStyle = 'rgba(0, 240, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let x = 44; x < w; x += 55) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 32; y < h - 20; y += 36) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  if (rk.phase === 'betting') {
    const idle = Math.sin(now / 460) * 2;
    paintRocket(ctx, 44, h - 42 + idle, -0.55, now, 0.55);
    ctx.fillStyle = '#FFD13B';
    ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🚀 Foguete na rampa — faça sua aposta!', 78, h - 38);
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(233, 221, 248, 0.65)';
    ctx.fillText(`rate ${(rate * 100).toFixed(1)}%/s${isTurbo ? ' • TURBO' : ''}`, 78, h - 24);
    ctx.restore();
    return;
  }

  /* ---------------- axes ---------------- */
  const padX = 20;
  const padY = 20;
  const plotH = h - padY * 2 - 6;
  const maxSpanX = Math.max(5, elapsedSec * 1.15);
  const maxSpanM = Math.max(2.2, mult * 1.12);
  const mapX = (t: number) => padX + (t / maxSpanX) * (w - padX * 2);
  const mapY = (m: number) =>
    h - padY - 6 - Math.min(1, Math.max(0, (m - 1) / (maxSpanM - 1))) * plotH;

  ctx.textAlign = 'right';
  for (const refM of [1.5, 2, 3, 5, 10]) {
    if (refM > maxSpanM) continue;
    const refY = mapY(refM);
    ctx.save();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(255, 209, 59, 0.22)';
    ctx.beginPath();
    ctx.moveTo(padX, refY);
    ctx.lineTo(w - 6, refY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 209, 59, 0.6)';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.fillText(`${refM}x`, w - 8, refY - 3);
    ctx.restore();
  }

  const crashed = rk.phase === 'crashed';
  const tipX = mapX(elapsedSec);
  const tipY = mapY(mult);

  // player cashout marker
  const myCash = rk.bets[state.localId]?.cashedOutAt ?? null;
  if (myCash !== null) {
    const cy = mapY(myCash);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, cy);
    ctx.lineTo(w, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('🪂', padX + 2, cy - 4);
    ctx.fillStyle = '#7CFFB2';
    ctx.font = 'bold 9px "JetBrains Mono", monospace';
    ctx.fillText(`${myCash.toFixed(2)}x`, padX + 20, cy - 4);
    ctx.restore();
  }

  /* ---------------- trajectory ---------------- */
  const steps = 56;
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * elapsedSec;
    points.push({ x: mapX(t), y: mapY(Math.exp(rate * t)) });
  }

  const areaGrad = ctx.createLinearGradient(0, padY, 0, h - padY);
  if (crashed) {
    areaGrad.addColorStop(0, 'rgba(255, 59, 48, 0.42)');
    areaGrad.addColorStop(1, 'rgba(255, 59, 48, 0.02)');
  } else {
    areaGrad.addColorStop(0, 'rgba(255, 46, 136, 0.42)');
    areaGrad.addColorStop(0.6, 'rgba(168, 85, 247, 0.22)');
    areaGrad.addColorStop(1, 'rgba(0, 240, 255, 0.03)');
  }

  ctx.beginPath();
  ctx.moveTo(points[0]?.x ?? padX, h - padY);
  for (const p of points) ctx.lineTo(p.x, p.y);
  ctx.lineTo(tipX, h - padY);
  ctx.closePath();
  ctx.fillStyle = areaGrad;
  ctx.fill();

  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.lineWidth = 9;
  ctx.strokeStyle = crashed ? 'rgba(255, 59, 48, 0.18)' : 'rgba(0, 240, 255, 0.18)';
  ctx.stroke();

  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = crashed ? '#FF3B30' : '#00F0FF';
  ctx.shadowColor = crashed ? '#FF3B30' : '#00F0FF';
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.shadowBlur = 0;

  if (!crashed) {
    ctx.save();
    ctx.setLineDash([3, 6]);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    let px = tipX;
    let py = tipY;
    for (let k = 1; k <= 5; k++) {
      const t = elapsedSec + k * 0.55;
      const nx = mapX(t);
      const ny = mapY(Math.exp(rate * t));
      ctx.moveTo(px, py);
      ctx.lineTo(nx, ny);
      px = nx;
      py = ny;
    }
    ctx.stroke();
    ctx.restore();
  }

  /* ---------------- rocket / explosion ---------------- */
  if (crashed) {
    const ageMs = now - state.crashAt;
    const flash = Math.max(0, 1 - ageMs / 220);
    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 240, 220, ${flash * 0.55})`;
      ctx.fillRect(0, 0, w, h);
    }

    const burst = Math.min(1, ageMs / 520);
    const radius = 10 + burst * 62;
    const boom = ctx.createRadialGradient(tipX, tipY, 2, tipX, tipY, radius);
    boom.addColorStop(0, `rgba(255, 248, 231, ${0.95 - burst * 0.5})`);
    boom.addColorStop(0.35, `rgba(255, 160, 60, ${0.85 - burst * 0.5})`);
    boom.addColorStop(0.75, `rgba(255, 59, 48, ${0.6 - burst * 0.45})`);
    boom.addColorStop(1, 'rgba(255, 59, 48, 0)');
    ctx.fillStyle = boom;
    ctx.beginPath();
    ctx.arc(tipX, tipY, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 209, 59, ${Math.max(0, 0.8 - burst)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 12 + burst * 86, 0, Math.PI * 2);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.3;
      const dist = 8 + burst * (34 + (i % 4) * 14);
      const dx = tipX + Math.cos(a) * dist;
      const dy = tipY + Math.sin(a) * dist + burst * burst * 14;
      ctx.globalAlpha = Math.max(0, 1 - burst);
      ctx.fillStyle = i % 3 === 0 ? '#FFD13B' : i % 3 === 1 ? '#FF2E88' : '#00F0FF';
      ctx.fillRect(dx - 2, dy - 2, 4, 4);
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#FF8A8A';
    ctx.font = '900 12px "Bungee", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('💥 CRASHOU', tipX, Math.max(14, tipY - 56));

    const vg = ctx.createRadialGradient(tipX, tipY, 20, tipX, tipY, 200);
    vg.addColorStop(0, 'rgba(255, 59, 48, 0)');
    vg.addColorStop(1, 'rgba(120, 0, 0, 0.35)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  } else {
    for (let i = 0; i < 9; i++) {
      const back = (i + 1) * 0.09;
      const t = Math.max(0, elapsedSec - back);
      const idx = Math.min(
        steps,
        Math.round((t / Math.max(0.001, elapsedSec)) * steps),
      );
      const p = points[idx] ?? { x: tipX, y: tipY };
      ctx.globalAlpha = Math.max(0, 0.45 - i * 0.045);
      ctx.fillStyle = i < 4 ? '#FFD13B' : i < 7 ? '#FF2E88' : '#00F0FF';
      ctx.beginPath();
      ctx.arc(
        p.x - 8 - i * 2,
        p.y + 2 + Math.sin(now / 80 + i) * 2,
        Math.max(1, 4 - i * 0.3),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const prev = points[Math.max(0, points.length - 6)] ?? { x: padX, y: h - padY };
    const angle = Math.atan2(tipY - prev.y, tipX - prev.x) || -0.4;
    paintRocket(ctx, tipX, tipY, angle, now, 1);
  }

  ctx.restore();
}

function paintRocket(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  now: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.max(-1.15, Math.min(0.15, angle)));
  ctx.scale(scale, scale);

  const flame = 12 + Math.sin(now / 45) * 5;
  const flameGrad = ctx.createLinearGradient(-8, 0, -8 - flame, 0);
  flameGrad.addColorStop(0, 'rgba(255, 248, 231, 0.95)');
  flameGrad.addColorStop(0.4, 'rgba(255, 209, 59, 0.9)');
  flameGrad.addColorStop(1, 'rgba(255, 46, 136, 0)');
  ctx.fillStyle = flameGrad;
  ctx.beginPath();
  ctx.moveTo(-8, -5);
  ctx.quadraticCurveTo(-10 - flame, 0, -8, 5);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FF2E88';
  ctx.beginPath();
  ctx.moveTo(-4, -6);
  ctx.lineTo(-13, -12);
  ctx.lineTo(-9, -5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-4, 6);
  ctx.lineTo(-13, 12);
  ctx.lineTo(-9, 5);
  ctx.closePath();
  ctx.fill();

  const body = ctx.createLinearGradient(0, -7, 0, 7);
  body.addColorStop(0, '#FFF8E7');
  body.addColorStop(0.55, '#E9DDF8');
  body.addColorStop(1, '#A78BFA');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.quadraticCurveTo(6, -7, -8, -6);
  ctx.lineTo(-8, 6);
  ctx.quadraticCurveTo(6, 7, 14, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#FFD13B';
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.quadraticCurveTo(8, -5, 4, -5.5);
  ctx.lineTo(4, 5.5);
  ctx.quadraticCurveTo(8, 5, 14, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#00F0FF';
  ctx.beginPath();
  ctx.arc(2, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(11, 5, 22, 0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.restore();
}
