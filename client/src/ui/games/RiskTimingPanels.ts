import {
  BaseGamePanel,
  esc,
  formatChips,
  getGameState,
  getPlayerEntry,
  setupHiDpiCanvas,
} from './shared';
import type { ExtraGamePanelContext } from './types';

/* ============================================================================
   11. CAMPO MINADO (campo-minado)
   ============================================================================ */
const MINE_PRESETS = [3, 5, 10, 15, 20] as const;

/** Mirrors the server formula so the preview ladder is honest. */
function minesMultiplier(totalCells: number, mines: number, revealedCount: number): number {
  if (revealedCount <= 0) return 1;
  let prob = 1;
  for (let i = 0; i < revealedCount; i++) {
    prob *= (totalCells - mines - i) / (totalCells - i);
  }
  return Math.max(1.05, Number((0.97 / Math.max(1e-6, prob)).toFixed(2)));
}

export class CampoMinadoPanel extends BaseGamePanel {
  private mineCount = 5;
  private stageBox!: HTMLElement;

  constructor() {
    super('campo-minado');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'campo-minado');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-cm-box></div>`;
    this.stageBox = stageEl.querySelector('[data-cm-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      mines?: number;
      revealed?: number[];
      multiplier?: number;
      nextMultiplier?: number;
    }>(ctx, 'campo-minado');

    const details = (this.localResult?.details ?? getGameState(ctx, 'campo-minado')?.lastResult?.details ?? {}) as {
      hitMine?: boolean;
      cell?: number;
      minesPositions?: number[];
      revealed?: number[];
      multiplier?: number;
    };

    const isPlaying = entry?.stage === 'playing';
    const revealedAsList = isPlaying
      ? entry?.revealed ?? []
      : Array.isArray(details.revealed)
        ? details.revealed
        : [];
    const revealed = new Set<number>(revealedAsList);
    const minesPositions = new Set<number>(
      !isPlaying && Array.isArray(details.minesPositions) ? details.minesPositions : [],
    );
    const hitCell = !isPlaying && details.hitMine && typeof details.cell === 'number' ? details.cell : -1;

    const mult = Number(isPlaying ? entry?.multiplier ?? 1 : details.multiplier ?? 1);
    const nextMult = Number(entry?.nextMultiplier ?? mult * 1.15);
    const betBase = Number(entry?.bet ?? 0);
    const cashoutVal = Math.round(betBase * mult);

    const cellsHtml = Array.from({ length: 25 }, (_, i) => {
      const isHit = i === hitCell;
      const isRevealed = revealed.has(i) && !isHit;
      const isMinePeek = !isPlaying && minesPositions.has(i) && !isHit;

      let cls = '';
      let content = '❓';
      if (isHit) {
        cls = 'bomb';
        content = '💥';
      } else if (isRevealed) {
        cls = 'safe';
        content = '💎';
      } else if (isMinePeek) {
        cls = 'bomb-peek';
        content = '💣';
      }

      const disabled = !isPlaying || isRevealed || this.pending ? 'disabled' : '';
      const mark =
        isRevealed || isHit
          ? `<span class="eg-mine-mark">${isRevealed ? '✓' : '✕'}</span>`
          : isMinePeek
            ? '<span class="eg-mine-mark">✕</span>'
            : '';
      const step =
        isRevealed && isPlaying
          ? `<span class="eg-mine-step">${minesMultiplier(25, entry?.mines ?? this.mineCount, revealedAsList.indexOf(i) + 1).toFixed(2)}x</span>`
          : '';
      return `<button type="button" class="eg-mine-cell ${cls}" data-cm-cell="${i}" aria-label="Casa ${i + 1}${isRevealed ? ' segura' : isHit || isMinePeek ? ' com bomba' : ''}" ${disabled}>${content}${mark}${step}</button>`;
    }).join('');

    const presetBtns = MINE_PRESETS.map((m) => {
      const active = this.mineCount === m ? 'active-red' : '';
      return `<button type="button" class="eg-pill-btn ${active}" data-cm-mines="${m}">${m} 💣</button>`;
    }).join('');

    const bet = this.resolveBetAmount();

    const activeMines = entry?.mines ?? this.mineCount;
    const ladder = Array.from({ length: 6 }, (_, k) => minesMultiplier(25, activeMines, k + 1));
    const ladderHtml = ladder
      .map((value, k) => {
        const reached = isPlaying && revealedAsList.length > k;
        const next = isPlaying && revealedAsList.length === k;
        return `<span class="eg-mine-rung ${reached ? 'reached' : next ? 'next' : ''}">${value.toFixed(2)}x</span>`;
      })
      .join('');

    this.stageBox.innerHTML = `
      <div class="eg-mines-head">
        <div class="eg-mines-mult">
          <span class="eg-mines-mult-label">Multiplicador</span>
          <strong class="eg-mines-mult-value mono-num">${mult.toFixed(2)}x</strong>
        </div>
        <div class="eg-mines-meta">
          <span class="badge badge-cyan mono-num">Próxima: ${nextMult.toFixed(2)}x</span>
          <span class="badge ${isPlaying ? 'badge-magenta' : 'badge-dark'} mono-num">${activeMines} 💣</span>
          <span class="badge badge-dark mono-num">${isPlaying ? `${25 - activeMines - revealedAsList.length} casas restantes` : '3–20 bombas'}</span>
        </div>
      </div>

      <div class="eg-mine-ladder">${ladderHtml}</div>

      <div class="eg-mines-grid ${hitCell >= 0 ? 'eg-mines-blast' : ''}">${cellsHtml}</div>

      ${
        isPlaying
          ? `
            <button type="button" class="btn btn-green btn-lg" style="width:100%;" data-cm-cashout ${this.pending || revealed.size === 0 ? 'disabled' : ''}>
              💰 SACAR ${formatChips(cashoutVal)} (${revealed.size}💎)
            </button>
          `
          : `
            <div class="eg-box" style="padding:8px;">
              <div class="eg-row">
                <span class="field-label" style="margin:0;">Quantidade de Bombas (3–20)</span>
                <span class="mono-num" style="color:var(--alert-red);">${this.mineCount} 💣</span>
              </div>
              <div class="eg-grid-3" style="grid-template-columns:repeat(5,1fr);">${presetBtns}</div>
              <input type="range" class="eg-slider" min="3" max="20" value="${this.mineCount}" data-cm-range />
            </div>
            <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-cm-start ${this.canAffordBet() ? '' : 'disabled'}>
              💣 INICIAR CAMPO MINADO (${formatChips(bet)})
            </button>
          `
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-cm-cell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cell = Number(btn.dataset.cmCell);
        void this.sendAction('reveal', {
          data: { cell },
          sfx: 'click',
          suppressResultSfx: false,
        }).then((res) => {
          if (res.result?.details?.hitMine) {
            this.ctx.playSfx('boom');
          } else if (res.ok) {
            this.ctx.playSfx('coin');
          }
        });
      });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-cm-cashout]')?.addEventListener('click', () => {
      void this.sendAction('cashout', { sfx: 'win' });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-cm-mines]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.mineCount = Number(btn.dataset.cmMines);
        this.syncStage(this.ctx);
      });
    });

    this.stageBox.querySelector<HTMLInputElement>('[data-cm-range]')?.addEventListener('input', (e) => {
      this.mineCount = Math.max(3, Math.min(20, Number((e.target as HTMLInputElement).value)));
      this.syncStage(this.ctx);
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-cm-start]')?.addEventListener('click', () => {
      void this.sendAction('start', {
        amount: bet,
        data: { mines: this.mineCount },
        sfx: 'coin',
        suppressResultSfx: true,
      });
    });
  }
}

/* ============================================================================
   12. PLINKO DA GAMBIARRA (plinko-gambiarra)
   ============================================================================ */
type PlinkoRisk = 'low' | 'med' | 'insane';
type PlinkoBallCount = 1 | 3 | 5 | 10;

const BALL_COUNTS: readonly PlinkoBallCount[] = [1, 3, 5, 10];
const BALL_PALETTE = [
  '#FFD13B',
  '#00F0FF',
  '#FF2E88',
  '#22C55E',
  '#A855F7',
  '#FB923C',
  '#38BDF8',
  '#F472B6',
  '#FACC15',
  '#4ADE80',
] as const;

interface PlinkoBallDrop {
  path: number[];
  bucket: number;
  multiplier: number;
  payout: number;
  color: string;
  delayMs: number;
  trail: Array<{ x: number; y: number }>;
  lastPegRow: number;
  landed: boolean;
}

interface PlinkoSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
}

interface PlinkoBucketTag {
  bucket: number;
  text: string;
  color: string;
  startedAt: number;
}

const RISK_MULTS: Record<PlinkoRisk, readonly number[]> = {
  low: [3.2, 1.8, 1.2, 0.9, 0.6, 0.9, 1.2, 1.8, 3.2],
  med: [8.0, 2.8, 1.4, 0.7, 0.4, 0.7, 1.4, 2.8, 8.0],
  insane: [21.0, 4.4, 1.45, 0.3, 0.2, 0.3, 1.45, 4.4, 21.0],
};

export class PlinkoGambiarraPanel extends BaseGamePanel {
  private risk: PlinkoRisk = 'med';
  private ballCount: PlinkoBallCount = 1;
  private lastDropBallCount = 1;
  private slot = 4;
  private dropping = false;
  private stageBox!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private controlsBox!: HTMLElement;

  private activeDrops: PlinkoBallDrop[] = [];
  private sparks: PlinkoSpark[] = [];
  private pegGlowUntil: Map<string, number> = new Map();
  private bucketFlashUntil: Record<number, number> = {};
  private bucketTags: PlinkoBucketTag[] = [];
  private animBucket: number | null = null;
  private dropStartAt = 0;
  private singleDropMs = 1350;
  private pendingResultWon: boolean | null = null;

  constructor() {
    super('plinko-gambiarra');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box" data-plinko-stage data-plinko-balls="1">
        <div class="eg-canvas-box">
          <canvas class="eg-canvas" width="460" height="235" data-plinko-canvas></canvas>
        </div>
        <div data-plinko-controls></div>
      </div>
    `;
    this.stageBox = stageEl.querySelector('[data-plinko-stage]') as HTMLElement;
    this.canvas = stageEl.querySelector('[data-plinko-canvas]') as HTMLCanvasElement;
    this.controlsBox = stageEl.querySelector('[data-plinko-controls]') as HTMLElement;
    this.canvas.style.cursor = 'pointer';
    this.canvas.addEventListener('click', (ev) => {
      if (this.dropping) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0) return;
      const x = ((ev.clientX - rect.left) / rect.width) * 460;
      const marginX = 32;
      const slotW = (460 - marginX * 2) / 8;
      const picked = Math.min(8, Math.max(0, Math.round((x - marginX) / slotW)));
      this.slot = picked;
      this.animBucket = null;
      this.ctx.playSfx('click');
      this.syncStage(this.ctx);
    });
    this.drawBoard([], null, performance.now());
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.controlsBox || !this.stageBox) return;

    this.stageBox.setAttribute(
      'data-plinko-balls',
      String(this.dropping ? this.activeDrops.length : this.lastDropBallCount),
    );

    if (!this.dropping) {
      this.drawBoard([], this.animBucket, performance.now());
    }

    const risks: { id: PlinkoRisk; label: string }[] = [
      { id: 'low', label: '🟢 Baixa' },
      { id: 'med', label: '🟡 Média' },
      { id: 'insane', label: '🔥 Insana' },
    ];

    const riskBtns = risks
      .map((r) => {
        const active = this.risk === r.id ? (r.id === 'insane' ? 'active-magenta' : 'active-gold') : '';
        return `<button type="button" class="eg-pill-btn ${active}" data-pk-risk="${r.id}" ${this.dropping ? 'disabled' : ''}>${r.label}</button>`;
      })
      .join('');

    const ballBtns = BALL_COUNTS.map((cnt) => {
      const active = this.ballCount === cnt ? 'active' : '';
      return `<button type="button" class="eg-pill-btn ${active}" data-pk-balls="${cnt}" ${this.dropping ? 'disabled' : ''}>${cnt}x ⚪</button>`;
    }).join('');

    const slotBtns = Array.from({ length: 9 }, (_, i) => {
      const active = this.slot === i ? 'active' : '';
      return `<button type="button" class="eg-pill-btn ${active}" style="padding:5px 2px;" data-pk-slot="${i}" ${this.dropping ? 'disabled' : ''}>${i + 1}</button>`;
    }).join('');

    const betPerBall = this.resolveBetAmount();
    const totalBet = betPerBall * this.ballCount;
    const enoughChips = totalBet > 0 && totalBet <= ctx.localPlayer.chips;
    const canDrop = this.isMatchPlaying() && enoughChips && !this.dropping && !this.pending;

    this.controlsBox.innerHTML = `
      <div class="eg-row" style="align-items:stretch;">
        <div style="flex:1;min-width:165px;">
          <span class="field-label" style="margin:0 0 4px;">Risco</span>
          <div class="eg-grid-3">${riskBtns}</div>
        </div>
        <div style="flex:1;min-width:170px;">
          <span class="field-label" style="margin:0 0 4px;">Bolinhas (${this.ballCount}x)</span>
          <div class="eg-grid-4">${ballBtns}</div>
        </div>
      </div>
      <div class="eg-row">
        <span class="field-label" style="margin:0;">Cano PVC (${this.slot + 1}) → Pirâmide Justa (mesma chance em todos)</span>
        <span class="badge ${enoughChips ? 'badge-gold' : 'badge-red'} mono-num">
          ${this.ballCount} × ${formatChips(betPerBall)} = ${formatChips(totalBet)}
        </span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(9,1fr);gap:4px;">${slotBtns}</div>
      <button type="button" class="btn btn-cyan btn-lg" style="width:100%;" data-pk-drop data-eg-primary ${canDrop ? '' : 'disabled'}>
        ${
          this.dropping
            ? `⚡ CHUVA DE ${this.activeDrops.length} BOLINHA${this.activeDrops.length > 1 ? 'S' : ''}...`
            : !enoughChips && betPerBall > 0
              ? `❌ SALDO INSUFICIENTE (${formatChips(totalBet)})`
              : `🔧 SOLTAR ${this.ballCount > 1 ? `${this.ballCount} BOLINHAS` : 'BOLINHA'} (${formatChips(totalBet)})`
        }
      </button>
    `;

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pk-risk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.risk = btn.dataset.pkRisk as PlinkoRisk;
        this.animBucket = null;
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pk-balls]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.ballCount = Number(btn.dataset.pkBalls) as PlinkoBallCount;
        this.lastDropBallCount = this.ballCount;
        this.animBucket = null;
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pk-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.slot = Number(btn.dataset.pkSlot);
        this.animBucket = null;
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pk-drop]')?.addEventListener('click', () => {
      void this.handleDrop(betPerBall);
    });
  }

  private async handleDrop(betPerBall: number): Promise<void> {
    if (this.dropping || betPerBall <= 0 || betPerBall * this.ballCount > this.ctx.localPlayer.chips) {
      return;
    }
    this.dropping = true;
    this.animBucket = null;
    this.lastDropBallCount = this.ballCount;
    this.sparks = [];
    this.pegGlowUntil.clear();
    this.bucketFlashUntil = {};
    this.bucketTags = [];

    const res = await this.sendAction('drop', {
      amount: betPerBall,
      data: { risk: this.risk, slot: this.slot, balls: this.ballCount },
      sfx: 'coin',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.dropping = false;
      this.activeDrops = [];
      this.syncStage(this.ctx);
      return;
    }

    const details = res.result?.details ?? {};
    const serverDrops = Array.isArray(details.drops)
      ? (details.drops as Array<{ path?: number[]; bucket?: number; multiplier?: number; payout?: number }>)
      : null;

    if (serverDrops && serverDrops.length > 0) {
      this.activeDrops = serverDrops.map((d, idx) => {
        const bucket = typeof d.bucket === 'number' ? d.bucket : this.slot;
        const rawPath = Array.isArray(d.path) ? d.path : [];
        return {
          path: rawPath.length >= 2 ? rawPath : this.buildFallbackPath(this.slot, bucket),
          bucket,
          multiplier: Number(d.multiplier ?? 1),
          payout: Number(d.payout ?? 0),
          color: BALL_PALETTE[idx % BALL_PALETTE.length]!,
          delayMs: idx * 85,
          trail: [],
          lastPegRow: 0,
          landed: false,
        };
      });
    } else {
      const rawPath = Array.isArray(details.path) ? (details.path as number[]) : [];
      const bucket = typeof details.bucket === 'number' ? details.bucket : this.slot;
      this.activeDrops = [
        {
          path: rawPath.length >= 2 ? rawPath : this.buildFallbackPath(this.slot, bucket),
          bucket,
          multiplier: Number(details.multiplier ?? res.result?.multiplier ?? 1),
          payout: Number(res.result?.payout ?? 0),
          color: BALL_PALETTE[0],
          delayMs: 0,
          trail: [],
          lastPegRow: 0,
          landed: false,
        },
      ];
    }

    this.lastDropBallCount = this.activeDrops.length;
    this.animBucket = typeof details.bucket === 'number' ? details.bucket : this.activeDrops[0]?.bucket ?? null;
    this.pendingResultWon = Boolean(res.result?.won);
    this.dropStartAt = performance.now();
    this.syncStage(this.ctx);
    this.tickDrop(performance.now());
  }

  private buildFallbackPath(start: number, end: number): number[] {
    const rows = 8;
    const path: number[] = [start];
    for (let r = 1; r <= rows; r++) {
      const t = r / rows;
      path.push(start + (end - start) * t);
    }
    return path;
  }

  private tickDrop(now: number): void {
    const elapsed = now - this.dropStartAt;
    const w = 460;
    const h = 235;
    const cols = 9;
    const marginX = 32;
    const slotW = (w - marginX * 2) / (cols - 1);
    const topY = 38;
    const bottomY = h - 36;

    const liveBalls: Array<{ rowFloat: number; totalRows: number; colFloat: number; drop: PlinkoBallDrop; progress: number }> = [];
    let allLanded = true;

    for (const drop of this.activeDrops) {
      const localElapsed = elapsed - drop.delayMs;
      if (localElapsed < 0) {
        allLanded = false;
        continue;
      }
      const progress = Math.min(1, localElapsed / this.singleDropMs);
      const funnelSplit = 0.14;
      const pyramidProg = progress <= funnelSplit ? 0 : (progress - funnelSplit) / (1 - funnelSplit);
      const rows = Math.max(1, drop.path.length - 1);
      const f = pyramidProg * rows;
      const r0 = Math.min(rows, Math.floor(f));
      const r1 = Math.min(rows, r0 + 1);
      const frac = f - r0;
      const xVal =
        (drop.path[r0] ?? 4) +
        ((drop.path[r1] ?? 4) - (drop.path[r0] ?? 4)) * frac;

      if (r0 > drop.lastPegRow && r0 < rows) {
        drop.lastPegRow = r0;
        const px = marginX + Math.max(0, Math.min(cols - 1, xVal)) * slotW;
        const py = topY + (r0 / rows) * (bottomY - topY);
        this.pegGlowUntil.set(`${r0}:${Math.round(xVal * 2)}`, now + 320);
        this.ctx.playSfx('peg');
        for (let s = 0; s < 4; s++) {
          const ang = -Math.PI * Math.random();
          const spd = 30 + Math.random() * 58;
          this.sparks.push({
            x: px,
            y: py,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 14,
            color: drop.color,
            life: 1,
          });
        }
      }

      if (progress < 1) {
        allLanded = false;
        liveBalls.push({ rowFloat: f, totalRows: rows, colFloat: xVal, drop, progress });
      } else if (!drop.landed) {
        drop.landed = true;
        this.ctx.playSfx('coin');
        this.bucketFlashUntil[drop.bucket] = now + 450;
        this.bucketTags.push({
          bucket: drop.bucket,
          text: `${drop.multiplier}x`,
          color: drop.multiplier >= 1.5 ? '#FFD13B' : drop.multiplier >= 1 ? '#22C55E' : '#00F0FF',
          startedAt: now,
        });
      }
    }

    for (const sp of this.sparks) {
      sp.x += sp.vx * 0.016;
      sp.y += sp.vy * 0.016;
      sp.vy += 120 * 0.016;
      sp.life -= 0.065;
    }
    this.sparks = this.sparks.filter((sp) => sp.life > 0);
    this.bucketTags = this.bucketTags.filter((tag) => now - tag.startedAt < 850);

    const anyTagsAlive = this.bucketTags.length > 0 || this.sparks.length > 0;
    this.drawBoard(liveBalls, allLanded ? this.animBucket : null, now);

    if (!allLanded || anyTagsAlive) {
      this.scheduleRaf((t) => this.tickDrop(t));
    } else {
      this.dropping = false;
      this.activeDrops = [];
      if (this.pendingResultWon !== null) {
        this.ctx.playSfx(this.pendingResultWon ? 'win' : 'loss');
        this.pendingResultWon = null;
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }
  }

  private drawBoard(
    balls: Array<{ rowFloat: number; totalRows: number; colFloat: number; drop: PlinkoBallDrop; progress: number }>,
    highlightBucket: number | null,
    now: number,
  ): void {
    const w = 460;
    const h = 235;
    const c = setupHiDpiCanvas(this.canvas, w, h);
    if (!c) return;

    c.clearRect(0, 0, w, h);

    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#2A1656');
    bg.addColorStop(1, '#120826');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    const cols = 9;
    const marginX = 32;
    const usableW = w - marginX * 2;
    const slotW = usableW / (cols - 1);
    const topY = 38;
    const bottomY = h - 36;
    const rows = 8;
    const rowH = (bottomY - topY) / rows;
    const apexX = marginX + 4 * slotW;

    // Curved glowing PVC funnel pipe from selected top slot into pyramid apex
    const dropX = marginX + this.slot * slotW;
    c.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    c.lineWidth = 10;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(dropX, 11);
    c.bezierCurveTo(dropX, 25, apexX, 20, apexX, topY - 4);
    c.stroke();

    c.strokeStyle = '#00F0FF';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(dropX, 11);
    c.bezierCurveTo(dropX, 25, apexX, 20, apexX, topY - 4);
    c.stroke();

    c.fillStyle = '#00F0FF';
    c.beginPath();
    c.moveTo(dropX - 7, 3);
    c.lineTo(dropX + 7, 3);
    c.lineTo(dropX, 14);
    c.closePath();
    c.fill();

    // True triangular 8-row peg pyramid centered on col 4
    for (let r = 0; r < rows; r++) {
      const y = topY + r * rowH;
      const pegCount = r + 2;
      const startCol = 4 - (pegCount - 1) * 0.5;
      for (let i = 0; i < pegCount; i++) {
        const colPos = startCol + i;
        const px = marginX + colPos * slotW;
        const glowUntil = this.pegGlowUntil.get(`${r}:${Math.round(colPos * 2)}`) ?? 0;
        const lit = glowUntil > now;

        c.fillStyle = lit ? 'rgba(0, 240, 255, 0.55)' : 'rgba(255, 46, 136, 0.28)';
        c.beginPath();
        c.arc(px, y, lit ? 8.2 : 6, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = lit ? '#00F0FF' : '#FFF8E7';
        c.beginPath();
        c.arc(px, y, lit ? 3.8 : 3, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Peg bounce sparks
    for (const sp of this.sparks) {
      c.globalAlpha = Math.max(0, sp.life);
      c.fillStyle = sp.color;
      c.beginPath();
      c.arc(sp.x, sp.y, 2.4, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // Bottom multiplier buckets
    const mults = RISK_MULTS[this.risk];
    const bucketW = (w - 20) / cols;
    for (let i = 0; i < cols; i++) {
      const bx = 10 + i * bucketW;
      const by = h - 29;
      const m = mults[i] ?? 1;
      const isFlashing = (this.bucketFlashUntil[i] ?? 0) > now;
      const isHit = highlightBucket === i || isFlashing;
      c.fillStyle = isHit
        ? '#FFD13B'
        : m >= 3
          ? '#FF2E88'
          : m >= 1.1
            ? '#16A34A'
            : '#334155';
      c.beginPath();
      c.roundRect(bx + 2, by, bucketW - 4, 23, 5);
      c.fill();
      c.strokeStyle = isHit ? '#FFF8E7' : '#0B0516';
      c.lineWidth = isHit ? 2.5 : 1.5;
      c.stroke();

      c.fillStyle = isHit || m >= 3 ? '#0B0516' : '#FFF8E7';
      c.font = 'bold 10px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.fillText(`${m}x`, bx + bucketW / 2, by + 15);
    }

    // Floating multiplier tags above buckets
    for (const tag of this.bucketTags) {
      const age = Math.min(1, (now - tag.startedAt) / 850);
      const tx = 10 + tag.bucket * bucketW + bucketW / 2;
      const ty = h - 36 - age * 26;
      c.globalAlpha = 1 - age * age;
      c.fillStyle = tag.color;
      c.font = '800 11px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      c.fillText(tag.text, tx, ty);
    }
    c.globalAlpha = 1;

    // Animated multi-balls + neon trails (funnel zip + pyramid bounce)
    for (const ball of balls) {
      let bx: number;
      let by: number;
      if (ball.progress <= 0.14) {
        const ft = ball.progress / 0.14;
        const inv = 1 - ft;
        // Cubic bezier matching the PVC entry funnel curve
        bx =
          inv * inv * inv * dropX +
          3 * inv * inv * ft * dropX +
          3 * inv * ft * ft * apexX +
          ft * ft * ft * apexX;
        by =
          inv * inv * inv * 11 +
          3 * inv * inv * ft * 25 +
          3 * inv * ft * ft * 20 +
          ft * ft * ft * (topY - 4);
      } else {
        const clampedCol = Math.max(0, Math.min(cols - 1, ball.colFloat));
        bx = marginX + clampedCol * slotW;
        const bounce = Math.abs(Math.sin(ball.rowFloat * Math.PI)) * 5.5;
        by = topY + (ball.rowFloat / ball.totalRows) * (bottomY - topY) - bounce;
      }

      ball.drop.trail.push({ x: bx, y: by });
      if (ball.drop.trail.length > 10) ball.drop.trail.shift();

      ball.drop.trail.forEach((pt, idx) => {
        const ratio = (idx + 1) / ball.drop.trail.length;
        c.globalAlpha = ratio * 0.48;
        c.fillStyle = ball.drop.color;
        c.beginPath();
        c.arc(pt.x, pt.y, 1.8 + ratio * 3.8, 0, Math.PI * 2);
        c.fill();
      });
      c.globalAlpha = 1;

      c.globalAlpha = 0.35;
      c.fillStyle = ball.drop.color;
      c.beginPath();
      c.arc(bx, by, 9.8, 0, Math.PI * 2);
      c.fill();
      c.globalAlpha = 1;

      c.fillStyle = ball.drop.color;
      c.beginPath();
      c.arc(bx, by, 5.8, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#0B0516';
      c.lineWidth = 1.6;
      c.stroke();
    }
  }
}

/* ============================================================================
   13. TORRE DE ENGRADADO ("VAI CAIR!") (torre-engradado)
   ============================================================================ */
export class TorreEngradadoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;

  constructor() {
    super('torre-engradado');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'torre-engradado');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-te-box></div>`;
    this.stageBox = stageEl.querySelector('[data-te-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      floor?: number;
      maxFloors?: number;
      pickedCols?: number[];
      multiplier?: number;
      nextMultiplier?: number;
    }>(ctx, 'torre-engradado');

    const details = (this.localResult?.details ?? getGameState(ctx, 'torre-engradado')?.lastResult?.details ?? {}) as {
      collapsed?: boolean;
      floor?: number;
      pickedCols?: number[];
      rottenCol?: number;
      multiplier?: number;
    };

    const isPlaying = entry?.stage === 'playing';
    const maxFloors = Number(entry?.maxFloors ?? 8);
    const currentFloor = Number(isPlaying ? entry?.floor ?? 0 : details.floor ?? 0);
    const pickedCols = isPlaying
      ? entry?.pickedCols ?? []
      : Array.isArray(details.pickedCols)
        ? details.pickedCols
        : [];
    const collapsed = !isPlaying && Boolean(details.collapsed);
    const rottenCol = typeof details.rottenCol === 'number' ? details.rottenCol : -1;

    const mult = Number(isPlaying ? entry?.multiplier ?? 1 : details.multiplier ?? 1);
    const nextMult = Number(entry?.nextMultiplier ?? mult * 1.4);
    const betBase = Number(entry?.bet ?? 0);
    const cashoutVal = Math.round(betBase * mult);

    const floorsHtml = Array.from({ length: maxFloors }, (_, f) => {
      const isCurrent = isPlaying && f === currentFloor;
      const isCleared = f < pickedCols.length;
      const isFailedFloor = collapsed && f === currentFloor;
      const floorMult = Math.pow(1.42, f + 1).toFixed(2);

      const cratesHtml = [0, 1, 2]
        .map((col) => {
          let cls = '';
          let label = '📦';
          if (isCleared && pickedCols[f] === col) {
            cls = 'picked-safe';
            label = '🍺 FIRME';
          } else if (isFailedFloor && col === rottenCol) {
            cls = 'picked-rotten';
            label = '💥 PODRE';
          }

          const disabled = !isCurrent || this.pending ? 'disabled' : '';
          return `<button type="button" class="eg-crate-btn ${cls}" data-te-pick="${col}" ${disabled}>${label}</button>`;
        })
        .join('');

      return `
        <div class="eg-tower-floor ${isCurrent ? 'current' : isCleared ? 'cleared' : ''}">
          <span class="mono-num" style="font-size:0.72rem;color:${isCurrent ? 'var(--gold)' : 'var(--cream-muted)'};">
            ${f + 1}º (${floorMult}x)
          </span>
          ${cratesHtml}
        </div>
      `;
    }).join('');

    const bet = this.resolveBetAmount();

    this.stageBox.innerHTML = `
      <div class="eg-row">
        <span class="badge badge-gold mono-num">Andar: ${currentFloor}/${maxFloors} • ${mult.toFixed(2)}x</span>
        ${isPlaying ? `<span class="badge badge-cyan mono-num">Próx: ${nextMult.toFixed(2)}x</span>` : ''}
      </div>

      <div class="eg-tower-stack">${floorsHtml}</div>

      ${
        isPlaying
          ? `
            <button type="button" class="btn btn-green btn-lg" style="width:100%;" data-te-cashout ${this.pending || currentFloor === 0 ? 'disabled' : ''}>
              💰 SACAR ${formatChips(cashoutVal)}
            </button>
          `
          : `
            <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-te-start ${this.canAffordBet() ? '' : 'disabled'}>
              📦 EMPILHAR ENGRADADOS (${formatChips(bet)})
            </button>
          `
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-te-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const col = Number(btn.dataset.tePick);
        void this.sendAction('pick', {
          data: { col },
          sfx: 'click',
          suppressResultSfx: false,
        }).then((res) => {
          if (res.result?.details?.collapsed) {
            this.ctx.playSfx('boom');
          } else if (res.ok) {
            this.ctx.playSfx('coin');
          }
        });
      });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-te-cashout]')?.addEventListener('click', () => {
      void this.sendAction('cashout', { sfx: 'win' });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-te-start]')?.addEventListener('click', () => {
      void this.sendAction('start', { amount: bet, sfx: 'coin', suppressResultSfx: true });
    });
  }
}
