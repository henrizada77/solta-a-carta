import {
  BaseGamePanel,
  esc,
  formatChips,
  getGameState,
  getPlayerEntry,
} from './shared';
import type { ExtraGamePanelContext } from './types';

interface WheelSlice {
  id: string;
  label: string;
  short: string;
  color: string;
  textColor?: string;
}

function buildWheelSvg(
  slices: readonly WheelSlice[],
  radius = 86,
  bannedId?: string | null,
  highlightId?: string | null,
): string {
  const cx = 100;
  const cy = 100;
  const n = Math.max(1, slices.length);
  const step = (Math.PI * 2) / n;

  const paths = slices
    .map((slice, idx) => {
      const a0 = -Math.PI / 2 + idx * step;
      const a1 = a0 + step;
      const x0 = cx + Math.cos(a0) * radius;
      const y0 = cy + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius;
      const y1 = cy + Math.sin(a1) * radius;
      const mid = (a0 + a1) / 2;
      const tx = cx + Math.cos(mid) * (radius * 0.64);
      const ty = cy + Math.sin(mid) * (radius * 0.64);
      const rotDeg = ((mid * 180) / Math.PI) + 90;

      const isBanned = Boolean(bannedId && slice.id === bannedId);
      const isHighlight = Boolean(highlightId && slice.id === highlightId);
      const fill = isBanned ? '#27272A' : slice.color;
      const stroke = isHighlight ? '#00F0FF' : '#0B0516';
      const strokeW = isHighlight ? 3.2 : 1.8;

      return `
        <g class="eg-wheel-slice" data-wheel-slice="${esc(slice.id)}">
          <path d="M ${cx} ${cy} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z"
            fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}" />
          <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}"
            fill="${isBanned ? '#A1A1AA' : (slice.textColor ?? '#FFF8E7')}"
            font-size="${n > 9 ? '8.2' : '9.2'}"
            font-weight="800"
            font-family="JetBrains Mono, monospace"
            text-anchor="middle"
            dominant-baseline="middle"
            transform="rotate(${rotDeg.toFixed(1)} ${tx.toFixed(2)} ${ty.toFixed(2)})">
            ${esc(isBanned ? 'BAN' : slice.short)}
          </text>
        </g>
      `;
    })
    .join('');

  const bulbs = Array.from({ length: 16 }, (_, b) => {
    const ba = (b / 16) * Math.PI * 2;
    const bx = cx + Math.cos(ba) * (radius + 5);
    const by = cy + Math.sin(ba) * (radius + 5);
    return `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.2" fill="${b % 2 === 0 ? '#FFF8E7' : '#00F0FF'}" />`;
  }).join('');

  return `
    <svg class="eg-wheel-svg" viewBox="0 0 200 200" width="176" height="176" data-wheel-svg>
      <circle cx="${cx}" cy="${cy}" r="${radius + 8}" fill="#140B24" stroke="#FFD13B" stroke-width="3.5" />
      ${paths}
      ${bulbs}
      <circle cx="${cx}" cy="${cy}" r="16" fill="#140B24" stroke="#FFD13B" stroke-width="3" />
      <text x="${cx}" y="${cy + 1}" fill="#FFD13B" font-size="11" font-weight="800" text-anchor="middle" dominant-baseline="middle">★</text>
    </svg>
  `;
}

function targetAngleForSlice(currentAngle: number, sliceIndex: number, totalSlices: number): number {
  const safeTotal = Math.max(1, totalSlices);
  const safeIdx = ((sliceIndex % safeTotal) + safeTotal) % safeTotal;
  const sliceDeg = 360 / safeTotal;
  const centerOffset = safeIdx * sliceDeg + sliceDeg / 2;
  const desiredMod = (360 - centerOffset) % 360;
  const currentMod = ((currentAngle % 360) + 360) % 360;
  let delta = desiredMod - currentMod;
  if (delta < 0) delta += 360;
  return currentAngle + 360 * 4 + delta;
}

/* ============================================================================
   1. ROLETA DO CAOS (chaos-roulette)
   ============================================================================ */
const DEFAULT_CHAOS_SLICES: readonly WheelSlice[] = [
  { id: 'mult4x', label: '4x Caos', short: '4x!', color: '#00F0FF', textColor: '#0B0516' },
  { id: 'confisca', label: 'Dono Confisca', short: 'CONFISCA', color: '#FF3B30' },
  { id: '2x', label: 'Dobrou 2x', short: '2x', color: '#16A34A' },
  { id: 'imposto', label: 'Imposto Líder', short: 'IMPOSTO', color: '#9333EA' },
  { id: 'mult8x', label: '8x Insano', short: '8x!!', color: '#FFD13B', textColor: '#0B0516' },
  { id: 'dobra_nada', label: 'Dobra ou Nada 3x', short: '3x!', color: '#FF2E88' },
  { id: 'salvo', label: 'Salvo 1.2x', short: '1.2x', color: '#22C55E', textColor: '#0B0516' },
  { id: 'nada', label: 'Nada (0x)', short: '0x', color: '#64748B' },
];

const BAN_OPTIONS: readonly { id: 'none' | 'confisca' | 'imposto' | 'nada'; label: string }[] = [
  { id: 'none', label: 'Sem Ban (0%)' },
  { id: 'confisca', label: 'Banir Confisca (-22%)' },
  { id: 'imposto', label: 'Banir Imposto (-22%)' },
  { id: 'nada', label: 'Banir Nada (-22%)' },
];

const CHAOS_COLORS = ['#FF3B30', '#16A34A', '#9333EA', '#00F0FF', '#FF2E88', '#22C55E', '#FFD13B', '#0284C7'];

export class ChaosRoulettePanel extends BaseGamePanel {
  private banSector: 'none' | 'confisca' | 'imposto' | 'nada' = 'confisca';
  private betFocus = 'any';
  private wheelAngle = 0;
  private spinning = false;
  private wheelBox!: HTMLElement;
  private controlsBox!: HTMLElement;

  constructor() {
    super('chaos-roulette');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box">
        <div class="eg-wheel-wrap">
          <div class="eg-wheel-pointer${this.spinning ? ' is-spinning' : ''}"></div>
          <div data-chaos-wheel>${buildWheelSvg(DEFAULT_CHAOS_SLICES, 86, this.banSector)}</div>
        </div>
        <div data-chaos-controls></div>
      </div>
    `;
    this.wheelBox = stageEl.querySelector('[data-chaos-wheel]') as HTMLElement;
    this.controlsBox = stageEl.querySelector('[data-chaos-controls]') as HTMLElement;
  }

  private getSlices(ctx: ExtraGamePanelContext): readonly WheelSlice[] {
    const metaSectors = getGameState(ctx, 'chaos-roulette')?.meta?.sectors;
    if (Array.isArray(metaSectors) && metaSectors.length > 0) {
      return metaSectors.map((raw, idx) => {
        const s = raw as { id?: string; label?: string; short?: string; multiplier?: number };
        const id = String(s.id ?? idx);
        const label = String(s.label ?? id);
        const short = s.short ?? (typeof s.multiplier === 'number' ? `${s.multiplier}x` : label.slice(0, 7).toUpperCase());
        const color = CHAOS_COLORS[idx % CHAOS_COLORS.length];
        return {
          id,
          label,
          short,
          color,
          textColor: color === '#00F0FF' || color === '#FFD13B' || color === '#22C55E' ? '#0B0516' : '#FFF8E7',
        };
      });
    }
    return DEFAULT_CHAOS_SLICES;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.wheelBox || !this.controlsBox) return;
    const slices = this.getSlices(ctx);

    if (!this.spinning) {
      const banMatch = this.banSector === 'none' ? null : this.banSector;
      const protMatch = this.betFocus === 'any' ? null : this.betFocus;
      this.wheelBox.innerHTML = buildWheelSvg(slices, 86, banMatch, protMatch);
      const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
      if (svg) svg.style.transform = `rotate(${this.wheelAngle}deg)`;
      this.wheelBox.querySelectorAll<SVGGElement>('[data-wheel-slice]').forEach((g) => {
        g.addEventListener('click', () => {
          if (this.spinning) return;
          ctx.playSfx('click');
          const sid = g.dataset.wheelSlice!;
          if (sid === 'confisca' || sid === 'imposto' || sid === 'nada') {
            this.banSector = this.banSector === sid ? 'none' : sid;
          } else {
            this.betFocus = this.betFocus === sid ? 'any' : sid;
          }
          this.syncStage(this.ctx);
        });
      });
    }

    const canPlay = this.canAffordBet() && !this.spinning;
    const bet = this.resolveBetAmount();

    const banButtons = BAN_OPTIONS.map((opt) => {
      const active = this.banSector === opt.id ? (opt.id === 'none' ? 'active' : 'active-red') : '';
      return `
        <button type="button" class="eg-pill-btn ${active}" data-chaos-ban="${opt.id}" ${this.spinning ? 'disabled' : ''}>
          <span>${opt.id === 'none' ? '🎲' : '🚫'} ${esc(opt.label)}</span>
        </button>
      `;
    }).join('');

    const protectOptions = [
      { id: 'any', label: 'Qualquer Prêmio' },
      ...slices.filter((s) => s.id !== this.banSector && !['confisca', 'imposto', 'nada'].includes(s.id)).slice(0, 3),
    ];

    const protectButtons = protectOptions
      .map((opt) => {
        const active = this.betFocus === opt.id ? 'active-gold' : '';
        return `
          <button type="button" class="eg-pill-btn ${active}" data-chaos-bet="${esc(opt.id)}" ${this.spinning ? 'disabled' : ''}>
            <span>🛡️ ${esc(opt.label)}</span>
          </button>
        `;
      })
      .join('');

    this.controlsBox.innerHTML = `
      <div class="eg-row">
        <span class="field-label" style="margin:0;">1. Banir Setor de Perigo</span>
        <span class="badge badge-dark">${this.banSector === 'none' ? 'Sem taxa' : 'Taxa anti-caos ativa'}</span>
      </div>
      <div class="eg-grid-2">${banButtons}</div>
      <span class="field-label" style="margin:4px 0 0;">2. Foco / Proteção</span>
      <div class="eg-grid-2">${protectButtons}</div>
      <button type="button" class="btn btn-primary btn-lg" style="width:100%;" data-chaos-spin data-eg-primary ${canPlay ? '' : 'disabled'}>
        ${this.spinning ? '🌀 GIRANDO O CAOS...' : `🎡 GIRAR ROLETA DO CAOS (${formatChips(bet)})`}
      </button>
    `;

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-chaos-ban]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.banSector = btn.dataset.chaosBan as 'none' | 'confisca' | 'imposto' | 'nada';
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelectorAll<HTMLButtonElement>('[data-chaos-bet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.betFocus = btn.dataset.chaosBet!;
        this.syncStage(this.ctx);
      });
    });

    this.controlsBox.querySelector<HTMLButtonElement>('[data-chaos-spin]')?.addEventListener('click', () => {
      void this.handleSpin(slices);
    });
  }

  private async handleSpin(slices: readonly WheelSlice[]): Promise<void> {
    const bet = this.resolveBetAmount();
    if (bet <= 0 || this.spinning) return;

    this.spinning = true;
    const res = await this.sendAction('spin', {
      amount: bet,
      data: {
        banSector: this.banSector,
        bet: this.betFocus,
      },
      sfx: 'spin',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.spinning = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = res.result?.details ?? {};
    let idx = typeof details.sectorIndex === 'number' ? details.sectorIndex : -1;
    if (idx < 0 && details.sectorId) {
      idx = slices.findIndex((s) => s.id === String(details.sectorId));
    }
    if (idx < 0) idx = Math.floor(Math.random() * slices.length);

    this.wheelAngle = targetAngleForSlice(this.wheelAngle, idx, slices.length);
    const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
    if (svg) {
      void svg.getBoundingClientRect();
      svg.style.transform = `rotate(${this.wheelAngle}deg)`;
    }

    this.scheduleTimeout(() => {
      this.spinning = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 2600);
  }
}

/* ============================================================================
   2. ZODÍACO DE BOTECO (zodiac-boteco)
   ============================================================================ */
interface ZodiacSign {
  id: string;
  name: string;
  emoji: string;
  defaultMult: number;
  color: string;
}

const ZODIAC_SIGNS: readonly ZodiacSign[] = [
  { id: 'aries', name: 'Áries do Fiado', emoji: '🐏', defaultMult: 6, color: '#FF2E88' },
  { id: 'touro', name: 'Touro do Calote', emoji: '🐂', defaultMult: 8, color: '#3B0D24' },
  { id: 'gemeos', name: 'Gêmeos do Blefe', emoji: '🎭', defaultMult: 7, color: '#00F0FF' },
  { id: 'cancer', name: 'Câncer Ressaca', emoji: '🦀', defaultMult: 9, color: '#7E22CE' },
  { id: 'leao', name: 'Leão Camarote', emoji: '🦁', defaultMult: 5, color: '#FFD13B' },
  { id: 'virgem', name: 'Virgem Retranca', emoji: '🐢', defaultMult: 10, color: '#16A34A' },
  { id: 'libra', name: 'Libra Saideira', emoji: '🍻', defaultMult: 7, color: '#EC4899' },
  { id: 'escorpiao', name: 'Escorpião Truco', emoji: '🦂', defaultMult: 8, color: '#991B1B' },
  { id: 'sagitario', name: 'Sagitário Sinuca', emoji: '🎱', defaultMult: 9, color: '#0284C7' },
  { id: 'capricornio', name: 'Capricórnio Cofre', emoji: '🔐', defaultMult: 11, color: '#CA8A04' },
  { id: 'aquario', name: 'Aquário Copo', emoji: '🥛', defaultMult: 10, color: '#06B6D4' },
  { id: 'peixes', name: 'Peixes do All-in', emoji: '🐟', defaultMult: 12, color: '#22C55E' },
];

const ZODIAC_SLICES: readonly WheelSlice[] = ZODIAC_SIGNS.map((z) => ({
  id: z.id,
  label: z.name,
  short: z.emoji,
  color: z.color,
  textColor: z.color === '#FFD13B' || z.color === '#00F0FF' || z.color === '#22C55E' ? '#0B0516' : '#FFF8E7',
}));

export class ZodiacBotecoPanel extends BaseGamePanel {
  private selectedSign = ZODIAC_SIGNS[0].id;
  private wheelAngle = 0;
  private spinning = false;
  private wheelBox!: HTMLElement;
  private gridBox!: HTMLElement;

  constructor() {
    super('zodiac-boteco');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box">
        <div class="eg-wheel-wrap">
          <div class="eg-wheel-pointer${this.spinning ? ' is-spinning' : ''}"></div>
          <div data-zodiac-wheel>${buildWheelSvg(ZODIAC_SLICES, 86, null, this.selectedSign)}</div>
        </div>
        <div data-zodiac-grid></div>
      </div>
    `;
    this.wheelBox = stageEl.querySelector('[data-zodiac-wheel]') as HTMLElement;
    this.gridBox = stageEl.querySelector('[data-zodiac-grid]') as HTMLElement;
  }

  private getLiveMultipliers(ctx: ExtraGamePanelContext): Record<string, number> {
    const meta = getGameState(ctx, 'zodiac-boteco')?.meta ?? {};
    return (meta.multipliers ?? {}) as Record<string, number>;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.wheelBox || !this.gridBox) return;

    if (!this.spinning) {
      this.wheelBox.innerHTML = buildWheelSvg(ZODIAC_SLICES, 86, null, this.selectedSign);
      const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
      if (svg) svg.style.transform = `rotate(${this.wheelAngle}deg)`;
      this.wheelBox.querySelectorAll<SVGGElement>('[data-wheel-slice]').forEach((g) => {
        g.addEventListener('click', () => {
          if (this.spinning) return;
          ctx.playSfx('click');
          this.selectedSign = g.dataset.wheelSlice!;
          this.syncStage(this.ctx);
        });
      });
    }

    const mults = this.getLiveMultipliers(ctx);
    const bet = this.resolveBetAmount();
    const canPlay = this.canAffordBet() && !this.spinning;

    const buttonsHtml = ZODIAC_SIGNS.map((z) => {
      const m = typeof mults[z.id] === 'number' ? mults[z.id] : z.defaultMult;
      const active = this.selectedSign === z.id ? 'active-gold' : '';
      return `
        <button type="button" class="eg-pill-btn ${active}" data-zodiac-sign="${z.id}" ${this.spinning ? 'disabled' : ''}>
          <span>${z.emoji} ${esc(z.name.split(' ')[0])}</span>
          <span class="mono-num" style="font-size:0.7rem;color:${this.selectedSign === z.id ? '#0B0516' : '#00F0FF'};">${m}x</span>
        </button>
      `;
    }).join('');

    const chosen = ZODIAC_SIGNS.find((z) => z.id === this.selectedSign) ?? ZODIAC_SIGNS[0];
    const chosenMult = typeof mults[chosen.id] === 'number' ? mults[chosen.id] : chosen.defaultMult;

    this.gridBox.innerHTML = `
      <div class="eg-row">
        <span class="field-label" style="margin:0;">Escolha seu signo (azarão paga mais!)</span>
        <span class="badge badge-magenta">${chosen.emoji} ${esc(chosen.name)} (${chosenMult}x)</span>
      </div>
      <div class="eg-grid-4">${buttonsHtml}</div>
      <button type="button" class="btn btn-cyan btn-lg" style="width:100%;" data-zodiac-spin data-eg-primary ${canPlay ? '' : 'disabled'}>
        ${this.spinning ? '✨ ALINHANDO OS ASTROS...' : `🔮 GIRAR ZODÍACO (${formatChips(bet)})`}
      </button>
    `;

    this.gridBox.querySelectorAll<HTMLButtonElement>('[data-zodiac-sign]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ctx.playSfx('click');
        this.selectedSign = btn.dataset.zodiacSign!;
        this.syncStage(this.ctx);
      });
    });

    this.gridBox.querySelector<HTMLButtonElement>('[data-zodiac-spin]')?.addEventListener('click', () => {
      void this.handleSpin();
    });
  }

  private async handleSpin(): Promise<void> {
    const bet = this.resolveBetAmount();
    if (bet <= 0 || this.spinning) return;

    this.spinning = true;
    const res = await this.sendAction('spin', {
      amount: bet,
      data: { sign: this.selectedSign },
      sfx: 'spin',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.spinning = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = res.result?.details ?? {};
    let idx = typeof details.winningIndex === 'number' ? details.winningIndex : -1;
    if (idx < 0 && details.winningSign) {
      idx = ZODIAC_SIGNS.findIndex((z) => z.id === String(details.winningSign));
    }
    if (idx < 0) idx = Math.floor(Math.random() * ZODIAC_SIGNS.length);

    this.wheelAngle = targetAngleForSlice(this.wheelAngle, idx, ZODIAC_SIGNS.length);
    const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
    if (svg) {
      void svg.getBoundingClientRect();
      svg.style.transform = `rotate(${this.wheelAngle}deg)`;
    }

    this.scheduleTimeout(() => {
      this.spinning = false;
      if (res.result) {
        this.ctx.playSfx(res.result.won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 2600);
  }
}

/* ============================================================================
   3. RODA DA VERGONHA (shame-wheel)
   ============================================================================ */
const SHAME_SLICES: readonly WheelSlice[] = [
  { id: 'vergonha', label: '0x Vergonha', short: '🤡 0x', color: '#FF3B30' },
  { id: '0.4x', label: '0.4x Troco', short: '0.4x', color: '#64748B' },
  { id: '1.5x', label: '1.5x Cervejinha', short: '1.5x', color: '#16A34A' },
  { id: 'mico', label: '0x Mico', short: '🤡 0x', color: '#DC2626' },
  { id: '2.2x', label: '2.2x Resenha', short: '2.2x', color: '#00F0FF', textColor: '#0B0516' },
  { id: '0.5x', label: '0.5x Cafezinho', short: '0.5x', color: '#0284C7' },
  { id: '3x', label: '3x Luxo', short: '3x!', color: '#FFD13B', textColor: '#0B0516' },
  { id: 'calote', label: '0x Calote', short: '💀 0x', color: '#9333EA' },
];

export class ShameWheelPanel extends BaseGamePanel {
  private wheelAngle = 0;
  private spinning = false;
  private wheelBox!: HTMLElement;
  private actionBox!: HTMLElement;

  constructor() {
    super('shame-wheel');
  }

  protected buildStage(stageEl: HTMLElement): void {
    stageEl.innerHTML = `
      <div class="eg-box">
        <div class="eg-wheel-wrap">
          <div class="eg-wheel-pointer${this.spinning ? ' is-spinning' : ''}"></div>
          <div data-shame-wheel>${buildWheelSvg(SHAME_SLICES, 86)}</div>
        </div>
        <div data-shame-actions></div>
      </div>
    `;
    this.wheelBox = stageEl.querySelector('[data-shame-wheel]') as HTMLElement;
    this.actionBox = stageEl.querySelector('[data-shame-actions]') as HTMLElement;
  }

  protected syncStage(ctx: ExtraGamePanelContext): void {
    if (!this.wheelBox || !this.actionBox) return;

    const entry = getPlayerEntry<{
      stage?: string;
      bet?: number;
      multiplier?: number;
      pendingPrize?: number;
      prize?: number;
    }>(ctx, 'shame-wheel');

    const awaitingPin = !this.spinning && entry?.stage === 'choose_pin';
    const betBase = Number(entry?.bet ?? 0);
    const mult = Number(entry?.multiplier ?? 1);
    const pendingPrize = Number(entry?.pendingPrize ?? entry?.prize ?? Math.round(betBase * mult));

    const bet = this.resolveBetAmount();
    const canSpin = this.canAffordBet() && !this.spinning && !awaitingPin;

    if (awaitingPin) {
      this.actionBox.innerHTML = `
        <div class="eg-box" style="border-color:var(--gold);background:rgba(255,209,59,0.12);">
          <div class="eg-row">
            <span style="font-weight:800;color:var(--gold);">🎉 Prêmio Conquistado (${mult.toFixed(1)}x):</span>
            <span class="mono-num" style="font-size:1.25rem;color:var(--win-green);">${formatChips(pendingPrize)}</span>
          </div>
          <div class="eg-grid-2">
            <button type="button" class="btn btn-green" data-shame-take ${this.pending ? 'disabled' : ''}>
              💰 LEVAR (${formatChips(pendingPrize)})
            </button>
            <button type="button" class="btn btn-primary" data-shame-pin ${this.pending ? 'disabled' : ''}>
              ✨ PINO DOURADO (2x ou 🤡!)
            </button>
          </div>
        </div>
      `;

      this.actionBox.querySelector<HTMLButtonElement>('[data-shame-take]')?.addEventListener('click', () => {
        void this.sendAction('take', { sfx: 'coin' });
      });
      this.actionBox.querySelector<HTMLButtonElement>('[data-shame-pin]')?.addEventListener('click', () => {
        void this.handleDoublePin();
      });
    } else {
      this.actionBox.innerHTML = `
        <button type="button" class="btn btn-gold btn-lg" style="width:100%;" data-shame-spin data-eg-primary ${canSpin ? '' : 'disabled'}>
          ${this.spinning ? '🎡 GIRANDO A VERGONHA...' : `🎡 GIRAR RODA DA VERGONHA (${formatChips(bet)})`}
        </button>
      `;
      this.actionBox.querySelector<HTMLButtonElement>('[data-shame-spin]')?.addEventListener('click', () => {
        void this.handleSpin();
      });
    }
  }

  private async handleSpin(): Promise<void> {
    const bet = this.resolveBetAmount();
    if (bet <= 0 || this.spinning) return;

    this.spinning = true;
    const res = await this.sendAction('spin', {
      amount: bet,
      sfx: 'spin',
      suppressResultSfx: true,
    });

    if (!res.ok) {
      this.spinning = false;
      this.syncStage(this.ctx);
      return;
    }

    const details = res.result?.details ?? {};
    let idx = typeof details.wedgeIndex === 'number' ? details.wedgeIndex : -1;
    if (idx < 0 && typeof details.multiplier === 'number') {
      const m = details.multiplier;
      idx = m >= 4 ? 5 : m >= 3 ? 4 : m >= 2 ? 2 : m >= 1.5 ? 0 : m > 0 ? 3 : 1;
    }
    if (idx < 0) idx = Math.floor(Math.random() * SHAME_SLICES.length);

    this.wheelAngle = targetAngleForSlice(this.wheelAngle, idx, SHAME_SLICES.length);
    const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
    if (svg) {
      void svg.getBoundingClientRect();
      svg.style.transform = `rotate(${this.wheelAngle}deg)`;
    }

    this.scheduleTimeout(() => {
      this.spinning = false;
      if (details.stage === 'pin_bust' || (res.result && !res.result.won && details.stage !== 'spun')) {
        this.ctx.playSfx('loss');
      } else if (details.stage === 'spun') {
        this.ctx.playSfx('coin');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 2450);
  }

  private async handleDoublePin(): Promise<void> {
    if (this.spinning) return;
    this.spinning = true;
    const res = await this.sendAction('double_pin', {
      sfx: 'spin',
      suppressResultSfx: true,
    });

    const details = res.result?.details ?? {};
    const won = details.stage === 'pin_won' || Boolean(res.result?.won);
    const idx = typeof details.wedgeIndex === 'number' ? details.wedgeIndex : won ? 5 : 1;
    this.wheelAngle = targetAngleForSlice(this.wheelAngle, idx, SHAME_SLICES.length);
    const svg = this.wheelBox.querySelector<SVGElement>('[data-wheel-svg]');
    if (svg) {
      void svg.getBoundingClientRect();
      svg.style.transform = `rotate(${this.wheelAngle}deg)`;
    }

    this.scheduleTimeout(() => {
      this.spinning = false;
      if (res.result) {
        this.ctx.playSfx(won ? 'win' : 'loss');
      }
      this.syncStage(this.ctx);
      this.renderBanner();
    }, 2450);
  }
}
