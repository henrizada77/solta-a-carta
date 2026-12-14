import { POKER_HAND_RANKINGS, type PokerHandTier } from '@cassino/shared';
import {
  BaseGamePanel,
  esc,
  formatChips,
  getGameState,
  getPlayerEntry,
  renderCardHtml,
} from './shared';
import type { ExtraGamePanelContext } from './types';

interface CardShape {
  suit?: string;
  rank?: string;
  hidden?: boolean;
}

/* ============================================================================
   8. TRUCO RELÂMPAGO (truco-relampago)
   ============================================================================ */
export class TrucoRelampagoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;

  constructor() {
    super('truco-relampago');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'truco-relampago');
    return entry?.stage !== 'dealt';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" style="background:rgba(22,163,74,0.16);border-color:var(--felt-green);" data-truco-box></div>`;
    this.stageBox = stageEl.querySelector('[data-truco-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      playerCard?: CardShape;
      trucoLevel?: number;
    }>(ctx, 'truco-relampago');

    const details = (this.localResult?.details ?? getGameState(ctx, 'truco-relampago')?.lastResult?.details ?? {}) as {
      playerCard?: CardShape;
      donoCard?: CardShape;
      trucoLevel?: number;
      outcome?: string;
    };

    const isDealt = entry?.stage === 'dealt';
    const playerCard = isDealt ? entry?.playerCard : details.playerCard;
    const donoCard = isDealt ? { hidden: true } : details.donoCard;
    const trucoLevel = Number(isDealt ? entry?.trucoLevel ?? 1 : details.trucoLevel ?? 1);
    const bet = this.resolveBetAmount();

    const stakesLabel =
      trucoLevel >= 3
        ? `SEIS! (${trucoLevel}x)`
        : trucoLevel >= 2
          ? `TRUCO! (${trucoLevel}x)`
          : 'Mão Normal (1x)';

    this.stageBox.innerHTML = `
      <div class="eg-row">
        <span class="badge badge-gold">Mesa de Plástico</span>
        <span class="badge ${trucoLevel > 1 ? 'badge-magenta' : 'badge-dark'}">${esc(stakesLabel)}</span>
      </div>

      <div class="eg-row" style="justify-content:space-around;padding:8px 0;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
          <span class="field-label" style="margin:0;">Sua Carta</span>
          ${renderCardHtml(playerCard ?? { hidden: true })}
        </div>
        <span class="display-font" style="color:var(--gold);font-size:1.2rem;">VS</span>
        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
          <span class="field-label" style="margin:0;">Carta do Dono</span>
          ${renderCardHtml(donoCard ?? { hidden: true })}
        </div>
      </div>

      ${
        isDealt
          ? `
            <div class="eg-row" style="font-size:0.78rem;color:var(--cream-muted);">
              <span>Aposta na mesa: <strong class="mono-num" style="color:var(--gold);">${formatChips(Number(entry?.bet ?? 0))}</strong></span>
            </div>
            <div class="eg-grid-3">
              <button type="button" class="btn btn-primary btn-sm" data-truco-act="truco" ${this.pending || trucoLevel >= 3 ? 'disabled' : ''}>
                📣 TRUCO!
              </button>
              <button type="button" class="btn btn-green btn-sm" data-truco-act="accept" data-eg-primary ${this.pending ? 'disabled' : ''}>
                🤝 ACEITAR
              </button>
              <button type="button" class="btn btn-red btn-sm" data-truco-act="fold" ${this.pending ? 'disabled' : ''}>
                🏃 CORRER
              </button>
            </div>
          `
          : `
            <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-truco-deal ${this.canAffordBet() ? '' : 'disabled'}>
              🃏 DAR AS CARTAS (${formatChips(bet)})
            </button>
          `
      }
    `;

    this.stageBox.querySelector<HTMLButtonElement>('[data-truco-deal]')?.addEventListener('click', () => {
      void this.sendAction('deal', { amount: bet, sfx: 'card', suppressResultSfx: true });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-truco-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.trucoAct!;
        void this.sendAction(act, { sfx: act === 'truco' ? 'allin' : 'card' });
      });
    });
  }
}

/* ============================================================================
   9. PÔQUER DE GALPÃO — TEXAS HOLD'EM + ABA DE SITUAÇÃO (poquer-galpao)
   ============================================================================ */
interface PvpPokerSeatView {
  playerId: string;
  playerName: string;
  antePaid: number;
  roundBet?: number;
  folded?: boolean;
  allIn?: boolean;
  acted?: boolean;
  revealedCards?: CardShape[];
  revealedRank?: string;
}

interface PvpPokerStateView {
  id: string;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpPokerSeatView[];
  turnPlayerId: string | null;
  winnerId: string | null;
  winnerIds?: string[];
  winnerName: string | null;
  headline: string;
  street?: 'flop' | 'turn' | 'river';
  communityCards?: CardShape[];
  currentBet?: number;
  raiseCount?: number;
}

function renderPokerSituationSidebar(
  activeTier: PokerHandTier | null,
  handLabel: string | null,
  handDetail: string | null,
  strengthPct: number,
  streetLabel?: string,
): string {
  const activeRank = activeTier
    ? POKER_HAND_RANKINGS.find((r) => r.tier === activeTier) ?? null
    : null;

  const statusBox = activeTier
    ? `
      <div class="poker-live-card">
        <div class="eg-row">
          <span class="badge badge-gold">${streetLabel ?? 'SUA SITUAÇÃO'}</span>
          <span class="mono-num" style="font-size:0.72rem;color:var(--neon-cyan);">${strengthPct}%</span>
        </div>
        <div style="font-size:1.05rem;font-weight:900;color:var(--gold);margin-top:4px;">
          ${activeRank?.emoji ?? '🃏'} ${esc(handLabel ?? activeRank?.name ?? 'Carta Alta')}
        </div>
        <div style="font-size:0.74rem;color:var(--cream);opacity:0.9;">
          ${esc(handDetail ?? '')}
        </div>
        <div class="poker-strength-bar"><span style="width:${Math.min(100, Math.max(6, strengthPct))}%;"></span></div>
      </div>
    `
    : `
      <div class="poker-live-card idle">
        <span class="badge badge-dark">SUA SITUAÇÃO AGORA</span>
        <div style="font-size:0.78rem;color:var(--cream-muted);margin-top:4px;">
          Receba suas cartas para ver sua mão ao vivo!
        </div>
      </div>
    `;

  const ladderHtml = POKER_HAND_RANKINGS.map((r, idx) => {
    const isHit = activeTier === r.tier;
    return `
      <div class="poker-rank-row ${isHit ? 'is-active' : ''}" title="${esc(r.desc)}">
        <span class="poker-rank-num">${idx + 1}.</span>
        <span class="poker-rank-name">${r.emoji} ${esc(r.name)}</span>
        <span class="poker-rank-ex mono-num">${isHit ? '◀ VOCÊ' : esc(r.example)}</span>
      </div>
    `;
  }).join('');

  return `
    <aside class="poker-hand-sidebar" aria-label="Situação da mão no Pôquer">
      ${statusBox}
      <div class="poker-rank-list">
        <div style="font-size:0.68rem;font-weight:900;letter-spacing:0.06em;color:var(--cream-muted);text-transform:uppercase;margin-bottom:3px;">
          Hierarquia do Pôquer
        </div>
        ${ladderHtml}
      </div>
    </aside>
  `;
}

function renderCommunityBoardHtml(cards: CardShape[], streetLabel: string): string {
  const slots = Array.from({ length: 5 }, (_, i) =>
    cards[i] ? renderCardHtml(cards[i]!) : renderCardHtml({ hidden: true }),
  ).join('');
  return `
    <div class="eg-box" style="padding:8px;background:rgba(11,5,22,0.5);">
      <div class="eg-row">
        <span class="field-label" style="margin:0;">Mesa Comunitária (5 Cartas)</span>
        <span class="badge badge-cyan">${esc(streetLabel)}</span>
      </div>
      <div class="cards-row" style="justify-content:center;">${slots}</div>
    </div>
  `;
}

export class PoquerGalpaoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;
  private playMode: 'pvp' | 'solo' = 'pvp';

  constructor() {
    super('poquer-galpao');
  }

  private getPvp(ctx = this.ctx): PvpPokerStateView | null {
    const raw = getGameState(ctx, 'poquer-galpao')?.meta?.pvp;
    if (!raw || typeof raw !== 'object') return null;
    return raw as PvpPokerStateView;
  }

  protected showChipBar(): boolean {
    const pvp = this.getPvp();
    if (this.playMode === 'pvp') {
      return !pvp || pvp.status === 'finished';
    }
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'poquer-galpao');
    return entry?.stage !== 'dealt';
  }

  protected buildStage(stageEl: HTMLElement): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) {
      dock.classList.add('table-dock--poker');
    }
    stageEl.innerHTML = `<div class="eg-box" style="background:rgba(22,163,74,0.16);border-color:var(--felt-green);" data-pg-box></div>`;
    this.stageBox = stageEl.querySelector('[data-pg-box]') as HTMLElement;
  }

  protected onCleanup(): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) {
      dock.classList.remove('table-dock--poker');
    }
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const pvp = this.getPvp(ctx);
    const localId = ctx.localPlayer.id;
    const myPvpSeat = pvp?.seats.find((s) => s.playerId === localId);
    if (pvp && (pvp.status === 'waiting' || pvp.status === 'active') && myPvpSeat) {
      this.playMode = 'pvp';
    }

    const modeTabs = `
      <div class="pvp-mode-tabs">
        <button type="button" class="eg-pill-btn ${this.playMode === 'pvp' ? 'active-gold' : ''}" data-pg-mode="pvp">
          👥 Mesa PvP (até 4)${pvp && pvp.status !== 'finished' ? ` · ${pvp.seats.length}/4` : ''}
        </button>
        <button type="button" class="eg-pill-btn ${this.playMode === 'solo' ? 'active-gold' : ''}" data-pg-mode="solo">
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
      playerCards?: CardShape[];
      communityCards?: CardShape[];
      playerRank?: string;
      handTier?: PokerHandTier;
      handDetail?: string;
      strengthPct?: number;
    }>(ctx, 'poquer-galpao');

    const details = (this.localResult?.details ?? getGameState(ctx, 'poquer-galpao')?.lastResult?.details ?? {}) as {
      playerCards?: CardShape[];
      donoCards?: CardShape[];
      communityCards?: CardShape[];
      playerRank?: string;
      handTier?: PokerHandTier;
      handDetail?: string;
      strengthPct?: number;
      donoRank?: string;
    };

    const isDealt = entry?.stage === 'dealt';
    const myCards = isDealt ? entry?.playerCards ?? [] : details.playerCards ?? [];
    const boardCards = isDealt ? entry?.communityCards ?? [] : details.communityCards ?? [];
    const donoCards = isDealt
      ? [{ hidden: true }, { hidden: true }]
      : details.donoCards ?? [{ hidden: true }, { hidden: true }];
    const activeTier = (isDealt ? entry?.handTier : details.handTier) ?? null;
    const myRank = isDealt ? entry?.playerRank : details.playerRank;
    const myDetail = isDealt ? entry?.handDetail : details.handDetail;
    const myPct = Number((isDealt ? entry?.strengthPct : details.strengthPct) ?? 0);
    const donoRank = isDealt ? '???' : details.donoRank;

    const bet = this.resolveBetAmount();
    const sidebarHtml = renderPokerSituationSidebar(
      myCards.length > 0 ? activeTier : null,
      myRank ?? null,
      myDetail ?? null,
      myPct,
      isDealt ? 'FLOP (3 CARTAS)' : 'RESULTADO FINAL',
    );

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="poker-layout">
        ${sidebarHtml}
        <div class="poker-main-col">
          ${renderCommunityBoardHtml(boardCards, isDealt ? 'FLOP' : boardCards.length === 5 ? 'RIVER / SHOWDOWN' : 'PRONTO')}
          <div class="eg-box" style="padding:8px;">
            <div class="eg-row">
              <span class="field-label" style="margin:0;">Dono da Casa</span>
              <span class="badge badge-dark">${esc(donoRank ?? 'Aguardando')}</span>
            </div>
            <div class="cards-row" style="justify-content:center;">
              ${donoCards.map((c) => renderCardHtml(c)).join('')}
            </div>
          </div>

          <div class="eg-box" style="padding:8px;">
            <div class="eg-row">
              <span class="field-label" style="margin:0;">Sua Mão (2 Cartas)</span>
              <span class="badge ${myRank ? 'badge-cyan' : 'badge-dark'}">${esc(myDetail ?? myRank ?? 'Pronto')}</span>
            </div>
            <div class="cards-row" style="justify-content:center;">
              ${
                myCards.length > 0
                  ? myCards.map((c) => renderCardHtml(c)).join('')
                  : [0, 1].map(() => renderCardHtml({ hidden: true })).join('')
              }
            </div>
          </div>

          ${
            isDealt
              ? `
                <div class="eg-grid-2">
                  <button type="button" class="btn btn-green" data-pg-act="play" data-eg-primary ${this.pending ? 'disabled' : ''}>
                    💰 PAGAR & VER RIVER
                  </button>
                  <button type="button" class="btn btn-red" data-pg-act="fold" ${this.pending ? 'disabled' : ''}>
                    🏃 CORRER (Fold)
                  </button>
                </div>
              `
              : `
                <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-pg-deal ${this.canAffordBet() ? '' : 'disabled'}>
                  🃏 DAR HOLD'EM (${formatChips(bet)})
                </button>
              `
          }
        </div>
      </div>
    `;

    this.bindModeTabs();
    this.stageBox.querySelector<HTMLButtonElement>('[data-pg-deal]')?.addEventListener('click', () => {
      void this.sendAction('deal', { amount: bet, sfx: 'card', suppressResultSfx: true });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pg-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.sendAction(btn.dataset.pgAct!, { sfx: 'card' });
      });
    });
  }

  private bindModeTabs(): void {
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pg-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.playMode = btn.dataset.pgMode as 'pvp' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderPvpStage(ctx: ExtraGamePanelContext, pvp: PvpPokerStateView | null, modeTabs: string): void {
    const localId = ctx.localPlayer.id;
    const bet = this.resolveBetAmount();
    const mySeat = pvp?.seats.find((s) => s.playerId === localId);
    const priv =
      ctx.pvpPrivate?.gameId === 'poquer-galpao' && pvp && ctx.pvpPrivate.matchId === pvp.id
        ? ctx.pvpPrivate
        : null;

    const sidebarHtml = renderPokerSituationSidebar(
      pvp?.status === 'active' ? (priv?.handTier ?? null) : null,
      priv?.rankLabel ?? null,
      priv?.handDetail ?? null,
      priv?.strengthPct ?? 0,
      pvp?.street ? pvp.street.toUpperCase() : 'HOLD\'EM',
    );

    if (!pvp || pvp.status === 'finished') {
      const seatsHtml = pvp
        ? pvp.seats
            .map((s) => {
              const isWin = pvp.winnerIds?.includes(s.playerId) || pvp.winnerId === s.playerId;
              const cards = s.revealedCards
                ? s.revealedCards.map((c) => renderCardHtml(c)).join('')
                : '';
              return `
                <div class="pvp-seat-card ${isWin ? 'is-winner' : s.folded ? 'is-out' : ''}">
                  <div class="eg-row">
                    <strong>${esc(s.playerName)}</strong>
                    <span class="badge ${isWin ? 'badge-gold' : s.folded ? 'badge-red' : 'badge-dark'}">
                      ${isWin ? '🏆 GANHOU' : s.folded ? 'Correu' : esc(s.revealedRank ?? '')}
                    </span>
                  </div>
                  ${cards ? `<div class="cards-row" style="justify-content:center;transform:scale(0.82);">${cards}</div>` : ''}
                </div>
              `;
            })
            .join('')
        : '';

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="poker-layout">
          ${sidebarHtml}
          <div class="poker-main-col">
            <div class="eg-row">
              <span class="badge badge-gold">Texas Hold'em PvP (2–4 jogadores)</span>
              <span class="badge badge-cyan">Pote 100% entre jogadores!</span>
            </div>
            ${pvp?.communityCards?.length ? renderCommunityBoardHtml(pvp.communityCards, 'SHOWDOWN') : ''}
            ${pvp ? `<div style="font-size:0.82rem;font-weight:800;color:var(--gold);">${esc(pvp.headline)}</div>` : ''}
            ${seatsHtml ? `<div class="pvp-seats-grid">${seatsHtml}</div>` : ''}
            <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-pg-pvp-create ${this.canAffordBet() ? '' : 'disabled'}>
              👥 ABRIR MESA HOLD'EM PvP (${formatChips(bet)} entrada)
            </button>
          </div>
        </div>
      `;

      this.stageBox.querySelector('[data-pg-pvp-create]')?.addEventListener('click', () => {
        void this.sendAction('pvp_create', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    const seatsHtml = pvp.seats
      .map((s) => {
        const isTurn = pvp.status === 'active' && pvp.turnPlayerId === s.playerId;
        const badge = s.folded
          ? '<span class="badge badge-red">Correu</span>'
          : s.allIn
            ? '<span class="badge badge-magenta">All-In</span>'
            : isTurn
              ? '<span class="badge badge-gold">Sua Vez</span>'
              : pvp.status === 'waiting'
                ? '<span class="badge badge-green">Pronto</span>'
                : `<span class="badge badge-dark">${formatChips(s.antePaid)}</span>`;
        return `
          <div class="pvp-seat-card ${isTurn ? 'is-turn' : ''} ${s.folded ? 'is-out' : ''}">
            <div class="eg-row">
              <strong>${esc(s.playerName)}${s.playerId === localId ? ' (Você)' : ''}</strong>
              ${badge}
            </div>
            <span class="mono-num" style="font-size:0.74rem;color:var(--cream-muted);">Na mesa: ${formatChips(s.antePaid)}</span>
          </div>
        `;
      })
      .join('');

    if (pvp.status === 'waiting') {
      const isHost = pvp.hostId === localId;
      const canStart = isHost && pvp.seats.length >= 2 && pvp.seats.length <= 4;
      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="poker-layout">
          ${sidebarHtml}
          <div class="poker-main-col">
            <div class="eg-row">
              <span class="badge badge-cyan">Aguardando (${pvp.seats.length}/${pvp.maxPlayers})</span>
              <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · Entrada: ${formatChips(pvp.ante)}</span>
            </div>
            <div class="pvp-seats-grid">${seatsHtml}</div>
            <div class="eg-grid-2">
              ${
                !mySeat
                  ? `<button type="button" class="btn btn-green" data-pg-pvp-join ${pvp.seats.length >= 4 || ctx.localPlayer.chips < pvp.ante ? 'disabled' : ''}>
                       🪑 Entrar (${formatChips(pvp.ante)})
                     </button>`
                  : `<button type="button" class="btn btn-primary" data-pg-pvp-start ${canStart ? '' : 'disabled'}>
                       ${isHost ? (pvp.seats.length < 2 ? '⏳ Aguardando +1 jogador' : `🃏 Começar (${pvp.seats.length} jog.)`) : `⏳ Host: ${esc(pvp.hostName)}`}
                     </button>`
              }
              ${
                mySeat
                  ? `<button type="button" class="btn btn-red" data-pg-pvp-leave>Sair & Reembolsar</button>`
                  : `<span></span>`
              }
            </div>
          </div>
        </div>
      `;
      this.stageBox.querySelector('[data-pg-pvp-join]')?.addEventListener('click', () => {
        void this.sendAction('pvp_join', { sfx: 'coin', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-pg-pvp-start]')?.addEventListener('click', () => {
        void this.sendAction('pvp_start', { sfx: 'card', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-pg-pvp-leave]')?.addEventListener('click', () => {
        void this.sendAction('pvp_leave', { sfx: 'click', suppressResultSfx: true });
      });
      return;
    }

    // Active PvP Texas Hold'em
    const isMyTurn = pvp.turnPlayerId === localId && !mySeat?.folded && !mySeat?.allIn;
    const toCall = Math.max(0, (pvp.currentBet ?? 0) - (mySeat?.roundBet ?? 0));
    const canRaise = isMyTurn && (pvp.raiseCount ?? 0) < 2 && ctx.localPlayer.chips > 0;
    const myCards = priv?.cards ?? [];
    const streetLabel =
      pvp.street === 'river' ? 'RIVER (5/5)' : pvp.street === 'turn' ? 'TURN (4/5)' : 'FLOP (3/5)';

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="poker-layout">
        ${sidebarHtml}
        <div class="poker-main-col">
          <div class="eg-row">
            <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)}</span>
            <span class="badge badge-cyan">${esc(pvp.headline)}</span>
          </div>
          ${renderCommunityBoardHtml(pvp.communityCards ?? [], streetLabel)}
          <div class="pvp-seats-grid">${seatsHtml}</div>
          ${
            mySeat
              ? `<div class="eg-box" style="padding:8px;">
                   <div class="eg-row">
                     <span class="field-label" style="margin:0;">Suas Cartas Secretas</span>
                     <span class="badge badge-cyan">${esc(priv?.handDetail ?? priv?.rankLabel ?? 'Mão Oculta')}</span>
                   </div>
                   <div class="cards-row" style="justify-content:center;">
                     ${
                       myCards.length > 0
                         ? myCards.map((c) => renderCardHtml(c)).join('')
                         : [0, 1].map(() => renderCardHtml({ hidden: true })).join('')
                     }
                   </div>
                 </div>`
              : `<div class="badge badge-dark">👀 Assistindo a mão PvP (mesa já começou)</div>`
          }
          ${
            mySeat
              ? `<div class="eg-grid-3">
                   <button type="button" class="btn btn-green btn-sm" data-pg-pvp-act="pvp_call" ${isMyTurn && !this.pending ? '' : 'disabled'}>
                     ${toCall > 0 ? `✅ Pagar (${formatChips(Math.min(ctx.localPlayer.chips, toCall))})` : '✅ Mesa (Check)'}
                   </button>
                   <button type="button" class="btn btn-primary btn-sm" data-pg-pvp-act="pvp_raise" ${canRaise && !this.pending ? '' : 'disabled'}>
                     🔥 Subir (+${formatChips(pvp.ante)})
                   </button>
                   <button type="button" class="btn btn-red btn-sm" data-pg-pvp-act="pvp_fold" ${isMyTurn && !this.pending ? '' : 'disabled'}>
                     🏃 Correr
                   </button>
                 </div>`
              : ''
          }
        </div>
      </div>
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pg-pvp-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.pgPvpAct!;
        void this.sendAction(act, { sfx: act === 'pvp_raise' ? 'allin' : 'card' });
      });
    });
  }
}

/* ============================================================================
   10. PASSA A BOMBA - CARTA MALDITA (passa-a-bomba)
   ============================================================================ */
interface PvpBombSeatView {
  playerId: string;
  playerName: string;
  antePaid: number;
  eliminated?: boolean;
}

interface PvpBombStateView {
  id: string;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpBombSeatView[];
  holderId?: string | null;
  direction?: 1 | -1;
  ticksElapsed?: number;
  dangerLevel?: 'calm' | 'warm' | 'hot' | 'critical';
  lastActionText?: string;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
}

export class PassaBombaPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;
  private playMode: 'pvp' | 'solo' = 'pvp';

  constructor() {
    super('passa-a-bomba');
  }

  private getPvp(ctx = this.ctx): PvpBombStateView | null {
    const raw = getGameState(ctx, 'passa-a-bomba')?.meta?.pvp;
    if (!raw || typeof raw !== 'object') return null;
    return raw as PvpBombStateView;
  }

  protected showChipBar(): boolean {
    const pvp = this.getPvp();
    if (this.playMode === 'pvp') {
      return !pvp || pvp.status === 'finished';
    }
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'passa-a-bomba');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-pb-box></div>`;
    this.stageBox = stageEl.querySelector('[data-pb-box]') as HTMLElement;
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
        <button type="button" class="eg-pill-btn ${this.playMode === 'pvp' ? 'active-gold' : ''}" data-pb-mode="pvp">
          💣 Mesa PvP (até 4)${pvp && pvp.status !== 'finished' ? ` · ${pvp.seats.length}/4` : ''}
        </button>
        <button type="button" class="eg-pill-btn ${this.playMode === 'solo' ? 'active-gold' : ''}" data-pb-mode="solo">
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
      multiplier?: number;
      draws?: number;
      passesLeft?: number;
      cardsLeft?: number;
      drawnCards?: Array<CardShape | string>;
    }>(ctx, 'passa-a-bomba');

    const details = (this.localResult?.details ?? getGameState(ctx, 'passa-a-bomba')?.lastResult?.details ?? {}) as {
      exploded?: boolean;
      multiplier?: number;
      draws?: number;
      cardDrawn?: unknown;
    };

    const isPlaying = entry?.stage === 'playing';
    const mult = Number(isPlaying ? entry?.multiplier ?? 1 : details.multiplier ?? 1);
    const draws = Number(isPlaying ? entry?.draws ?? 0 : details.draws ?? 0);
    const passesLeft = Number(entry?.passesLeft ?? 0);
    const cardsLeft = Number(entry?.cardsLeft ?? 12);
    const betBase = Number(entry?.bet ?? 0);
    const currentPot = Math.round(betBase * mult);
    const drawn = Array.isArray(entry?.drawnCards) ? entry.drawnCards : [];
    const bet = this.resolveBetAmount();

    const drawnHtml =
      drawn.length > 0
        ? drawn
            .slice(-6)
            .map((c) => {
              if (typeof c === 'string') {
                const isBomb = c === '💣' || c.includes('DONO') || c.includes('BOMBA');
                return `<span class="badge ${isBomb ? 'badge-red' : 'badge-cyan'}">${esc(c)}</span>`;
              }
              return renderCardHtml(c);
            })
            .join('')
        : `<span style="font-size:0.78rem;color:var(--cream-muted);">Nenhuma carta comprada ainda. Não puxe a Carta do Dono!</span>`;

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge ${details.exploded && !isPlaying ? 'badge-red' : 'badge-gold'} mono-num">
          ${details.exploded && !isPlaying ? '💥 KABOOM!' : `💣 Pote: ${isPlaying ? formatChips(currentPot) : `${mult.toFixed(2)}x`}`}
        </span>
        <div style="display:flex;gap:5px;">
          <span class="badge badge-cyan mono-num">${mult.toFixed(2)}x</span>
          ${isPlaying ? `<span class="badge badge-dark mono-num">Baralho: ${cardsLeft}</span>` : ''}
        </div>
      </div>

      <div class="eg-box" style="padding:8px;min-height:78px;justify-content:center;align-items:center;">
        <div class="cards-row" style="justify-content:center;">
          ${drawnHtml}
        </div>
      </div>

      ${
        isPlaying
          ? `
            <div class="eg-grid-3">
              <button type="button" class="btn btn-primary btn-sm" data-pb-act="draw" data-eg-primary ${this.pending ? 'disabled' : ''}>
                🃏 Comprar
              </button>
              <button type="button" class="btn btn-cyan btn-sm" data-pb-act="pass" ${this.pending || passesLeft <= 0 ? 'disabled' : ''}>
                👉 Passar (${passesLeft})
              </button>
              <button type="button" class="btn btn-green btn-sm" data-pb-act="cashout" ${this.pending || draws <= 0 ? 'disabled' : ''}>
                💰 Sacar (${formatChips(currentPot)})
              </button>
            </div>
          `
          : `
            <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-pb-start ${this.canAffordBet() ? '' : 'disabled'}>
              💣 INICIAR PASSA A BOMBA (${formatChips(bet)})
            </button>
          `
      }
    `;

    this.bindModeTabs();
    this.stageBox.querySelector<HTMLButtonElement>('[data-pb-start]')?.addEventListener('click', () => {
      void this.sendAction('start', { amount: bet, sfx: 'card', suppressResultSfx: true });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pb-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.pbAct!;
        void this.sendAction(act, {
          sfx: act === 'cashout' ? 'coin' : 'card',
          suppressResultSfx: false,
        }).then((res) => {
          if (res.result?.details?.exploded) {
            this.ctx.playSfx('boom');
          }
        });
      });
    });
  }

  private bindModeTabs(): void {
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pb-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.playMode = btn.dataset.pbMode as 'pvp' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderPvpStage(ctx: ExtraGamePanelContext, pvp: PvpBombStateView | null, modeTabs: string): void {
    const localId = ctx.localPlayer.id;
    const bet = this.resolveBetAmount();
    const mySeat = pvp?.seats.find((s) => s.playerId === localId);

    if (!pvp || pvp.status === 'finished') {
      const seatsHtml = pvp
        ? pvp.seats
            .map((s) => {
              const isWin = pvp.winnerId === s.playerId;
              return `
                <div class="pvp-seat-card ${isWin ? 'is-winner' : s.eliminated ? 'is-out' : ''}">
                  <div class="eg-row">
                    <strong>${esc(s.playerName)}</strong>
                    <span class="badge ${isWin ? 'badge-gold' : 'badge-red'}">${isWin ? '🏆 SOBREVIVEU' : '💥 Explodiu'}</span>
                  </div>
                </div>
              `;
            })
            .join('')
        : '';

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold">Passa a Bomba PvP (2–4 jogadores)</span>
          <span class="badge badge-magenta">Último vivo leva o pote!</span>
        </div>
        ${pvp ? `<div style="font-size:0.82rem;font-weight:800;color:var(--gold);">${esc(pvp.headline)}</div>` : ''}
        ${seatsHtml ? `<div class="pvp-seats-grid">${seatsHtml}</div>` : ''}
        <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-pb-pvp-create ${this.canAffordBet() ? '' : 'disabled'}>
          💣 ABRIR MESA PASSA A BOMBA (${formatChips(bet)})
        </button>
      `;
      this.stageBox.querySelector('[data-pb-pvp-create]')?.addEventListener('click', () => {
        void this.sendAction('pvp_create', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    const seatsHtml = pvp.seats
      .map((s) => {
        const isHolder = pvp.status === 'active' && pvp.holderId === s.playerId;
        return `
          <div class="pvp-seat-card ${isHolder ? 'pvp-bomb-holder is-turn' : ''} ${s.eliminated ? 'is-out' : ''}">
            <div class="eg-row">
              <strong>${esc(s.playerName)}${s.playerId === localId ? ' (Você)' : ''}</strong>
              <span class="badge ${s.eliminated ? 'badge-red' : isHolder ? 'badge-magenta' : 'badge-green'}">
                ${s.eliminated ? '💥 Fora' : isHolder ? '💣 COM A BOMBA!' : 'Salvo'}
              </span>
            </div>
            <span class="mono-num" style="font-size:0.74rem;color:var(--cream-muted);">Na mesa: ${formatChips(s.antePaid)}</span>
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
              ? `<button type="button" class="btn btn-green" data-pb-pvp-join ${pvp.seats.length >= 4 || ctx.localPlayer.chips < pvp.ante ? 'disabled' : ''}>
                   🪑 Entrar (${formatChips(pvp.ante)})
                 </button>`
              : `<button type="button" class="btn btn-primary" data-pb-pvp-start ${canStart ? '' : 'disabled'}>
                   ${isHost ? (pvp.seats.length < 2 ? '⏳ Aguardando +1 jogador' : `💣 Acender Pavio (${pvp.seats.length} jog.)`) : `⏳ Host: ${esc(pvp.hostName)}`}
                 </button>`
          }
          ${mySeat ? `<button type="button" class="btn btn-red" data-pb-pvp-leave>Sair & Reembolsar</button>` : '<span></span>'}
        </div>
      `;
      this.stageBox.querySelector('[data-pb-pvp-join]')?.addEventListener('click', () => {
        void this.sendAction('pvp_join', { sfx: 'coin', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-pb-pvp-start]')?.addEventListener('click', () => {
        void this.sendAction('pvp_start', { sfx: 'boom', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-pb-pvp-leave]')?.addEventListener('click', () => {
        void this.sendAction('pvp_leave', { sfx: 'click', suppressResultSfx: true });
      });
      return;
    }

    const isHolder = pvp.holderId === localId && !mySeat?.eliminated;
    const boostCost = Math.max(10, Math.round(pvp.ante * 0.5));
    const heatLabel =
      pvp.dangerLevel === 'critical'
        ? '🔴 VAI EXPLODIR!'
        : pvp.dangerLevel === 'hot'
          ? '🟠 PAVIO CURTO!'
          : pvp.dangerLevel === 'warm'
            ? '🟡 ESQUENTANDO'
            : '🟢 CALMO';

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · ${pvp.direction === -1 ? '↺ Anti-horário' : '↻ Horário'}</span>
        <span class="badge ${pvp.dangerLevel === 'critical' || pvp.dangerLevel === 'hot' ? 'badge-red' : 'badge-cyan'}">${heatLabel}</span>
      </div>
      <div style="font-size:0.8rem;color:var(--cream);font-weight:700;">${esc(pvp.lastActionText ?? pvp.headline)}</div>
      <div class="pvp-seats-grid">${seatsHtml}</div>
      ${
        mySeat
          ? `<div class="eg-grid-3">
               <button type="button" class="btn btn-cyan btn-sm" data-pb-pvp-act="pvp_pass" ${isHolder && !this.pending ? '' : 'disabled'}>
                 👉 Passar Bomba
               </button>
               <button type="button" class="btn btn-primary btn-sm" data-pb-pvp-act="pvp_boost_pass" ${isHolder && !this.pending && ctx.localPlayer.chips >= boostCost ? '' : 'disabled'}>
                 🔥 Pular (+${formatChips(boostCost)})
               </button>
               <button type="button" class="btn btn-gold btn-sm" data-pb-pvp-act="pvp_reverse" ${isHolder && !this.pending ? '' : 'disabled'}>
                 🔄 Inverter
               </button>
             </div>`
          : `<div class="badge badge-dark">👀 Assistindo a explosão de fora</div>`
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pb-pvp-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.pbPvpAct!;
        void this.sendAction(act, { sfx: act === 'pvp_boost_pass' ? 'allin' : 'card' });
      });
    });
  }
}
