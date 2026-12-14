import {
  TABLE_POSITIONS,
  type BlackjackHand,
  type CardSuit,
  type GameTableId,
  type PlayingCard,
  type PvpPrivatePayload,
  type RoomState,
  type RouletteBetType,
} from '@cassino/shared';
import { sfx } from '../audio/sfx';
import { socketClient } from '../net/socketClient';
import { drawRocketScene, type RocketSceneState } from './rocketScene';
import {
  ExtraGamePanelHost,
  type ExtraGamePanelContext,
  type ExtraGameSfxKind,
} from './games';

export interface TablePanelsCallbacks {
  onToast: (message: string, kind?: 'error' | 'info') => void;
  onLeaveTable: () => void;
  onLocalWin?: (amount: number) => void;
  onChalk?: () => void;
}

const SUIT_SYMBOL: Record<CardSuit, string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};

const CHIP_PRESETS = [50, 100, 250] as const;

export class TablePanels {
  private readonly root: HTMLElement;
  private readonly mvpContainer: HTMLElement;
  private readonly extraContainer: HTMLElement;
  private readonly extraHost: ExtraGamePanelHost;
  private readonly callbacks: TablePanelsCallbacks;

  private room: RoomState | null = null;
  private localPlayerId: string | null = null;
  private selectedChip: number | 'ALLIN' = 100;
  private selectedRouletteNumber = 7;
  private lastTable: GameTableId | null = null;
  private mountedExtraId: GameTableId | null = null;

  private rocketRaf: number | null = null;
  private rocketScene: RocketSceneState = { localId: '', crashAt: 0 };
  private rouletteTickTimer: number | null = null;
  private countdownTimer: number | null = null;
  private lastRoulettePhase: string | null = null;
  private lastRocketPhase: string | null = null;
  private lastBlackjackKey = '';
  private pvpPrivateByGame = new Map<string, PvpPrivatePayload>();

  constructor(mount: HTMLElement, callbacks: TablePanelsCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'placa placa-neon-cyan table-dock hidden';
    this.root.setAttribute('aria-label', 'Painel da Mesa');

    this.mvpContainer = document.createElement('div');
    this.mvpContainer.style.display = 'flex';
    this.mvpContainer.style.flexDirection = 'column';
    this.mvpContainer.style.gap = '12px';

    this.extraContainer = document.createElement('div');
    this.extraContainer.className = 'hidden';

    this.root.append(this.mvpContainer, this.extraContainer);
    mount.appendChild(this.root);

    this.extraHost = new ExtraGamePanelHost(this.extraContainer);

    this.countdownTimer = window.setInterval(() => {
      this.updatePhaseCountdown();
    }, 200);
  }

  public setPvpPrivate(payload: PvpPrivatePayload): void {
    this.pvpPrivateByGame.set(payload.gameId, payload);
    if (this.room && this.localPlayerId && this.mountedExtraId === payload.gameId) {
      this.syncRoom(this.room, this.localPlayerId);
    }
  }

  public syncRoom(room: RoomState, localPlayerId: string): void {
    this.room = room;
    this.localPlayerId = localPlayerId;
    const me = room.players[localPlayerId];
    const tableId = me?.seatedTable ?? null;

    if (!tableId || !me || room.phase === 'finished') {
      this.hide();
      return;
    }

    const tableChanged = tableId !== this.lastTable;
    this.lastTable = tableId;
    this.root.classList.remove('hidden');

    if (this.extraHost.isSupported(tableId)) {
      this.stopRocketLoop();
      this.stopRouletteTicks();
      sfx.stopRocketHum();
      this.mvpContainer.classList.add('hidden');
      this.extraContainer.classList.remove('hidden');

      const ctx: ExtraGamePanelContext = {
        room,
        localPlayer: me,
        sendGameAction: async (gameId, action, amount, data) => {
          const res = await socketClient.sendGameAction(gameId, action, amount, data);
          if (!res.ok) {
            this.callbacks.onToast(res.error);
            return { ok: false, error: res.error };
          }
          if (res.data?.state && this.room) {
            this.room.extraGames[gameId] = res.data.state;
          }
          if (res.data?.result?.won && res.data.result.payout > 0) {
            this.callbacks.onLocalWin?.(res.data.result.payout);
          }
          return { ok: true, result: res.data?.result };
        },
        pvpPrivate: this.pvpPrivateByGame.get(tableId) ?? null,
        onClose: () => this.callbacks.onLeaveTable(),
        playSfx: (kind) => this.dispatchExtraSfx(kind),
      };

      if (this.mountedExtraId !== tableId) {
        this.extraHost.unmount();
        this.mountedExtraId = tableId;
        this.extraHost.mount(tableId, ctx);
      } else {
        this.extraHost.update(ctx);
      }
      return;
    }

    // MVP dedicated tables: roulette, blackjack, rocket
    if (this.mountedExtraId !== null) {
      this.extraHost.unmount();
      this.mountedExtraId = null;
    }
    this.extraContainer.classList.add('hidden');
    this.mvpContainer.classList.remove('hidden');

    this.handlePhaseAudio(room, tableId);

    if (tableId === 'roulette') {
      this.stopRocketLoop();
      this.renderRoulette(room, localPlayerId);
    } else if (tableId === 'blackjack') {
      this.stopRocketLoop();
      this.renderBlackjack(room, localPlayerId, tableChanged);
    } else if (tableId === 'rocket') {
      this.renderRocket(room, localPlayerId);
    }
  }

  public hide(): void {
    this.lastTable = null;
    if (this.mountedExtraId !== null) {
      this.extraHost.unmount();
      this.mountedExtraId = null;
    }
    this.stopRocketLoop();
    this.stopRouletteTicks();
    sfx.stopRocketHum();
    this.root.classList.add('hidden');
  }

  private dispatchExtraSfx(kind: ExtraGameSfxKind): void {
    switch (kind) {
      case 'click':
        sfx.playClick();
        break;
      case 'coin':
        sfx.playCoin();
        break;
      case 'win':
        sfx.playWin();
        break;
      case 'loss':
        sfx.playLoss();
        break;
      case 'allin':
        sfx.playAllInHorn();
        break;
      case 'dice':
        sfx.playDice();
        break;
      case 'card':
        sfx.playCardFlip();
        break;
      case 'spin':
        sfx.playSpin();
        break;
      case 'cue':
        sfx.playCue();
        break;
      case 'chalk':
        sfx.playChalk();
        this.callbacks.onChalk?.();
        break;
      case 'dart':
        sfx.playDart();
        break;
      case 'dog':
        sfx.playDog();
        break;
      case 'boom':
        sfx.playRocketBoom();
        break;
      case 'peg':
        sfx.playPegPlink(Math.floor(Math.random() * 8));
        break;
      case 'bigwin':
        sfx.playBigWin();
        break;
    }
  }

  private handlePhaseAudio(room: RoomState, tableId: GameTableId): void {
    if (tableId === 'roulette') {
      const phase = room.tables.roulette.phase;
      if (phase !== this.lastRoulettePhase) {
        this.lastRoulettePhase = phase;
        if (phase === 'spinning') {
          this.startRouletteTicks();
        } else {
          this.stopRouletteTicks();
          if (phase === 'payout' && room.tables.roulette.lastResult) {
            const won = room.tables.roulette.lastResult.payouts.find(
              (p) => p.playerId === this.localPlayerId && p.payout > 0,
            );
            if (won) sfx.playWin();
          }
        }
      }
    }

    if (tableId === 'rocket') {
      const phase = room.tables.rocket.phase;
      if (phase !== this.lastRocketPhase) {
        this.lastRocketPhase = phase;
        if (phase === 'flying') {
          sfx.startRocketHum();
        } else if (phase === 'crashed') {
          sfx.playRocketBoom();
        } else {
          sfx.stopRocketHum();
        }
      }
    } else {
      sfx.stopRocketHum();
    }

    if (tableId === 'blackjack') {
      const bj = room.tables.blackjack;
      const myCards = this.localPlayerId ? bj.hands[this.localPlayerId]?.cards.length ?? 0 : 0;
      const key = `${bj.roundId}:${bj.phase}:${bj.dealerCards.length}:${myCards}`;
      if (key !== this.lastBlackjackKey) {
        this.lastBlackjackKey = key;
        if (bj.phase !== 'betting') {
          sfx.playCardFlip();
        }
      }
    }
  }

  private startRouletteTicks(): void {
    this.stopRouletteTicks();
    let ticks = 0;
    this.rouletteTickTimer = window.setInterval(() => {
      ticks += 1;
      sfx.playRouletteTick();
      if (ticks > 20) this.stopRouletteTicks();
    }, 140);
  }

  private stopRouletteTicks(): void {
    if (this.rouletteTickTimer !== null) {
      window.clearInterval(this.rouletteTickTimer);
      this.rouletteTickTimer = null;
    }
  }

  private resolveBetAmount(chips: number): number {
    if (this.selectedChip === 'ALLIN') return Math.max(0, chips);
    return Math.min(chips, this.selectedChip);
  }

  private buildChipSelectorHtml(chips: number): string {
    const presetButtons = CHIP_PRESETS.map((amt) => {
      const active = this.selectedChip === amt ? 'active' : '';
      const disabled = chips < amt ? 'disabled' : '';
      return `<button type="button" class="chip-btn ${active}" data-chip="${amt}" ${disabled}>${amt} 🪙</button>`;
    }).join('');
    const allInActive = this.selectedChip === 'ALLIN' ? 'active' : '';
    const allInDisabled = chips <= 0 ? 'disabled' : '';
    return `
      <div class="chip-selector">
        ${presetButtons}
        <button type="button" class="chip-btn allin ${allInActive}" data-chip="ALLIN" ${allInDisabled}>
          ALL-IN (${chips})
        </button>
      </div>
    `;
  }

  private bindChipSelector(chips: number): void {
    this.mvpContainer.querySelectorAll<HTMLButtonElement>('[data-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        const raw = btn.dataset.chip;
        this.selectedChip = raw === 'ALLIN' ? 'ALLIN' : Number(raw);
        if (this.room && this.localPlayerId) {
          this.syncRoom(this.room, this.localPlayerId);
        }
      });
    });
    if (typeof this.selectedChip === 'number' && chips > 0 && chips < this.selectedChip) {
      this.selectedChip = chips >= 50 ? 50 : 'ALLIN';
    }
  }

  private renderHeaderHtml(tableId: GameTableId, phaseLabel: string, endsAt: number): string {
    const isHot = this.room?.hotTable === tableId;
    const hotBadge = isHot ? '<span class="badge badge-gold">🔥 2X COFRE</span>' : '';
    const secs = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    return `
      <div class="table-header">
        <div>
          <h3 class="table-title">${TABLE_POSITIONS[tableId]?.label ?? tableId}</h3>
          <div style="display:flex; gap:6px; align-items:center; margin-top:4px;">
            <span class="badge badge-cyan">${phaseLabel}</span>
            <span class="badge badge-dark mono-num" data-role="phase-cd" data-ends="${endsAt}">${secs}s</span>
            ${hotBadge}
          </div>
        </div>
        <button type="button" class="btn btn-red btn-sm" data-action="table-leave">Sair</button>
      </div>
    `;
  }

  private updatePhaseCountdown(): void {
    const cd = this.mvpContainer.querySelector<HTMLElement>('[data-role="phase-cd"]');
    if (!cd) return;
    const endsAt = Number(cd.dataset.ends || '0');
    const secs = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    cd.textContent = `${secs}s`;
  }

  /* ========================================================================
     1. ROLETA DA SORTE TORTA
     ======================================================================== */
  private renderRoulette(room: RoomState, localId: string): void {
    const r = room.tables.roulette;
    const me = room.players[localId];
    const chips = me?.chips ?? 0;
    const isPlayingMatch = room.phase === 'playing';
    const isBetting = r.phase === 'betting' && isPlayingMatch;
    const oddOnlyRule = room.activeRuleCard?.id === 'roulette-odd-only';

    const phaseLabel =
      r.phase === 'betting'
        ? 'Apostas Abertas'
        : r.phase === 'spinning'
          ? 'Girando a Roleta...'
          : 'Resultado!';

    const resultBanner =
      r.phase === 'spinning'
        ? `<div class="roulette-wheel-banner">
             <span class="display-font" style="color:var(--gold); font-size:1.15rem;">🎡 BOLINHA VOANDO...</span>
             <span class="badge badge-magenta" style="animation:pulseSoft 0.5s infinite;">GIRANDO!</span>
           </div>`
        : r.lastResult
          ? `<div class="roulette-wheel-banner">
               <div style="display:flex; align-items:center; gap:8px;">
                 <span style="font-size:1.2rem;">🎡</span>
                 <span style="font-weight:800;">Último giro:</span>
               </div>
               <span class="hist-pill hist-${r.lastResult.color}" style="font-size:1.05rem; padding:6px 14px; box-shadow:0 0 12px rgba(255,209,59,0.35);">
                 ${r.lastResult.number} (${r.lastResult.color === 'red' ? 'VERMELHO' : r.lastResult.color === 'black' ? 'PRETO' : 'ZERO'})
               </span>
             </div>`
          : `<div class="roulette-wheel-banner">
               <span style="color:var(--cream-muted); font-size:0.86rem;">🎡 Escolha sua ficha e aposte na Sorte Torta!</span>
             </div>`;

    const historyHtml = r.history
      .slice(-10)
      .reverse()
      .map((h) => `<span class="hist-pill hist-${h.color}">${h.number}</span>`)
      .join('');

    const myBets = r.bets.filter((b) => b.playerId === localId);
    const myBetsHtml =
      myBets.length > 0
        ? myBets
            .map(
              (b) =>
                `<span class="badge badge-gold">${b.type.toUpperCase()}${b.value !== undefined ? ` #${b.value}` : ''}: ${b.amount} 🪙</span>`,
            )
            .join('')
        : `<span style="font-size:0.78rem; color:var(--cream-muted);">Nenhuma aposta sua nesta rodada.</span>`;

    const myPayout =
      r.phase === 'payout' && r.lastResult
        ? r.lastResult.payouts.find((p) => p.playerId === localId)
        : null;
    const myPayoutBanner =
      myPayout && myPayout.payout > 0
        ? `<div class="badge badge-green" style="justify-content:center; padding:8px; font-size:0.88rem;">🏆 VOCÊ GANHOU +${myPayout.payout} 🪙 NA ROLETA!</div>`
        : '';

    this.mvpContainer.innerHTML = `
      ${this.renderHeaderHtml('roulette', phaseLabel, r.phaseEndsAt)}
      ${resultBanner}
      ${myPayoutBanner}
      ${oddOnlyRule ? `<div class="badge badge-magenta">📜 Carta: Roleta Só Ímpar — Par bloqueado!</div>` : ''}
      ${!isPlayingMatch ? `<div class="badge badge-gold">Aguardando partida iniciar para apostar</div>` : ''}
      ${this.buildChipSelectorHtml(chips)}

      <div class="roulette-bet-grid">
        <button type="button" class="btn btn-red" data-rbet="red" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          🔴 Vermelho (2x)
        </button>
        <button type="button" class="btn btn-ghost" style="border-color:var(--cream);" data-rbet="black" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          ⚫ Preto (2x)
        </button>
        <button type="button" class="btn btn-cyan" data-rbet="odd" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          Ímpar (2x)
        </button>
        <button type="button" class="btn btn-cyan" data-rbet="even" ${!isBetting || chips <= 0 || oddOnlyRule ? 'disabled' : ''}>
          Par (2x)
        </button>
        <button type="button" class="btn btn-green" data-rbet="green" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          🟢 Zero (36x)
        </button>
        <button type="button" class="btn btn-primary" data-rbet="blind" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          🕶️ No Escuro (Dúzia • 2.9x)
        </button>
      </div>

      <div class="roulette-number-row">
        <label style="font-size:0.78rem; font-weight:800; white-space:nowrap;">Número (0–36):</label>
        <input type="number" class="input mono-num" min="0" max="36" value="${this.selectedRouletteNumber}" data-role="r-num" style="width:82px; padding:6px 8px;" />
        <button type="button" class="btn btn-gold btn-sm" style="flex:1;" data-rbet="number" ${!isBetting || chips <= 0 ? 'disabled' : ''}>
          Apostar no #${this.selectedRouletteNumber} (36x)
        </button>
      </div>

      <div style="display:flex; gap:6px; flex-wrap:wrap; align-items:center;">
        <span style="font-size:0.76rem; font-weight:800;">Suas apostas:</span>
        ${myBetsHtml}
      </div>

      <div class="history-strip">
        <span style="font-size:0.74rem; color:var(--cream-muted); font-weight:700;">Histórico:</span>
        ${historyHtml || '<span style="font-size:0.74rem; color:var(--cream-muted);">—</span>'}
      </div>
    `;

    this.bindCommonEvents(chips);

    const numInput = this.mvpContainer.querySelector<HTMLInputElement>('[data-role="r-num"]');
    const numBtn = this.mvpContainer.querySelector<HTMLButtonElement>('[data-rbet="number"]');
    numInput?.addEventListener('input', () => {
      const v = Math.max(0, Math.min(36, Math.floor(Number(numInput.value) || 0)));
      this.selectedRouletteNumber = v;
      if (numBtn) numBtn.textContent = `Apostar no #${v} (36x)`;
    });

    this.mvpContainer.querySelectorAll<HTMLButtonElement>('[data-rbet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.rbet as RouletteBetType;
        const amount = this.resolveBetAmount(chips);
        if (amount <= 0) {
          this.callbacks.onToast('Fichas insuficientes para apostar.');
          return;
        }
        sfx.playCoin();
        const val = type === 'number' ? this.selectedRouletteNumber : undefined;
        void socketClient.placeRouletteBet(type, amount, val).then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
        });
      });
    });
  }

  /* ========================================================================
     2. BLACKJACK DO DONO
     ======================================================================== */
  private renderCardHtml(card: PlayingCard): string {
    if (card.hidden) {
      return `<div class="playing-card card-hidden" aria-label="Carta oculta">★</div>`;
    }
    const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
    const sym = SUIT_SYMBOL[card.suit];
    return `
      <div class="playing-card ${isRed ? 'suit-red' : ''}">
        <span>${card.rank}</span>
        <span style="align-self:center; font-size:1.15rem;">${sym}</span>
        <span style="align-self:flex-end;">${card.rank}</span>
      </div>
    `;
  }

  private renderHandStatusBadge(hand: BlackjackHand): string {
    switch (hand.status) {
      case 'blackjack':
        return '<span class="badge badge-gold">BLACKJACK! 21!</span>';
      case 'win':
        return `<span class="badge badge-green">GANHOU +${hand.payout} 🪙</span>`;
      case 'bust':
        return '<span class="badge badge-red">ESTOUROU! Reset de Dignidade 🤡</span>';
      case 'lose':
        return '<span class="badge badge-red">A CASA LEVOU</span>';
      case 'push':
        return '<span class="badge badge-cyan">EMPATE (DEVOLVIDO)</span>';
      case 'stand':
        return '<span class="badge badge-dark">PAROU</span>';
      default:
        return '<span class="badge badge-cyan">JOGANDO</span>';
    }
  }

  private renderBlackjack(room: RoomState, localId: string, _tableChanged: boolean): void {
    const bj = room.tables.blackjack;
    const me = room.players[localId];
    const chips = me?.chips ?? 0;
    const myHand = bj.hands[localId];
    const isPlayingMatch = room.phase === 'playing';
    const isBetting = bj.phase === 'betting' && isPlayingMatch;
    const isMyTurn =
      bj.phase === 'player_turns' && bj.activePlayerId === localId && myHand?.status === 'playing';
    const threeCardsRule = room.activeRuleCard?.id === 'blackjack-three-cards';
    const mustHitMore = threeCardsRule && (myHand?.cards.length ?? 0) < 3;

    const phaseLabel =
      bj.phase === 'betting'
        ? 'Apostas Abertas'
        : bj.phase === 'player_turns'
          ? isMyTurn
            ? 'SUA VEZ!'
            : 'Vez da Mesa'
          : bj.phase === 'dealer_turn'
            ? 'Vez do Dono...'
            : 'Pagamento!';

    const dealerCardsHtml = bj.dealerCards.map((c) => this.renderCardHtml(c)).join('');
    const myCardsHtml = myHand ? myHand.cards.map((c) => this.renderCardHtml(c)).join('') : '';

    const canDouble = Boolean(
      isMyTurn && myHand && myHand.cards.length === 2 && chips >= myHand.bet,
    );

    const bjWinBanner =
      bj.phase === 'payout' && myHand && myHand.payout > 0 && (myHand.status === 'win' || myHand.status === 'blackjack')
        ? `<div class="badge badge-green" style="justify-content:center; padding:8px; font-size:0.88rem;">🏆 MÃO VENCEDORA! +${myHand.payout} 🪙</div>`
        : '';

    this.mvpContainer.innerHTML = `
      ${this.renderHeaderHtml('blackjack', phaseLabel, bj.phaseEndsAt)}
      ${bjWinBanner}
      ${isMyTurn ? `<div class="badge badge-gold" style="justify-content:center; padding:6px 10px;">⚡ SUA VEZ DE JOGAR!</div>` : ''}
      ${threeCardsRule ? `<div class="badge badge-magenta">📜 Carta: Mínimo de 3 cartas antes de parar!</div>` : ''}
      ${!isPlayingMatch ? `<div class="badge badge-gold">Aguardando partida iniciar para apostar</div>` : ''}

      <div class="bj-section">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:800; font-size:0.82rem;">🎩 Dono da Casa (Dealer)</span>
          <span class="badge badge-dark mono-num">Pontos: ${bj.dealerScore || '?'}</span>
        </div>
        <div class="cards-row">
          ${dealerCardsHtml || '<span style="font-size:0.78rem; color:var(--cream-muted);">Aguardando apostas...</span>'}
        </div>
      </div>

      <div class="bj-section" style="border-color:var(--neon-cyan); background:rgba(0,240,255,0.08);">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
          <span style="font-weight:800; font-size:0.82rem;">Sua Mão ${myHand ? `(${myHand.bet} 🪙)` : ''}</span>
          <div style="display:flex; gap:6px; align-items:center;">
            ${myHand ? `<span class="badge badge-gold mono-num">Pontos: ${myHand.score}</span>` : ''}
            ${myHand ? this.renderHandStatusBadge(myHand) : ''}
          </div>
        </div>
        <div class="cards-row">
          ${myCardsHtml || '<span style="font-size:0.78rem; color:var(--cream-muted);">Aposte abaixo para receber suas cartas!</span>'}
        </div>
      </div>

      ${
        isBetting && !myHand
          ? `
        ${this.buildChipSelectorHtml(chips)}
        <button type="button" class="btn btn-primary btn-lg" data-action="bj-deal" ${chips <= 0 ? 'disabled' : ''}>
          🃏 APOSTAR &amp; DAR CARTAS
        </button>
      `
          : ''
      }

      ${
        isMyTurn
          ? `
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px;">
          <button type="button" class="btn btn-green" data-action="bj-hit">PEDIR (HIT)</button>
          <button type="button" class="btn btn-gold" data-action="bj-stand" ${mustHitMore ? 'disabled title="Regra ativa: mínimo 3 cartas"' : ''}>
            PARAR
          </button>
          <button type="button" class="btn btn-primary" data-action="bj-double" ${!canDouble ? 'disabled' : ''}>
            DOBRAR
          </button>
        </div>
      `
          : ''
      }
    `;

    this.bindCommonEvents(chips);

    this.mvpContainer.querySelector('[data-action="bj-deal"]')?.addEventListener('click', () => {
      const amount = this.resolveBetAmount(chips);
      if (amount <= 0) {
        this.callbacks.onToast('Fichas insuficientes.');
        return;
      }
      sfx.playCoin();
      void socketClient.placeBlackjackBet(amount).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.mvpContainer.querySelector('[data-action="bj-hit"]')?.addEventListener('click', () => {
      sfx.playCardFlip();
      void socketClient.blackjackHit().then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.mvpContainer.querySelector('[data-action="bj-stand"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.blackjackStand().then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.mvpContainer.querySelector('[data-action="bj-double"]')?.addEventListener('click', () => {
      sfx.playCoin();
      void socketClient.blackjackDouble().then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });
  }

  /* ========================================================================
     3. FOGUETE (CRASH 60 FPS)
     ======================================================================== */
  private renderRocket(room: RoomState, localId: string): void {
    this.rocketScene.localId = localId;
    const rk = room.tables.rocket;
    const me = room.players[localId];
    const chips = me?.chips ?? 0;
    const myBet = rk.bets[localId];
    const isPlayingMatch = room.phase === 'playing';
    const isBetting = rk.phase === 'betting' && isPlayingMatch;
    const canBet = isBetting && !myBet && chips > 0;
    const canCashout = rk.phase === 'flying' && Boolean(myBet && myBet.cashedOutAt === null);

    const phaseLabel =
      rk.phase === 'betting'
        ? 'Preparando Decolagem'
        : rk.phase === 'flying'
          ? 'EM VOO! SALTE!'
          : 'EXPLODIU!';

    const historyHtml = rk.history
      .slice(-8)
      .reverse()
      .map((m) => {
        const cls = m >= 2 ? 'badge-green' : m < 1.3 ? 'badge-red' : 'badge-cyan';
        return `<span class="badge ${cls} mono-num">${m.toFixed(2)}x</span>`;
      })
      .join('');

    let statusBanner = '';
    if (myBet && myBet.cashedOutAt !== null) {
      statusBanner = `<div class="badge badge-green mono-num">✅ Saltou em ${myBet.cashedOutAt.toFixed(2)}x! Ganhou +${myBet.payout} 🪙</div>`;
    } else if (myBet && rk.phase === 'crashed') {
      statusBanner = `<div class="badge badge-red">💥 Tava quase, bro! Ficou no foguete (-${myBet.amount} 🪙)</div>`;
    } else if (myBet) {
      statusBanner = `<div class="badge badge-gold mono-num">Aposta ativa: ${myBet.amount} 🪙</div>`;
    }

    this.mvpContainer.innerHTML = `
      ${this.renderHeaderHtml('rocket', phaseLabel, rk.phaseEndsAt)}
      ${!isPlayingMatch ? `<div class="badge badge-gold">Aguardando partida iniciar para decolar</div>` : ''}

      <div class="rocket-stage">
        <canvas class="rocket-canvas" data-role="rocket-canvas" width="440" height="175"></canvas>
        <div class="rocket-mult-overlay ${rk.phase === 'crashed' ? 'crashed' : myBet?.cashedOutAt ? 'cashed' : ''}" data-role="rocket-mult">
          ${rk.currentMultiplier.toFixed(2)}x
        </div>
      </div>

      ${statusBanner}

      ${
        canCashout
          ? `<button type="button" class="btn-cashout-mega" data-action="rocket-cashout">
               🪂 PULAR FORA! (CASHOUT)
             </button>`
          : ''
      }

      ${
        isBetting && !myBet
          ? `
        ${this.buildChipSelectorHtml(chips)}
        <button type="button" class="btn btn-primary btn-lg" data-action="rocket-bet" ${!canBet ? 'disabled' : ''}>
          🚀 APOSTAR NO FOGUETE
        </button>
      `
          : ''
      }

      <div class="history-strip">
        <span style="font-size:0.74rem; color:var(--cream-muted); font-weight:700;">Últimos voos:</span>
        ${historyHtml || '<span style="font-size:0.74rem; color:var(--cream-muted);">—</span>'}
      </div>
    `;

    this.bindCommonEvents(chips);

    this.mvpContainer.querySelector('[data-action="rocket-bet"]')?.addEventListener('click', () => {
      const amount = this.resolveBetAmount(chips);
      if (amount <= 0) {
        this.callbacks.onToast('Fichas insuficientes.');
        return;
      }
      sfx.playCoin();
      void socketClient.placeRocketBet(amount).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.mvpContainer.querySelector('[data-action="rocket-cashout"]')?.addEventListener('click', () => {
      void socketClient.rocketCashout().then((res) => {
        if (!res.ok) {
          this.callbacks.onToast(res.error);
        } else if (res.data) {
          sfx.playWin();
          this.callbacks.onLocalWin?.(res.data.payout);
          this.callbacks.onToast(
            `Saltou em ${res.data.multiplier.toFixed(2)}x! +${res.data.payout} 🪙`,
            'info',
          );
        }
      });
    });

    this.startRocketLoop();
  }

  private startRocketLoop(): void {
    this.stopRocketLoop();
    const tick = () => {
      if (!this.room || this.lastTable !== 'rocket') return;
      this.drawRocketFrame();
      if (this.room.tables.rocket.phase === 'flying') {
        this.rocketRaf = window.requestAnimationFrame(tick);
      }
    };
    this.drawRocketFrame();
    if (this.room?.tables.rocket.phase === 'flying') {
      this.rocketRaf = window.requestAnimationFrame(tick);
    }
  }

  private stopRocketLoop(): void {
    if (this.rocketRaf !== null) {
      window.cancelAnimationFrame(this.rocketRaf);
      this.rocketRaf = null;
    }
  }

  private drawRocketFrame(): void {
    const canvas = this.mvpContainer.querySelector<HTMLCanvasElement>('[data-role="rocket-canvas"]');
    const multEl = this.mvpContainer.querySelector<HTMLElement>('[data-role="rocket-mult"]');
    if (!canvas || !multEl || !this.room) return;

    const rk = this.room.tables.rocket;
    const isTurbo = this.room.activeRuleCard?.id === 'rocket-turbo';
    const rate = isTurbo ? 0.13 : 0.085;

    let mult = rk.currentMultiplier;
    let elapsedSec = 0;
    if (rk.phase === 'flying' && rk.startedAt) {
      elapsedSec = Math.max(0, (Date.now() - rk.startedAt) / 1000);
      const predicted = Math.floor(Math.exp(rate * elapsedSec) * 100) / 100;
      mult = Math.max(1.0, Math.max(rk.currentMultiplier, predicted));
    } else if (rk.phase === 'crashed' && rk.crashPoint) {
      mult = rk.crashPoint;
      elapsedSec = Math.max(1, Math.log(Math.max(1.01, mult)) / rate);
    }

    multEl.textContent = rk.phase === 'crashed' ? `💥 ${mult.toFixed(2)}x` : `${mult.toFixed(2)}x`;
    drawRocketScene(canvas, rk, { rate, isTurbo, mult, elapsedSec, state: this.rocketScene });
  }
  private bindCommonEvents(chips: number): void {
    this.bindChipSelector(chips);
    this.mvpContainer.querySelector('[data-action="table-leave"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onLeaveTable();
    });
  }

  public dispose(): void {
    this.extraHost.unmount();
    this.stopRocketLoop();
    this.stopRouletteTicks();
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    this.root.remove();
  }
}
