import { BaseGamePanel, esc, formatChips, getGameState, getPlayerEntry } from './shared';
import type { ExtraGamePanelContext } from './types';

type LiarCard = 'A' | 'K' | 'Q' | 'JOKER';
type DominoTile = [number, number];

/* ============================================================================
   11. CARTAS DO MENTIROSO — LIAR'S BAR (cartas-mentiroso)
   ============================================================================ */
interface PvpLiarSeatView {
  playerId: string;
  playerName: string;
  antePaid: number;
  liarCardCount?: number;
  chamberUsed?: number;
  eliminated?: boolean;
}

interface PvpLiarStateView {
  id: string;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpLiarSeatView[];
  turnPlayerId: string | null;
  tableRank?: 'A' | 'K' | 'Q';
  liarLastPlay?: { playerId: string; playerName: string; count: number } | null;
  liarMustCall?: boolean;
  liarLastReveal?: {
    callerName: string;
    targetName: string;
    cards: LiarCard[];
    wasHonest: boolean;
    loserName: string;
    shotFired: boolean;
  } | null;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
}

function renderLiarCardFace(card: LiarCard, selected = false, clickable = false, idx = 0): string {
  const isJoker = card === 'JOKER';
  const color = isJoker ? '#FF2E88' : card === 'A' ? '#EF4444' : card === 'K' ? '#FFD13B' : '#00F0FF';
  const label = isJoker ? '★' : card;
  const sub = isJoker ? 'CORINGA' : card === 'A' ? 'ÁS' : card === 'K' ? 'REI' : 'DAMA';
  const cls = `liar-card-btn ${selected ? 'selected' : ''} ${clickable ? 'clickable' : ''}`;
  return `
    <button type="button" class="${cls}" data-liar-idx="${idx}" ${clickable ? '' : 'disabled'} style="--lc:${color};">
      <span class="liar-card-top">${label}</span>
      <span class="liar-card-mid">${label}</span>
      <span class="liar-card-sub">${sub}</span>
    </button>
  `;
}

export class CartasMentirosoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;
  private playMode: 'pvp' | 'solo' = 'pvp';
  private selectedIndices = new Set<number>();

  constructor() {
    super('cartas-mentiroso');
  }

  private getPvp(ctx = this.ctx): PvpLiarStateView | null {
    const raw = getGameState(ctx, 'cartas-mentiroso')?.meta?.pvp;
    if (!raw || typeof raw !== 'object') return null;
    return raw as PvpLiarStateView;
  }

  protected showChipBar(): boolean {
    const pvp = this.getPvp();
    if (this.playMode === 'pvp') return !pvp || pvp.status === 'finished';
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'cartas-mentiroso');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" style="background:rgba(90,18,36,0.22);border-color:rgba(255,46,136,0.5);" data-cm-box></div>`;
    this.stageBox = stageEl.querySelector('[data-cm-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const pvp = this.getPvp(ctx);
    const localId = ctx.localPlayer.id;
    if (
      pvp &&
      (pvp.status === 'waiting' || pvp.status === 'active') &&
      pvp.seats.some((s) => s.playerId === localId)
    ) {
      this.playMode = 'pvp';
    }

    const modeTabs = `
      <div class="pvp-mode-tabs">
        <button type="button" class="eg-pill-btn ${this.playMode === 'pvp' ? 'active-gold' : ''}" data-cm-mode="pvp">
          🔫 Mesa PvP (até 4)${pvp && pvp.status !== 'finished' ? ` · ${pvp.seats.length}/4` : ''}
        </button>
        <button type="button" class="eg-pill-btn ${this.playMode === 'solo' ? 'active-gold' : ''}" data-cm-mode="solo">
          🤖 Duelo vs Zé Mentiroso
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
      tableRank?: 'A' | 'K' | 'Q';
      playerCards?: LiarCard[];
      zeCardsCount?: number;
      playerChamberUsed?: number;
      zeChamberUsed?: number;
      lastPlay?: { by: 'player' | 'ze'; count: number } | null;
      mustCallLiar?: boolean;
    }>(ctx, 'cartas-mentiroso');

    const bet = this.resolveBetAmount();
    const isPlaying = entry?.stage === 'playing';
    const cards = entry?.playerCards ?? [];
    for (const idx of [...this.selectedIndices]) {
      if (idx < 0 || idx >= cards.length) this.selectedIndices.delete(idx);
    }

    if (isPlaying && entry) {
      const canPlayCards = !entry.mustCallLiar && cards.length > 0 && this.selectedIndices.size >= 1 && this.selectedIndices.size <= 3;
      const canCallLiar = entry.lastPlay?.by === 'ze';
      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold">🎯 CARTA DA MESA: ${esc(entry.tableRank ?? 'A')}</span>
          <span class="badge badge-magenta">🔫 Você: ${entry.playerChamberUsed ?? 0}/6 · Zé: ${entry.zeChamberUsed ?? 0}/6</span>
        </div>
        <div class="eg-box" style="padding:8px;">
          <div class="eg-row">
            <span class="field-label" style="margin:0;">Zé Mentiroso (${entry.zeCardsCount ?? 0} cartas)</span>
            <span class="badge badge-dark">${entry.lastPlay ? `Desceu ${entry.lastPlay.count}× fechado` : 'Sua vez de abrir'}</span>
          </div>
        </div>
        <div class="eg-box" style="padding:8px;">
          <div class="eg-row">
            <span class="field-label" style="margin:0;">Suas Cartas (selecione 1–3)</span>
            <span class="badge badge-cyan mono-num">${this.selectedIndices.size}/3 sel.</span>
          </div>
          <div class="liar-hand-row">
            ${cards.map((c, idx) => renderLiarCardFace(c, this.selectedIndices.has(idx), !entry.mustCallLiar, idx)).join('')}
          </div>
        </div>
        <div class="eg-grid-2">
          <button type="button" class="btn btn-primary" data-cm-solo-play ${canPlayCards && !this.pending ? '' : 'disabled'}>
            🃏 Descer (${this.selectedIndices.size}× "${entry.tableRank}")
          </button>
          <button type="button" class="btn btn-red" data-cm-solo-call ${canCallLiar && !this.pending ? '' : 'disabled'}>
            🚨 MENTIROSO!
          </button>
        </div>
      `;

      this.bindModeTabs();
      this.stageBox.querySelectorAll<HTMLButtonElement>('[data-liar-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.liarIdx);
          if (this.selectedIndices.has(idx)) {
            this.selectedIndices.delete(idx);
          } else if (this.selectedIndices.size < 3) {
            this.selectedIndices.add(idx);
          }
          ctx.playSfx('click');
          this.syncStage(ctx);
        });
      });
      this.stageBox.querySelector('[data-cm-solo-play]')?.addEventListener('click', () => {
        const indices = [...this.selectedIndices];
        this.selectedIndices.clear();
        void this.sendAction('play_cards', { data: { indices }, sfx: 'card' });
      });
      this.stageBox.querySelector('[data-cm-solo-call]')?.addEventListener('click', () => {
        this.selectedIndices.clear();
        void this.sendAction('call_liar', { sfx: 'allin' });
      });
      return;
    }

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold">Estilo Liar's Bar (A · K · Q + Coringa)</span>
        <span class="badge badge-magenta">Roleta Russa 🔫</span>
      </div>
      <p style="font-size:0.8rem;color:var(--cream-muted);margin:0;">
        Desça 1 a 3 cartas dizendo que são a Carta da Mesa (Coringas valem tudo!). Quem for pego mentindo — ou duvidar errado — puxa o gatilho!
      </p>
      <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-cm-solo-start ${this.canAffordBet() ? '' : 'disabled'}>
        🃏 ENCARAR ZÉ MENTIROSO (${formatChips(bet)})
      </button>
    `;
    this.bindModeTabs();
    this.stageBox.querySelector('[data-cm-solo-start]')?.addEventListener('click', () => {
      this.selectedIndices.clear();
      void this.sendAction('start', { amount: bet, sfx: 'card', suppressResultSfx: true });
    });
  }

  private bindModeTabs(): void {
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-cm-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.playMode = btn.dataset.cmMode as 'pvp' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderPvpStage(ctx: ExtraGamePanelContext, pvp: PvpLiarStateView | null, modeTabs: string): void {
    const localId = ctx.localPlayer.id;
    const bet = this.resolveBetAmount();
    const mySeat = pvp?.seats.find((s) => s.playerId === localId);
    const priv =
      ctx.pvpPrivate?.gameId === 'cartas-mentiroso' && pvp && ctx.pvpPrivate.matchId === pvp.id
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
                    <span class="badge ${isWin ? 'badge-gold' : 'badge-red'}">${isWin ? '🏆 SOBREVIVEU' : '💀 BANG!'}</span>
                  </div>
                </div>
              `;
            })
            .join('')
        : '';

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold">Cartas do Mentiroso PvP (2–4 jogadores)</span>
          <span class="badge badge-magenta">100% do pote pro último vivo!</span>
        </div>
        ${pvp ? `<div style="font-size:0.82rem;font-weight:800;color:var(--gold);">${esc(pvp.headline)}</div>` : ''}
        ${seatsHtml ? `<div class="pvp-seats-grid">${seatsHtml}</div>` : ''}
        <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-cm-pvp-create ${this.canAffordBet() ? '' : 'disabled'}>
          🔫 ABRIR MESA LIAR'S BAR (${formatChips(bet)})
        </button>
      `;
      this.stageBox.querySelector('[data-cm-pvp-create]')?.addEventListener('click', () => {
        this.selectedIndices.clear();
        void this.sendAction('pvp_create', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    const seatsHtml = pvp.seats
      .map((s) => {
        const isTurn = pvp.status === 'active' && pvp.turnPlayerId === s.playerId;
        return `
          <div class="pvp-seat-card ${isTurn ? 'is-turn' : ''} ${s.eliminated ? 'is-out' : ''}">
            <div class="eg-row">
              <strong>${esc(s.playerName)}${s.playerId === localId ? ' (Você)' : ''}</strong>
              <span class="badge ${s.eliminated ? 'badge-red' : isTurn ? 'badge-gold' : 'badge-dark'}">
                ${s.eliminated ? '💥 Fora' : isTurn ? 'Sua Vez' : `${s.liarCardCount ?? 5} cartas`}
              </span>
            </div>
            <span class="mono-num" style="font-size:0.72rem;color:var(--cream-muted);">🔫 Gatilho: ${s.chamberUsed ?? 0}/6</span>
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
              ? `<button type="button" class="btn btn-green" data-cm-pvp-join ${pvp.seats.length >= 4 || ctx.localPlayer.chips < pvp.ante ? 'disabled' : ''}>
                   🪑 Entrar (${formatChips(pvp.ante)})
                 </button>`
              : `<button type="button" class="btn btn-primary" data-cm-pvp-start ${canStart ? '' : 'disabled'}>
                   ${isHost ? (pvp.seats.length < 2 ? '⏳ Aguardando +1 jogador' : `🔫 Dar Cartas (${pvp.seats.length} jog.)`) : `⏳ Host: ${esc(pvp.hostName)}`}
                 </button>`
          }
          ${mySeat ? `<button type="button" class="btn btn-red" data-cm-pvp-leave>Sair & Reembolsar</button>` : '<span></span>'}
        </div>
      `;
      this.stageBox.querySelector('[data-cm-pvp-join]')?.addEventListener('click', () => {
        void this.sendAction('pvp_join', { sfx: 'coin', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-cm-pvp-start]')?.addEventListener('click', () => {
        this.selectedIndices.clear();
        void this.sendAction('pvp_start', { sfx: 'card', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-cm-pvp-leave]')?.addEventListener('click', () => {
        void this.sendAction('pvp_leave', { sfx: 'click', suppressResultSfx: true });
      });
      return;
    }

    const myCards = priv?.liarCards ?? [];
    for (const idx of [...this.selectedIndices]) {
      if (idx < 0 || idx >= myCards.length) this.selectedIndices.delete(idx);
    }
    const isMyTurn = pvp.turnPlayerId === localId && !mySeat?.eliminated;
    const canPlay = isMyTurn && !pvp.liarMustCall && this.selectedIndices.size >= 1 && this.selectedIndices.size <= 3;
    const canCall = isMyTurn && Boolean(pvp.liarLastPlay);

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · 🎯 CARTA: "${esc(pvp.tableRank ?? 'A')}"</span>
        <span class="badge badge-magenta">${pvp.liarLastPlay ? `${esc(pvp.liarLastPlay.playerName)} baixou ${pvp.liarLastPlay.count}×` : 'Ninguém baixou ainda'}</span>
      </div>
      ${
        pvp.liarLastReveal
          ? `<div style="font-size:0.75rem;color:var(--neon-cyan);">
               Último blefe (${esc(pvp.liarLastReveal.targetName)}): ${pvp.liarLastReveal.cards.join(', ')} → ${esc(pvp.liarLastReveal.loserName)} puxou gatilho ${pvp.liarLastReveal.shotFired ? '💥 BANG!' : '*CLICK*'}
             </div>`
          : ''
      }
      <div class="pvp-seats-grid">${seatsHtml}</div>
      ${
        mySeat && !mySeat.eliminated
          ? `<div class="eg-box" style="padding:8px;">
               <div class="eg-row">
                 <span class="field-label" style="margin:0;">Suas Cartas (selecione 1–3)</span>
                 <span class="badge badge-cyan mono-num">${this.selectedIndices.size}/3</span>
               </div>
               <div class="liar-hand-row">
                 ${myCards.map((c, idx) => renderLiarCardFace(c, this.selectedIndices.has(idx), isMyTurn && !pvp.liarMustCall, idx)).join('')}
               </div>
             </div>
             <div class="eg-grid-2">
               <button type="button" class="btn btn-primary" data-cm-pvp-play ${canPlay && !this.pending ? '' : 'disabled'}>
                 🃏 Descer (${this.selectedIndices.size}× "${pvp.tableRank ?? 'A'}")
               </button>
               <button type="button" class="btn btn-red" data-cm-pvp-call ${canCall && !this.pending ? '' : 'disabled'}>
                 🚨 MENTIROSO!
               </button>
             </div>`
          : `<div class="badge badge-dark">${mySeat ? '💀 Você caiu no gatilho! Assistindo...' : '👀 Assistindo a mesa PvP'}</div>`
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-liar-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.liarIdx);
        if (this.selectedIndices.has(idx)) {
          this.selectedIndices.delete(idx);
        } else if (this.selectedIndices.size < 3) {
          this.selectedIndices.add(idx);
        }
        ctx.playSfx('click');
        this.syncStage(ctx);
      });
    });
    this.stageBox.querySelector('[data-cm-pvp-play]')?.addEventListener('click', () => {
      const indices = [...this.selectedIndices];
      this.selectedIndices.clear();
      void this.sendAction('pvp_play_cards', { data: { indices }, sfx: 'card' });
    });
    this.stageBox.querySelector('[data-cm-pvp-call]')?.addEventListener('click', () => {
      this.selectedIndices.clear();
      void this.sendAction('pvp_call_liar', { sfx: 'allin' });
    });
  }
}

/* ============================================================================
   12. DOMINÓ DE BOTECO ONLINE (domino-boteco)
   ============================================================================ */
interface PvpDominoSeatView {
  playerId: string;
  playerName: string;
  antePaid: number;
  dominoCount?: number;
  eliminated?: boolean;
}

interface PvpDominoStateView {
  id: string;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpDominoSeatView[];
  turnPlayerId: string | null;
  dominoBoard?: DominoTile[];
  dominoLeftEnd?: number | null;
  dominoRightEnd?: number | null;
  dominoBoneyardCount?: number;
  winnerId: string | null;
  winnerIds?: string[];
  winnerName: string | null;
  headline: string;
}

function renderPipGrid(val: number): string {
  // 3x3 positions (0..8)
  const masks: Record<number, number[]> = {
    0: [],
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };
  const on = new Set(masks[val] ?? []);
  return `<div class="domino-pip-grid">${Array.from({ length: 9 }, (_, i) => `<span class="domino-pip ${on.has(i) ? 'on' : ''}"></span>`).join('')}</div>`;
}

function renderBoardTile(tile: DominoTile): string {
  return `
    <div class="domino-tile on-board" aria-label="Peça ${tile[0]} por ${tile[1]}">
      <div class="domino-half">${renderPipGrid(tile[0])}</div>
      <div class="domino-sep"></div>
      <div class="domino-half">${renderPipGrid(tile[1])}</div>
    </div>
  `;
}

function fitsSide(tile: DominoTile, endVal: number | null): boolean {
  if (endVal === null) return true;
  return tile[0] === endVal || tile[1] === endVal;
}

export class DominoBotecoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;
  private playMode: 'pvp' | 'solo' = 'pvp';

  constructor() {
    super('domino-boteco');
  }

  private getPvp(ctx = this.ctx): PvpDominoStateView | null {
    const raw = getGameState(ctx, 'domino-boteco')?.meta?.pvp;
    if (!raw || typeof raw !== 'object') return null;
    return raw as PvpDominoStateView;
  }

  protected showChipBar(): boolean {
    const pvp = this.getPvp();
    if (this.playMode === 'pvp') return !pvp || pvp.status === 'finished';
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'domino-boteco');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) dock.classList.add('table-dock--wide');
    stageEl.innerHTML = `<div class="eg-box" style="background:rgba(20,60,40,0.28);border-color:var(--gold);" data-dom-box></div>`;
    this.stageBox = stageEl.querySelector('[data-dom-box]') as HTMLElement;
  }

  protected onCleanup(): void {
    const dock = this.container.closest('.table-dock');
    if (dock instanceof HTMLElement) dock.classList.remove('table-dock--wide');
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const pvp = this.getPvp(ctx);
    const localId = ctx.localPlayer.id;
    if (
      pvp &&
      (pvp.status === 'waiting' || pvp.status === 'active') &&
      pvp.seats.some((s) => s.playerId === localId)
    ) {
      this.playMode = 'pvp';
    }

    const modeTabs = `
      <div class="pvp-mode-tabs">
        <button type="button" class="eg-pill-btn ${this.playMode === 'pvp' ? 'active-gold' : ''}" data-dom-mode="pvp">
          🁣 Mesa PvP (até 4)${pvp && pvp.status !== 'finished' ? ` · ${pvp.seats.length}/4` : ''}
        </button>
        <button type="button" class="eg-pill-btn ${this.playMode === 'solo' ? 'active-gold' : ''}" data-dom-mode="solo">
          🤖 X1 vs Zé do Dominó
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
      board?: DominoTile[];
      leftEnd?: number | null;
      rightEnd?: number | null;
      playerTiles?: DominoTile[];
      zeTilesCount?: number;
      boneyardCount?: number;
    }>(ctx, 'domino-boteco');

    const bet = this.resolveBetAmount();
    if (entry?.stage === 'playing') {
      const board = entry.board ?? [];
      const tiles = entry.playerTiles ?? [];
      const leftEnd = entry.leftEnd ?? null;
      const rightEnd = entry.rightEnd ?? null;
      const hasPlayable = tiles.some(
        (t) => fitsSide(t, leftEnd) || fitsSide(t, rightEnd),
      );
      const boneyard = entry.boneyardCount ?? 0;

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold mono-num">Pontas: ${leftEnd ?? '—'} ⇄ ${rightEnd ?? '—'}</span>
          <span class="badge badge-cyan">Zé: ${entry.zeTilesCount ?? 0} pedras · Monte: ${boneyard}</span>
        </div>
        <div class="domino-board">
          ${board.length > 0 ? board.map((t) => renderBoardTile(t)).join('') : '<span style="font-size:0.78rem;color:var(--cream-muted);">Mesa vazia — clique em uma peça abaixo para começar!</span>'}
        </div>
        <div class="domino-hand-row">
          ${tiles.map((t, i) => this.renderHandTileControls(t, i, leftEnd, rightEnd, true)).join('')}
        </div>
        <div class="eg-grid-2">
          <button type="button" class="btn btn-cyan btn-sm" data-dom-solo-draw ${!hasPlayable && boneyard > 0 && !this.pending ? '' : 'disabled'}>
            🛒 Comprar (${boneyard})
          </button>
          <button type="button" class="btn btn-red btn-sm" data-dom-solo-pass ${!hasPlayable && boneyard === 0 && !this.pending ? '' : 'disabled'}>
            ⏭️ Passar Vez
          </button>
        </div>
      `;

      this.bindModeTabs();
      this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dom-play-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tileIndex = Number(btn.dataset.domPlayIdx);
          const side = (btn.dataset.domSide as 'left' | 'right') || 'right';
          void this.sendAction('play_tile', { data: { tileIndex, side }, sfx: 'click' });
        });
      });
      this.stageBox.querySelector('[data-dom-solo-draw]')?.addEventListener('click', () => {
        void this.sendAction('draw_tile', { sfx: 'card' });
      });
      this.stageBox.querySelector('[data-dom-solo-pass]')?.addEventListener('click', () => {
        void this.sendAction('pass_turn', { sfx: 'click' });
      });
      return;
    }

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold">Dominó de Boteco (28 peças)</span>
        <span class="badge badge-green">Bate primeiro = 1.95x</span>
      </div>
      <p style="font-size:0.8rem;color:var(--cream-muted);margin:0;">
        7 pedras na mão. Encaixe nas pontas da mesa; se não tiver, compre do monte. Quem bater primeiro ou tiver menos pontos se trancar ganha!
      </p>
      <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-dom-solo-start ${this.canAffordBet() ? '' : 'disabled'}>
        🁣 JOGAR X1 VS ZÉ DO DOMINÓ (${formatChips(bet)})
      </button>
    `;
    this.bindModeTabs();
    this.stageBox.querySelector('[data-dom-solo-start]')?.addEventListener('click', () => {
      void this.sendAction('start', { amount: bet, sfx: 'coin', suppressResultSfx: true });
    });
  }

  private renderHandTileControls(
    tile: DominoTile,
    idx: number,
    leftEnd: number | null,
    rightEnd: number | null,
    canAct: boolean,
  ): string {
    const empty = leftEnd === null || rightEnd === null;
    const fitL = fitsSide(tile, leftEnd);
    const fitR = fitsSide(tile, rightEnd);
    const playable = canAct && (empty || fitL || fitR);

    if (!playable) {
      return `
        <div class="domino-hand-item disabled">
          <div class="domino-tile hand">
            <div class="domino-half">${renderPipGrid(tile[0])}</div>
            <div class="domino-sep"></div>
            <div class="domino-half">${renderPipGrid(tile[1])}</div>
          </div>
        </div>
      `;
    }

    if (empty || (fitL && !fitR) || (!fitL && fitR) || leftEnd === rightEnd) {
      const side = fitL && !fitR ? 'left' : 'right';
      return `
        <button type="button" class="domino-hand-item playable" data-dom-play-idx="${idx}" data-dom-side="${side}" title="Jogar [${tile[0]}|${tile[1]}]">
          <div class="domino-tile hand">
            <div class="domino-half">${renderPipGrid(tile[0])}</div>
            <div class="domino-sep"></div>
            <div class="domino-half">${renderPipGrid(tile[1])}</div>
          </div>
        </button>
      `;
    }

    // Fits both distinct ends: show tile + Left/Right quick side buttons
    return `
      <div class="domino-hand-item playable both">
        <div class="domino-tile hand">
          <div class="domino-half">${renderPipGrid(tile[0])}</div>
          <div class="domino-sep"></div>
          <div class="domino-half">${renderPipGrid(tile[1])}</div>
        </div>
        <div class="domino-side-btns">
          <button type="button" class="domino-side-btn" data-dom-play-idx="${idx}" data-dom-side="left" title="Colocar na esquerda (${leftEnd})">⬅️</button>
          <button type="button" class="domino-side-btn" data-dom-play-idx="${idx}" data-dom-side="right" title="Colocar na direita (${rightEnd})">➡️</button>
        </div>
      </div>
    `;
  }

  private bindModeTabs(): void {
    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dom-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        this.playMode = btn.dataset.domMode as 'pvp' | 'solo';
        this.syncStage(this.ctx);
      });
    });
  }

  private renderPvpStage(ctx: ExtraGamePanelContext, pvp: PvpDominoStateView | null, modeTabs: string): void {
    const localId = ctx.localPlayer.id;
    const bet = this.resolveBetAmount();
    const mySeat = pvp?.seats.find((s) => s.playerId === localId);
    const priv =
      ctx.pvpPrivate?.gameId === 'domino-boteco' && pvp && ctx.pvpPrivate.matchId === pvp.id
        ? ctx.pvpPrivate
        : null;

    if (!pvp || pvp.status === 'finished') {
      const board = pvp?.dominoBoard ?? [];
      const seatsHtml = pvp
        ? pvp.seats
            .map((s) => {
              const isWin = pvp.winnerIds?.includes(s.playerId) || pvp.winnerId === s.playerId;
              return `
                <div class="pvp-seat-card ${isWin ? 'is-winner' : ''}">
                  <div class="eg-row">
                    <strong>${esc(s.playerName)}</strong>
                    <span class="badge ${isWin ? 'badge-gold' : 'badge-dark'}">${isWin ? '🏆 BATEU!' : `${s.dominoCount ?? 0} pedras`}</span>
                  </div>
                </div>
              `;
            })
            .join('')
        : '';

      this.stageBox.innerHTML = `
        ${modeTabs}
        <div class="eg-row">
          <span class="badge badge-gold">Dominó Online PvP (2–4 jogadores)</span>
          <span class="badge badge-cyan">28 peças · Pote 100% entre jogadores</span>
        </div>
        ${pvp ? `<div style="font-size:0.82rem;font-weight:800;color:var(--gold);">${esc(pvp.headline)}</div>` : ''}
        ${board.length > 0 ? `<div class="domino-board">${board.map((t) => renderBoardTile(t)).join('')}</div>` : ''}
        ${seatsHtml ? `<div class="pvp-seats-grid">${seatsHtml}</div>` : ''}
        <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-dom-pvp-create ${this.canAffordBet() ? '' : 'disabled'}>
          🁣 ABRIR MESA DE DOMINÓ PvP (${formatChips(bet)})
        </button>
      `;
      this.stageBox.querySelector('[data-dom-pvp-create]')?.addEventListener('click', () => {
        void this.sendAction('pvp_create', { amount: bet, sfx: 'coin', suppressResultSfx: true });
      });
      return;
    }

    const seatsHtml = pvp.seats
      .map((s) => {
        const isTurn = pvp.status === 'active' && pvp.turnPlayerId === s.playerId;
        return `
          <div class="pvp-seat-card ${isTurn ? 'is-turn' : ''}">
            <div class="eg-row">
              <strong>${esc(s.playerName)}${s.playerId === localId ? ' (Você)' : ''}</strong>
              <span class="badge ${isTurn ? 'badge-gold' : 'badge-dark'}">
                ${isTurn ? 'Sua Vez' : `${s.dominoCount ?? 7} pedras`}
              </span>
            </div>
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
              ? `<button type="button" class="btn btn-green" data-dom-pvp-join ${pvp.seats.length >= 4 || ctx.localPlayer.chips < pvp.ante ? 'disabled' : ''}>
                   🪑 Entrar (${formatChips(pvp.ante)})
                 </button>`
              : `<button type="button" class="btn btn-primary" data-dom-pvp-start ${canStart ? '' : 'disabled'}>
                   ${isHost ? (pvp.seats.length < 2 ? '⏳ Aguardando +1 jogador' : `🁣 Distribuir Pedras (${pvp.seats.length} jog.)`) : `⏳ Host: ${esc(pvp.hostName)}`}
                 </button>`
          }
          ${mySeat ? `<button type="button" class="btn btn-red" data-dom-pvp-leave>Sair & Reembolsar</button>` : '<span></span>'}
        </div>
      `;
      this.stageBox.querySelector('[data-dom-pvp-join]')?.addEventListener('click', () => {
        void this.sendAction('pvp_join', { sfx: 'coin', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-dom-pvp-start]')?.addEventListener('click', () => {
        void this.sendAction('pvp_start', { sfx: 'click', suppressResultSfx: true });
      });
      this.stageBox.querySelector('[data-dom-pvp-leave]')?.addEventListener('click', () => {
        void this.sendAction('pvp_leave', { sfx: 'click', suppressResultSfx: true });
      });
      return;
    }

    const board = pvp.dominoBoard ?? [];
    const leftEnd = pvp.dominoLeftEnd ?? null;
    const rightEnd = pvp.dominoRightEnd ?? null;
    const boneyard = pvp.dominoBoneyardCount ?? 0;
    const isMyTurn = pvp.turnPlayerId === localId;
    const myTiles = priv?.dominoTiles ?? [];
    const hasPlayable = myTiles.some((t) => fitsSide(t, leftEnd) || fitsSide(t, rightEnd));

    this.stageBox.innerHTML = `
      ${modeTabs}
      <div class="eg-row">
        <span class="badge badge-gold mono-num">Pote: ${formatChips(pvp.pot)} · Pontas: ${leftEnd ?? '—'} ⇄ ${rightEnd ?? '—'}</span>
        <span class="badge badge-cyan">Monte: ${boneyard}</span>
      </div>
      <div class="pvp-seats-grid">${seatsHtml}</div>
      <div class="domino-board">
        ${board.length > 0 ? board.map((t) => renderBoardTile(t)).join('') : '<span style="font-size:0.78rem;color:var(--cream-muted);">Mesa vazia — aguardando a primeira pedra!</span>'}
      </div>
      ${
        mySeat
          ? `<div class="domino-hand-row">
               ${myTiles.map((t, i) => this.renderHandTileControls(t, i, leftEnd, rightEnd, isMyTurn && !this.pending)).join('')}
             </div>
             <div class="eg-grid-2">
               <button type="button" class="btn btn-cyan btn-sm" data-dom-pvp-draw ${isMyTurn && !hasPlayable && boneyard > 0 && !this.pending ? '' : 'disabled'}>
                 🛒 Comprar do Monte (${boneyard})
               </button>
               <button type="button" class="btn btn-red btn-sm" data-dom-pvp-pass ${isMyTurn && !hasPlayable && boneyard === 0 && !this.pending ? '' : 'disabled'}>
                 ⏭️ Passar Vez
               </button>
             </div>`
          : `<div class="badge badge-dark">👀 Assistindo o Dominó PvP</div>`
      }
    `;

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-dom-play-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tileIndex = Number(btn.dataset.domPlayIdx);
        const side = (btn.dataset.domSide as 'left' | 'right') || 'right';
        void this.sendAction('pvp_play_tile', { data: { tileIndex, side }, sfx: 'click' });
      });
    });
    this.stageBox.querySelector('[data-dom-pvp-draw]')?.addEventListener('click', () => {
      void this.sendAction('pvp_draw_tile', { sfx: 'card' });
    });
    this.stageBox.querySelector('[data-dom-pvp-pass]')?.addEventListener('click', () => {
      void this.sendAction('pvp_pass_turn', { sfx: 'click' });
    });
  }
}
