import { BaseGamePanel, formatChips, setupHiDpiCanvas } from './shared';
import type { ExtraGamePanelContext } from './types';

/* ============================================================================
   17. DARDO NO DONO (dardo-no-dono)
   ----------------------------------------------------------------------------
   Skilled aim: the crosshair travels a 2D Lissajous path over the board, so
   there is no "wait for the bullseye" trick — you must time a crossing at the
   center. Every throw speeds the aim up, so the table gets harder the better
   you are. Zone cutoffs mirror the server exactly (0.14 / 0.38 / 0.68).
   ============================================================================ */

const W = 600;
const H = 340;
const CX = 300;
const CY = 168;

/** Pixels at offset 1. Zone cutoffs MUST mirror the server's 0.14 / 0.38 / 0.68. */
const SWEEP = 140;
const BOARD_R = SWEEP * 0.68;
const BULL_R = SWEEP * 0.14;
const INNER_R = SWEEP * 0.38;

const ZONE_ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

type DartZone = 'bullseye' | 'inner' | 'outer' | 'mirror';

const ZONE_STYLE: Record<
  DartZone,
  { label: string; short: string; mult: number; color: string }
> = {
  bullseye: { label: 'NA MOSCA', short: '2.8x', mult: 2.8, color: '#FFD13B' },
  inner: { label: 'ANEL INTERNO', short: '1.4x', mult: 1.4, color: '#00F0FF' },
  outer: { label: 'BORDA', short: '0.6x', mult: 0.6, color: '#22C55E' },
  mirror: { label: 'ESPELHO!', short: 'FUROU', mult: 0, color: '#FF3B30' },
};

function zoneFromOffset(offset: number): DartZone {
  if (offset < 0.14) return 'bullseye';
  if (offset < 0.38) return 'inner';
  if (offset < 0.68) return 'outer';
  return 'mirror';
}

type Bit = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string };
type Mood = 'idle' | 'angry' | 'smug';

export class DardoNoDonoPanel extends BaseGamePanel {
  private canvas!: HTMLCanvasElement;
  private controlsBox!: HTMLElement;
  private bg: HTMLCanvasElement | null = null;

  private aimT = 0;
  private aimX = 1;
  private aimY = 0;
  private aimOffset = 1;
  private throws = 0;
  private pathRot = 0;

  /** Shot clock: the aim only exists during an armed throw (no "wait forever"). */
  private armed = false;
  private armedAt = 0;
  private readonly armSeconds = 3.0;

  private lastTick = 0;
  private boardAngle = 0;
  private boardKick = 0;
  private shake = 0;

  private throwing = false;
  private flight: { dir: { x: number; y: number }; offset: number; startedAt: number } | null = null;
  private dart: { dir: { x: number; y: number }; offset: number; zone: DartZone; at: number } | null = null;
  private bits: Bit[] = [];
  private flash: { text: string; tone: 'good' | 'bad'; at: number; x: number; y: number } | null = null;
  private mood: Mood = 'idle';
  private moodUntil = 0;

  constructor() {
    super('dardo-no-dono');
  }

  protected getMaxBet(): number {
    return 500;
  }

  protected getCustomStatusBadge(): string {
    return '<span class="badge badge-gold">Máx: 500 🪙</span>';
  }

  /* ------------------------------------------------------------------ stage */

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box">
        <div class="eg-stage-ribbon">
          <span class="eg-stage-ribbon-dot"></span>
          <span class="eg-stage-ribbon-title">Bar do Dono</span>
          <span class="eg-stage-ribbon-sep">•</span>
          <span class="eg-stage-ribbon-sub">mira 2D · alvo girando</span>
          <span class="eg-stage-ribbon-aim" data-dart-readout>🎯 0x</span>
        </div>
        <div class="eg-canvas-box eg-dart-canvas-box" style="border-color:#FFD13B;">
          <canvas class="eg-canvas" width="${W}" height="${H}" data-dart-canvas style="cursor:crosshair;"></canvas>
        </div>
        <div data-dart-controls></div>
      </div>
    `;
    this.canvas = stageEl.querySelector('[data-dart-canvas]') as HTMLCanvasElement;
    this.controlsBox = stageEl.querySelector('[data-dart-controls]') as HTMLElement;

    this.canvas.addEventListener('pointerdown', () => {
      void this.handleThrow(this.resolveBetAmount());
    });

    this.lastTick = performance.now();
    this.scheduleRaf((now) => this.loop(now));
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, (now - this.lastTick) / 1000);
    this.lastTick = now;

    this.boardAngle += dt * (0.28 + Math.min(0.5, this.throws * 0.03));
    this.pathRot += dt * 0.34;
    const aimSpeed = 1 + Math.min(0.75, this.throws * 0.07);
    if (this.armed && !this.throwing) {
      this.aimT += dt * aimSpeed;
    }

    // Figure-eight sweep, slowly rotating. The radial distribution is what the
    // zones see: ~5% bullseye time, ~22% mirror time, median bull window ~140ms.
    const rawX = Math.sin(this.aimT * 2.4) * 0.9;
    const rawY = Math.sin(this.aimT * 2.0 + 1.15) * 0.45;
    const cosR = Math.cos(this.pathRot);
    const sinR = Math.sin(this.pathRot);
    this.aimX = rawX * cosR - rawY * sinR;
    this.aimY = rawX * sinR + rawY * cosR;
    this.aimOffset = Math.min(1, Math.hypot(this.aimX, this.aimY));

    if (this.armed && !this.throwing && now - this.armedAt > this.armSeconds * 1000) {
      this.armedAt = now;
      void this.handleThrow(this.resolveBetAmount(), true);
    }

    this.boardKick *= Math.pow(0.02, dt);
    this.shake *= Math.pow(0.03, dt);
    if (this.shake < 0.12) this.shake = 0;

    for (const b of this.bits) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 320 * dt;
      b.vx *= 0.99;
      b.life -= dt;
    }
    this.bits = this.bits.filter((b) => b.life > 0);
    if (this.mood !== 'idle' && now > this.moodUntil) this.mood = 'idle';

    this.draw(now);
    this.updateReadout();
    this.scheduleRaf((t) => this.loop(t));
  }

  private updateReadout(): void {
    const el = this.canvas.parentElement?.parentElement?.querySelector<HTMLElement>('[data-dart-readout]');
    if (!el) return;
    if (this.throwing) {
      el.textContent = '🎯 DARDO NA MÃO...';
      el.style.color = '#FFD13B';
      return;
    }
    if (!this.armed) {
      el.textContent = '🎯 COMEÇAR MIRA';
      el.style.color = '#E9DDF8';
      return;
    }
    const style = ZONE_STYLE[zoneFromOffset(this.aimOffset)];
    const left = Math.max(0, this.armSeconds - (performance.now() - this.armedAt) / 1000);
    el.textContent = `🎯 ${style.short} • ${left.toFixed(1)}s`;
    el.style.color = style.color;
  }

  protected getGlanceStatus(): { text: string; tone: 'me' | 'opp' | 'idle' } | null {
    if (this.throwing) return { text: '🎯 Voando', tone: 'idle' };
    if (this.armed) {
      const left = Math.max(0, this.armSeconds - (performance.now() - this.armedAt) / 1000);
      return { text: `⏱️ Solta em ${left.toFixed(1)}s`, tone: 'me' };
    }
    if (this.dart) {
      const style = ZONE_STYLE[this.dart.zone];
      return {
        text: `${style.mult > 0 ? style.short : 'Furou'} • ${style.label}`,
        tone: style.mult > 0 ? 'me' : 'opp',
      };
    }
    return { text: `🔥 ${this.throws} arremessos`, tone: 'idle' };
  }

  private armAim(): void {
    this.armed = true;
    this.armedAt = performance.now();
    this.aimT = Math.random() * Math.PI * 2;
    this.pathRot = Math.random() * Math.PI * 2;
    this.dart = null;
    this.flash = null;
    this.ctx.playSfx('click');
    this.syncStage(this.ctx);
  }

  protected syncStage(_ctx: ExtraGamePanelContext): void {
    if (!this.controlsBox) return;
    const bet = this.resolveBetAmount();
    const canThrow = this.canAffordBet() && !this.throwing;

    const legend = (['bullseye', 'inner', 'outer', 'mirror'] as const)
      .map((key) => {
        const style = ZONE_STYLE[key];
        return `<span class="badge" style="border-color:${style.color};color:${style.color};background:rgba(11,5,22,0.6);">
          ${style.mult > 0 ? `${style.mult}x` : 'ESPELHO'} · ${style.label}
        </span>`;
      })
      .join('');

    const speed = (1 + Math.min(0.75, this.throws * 0.07)).toFixed(1);
    const armed = this.armed && !this.throwing;

    this.controlsBox.innerHTML = `
      <div class="eg-row" style="gap:5px;">${legend}</div>

      <div class="eg-row" style="font-size:0.74rem;color:var(--cream-muted);line-height:1.35;">
        <span>
          Mosca paga <strong style="color:var(--gold);">${formatChips(Math.round(bet * 2.8))}</strong> ·
          anel <strong style="color:var(--neon-cyan);">${formatChips(Math.round(bet * 1.4))}</strong> ·
          borda <strong style="color:var(--win-green);">${formatChips(Math.round(bet * 0.6))}</strong>.
          Furar o espelho custa <strong style="color:var(--alert-red);">1,5x</strong> pro Cofre.
        </span>
        <span class="mono-num" style="color:var(--neon-magenta);">⚡ mira ${speed}x${this.throws > 0 ? ` · ${this.throws} tacadas` : ''}</span>
      </div>

      <div class="eg-row" style="font-size:0.7rem;color:var(--cream-muted);">
        ${armed
          ? `<span>⏱️ <strong style="color:var(--alert-red);">SOLTA O DARDO!</strong> A mira some em ${this.armSeconds.toFixed(1)}s — mirar de novo custa a aposta.</span>`
          : `<span>Clique em <strong>COMEÇAR MIRA</strong>: o crosshair aparece em posição aleatória e você tem ${this.armSeconds.toFixed(1)}s pra soltar.</span>`}
      </div>

      <button type="button" class="btn ${armed ? 'btn-green' : 'btn-primary'} btn-lg" style="width:100%;" data-dart-throw data-eg-primary ${canThrow ? '' : 'disabled'}>
        ${this.throwing ? '🎯 DARDO VOANDO...' : armed ? '🫳 SOLTAR DARDO AGORA!' : `🎯 COMEÇAR MIRA (${formatChips(bet)})`}
      </button>
      <div class="eg-row" style="gap:6px;">
        <button type="button" class="btn btn-cyan btn-sm" data-dart-reset ${this.throwing ? 'disabled' : ''} style="flex:1;">
          🧹 Limpar alvo
        </button>
        <span class="badge badge-dark mono-num">${this.dart ? `Último: ${ZONE_STYLE[this.dart.zone].label}` : 'Mira automática'}</span>
      </div>
    `;

    this.controlsBox.querySelector('[data-dart-throw]')?.addEventListener('click', () => {
      void this.handleThrow(this.resolveBetAmount());
    });

    this.controlsBox.querySelector('[data-dart-reset]')?.addEventListener('click', () => {
      this.ctx.playSfx('click');
      this.dart = null;
      this.bits = [];
      this.flash = null;
      this.throws = 0;
      this.armed = false;
      this.mood = 'idle';
      this.draw(performance.now());
      this.syncStage(this.ctx);
    });
  }

  /* ------------------------------------------------------------------ throw */

  private async handleThrow(bet: number, auto = false): Promise<void> {
    if (this.throwing || this.pending || bet <= 0) {
      this.armed = false;
      return;
    }
    if (!this.armed) {
      if (!auto) this.armAim();
      return;
    }
    this.armed = false;
    this.throwing = true;
    this.flash = null;

    const dir = this.aimDirection();
    const offset = Number(this.aimOffset.toFixed(3));
    this.flight = { dir, offset, startedAt: performance.now() };
    this.ctx.playSfx('dart');

    const res = await this.sendAction('throw', {
      amount: bet,
      data: { offset },
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.throwing = false;
      this.flight = null;
      this.syncStage(this.ctx);
      return;
    }

    const details = (res.result?.details ?? {}) as { finalOffset?: number; zone?: string };
    const finalOffset = Math.min(1, Math.max(0, Number(details.finalOffset ?? offset)));
    const zone = (details.zone as DartZone) ?? zoneFromOffset(finalOffset);

    this.scheduleTimeout(() => {
      this.land(finalOffset, zone, dir);
    }, 320);
  }

  private aimDirection(): { x: number; y: number } {
    const len = Math.hypot(this.aimX, this.aimY);
    if (len < 0.0001) return { x: 1, y: 0 };
    return { x: this.aimX / len, y: this.aimY / len };
  }

  private land(offset: number, zone: DartZone, dir: { x: number; y: number }): void {
    const point = this.hitPoint(dir, offset);
    this.dart = { dir, offset, zone, at: performance.now() };
    this.flight = null;
    this.throwing = false;
    this.throws = zone === 'mirror' ? 0 : this.throws + 1;
    this.shake = zone === 'mirror' ? 6 : zone === 'bullseye' ? 3.4 : 2.2;
    this.boardKick = zone === 'mirror' ? 0 : 0.16;
    this.flash = {
      text: zone === 'mirror' ? 'ESPELHO!' : `${ZONE_STYLE[zone].short} · ${ZONE_STYLE[zone].label}`,
      tone: zone === 'mirror' ? 'bad' : 'good',
      at: performance.now(),
      x: point.x,
      y: point.y,
    };
    this.mood = zone === 'bullseye' || zone === 'inner' ? 'angry' : zone === 'mirror' ? 'smug' : 'idle';
    this.moodUntil = performance.now() + 1600;

    const glass = zone === 'mirror';
    const count = glass ? 16 : 12;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 170;
      this.bits.push({
        x: point.x,
        y: point.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 70,
        life: 0.4 + Math.random() * 0.5,
        max: 0.9,
        size: glass ? 3 + Math.random() * 4 : 2 + Math.random() * 3,
        color: glass ? '#BFF6FF' : '#E8D8B0',
      });
    }

    this.ctx.playSfx(zone === 'mirror' ? 'boom' : zone === 'bullseye' ? 'win' : 'coin');
    this.draw(performance.now());
    this.syncStage(this.ctx);
    this.renderBanner();
  }

  private hitPoint(dir: { x: number; y: number }, offset: number): { x: number; y: number } {
    return { x: CX + dir.x * offset * SWEEP, y: CY + dir.y * offset * SWEEP };
  }

  /* ----------------------------------------------------------------- canvas */

  private ensureBackground(): HTMLCanvasElement {
    if (this.bg) return this.bg;
    const bg = document.createElement('canvas');
    bg.width = W;
    bg.height = H;
    const c = bg.getContext('2d');
    if (!c) return bg;
    this.paintBackground(c);
    this.bg = bg;
    return bg;
  }

  private paintBackground(c: CanvasRenderingContext2D): void {
    // wall
    const wall = c.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, '#2a1440');
    wall.addColorStop(0.5, '#1b0d2e');
    wall.addColorStop(1, '#0f061d');
    c.fillStyle = wall;
    c.fillRect(0, 0, W, H);

    // wallpaper stripes
    for (let x = 0; x < W; x += 34) {
      c.fillStyle = x % 68 === 0 ? 'rgba(255, 46, 136, 0.045)' : 'rgba(0, 240, 255, 0.03)';
      c.fillRect(x, 0, 16, H - 58);
    }

    // shelves with bottles on both sides
    const shelf = (x0: number, x1: number, y: number) => {
      c.fillStyle = '#3d2412';
      c.fillRect(x0, y, x1 - x0, 6);
      c.fillStyle = 'rgba(255, 248, 231, 0.12)';
      c.fillRect(x0, y, x1 - x0, 2);
      for (let bx = x0 + 8; bx < x1 - 12; bx += 17) {
        const h = 18 + ((bx * 13) % 12);
        const colors = ['#2E7D32', '#B45309', '#7C3AED', '#0E7490', '#B91C1C'];
        c.fillStyle = colors[(bx / 17 | 0) % colors.length] ?? '#2E7D32';
        c.globalAlpha = 0.75;
        c.fillRect(bx, y - h, 9, h);
        c.fillRect(bx + 3, y - h - 6, 3, 6);
        c.globalAlpha = 1;
        c.fillStyle = 'rgba(255, 248, 231, 0.25)';
        c.fillRect(bx + 1, y - h + 3, 2, h - 7);
      }
    };
    shelf(10, 120, 92);
    shelf(10, 120, 158);
    shelf(W - 120, W - 10, 92);
    shelf(W - 120, W - 10, 158);

    // wainscot + floor rail
    c.fillStyle = 'rgba(74, 22, 11, 0.85)';
    c.fillRect(0, H - 58, W, 58);
    c.strokeStyle = 'rgba(20, 8, 4, 0.55)';
    c.lineWidth = 2;
    for (let x = 0; x < W; x += 44) {
      c.beginPath();
      c.moveTo(x, H - 58);
      c.lineTo(x, H);
      c.stroke();
    }
    c.fillStyle = 'rgba(255, 209, 59, 0.12)';
    c.fillRect(0, H - 58, W, 3);

    // neon sign
    c.save();
    c.textAlign = 'left';
    c.font = '900 17px "Bungee", sans-serif';
    c.shadowColor = '#FF2E88';
    c.shadowBlur = 18;
    c.fillStyle = '#FF7AB8';
    c.fillText('BAR DO DONO', 24, 38);
    c.shadowBlur = 0;
    c.font = 'bold 8px "JetBrains Mono", monospace';
    c.fillStyle = 'rgba(191, 246, 255, 0.75)';
    c.fillText('DARDO · CERVEJA · FIADO', 25, 52);
    c.restore();

    // mirror behind the cabinet
    const mx = CX - BOARD_R - 54;
    const my = CY - BOARD_R - 48;
    const mw = (BOARD_R + 54) * 2;
    const mh = (BOARD_R + 48) * 2;
    const glass = c.createLinearGradient(mx, my, mx + mw, my + mh);
    glass.addColorStop(0, 'rgba(120, 170, 210, 0.18)');
    glass.addColorStop(0.45, 'rgba(0, 240, 255, 0.08)');
    glass.addColorStop(1, 'rgba(255, 46, 136, 0.1)');
    c.fillStyle = glass;
    c.fillRect(mx, my, mw, mh);
    c.strokeStyle = '#5b3a1a';
    c.lineWidth = 8;
    c.strokeRect(mx, my, mw, mh);
    c.strokeStyle = 'rgba(255, 209, 59, 0.45)';
    c.lineWidth = 2;
    c.strokeRect(mx + 7, my + 7, mw - 14, mh - 14);
    c.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    c.lineWidth = 16;
    c.beginPath();
    c.moveTo(mx + 30, my);
    c.lineTo(mx + 90, my + mh);
    c.moveTo(mx + mw - 90, my);
    c.lineTo(mx + mw - 30, my + mh);
    c.stroke();

    // wooden cabinet around the board (open doors)
    c.fillStyle = '#4a2c12';
    c.fillRect(mx + 44, my + 30, mw - 88, mh - 60);
    c.fillStyle = 'rgba(0, 0, 0, 0.28)';
    c.fillRect(mx + 52, my + 38, mw - 104, mh - 76);

    // lamp with chain and light cone
    c.strokeStyle = '#7f8c99';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(CX, 0);
    c.lineTo(CX, 42);
    c.stroke();
    c.fillStyle = '#243042';
    c.beginPath();
    c.moveTo(CX - 34, 64);
    c.lineTo(CX + 34, 64);
    c.lineTo(CX + 16, 42);
    c.lineTo(CX - 16, 42);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255, 209, 59, 0.95)';
    c.beginPath();
    c.ellipse(CX, 64, 30, 5, 0, 0, Math.PI * 2);
    c.fill();

    const cone = c.createRadialGradient(CX, 70, 12, CX, CY, 250);
    cone.addColorStop(0, 'rgba(255, 220, 140, 0.28)');
    cone.addColorStop(0.5, 'rgba(255, 209, 59, 0.07)');
    cone.addColorStop(1, 'rgba(255, 209, 59, 0)');
    c.fillStyle = cone;
    c.fillRect(0, 60, W, H - 60);

    // throw line on the floor
    c.strokeStyle = 'rgba(255, 209, 59, 0.35)';
    c.lineWidth = 2;
    c.setLineDash([9, 7]);
    c.beginPath();
    c.moveTo(60, H - 22);
    c.lineTo(W - 60, H - 22);
    c.stroke();
    c.setLineDash([]);
  }

  private draw(now: number): void {
    const c = setupHiDpiCanvas(this.canvas, W, H);
    if (!c) return;
    c.clearRect(0, 0, W, H);
    c.save();
    if (this.shake > 0.12) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    c.drawImage(this.ensureBackground(), 0, 0, W, H);

    this.drawBoard(c, now);
    this.drawAim(c);
    this.drawFlight(c, now);
    this.drawStuckDart(c, now);
    this.drawBits(c);
    this.drawClock(c, now);
    this.drawFlash(c, now);

    // floor haze
    const haze = c.createLinearGradient(0, H - 60, 0, H);
    haze.addColorStop(0, 'rgba(11, 5, 22, 0)');
    haze.addColorStop(1, 'rgba(11, 5, 22, 0.55)');
    c.fillStyle = haze;
    c.fillRect(0, H - 60, W, 60);

    c.restore();
  }

  private drawBoard(c: CanvasRenderingContext2D, now: number): void {
    c.save();
    c.translate(CX, CY);
    const kick = Math.sin(now / 26) * this.boardKick;
    c.rotate(this.boardAngle + kick);

    // shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.45)';
    c.beginPath();
    c.arc(5, 8, BOARD_R + 10, 0, Math.PI * 2);
    c.fill();

    // outer rim (cork + wire)
    c.fillStyle = '#15100a';
    c.beginPath();
    c.arc(0, 0, BOARD_R + 7, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#C7A252';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, BOARD_R + 5, 0, Math.PI * 2);
    c.stroke();

    // 20 numbered wedges
    const step = (Math.PI * 2) / 20;
    const start = -Math.PI / 2 - step / 2;
    for (let i = 0; i < 20; i++) {
      const a0 = start + i * step;
      const a1 = a0 + step;
      c.fillStyle = i % 2 === 0 ? '#141414' : '#E8D8B0';
      c.beginPath();
      c.moveTo(0, 0);
      c.arc(0, 0, BOARD_R, a0, a1);
      c.closePath();
      c.fill();

      // double + triple bands
      const red = i % 2 === 0;
      c.fillStyle = red ? '#C8102E' : '#1C7C3C';
      c.beginPath();
      c.arc(0, 0, BOARD_R, a0, a1);
      c.arc(0, 0, BOARD_R * 0.86, a1, a0, true);
      c.closePath();
      c.fill();
      c.beginPath();
      c.arc(0, 0, BOARD_R * 0.60, a0, a1);
      c.arc(0, 0, BOARD_R * 0.5, a1, a0, true);
      c.closePath();
      c.fill();

      // spider wire
      c.strokeStyle = 'rgba(200, 200, 200, 0.35)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a0) * BOARD_R, Math.sin(a0) * BOARD_R);
      c.stroke();
    }

    // Numbers
    c.fillStyle = '#FFF8E7';
    c.font = 'bold 9px "JetBrains Mono", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = 0; i < 20; i++) {
      const a = start + (i + 0.5) * step;
      c.save();
      c.translate(Math.cos(a) * (BOARD_R + 14), Math.sin(a) * (BOARD_R + 14));
      c.rotate(a + Math.PI / 2);
      c.fillText(String(ZONE_ORDER[i]), 0, 0);
      c.restore();
    }

    // semantic zone rings (honest to the server thresholds)
    c.lineWidth = 2;
    for (const [r, color] of [
      [BULL_R, 'rgba(255, 209, 59, 0.9)'],
      [INNER_R, 'rgba(0, 240, 255, 0.55)'],
      [BOARD_R - 2, 'rgba(34, 197, 94, 0.6)'],
    ] as const) {
      c.strokeStyle = color;
      c.setLineDash([5, 4]);
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    c.setLineDash([]);

    // bull with the Dono's face (reacts to the last throw)
    c.fillStyle = '#1C7C3C';
    c.beginPath();
    c.arc(0, 0, BULL_R + 4, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#C8102E';
    c.beginPath();
    c.arc(0, 0, BULL_R * 0.72, 0, Math.PI * 2);
    c.fill();
    this.drawDonoFace(c);
    c.restore();

    // labels outside the board (not rotated)
    c.save();
    c.textAlign = 'center';
    c.font = 'bold 9px "Plus Jakarta Sans", sans-serif';
    c.fillStyle = 'rgba(34, 197, 94, 0.85)';
    c.fillText('0.6x', CX, CY + BOARD_R + 34);
    c.fillStyle = 'rgba(255, 59, 48, 0.85)';
    c.fillText('ESPELHO = MULTA 1.5x', CX, CY + BOARD_R + 50);
    c.restore();
  }

  private drawDonoFace(c: CanvasRenderingContext2D): void {
    c.save();
    c.rotate(-this.boardAngle);
    const angry = this.mood === 'angry';
    const smug = this.mood === 'smug';

    // face
    c.fillStyle = '#FFD13B';
    c.beginPath();
    c.arc(0, 0, BULL_R * 0.72, 0, Math.PI * 2);
    c.fill();

    // brows
    c.strokeStyle = '#0B0516';
    c.lineWidth = 1.8;
    c.beginPath();
    if (angry) {
      c.moveTo(-8, -7);
      c.lineTo(-2, -4);
      c.moveTo(8, -7);
      c.lineTo(2, -4);
    } else {
      c.moveTo(-8, -6);
      c.lineTo(-2, -6.5);
      c.moveTo(8, -6);
      c.lineTo(2, -6.5);
    }
    c.stroke();

    // eyes
    c.fillStyle = '#0B0516';
    c.fillRect(-7, -4, 4, 3);
    c.fillRect(3, -4, 4, 3);
    if (smug) {
      c.fillStyle = 'rgba(255, 248, 231, 0.9)';
      c.fillRect(-6, -4, 1.4, 1.2);
      c.fillRect(4, -4, 1.4, 1.2);
    }

    // mouth
    c.strokeStyle = '#0B0516';
    c.lineWidth = 1.6;
    c.beginPath();
    if (angry) {
      c.moveTo(-4, 4);
      c.lineTo(4, 4);
      c.moveTo(-3.5, 3.4);
      c.lineTo(-3.5, 6.4);
      c.moveTo(0, 3.4);
      c.lineTo(0, 6.4);
      c.moveTo(3.5, 3.4);
      c.lineTo(3.5, 6.4);
    } else if (smug) {
      c.arc(1, 2.4, 3.4, 0.1, Math.PI - 0.2);
    } else {
      c.arc(0, 3, 3.2, Math.PI + 0.25, -0.25);
    }
    c.stroke();
    c.restore();
  }

  private drawClock(c: CanvasRenderingContext2D, now: number): void {
    if (!this.armed || this.throwing) {
      // idle nudge
      if (!this.dart && !this.throwing) {
        c.save();
        c.textAlign = 'center';
        c.fillStyle = 'rgba(255, 209, 59, 0.9)';
        c.font = 'bold 11px "Plus Jakarta Sans", sans-serif';
        c.fillText('Clique em COMEÇAR MIRA', CX, CY + BOARD_R + 74);
        c.restore();
      }
      return;
    }
    const left = Math.max(0, 1 - (now - this.armedAt) / (this.armSeconds * 1000));
    const bw = 210;
    const bx = CX - bw / 2;
    const by = 10;
    c.save();
    c.fillStyle = 'rgba(11, 5, 22, 0.75)';
    c.fillRect(bx - 2, by - 2, bw + 4, 12);
    c.fillStyle = left < 0.34 ? '#FF3B30' : left < 0.67 ? '#FFD13B' : '#22C55E';
    c.fillRect(bx, by, bw * left, 8);
    c.strokeStyle = 'rgba(255, 248, 231, 0.55)';
    c.lineWidth = 1;
    c.strokeRect(bx - 2, by - 2, bw + 4, 12);
    c.restore();
  }

  private drawAim(c: CanvasRenderingContext2D): void {
    if (this.throwing || this.dart || !this.armed) return;
    const x = CX + this.aimX * SWEEP;
    const y = CY + this.aimY * SWEEP;
    const style = ZONE_STYLE[zoneFromOffset(this.aimOffset)];

    // comet trail
    for (let i = 1; i <= 7; i++) {
      const t = this.aimT - i * 0.045;
      const tx = CX + Math.sin(t * 1.62) * 0.94 * SWEEP;
      const ty = CY + Math.sin(t * 2.31 + 1.15) * 0.6 * SWEEP;
      c.globalAlpha = 0.22 - i * 0.026;
      c.fillStyle = style.color;
      c.beginPath();
      c.arc(tx, ty, 4 - i * 0.35, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // guide line to the center
    c.strokeStyle = 'rgba(255, 209, 59, 0.22)';
    c.lineWidth = 1;
    c.setLineDash([4, 6]);
    c.beginPath();
    c.moveTo(CX, CY);
    c.lineTo(x, y);
    c.stroke();
    c.setLineDash([]);

    // crosshair
    c.strokeStyle = style.color;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(x, y, 9, 0, Math.PI * 2);
    c.moveTo(x - 15, y);
    c.lineTo(x - 4, y);
    c.moveTo(x + 4, y);
    c.lineTo(x + 15, y);
    c.moveTo(x, y - 15);
    c.lineTo(x, y - 4);
    c.moveTo(x, y + 4);
    c.lineTo(x, y + 15);
    c.stroke();
    c.fillStyle = style.color;
    c.beginPath();
    c.arc(x, y, 1.8, 0, Math.PI * 2);
    c.fill();

    // live zone tag
    c.font = 'bold 10px "Plus Jakarta Sans", sans-serif';
    c.textAlign = 'center';
    c.fillStyle = style.color;
    c.fillText(style.short, x, y - 20);
  }

  private drawFlight(c: CanvasRenderingContext2D, now: number): void {
    if (!this.flight) return;
    const p = Math.min(1, (now - this.flight.startedAt) / 320);
    const ease = 1 - Math.pow(1 - p, 2.1);
    const target = this.hitPoint(this.flight.dir, this.flight.offset);
    const from = { x: W - 34, y: H - 6 };
    const x = from.x + (target.x - from.x) * ease;
    const y = from.y + (target.y - from.y) * ease - Math.sin(p * Math.PI) * 40;
    const angle = Math.atan2(target.y - from.y, target.x - from.x);

    // hand + arm during the first part of the throw
    if (p < 0.55) {
      const hx = from.x + (x - from.x) * 1.1;
      const hy = from.y + (y - from.y) * 1.1;
      c.save();
      c.globalAlpha = 1 - p;
      c.strokeStyle = '#E9B48A';
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(W - 2, H + 4);
      c.quadraticCurveTo(hx + 22, hy + 40, hx, hy + 8);
      c.stroke();
      c.fillStyle = '#E9B48A';
      c.beginPath();
      c.arc(hx, hy + 6, 7, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    this.paintDart(c, x, y, angle, 1);
  }

  private drawStuckDart(c: CanvasRenderingContext2D, now: number): void {
    if (!this.dart) return;
    const { x, y } = this.hitPoint(this.dart.dir, this.dart.offset);
    const age = now - this.dart.at;
    const wobble = age < 340 ? Math.sin(age / 24) * 0.14 : 0;
    this.paintDart(c, x, y, -0.6 + wobble, 1.05);

    const style = ZONE_STYLE[this.dart.zone];
    if (style.mult > 0) {
      const pulse = 0.35 + 0.25 * Math.sin(now / 220);
      c.strokeStyle = style.color;
      c.globalAlpha = pulse;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(CX, CY, this.dart.offset * SWEEP, 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;
    }
  }

  private paintDart(
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    scale: number,
  ): void {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);

    // tip
    c.fillStyle = '#E5E7EB';
    c.beginPath();
    c.moveTo(14, 0);
    c.lineTo(4, -1.5);
    c.lineTo(4, 1.5);
    c.closePath();
    c.fill();

    // barrel with metallic gradient + grip rings
    const barrel = c.createLinearGradient(0, -3, 0, 3);
    barrel.addColorStop(0, '#F8FAFC');
    barrel.addColorStop(0.45, '#94A3B8');
    barrel.addColorStop(1, '#475569');
    c.fillStyle = barrel;
    c.fillRect(0, -2.6, 15, 5.2);
    c.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    c.lineWidth = 0.8;
    for (let i = 1; i < 5; i++) {
      c.beginPath();
      c.moveTo(i * 3, -2.6);
      c.lineTo(i * 3, 2.6);
      c.stroke();
    }

    // shaft
    c.strokeStyle = '#E2E8F0';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-0.5, 0);
    c.lineTo(-9, 0);
    c.stroke();

    // flights
    c.fillStyle = '#FF2E88';
    c.beginPath();
    c.moveTo(-9, 0);
    c.lineTo(-19, -7);
    c.lineTo(-15, 0);
    c.closePath();
    c.fill();
    c.fillStyle = '#00F0FF';
    c.beginPath();
    c.moveTo(-9, 0);
    c.lineTo(-19, 7);
    c.lineTo(-15, 0);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(255, 209, 59, 0.9)';
    c.beginPath();
    c.moveTo(-9, 0);
    c.lineTo(-17, -2);
    c.lineTo(-17, 2);
    c.closePath();
    c.fill();

    c.restore();
  }

  private drawBits(c: CanvasRenderingContext2D): void {
    for (const b of this.bits) {
      c.globalAlpha = Math.max(0, b.life / b.max);
      c.fillStyle = b.color;
      c.beginPath();
      c.arc(b.x, b.y, b.size, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  private drawFlash(c: CanvasRenderingContext2D, now: number): void {
    if (!this.flash) return;
    const age = now - this.flash.at;
    if (age > 1200) return;
    const p = age / 1200;
    c.save();
    c.globalAlpha = 1 - p * p;
    c.fillStyle = this.flash.tone === 'good' ? '#7CFFB2' : '#FF8A8A';
    c.font = `900 ${17 + p * 13}px "Bungee", sans-serif`;
    c.textAlign = 'center';
    c.shadowColor = this.flash.tone === 'good' ? '#16A34A' : '#B91C1C';
    c.shadowBlur = 18;
    c.fillText(this.flash.text, this.flash.x, this.flash.y - 46 - p * 32);
    c.restore();
  }
}
