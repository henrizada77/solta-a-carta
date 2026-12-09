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
   14. TIGRÃO SORTUDO (tigrao-sortudo)
   ============================================================================ */
interface TigerSymbolMeta {
  emoji: string;
  label: string;
}

const TIGER_SYMBOL_UI: Record<string, TigerSymbolMeta> = {
  tigre: { emoji: '🐯', label: 'Tigrão' },
  diamante: { emoji: '💎', label: 'Diamante' },
  ficha: { emoji: '🪙', label: 'Ficha' },
  cerveja: { emoji: '🍺', label: 'Breja' },
  sino: { emoji: '🔔', label: 'Sino' },
  limao: { emoji: '🍋', label: 'Limão' },
};

export class TigraoSortudoPanel extends BaseGamePanel {
  private spinning = false;
  private respinningMode = false;
  private lockReel = 0;
  private stageBox!: HTMLElement;

  constructor() {
    super('tigrao-sortudo');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-tigrao-box></div>`;
    this.stageBox = stageEl.querySelector('[data-tigrao-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const meta = getGameState(ctx, 'tigrao-sortudo')?.meta ?? {};
    const lastPlays = (meta.lastPlays ?? {}) as Record<
      string,
      { bet: number; reels: string[]; lastPayout: number; canRespin: boolean; canDouble: boolean }
    >;
    const myPlay = lastPlays[ctx.localPlayer.id];
    const details = (this.localResult?.details ?? getGameState(ctx, 'tigrao-sortudo')?.lastResult?.details ?? {}) as {
      reels?: string[];
      canRespin?: boolean;
      respinCost?: number;
      canDouble?: boolean;
    };

    const reels = Array.isArray(details.reels)
      ? details.reels
      : Array.isArray(myPlay?.reels)
        ? myPlay.reels
        : ['tigre', 'diamante', 'tigre'];

    const canRespin = Boolean(myPlay?.canRespin ?? details.canRespin) && !this.spinning;
    const respinCost = Number(details.respinCost ?? Math.max(10, Math.round((myPlay?.bet ?? 100) * 0.5)));
    const canDouble = Boolean(myPlay?.canDouble ?? details.canDouble) && !this.spinning;
    const bet = this.resolveBetAmount();

    const reelsHtml = [0, 1, 2]
      .map((idx) => {
        const symId = reels[idx] ?? 'tigre';
        const ui = TIGER_SYMBOL_UI[symId] ?? { emoji: '🐯', label: symId };
        const isLocked = canRespin && this.lockReel === idx;
        const isSpinningReel = this.spinning && !(this.lockReel === idx && this.respinningMode);
        const symbolPool = Object.values(TIGER_SYMBOL_UI);
        const stripSymbols = isSpinningReel
          ? Array.from(
              { length: 4 },
              () => symbolPool[Math.floor(Math.random() * symbolPool.length)]!,
            )
          : [ui];
        const stripHtml = stripSymbols
          .map(
            (sym) => `
              <div class="eg-reel-cell">
                <span class="eg-reel-emoji">${sym.emoji}</span>
                <span class="eg-reel-label">${esc(sym.label)}</span>
              </div>
            `,
          )
          .join('');

        return `
          <div class="eg-reel-col">
            <div class="eg-reel-window ${isSpinningReel ? 'spinning' : ''} ${isLocked ? 'locked' : ''}"
              style="background:linear-gradient(180deg, #FFFDF7 0%, #FFEED2 100%);" data-tigrao-reel="${idx}">
              <div class="eg-reel-strip">${stripHtml}</div>
            </div>
            ${
              canRespin
                ? `<button type="button" class="eg-pill-btn ${isLocked ? 'active' : ''}" style="width:100%;padding:4px;" data-tigrao-lock="${idx}">
                     ${isLocked ? '🔒 TRAVADO' : `Travar #${idx + 1}`}
                   </button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    this.stageBox.innerHTML = `
      <div class="eg-slot-machine" style="background:linear-gradient(180deg, #4A1259 0%, #1F082F 100%);">${reelsHtml}</div>

      <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-tigrao-spin data-eg-primary ${this.canAffordBet() && !this.spinning ? '' : 'disabled'}>
        ${this.spinning ? '🎰 SOLTANDO A CARTA...' : `🐯 GIRAR TIGRÃO (${formatChips(bet)})`}
      </button>

      ${
        canRespin || canDouble
          ? `
            <div class="eg-grid-2">
              ${
                canRespin
                  ? `<button type="button" class="btn btn-cyan btn-sm" data-tigrao-respin ${ctx.localPlayer.chips >= respinCost && !this.pending ? '' : 'disabled'}>
                       🔄 Re-spin Trava #${this.lockReel + 1} (${formatChips(respinCost)})
                     </button>`
                  : '<div></div>'
              }
              ${
                canDouble
                  ? `<button type="button" class="btn btn-primary btn-sm" data-tigrao-double ${ctx.localPlayer.chips >= (myPlay?.lastPayout ?? 0) && !this.pending ? '' : 'disabled'}>
                       🔥 Dobra ou Zera (${formatChips(myPlay?.lastPayout ?? 0)})
                     </button>`
                  : '<div></div>'
              }
            </div>
          `
          : ''
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-tigrao-lock]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.lockReel = Number(btn.dataset.tigraoLock);
        this.syncStage(this.ctx);
      });
    });

    if (canRespin) {
      this.stageBox.querySelectorAll<HTMLElement>('[data-tigrao-reel]').forEach((reelEl) => {
        reelEl.style.cursor = 'pointer';
        reelEl.addEventListener('click', () => {
          ctx.playSfx('click');
          this.lockReel = Number(reelEl.dataset.tigraoReel);
          this.syncStage(this.ctx);
        });
      });
    }

    this.stageBox.querySelector<HTMLButtonElement>('[data-tigrao-spin]')?.addEventListener('click', () => {
      void this.triggerSlot('spin', bet, false);
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-tigrao-respin]')?.addEventListener('click', () => {
      void this.triggerSlot('respin', undefined, true);
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-tigrao-double]')?.addEventListener('click', () => {
      void this.sendAction('double', { sfx: 'allin' });
    });
  }

  private async triggerSlot(action: 'spin' | 'respin', amount: number | undefined, isRespin: boolean): Promise<void> {
    if (this.spinning) return;
    this.spinning = true;
    this.respinningMode = isRespin;

    const res = await this.sendAction(action, {
      amount,
      data: isRespin ? { lockReel: this.lockReel } : undefined,
      sfx: 'spin',
      suppressResultSfx: true,
    });

    this.scheduleTimeout(() => {
      this.spinning = false;
      this.respinningMode = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 650);
  }
}

/* ============================================================================
   15. BICHÃO 3000 - SLOT DO BICHO (bichao-3000)
   ============================================================================ */
interface BichaoAnimal {
  id: number;
  name: string;
  emoji: string;
}

const BICHAO_ANIMALS: readonly BichaoAnimal[] = [
  { id: 0, name: 'Capivara', emoji: '🦫' },
  { id: 1, name: 'Pombo', emoji: '🕊️' },
  { id: 2, name: 'Caramelo', emoji: '🐕' },
  { id: 3, name: 'Jacaré', emoji: '🐊' },
  { id: 4, name: 'Tucano', emoji: '🦜' },
  { id: 5, name: 'Gato', emoji: '🐱' },
  { id: 6, name: 'Tamanduá', emoji: '🐜' },
  { id: 7, name: 'Onça', emoji: '🐆' },
];

export class Bichao3000Panel extends BaseGamePanel {
  private mainAnimal = 0;
  private safeAnimal = 2;
  private pickTarget: 'main' | 'safe' = 'main';
  private spinning = false;
  private stageBox!: HTMLElement;

  constructor() {
    super('bichao-3000');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-b3-box></div>`;
    this.stageBox = stageEl.querySelector('[data-b3-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const details = (this.localResult?.details ?? getGameState(ctx, 'bichao-3000')?.lastResult?.details ?? {}) as {
      reels?: number[];
    };

    const reels =
      Array.isArray(details.reels) && details.reels.length === 3
        ? details.reels
        : [this.mainAnimal, this.safeAnimal, this.mainAnimal];

    const reelsHtml = reels
      .map((aIdx) => {
        const animal = BICHAO_ANIMALS[aIdx] ?? BICHAO_ANIMALS[0];
        const stripSymbols = this.spinning
          ? Array.from(
              { length: 4 },
              () => BICHAO_ANIMALS[Math.floor(Math.random() * BICHAO_ANIMALS.length)]!,
            )
          : [animal];
        const stripHtml = stripSymbols
          .map(
            (sym) => `
              <div class="eg-reel-cell">
                <span class="eg-reel-emoji">${sym.emoji}</span>
                <span class="eg-reel-label">${esc(sym.name)}</span>
              </div>
            `,
          )
          .join('');
        return `
          <div class="eg-reel-col">
            <div class="eg-reel-window ${this.spinning ? 'spinning' : ''}"
              style="background:linear-gradient(180deg, #FFFDF7 0%, #E0F7FA 100%);">
              <div class="eg-reel-strip">${stripHtml}</div>
            </div>
          </div>
        `;
      })
      .join('');

    const animalBtns = BICHAO_ANIMALS.map((a) => {
      const isMain = this.mainAnimal === a.id;
      const isSafe = this.safeAnimal === a.id;
      const cls = isMain ? 'active-gold' : isSafe ? 'active' : '';
      const tag = isMain ? '15x' : isSafe ? '50%' : '';
      return `
        <button type="button" class="eg-pill-btn ${cls}" data-b3-animal="${a.id}" ${this.spinning ? 'disabled' : ''}>
          <span>${a.emoji} ${esc(a.name)}</span>
          ${tag ? `<span class="mono-num" style="font-size:0.66rem;">${tag}</span>` : ''}
        </button>
      `;
    }).join('');

    const bet = this.resolveBetAmount();

    this.stageBox.innerHTML = `
      <div class="eg-slot-machine" style="background:linear-gradient(180deg, #3B1254 0%, #170826 100%);border-color:var(--neon-cyan);">${reelsHtml}</div>

      <div class="eg-grid-2">
        <button type="button" class="eg-pill-btn ${this.pickTarget === 'main' ? 'active-gold' : ''}" data-b3-mode="main">
          <span>🏆 Bicho Principal (15x)</span>
          <span style="font-size:0.68rem;">${BICHAO_ANIMALS[this.mainAnimal]?.emoji} ${esc(BICHAO_ANIMALS[this.mainAnimal]?.name)}</span>
        </button>
        <button type="button" class="eg-pill-btn ${this.pickTarget === 'safe' ? 'active' : ''}" data-b3-mode="safe">
          <span>🛡️ Bicho Seguro (50%)</span>
          <span style="font-size:0.68rem;">${BICHAO_ANIMALS[this.safeAnimal]?.emoji} ${esc(BICHAO_ANIMALS[this.safeAnimal]?.name)}</span>
        </button>
      </div>

      <div class="eg-grid-4">${animalBtns}</div>

      <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-b3-spin data-eg-primary ${this.canAffordBet() && !this.spinning ? '' : 'disabled'}>
        ${this.spinning ? '🎰 GIRANDO O BICHÃO...' : `🦁 RODAR BICHÃO 3000 (${formatChips(bet)})`}
      </button>
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-b3-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.pickTarget = btn.dataset.b3Mode as 'main' | 'safe';
        this.syncStage(this.ctx);
      });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-b3-animal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        const id = Number(btn.dataset.b3Animal);
        if (this.pickTarget === 'main') {
          this.mainAnimal = id;
          if (this.safeAnimal === id) {
            this.safeAnimal = (id + 1) % BICHAO_ANIMALS.length;
          }
        } else {
          if (id === this.mainAnimal) {
            this.mainAnimal = (id + 1) % BICHAO_ANIMALS.length;
          }
          this.safeAnimal = id;
        }
        this.syncStage(this.ctx);
      });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-b3-spin]')?.addEventListener('click', () => {
      void this.handleSpin(bet);
    });
  }

  private async handleSpin(bet: number): Promise<void> {
    if (this.spinning || bet <= 0) return;
    this.spinning = true;
    const res = await this.sendAction('spin', {
      amount: bet,
      data: { mainAnimal: this.mainAnimal, safeAnimal: this.safeAnimal },
      sfx: 'spin',
      suppressResultSfx: true,
    });
    this.scheduleTimeout(() => {
      this.spinning = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 700);
  }
}

/* ============================================================================
   16. SINUCA DE BOTECO (sinuca-boteco) — Showstopper 2D Physics + Chalk Ritual
   ============================================================================ */
const POOL_W = 540;
const POOL_H = 290;
const BALL_R = 11.5;
const FELT_MIN_X = 28;
const FELT_MAX_X = POOL_W - 28;
const FELT_MIN_Y = 26;
const FELT_MAX_Y = POOL_H - 26;

const POCKET_COORDS: readonly { x: number; y: number; label: string }[] = [
  { x: 28, y: 26, label: 'Sup-Esq' },
  { x: POOL_W / 2, y: 21, label: 'Sup-Mei' },
  { x: POOL_W - 28, y: 26, label: 'Sup-Dir' },
  { x: 28, y: POOL_H - 26, label: 'Inf-Esq' },
  { x: POOL_W / 2, y: POOL_H - 21, label: 'Inf-Mei' },
  { x: POOL_W - 28, y: POOL_H - 26, label: 'Inf-Dir' },
];

interface PoolSimBall {
  id: number; // 0 = cue, 1..3 = object, 8 = 8-ball
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  stripe: boolean;
  label: string;
  active: boolean;
  sinkingTo: { x: number; y: number } | null;
  scale: number;
  /** Roll angle (radians) used to spin stripe bands like a real rolling ball. */
  roll?: number;
  /** Recent positions used to draw the speed trail. */
  trail?: { x: number; y: number }[];
  /** Timestamp for the pop-in animation when a ball is racked or respawned. */
  popAt?: number;
  ownerId?: string;
}

interface SinucaDuelShotView {
  shotId: number;
  shooterId: string;
  shooterName: string;
  angle: number;
  power: number;
  calledPocket: number;
  pocketed: boolean;
  hitCalled: boolean;
  foul: boolean;
  pocketIndex: number | null;
  at: number;
}

interface SinucaDuelView {
  id: string;
  status: 'open' | 'active' | 'finished';
  challengerId: string;
  challengerName: string;
  targetId: string;
  targetName: string;
  opponentId: string | null;
  opponentName: string | null;
  bet: number;
  pot: number;
  turnPlayerId: string | null;
  scores: Record<string, number>;
  shotsTaken: Record<string, number>;
  shotsPerPlayer: number;
  roundsPlayed: number;
  lastShot: SinucaDuelShotView | null;
  lastShotSeq: number;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
  createdAt: number;
  startedAt: number | null;
}

interface SinucaShotDetails {
  angle?: number;
  power?: number;
  aimAngle?: number;
  cuePower?: number;
  pocketedThisShot?: boolean;
  pocketIndex?: number | null;
  foul?: boolean;
  hitCalled?: boolean;
  points?: number;
  duelShot?: SinucaDuelShotView;
  zeShot?: SinucaDuelShotView;
}

interface SinucaLogEntry {
  label: string;
  summary: string;
  tone: 'good' | 'bad' | 'neutral';
}

interface QueuedSinucaShot {
  details: SinucaShotDetails;
  sinkPlayerId: string | null;
  isLocal: boolean;
  label: string;
  summary: string;
  tone: 'good' | 'bad' | 'neutral';
}

interface ChalkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface PoolSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

export class SinucaBotecoPanel extends BaseGamePanel {
  private aimAngle = 0;
  private power = 0.65;
  private calledPocket = 2;
  private shootingAnim = false;
  private chalkingAnim = false;
  private cuePullOffset = 0;
  private chalkStartAt = 0;
  private chalkParticles: ChalkParticle[] = [];
  private simBalls: PoolSimBall[] = [];
  private duelTargetId: string | null = null;
  private idleMode: 'npc' | 'friend' | 'solo' = 'npc';
  private lastDuelShotSeen = 0;
  private tableKey = '';
  private soloWasPlaying = false;
  private soloEightReady = false;
  private duelRound = 0;
  private shotQueue: QueuedSinucaShot[] = [];
  private shotLog: SinucaLogEntry[] = [];
  private pocketFlash: {
    x: number;
    y: number;
    text: string;
    tone: 'good' | 'bad';
    at: number;
  } | null = null;
  private tableDock: HTMLElement | null = null;
  private tableLayer: HTMLCanvasElement | null = null;
  private sparks: PoolSpark[] = [];
  private shake = 0;
  private aimingPointer = false;

  private canvas!: HTMLCanvasElement;
  private poolStageWrap!: HTMLElement;
  private controlsBox!: HTMLElement;
  private shotLogBox!: HTMLElement;
  private audienceEl: HTMLElement | null = null;
  private audienceKey = '';

  constructor() {
    super('sinuca-boteco');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'sinuca-boteco');
    const duel = (getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel ?? null) as SinucaDuelView | null;
    const duelBusy = duel?.status === 'open' || duel?.status === 'active';
    return entry?.stage !== 'playing' && !this.chalkingAnim && !duelBusy;
  }

  protected getGlanceStatus(): { text: string; tone: 'me' | 'opp' | 'idle' } | null {
    const duel = (getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel ?? null) as SinucaDuelView | null;
    const entry = getPlayerEntry<{ stage?: string; shotsLeft?: number }>(this.ctx, 'sinuca-boteco');
    const localId = this.ctx.localPlayer.id;

    if (this.chalkingAnim) return { text: '🟦 Passando giz', tone: 'idle' };
    if (duel?.status === 'active') {
      if (duel.turnPlayerId === localId) return { text: '🎱 Sua vez', tone: 'me' };
      const name =
        duel.turnPlayerId === duel.challengerId
          ? duel.challengerName
          : duel.opponentName ?? 'Adversário';
      return { text: `⏳ Vez de ${name}`, tone: 'opp' };
    }
    if (duel?.status === 'open') return { text: '⚔️ X1 aberto', tone: 'idle' };
    if (entry?.stage === 'playing') {
      return { text: `🎯 Solo • ${entry.shotsLeft ?? 0} tacadas`, tone: 'me' };
    }
    return null;
  }

  protected buildStage(stageEl: HTMLElement): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) {
      this.tableDock = dock;
      dock.classList.add('table-dock--sinuca');
    }

    stageEl.innerHTML = `
      <div class="eg-box eg-sinuca-stage" data-pool-stage data-pool-chalking="false">
        <div class="eg-sinuca-table-col">
          <div class="eg-stage-ribbon">
            <span class="eg-stage-ribbon-dot"></span>
            <span class="eg-stage-ribbon-title">Mesa de Boteco</span>
            <span class="eg-stage-ribbon-sep">•</span>
            <span class="eg-stage-ribbon-sub">pano oficial do taco</span>
            <span class="eg-stage-ribbon-aim" data-pool-aim-readout>🎯 0° • 65%</span>
          </div>
          <div class="eg-canvas-box eg-sinuca-canvas-box" style="border-color:#FFD13B;">
            <canvas class="eg-canvas" width="${POOL_W}" height="${POOL_H}" data-pool-canvas style="cursor:crosshair;"></canvas>
            <div class="eg-sinuca-lamp" aria-hidden="true"></div>
            <div class="eg-sinuca-turn-flag" data-pool-turn-flag>MESA DE SINUCA</div>
          </div>
          <div class="eg-audience" data-pool-audience></div>
          <div data-pool-chalk-banner></div>
          <div class="eg-shot-log" data-pool-shot-log></div>
        </div>
        <div class="eg-sinuca-controls" data-pool-controls></div>
      </div>
    `;
    this.poolStageWrap = stageEl.querySelector('[data-pool-stage]') as HTMLElement;
    this.canvas = stageEl.querySelector('[data-pool-canvas]') as HTMLCanvasElement;
    this.controlsBox = stageEl.querySelector('[data-pool-controls]') as HTMLElement;
    this.shotLogBox = stageEl.querySelector('[data-pool-shot-log]') as HTMLElement;
    this.audienceEl = stageEl.querySelector('[data-pool-audience]') as HTMLElement;
    this.audienceKey = '';

    this.resetTableBalls(3, false);
    this.renderShotLog();
    this.drawTable();

    const endAim = () => {
      this.aimingPointer = false;
      this.canvas.style.cursor = 'crosshair';
    };

    this.canvas.addEventListener('pointerdown', (ev) => {
      this.aimingPointer = true;
      this.canvas.style.cursor = 'grabbing';
      try {
        this.canvas.setPointerCapture(ev.pointerId);
      } catch {
        // Pointer capture is best-effort (older browsers / synthetic events).
      }
      this.handleCanvasAim(ev, true);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      this.handleCanvasAim(ev, false);
    });
    this.canvas.addEventListener('pointerup', endAim);
    this.canvas.addEventListener('pointercancel', endAim);
    this.canvas.addEventListener('pointerleave', endAim);
  }

  protected onCleanup(): void {
    this.tableDock?.classList.remove('table-dock--sinuca');
    this.tableDock = null;
  }

  private resetTableBalls(ballsLeft: number, eightReady: boolean): void {
    const objs: PoolSimBall[] = [
      {
        id: 0,
        x: 146,
        y: POOL_H / 2,
        vx: 0,
        vy: 0,
        color: '#FFF8E7',
        stripe: false,
        label: '',
        active: true,
        sinkingTo: null,
        scale: 1,
        popAt: performance.now(),
      },
    ];
    const objDefs = [
      { id: 1, x: 342, y: POOL_H / 2 - 36, color: '#FACC15', stripe: false, label: '1' },
      { id: 2, x: 376, y: POOL_H / 2, color: '#0EA5E9', stripe: true, label: '2' },
      { id: 3, x: 342, y: POOL_H / 2 + 36, color: '#FF2E88', stripe: false, label: '3' },
    ];
    for (let i = 0; i < Math.min(3, ballsLeft); i++) {
      const d = objDefs[i]!;
      objs.push({
        ...d,
        vx: 0,
        vy: 0,
        active: true,
        sinkingTo: null,
        scale: 1,
      });
    }
    objs.push({
      id: 8,
      x: 416,
      y: POOL_H / 2,
      vx: 0,
      vy: 0,
      color: '#18181B',
      stripe: false,
      label: '8',
      active: true,
      sinkingTo: null,
      scale: eightReady ? 1.05 : 1,
    });
    this.simBalls = objs;
  }

  private resetDuelBalls(duel: SinucaDuelView): void {
    const challengerColor =
      this.ctx.room.players[duel.challengerId]?.avatar.color || '#FACC15';
    const opponentColor =
      duel.opponentId === 'NPC_ZE'
        ? '#FFD13B'
        : duel.opponentId
          ? this.ctx.room.players[duel.opponentId]?.avatar.color || '#FF2E88'
          : '#FF2E88';

    const objs: PoolSimBall[] = [
      {
        id: 0,
        x: 150,
        y: POOL_H / 2,
        vx: 0,
        vy: 0,
        color: '#FFF8E7',
        stripe: false,
        label: '',
        active: true,
        sinkingTo: null,
        scale: 1,
        popAt: performance.now(),
      },
    ];

    const rows = [-30, 0, 30];
    for (let i = 0; i < 3; i++) {
      objs.push({
        id: 1 + i,
        x: 334,
        y: POOL_H / 2 + rows[i]!,
        vx: 0,
        vy: 0,
        color: challengerColor,
        stripe: false,
        label: '',
        active: true,
        sinkingTo: null,
        scale: 1,
        ownerId: duel.challengerId,
      });
    }
    for (let i = 0; i < 3; i++) {
      objs.push({
        id: 11 + i,
        x: 404,
        y: POOL_H / 2 + rows[i]!,
        vx: 0,
        vy: 0,
        color: opponentColor,
        stripe: true,
        label: '',
        active: true,
        sinkingTo: null,
        scale: 1,
        ownerId: duel.opponentId ?? undefined,
      });
    }

    this.simBalls = objs;
  }

  private refillDuelBalls(duel: SinucaDuelView): void {
    const cue = this.simBalls[0];
    if (cue) {
      cue.active = true;
      cue.x = 150;
      cue.y = POOL_H / 2;
      cue.vx = 0;
      cue.vy = 0;
      cue.scale = 1;
      cue.sinkingTo = null;
      cue.popAt = performance.now();
      cue.trail = [];
    }

    const rows = [-30, 0, 30];
    const sides: { id: string | null; startId: number; x: number; color: string }[] = [
      {
        id: duel.challengerId,
        startId: 1,
        x: 334,
        color: this.ctx.room.players[duel.challengerId]?.avatar.color || '#FACC15',
      },
      {
        id: duel.opponentId,
        startId: 11,
        x: 404,
        color:
          duel.opponentId === 'NPC_ZE'
            ? '#FFD13B'
            : duel.opponentId
              ? this.ctx.room.players[duel.opponentId]?.avatar.color || '#FF2E88'
              : '#FF2E88',
      },
    ];

    for (const side of sides) {
      if (!side.id) continue;
      let activeCount = this.simBalls.filter(
        (b) => b.ownerId === side.id && b.active && !b.sinkingTo,
      ).length;
      for (let i = 0; i < 3 && activeCount < 3; i++) {
        const ball = this.simBalls.find((b) => b.id === side.startId + i);
        if (!ball) {
          this.simBalls.push({
            id: side.startId + i,
            x: side.x,
            y: POOL_H / 2 + rows[i]!,
            vx: 0,
            vy: 0,
            color: side.color,
            stripe: side.startId > 1,
            label: '',
            active: true,
            sinkingTo: null,
            scale: 1,
            ownerId: side.id,
          });
          activeCount += 1;
          continue;
        }
        if (ball.active && !ball.sinkingTo) continue;
        ball.active = true;
        ball.sinkingTo = null;
        ball.x = side.x;
        ball.y = POOL_H / 2 + rows[i]!;
        ball.vx = 0;
        ball.vy = 0;
        ball.scale = 1;
        ball.roll = 0;
        ball.trail = [];
        ball.popAt = performance.now();
        activeCount += 1;
      }
      for (const ball of this.simBalls) {
        if (ball.ownerId !== side.id) continue;
        ball.vx = 0;
        ball.vy = 0;
      }
    }
  }

  private handleCanvasAim(ev: PointerEvent, pickPocket: boolean): void {
    if (!this.canAim() || this.shootingAnim || this.chalkingAnim) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const cx = ((ev.clientX - rect.left) / rect.width) * POOL_W;
    const cy = ((ev.clientY - rect.top) / rect.height) * POOL_H;

    if (pickPocket) {
      for (let i = 0; i < POCKET_COORDS.length; i++) {
        const p = POCKET_COORDS[i]!;
        if (Math.hypot(cx - p.x, cy - p.y) < 28) {
          if (this.calledPocket !== i) {
            this.calledPocket = i;
            this.ctx.playSfx('click');
            this.spawnSparks(p.x, p.y, '#00F0FF', 10, 90);
          }
          this.drawTable();
          this.updateAimUi();
          return;
        }
      }
    }

    const cue = this.simBalls[0];
    const wx = cue?.x ?? 146;
    const wy = cue?.y ?? POOL_H / 2;
    // Ignore the tiny dead zone right on top of the cue ball to stop the aim from jittering.
    if (Math.hypot(cx - wx, cy - wy) > BALL_R * 1.2) {
      this.aimAngle = Math.atan2(cy - wy, cx - wx);
    }
    this.drawTable();
    this.updateAimUi();
  }

  /** Cheap UI refresh while aiming — never rebuilds the controls markup. */
  private updateAimUi(): void {
    const readout = this.poolStageWrap?.querySelector<HTMLElement>('[data-pool-aim-readout]');
    if (readout) {
      const deg = ((this.aimAngle * 180) / Math.PI + 360) % 360;
      readout.textContent = `🎯 ${Math.round(deg)}° • ${Math.round(this.power * 100)}%`;
    }
    this.controlsBox?.querySelectorAll<HTMLElement>('[data-pool-pocket]').forEach((btn, idx) => {
      btn.classList.toggle('active-gold', idx === this.calledPocket);
    });
    const pocket = POCKET_COORDS[this.calledPocket];
    const calledLabel = this.controlsBox?.querySelector<HTMLElement>('[data-pool-called-label]');
    if (calledLabel && pocket) {
      calledLabel.textContent = `Chamar Caçapa (#${this.calledPocket + 1} • ${pocket.label})`;
    }
    const powerLabel = this.controlsBox?.querySelector<HTMLElement>('[data-pool-power-value]');
    if (powerLabel) {
      powerLabel.textContent = `${Math.round(this.power * 100)}%`;
      powerLabel.style.color =
        this.power >= 0.32 && this.power <= 0.86 ? 'var(--win-green)' : 'var(--alert-red)';
    }
    const slider = this.controlsBox?.querySelector<HTMLInputElement>('[data-pool-power]');
    if (slider && document.activeElement !== slider) {
      slider.value = String(Math.round(this.power * 100));
    }
  }

  /** Little bar crowd watching the table; duelists are highlighted at the rail. */
  private renderAudience(): void {
    if (!this.audienceEl) return;
    const room = this.ctx.room;
    const duel = (getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel ?? null) as SinucaDuelView | null;
    const duelists = new Set<string>([duel?.challengerId ?? '', duel?.opponentId ?? ''].filter(Boolean));
    const players = Object.values(room.players).slice(0, 8);
    const key = `${players.map((p) => `${p.id}:${p.chips}:${p.avatar.color}`).join('|')}#${[...duelists].join(',')}`;
    if (key === this.audienceKey) return;
    this.audienceKey = key;

    if (players.length === 0) {
      this.audienceEl.innerHTML = '';
      return;
    }

    const figs = players
      .map((p, i) => {
        const watching = !duelists.has(p.id) || duelists.size === 0;
        const label = duelists.has(p.id) ? 'na mesa' : 'assistindo';
        return `
          <span class="eg-audience-fig ${watching ? 'watching' : 'playing'}" style="--shirt:${esc(p.avatar.color)};--skin:${esc(p.avatar.skinTone ?? '#E9B48A')};animation-delay:${(i % 5) * 0.28}s;">
            <span class="eg-audience-body"></span>
            <span class="eg-audience-head"></span>
            <span class="eg-audience-name">${esc(p.name)} · ${label}</span>
          </span>
        `;
      })
      .join('');

    this.audienceEl.innerHTML = `
      <span class="eg-audience-label">🍺 Plateia do boteco</span>
      <div class="eg-audience-row">${figs}</div>
    `;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.controlsBox || !this.poolStageWrap) return;

    this.renderAudience();
    this.poolStageWrap.setAttribute('data-pool-chalking', this.chalkingAnim ? 'true' : 'false');

    const chalkBanner = this.poolStageWrap.querySelector<HTMLElement>('[data-pool-chalk-banner]');
    if (chalkBanner) {
      chalkBanner.innerHTML = this.chalkingAnim
        ? `
          <div class="eg-chalk-toast">
            <span>🟦 Passando giz no taco...</span>
            <span style="font-size:0.72rem;color:var(--neon-cyan);">Caprichando no giz azul pra não furar o pano!</span>
          </div>
        `
        : '';
    }

    const state = getGameState(ctx, 'sinuca-boteco');
    const duel = (state?.meta?.duel ?? null) as SinucaDuelView | null;
    const localId = ctx.localPlayer.id;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      ballsLeft?: number;
      eightBallReady?: boolean;
      multiplier?: number;
      shotsLeft?: number;
    }>(ctx, 'sinuca-boteco');

    const isPlaying = entry?.stage === 'playing';
    const ballsLeft = Number(entry?.ballsLeft ?? 3);
    const eightReady = Boolean(entry?.eightBallReady);
    const shotsLeft = Number(entry?.shotsLeft ?? 5);
    const mult = Number(entry?.multiplier ?? 0);
    const betBase = Number(entry?.bet ?? 0);
    const currentPayout = Math.round(betBase * mult);
    const bet = this.resolveBetAmount();

    const busyWithAnimation = this.shootingAnim || this.chalkingAnim || this.shotQueue.length > 0;

    // Rack a table only when a new match starts. Between shots the balls stay where they stopped.
    const desiredDuelKey = duel
      ? `duel:${duel.id}:${duel.status === 'active' ? duel.startedAt ?? 0 : duel.status}`
      : '';

    if (!busyWithAnimation) {
      if (duel && duel.status !== 'finished') {
        if (this.tableKey !== desiredDuelKey) {
          this.tableKey = desiredDuelKey;
          this.soloWasPlaying = false;
          this.soloEightReady = false;
          this.duelRound = duel.roundsPlayed;
          this.lastDuelShotSeen = duel.lastShotSeq;
          this.shotLog = [];
          this.pocketFlash = null;
          this.resetDuelBalls(duel);
          this.renderShotLog();
          this.drawTable();
        } else if (duel.status === 'active') {
          if (duel.roundsPlayed > this.duelRound && duel.roundsPlayed >= duel.shotsPerPlayer) {
            this.refillDuelBalls(duel);
            this.drawTable();
          }
          this.duelRound = duel.roundsPlayed;
        }
      } else if (isPlaying) {
        if (!this.soloWasPlaying) {
          this.soloWasPlaying = true;
          this.tableKey = 'solo:running';
          this.soloEightReady = eightReady;
          this.shotLog = [];
          this.pocketFlash = null;
          this.resetTableBalls(ballsLeft, eightReady);
          this.renderShotLog();
          this.drawTable();
        }
        this.soloEightReady = eightReady;
      } else {
        this.soloWasPlaying = false;
        if (this.tableKey === '') {
          this.tableKey = 'idle';
          this.resetTableBalls(3, false);
          this.drawTable();
        }
      }
    }

    // Every shot is queued and replayed, even when several state updates arrive together.
    if (duel?.lastShot && duel.lastShot.shotId > this.lastDuelShotSeen) {
      const shot = duel.lastShot;
      this.lastDuelShotSeen = shot.shotId;
      if (shot.shooterId !== localId) {
        const details: SinucaShotDetails = {
          angle: shot.angle,
          power: shot.power,
          pocketedThisShot: shot.pocketed,
          pocketIndex: shot.pocketIndex,
          foul: shot.foul,
          hitCalled: shot.hitCalled,
          points: shot.pocketed ? (shot.hitCalled ? 2 : 1) : 0,
        };
        const desc = this.describeShot(details, true);
        this.enqueueShot({
          details,
          sinkPlayerId: shot.shooterId,
          isLocal: false,
          label: shot.shooterName,
          summary: desc.summary,
          tone: desc.tone,
        });
      }
    }

    const role =
      duel?.status === 'active'
        ? duel.challengerId === localId
          ? 'challenger'
          : duel.opponentId === localId
            ? 'opponent'
            : null
        : null;
    const duelActive = Boolean(duel && role);
    const duelSpectating = Boolean(duel && duel.status === 'active' && !role);
    const duelOpenMine = Boolean(duel && duel.status === 'open' && duel.challengerId === localId);
    const duelOpenTarget = Boolean(duel && duel.status === 'open' && duel.targetId === localId);

    this.updateTurnFlag(duel, localId, role, isPlaying);

    const myDuelTurn = duel?.status === 'active' ? duel.turnPlayerId === localId : true;
    const busy =
      this.pending || this.shootingAnim || this.chalkingAnim || this.shotQueue.length > 0;
    const controlsDisabled = busy || !myDuelTurn;

    const pocketBtns = POCKET_COORDS.map((p, idx) => {
      const active = this.calledPocket === idx ? 'active-gold' : '';
      return `<button type="button" class="eg-pill-btn ${active}" style="padding:4px;" data-pool-pocket="${idx}" ${controlsDisabled ? 'disabled' : ''}>#${idx + 1} ${p.label}</button>`;
    }).join('');

    const powerBox = `
      <div class="eg-box" style="padding:8px;gap:4px;">
        <div class="eg-row">
          <span class="field-label" style="margin:0;">Força da Tacada (Ideal: 35–85%)</span>
          <span class="mono-num" data-pool-power-value style="color:${this.power >= 0.32 && this.power <= 0.86 ? 'var(--win-green)' : 'var(--alert-red)'};">
            ${Math.round(this.power * 100)}%
          </span>
        </div>
        <input type="range" class="eg-slider" min="10" max="100" value="${Math.round(this.power * 100)}" data-pool-power ${controlsDisabled ? 'disabled' : ''} />
      </div>
    `;

    let body = '';

    if (duelActive && duel && role) {
      const opponentId = role === 'challenger' ? duel.opponentId! : duel.challengerId;
      const opponentName = role === 'challenger' ? duel.opponentName ?? 'Parceiro' : duel.challengerName;
      const myScore = duel.scores[localId] ?? 0;
      const opponentScore = duel.scores[opponentId] ?? 0;
      const myShots = duel.shotsTaken[localId] ?? 0;
      const oppShots = duel.shotsTaken[opponentId] ?? 0;
      const myColor = ctx.localPlayer.avatar.color || '#FACC15';
      const isNpcDuel = opponentId === 'NPC_ZE';
      const oppColor = isNpcDuel
        ? '#FFD13B'
        : ctx.room.players[opponentId]?.avatar.color || '#FF2E88';
      const myTurn = duel.turnPlayerId === localId;
      const suddenDeath = duel.roundsPlayed >= duel.shotsPerPlayer;
      const opponentOnline = isNpcDuel || Boolean(ctx.room.players[opponentId]?.connected);

      body = `
        <div class="eg-duel-board">
          <div class="eg-duel-side ${myTurn ? 'is-turn' : ''}">
            <span class="eg-duel-dot" style="background:${myColor};"></span>
            <span class="eg-duel-name">VOCÊ</span>
            <strong class="eg-duel-score mono-num">${myScore}</strong>
            <span class="eg-duel-shots mono-num">${myShots} tacada${myShots === 1 ? '' : 's'}</span>
          </div>
          <div class="eg-duel-vs">VS</div>
          <div class="eg-duel-side ${!myTurn ? 'is-turn' : ''}">
            <span class="eg-duel-dot" style="background:${oppColor};"></span>
            <span class="eg-duel-name">${isNpcDuel ? '🎱 ' : ''}${esc(opponentName)}</span>
            <strong class="eg-duel-score mono-num">${opponentScore}</strong>
            <span class="eg-duel-shots mono-num">${oppShots} tacada${oppShots === 1 ? '' : 's'}</span>
          </div>
        </div>

        <div class="eg-row">
          <span class="badge ${myTurn ? 'badge-gold' : 'badge-cyan'}">
            ${myTurn ? '🎱 SUA VEZ, REI DO TACO!' : `⏳ Vez de ${esc(opponentName)}...`}
          </span>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            <span class="badge badge-magenta mono-num">POTE ${formatChips(duel.pot)}</span>
            <span class="badge badge-cyan mono-num">${suddenDeath ? 'MORTE SÚBITA' : `RODADA ${duel.roundsPlayed + 1}/${duel.shotsPerPlayer}`}</span>
          </div>
        </div>

        <div class="eg-row">
          <span class="field-label" style="margin:0;" data-pool-called-label>Chamar Caçapa (#${this.calledPocket + 1})</span>
          <span style="font-size:0.72rem;color:var(--cream-muted);">Caçapa chamada = 2 pts • bola solta = 1 pt</span>
        </div>
        <div class="eg-grid-3">${pocketBtns}</div>
        ${powerBox}

        <div class="eg-grid-2">
          <button type="button" class="btn btn-cyan" data-pool-duel-shoot data-eg-primary ${busy || !myTurn ? 'disabled' : ''}>
            ${busy ? '🎱 TACADA EM CURSO...' : myTurn ? '🎱 DAR A TACADA' : 'AGUARDE SUA VEZ'}
          </button>
          ${
            opponentOnline
              ? `<button type="button" class="btn btn-red" data-pool-duel-flee ${busy ? 'disabled' : ''}>🏳️ ARREGAR</button>`
              : `<button type="button" class="btn btn-green" data-pool-duel-wo ${busy ? 'disabled' : ''}>🏆 VITÓRIA POR W.O.</button>`
          }
        </div>
        <p style="margin:0;font-size:0.74rem;color:var(--cream-muted);line-height:1.35;">${esc(duel.headline)}</p>
      `;
    } else if (duelSpectating && duel?.opponentId) {
      const challengerScore = duel.scores[duel.challengerId] ?? 0;
      const opponentScore = duel.scores[duel.opponentId] ?? 0;
      const currentId = duel.turnPlayerId;
      const currentName =
        currentId === duel.challengerId
          ? duel.challengerName
          : currentId === duel.opponentId
            ? duel.opponentName ?? 'Adversário'
            : 'Alguém';
      body = `
        <div class="eg-duel-board">
          <div class="eg-duel-side ${currentId === duel.challengerId ? 'is-turn' : ''}">
            <span class="eg-duel-name">${esc(duel.challengerName)}</span>
            <strong class="eg-duel-score mono-num">${challengerScore}</strong>
          </div>
          <div class="eg-duel-vs">VS</div>
          <div class="eg-duel-side ${currentId === duel.opponentId ? 'is-turn' : ''}">
            <span class="eg-duel-name">${esc(duel.opponentName ?? 'Adversário')}</span>
            <strong class="eg-duel-score mono-num">${opponentScore}</strong>
          </div>
        </div>
        <div class="eg-box" style="border-color:var(--gold);">
          <span class="badge badge-gold">👀 ASSISTINDO O X1</span>
          <p style="margin:0;font-size:0.82rem;line-height:1.35;">Agora é a vez de <strong>${esc(currentName)}</strong>. Senta e aguarda a mesa liberar.</p>
          <p style="margin:0;font-size:0.74rem;color:var(--cream-muted);">${esc(duel.headline)}</p>
        </div>
      `;
    } else if (duelOpenMine && duel) {
      body = `
        <div class="eg-box" style="border-color:var(--gold);">
          <div class="eg-row">
            <span class="badge badge-gold">⚔️ X1 ABERTO</span>
            <span class="badge badge-magenta mono-num">${formatChips(duel.bet)} cada</span>
          </div>
          <p style="margin:0;font-size:0.82rem;line-height:1.35;">
            Aguardando <strong>${esc(duel.targetName)}</strong> sentar na mesa de sinuca e aceitar o desafio.
          </p>
          <p style="margin:0;font-size:0.72rem;color:var(--cream-muted);">A aposta já está reservada. Se o parceiro demorar, cancele e receba de volta.</p>
          <button type="button" class="btn btn-red" data-pool-duel-cancel ${busy ? 'disabled' : ''}>❌ CANCELAR DESAFIO</button>
        </div>
      `;
    } else if (duelOpenTarget && duel) {
      body = `
        <div class="eg-box" style="border-color:var(--gold);box-shadow:0 0 22px rgba(255,209,59,0.22);">
          <div class="eg-row">
            <span class="badge badge-gold">⚔️ DESAFIO DE X1</span>
            <span class="badge badge-magenta mono-num">${formatChips(duel.pot)} no pote</span>
          </div>
          <p style="margin:0;font-size:0.84rem;line-height:1.35;">
            <strong>${esc(duel.challengerName)}</strong> te chamou pra um X1 de sinuca valendo
            <strong>${formatChips(duel.bet)}</strong> cada um!
          </p>
          <div class="eg-grid-2">
            <button type="button" class="btn btn-green" data-pool-duel-accept ${ctx.localPlayer.chips < duel.bet || !this.isMatchPlaying() ? 'disabled' : ''}>✅ ACEITAR X1</button>
            <button type="button" class="btn btn-red" data-pool-duel-decline ${busy ? 'disabled' : ''}>🙅 RECUSAR</button>
          </div>
        </div>
      `;
    } else if (isPlaying || this.chalkingAnim) {
      body = `
        <div class="eg-row">
          <span class="badge ${eightReady ? 'badge-magenta' : 'badge-green'}">
            ${eightReady ? '🎱 BOLA 8 LIBERADA!' : `Bolas restantes: ${ballsLeft}`}
          </span>
          <div style="display:flex;gap:5px;">
            <span class="badge badge-cyan mono-num">Tacadas: ${shotsLeft}</span>
            <span class="badge badge-gold mono-num">${mult.toFixed(2)}x</span>
          </div>
        </div>

        <div class="eg-row">
          <span class="field-label" style="margin:0;" data-pool-called-label>Chamar Caçapa (#${this.calledPocket + 1})</span>
          <span style="font-size:0.72rem;color:var(--cream-muted);">Clique na mesa para mirar com laser</span>
        </div>
        <div class="eg-grid-3">${pocketBtns}</div>
        ${powerBox}

        <div class="eg-grid-2">
          <button type="button" class="btn btn-cyan" data-pool-shoot data-eg-primary ${busy || !isPlaying ? 'disabled' : ''}>
            ${this.chalkingAnim ? '🟦 PASSANDO GIZ...' : this.shootingAnim ? '🎱 TACADA EM CURSO...' : '🎱 TACAR!'}
          </button>
          <button type="button" class="btn btn-green" data-pool-cashout ${busy || !isPlaying || mult <= 0 ? 'disabled' : ''}>
            💰 Encerrar (${formatChips(currentPayout)})
          </button>
        </div>
      `;
    } else {
      const others = Object.values(ctx.room.players).filter(
        (p) => p.id !== localId && p.connected,
      );
      if (!this.duelTargetId || !others.some((p) => p.id === this.duelTargetId)) {
        this.duelTargetId = others[0]?.id ?? null;
      }
      const target = others.find((p) => p.id === this.duelTargetId) ?? null;
      const targetButtons = others
        .map(
          (p) => `
            <button type="button" class="eg-pill-btn ${p.id === this.duelTargetId ? 'active-gold' : ''}" data-pool-duel-target="${p.id}">
              <span>${esc(p.name)}</span>
              <span class="mono-num" style="font-size:0.66rem;">${formatChips(p.chips)}</span>
            </button>
          `,
        )
        .join('');
      const finishedLine =
        duel?.status === 'finished'
          ? `<div class="eg-banner ${duel.winnerId === localId ? 'eg-banner-win' : 'eg-banner-info'}">
               <span>${duel.winnerId === localId ? '🏆 ' : '🎱 '}${esc(duel.headline)}</span>
             </div>`
          : '';
      const duelBusyOther = Boolean(duel && (duel.status === 'open' || duel.status === 'active'));
      const busyLine = duelBusyOther && duel
        ? `<div class="eg-banner eg-banner-info">
             <span>⚔️ X1 rolando na mesa: ${esc(duel.challengerName)}${duel.opponentName ? ` x ${esc(duel.opponentName)}` : ` chamou ${esc(duel.targetName)}`}</span>
           </div>`
        : '';

      const modeTabs = `
        <div class="eg-grid-3">
          <button type="button" class="eg-pill-btn ${this.idleMode === 'npc' ? 'active-gold' : ''}" data-pool-mode="npc">
            🎱 X1 vs Zé
          </button>
          <button type="button" class="eg-pill-btn ${this.idleMode === 'friend' ? 'active' : ''}" data-pool-mode="friend">
            ⚔️ X1 Amigo
          </button>
          <button type="button" class="eg-pill-btn ${this.idleMode === 'solo' ? 'active-magenta' : ''}" data-pool-mode="solo">
            🎯 Solo
          </button>
        </div>
      `;

      let modePanel = '';
      if (this.idleMode === 'npc') {
        modePanel = `
          <div class="eg-box" style="border-color:var(--gold);">
            <div class="eg-row">
              <span class="field-label" style="margin:0;">🎱 X1 VS ZÉ DA SINUCA</span>
              <span class="badge badge-gold mono-num">Pote ${formatChips(bet * 2)}</span>
            </div>
            <p style="margin:0;font-size:0.75rem;color:var(--cream-muted);line-height:1.35;">
              Encare o Hustler do Bar em 3 tacadas alternadas! Caçapa chamada = 2 pts · bola solta = 1 pt · vencedor dobra a aposta!
            </p>
            <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-pool-duel-npc data-eg-primary ${this.isMatchPlaying() && this.canAffordBet() && !duelBusyOther ? '' : 'disabled'}>
              🎱 DESAFIAR ZÉ DA SINUCA (${formatChips(bet)})
            </button>
          </div>
        `;
      } else if (this.idleMode === 'friend') {
        modePanel = `
          <div class="eg-box" style="border-color:var(--neon-cyan);">
            <div class="eg-row">
              <span class="field-label" style="margin:0;">⚔️ X1 COM PARCEIRO (${formatChips(bet)} cada)</span>
              <span class="badge badge-cyan">PvP na Mesa</span>
            </div>
            ${
              others.length > 0
                ? `<div class="eg-grid-3" style="max-height:118px;overflow-y:auto;">${targetButtons}</div>`
                : `<p style="margin:0;font-size:0.78rem;color:var(--cream-muted);">Nenhum parceiro conectado agora. Chama alguém pra sala ou desafie o Zé!</p>`
            }
            <button type="button" class="btn btn-cyan btn-lg" style="width:100%;" data-pool-duel-open data-eg-primary ${this.isMatchPlaying() && this.canAffordBet() && target && !duelBusyOther ? '' : 'disabled'}>
              ⚔️ CHAMAR ${target ? esc(target.name) : 'PARCEIRO'} PRO X1
            </button>
            <p style="margin:0;font-size:0.72rem;color:var(--cream-muted);line-height:1.35;">
              3 tacadas cada • caçapa chamada vale 2 pts • empate vai pra morte súbita • o vencedor leva o pote.
            </p>
          </div>
        `;
      } else {
        modePanel = `
          <div class="eg-box" style="border-color:var(--win-green);">
            <div class="eg-row">
              <span class="field-label" style="margin:0;">🎯 MESA SOLO</span>
              <span class="badge badge-green">5 tacadas</span>
            </div>
            <p style="margin:0;font-size:0.75rem;color:var(--cream-muted);line-height:1.35;">
              Encaçape as 3 bolas e depois a Bola 8! Pode encerrar e sacar o multiplicador a qualquer momento.
            </p>
            <button type="button" class="btn btn-green btn-lg" style="width:100%;" data-pool-start data-eg-primary ${this.canAffordBet() ? '' : 'disabled'}>
              🎱 ABRIR MESA SOLO (${formatChips(bet)})
            </button>
          </div>
        `;
      }

      body = `
        ${finishedLine}
        ${busyLine}
        ${modeTabs}
        ${modePanel}
      `;
    }

    this.controlsBox.innerHTML = body;

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pool-pocket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.calledPocket = Number(btn.dataset.poolPocket);
        const target = POCKET_COORDS[this.calledPocket]!;
        const cue = this.simBalls[0];
        this.aimAngle = Math.atan2(target.y - (cue?.y ?? POOL_H / 2), target.x - (cue?.x ?? 146));
        this.drawTable();
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLInputElement>('[data-pool-power]')?.addEventListener('input', (e) => {
      this.power = Number((e.target as HTMLInputElement).value) / 100;
      this.drawTable();
      this.updateAimUi();
    });

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pool-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.idleMode = btn.dataset.poolMode as 'npc' | 'friend' | 'solo';
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-npc]')?.addEventListener('click', () => {
      void this.sendAction('duel_npc', {
        amount: bet,
        sfx: 'allin',
        suppressResultSfx: true,
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-start]')?.addEventListener('click', () => {
      void this.sendAction('start', { amount: bet, sfx: 'coin', suppressResultSfx: true });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-shoot]')?.addEventListener('click', () => {
      void this.handleShoot();
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-cashout]')?.addEventListener('click', () => {
      void this.sendAction('cashout', { sfx: 'win' });
    });

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-pool-duel-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.duelTargetId = btn.dataset.poolDuelTarget ?? null;
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-open]')?.addEventListener('click', () => {
      if (!this.duelTargetId) return;
      void this.sendAction('duel_open', {
        amount: bet,
        data: { targetId: this.duelTargetId },
        sfx: 'coin',
        suppressResultSfx: true,
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-accept]')?.addEventListener('click', () => {
      void this.sendAction('duel_accept', { sfx: 'allin', suppressResultSfx: true });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-decline]')?.addEventListener('click', () => {
      void this.sendAction('duel_decline', { sfx: 'click' });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-cancel]')?.addEventListener('click', () => {
      void this.sendAction('duel_cancel', { sfx: 'click' });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-flee]')?.addEventListener('click', () => {
      void this.sendAction('duel_flee', { sfx: 'loss' });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-wo]')?.addEventListener('click', () => {
      void this.sendAction('duel_wo', { sfx: 'win' });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-pool-duel-shoot]')?.addEventListener('click', () => {
      void this.handleDuelShoot();
    });

    this.renderShotLog();
    this.updateAimUi();
  }

  private canAim(): boolean {
    const duel = (getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel ?? null) as SinucaDuelView | null;
    if (duel?.status === 'active') return duel.turnPlayerId === this.ctx.localPlayer.id;
    return duel?.status !== 'open';
  }

  private updateTurnFlag(
    duel: SinucaDuelView | null,
    localId: string,
    role: string | null,
    soloPlaying: boolean,
  ): void {
    const el = this.poolStageWrap?.querySelector<HTMLElement>('[data-pool-turn-flag]');
    if (!el) return;
    el.classList.remove('is-me', 'is-opp');
    const set = (text: string, tone: 'me' | 'opp' | null) => {
      el.textContent = text;
      if (tone) el.classList.add(tone === 'me' ? 'is-me' : 'is-opp');
    };

    if (this.chalkingAnim) return set('🟦 PASSANDO GIZ...', null);
    if (this.shootingAnim) return set('🎱 TACADA EM CURSO...', null);

    if (duel?.status === 'active') {
      const currentId = duel.turnPlayerId;
      const currentName =
        currentId === localId
          ? 'VOCÊ'
          : currentId === 'NPC_ZE'
            ? 'Zé da Sinuca'
            : currentId
              ? this.ctx.room.players[currentId]?.name ?? 'Adversário'
              : 'Adversário';
      if (role && currentId === localId) set('🎱 SUA VEZ', 'me');
      else if (role) set(`⏳ ${currentName} JOGA`, 'opp');
      else set(`👀 ${currentName} JOGA`, null);
      return;
    }
    if (duel?.status === 'open') return set('⚔️ X1 ABERTO — AGUARDANDO', null);
    if (duel?.status === 'finished') return set('🏁 X1 ENCERRADO', null);
    if (soloPlaying) return set('🎯 MESA SOLO', 'me');
    set('🎱 MESA DE SINUCA', null);
  }

  private describeShot(
    details: SinucaShotDetails,
    duel: boolean,
  ): { summary: string; tone: 'good' | 'bad' | 'neutral' } {
    if (details.pocketedThisShot && typeof details.pocketIndex === 'number') {
      const points = duel ? (details.hitCalled ? 2 : 1) : 1;
      return {
        summary: duel
          ? `Caçapa #${details.pocketIndex + 1}${details.hitCalled ? ' chamada' : ''} • +${points} pt${points > 1 ? 's' : ''}`
          : `Caçapa #${details.pocketIndex + 1}! 🎯`,
        tone: 'good',
      };
    }
    if (details.foul) return { summary: 'Falta! Branca foi passear', tone: 'bad' };
    return { summary: 'Quase! Passou tirando tinta', tone: 'neutral' };
  }

  private renderShotLog(): void {
    if (!this.shotLogBox) return;
    if (this.shotLog.length === 0) {
      this.shotLogBox.innerHTML = `
        <div class="eg-shot-log-head">📜 ÚLTIMAS TACADAS</div>
        <div class="eg-shot-log-empty">Dê a primeira tacada — cada jogada aparece aqui.</div>
      `;
      return;
    }
    this.shotLogBox.innerHTML = `
      <div class="eg-shot-log-head">📜 ÚLTIMAS TACADAS</div>
      ${this.shotLog
        .slice(-8)
        .map(
          (e) =>
            `<div class="eg-shot-log-row ${e.tone}"><span class="who">${esc(e.label)}</span><span class="what">${esc(e.summary)}</span></div>`,
        )
        .join('')}
    `;
  }

  private enqueueShot(shot: QueuedSinucaShot): void {
    this.shotLog.push({ label: shot.label, summary: shot.summary, tone: shot.tone });
    if (this.shotLog.length > 16) this.shotLog.shift();
    this.renderShotLog();
    this.shotQueue.push(shot);
    this.processShotQueue();
  }

  private processShotQueue(): void {
    if (this.shootingAnim || this.chalkingAnim || this.shotQueue.length === 0) return;
    const next = this.shotQueue.shift()!;
    this.runShotAnimation(next);
  }

  private respawnCueBall(): void {
    const cue = this.simBalls[0];
    if (!cue || cue.active) return;
    cue.active = true;
    cue.x = 150;
    cue.y = POOL_H / 2;
    cue.vx = 0;
    cue.vy = 0;
    cue.scale = 1;
    cue.sinkingTo = null;
    cue.popAt = performance.now();
    cue.trail = [];
  }

  private async handleShoot(): Promise<void> {
    if (this.shootingAnim || this.chalkingAnim || this.pending || this.shotQueue.length > 0) {
      return;
    }

    this.shootingAnim = true;
    this.cuePullOffset = 0;

    const angle = Number(this.aimAngle.toFixed(3));
    const power = Number(this.power.toFixed(2));

    const res = await this.sendAction('shoot', {
      data: {
        angle,
        power,
        calledPocket: this.calledPocket,
      },
      sfx: 'cue',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.shootingAnim = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = (res.result?.details ?? {}) as SinucaShotDetails;
    details.angle = Number(details.angle ?? details.aimAngle ?? angle);
    details.power = Number(details.power ?? details.cuePower ?? power);
    const desc = this.describeShot(details, false);

    this.shootingAnim = false;
    this.enqueueShot({
      details,
      sinkPlayerId: null,
      isLocal: true,
      label: 'Você',
      summary: desc.summary,
      tone: desc.tone,
    });
  }

  private async handleDuelShoot(): Promise<void> {
    if (this.shootingAnim || this.chalkingAnim || this.pending || this.shotQueue.length > 0) {
      return;
    }

    const duel = (getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel ?? null) as SinucaDuelView | null;
    if (!duel || duel.status !== 'active' || duel.turnPlayerId !== this.ctx.localPlayer.id) {
      return;
    }

    this.shootingAnim = true;
    this.cuePullOffset = 0;

    const angle = Number(this.aimAngle.toFixed(3));
    const power = Number(this.power.toFixed(2));

    const res = await this.sendAction('duel_shoot', {
      data: { angle, power, calledPocket: this.calledPocket },
      sfx: 'cue',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.shootingAnim = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = (res.result?.details ?? {}) as SinucaShotDetails;
    const playerShot = details.duelShot;
    const playerDetails: SinucaShotDetails = playerShot
      ? {
          angle: playerShot.angle,
          power: playerShot.power,
          pocketedThisShot: playerShot.pocketed,
          pocketIndex: playerShot.pocketIndex,
          foul: playerShot.foul,
          hitCalled: playerShot.hitCalled,
          points: playerShot.pocketed ? (playerShot.hitCalled ? 2 : 1) : 0,
        }
      : {
          ...details,
          angle: Number(details.angle ?? angle),
          power: Number(details.power ?? power),
        };
    const desc = this.describeShot(playerDetails, true);

    if (playerShot?.shotId) {
      this.lastDuelShotSeen = Math.max(this.lastDuelShotSeen, playerShot.shotId);
    }

    this.shootingAnim = false;
    this.enqueueShot({
      details: playerDetails,
      sinkPlayerId: this.ctx.localPlayer.id,
      isLocal: true,
      label: 'Você',
      summary: desc.summary,
      tone: desc.tone,
    });

    if (details.zeShot) {
      const zs = details.zeShot;
      this.lastDuelShotSeen = Math.max(this.lastDuelShotSeen, zs.shotId);
      const zeDetails: SinucaShotDetails = {
        angle: zs.angle,
        power: zs.power,
        pocketedThisShot: zs.pocketed,
        pocketIndex: zs.pocketIndex,
        foul: zs.foul,
        hitCalled: zs.hitCalled,
        points: zs.pocketed ? (zs.hitCalled ? 2 : 1) : 0,
      };
      const zeDesc = this.describeShot(zeDetails, true);
      this.enqueueShot({
        details: zeDetails,
        sinkPlayerId: 'NPC_ZE',
        isLocal: false,
        label: zs.shooterName || 'Zé da Sinuca',
        summary: zeDesc.summary,
        tone: zeDesc.tone,
      });
    }
  }

  private runShotAnimation(shot: QueuedSinucaShot): void {
    if (this.chalkingAnim) return;

    const { details } = shot;
    const angle = Number(details.angle ?? details.aimAngle ?? this.aimAngle);
    const power = Number(details.power ?? details.cuePower ?? this.power);

    this.aimAngle = angle;
    this.power = power;
    this.shootingAnim = true;
    this.cuePullOffset = 0;

    const startAt = performance.now();
    const pullMs = 180;
    const simMs = 1050;
    let struck = false;
    let lastSimTime = startAt;

    const runPhysicsStep = (now: number) => {
      const elapsed = now - startAt;
      if (elapsed < pullMs) {
        const p = elapsed / pullMs;
        this.cuePullOffset = p * (14 + power * 34);
        this.drawTable();
        this.scheduleRaf(runPhysicsStep);
        return;
      }

      if (!struck) {
        struck = true;
        this.cuePullOffset = -8;
        const speed = 420 + power * 520;
        const cueBall = this.simBalls[0];
        if (cueBall) {
          cueBall.vx = Math.cos(angle) * speed;
          cueBall.vy = Math.sin(angle) * speed;
        }
      }

      const dt = Math.min(0.03, (now - lastSimTime) / 1000);
      lastSimTime = now;
      this.stepBalls(dt, details, elapsed - pullMs > 300, shot.sinkPlayerId);
      this.drawTable();

      if (elapsed < pullMs + simMs) {
        this.scheduleRaf(runPhysicsStep);
        return;
      }

      this.shootingAnim = false;
      this.cuePullOffset = 0;
      this.pocketFlash = null;
      // Finish any ball still rolling toward a pocket so no half-shrunk ball is left behind.
      for (const ball of this.simBalls) {
        if (ball.sinkingTo) {
          ball.active = false;
          ball.sinkingTo = null;
        }
      }
      this.respawnCueBall();
      this.drawTable();

      if (shot.isLocal) {
        this.startChalkRitual(shot.tone === 'good');
      } else {
        this.syncStage(this.ctx);
        this.scheduleTimeout(() => {
          this.processShotQueue();
        }, 160);
      }
    };

    this.scheduleRaf(runPhysicsStep);
  }

  private stepBalls(
    dt: number,
    details: SinucaShotDetails,
    allowSink: boolean,
    sinkPlayerId: string | null = null,
  ): void {
    const balls = this.simBalls;

    // Guide a ball into target pocket cleanly if server pocketed or fouled
    if (allowSink) {
      if (details.pocketedThisShot && typeof details.pocketIndex === 'number') {
        const candidates = balls.filter((b) => b.id !== 0 && b.active && !b.sinkingTo);
        let target = sinkPlayerId
          ? candidates.find((b) => b.ownerId === sinkPlayerId)
          : undefined;
        if (!target) {
          if (sinkPlayerId) {
            target =
              candidates.find((b) => b.ownerId !== undefined && b.ownerId !== sinkPlayerId) ??
              candidates[0];
          } else if (this.soloEightReady) {
            target = candidates.find((b) => b.id === 8) ?? candidates[0];
          } else {
            target = candidates.find((b) => b.id !== 8) ?? candidates[0];
          }
        }
        const pocket = POCKET_COORDS[details.pocketIndex];
        if (target && pocket && !balls.some((b) => b.id !== 0 && b.sinkingTo)) {
          target.sinkingTo = { x: pocket.x, y: pocket.y };
          const points = details.points ?? 1;
          this.pocketFlash = {
            x: pocket.x,
            y: pocket.y,
            text: points > 1 ? `+${points}` : 'NA CAÇAPA',
            tone: 'good',
            at: performance.now(),
          };
          this.spawnSparks(pocket.x, pocket.y, '#7CFFB2', 14, 130);
          this.shake = Math.max(this.shake, 2.4);
        }
      } else if (details.foul && balls[0] && !balls[0].sinkingTo) {
        balls[0].sinkingTo = { x: POCKET_COORDS[0]!.x, y: POCKET_COORDS[0]!.y };
        this.pocketFlash = {
          x: POCKET_COORDS[0]!.x,
          y: POCKET_COORDS[0]!.y,
          text: 'FALTA',
          tone: 'bad',
          at: performance.now(),
        };
        this.spawnSparks(POCKET_COORDS[0]!.x, POCKET_COORDS[0]!.y, '#FF6B6B', 12, 110);
      }
    }

    // Sub-stepping keeps fast shots from tunnelling through each other (the old
    // single step let a 900px/s ball skip a whole ball per frame).
    let maxSpeed = 0;
    for (const b of balls) {
      if (!b.active || b.sinkingTo) continue;
      maxSpeed = Math.max(maxSpeed, Math.hypot(b.vx, b.vy));
    }
    const substeps = Math.min(6, Math.max(1, Math.ceil((maxSpeed * dt) / 4)));
    const stepDt = dt / substeps;
    for (let s = 0; s < substeps; s++) {
      this.integrateBalls(stepDt);
      this.resolveBallCollisions();
    }

    this.updateSparks(dt);
    this.shake *= Math.pow(0.02, dt);
    if (this.shake < 0.08) this.shake = 0;
  }

  private integrateBalls(dt: number): void {
    for (const b of this.simBalls) {
      if (!b.active) continue;

      if (b.sinkingTo) {
        const dx = b.sinkingTo.x - b.x;
        const dy = b.sinkingTo.y - b.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 3.2) {
          b.x = b.sinkingTo.x;
          b.y = b.sinkingTo.y;
          b.active = false;
          continue;
        }
        // Roll into the pocket instead of teleporting across the felt.
        const speed = Math.min(560, 110 + dist * 9);
        b.x += (dx / dist) * speed * dt;
        b.y += (dy / dist) * speed * dt;
        b.scale = Math.max(0.18, b.scale - dt * 1.15);
        b.roll = (b.roll ?? 0) + dt * 14;
        continue;
      }

      const travelled = Math.hypot(b.vx, b.vy) * dt;
      b.roll = (b.roll ?? 0) + travelled / BALL_R;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.16, dt);
      b.vy *= Math.pow(0.16, dt);

      if (b.x - BALL_R < FELT_MIN_X) {
        b.x = FELT_MIN_X + BALL_R;
        b.vx = Math.abs(b.vx) * 0.84;
        this.bounceFx(FELT_MIN_X, b.y, b);
      } else if (b.x + BALL_R > FELT_MAX_X) {
        b.x = FELT_MAX_X - BALL_R;
        b.vx = -Math.abs(b.vx) * 0.84;
        this.bounceFx(FELT_MAX_X, b.y, b);
      }
      if (b.y - BALL_R < FELT_MIN_Y) {
        b.y = FELT_MIN_Y + BALL_R;
        b.vy = Math.abs(b.vy) * 0.84;
        this.bounceFx(b.x, FELT_MIN_Y, b);
      } else if (b.y + BALL_R > FELT_MAX_Y) {
        b.y = FELT_MAX_Y - BALL_R;
        b.vy = -Math.abs(b.vy) * 0.84;
        this.bounceFx(b.x, FELT_MAX_Y, b);
      }

      // Speed trail
      if (Math.hypot(b.vx, b.vy) > 220) {
        const trail = (b.trail ??= []);
        trail.push({ x: b.x, y: b.y });
        if (trail.length > 6) trail.shift();
      } else if (b.trail && b.trail.length > 0) {
        b.trail.shift();
      }
    }
  }

  private bounceFx(x: number, y: number, b: PoolSimBall): void {
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 170 || Math.random() > 0.3) return;
    this.spawnSparks(x, y, '#7CFFB2', 3, 60);
    this.shake = Math.max(this.shake, Math.min(2.2, speed / 460));
  }

  private resolveBallCollisions(): void {
    const balls = this.simBalls;
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (!a.active || a.sinkingTo) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]!;
        if (!b.active || b.sinkingTo) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        const minDist = BALL_R * 2;
        if (dist >= minDist) continue;

        // Exactly overlapping balls used to stick together forever.
        if (dist < 0.0001) {
          const angle = Math.random() * Math.PI * 2;
          dx = Math.cos(angle) * 0.001;
          dy = Math.sin(angle) * 0.001;
          dist = 0.001;
        }

        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) / 2;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const impulse = dvx * nx + dvy * ny;
        if (impulse > 0) {
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;
          if (impulse > 130) {
            this.spawnSparks((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFF8E7', 5, 70);
            if (impulse > 320) {
              this.shake = Math.max(this.shake, Math.min(3.4, impulse / 220));
            }
          }
        }
      }
    }
  }

  private spawnSparks(x: number, y: number, color: string, count: number, speed: number): void {
    if (this.sparks.length > 90) return;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        size: 1.4 + Math.random() * 2.4,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color,
      });
    }
  }

  private updateSparks(dt: number): void {
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.08, dt);
      s.vy *= Math.pow(0.08, dt);
      s.life -= dt;
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
  }

  private drawSparks(c: CanvasRenderingContext2D): void {
    for (const s of this.sparks) {
      const p = Math.max(0, s.life / s.maxLife);
      c.globalAlpha = p;
      c.fillStyle = s.color;
      c.beginPath();
      c.arc(s.x, s.y, s.size * (0.5 + p * 0.8), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  private easeOutBack(t: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  private startChalkRitual(wonShot: boolean): void {
    this.chalkingAnim = true;
    this.chalkStartAt = performance.now();
    this.chalkParticles = [];
    this.ctx.playSfx('chalk');
    this.syncStage(this.ctx);

    const chalkDurationMs = 950;
    const tickChalk = (now: number) => {
      const elapsed = now - this.chalkStartAt;
      const progress = Math.min(1, elapsed / chalkDurationMs);

      // Spawn blue chalk dust particles near cue tip center-right of vignette
      if (Math.random() < 0.75) {
        this.chalkParticles.push({
          x: POOL_W * 0.52 + (Math.random() - 0.5) * 18,
          y: POOL_H * 0.52 + (Math.random() - 0.5) * 14,
          vx: (Math.random() - 0.5) * 75,
          vy: -25 - Math.random() * 55,
          size: 2.5 + Math.random() * 4.5,
          alpha: 0.9,
        });
      }
      for (const p of this.chalkParticles) {
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.alpha *= 0.93;
      }
      this.chalkParticles = this.chalkParticles.filter((p) => p.alpha > 0.06);

      this.drawTable(progress);

      if (progress < 1) {
        this.scheduleRaf(tickChalk);
      } else {
        this.chalkingAnim = false;
        this.chalkParticles = [];
        this.ctx.playSfx(wonShot ? 'coin' : 'loss');
        this.drawTable();
        this.syncStage(this.ctx);
        this.renderBanner();
        this.processShotQueue();
      }
    };

    this.scheduleRaf(tickChalk);
  }

  private getTableLayer(): HTMLCanvasElement | null {
    if (this.tableLayer) return this.tableLayer;
    const layer = document.createElement('canvas');
    const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    layer.width = Math.round(POOL_W * dpr);
    layer.height = Math.round(POOL_H * dpr);
    const lc = layer.getContext('2d');
    if (!lc) return null;
    lc.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.paintTableBase(lc);
    this.tableLayer = layer;
    return layer;
  }

  private paintTableBase(c: CanvasRenderingContext2D): void {
    // 1. Mahogany Wood-Grain Rails
    const woodGrad = c.createLinearGradient(0, 0, POOL_W, POOL_H);
    woodGrad.addColorStop(0, '#6B2412');
    woodGrad.addColorStop(0.5, '#4A160B');
    woodGrad.addColorStop(1, '#6B2412');
    c.fillStyle = woodGrad;
    c.fillRect(0, 0, POOL_W, POOL_H);

    // Subtle wood grain lines
    c.strokeStyle = 'rgba(20, 8, 4, 0.25)';
    c.lineWidth = 1.5;
    for (let y = 6; y < POOL_H; y += 16) {
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(POOL_W * 0.35, y + 4, POOL_W * 0.65, y - 4, POOL_W, y);
      c.stroke();
    }

    // Brass corner plates
    const brassCorners = [
      [0, 0],
      [POOL_W - 26, 0],
      [0, POOL_H - 26],
      [POOL_W - 26, POOL_H - 26],
    ] as const;
    for (const [bx, by] of brassCorners) {
      const bGrad = c.createLinearGradient(bx, by, bx + 26, by + 26);
      bGrad.addColorStop(0, '#FDE047');
      bGrad.addColorStop(1, '#B45309');
      c.fillStyle = bGrad;
      c.fillRect(bx, by, 26, 26);
    }

    // Diamond sights along rails
    c.fillStyle = '#FFF8E7';
    const sightXs = [95, 165, 225, 315, 375, 445];
    for (const sx of sightXs) {
      for (const sy of [13, POOL_H - 13]) {
        c.beginPath();
        c.moveTo(sx, sy - 3);
        c.lineTo(sx + 4, sy);
        c.lineTo(sx, sy + 3);
        c.lineTo(sx - 4, sy);
        c.closePath();
        c.fill();
      }
    }
    for (const sy of [88, 145, 202]) {
      for (const sx of [13, POOL_W - 13]) {
        c.beginPath();
        c.moveTo(sx, sy - 4);
        c.lineTo(sx + 3, sy);
        c.lineTo(sx, sy + 4);
        c.lineTo(sx - 3, sy);
        c.closePath();
        c.fill();
      }
    }

    // 2. Emerald Felt + Baulk Line + Subtle Chalk Smudges
    const feltGrad = c.createRadialGradient(POOL_W / 2, POOL_H / 2, 20, POOL_W / 2, POOL_H / 2, 300);
    feltGrad.addColorStop(0, '#1C9B4A');
    feltGrad.addColorStop(1, '#116530');
    c.fillStyle = feltGrad;
    c.beginPath();
    c.roundRect(FELT_MIN_X, FELT_MIN_Y, FELT_MAX_X - FELT_MIN_X, FELT_MAX_Y - FELT_MIN_Y, 10);
    c.fill();
    c.strokeStyle = '#0B3F1E';
    c.lineWidth = 3;
    c.stroke();

    // Baulk line & D semicircle
    c.strokeStyle = 'rgba(255, 248, 231, 0.25)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(146, FELT_MIN_Y + 4);
    c.lineTo(146, FELT_MAX_Y - 4);
    c.stroke();
    c.beginPath();
    c.arc(146, POOL_H / 2, 38, Math.PI * 0.5, Math.PI * 1.5);
    c.stroke();

    // Subtle blue chalk marks on felt
    c.fillStyle = 'rgba(0, 240, 255, 0.08)';
    c.beginPath();
    c.arc(146, POOL_H / 2, 16, 0, Math.PI * 2);
    c.arc(335, 118, 11, 0, Math.PI * 2);
    c.fill();

    // Faint bottle-cap logo printed on the cloth
    c.save();
    c.translate(POOL_W * 0.62, POOL_H * 0.62);
    c.rotate(-0.12);
    c.globalAlpha = 0.09;
    c.fillStyle = '#FFF8E7';
    c.font = '900 26px "Bungee", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('SOLTA A CARTA', 0, 0);
    c.restore();

    // 3. 6 Leather Drop Pockets
    POCKET_COORDS.forEach((p) => {
      c.fillStyle = '#3B1D0E';
      c.beginPath();
      c.arc(p.x, p.y, 16, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = '#07030E';
      c.beginPath();
      c.arc(p.x, p.y, 12.5, 0, Math.PI * 2);
      c.fill();
    });
  }

  private drawCalledPocket(c: CanvasRenderingContext2D): void {
    const p = POCKET_COORDS[this.calledPocket];
    if (!p) return;
    const pulse = 0.65 + Math.abs(Math.sin(performance.now() / 420)) * 0.35;
    c.strokeStyle = 'rgba(0, 240, 255, 0.95)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(p.x, p.y, 17.5 + pulse * 2, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = `rgba(0, 240, 255, ${0.34 * pulse})`;
    c.lineWidth = 7;
    c.beginPath();
    c.arc(p.x, p.y, 22 + pulse * 4, 0, Math.PI * 2);
    c.stroke();
  }

  private drawTable(chalkProgress?: number): void {
    const c = setupHiDpiCanvas(this.canvas, POOL_W, POOL_H);
    if (!c) return;

    c.clearRect(0, 0, POOL_W, POOL_H);
    c.save();
    if (this.shake > 0.12) {
      c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    // 1–3. Static table art is painted once into an offscreen layer and blitted.
    const base = this.getTableLayer();
    if (base) c.drawImage(base, 0, 0, POOL_W, POOL_H);
    this.drawCalledPocket(c);

    // 4. Laser Dotted Aim Line + Ghost-Ball Impact + Target Deflection Angle
    const cueBall = this.simBalls[0];
    if (!this.shootingAnim && !this.chalkingAnim && this.canAim() && cueBall && cueBall.active) {
      this.drawAimLaser(c, cueBall);
    }

    // 5. Realistic 3D-Shaded Billiard Balls
    for (const b of this.simBalls) {
      if (!b.active) continue;
      this.drawBall3D(c, b);
    }

    // 5.5 Impact sparks from cushions and ball-to-ball hits
    this.drawSparks(c);

    // 6. Cue Stick (when aiming or striking)
    if (!this.chalkingAnim && cueBall && cueBall.active) {
      const pull = 16 + (this.shootingAnim ? this.cuePullOffset : this.power * 22);
      const sx = cueBall.x - Math.cos(this.aimAngle) * pull;
      const sy = cueBall.y - Math.sin(this.aimAngle) * pull;
      const ex = cueBall.x - Math.cos(this.aimAngle) * (pull + 115);
      const ey = cueBall.y - Math.sin(this.aimAngle) * (pull + 115);

      c.lineCap = 'round';
      // Shaft shadow
      c.strokeStyle = 'rgba(0,0,0,0.4)';
      c.lineWidth = 7;
      c.beginPath();
      c.moveTo(sx + 2, sy + 4);
      c.lineTo(ex + 2, ey + 4);
      c.stroke();

      // Maple cue shaft
      const cueGrad = c.createLinearGradient(sx, sy, ex, ey);
      cueGrad.addColorStop(0, '#00F0FF'); // chalked blue tip
      cueGrad.addColorStop(0.05, '#FFF8E7'); // ferrule
      cueGrad.addColorStop(0.55, '#F59E0B');
      cueGrad.addColorStop(1, '#3B0D24');
      c.strokeStyle = cueGrad;
      c.lineWidth = 5.5;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(ex, ey);
      c.stroke();
    }

    // 6.5 Pocket / foul celebration text
    if (this.pocketFlash) {
      const age = performance.now() - this.pocketFlash.at;
      if (age < 950) {
        const p = age / 950;
        const tone = this.pocketFlash.tone;
        c.save();
        c.globalAlpha = 1 - p * p;
        c.fillStyle = tone === 'good' ? '#7CFFB2' : '#FF6B6B';
        c.font = `900 ${18 + p * 10}px "Bungee", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.shadowColor = tone === 'good' ? '#16A34A' : '#B91C1C';
        c.shadowBlur = 16;
        c.fillText(this.pocketFlash.text, this.pocketFlash.x, this.pocketFlash.y - 20 - p * 30);
        c.restore();
      }
    }

    // 7. Mandatory Post-Shot "Passar Giz no Taco" Animated Close-Up Overlay
    if (this.chalkingAnim && typeof chalkProgress === 'number') {
      this.drawChalkingOverlay(c, chalkProgress);
    }

    c.restore();
  }

  private raycastBallHit(
    x: number,
    y: number,
    dx: number,
    dy: number,
    cue: PoolSimBall,
  ): { t: number; ball: PoolSimBall } | null {
    let best: { t: number; ball: PoolSimBall } | null = null;
    for (const b of this.simBalls) {
      if (b === cue || !b.active || b.sinkingTo) continue;
      const fx = x - b.x;
      const fy = y - b.y;
      const bCoef = 2 * (fx * dx + fy * dy);
      const cCoef = fx * fx + fy * fy - (BALL_R * 2) * (BALL_R * 2);
      const disc = bCoef * bCoef - 4 * cCoef;
      if (disc < 0) continue;
      const t = (-bCoef - Math.sqrt(disc)) / 2;
      if (t > 4 && (!best || t < best.t)) best = { t, ball: b };
    }
    return best;
  }

  private raycastCushion(
    x: number,
    y: number,
    dx: number,
    dy: number,
  ): { t: number; axis: 'x' | 'y' } | null {
    const minX = FELT_MIN_X + BALL_R;
    const maxX = FELT_MAX_X - BALL_R;
    const minY = FELT_MIN_Y + BALL_R;
    const maxY = FELT_MAX_Y - BALL_R;
    const hits: { t: number; axis: 'x' | 'y' }[] = [];

    if (dx > 0.0001) hits.push({ t: (maxX - x) / dx, axis: 'x' });
    else if (dx < -0.0001) hits.push({ t: (minX - x) / dx, axis: 'x' });
    if (dy > 0.0001) hits.push({ t: (maxY - y) / dy, axis: 'y' });
    else if (dy < -0.0001) hits.push({ t: (minY - y) / dy, axis: 'y' });

    const valid = hits.filter((hit) => hit.t > 0.5).sort((a, b) => a.t - b.t);
    return valid[0] ?? null;
  }

  private drawAimLaser(c: CanvasRenderingContext2D, cueBall: PoolSimBall): void {
    let px = cueBall.x;
    let py = cueBall.y;
    let dx = Math.cos(this.aimAngle);
    let dy = Math.sin(this.aimAngle);

    let hitBall: PoolSimBall | null = null;
    let hitX = 0;
    let hitY = 0;
    const segments: { x1: number; y1: number; x2: number; y2: number; depth: number }[] = [];

    // Predict up to 3 segments: straight into the target, then cushion bounces.
    for (let bounce = 0; bounce < 3; bounce++) {
      const ballHit = this.raycastBallHit(px, py, dx, dy, cueBall);
      const cushion = this.raycastCushion(px, py, dx, dy);
      const ballT = ballHit ? ballHit.t : Infinity;
      const wallT = cushion ? cushion.t : Infinity;
      const t = Math.min(ballT, wallT);
      if (!Number.isFinite(t) || t <= 0.5) break;

      const ex = px + dx * t;
      const ey = py + dy * t;
      segments.push({ x1: px, y1: py, x2: ex, y2: ey, depth: bounce });

      if (ballHit && ballT <= wallT) {
        hitBall = ballHit.ball;
        hitX = ex;
        hitY = ey;
        break;
      }

      if (!cushion) break;
      px = ex;
      py = ey;
      if (cushion.axis === 'x') dx = -dx;
      else dy = -dy;
    }

    const dashOffset = -(performance.now() / 38) % 11;
    for (const seg of segments) {
      c.strokeStyle =
        seg.depth === 0
          ? 'rgba(0, 240, 255, 0.85)'
          : `rgba(0, 240, 255, ${Math.max(0.12, 0.5 - seg.depth * 0.16)})`;
      c.lineWidth = seg.depth === 0 ? 2 : 1.4;
      c.setLineDash([6, 5]);
      c.lineDashOffset = dashOffset;
      c.beginPath();
      c.moveTo(seg.x1, seg.y1);
      c.lineTo(seg.x2, seg.y2);
      c.stroke();
    }
    c.setLineDash([]);
    c.lineDashOffset = 0;

    // Power halo around the cue ball
    c.strokeStyle = 'rgba(255, 209, 59, 0.9)';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(cueBall.x, cueBall.y, BALL_R + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.power);
    c.stroke();
    c.strokeStyle = 'rgba(255, 209, 59, 0.22)';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(cueBall.x, cueBall.y, BALL_R + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.power);
    c.stroke();

    if (hitBall) {
      // Ghost-ball impact point
      c.strokeStyle = 'rgba(255, 248, 231, 0.85)';
      c.lineWidth = 1.6;
      c.setLineDash([3, 3]);
      c.beginPath();
      c.arc(hitX, hitY, BALL_R, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);

      // Target deflection vector
      const deflAngle = Math.atan2(hitBall.y - hitY, hitBall.x - hitX);
      c.strokeStyle = '#FFD13B';
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(hitBall.x, hitBall.y);
      c.lineTo(hitBall.x + Math.cos(deflAngle) * 78, hitBall.y + Math.sin(deflAngle) * 78);
      c.stroke();
    }
  }

  private drawBall3D(c: CanvasRenderingContext2D, b: PoolSimBall): void {
    const now = performance.now();

    // Pop-in when a ball is racked or the cue ball respawns.
    let pop = 1;
    if (b.popAt) {
      const t = Math.min(1, (now - b.popAt) / 280);
      if (t < 1) pop = 0.2 + this.easeOutBack(t) * 0.8;
    }
    const r = Math.max(0.5, BALL_R * b.scale * pop);

    // Speed trail
    const trail = b.trail ?? [];
    for (let i = 0; i < trail.length; i++) {
      const p = (i + 1) / (trail.length + 1);
      const point = trail[i]!;
      c.globalAlpha = p * 0.22;
      c.fillStyle = b.color;
      c.beginPath();
      c.arc(point.x, point.y, r * (1 - p * 0.7), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;

    // Drop shadow
    c.fillStyle = 'rgba(0, 0, 0, 0.42)';
    c.beginPath();
    c.ellipse(b.x + 2, b.y + 3.5, r, r * 0.88, 0, 0, Math.PI * 2);
    c.fill();

    // Sphere base
    c.save();
    c.beginPath();
    c.arc(b.x, b.y, r, 0, Math.PI * 2);
    c.clip();

    if (b.stripe) {
      c.fillStyle = '#FFF8E7';
      c.fillRect(b.x - r, b.y - r, r * 2, r * 2);
      c.save();
      c.translate(b.x, b.y);
      c.rotate((b.roll ?? 0) % (Math.PI * 2));
      c.fillStyle = b.color;
      c.fillRect(-r, -r * 0.48, r * 2, r * 0.96);
      c.restore();
    } else {
      c.fillStyle = b.color;
      c.fillRect(b.x - r, b.y - r, r * 2, r * 2);
    }

    // Radial 3D shading
    const shade = c.createRadialGradient(b.x - r * 0.35, b.y - r * 0.35, r * 0.1, b.x, b.y, r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
    shade.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.48)');
    c.fillStyle = shade;
    c.fillRect(b.x - r, b.y - r, r * 2, r * 2);

    // Glossy specular highlight
    c.fillStyle = 'rgba(255, 255, 255, 0.55)';
    c.beginPath();
    c.ellipse(b.x - r * 0.32, b.y - r * 0.4, r * 0.26, r * 0.18, -0.5, 0, Math.PI * 2);
    c.fill();

    // Number badge
    if (b.label) {
      c.fillStyle = '#FFF8E7';
      c.beginPath();
      c.arc(b.x, b.y, r * 0.48, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#0B0516';
      c.font = `800 ${Math.max(7, Math.round(r * 0.78))}px "JetBrains Mono", monospace`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(b.label, b.x, b.y + 0.5);
    }
    c.restore();

    c.strokeStyle = 'rgba(11, 5, 22, 0.75)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(b.x, b.y, r, 0, Math.PI * 2);
    c.stroke();
  }

  private drawChalkingOverlay(c: CanvasRenderingContext2D, progress: number): void {
    // Dim backdrop
    c.fillStyle = 'rgba(11, 5, 22, 0.62)';
    c.fillRect(0, 0, POOL_W, POOL_H);

    // Close-up vignette card
    const vx = 115;
    const vy = 42;
    const vw = POOL_W - 230;
    const vh = POOL_H - 84;

    const cardBg = c.createLinearGradient(vx, vy, vx, vy + vh);
    cardBg.addColorStop(0, '#241345');
    cardBg.addColorStop(1, '#120824');
    c.fillStyle = cardBg;
    c.beginPath();
    c.roundRect(vx, vy, vw, vh, 14);
    c.fill();
    c.strokeStyle = '#00F0FF';
    c.lineWidth = 3;
    c.stroke();

    // Title
    c.fillStyle = '#FFD13B';
    c.font = '800 14px "Bungee", sans-serif';
    c.textAlign = 'center';
    c.fillText('PASSANDO GIZ NO TACO!', POOL_W / 2, vy + 24);

    // Angled cue stick coming up from bottom-left to center
    const tipX = POOL_W * 0.51;
    const tipY = POOL_H * 0.54;
    const baseX = vx + 34;
    const baseY = vy + vh - 16;

    // Maple shaft
    c.lineCap = 'butt';
    c.strokeStyle = '#F59E0B';
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(baseX, baseY);
    c.lineTo(tipX - 18, tipY + 12);
    c.stroke();

    // Ivory ferrule
    c.strokeStyle = '#FFF8E7';
    c.lineWidth = 13;
    c.beginPath();
    c.moveTo(tipX - 18, tipY + 12);
    c.lineTo(tipX - 6, tipY + 4);
    c.stroke();

    // Blue leather tip
    c.strokeStyle = '#0EA5E9';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(tipX - 6, tipY + 4);
    c.lineTo(tipX, tipY);
    c.stroke();

    // Blue chalk cube ("GIZ AZUL") scrubbing back and forth across cue tip
    const scrub = Math.sin(progress * Math.PI * 10);
    const chalkX = tipX + 6 + scrub * 10;
    const chalkY = tipY - 12 - scrub * 6;

    c.save();
    c.translate(chalkX, chalkY);
    c.rotate(-0.55 + scrub * 0.14);
    c.fillStyle = '#0284C7';
    c.beginPath();
    c.roundRect(-16, -16, 32, 32, 5);
    c.fill();
    c.strokeStyle = '#00F0FF';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#E0F2FE';
    c.font = '800 7.5px "JetBrains Mono", monospace';
    c.textAlign = 'center';
    c.fillText('GIZ', 0, -2);
    c.fillText('AZUL', 0, 8);
    c.restore();

    // Blue chalk dust cloud particles
    for (const p of this.chalkParticles) {
      c.fillStyle = `rgba(56, 189, 248, ${p.alpha.toFixed(2)})`;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    }

    // Bottom progress bar
    const barW = vw - 56;
    const barX = vx + 28;
    const barY = vy + vh - 22;
    c.fillStyle = 'rgba(255,255,255,0.15)';
    c.fillRect(barX, barY, barW, 6);
    c.fillStyle = '#00F0FF';
    c.fillRect(barX, barY, barW * progress, 6);
  }
}
