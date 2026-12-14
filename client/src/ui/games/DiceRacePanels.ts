import {
  BaseGamePanel,
  esc,
  formatChips,
  getGameState,
  getPlayerEntry,
  renderDiceHtml,
  setupHiDpiCanvas,
} from './shared';
import type { ExtraGamePanelContext } from './types';

/* ============================================================================
   4. DADO ZOEIRO (dado-zoeiro)
   ============================================================================ */
type DadoPick = 'par' | 'impar' | 'maior' | 'menor';

const DADO_PICKS: readonly { id: DadoPick; label: string; hint: string }[] = [
  { id: 'par', label: 'Par', hint: '2, 4, 6' },
  { id: 'impar', label: 'Ímpar', hint: '1, 3, 5' },
  { id: 'maior', label: 'Maior', hint: '4, 5, 6' },
  { id: 'menor', label: 'Menor', hint: '1, 2, 3' },
];

export class DadoZoeiroPanel extends BaseGamePanel {
  private selectedPick: DadoPick = 'par';
  private rolling = false;
  private stageBox!: HTMLElement;

  constructor() {
    super('dado-zoeiro');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-dz-box></div>`;
    this.stageBox = stageEl.querySelector('[data-dz-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;
    const entry = getPlayerEntry<{
      die?: number;
      pick?: DadoPick;
      canReroll?: boolean;
      rerollCost?: number;
    }>(ctx, 'dado-zoeiro');

    const details = (this.localResult?.details ?? getGameState(ctx, 'dado-zoeiro')?.lastResult?.details ?? {}) as {
      die?: number;
      canReroll?: boolean;
      rerollCost?: number;
    };

    const die = typeof details.die === 'number' ? details.die : entry?.die ?? null;
    const canReroll = Boolean(entry?.canReroll ?? details.canReroll) && !this.rolling;
    const rerollCost = Number(entry?.rerollCost ?? details.rerollCost ?? 0);
    const bet = this.resolveBetAmount();
    const canRoll = this.canAffordBet() && !this.rolling;

    const pickButtons = DADO_PICKS.map((p) => {
      const active = this.selectedPick === p.id ? 'active-gold' : '';
      return `
        <button type="button" class="eg-pill-btn ${active}" data-dz-pick="${p.id}" ${this.rolling ? 'disabled' : ''}>
          <span>${esc(p.label)} (1.9x)</span>
          <span style="font-size:0.68rem;opacity:0.8;">${esc(p.hint)}</span>
        </button>
      `;
    }).join('');

    this.stageBox.innerHTML = `
      <div class="eg-dice-stage">
        ${renderDiceHtml(die, { size: 68, rolling: this.rolling })}
        <div style="display:flex;flex-direction:column;gap:4px;">
          <span style="font-size:0.75rem;color:var(--cream-muted);font-weight:700;">Resultado do Dado</span>
          <span class="mono-num" style="font-size:1.35rem;color:var(--gold);">
            ${this.rolling ? '...' : die ? `#${die}` : 'Pronto'}
          </span>
        </div>
      </div>
      <div class="eg-grid-4">${pickButtons}</div>
      <div class="eg-row">
        <button type="button" class="btn btn-primary btn-lg" style="flex:1;" data-dz-roll data-eg-primary ${canRoll ? '' : 'disabled'}>
          ${this.rolling ? '🎲 ROLANDO...' : `🎲 ROLAR DADO (${formatChips(bet)})`}
        </button>
        ${
          canReroll
            ? `<button type="button" class="btn btn-cyan" data-dz-reroll ${ctx.localPlayer.chips >= rerollCost && !this.pending ? '' : 'disabled'}>
                 🔄 Re-roll (${formatChips(rerollCost)})
               </button>`
            : ''
        }
      </div>
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dz-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.selectedPick = btn.dataset.dzPick as DadoPick;
        this.syncStage(this.ctx);
      });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-dz-roll]')?.addEventListener('click', () => {
      void this.triggerRoll('roll', bet);
    });
    this.stageBox.querySelector<HTMLButtonElement>('[data-dz-reroll]')?.addEventListener('click', () => {
      void this.triggerRoll('reroll', undefined);
    });
  }

  private async triggerRoll(action: 'roll' | 'reroll', amount?: number): Promise<void> {
    if (this.rolling) return;
    this.rolling = true;
    const res = await this.sendAction(action, {
      amount,
      data: action === 'roll' ? { pick: this.selectedPick } : undefined,
      sfx: 'dice',
      suppressResultSfx: true,
    });
    this.scheduleTimeout(() => {
      this.rolling = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 450);
  }
}

/* ============================================================================
   5. DADOS DE CALÇADA (dados-calcada)
   ============================================================================ */
export class DadosCalcadaPanel extends BaseGamePanel {
  private side: 'favor' | 'contra' = 'favor';
  private doubleSeca = false;
  private rolling = false;
  private stageBox!: HTMLElement;

  constructor() {
    super('dados-calcada');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-dc-box></div>`;
    this.stageBox = stageEl.querySelector('[data-dc-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;
    const details = (this.localResult?.details ?? getGameState(ctx, 'dados-calcada')?.lastResult?.details ?? {}) as {
      d1?: number;
      d2?: number;
      sum?: number;
    };

    const d1 = typeof details.d1 === 'number' ? details.d1 : null;
    const d2 = typeof details.d2 === 'number' ? details.d2 : null;
    const sum = typeof details.sum === 'number' ? details.sum : d1 && d2 ? d1 + d2 : null;
    const bet = this.resolveBetAmount();
    const canPlay = this.canAffordBet() && !this.rolling;

    this.stageBox.innerHTML = `
      <div class="eg-dice-stage">
        ${renderDiceHtml(d1, { size: 58, rolling: this.rolling })}
        ${renderDiceHtml(d2, { size: 58, rolling: this.rolling, accent: '#00F0FF' })}
        <div style="display:flex;flex-direction:column;gap:2px;margin-left:4px;">
          <span style="font-size:0.72rem;color:var(--cream-muted);font-weight:700;">SOMA</span>
          <span class="mono-num" style="font-size:1.45rem;color:var(--gold);">
            ${this.rolling ? '...' : sum ?? '—'}
          </span>
        </div>
      </div>

      <div class="eg-grid-2">
        <button type="button" class="eg-pill-btn ${this.side === 'favor' ? 'active' : ''}" data-dc-side="favor" ${this.rolling ? 'disabled' : ''}>
          <span>👍 A FAVOR (Atirador)</span>
          <span style="font-size:0.68rem;opacity:0.85;">7 ou 11 ganha na hora</span>
        </button>
        <button type="button" class="eg-pill-btn ${this.side === 'contra' ? 'active-magenta' : ''}" data-dc-side="contra" ${this.rolling ? 'disabled' : ''}>
          <span>👎 CONTRA (Secando)</span>
          <span style="font-size:0.68rem;opacity:0.85;">2, 3 ou 12 seca a mesa</span>
        </button>
      </div>

      <button type="button" class="eg-pill-btn ${this.doubleSeca ? 'active-gold' : ''}" data-dc-seca ${this.rolling ? 'disabled' : ''}>
        <span>${this.doubleSeca ? '🔥 DOBRAR A SECA: ATIVADO (2x Risco/Prêmio)' : '⚡ Ativar "Dobrar a Seca" (Opcional)'}</span>
      </button>

      <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-dc-roll data-eg-primary ${canPlay ? '' : 'disabled'}>
        ${this.rolling ? '🎲 DADOS NA CALÇADA...' : `🎲 JOGAR NA CALÇADA (${formatChips(bet)})`}
      </button>
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dc-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.side = btn.dataset.dcSide as 'favor' | 'contra';
        this.syncStage(this.ctx);
      });
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-dc-seca]')?.addEventListener('click', () => {
      ctx.playSfx('click');
      this.doubleSeca = !this.doubleSeca;
      this.syncStage(this.ctx);
    });

    this.stageBox.querySelector<HTMLButtonElement>('[data-dc-roll]')?.addEventListener('click', () => {
      void this.handleRoll(bet);
    });
  }

  private async handleRoll(bet: number): Promise<void> {
    if (this.rolling || bet <= 0) return;
    this.rolling = true;
    const res = await this.sendAction('roll', {
      amount: bet,
      data: { side: this.side, doubleSeca: this.doubleSeca },
      sfx: 'dice',
      suppressResultSfx: true,
    });
    this.scheduleTimeout(() => {
      this.rolling = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 450);
  }
}

/* ============================================================================
   6. DADO MENTIROSO / PERUDO (dado-mentiroso)
   ============================================================================ */
interface PvpPerudoSeatView {
  playerId: string;
  playerName: string;
  antePaid: number;
  diceCount?: number;
  eliminated?: boolean;
  lastRevealedDice?: number[];
}

interface PvpPerudoStateView {
  id: string;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpPerudoSeatView[];
  turnPlayerId: string | null;
  lastBidderId?: string | null;
  bid?: { count: number; face: number } | null;
  totalDice?: number;
  lastReveal?: {
    bid: { count: number; face: number };
    actualCount: number;
    callerName: string;
    bidderName: string;
    loserName: string;
  } | null;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
}

export class DadoMentirosoPanel extends BaseGamePanel {
  private bidCount = 2;
  private bidFace = 4;
  private stageBox!: HTMLElement;
  private playMode: 'pvp' | 'solo' = 'pvp';

  constructor() {
    super('dado-mentiroso');
  }

  private getPvp(ctx = this.ctx): PvpPerudoStateView | null {
    const raw = getGameState(ctx, 'dado-mentiroso')?.meta?.pvp;
    if (!raw || typeof raw !== 'object') return null;
    return raw as PvpPerudoStateView;
  }

  protected showChipBar(): boolean {
    const pvp = this.getPvp();
    if (this.playMode === 'pvp') {
      return !pvp || pvp.status === 'finished';
    }
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'dado-mentiroso');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-dm-box></div>`;
    this.stageBox = stageEl.querySelector('[data-dm-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const pvp = this.getPvp(ctx);
    const localId = ctx.localPlayer.id;
    if (pvp && (pvp.status === 'waiting' || pvp.status === 'active') && pvp.seats.some((s) => s.playerId === localId)) {
      this.playMode = 'pvp';
    }

    const modeTabs = `
      <div class="pvp-mode-tabs">
        <button type="button" class="eg-pill-btn ${this.playMode === 'pvp' ? 'active-gold' : ''}" data-dm-mode="pvp">
          🎲 Mesa PvP (até 4)${pvp && pvp.status !== 'finished' ? ` · ${pvp.seats.length}/4` : ''}
        </button>
        <button type="button" class="eg-pill-btn ${this.playMode === 'solo' ? 'active-gold' : ''}" data-dm-mode="solo">
          🎰 Solo vs Dono
        </button>
      </div>
    `;

    if (this.playMode === 'pvp') {
      this.renderPvpStage(ctx, pvp, modeTabs);
      this.bindModeTabs();
      return;
    }

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      playerDice?: number[];
      donoDiceCount?: number;
      bid?: { count: number; face: number };
    }>(ctx, 'dado-mentiroso');

    const details = (this.localResult?.details ?? getGameState(ctx, 'dado-mentiroso')?.lastResult?.details ?? {}) as {
      playerDice?: number[];
      donoDice?: number[];
      bid?: { count: number; face: number };
      actualCount?: number;
    };

    const isPlaying = entry?.stage === 'playing';

    if (isPlaying && entry) {
      const currentBid = entry.bid ?? { count: 1, face: 2 };
      const minNext = this.clampBidAbove(currentBid.count, currentBid.face);
      if (
        this.bidCount < currentBid.count ||
        (this.bidCount === currentBid.count && this.bidFace <= currentBid.face)
      ) {
        this.bidCount = minNext.count;
        this.bidFace = minNext.face;
      }
      const myDice = Array.isArray(entry.playerDice) ? entry.playerDice : [];
      const donoCount = entry.donoDiceCount ?? 3;

      const myDiceHtml = myDice.map((v) => renderDiceHtml(v, { size: 46 })).join('');
      const donoHiddenHtml = Array.from({ length: donoCount }, () =>
        renderDiceHtml(null, { size: 42, hidden: true }),
      ).join('');

      const faceButtons = [1, 2, 3, 4, 5, 6]
        .map((f) => {
          const active = this.bidFace === f ? 'active-gold' : '';
          return `<button type="button" class="eg-pill-btn ${active}" data-dm-face="${f}">🎲 ${f}</button>`;
        })
        .join('');

      const validBid =
        this.bidCount > currentBid.count ||
        (this.bidCount === currentBid.count && this.bidFace > currentBid.face);

      this.stageBox.innerHTML = `
        <div class="eg-row">
          <span class="badge badge-gold">Pote: ${formatChips(Number(entry.bet ?? 0))}</span>
          <span class="badge badge-magenta">Lance na Mesa: ${currentBid.count}× Dado ${currentBid.face}</span>
        </div>

        <div class="eg-box" style="padding:8px;">
          <span class="field-label" style="margin:0;">Seu Copo (3 Dados Secretos)</span>
          <div style="display:flex;gap:8px;justify-content:center;">${myDiceHtml}</div>
        </div>

        <div class="eg-box" style="padding:8px;">
          <span class="field-label" style="margin:0;">Copo do Dono (${donoCount} Dados Ocultos)</span>
          <div style="display:flex;gap:8px;justify-content:center;">${donoHiddenHtml}</div>
        </div>

        <div class="eg-box" style="padding:8px;">
          <div class="eg-row">
            <span class="field-label" style="margin:0;">Seu Novo Lance (mín. ${minNext.count}×${minNext.face})</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <button type="button" class="btn btn-sm btn-ghost" data-dm-cnt="-1">−</button>
              <span class="mono-num" style="font-size:1.05rem;min-width:34px;text-align:center;">${this.bidCount}×</span>
              <button type="button" class="btn btn-sm btn-ghost" data-dm-cnt="1">+</button>
            </div>
          </div>
          <div class="eg-grid-3" style="grid-template-columns:repeat(6,1fr);">${faceButtons}</div>
        </div>

        <div class="eg-grid-2">
          <button type="button" class="btn btn-cyan" data-dm-raise ${validBid && !this.pending ? '' : 'disabled'}>
            📈 Subir (${this.bidCount}×${this.bidFace})
          </button>
          <button type="button" class="btn btn-red" data-dm-bluff ${this.pending ? 'disabled' : ''}>
            🤥 É MENTIRA!
          </button>
        </div>
      `;

      this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dm-cnt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.playSfx('click');
          const delta = Number(btn.dataset.dmCnt);
          this.bidCount = Math.max(1, Math.min(6, this.bidCount + delta));
          this.syncStage(this.ctx);
        });
      });

      this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dm-face]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.playSfx('click');
          this.bidFace = Number(btn.dataset.dmFace);
          this.syncStage(this.ctx);
        });
      });

      this.stageBox.querySelector<HTMLButtonElement>('[data-dm-raise]')?.addEventListener('click', () => {
        void this.sendAction('raise', {
          data: { count: this.bidCount, face: this.bidFace },
          sfx: 'dice',
        });
      });

      this.stageBox.querySelector<HTMLButtonElement>('[data-dm-bluff]')?.addEventListener('click', () => {
        void this.sendAction('call_bluff', { sfx: 'allin' });
      });
      return;
    }

    // Idle / Reveal previous hand
    const prevPlayer = Array.isArray(details.playerDice) ? details.playerDice : [];
    const prevDono = Array.isArray(details.donoDice) ? details.donoDice : [];
    const revealHtml =
      prevPlayer.length > 0 && prevDono.length > 0
        ? `
          <div class="eg-box" style="padding:8px;">
            <div class="eg-row">
              <span style="font-size:0.74rem;font-weight:800;color:var(--neon-cyan);">Última Revelação:</span>
              <span class="badge badge-gold">Total real: ${esc(details.actualCount ?? '?')}</span>
            </div>
            <div class="eg-row" style="justify-content:space-around;">
              <div style="display:flex;gap:4px;">${prevPlayer.map((d) => renderDiceHtml(d, { size: 34 })).join('')}</div>
              <span style="font-weight:800;color:var(--cream-muted);">vs</span>
              <div style="display:flex;gap:4px;">${prevDono.map((d) => renderDiceHtml(d, { size: 34, accent: '#FFD13B' })).join('')}</div>
            </div>
          </div>
        `
        : `
          <div class="eg-dice-stage">
            ${renderDiceHtml(null, { size: 46, hidden: true })}
            ${renderDiceHtml(null, { size: 46, hidden: true })}
            ${renderDiceHtml(null, { size: 46, hidden: true })}
          </div>
        `;

    const bet = this.resolveBetAmount();
    const canStart = this.canAffordBet();

    this.stageBox.innerHTML = `
      ${modeTabs}
      ${revealHtml}
      <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-dm-start data-eg-primary ${canStart ? '' : 'disabled'}>
        🎲 ABRIR COPO DO PERUDO (${formatChips(bet)})
      </button>
    `;

    this.bindModeTabs();
    this.stageBox.querySelector<HTMLButtonElement>('[data-dm-start]')?.addEventListener('click', async () => {
      const res = await this.sendAction('start', { amount: bet, sfx: 'dice', suppressResultSfx: true });
      if (res.ok) {
        const nextEntry = getPlayerEntry<{ bid?: { count: number; face: number } }>(this.ctx, 'dado-mentiroso');
        const bid = nextEntry?.bid ?? { count: 1, face: 2 };
        const clamped = this.clampBidAbove(bid.count, bid.face);
        this.bidCount = clamped.count;
        this.bidFace = clamped.face;
        this.syncStage(this.ctx);
      }
    });
  }

  private bindModeTabs(): void {
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dm-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.playMode = btn.dataset.dmMode as 'pvp' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderPvpStage(ctx: ExtraGamePanelContext, pvp: PvpPerudoStateView | null, modeTabs: string): void {
    const localId = ctx.localPlayer.id;
    const bet = this.resolveBetAmount();
    const mySeat = pvp?.seats.find((s) => s.playerId === localId);
    const priv =
      ctx.pvpPrivate?.gameId === 'dado-mentiroso' && pvp && ctx.pvpPrivate.matchId === pvp.id
        ? ctx.pvpPrivate
        : null;

    if (!pvp || pvp.status === 'finished') {
      const seatsHtml = pvp
        ? pvp.seats
            .map((s) => {
              const isWin = pvp.winnerId === s.playerId;
              return `
                <div class="pvp-seat-card ${isWin ? 'is-winner' : s.eliminated ? 'is-out' : ''}">
                  <div class="eg-row">
                    <strong>${esc(s.playerName)}</strong>
                    <span class="badge ${isWin ? 'badge-gold' : 'badge-red'}">${isWin ? '🏆 CAMPEÃO' : 'Sem Dados'}</span>
                  </div>
                </div>
              `;
            })
            .join('')
        : '';

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold">Perudo PvP (2–4 jogadores)</span>
          <span class="badge badge-cyan">3 dados por copo · 1 = Curinga</span>
        </div>
        ${pvp ? `<div style="font-size:0.82rem;font-weight:800;color:var(--gold);">${esc(pvp.headline)}</div>` : ''}
        ${seatsHtml ? `<div class="pvp-seats-grid">${seatsHtml}</div>` : ''}
        <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-dm-pvp-create ${this.canAffordBet() ? '' : 'disabled'}>
          🎲 ABRIR MESA PERUDO PvP (${formatChips(bet)} entrada)
        </button>
      `;
      this.stageBox.querySelector('[data-dm-pvp-create]')?.addEventListener('click', () => {
        void this.sendAction('pvp_create', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    const seatsHtml = pvp.seats
      .map((s) => {
        const isTurn = pvp.status === 'active' && pvp.turnPlayerId === s.playerId;
        const diceIcons = '🎲'.repeat(Math.max(0, s.diceCount ?? 0));
        return `
          <div class="pvp-seat-card ${isTurn ? 'is-turn' : ''} ${s.eliminated ? 'is-out' : ''}">
            <div class="eg-row">
              <strong>${esc(s.playerName)}${s.playerId === localId ? ' (Você)' : ''}</strong>
              <span class="badge ${s.eliminated ? 'badge-red' : isTurn ? 'badge-gold' : 'badge-dark'}">
                ${s.eliminated ? 'Eliminado' : isTurn ? 'Sua Vez' : `${s.diceCount ?? 3} dados`}
              </span>
            </div>
            <div style="font-size:0.76rem;color:var(--cream-muted);">${s.eliminated ? 'Fora do pote' : diceIcons}</div>
          </div>
        `;
      })
      .join('');

    if (pvp.status === 'waiting') {
      const isHost = pvp.hostId === localId;
      const canStart = isHost && pvp.seats.length >= 2 && pvp.seats.length <= 4;
      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-cyan">Aguardando (${pvp.seats.length}/${pvp.maxPlayers})</span>
          <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · Entrada: ${formatChips(pvp.ante)}</span>
        </div>
        <div class="pvp-seats-grid">${seatsHtml}</div>
        <div class="eg-grid-2">
          ${
            !mySeat
              ? `<button type="button" class="btn btn-green" data-dm-pvp-join ${pvp.seats.length >= 4 || ctx.localPlayer.chips < pvp.ante ? 'disabled' : ''}>
                   🪑 Entrar (${formatChips(pvp.ante)})
                 </button>`
              : `<button type="button" class="btn btn-primary" data-dm-pvp-start ${canStart ? '' : 'disabled'}>
                   ${isHost ? (pvp.seats.length < 2 ? '⏳ Aguardando +1 jogador' : `🎲 Rolar Copos (${pvp.seats.length} jog.)`) : `⏳ Host: ${esc(pvp.hostName)}`}
                 </button>`
          }
          ${mySeat ? `<button type="button" class="btn btn-red" data-dm-pvp-leave>Sair & Reembolsar</button>` : '<span></span>'}
        </div>
      `;
      this.stageBox.querySelector('[data-dm-pvp-join]')?.addEventListener('click', () => {
        void this.sendAction('pvp_join', { sfx: 'coin', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-dm-pvp-start]')?.addEventListener('click', () => {
        void this.sendAction('pvp_start', { sfx: 'dice', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-dm-pvp-leave]')?.addEventListener('click', () => {
        void this.sendAction('pvp_leave', { sfx: 'click', suppressResultSfx: true });
      });
      return;
    }

    const totalDice = Math.max(1, pvp.totalDice ?? 6);
    const curBid = pvp.bid ?? null;
    const minNext = curBid ? this.clampBidAbove(curBid.count, curBid.face, totalDice) : { count: 1, face: 2 };
    if (curBid) {
      if (this.bidCount < curBid.count || (this.bidCount === curBid.count && this.bidFace <= curBid.face)) {
        this.bidCount = minNext.count;
        this.bidFace = minNext.face;
      }
    } else if (this.bidCount > totalDice || this.bidCount < 1) {
      this.bidCount = 1;
    }
    const isMyTurn = pvp.turnPlayerId === localId && !mySeat?.eliminated;
    const validBid =
      this.bidCount >= 1 &&
      this.bidCount <= totalDice &&
      (!curBid || this.bidCount > curBid.count || (this.bidCount === curBid.count && this.bidFace > curBid.face));
    const myDice = priv?.dice ?? [];
    const faceButtons = [1, 2, 3, 4, 5, 6]
      .map(
        (f) =>
          `<button type="button" class="eg-pill-btn ${this.bidFace === f ? 'active-gold' : ''}" data-dm-pvp-face="${f}">🎲 ${f}</button>`,
      )
      .join('');

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · ${totalDice} dados</span>
        <span class="badge badge-magenta">${curBid ? `Lance: ${curBid.count}× Dado ${curBid.face}` : 'Primeiro lance da rodada!'}</span>
      </div>
      ${pvp.lastReveal ? `<div style="font-size:0.75rem;color:var(--neon-cyan);">Última revelação: ${pvp.lastReveal.actualCount}× Dado ${pvp.lastReveal.bid.face} → ${esc(pvp.lastReveal.loserName)} perdeu 1 dado!</div>` : ''}
      <div class="pvp-seats-grid">${seatsHtml}</div>
      ${
        mySeat && !mySeat.eliminated
          ? `<div class="eg-box" style="padding:8px;">
               <span class="field-label" style="margin:0;">Seu Copo Secreto</span>
               <div style="display:flex;gap:8px;justify-content:center;">
                 ${myDice.length > 0 ? myDice.map((d) => renderDiceHtml(d, { size: 40 })).join('') : '<span style="font-size:0.78rem;color:var(--cream-muted);">Aguardando dados...</span>'}
               </div>
             </div>
             <div class="eg-box" style="padding:8px;">
               <div class="eg-row">
                 <span class="field-label" style="margin:0;">Seu Lance (máx ${totalDice})</span>
                 <div style="display:flex;align-items:center;gap:6px;">
                   <button type="button" class="btn btn-sm btn-ghost" data-dm-pvp-cnt="-1">−</button>
                   <span class="mono-num" style="font-size:1rem;min-width:30px;text-align:center;">${this.bidCount}×</span>
                   <button type="button" class="btn btn-sm btn-ghost" data-dm-pvp-cnt="1">+</button>
                 </div>
               </div>
               <div class="eg-grid-3" style="grid-template-columns:repeat(6,1fr);">${faceButtons}</div>
             </div>
             <div class="eg-grid-2">
               <button type="button" class="btn btn-cyan" data-dm-pvp-raise ${isMyTurn && validBid && !this.pending ? '' : 'disabled'}>
                 📈 Subir (${this.bidCount}×${this.bidFace})
               </button>
               <button type="button" class="btn btn-red" data-dm-pvp-bluff ${isMyTurn && curBid && !this.pending ? '' : 'disabled'}>
                 🚨 É MENTIRA!
               </button>
             </div>`
          : `<div class="badge badge-dark">${mySeat ? '💀 Você perdeu todos os dados! Assistindo...' : '👀 Assistindo a mesa PvP'}</div>`
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dm-pvp-cnt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        const delta = Number(btn.dataset.dmPvpCnt);
        this.bidCount = Math.max(1, Math.min(totalDice, this.bidCount + delta));
        this.syncStage(this.ctx);
      });
    });
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dm-pvp-face]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.bidFace = Number(btn.dataset.dmPvpFace);
        this.syncStage(this.ctx);
      });
    });
    this.stageBox.querySelector('[data-dm-pvp-raise]')?.addEventListener('click', () => {
      void this.sendAction('pvp_raise', {
        data: { count: this.bidCount, face: this.bidFace },
        sfx: 'dice',
      });
    });
    this.stageBox.querySelector('[data-dm-pvp-bluff]')?.addEventListener('click', () => {
      void this.sendAction('pvp_call_bluff', { sfx: 'allin' });
    });
  }

  private clampBidAbove(curCount: number, curFace: number, maxCount = 6): { count: number; face: number } {
    if (curFace < 6) {
      return { count: Math.min(maxCount, curCount), face: curFace + 1 };
    }
    return { count: Math.min(maxCount, curCount + 1), face: 1 };
  }
}

/* ============================================================================
   7. CORRIDA DOS CARAMELOS (corrida-caramelos)
   ============================================================================ */
interface CarameloDog {
  id: number;
  name: string;
  color: string;
  odds: string;
}

const CARAMELO_DOGS: readonly CarameloDog[] = [
  { id: 0, name: 'Fumaça', color: '#94A3B8', odds: '3.2x' },
  { id: 1, name: 'Biscoito', color: '#F59E0B', odds: '3.5x' },
  { id: 2, name: 'Turbo', color: '#00F0FF', odds: '3.8x' },
  { id: 3, name: 'Rei do Lixão', color: '#FF2E88', odds: '4.5x' },
];

interface RaceEvent {
  step: number;
  dog: number;
  kind: 'chinelo' | 'motoboy' | 'poca' | 'petisco' | 'sprint';
  line: string;
}

export class CorridaCaramelosPanel extends BaseGamePanel {
  private selectedDog = 0;
  private boost = false;
  private hazard = false;
  private racing = false;
  private canvas!: HTMLCanvasElement;
  private commentaryEl!: HTMLElement;
  private controlsBox!: HTMLElement;

  private animPositions = [0, 0, 0, 0];
  private raceFrames: number[][] = [];
  private raceEvents: RaceEvent[] = [];
  private shownEventIdx = 0;
  private raceStartAt = 0;
  private raceDurationMs = 3400;
  private raceWinner: number | null = null;
  private racePendingResult: { won: boolean } | null = null;

  constructor() {
    super('corrida-caramelos');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box">
        <div class="race-commentary-bar" data-race-commentary>🎙️ RÁDIO BOTECO FM: Caramelos posicionados na largada!</div>
        <div class="eg-canvas-box">
          <canvas class="eg-canvas" width="460" height="188" data-race-canvas></canvas>
        </div>
        <div data-race-controls></div>
      </div>
    `;
    this.canvas = stageEl.querySelector('[data-race-canvas]') as HTMLCanvasElement;
    this.commentaryEl = stageEl.querySelector('[data-race-commentary]') as HTMLElement;
    this.controlsBox = stageEl.querySelector('[data-race-controls]') as HTMLElement;
    this.canvas.style.cursor = 'pointer';
    this.canvas.addEventListener('click', (ev) => {
      if (this.racing) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.height <= 0) return;
      const lane = Math.min(3, Math.max(0, Math.floor(((ev.clientY - rect.top) / rect.height) * 4)));
      if (this.selectedDog !== lane) {
        this.selectedDog = lane;
        this.ctx.playSfx('click');
        this.drawTrack(this.animPositions, this.raceWinner);
        this.syncStage(this.ctx);
      }
    });
    this.drawTrack(this.animPositions, null);
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.controlsBox) return;

    const bet = this.resolveBetAmount();
    const canPlay = this.canAffordBet() && !this.racing;

    const dogButtons = CARAMELO_DOGS.map((dog) => {
      const active = this.selectedDog === dog.id ? 'active-gold' : '';
      return `
        <button type="button" class="eg-pill-btn ${active}" data-dog-pick="${dog.id}" ${this.racing ? 'disabled' : ''}>
          <span style="display:flex;align-items:center;gap:4px;">
            <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${dog.color};border:1px solid #0B0516;"></span>
            ${esc(dog.name)}
          </span>
          <span class="mono-num" style="font-size:0.68rem;opacity:0.85;">${dog.odds}</span>
        </button>
      `;
    }).join('');

    this.controlsBox.innerHTML = `
      <div class="eg-grid-2">${dogButtons}</div>
      <div class="eg-grid-2">
        <button type="button" class="eg-pill-btn ${this.boost ? 'active' : ''}" data-dog-boost ${this.racing ? 'disabled' : ''}>
          <span>🦴 Petisco Boost</span>
          <span style="font-size:0.66rem;opacity:0.85;">${this.boost ? 'ATIVO (+Velocidade)' : 'Buffar seu vira-lata'}</span>
        </button>
        <button type="button" class="eg-pill-btn ${this.hazard ? 'active-magenta' : ''}" data-dog-hazard ${this.racing ? 'disabled' : ''}>
          <span>💧 Poça d'Água</span>
          <span style="font-size:0.66rem;opacity:0.85;">${this.hazard ? 'ATIVA (Molhar rivais)' : 'Sabotar adversários'}</span>
        </button>
      </div>
      <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-dog-race ${canPlay ? '' : 'disabled'}>
        ${this.racing ? '🐕 VALENDO! SEGURA O CARAMELO!' : `🏁 LARGAR CORRIDA (${formatChips(bet)})`}
      </button>
    `;

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-dog-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.selectedDog = Number(btn.dataset.dogPick);
        this.drawTrack(this.animPositions, this.raceWinner);
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-dog-boost]')?.addEventListener('click', () => {
      ctx.playSfx('click');
      this.boost = !this.boost;
      this.syncStage(this.ctx);
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-dog-hazard]')?.addEventListener('click', () => {
      ctx.playSfx('click');
      this.hazard = !this.hazard;
      this.syncStage(this.ctx);
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-dog-race]')?.addEventListener('click', () => {
      void this.startRace(bet);
    });
  }

  private async startRace(bet: number): Promise<void> {
    if (this.racing || bet <= 0) return;
    this.racing = true;
    this.raceWinner = null;
    this.animPositions = [0, 0, 0, 0];
    this.drawTrack(this.animPositions, null);

    const res = await this.sendAction('race', {
      amount: bet,
      data: {
        dog: this.selectedDog,
        boost: this.boost,
        hazard: this.hazard,
      },
      sfx: 'dog',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.racing = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = res.result?.details ?? {};
    const frames = Array.isArray(details.frames) ? (details.frames as number[][]) : [];
    const events = Array.isArray(details.events) ? (details.events as RaceEvent[]) : [];
    const winner = typeof details.winner === 'number' ? details.winner : this.selectedDog;

    this.raceFrames = frames.length >= 2 ? frames : this.buildFallbackFrames(winner);
    this.raceEvents = [...events].sort((a, b) => a.step - b.step);
    this.shownEventIdx = 0;
    this.raceWinner = winner;
    this.racePendingResult = { won: Boolean(res.result?.won) };
    if (this.commentaryEl) {
      this.commentaryEl.textContent = '🎙️ AUTORIZADA A LARGADA! SEGURA OS CARAMELOS!';
    }
    this.raceStartAt = performance.now();
    this.tickRace(performance.now());
  }

  private buildFallbackFrames(winner: number): number[][] {
    const out: number[][] = [];
    for (let step = 0; step <= 20; step++) {
      const t = step / 20;
      out.push(
        [0, 1, 2, 3].map((i) => {
          const target = i === winner ? 100 : 72 + ((i * 7) % 20);
          return target * t;
        }),
      );
    }
    return out;
  }

  private tickRace(now: number): void {
    const elapsed = now - this.raceStartAt;
    const progress = Math.min(1, elapsed / this.raceDurationMs);
    const totalSegs = Math.max(1, this.raceFrames.length - 1);
    const floatIdx = progress * totalSegs;
    const idx0 = Math.min(totalSegs, Math.floor(floatIdx));
    const idx1 = Math.min(totalSegs, idx0 + 1);
    const frac = floatIdx - idx0;

    const f0 = this.raceFrames[idx0] ?? [0, 0, 0, 0];
    const f1 = this.raceFrames[idx1] ?? f0;

    let maxVal = 1;
    for (const frame of this.raceFrames) {
      for (const v of frame) {
        if (v > maxVal) maxVal = v;
      }
    }
    const normDiv = maxVal > 1.5 ? maxVal : 1;

    this.animPositions = [0, 1, 2, 3].map((i) => {
      const v = (f0[i] ?? 0) + ((f1[i] ?? 0) - (f0[i] ?? 0)) * frac;
      return Math.max(0, Math.min(1, v / normDiv));
    });

    while (this.shownEventIdx < this.raceEvents.length && idx0 >= this.raceEvents[this.shownEventIdx]!.step) {
      if (this.commentaryEl) {
        this.commentaryEl.textContent = this.raceEvents[this.shownEventIdx]!.line;
      }
      this.shownEventIdx += 1;
    }

    this.drawTrack(this.animPositions, progress >= 1 ? this.raceWinner : null, elapsed, idx0);

    if (progress < 1) {
      this.scheduleRaf((t) => this.tickRace(t));
    } else {
      this.racing = false;
      if (this.commentaryEl && this.raceWinner !== null) {
        const winDog = CARAMELO_DOGS[this.raceWinner]?.name ?? 'Caramelo';
        this.commentaryEl.textContent = `🏁 FIM DE CORRIDA! ${winDog.toUpperCase()} CRUZOU NA FRENTE!`;
      }
      if (this.racePendingResult) {
        this.ctx.playSfx(this.racePendingResult.won ? 'win' : 'loss');
        this.racePendingResult = null;
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }
  }

  private drawTrack(positions: number[], winner: number | null, elapsedMs = 0, currentStep = 0): void {
    const w = 460;
    const h = 188;
    const ctx2d = setupHiDpiCanvas(this.canvas, w, h);
    if (!ctx2d) return;

    ctx2d.clearRect(0, 0, w, h);

    // Vibrant turf/track gradient
    const grad = ctx2d.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#28164A');
    grad.addColorStop(1, '#140B24');
    ctx2d.fillStyle = grad;
    ctx2d.fillRect(0, 0, w, h);

    const laneH = h / 4;
    const startX = 32;
    const finishX = w - 36;
    const trackLen = finishX - startX;

    // Checkered finish line
    for (let y = 0; y < h; y += 8) {
      ctx2d.fillStyle = (y / 8) % 2 === 0 ? '#FFF8E7' : '#0B0516';
      ctx2d.fillRect(finishX, y, 6, 8);
      ctx2d.fillStyle = (y / 8) % 2 === 0 ? '#0B0516' : '#FFF8E7';
      ctx2d.fillRect(finishX + 6, y, 6, 8);
    }

    CARAMELO_DOGS.forEach((dog, idx) => {
      const yTop = idx * laneH;
      const yMid = yTop + laneH * 0.58;

      if (idx === this.selectedDog) {
        ctx2d.fillStyle = 'rgba(255, 209, 59, 0.11)';
        ctx2d.fillRect(0, yTop, w, laneH);
      }
      ctx2d.strokeStyle = 'rgba(255, 248, 231, 0.16)';
      ctx2d.setLineDash([8, 6]);
      ctx2d.beginPath();
      ctx2d.moveTo(0, yTop + laneH);
      ctx2d.lineTo(w, yTop + laneH);
      ctx2d.stroke();
      ctx2d.setLineDash([]);

      if (this.hazard && idx !== this.selectedDog) {
        ctx2d.fillStyle = 'rgba(0, 240, 255, 0.42)';
        ctx2d.beginPath();
        ctx2d.ellipse(startX + trackLen * (0.38 + idx * 0.12), yMid + 8, 14, 5, 0, 0, Math.PI * 2);
        ctx2d.fill();
      }

      ctx2d.fillStyle = idx === this.selectedDog ? '#FFD13B' : '#FFF8E7';
      ctx2d.font = 'bold 10.5px "Plus Jakarta Sans", sans-serif';
      ctx2d.fillText(`${idx + 1}. ${dog.name}`, 8, yTop + 14);

      const p = positions[idx] ?? 0;
      const stride = this.racing ? Math.sin(elapsedMs * 0.04 + idx * 1.4) : 0;
      const bob = stride * 2.4;
      const x = startX + p * trackLen;
      const y = yMid + bob;

      // Dust puffs behind paws when racing
      if (this.racing && p > 0.02) {
        ctx2d.fillStyle = this.boost && idx === this.selectedDog ? 'rgba(255, 209, 59, 0.55)' : 'rgba(255, 248, 231, 0.25)';
        ctx2d.beginPath();
        ctx2d.arc(x - 16, y + 6, 3.2, 0, Math.PI * 2);
        ctx2d.arc(x - 22, y + 4, 2.2, 0, Math.PI * 2);
        ctx2d.fill();
      }

      // Wagging tail
      const tailWag = Math.sin(elapsedMs * 0.05 + idx) * 4;
      ctx2d.strokeStyle = dog.color;
      ctx2d.lineWidth = 3;
      ctx2d.beginPath();
      ctx2d.moveTo(x - 9, y - 2);
      ctx2d.lineTo(x - 16, y - 8 + tailWag);
      ctx2d.stroke();

      // Animated running legs
      ctx2d.strokeStyle = dog.color;
      ctx2d.lineWidth = 2.6;
      ctx2d.beginPath();
      ctx2d.moveTo(x - 6, y + 3);
      ctx2d.lineTo(x - 8 - stride * 4, y + 10);
      ctx2d.moveTo(x + 5, y + 3);
      ctx2d.lineTo(x + 7 + stride * 4, y + 10);
      ctx2d.stroke();

      // Dog body
      ctx2d.fillStyle = dog.color;
      ctx2d.beginPath();
      ctx2d.roundRect(x - 10, y - 6, 19, 10, 4);
      ctx2d.fill();
      ctx2d.strokeStyle = '#0B0516';
      ctx2d.lineWidth = 1.5;
      ctx2d.stroke();

      // Head
      ctx2d.beginPath();
      ctx2d.arc(x + 10, y - 5, 6.2, 0, Math.PI * 2);
      ctx2d.fill();
      ctx2d.stroke();

      // Ear
      ctx2d.fillStyle = '#140B24';
      ctx2d.beginPath();
      ctx2d.ellipse(x + 7, y - 9, 2.6, 4.2, -0.3, 0, Math.PI * 2);
      ctx2d.fill();

      // Eye
      ctx2d.fillStyle = '#FFF8E7';
      ctx2d.fillRect(x + 11, y - 7, 2.6, 2.6);

      if (winner === idx) {
        ctx2d.fillStyle = '#FFD13B';
        ctx2d.font = 'bold 13px sans-serif';
        ctx2d.fillText('👑', x - 4, y - 14);
      }

      // Active street obstacles (chinelo voador, motoboy, poça, petisco)
      if (this.racing) {
        for (const ev of this.raceEvents) {
          if (ev.dog !== idx) continue;
          const dtStep = currentStep - ev.step;
          if (dtStep < 0 || dtStep > 5) continue;
          const icon =
            ev.kind === 'chinelo'
              ? '🩴'
              : ev.kind === 'motoboy'
                ? '🏍️'
                : ev.kind === 'poca'
                  ? '💦'
                  : ev.kind === 'petisco'
                    ? '🦴'
                    : '⚡';
          const ox = x + (ev.kind === 'motoboy' ? 28 - dtStep * 6 : 16);
          const oy = yMid - 8 + Math.sin(elapsedMs * 0.03) * 4;
          ctx2d.font = 'bold 15px sans-serif';
          ctx2d.fillText(icon, Math.min(w - 20, Math.max(12, ox)), oy);
        }
      }
    });
  }
}
