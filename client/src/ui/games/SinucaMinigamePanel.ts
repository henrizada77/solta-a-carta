import {
  POOL_BALL_R,
  POOL_POCKETS,
  POOL_POCKET_R,
  POOL_RAIL,
  POOL_TABLE_H,
  POOL_TABLE_W,
  clonePoolBalls,
  computeAimPreview,
  createInitialPoolRack,
  stepPoolBalls,
  type PoolBallState,
} from '@cassino/shared';
import { BaseGamePanel, formatChips, getGameState, getPlayerEntry, setupHiDpiCanvas } from './shared';
import type { ExtraGamePanelContext } from './types';

interface SinucaDuelShotView {
  shotId: number;
  shooterId: string;
  shooterName: string;
  angle: number;
  power: number;
  calledPocket: number;
  pocketed: boolean;
  pocketedIds?: number[];
  hitCalled: boolean;
  foul: boolean;
  pocketIndex: number | null;
  startBalls?: PoolBallState[];
  endBalls?: PoolBallState[];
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
  groups?: Record<string, 'solid' | 'stripe'>;
  balls?: PoolBallState[];
  scores: Record<string, number>;
  shotsTaken: Record<string, number>;
  lastShot: SinucaDuelShotView | null;
  lastShotSeq: number;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
}

interface QueuedShotAnim {
  startBalls: PoolBallState[];
  endBalls: PoolBallState[];
  angle: number;
  power: number;
  headline: string;
  isLocal: boolean;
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
  color: string;
}

export class SinucaMinigamePanel extends BaseGamePanel {
  private stageWrap!: HTMLElement;
  private topHudEl!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private controlsEl!: HTMLElement;
  private staticLayer: HTMLCanvasElement | null = null;

  private idleMode: 'npc' | 'friend' | 'solo' = 'npc';
  private duelTargetId: string | null = null;
  private aimAngle = 0;
  private power = 0.68;
  private dragAiming = false;
  private dragPulling = false;
  private dragStart = { x: 0, y: 0 };

  private balls: PoolBallState[] = createInitialPoolRack();
  private shootingAnim = false;
  private chalkingAnim = false;
  private cueStrikeOffset = 0;
  private chalkStartAt = 0;
  private chalkParticles: ChalkParticle[] = [];
  private sparks: PoolSpark[] = [];
  private trails = new Map<number, Array<{ x: number; y: number }>>();
  private shotQueue: QueuedShotAnim[] = [];
  private lastDuelShotSeen = 0;
  private currentDuelId = '';
  private pocketFlash: { x: number; y: number; text: string; color: string; at: number } | null =
    null;

  constructor() {
    super('sinuca-boteco');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'sinuca-boteco');
    const duel = this.getDuel();
    const busy = duel?.status === 'open' || duel?.status === 'active';
    return entry?.stage !== 'playing' && !busy && !this.shootingAnim && !this.chalkingAnim;
  }

  protected getGlanceStatus(): { text: string; tone: 'me' | 'opp' | 'idle' } | null {
    if (this.chalkingAnim) return { text: '🟦 Passando giz', tone: 'idle' };
    const duel = this.getDuel();
    if (duel?.status === 'active') {
      if (duel.turnPlayerId === this.ctx.localPlayer.id) {
        return { text: '🎱 Sua vez', tone: 'me' };
      }
      return { text: `⏳ Vez de ${this.getTurnName(duel)}`, tone: 'opp' };
    }
    if (duel?.status === 'open') return { text: '⚔️ X1 aberto', tone: 'idle' };
    const entry = getPlayerEntry<{ stage?: string; shotsLeft?: number }>(this.ctx, 'sinuca-boteco');
    if (entry?.stage === 'playing') {
      return { text: `🎯 Solo • ${entry.shotsLeft ?? 0} tacadas`, tone: 'me' };
    }
    return null;
  }

  protected buildStage(stageEl: HTMLElement): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) {
      dock.classList.add('table-dock--sinuca');
    }

    stageEl.innerHTML = `
      <div class="sinuca-clean-stage" data-pool-stage data-pool-chalking="false">
        <div class="sinuca-top-strip" data-pool-top></div>
        <div class="sinuca-felt-frame">
          <canvas class="sinuca-canvas" width="${POOL_TABLE_W}" height="${POOL_TABLE_H}" data-pool-canvas></canvas>
        </div>
        <div class="sinuca-bottom-bar" data-pool-controls></div>
      </div>
    `;

    this.stageWrap = stageEl.querySelector('[data-pool-stage]') as HTMLElement;
    this.topHudEl = stageEl.querySelector('[data-pool-top]') as HTMLElement;
    this.canvas = stageEl.querySelector('[data-pool-canvas]') as HTMLCanvasElement;
    this.controlsEl = stageEl.querySelector('[data-pool-controls]') as HTMLElement;

    this.bindCanvasInput();
    this.drawTable();
  }

  protected onCleanup(): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) {
      dock.classList.remove('table-dock--sinuca');
    }
  }

  private getDuel(): SinucaDuelView | null {
    const raw = getGameState(this.ctx, 'sinuca-boteco')?.meta?.duel;
    if (!raw || typeof raw !== 'object') return null;
    return raw as SinucaDuelView;
  }

  private getTurnName(duel: SinucaDuelView): string {
    if (duel.turnPlayerId === duel.challengerId) return duel.challengerName;
    return duel.opponentName ?? duel.targetName;
  }

  private canLocalShoot(): boolean {
    if (this.shootingAnim || this.chalkingAnim || this.pending) return false;
    const duel = this.getDuel();
    if (duel?.status === 'active') {
      return duel.turnPlayerId === this.ctx.localPlayer.id;
    }
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'sinuca-boteco');
    return entry?.stage === 'playing';
  }

  private bindCanvasInput(): void {
    const toTableCoords = (ev: PointerEvent): { x: number; y: number } => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * POOL_TABLE_W,
        y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * POOL_TABLE_H,
      };
    };

    this.canvas.addEventListener('pointerdown', (ev) => {
      if (!this.canLocalShoot()) return;
      const pt = toTableCoords(ev);
      const cue = this.balls.find((b) => b.id === 0 && !b.pocketed);
      if (!cue) return;

      try {
        this.canvas.setPointerCapture(ev.pointerId);
      } catch {}

      // If pressing near or behind cue ball, pull-back slingshot style; otherwise aim directly
      if (Math.hypot(pt.x - cue.x, pt.y - cue.y) < 36) {
        this.dragPulling = true;
        this.dragStart = { x: cue.x, y: cue.y };
        this.canvas.style.cursor = 'grabbing';
      } else {
        this.dragAiming = true;
        this.aimAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
        this.drawTable();
        this.updatePowerReadout();
      }
    });

    this.canvas.addEventListener('pointermove', (ev) => {
      if (!this.canLocalShoot()) return;
      const pt = toTableCoords(ev);
      const cue = this.balls.find((b) => b.id === 0 && !b.pocketed);
      if (!cue) return;

      if (this.dragPulling) {
        const dx = this.dragStart.x - pt.x;
        const dy = this.dragStart.y - pt.y;
        const pullDist = Math.hypot(dx, dy);
        if (pullDist > 8) {
          this.aimAngle = Math.atan2(dy, dx);
          this.power = Math.min(1, Math.max(0.12, pullDist / 145));
          this.cueStrikeOffset = this.power * 28;
          this.drawTable();
          this.updatePowerReadout();
        }
        return;
      }

      if (this.dragAiming || ev.buttons === 0) {
        if (Math.hypot(pt.x - cue.x, pt.y - cue.y) > POOL_BALL_R * 1.3) {
          this.aimAngle = Math.atan2(pt.y - cue.y, pt.x - cue.x);
          this.drawTable();
        }
      }
    });

    const release = () => {
      if (this.dragPulling) {
        this.dragPulling = false;
        this.cueStrikeOffset = 0;
        this.canvas.style.cursor = 'crosshair';
        if (this.canLocalShoot() && this.power >= 0.12) {
          void this.executeShoot();
        } else {
          this.drawTable();
        }
        return;
      }
      this.dragAiming = false;
      this.canvas.style.cursor = 'crosshair';
    };

    this.canvas.addEventListener('pointerup', release);
    this.canvas.addEventListener('pointercancel', release);
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.topHudEl || !this.controlsEl) return;

    const duel = this.getDuel();
    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      balls?: PoolBallState[];
      ballsLeft?: number;
      eightBallReady?: boolean;
      multiplier?: number;
      shotsLeft?: number;
    }>(ctx, 'sinuca-boteco');

    if (duel) {
      if (duel.id !== this.currentDuelId) {
        this.currentDuelId = duel.id;
        this.lastDuelShotSeen = 0;
        this.shotQueue = [];
        if (duel.balls && duel.balls.length > 0 && !this.shootingAnim) {
          this.balls = clonePoolBalls(duel.balls);
        }
      }
      if (
        duel.lastShot &&
        duel.lastShot.shotId > this.lastDuelShotSeen &&
        duel.lastShot.shooterId !== ctx.localPlayer.id &&
        duel.lastShot.startBalls &&
        duel.lastShot.endBalls
      ) {
        this.lastDuelShotSeen = duel.lastShot.shotId;
        this.shotQueue.push({
          startBalls: clonePoolBalls(duel.lastShot.startBalls),
          endBalls: clonePoolBalls(duel.lastShot.endBalls),
          angle: duel.lastShot.angle,
          power: duel.lastShot.power,
          headline: duel.headline,
          isLocal: false,
        });
        this.drainShotQueue();
      } else if (!this.shootingAnim && duel.balls && duel.balls.length > 0 && this.shotQueue.length === 0) {
        this.balls = clonePoolBalls(duel.balls);
      }
    } else if (!this.shootingAnim) {
      this.currentDuelId = '';
      if (entry?.stage === 'playing' && Array.isArray(entry.balls) && entry.balls.length > 0) {
        this.balls = clonePoolBalls(entry.balls);
      } else if (entry?.stage !== 'playing') {
        this.balls =
          this.idleMode === 'solo'
            ? createInitialPoolRack().filter((b) => b.group !== 'stripe')
            : createInitialPoolRack();
      }
    }

    this.renderTopStrip(duel, entry);
    this.renderControls(duel, entry);
    if (!this.shootingAnim && !this.chalkingAnim) {
      this.drawTable();
    }
  }

  private renderTopStrip(
    duel: SinucaDuelView | null,
    entry: { stage?: string; bet?: number; ballsLeft?: number; eightBallReady?: boolean; multiplier?: number; shotsLeft?: number } | undefined,
  ): void {
    const localId = this.ctx.localPlayer.id;

    if (duel && (duel.status === 'active' || duel.status === 'finished')) {
      const p1Color = this.ctx.room.players[duel.challengerId]?.avatar.color || '#FFD13B';
      const oppColor =
        duel.opponentId === 'NPC_ZE'
          ? '#FFD13B'
          : duel.opponentId
            ? this.ctx.room.players[duel.opponentId]?.avatar.color || '#FF2E88'
            : '#FF2E88';
      const p1Remain = this.balls.filter((b) => b.group === 'solid' && !b.pocketed).length;
      const p2Remain = this.balls.filter((b) => b.group === 'stripe' && !b.pocketed).length;
      const p1BallsDone = 3 - p1Remain;
      const p2BallsDone = 3 - p2Remain;
      const isP1Turn = duel.status === 'active' && duel.turnPlayerId === duel.challengerId;
      const isP2Turn = duel.status === 'active' && duel.turnPlayerId === duel.opponentId;

      const pips = (done: number, color: string) =>
        [0, 1, 2]
          .map(
            (i) =>
              `<span class="sinuca-pip ${i < done ? 'lit' : ''}" style="--pip-color:${color};"></span>`,
          )
          .join('');

      this.topHudEl.innerHTML = `
        <div class="sinuca-vs-card ${isP1Turn ? 'active-turn' : ''}">
          <span class="sinuca-vs-name">${duel.challengerName} <small>(Lisas)</small></span>
          <div class="sinuca-pips">${pips(p1BallsDone, p1Color)} <span class="sinuca-eight ${p1Remain === 0 ? 'ready' : ''}">🎱</span></div>
        </div>
        <div class="sinuca-vs-center">
          <span class="badge badge-gold mono-num">Pote ${formatChips(duel.pot)}</span>
          <span class="sinuca-turn-pill ${duel.turnPlayerId === localId ? 'me' : ''}">
            ${duel.status === 'finished' ? `🏆 ${duel.winnerName}` : duel.turnPlayerId === localId ? 'SUA VEZ' : `VEZ DE ${this.getTurnName(duel).toUpperCase()}`}
          </span>
        </div>
        <div class="sinuca-vs-card right ${isP2Turn ? 'active-turn' : ''}">
          <span class="sinuca-vs-name">${duel.opponentName ?? duel.targetName} <small>(Listradas)</small></span>
          <div class="sinuca-pips">${pips(p2BallsDone, oppColor)} <span class="sinuca-eight ${p2Remain === 0 ? 'ready' : ''}">🎱</span></div>
        </div>
      `;
      return;
    }

    if (entry?.stage === 'playing') {
      const mult = Number(entry.multiplier ?? 0);
      this.topHudEl.innerHTML = `
        <span class="badge ${entry.eightBallReady ? 'badge-magenta' : 'badge-green'}">
          ${entry.eightBallReady ? '🎱 BOLA 8 LIBERADA!' : `Restam ${entry.ballsLeft ?? 3} bolas`}
        </span>
        <span class="badge badge-cyan mono-num">Tacadas: ${entry.shotsLeft ?? 0}</span>
        <span class="badge badge-gold mono-num">Prêmio: ${formatChips(Math.round((entry.bet ?? 0) * mult))} (${mult.toFixed(2)}x)</span>
      `;
      return;
    }

    const tabs = [
      { id: 'npc' as const, label: '🎱 X1 vs Zé da Sinuca' },
      { id: 'friend' as const, label: '⚔️ X1 Amigo' },
      { id: 'solo' as const, label: '🎯 Solo' },
    ];
    this.topHudEl.innerHTML = `
      <div class="sinuca-mode-tabs">
        ${tabs
          .map(
            (t) =>
              `<button type="button" class="eg-pill-btn ${this.idleMode === t.id ? 'active-gold' : ''}" data-sinuca-mode="${t.id}">${t.label}</button>`,
          )
          .join('')}
      </div>
      <span class="sinuca-tip">Arraste da branca pra trás ou use a barra e dê a tacada!</span>
    `;

    this.topHudEl.querySelectorAll<HTMLButtonElement>('[data-sinuca-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.idleMode = btn.dataset.sinucaMode as 'npc' | 'friend' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderControls(
    duel: SinucaDuelView | null,
    entry: { stage?: string; bet?: number; multiplier?: number } | undefined,
  ): void {
    const localId = this.ctx.localPlayer.id;
    const bet = this.resolveBetAmount();

    if (duel?.status === 'open') {
      if (duel.targetId === localId) {
        this.controlsEl.innerHTML = `
          <span class="badge badge-gold">⚔️ ${duel.challengerName} te desafiou por ${formatChips(duel.bet)}!</span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-green" data-duel-accept ${this.ctx.localPlayer.chips < duel.bet ? 'disabled' : ''}>🤝 Aceitar (${formatChips(duel.bet)})</button>
            <button type="button" class="btn btn-red" data-duel-decline>Recusar</button>
          </div>
        `;
        this.controlsEl.querySelector('[data-duel-accept]')?.addEventListener('click', () => {
          void this.sendAction('duel_accept', { sfx: 'coin', suppressResultSfx: true });
        });
        this.controlsEl.querySelector('[data-duel-decline]')?.addEventListener('click', () => {
          void this.sendAction('duel_decline', { sfx: 'click' });
        });
        return;
      }

      this.controlsEl.innerHTML = `
        <span class="badge badge-cyan">⏳ Aguardando ${duel.targetName} sentar e aceitar (${formatChips(duel.bet)})...</span>
        ${
          duel.challengerId === localId
            ? `<button type="button" class="btn btn-red btn-sm" data-duel-cancel>Cancelar</button>`
            : ''
        }
      `;
      this.controlsEl.querySelector('[data-duel-cancel]')?.addEventListener('click', () => {
        void this.sendAction('duel_cancel', { sfx: 'click' });
      });
      return;
    }

    if (duel?.status === 'active' || entry?.stage === 'playing') {
      const canShoot = this.canLocalShoot();
      const mult = Number(entry?.multiplier ?? 0);
      const payout = Math.round(Number(entry?.bet ?? 0) * mult);

      this.controlsEl.innerHTML = `
        <div class="sinuca-power-group">
          <span class="mono-num" data-pool-power-val style="color:var(--neon-cyan);">Força: ${Math.round(this.power * 100)}%</span>
          <input type="range" class="eg-slider" min="12" max="100" value="${Math.round(this.power * 100)}" data-pool-power ${canShoot ? '' : 'disabled'} />
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn btn-cyan" data-pool-shoot data-eg-primary ${canShoot ? '' : 'disabled'}>
            ${this.chalkingAnim ? '🟦 PASSANDO GIZ...' : canShoot ? '🎱 TACAR!' : '⏳ AGUARDE...'}
          </button>
          ${
            duel?.status === 'active'
              ? `<button type="button" class="btn btn-red btn-sm" data-duel-flee>🏳️ Arregar</button>`
              : `<button type="button" class="btn btn-green btn-sm" data-pool-cashout ${this.shootingAnim || this.chalkingAnim || mult <= 0 ? 'disabled' : ''}>💰 Sacar ${formatChips(payout)}</button>`
          }
        </div>
      `;

      this.controlsEl.querySelector<HTMLInputElement>('[data-pool-power]')?.addEventListener('input', (ev) => {
        this.power = Number((ev.target as HTMLInputElement).value) / 100;
        this.updatePowerReadout();
        this.drawTable();
      });

      this.controlsEl.querySelector('[data-pool-shoot]')?.addEventListener('click', () => {
        void this.executeShoot();
      });

      this.controlsEl.querySelector('[data-pool-cashout]')?.addEventListener('click', () => {
        void this.sendAction('cashout', { sfx: 'win' });
      });

      this.controlsEl.querySelector('[data-duel-flee]')?.addEventListener('click', () => {
        void this.sendAction('duel_flee', { sfx: 'loss' });
      });
      return;
    }

    // Idle mode controls (ready to start NPC X1, Friend X1, or Solo)
    if (this.idleMode === 'npc') {
      this.controlsEl.innerHTML = `
        <span style="font-size:0.82rem;color:var(--cream-muted);">Você joga nas <strong style="color:var(--gold);">Lisas</strong>, Zé nas <strong style="color:var(--neon-magenta);">Listradas</strong>. Pote dobra!</span>
        <button type="button" class="btn btn-gold btn-lg" data-duel-npc ${this.canAffordBet() ? '' : 'disabled'}>
          🎱 DESAFIAR ZÉ DA SINUCA (${formatChips(bet)})
        </button>
      `;
      this.controlsEl.querySelector('[data-duel-npc]')?.addEventListener('click', () => {
        void this.sendAction('duel_npc', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    if (this.idleMode === 'friend') {
      const others = Object.values(this.ctx.room.players).filter(
        (p) => p.id !== localId && p.connected,
      );
      if (others.length === 0) {
        this.controlsEl.innerHTML = `
          <span style="font-size:0.82rem;color:var(--cream-muted);">Nenhum amigo conectado na sala ainda. Mande o link ou jogue X1 contra o Zé!</span>
          <button type="button" class="btn btn-gold" data-switch-npc>🎱 Ir pro X1 vs Zé</button>
        `;
        this.controlsEl.querySelector('[data-switch-npc]')?.addEventListener('click', () => {
          this.idleMode = 'npc';
          this.syncStage(this.ctx);
        });
        return;
      }
      if (!this.duelTargetId || !others.some((o) => o.id === this.duelTargetId)) {
        this.duelTargetId = others[0]!.id;
      }
      const targetBtns = others
        .map(
          (p) =>
            `<button type="button" class="eg-pill-btn ${p.id === this.duelTargetId ? 'active-gold' : ''}" data-duel-target="${p.id}">${p.name}</button>`,
        )
        .join('');
      this.controlsEl.innerHTML = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${targetBtns}</div>
        <button type="button" class="btn btn-primary" data-duel-open ${this.canAffordBet() ? '' : 'disabled'}>
          ⚔️ Desafiar (${formatChips(bet)})
        </button>
      `;
      this.controlsEl.querySelectorAll<HTMLButtonElement>('[data-duel-target]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.ctx.playSfx('click');
          this.duelTargetId = btn.dataset.duelTarget ?? null;
          this.syncStage(this.ctx);
        });
      });
      this.controlsEl.querySelector('[data-duel-open]')?.addEventListener('click', () => {
        if (!this.duelTargetId) return;
        void this.sendAction('duel_open', {
          amount: bet,
          data: { targetId: this.duelTargetId },
          sfx: 'coin',
          suppressResultSfx: true,
        });
      });
      return;
    }

    this.controlsEl.innerHTML = `
      <span style="font-size:0.82rem;color:var(--cream-muted);">5 tacadas para matar as 3 lisas + a Bola 8!</span>
      <button type="button" class="btn btn-green btn-lg" data-pool-start ${this.canAffordBet() ? '' : 'disabled'}>
        🎯 ABRIR SINUCA SOLO (${formatChips(bet)})
      </button>
    `;
    this.controlsEl.querySelector('[data-pool-start]')?.addEventListener('click', () => {
      void this.sendAction('start', { amount: bet, sfx: 'coin', suppressResultSfx: true });
    });
  }

  private updatePowerReadout(): void {
    const el = this.controlsEl?.querySelector<HTMLElement>('[data-pool-power-val]');
    if (el) el.textContent = `Força: ${Math.round(this.power * 100)}%`;
    const slider = this.controlsEl?.querySelector<HTMLInputElement>('[data-pool-power]');
    if (slider && document.activeElement !== slider) {
      slider.value = String(Math.round(this.power * 100));
    }
  }

  private async executeShoot(): Promise<void> {
    if (!this.canLocalShoot()) return;
    const duel = this.getDuel();
    const isDuel = duel?.status === 'active';
    const action = isDuel ? 'duel_shoot' : 'shoot';

    this.shootingAnim = true;
    const res = await this.sendAction(action, {
      data: {
        angle: Number(this.aimAngle.toFixed(3)),
        power: Number(this.power.toFixed(2)),
        calledPocket: 0,
      },
      sfx: 'cue',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.shootingAnim = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = (res.result?.details ?? {}) as {
      startBalls?: PoolBallState[];
      endBalls?: PoolBallState[];
      angle?: number;
      power?: number;
      zeShots?: SinucaDuelShotView[];
      duelShot?: SinucaDuelShotView;
    };

    if (details.duelShot?.shotId) {
      this.lastDuelShotSeen = Math.max(this.lastDuelShotSeen, details.duelShot.shotId);
    }

    if (Array.isArray(details.startBalls) && Array.isArray(details.endBalls)) {
      this.shotQueue.push({
        startBalls: clonePoolBalls(details.startBalls),
        endBalls: clonePoolBalls(details.endBalls),
        angle: Number(details.angle ?? this.aimAngle),
        power: Number(details.power ?? this.power),
        headline: res.result?.headline ?? '',
        isLocal: true,
      });
    }

    if (Array.isArray(details.zeShots)) {
      for (const zs of details.zeShots) {
        if (zs.shotId) {
          this.lastDuelShotSeen = Math.max(this.lastDuelShotSeen, zs.shotId);
        }
        if (zs.startBalls && zs.endBalls) {
          this.shotQueue.push({
            startBalls: clonePoolBalls(zs.startBalls),
            endBalls: clonePoolBalls(zs.endBalls),
            angle: zs.angle,
            power: zs.power,
            headline: 'Zé da Sinuca na mesa!',
            isLocal: false,
          });
        }
      }
    }

    this.shootingAnim = false;
    this.drainShotQueue();
  }

  private drainShotQueue(): void {
    if (this.shootingAnim || this.chalkingAnim) return;
    const next = this.shotQueue.shift();
    if (!next) {
      this.syncStage(this.ctx);
      this.renderBanner();
      return;
    }
    this.playPhysicsShot(next);
  }

  private playPhysicsShot(shot: QueuedShotAnim): void {
    this.shootingAnim = true;
    this.balls = clonePoolBalls(shot.startBalls);
    this.trails.clear();
    this.sparks = [];

    const cue = this.balls.find((b) => b.id === 0);
    if (cue) {
      const speed = 4.6 + Math.min(1, Math.max(0.08, shot.power)) * 18.4;
      cue.vx = Math.cos(shot.angle) * speed;
      cue.vy = Math.sin(shot.angle) * speed;
    }

    let stepCount = 0;
    const tick = () => {
      const res = stepPoolBalls(this.balls);
      stepCount += 1;

      if (res.ballClacks > 0 && stepCount < 160) {
        this.ctx.playSfx('click');
      }
      for (const p of res.newlyPocketed) {
        const pocket = POOL_POCKETS[p.pocketIndex];
        if (pocket) {
          this.ctx.playSfx(p.ballId === 0 ? 'loss' : 'coin');
          this.pocketFlash = {
            x: pocket.x,
            y: pocket.y,
            text: p.ballId === 0 ? 'FALTA!' : p.ballId === 8 ? '🎱 8!' : '+BOLA!',
            color: p.ballId === 0 ? '#FF3B30' : '#FFD13B',
            at: performance.now(),
          };
          for (let i = 0; i < 12; i++) {
            const ang = (i / 12) * Math.PI * 2;
            const spd = 40 + Math.random() * 65;
            this.sparks.push({
              x: pocket.x,
              y: pocket.y,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              size: 2.5,
              life: 1,
              color: p.ballId === 0 ? '#FF3B30' : '#FFD13B',
            });
          }
        }
      }

      for (const b of this.balls) {
        if (b.pocketed) continue;
        if (Math.hypot(b.vx, b.vy) > 0.6) {
          const arr = this.trails.get(b.id) ?? [];
          arr.push({ x: b.x, y: b.y });
          if (arr.length > 7) arr.shift();
          this.trails.set(b.id, arr);
        }
      }

      this.drawTable();

      if (res.moving && stepCount < 420) {
        this.scheduleRaf(tick);
      } else {
        this.balls = clonePoolBalls(shot.endBalls);
        this.trails.clear();
        this.shootingAnim = false;
        this.drawTable();

        if (shot.isLocal) {
          this.startChalkRitual();
        } else {
          this.drainShotQueue();
        }
      }
    };

    this.scheduleRaf(tick);
  }

  private startChalkRitual(): void {
    this.chalkingAnim = true;
    this.chalkStartAt = performance.now();
    this.chalkParticles = [];
    this.stageWrap?.setAttribute('data-pool-chalking', 'true');
    this.ctx.playSfx('chalk');
    this.renderControls(
      this.getDuel(),
      getPlayerEntry<{ stage?: string; bet?: number; multiplier?: number }>(this.ctx, 'sinuca-boteco'),
    );

    const durationMs = 1150;
    const stepChalk = (now: number) => {
      const progress = Math.min(1, (now - this.chalkStartAt) / durationMs);
      if (Math.random() < 0.72) {
        this.chalkParticles.push({
          x: POOL_TABLE_W * 0.5 + (Math.random() - 0.5) * 14,
          y: POOL_TABLE_H * 0.5 + (Math.random() - 0.5) * 12,
          vx: (Math.random() - 0.5) * 2.2,
          vy: -0.6 - Math.random() * 1.4,
          size: 2 + Math.random() * 3,
          alpha: 0.9,
        });
      }
      for (const p of this.chalkParticles) {
        p.x += p.vx;
        p.y += p.vy;
        p.alpha -= 0.032;
      }
      this.chalkParticles = this.chalkParticles.filter((p) => p.alpha > 0);
      this.drawTable();
      this.drawChalkOverlay(progress);

      if (progress < 1) {
        this.scheduleRaf(stepChalk);
      } else {
        this.chalkingAnim = false;
        this.chalkParticles = [];
        this.stageWrap?.setAttribute('data-pool-chalking', 'false');
        this.drainShotQueue();
      }
    };

    this.scheduleRaf(stepChalk);
  }

  private getStaticLayer(): HTMLCanvasElement {
    if (this.staticLayer) return this.staticLayer;
    const off = document.createElement('canvas');
    off.width = POOL_TABLE_W;
    off.height = POOL_TABLE_H;
    const c = off.getContext('2d')!;

    // Mahogany rail
    c.fillStyle = '#4A1828';
    c.beginPath();
    c.roundRect(0, 0, POOL_TABLE_W, POOL_TABLE_H, 18);
    c.fill();
    c.strokeStyle = '#FFD13B';
    c.lineWidth = 3;
    c.stroke();

    // Emerald felt
    const feltGrad = c.createRadialGradient(
      POOL_TABLE_W / 2,
      POOL_TABLE_H / 2,
      30,
      POOL_TABLE_W / 2,
      POOL_TABLE_H / 2,
      POOL_TABLE_W * 0.6,
    );
    feltGrad.addColorStop(0, '#1B9A4A');
    feltGrad.addColorStop(1, '#116330');
    c.fillStyle = feltGrad;
    c.beginPath();
    c.roundRect(POOL_RAIL, POOL_RAIL, POOL_TABLE_W - POOL_RAIL * 2, POOL_TABLE_H - POOL_RAIL * 2, 8);
    c.fill();

    // Baulk line & break spot
    c.strokeStyle = 'rgba(255, 248, 231, 0.2)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(175, POOL_RAIL + 4);
    c.lineTo(175, POOL_TABLE_H - POOL_RAIL - 4);
    c.stroke();

    // Diamond sights along rail
    c.fillStyle = '#FFD13B';
    for (let i = 1; i <= 5; i++) {
      const dx = (POOL_TABLE_W / 6) * i;
      c.beginPath();
      c.arc(dx, POOL_RAIL * 0.5, 2.6, 0, Math.PI * 2);
      c.arc(dx, POOL_TABLE_H - POOL_RAIL * 0.5, 2.6, 0, Math.PI * 2);
      c.fill();
    }

    // 6 Leather Drop Pockets
    for (const p of POOL_POCKETS) {
      c.fillStyle = '#090312';
      c.beginPath();
      c.arc(p.x, p.y, POOL_POCKET_R, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#FFD13B';
      c.lineWidth = 2;
      c.stroke();
    }

    this.staticLayer = off;
    return off;
  }

  private drawTable(): void {
    const c = setupHiDpiCanvas(this.canvas, POOL_TABLE_W, POOL_TABLE_H);
    if (!c) return;

    c.clearRect(0, 0, POOL_TABLE_W, POOL_TABLE_H);
    c.drawImage(this.getStaticLayer(), 0, 0);

    // Ball motion trails
    for (const [id, pts] of this.trails.entries()) {
      const b = this.balls.find((ball) => ball.id === id);
      if (!b || pts.length === 0) continue;
      pts.forEach((pt, idx) => {
        c.globalAlpha = ((idx + 1) / pts.length) * 0.25;
        c.fillStyle = b.color;
        c.beginPath();
        c.arc(pt.x, pt.y, POOL_BALL_R * 0.72, 0, Math.PI * 2);
        c.fill();
      });
      c.globalAlpha = 1;
    }

    // Aiming guide & wooden cue when ready to shoot
    const cue = this.balls.find((b) => b.id === 0 && !b.pocketed);
    if (cue && this.canLocalShoot()) {
      const preview = computeAimPreview(this.balls, this.aimAngle);
      c.save();
      c.setLineDash([6, 6]);
      c.strokeStyle = 'rgba(255, 248, 231, 0.75)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(cue.x, cue.y);
      c.lineTo(preview.impactX, preview.impactY);
      c.stroke();
      c.setLineDash([]);

      // Ghost ball impact circle
      c.strokeStyle = preview.hitBallId !== null ? '#00F0FF' : 'rgba(255, 248, 231, 0.55)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(preview.impactX, preview.impactY, POOL_BALL_R, 0, Math.PI * 2);
      c.stroke();

      if (preview.hitBallId !== null) {
        // Object ball predicted direction
        c.strokeStyle = '#00F0FF';
        c.lineWidth = 2.4;
        c.beginPath();
        c.moveTo(preview.impactX + preview.targetDirX * POOL_BALL_R * 2, preview.impactY + preview.targetDirY * POOL_BALL_R * 2);
        c.lineTo(
          preview.impactX + preview.targetDirX * (POOL_BALL_R * 2 + 52),
          preview.impactY + preview.targetDirY * (POOL_BALL_R * 2 + 52),
        );
        c.stroke();
      }

      // Cue stick behind cue ball
      const pull = this.cueStrikeOffset > 0 ? this.cueStrikeOffset : 10 + this.power * 20;
      const tipDist = POOL_BALL_R + 6 + pull;
      const buttDist = tipDist + 130;
      const cos = Math.cos(this.aimAngle);
      const sin = Math.sin(this.aimAngle);

      c.lineCap = 'round';
      c.strokeStyle = '#0B0516';
      c.lineWidth = 8.5;
      c.beginPath();
      c.moveTo(cue.x - cos * tipDist, cue.y - sin * tipDist);
      c.lineTo(cue.x - cos * buttDist, cue.y - sin * buttDist);
      c.stroke();

      c.strokeStyle = '#F59E0B';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(cue.x - cos * tipDist, cue.y - sin * tipDist);
      c.lineTo(cue.x - cos * buttDist, cue.y - sin * buttDist);
      c.stroke();

      c.strokeStyle = '#00F0FF';
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(cue.x - cos * tipDist, cue.y - sin * tipDist);
      c.lineTo(cue.x - cos * (tipDist + 6), cue.y - sin * (tipDist + 6));
      c.stroke();
      c.restore();
    }

    // Draw active balls with glossy 3D shading
    for (const b of this.balls) {
      if (b.pocketed) continue;

      c.fillStyle = 'rgba(0,0,0,0.34)';
      c.beginPath();
      c.ellipse(b.x + 2, b.y + 3, POOL_BALL_R, POOL_BALL_R * 0.9, 0, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = b.stripe ? '#FFF8E7' : b.color;
      c.beginPath();
      c.arc(b.x, b.y, POOL_BALL_R, 0, Math.PI * 2);
      c.fill();

      if (b.stripe) {
        c.save();
        c.beginPath();
        c.arc(b.x, b.y, POOL_BALL_R, 0, Math.PI * 2);
        c.clip();
        c.fillStyle = b.color;
        c.fillRect(b.x - POOL_BALL_R, b.y - POOL_BALL_R * 0.45, POOL_BALL_R * 2, POOL_BALL_R * 0.9);
        c.restore();
      }

      if (b.id > 0) {
        c.fillStyle = '#FFF8E7';
        c.beginPath();
        c.arc(b.x, b.y, 4.8, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#0B0516';
        c.font = '800 7.5px "JetBrains Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(String(b.id), b.x, b.y + 0.5);
      }

      // Glossy specular shine
      c.fillStyle = 'rgba(255,255,255,0.45)';
      c.beginPath();
      c.arc(b.x - 3.6, b.y - 3.6, 3.1, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = '#0B0516';
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(b.x, b.y, POOL_BALL_R, 0, Math.PI * 2);
      c.stroke();
    }

    // Sparks
    for (const sp of this.sparks) {
      sp.x += sp.vx * 0.016;
      sp.y += sp.vy * 0.016;
      sp.life -= 0.05;
      if (sp.life <= 0) continue;
      c.globalAlpha = sp.life;
      c.fillStyle = sp.color;
      c.beginPath();
      c.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      c.fill();
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    c.globalAlpha = 1;

    // Pocket flash banner
    if (this.pocketFlash && performance.now() - this.pocketFlash.at < 950) {
      const age = (performance.now() - this.pocketFlash.at) / 950;
      c.globalAlpha = 1 - age;
      c.fillStyle = this.pocketFlash.color;
      c.font = '900 13px "Bungee", sans-serif';
      c.textAlign = 'center';
      c.fillText(this.pocketFlash.text, this.pocketFlash.x, this.pocketFlash.y - 16 - age * 18);
      c.globalAlpha = 1;
    }
  }

  private drawChalkOverlay(progress: number): void {
    const c = setupHiDpiCanvas(this.canvas, POOL_TABLE_W, POOL_TABLE_H);
    if (!c) return;
    const vw = 250;
    const vh = 128;
    const vx = POOL_TABLE_W / 2 - vw / 2;
    const vy = POOL_TABLE_H / 2 - vh / 2;

    c.fillStyle = 'rgba(11, 5, 22, 0.9)';
    c.beginPath();
    c.roundRect(vx, vy, vw, vh, 14);
    c.fill();
    c.strokeStyle = '#00F0FF';
    c.lineWidth = 3;
    c.stroke();

    c.fillStyle = '#00F0FF';
    c.font = '800 11px "Bungee", sans-serif';
    c.textAlign = 'center';
    c.fillText('🟦 PASSANDO GIZ NO TACO...', POOL_TABLE_W / 2, vy + 24);

    const tipX = POOL_TABLE_W * 0.52;
    const tipY = POOL_TABLE_H * 0.56;
    const scrub = Math.sin(progress * Math.PI * 10);

    c.lineCap = 'butt';
    c.strokeStyle = '#F59E0B';
    c.lineWidth = 12;
    c.beginPath();
    c.moveTo(vx + 36, vy + vh - 22);
    c.lineTo(tipX - 8, tipY + 6);
    c.stroke();

    c.strokeStyle = '#0EA5E9';
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(tipX - 8, tipY + 6);
    c.lineTo(tipX, tipY);
    c.stroke();

    c.save();
    c.translate(tipX + 6 + scrub * 10, tipY - 12 - scrub * 6);
    c.rotate(-0.5 + scrub * 0.14);
    c.fillStyle = '#0284C7';
    c.beginPath();
    c.roundRect(-15, -15, 30, 30, 5);
    c.fill();
    c.strokeStyle = '#00F0FF';
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#FFF8E7';
    c.font = '800 7.5px "JetBrains Mono", monospace';
    c.textAlign = 'center';
    c.fillText('GIZ', 0, -1);
    c.fillText('AZUL', 0, 8);
    c.restore();

    for (const p of this.chalkParticles) {
      c.fillStyle = `rgba(56, 189, 248, ${p.alpha.toFixed(2)})`;
      c.beginPath();
      c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      c.fill();
    }

    c.fillStyle = 'rgba(255,255,255,0.16)';
    c.fillRect(vx + 24, vy + vh - 16, vw - 48, 5);
    c.fillStyle = '#00F0FF';
    c.fillRect(vx + 24, vy + vh - 16, (vw - 48) * progress, 5);
  }
}
