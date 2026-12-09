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
   9. PÔQUER DE GALPÃO - 3 CARTAS (poquer-galpao)
   ============================================================================ */
export class PoquerGalpaoPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;

  constructor() {
    super('poquer-galpao');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'poquer-galpao');
    return entry?.stage !== 'dealt';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" style="background:rgba(22,163,74,0.16);border-color:var(--felt-green);" data-pg-box></div>`;
    this.stageBox = stageEl.querySelector('[data-pg-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      playerCards?: CardShape[];
      playerRank?: string;
    }>(ctx, 'poquer-galpao');

    const details = (this.localResult?.details ?? getGameState(ctx, 'poquer-galpao')?.lastResult?.details ?? {}) as {
      playerCards?: CardShape[];
      donoCards?: CardShape[];
      playerRank?: string;
      donoRank?: string;
    };

    const isDealt = entry?.stage === 'dealt';
    const myCards = isDealt ? entry?.playerCards ?? [] : details.playerCards ?? [];
    const donoCards = isDealt
      ? [{ hidden: true }, { hidden: true }, { hidden: true }]
      : details.donoCards ?? [{ hidden: true }, { hidden: true }, { hidden: true }];
    const myRank = isDealt ? entry?.playerRank : details.playerRank;
    const donoRank = isDealt ? '???' : details.donoRank;

    const bet = this.resolveBetAmount();

    this.stageBox.innerHTML = `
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
          <span class="field-label" style="margin:0;">Sua Mão (3 Cartas)</span>
          <span class="badge ${myRank ? 'badge-cyan' : 'badge-dark'}">${esc(myRank ?? 'Pronto')}</span>
        </div>
        <div class="cards-row" style="justify-content:center;">
          ${
            myCards.length > 0
              ? myCards.map((c) => renderCardHtml(c)).join('')
              : [0, 1, 2].map(() => renderCardHtml({ hidden: true })).join('')
          }
        </div>
      </div>

      ${
        isDealt
          ? `
            <div class="eg-grid-2">
              <button type="button" class="btn btn-green" data-pg-act="play" data-eg-primary ${this.pending ? 'disabled' : ''}>
                💰 PAGAR & MOSTRAR
              </button>
              <button type="button" class="btn btn-red" data-pg-act="fold" ${this.pending ? 'disabled' : ''}>
                🏃 CORRER (Fold)
              </button>
            </div>
          `
          : `
            <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-pg-deal ${this.canAffordBet() ? '' : 'disabled'}>
              🃏 DAR 3 CARTAS (${formatChips(bet)})
            </button>
          `
      }
    `;

    this.stageBox.querySelector<HTMLButtonElement>('[data-pg-deal]')?.addEventListener('click', () => {
      void this.sendAction('deal', { amount: bet, sfx: 'card', suppressResultSfx: true });
    });

    this.stageBox.querySelectorAll<HTMLButtonElement>('[data-pg-act]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.sendAction(btn.dataset.pgAct!, { sfx: 'card' });
      });
    });
  }
}

/* ============================================================================
   10. PASSA A BOMBA - CARTA MALDITA (passa-a-bomba)
   ============================================================================ */
export class PassaBombaPanel extends BaseGamePanel {
  private stageBox!: HTMLElement;

  constructor() {
    super('passa-a-bomba');
  }

  protected showChipBar(): boolean {
    const entry = getPlayerEntry<{ stage?: string }>(this.ctx, 'passa-a-bomba');
    return entry?.stage !== 'playing';
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `<div class="eg-box" data-pb-box></div>`;
    this.stageBox = stageEl.querySelector('[data-pb-box]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.stageBox) return;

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
}
