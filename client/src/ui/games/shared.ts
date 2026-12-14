import {
  GAME_CATALOG,
  type ExtraGameResult,
  type ExtraGameState,
  type GameCatalogItem,
  type GameTableId,
  type PlayingCard,
} from '@cassino/shared';
import { initQualityMonitor } from '../../perf';
import { AvatarPortrait } from '../../scene/AvatarPortrait';
import { randomMeme } from '../memes';
import type { ExtraGamePanelContext, ExtraGameSfxKind, GamePanelController } from './types';

export const CHIP_PRESETS = [50, 100, 250] as const;

/** One-line rules shown behind the "Como jogar" disclosure in every table. */
const HOW_TO_PLAY: Partial<Record<GameTableId, string>> = {
  'dardo-no-dono':
    'Clique em COMEÇAR MIRA: o crosshair surge em posição aleatória e você tem só 3s para soltar o dardo. Mosca paga 2,8x, anel interno 1,4x e borda devolve 0,6x — fora do alvo o dardo quebra o espelho e custa 1,5x pro Cofre. Aposta máxima: 500 🪙.',
  'campo-minado':
    'Escolha quantas bombas quer no grid 5x5 e comece. Cada casa segura aumenta o multiplicador no degrau mostrado na escada. A qualquer momento você pode sacar; pisar numa bomba leva a aposta inteira.',
  'sinuca-boteco':
    'Mire com o mouse (até 3 rebotes aparecem) e clique para tacar. Encaçape a bola da vez antes do adversário. A tacada mais forte do round leva a mesa.',
  'plinko-gambiarra':
    'A bolinha cai pelo tabuleiro de pinos e cai num slot de multiplicador. Slots nas pontas pagam mais e são mais raros.',
  'torre-engradado':
    'Suba andar por andar escolhendo uma das portas. Cada andar certo multiplica o prêmio; uma porta errada derruba tudo.',
  'dado-zoeiro':
    'Escolha o tipo de aposta e torça para os dados. Combinações raras pagam mais.',
  'tigrao-sortudo':
    'Gire os rolos e alinhe os símbolos do Tigrão. Três iguais pagam o maior prêmio da ala.',
  'bichao-3000':
    'Escolha um bicho do jogo do bicho e gire. Acertar o bicho sorteado paga o multiplicador da banca.',
  'corrida-caramelos':
    'Aposte num doce e veja a corrida. O primeiro a cruzar a linha leva o prêmio; cada doce tem odds diferentes.',
  'truco-relampago':
    'Rodadas rápidas de truco: peça truco para aumentar o valor ou corra. Quem fizer mais pontos leva a mão.',
  'poquer-galpao':
    'Texas Hold\'em de boteco para até 4 jogadores no pote! Você vê sua situação ao vivo na aba esquerda (Do Par até o Royal Flush).',
  'passa-a-bomba':
    'Passe a bomba antes do pavio acabar. Quem segurar quando ela estourar paga a conta.',
  'cartas-mentiroso':
    'Estilo Liar\'s Bar (2–4 jogadores): baixe 1 a 3 cartas dizendo ser a Carta da Mesa ou blefe. Quem perder o desafio puxa o gatilho!',
  'domino-boteco':
    'Dominó clássico de 28 peças para até 4 jogadores! Encaixe nas pontas, compre do monte e bata primeiro para levar o pote.',
  'dado-mentiroso':
    'Aposte na quantidade de dados de um valor na mesa. Desconfie do blefe do adversário e dê "duvido".',
  'dados-calcada':
    'Aposte no resultado dos dados da calçada: par, ímpar, alto, baixo ou soma exata.',
  'chaos-roulette':
    'Roleta com regras caóticas: cada giro pode virar o multiplicador do pagamento. Aposte e gire.',
  'zodiac-boteco':
    'Aposte no signo da vez. O ponteiro gira e paga o signo sorteado com o multiplicador do zodíaco.',
  'shame-wheel':
    'Roleta da vergonha: cada casa é uma prenda ou um pagamento. Gire e cumpra o destino.',
  'rocket':
    'O foguete decola e o multiplicador sobe sem parar. Clique em PULAR FORA quando quiser garantir o prêmio; se ele explodir antes, você perde a aposta.',
  'roulette':
    'Aposte em número, cor, par/ímpar ou dúzia e gire a roleta. Pagamentos clássicos com o Cofre da casa.',
  'blackjack':
    'Chegue perto de 21 sem estourar. Pedir carta, parar ou dobrar — o dealer joga depois de você.',
};

/** Physical-looking chip stack for the currently selected bet. */
function renderChipStack(amount: number, allIn: boolean): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  const denoms: { value: number; color: string }[] = [
    { value: 250, color: '#FF2E88' },
    { value: 100, color: '#00F0FF' },
    { value: 50, color: '#FFD13B' },
    { value: 10, color: '#7CFFB2' },
  ];
  let rest = Math.round(amount);
  const discs: string[] = [];
  for (const d of denoms) {
    while (rest >= d.value && discs.length < 9) {
      discs.push(d.color);
      rest -= d.value;
    }
  }
  if (discs.length === 0) discs.push('#A78BFA');
  const html = discs
    .map(
      (color, i) =>
        `<span class="eg-chip-disc" style="--chip:${color};left:${i * 2}px;bottom:${i * 3}px;z-index:${i};"></span>`,
    )
    .join('');
  return `
    <div class="eg-chip-stack" aria-hidden="true">
      <div class="eg-chip-stack-art">${html}</div>
      <span class="eg-chip-stack-label mono-num">${allIn ? 'ALL-IN' : 'na mesa'} · ${formatChips(amount)}</span>
    </div>
  `;
}

const CATALOG_MAP = new Map<GameTableId, GameCatalogItem>(
  GAME_CATALOG.map((item) => [item.id, item]),
);

export function getCatalogItem(gameId: GameTableId): GameCatalogItem {
  return (
    CATALOG_MAP.get(gameId) ?? {
      id: gameId,
      name: gameId,
      ala: 'roletas',
      status: 'post-mvp',
      playable: true,
      volatility: 'Média',
      description: '',
    }
  );
}

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatChips(amount: number): string {
  return `${Math.round(amount).toLocaleString('pt-BR')} 🪙`;
}

export function getGameState(ctx: ExtraGamePanelContext, gameId: GameTableId): ExtraGameState | undefined {
  return ctx.room.extraGames?.[gameId];
}

export function getPlayerEntry<T = Record<string, unknown>>(
  ctx: ExtraGamePanelContext,
  gameId: GameTableId,
): T | undefined {
  const gs = getGameState(ctx, gameId);
  const entry = gs?.activePlayers?.[ctx.localPlayer.id];
  if (entry && typeof entry === 'object') {
    return entry as T;
  }
  return undefined;
}

const SUIT_SYMBOL: Record<PlayingCard['suit'], string> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
};

export function setupHiDpiCanvas(
  canvas: HTMLCanvasElement,
  logicalW: number,
  logicalH: number,
): CanvasRenderingContext2D | null {
  const dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
  const targetW = Math.round(logicalW * dpr);
  const targetH = Math.round(logicalH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function renderCardHtml(
  card: { suit?: string; rank?: string; hidden?: boolean } | null | undefined,
  extraClass = '',
): string {
  if (!card || card.hidden) {
    return `<div class="playing-card card-hidden ${extraClass}" aria-label="Carta oculta">★</div>`;
  }
  const suit = (card.suit as PlayingCard['suit']) ?? 'spades';
  const rank = card.rank ?? '?';
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const sym = SUIT_SYMBOL[suit] ?? '♠';
  return `
    <div class="playing-card ${isRed ? 'suit-red' : ''} ${extraClass}" style="box-shadow:3px 3px 0 #0B0516, inset 0 0 0 1px rgba(255,255,255,0.6);">
      <span>${esc(rank)}</span>
      <span style="align-self:center; font-size:1.25rem; filter:drop-shadow(0 1px 0 rgba(0,0,0,0.18));">${sym}</span>
      <span style="align-self:flex-end;">${esc(rank)}</span>
    </div>
  `;
}

const DICE_PIPS: Record<number, readonly [number, number][]> = {
  1: [[50, 50]],
  2: [
    [26, 26],
    [74, 74],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [26, 26],
    [74, 26],
    [26, 74],
    [74, 74],
  ],
  5: [
    [26, 26],
    [74, 26],
    [50, 50],
    [26, 74],
    [74, 74],
  ],
  6: [
    [26, 26],
    [74, 26],
    [26, 50],
    [74, 50],
    [26, 74],
    [74, 74],
  ],
};

export function renderDiceHtml(
  value: number | null | undefined,
  opts: { size?: number; rolling?: boolean; hidden?: boolean; accent?: string } = {},
): string {
  const size = opts.size ?? 54;
  const rollingClass = opts.rolling ? 'eg-die-rolling' : '';
  const accent = opts.accent ?? '#FFF8E7';
  if (opts.hidden || !value || value < 1 || value > 6) {
    return `
      <div class="eg-die-3d ${rollingClass}" style="width:${size}px;height:${size}px;">
        <div class="eg-die eg-die-hidden eg-die-face">
          <span>?</span>
        </div>
      </div>
    `;
  }
  const pips = DICE_PIPS[value] ?? DICE_PIPS[1];
  const dots = pips
    .map(
      ([cx, cy]) => `
        <circle cx="${cx}" cy="${cy + 1.5}" r="${value === 1 ? 12.5 : 10}" fill="rgba(0,0,0,0.22)" />
        <circle cx="${cx}" cy="${cy}" r="${value === 1 ? 12 : 9.5}" fill="${value === 1 ? '#FF2E88' : '#140B24'}" />
      `,
    )
    .join('');

  return `
    <div class="eg-die-3d ${rollingClass}" style="width:${size}px;height:${size}px;" aria-label="Dado ${value}">
      <div class="eg-die eg-die-face" style="background:linear-gradient(145deg, ${accent} 0%, #E5DCC5 58%, #CBBFA4 100%);">
        <span class="eg-die-shine"></span>
        <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
          <rect x="4" y="4" width="92" height="92" rx="18" fill="none" stroke="rgba(255,255,255,0.68)" stroke-width="3" />
          <rect x="7" y="7" width="86" height="86" rx="15" fill="none" stroke="rgba(20,11,36,0.18)" stroke-width="2" />
          <path d="M0 100 Q50 79 100 100 Z" fill="rgba(20,11,36,0.16)" />
          ${dots}
        </svg>
      </div>
    </div>
  `;
}

export function juiceBurst(host: HTMLElement, tone: 'win' | 'loss', count = 18): void {
  if (!host || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const rect = host.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const layer = document.createElement('div');
  layer.className = 'eg-juice-layer';
  host.appendChild(layer);

  const colors =
    tone === 'win'
      ? ['#FFD13B', '#22C55E', '#00F0FF', '#FFF8E7']
      : ['#FF3B30', '#FF2E88', '#3B0D24'];

  for (let i = 0; i < count; i++) {
    const particle = document.createElement('span');
    particle.className = 'eg-juice-p';
    const angle = Math.random() * Math.PI * 2;
    const dist = 40 + Math.random() * 95;
    particle.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    particle.style.setProperty('--dy', `${Math.sin(angle) * dist - 45}px`);
    particle.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    particle.style.background = colors[i % colors.length]!;
    particle.style.left = `${rect.width / 2}px`;
    particle.style.top = `${rect.height * 0.32}px`;
    particle.style.animationDelay = `${Math.random() * 90}ms`;
    layer.appendChild(particle);
  }

  window.setTimeout(() => layer.remove(), 1200);
}

export function floatChipCallout(host: HTMLElement, net: number): void {
  if (!host || typeof document === 'undefined' || net === 0) return;
  const rect = host.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const badge = document.createElement('div');
  const isWin = net > 0;
  badge.className = `eg-float-callout mono-num ${isWin ? 'win' : 'loss'}`;
  badge.textContent = `${isWin ? '+' : ''}${Math.round(net).toLocaleString('pt-BR')} 🪙`;
  host.appendChild(badge);
  window.setTimeout(() => badge.remove(), 1350);
}

export function shakeElement(el: HTMLElement, className = 'eg-shake'): void {
  if (!el) return;
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
  window.setTimeout(() => el.classList.remove(className), 540);
}

let stylesInjected = false;

export function injectExtraGameStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return;
  if (document.getElementById('extra-games-styles')) {
    stylesInjected = true;
    return;
  }
  stylesInjected = true;

  const style = document.createElement('style');
  style.id = 'extra-games-styles';
  style.textContent = `
    .eg-shell {
      display: flex;
      flex-direction: column;
      gap: 10px;
      color: var(--cream);
      font-family: var(--font-ui);
    }
    .eg-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 8px;
      border-bottom: 2px solid rgba(255, 248, 231, 0.16);
    }
    .eg-topbar {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .eg-topbar > .eg-header {
      flex: 1 1 auto;
      min-width: 0;
    }
    .eg-avatar-portrait {
      position: relative;
      flex: 0 0 auto;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      overflow: hidden;
      border: 2px solid rgba(255, 209, 59, 0.65);
      background: radial-gradient(circle at 50% 30%, rgba(76, 29, 149, 0.95), rgba(20, 11, 36, 0.98));
      box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.35), 0 0 18px rgba(255, 46, 136, 0.35);
    }
    .eg-avatar-portrait::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      box-shadow: inset 0 -10px 18px rgba(0, 0, 0, 0.55), inset 0 6px 12px rgba(255, 255, 255, 0.08);
      pointer-events: none;
    }
    .eg-portrait-canvas {
      width: 100%;
      height: 100%;
    }
    .eg-glance {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
      margin-top: 2px;
    }
    .eg-glance-box {
      display: flex;
      flex-direction: column;
      gap: 0;
      padding: 3px 9px;
      border-radius: var(--radius-sm);
      background: rgba(11, 5, 22, 0.55);
      border: 1px solid rgba(0, 240, 255, 0.32);
      line-height: 1.15;
    }
    .eg-glance-label {
      font-size: 0.56rem;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--cream-muted);
    }
    .eg-glance-value {
      font-size: 0.82rem;
      color: var(--gold);
    }
    .eg-glance-status {
      padding: 4px 10px;
      border-radius: var(--radius-pill);
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      border: 2px solid var(--ink-dark);
    }
    .eg-glance-status.me {
      background: var(--win-green);
      color: var(--ink-dark);
      animation: egLampFlicker 2.4s ease-in-out infinite;
    }
    .eg-glance-status.opp {
      background: rgba(255, 46, 136, 0.22);
      border-color: var(--neon-magenta);
      color: #FBCFE8;
    }
    .eg-glance-status.idle {
      background: rgba(0, 240, 255, 0.14);
      border-color: var(--neon-cyan);
      color: var(--cream);
    }
    .eg-howto {
      margin-top: 6px;
      font-size: 0.72rem;
      color: var(--cream-muted);
      border-radius: var(--radius-sm);
      background: rgba(0, 240, 255, 0.07);
      border: 1px dashed rgba(0, 240, 255, 0.28);
      padding: 5px 8px;
    }
    .eg-howto summary {
      cursor: pointer;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--neon-cyan);
      list-style: none;
    }
    .eg-howto summary::-webkit-details-marker { display: none; }
    .eg-howto[open] summary { margin-bottom: 4px; }
    .eg-howto p { margin: 0; line-height: 1.4; }
    .eg-chip-stack {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 2px 6px;
    }
    .eg-chip-stack-art {
      position: relative;
      width: 30px;
      height: 30px;
      flex-shrink: 0;
    }
    .eg-chip-disc {
      position: absolute;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--chip);
      border: 2px dashed rgba(11, 5, 22, 0.65);
      box-shadow: 0 2px 0 rgba(0, 0, 0, 0.45), inset 0 2px 3px rgba(255, 255, 255, 0.5);
      transition: bottom 0.22s ease, left 0.22s ease;
    }
    .eg-chip-stack-label {
      font-size: 0.66rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--cream-muted);
    }
    .eg-audience {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 6px 8px 2px;
      border-radius: var(--radius-sm);
      background: linear-gradient(180deg, rgba(74, 22, 11, 0.35), rgba(11, 5, 22, 0.2));
      border: 1px solid rgba(255, 209, 59, 0.18);
    }
    .eg-audience-label {
      font-size: 0.56rem;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--cream-muted);
    }
    .eg-audience-row {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      overflow-x: auto;
      padding: 12px 2px 2px;
    }
    .eg-audience-fig {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      flex-shrink: 0;
      animation: egAudienceSway 3.6s ease-in-out infinite;
    }
    .eg-audience-body {
      width: 26px;
      height: 19px;
      background: var(--shirt, var(--neon-cyan));
      border: 2px solid var(--ink-dark);
      border-radius: 10px 10px 3px 3px;
      box-shadow: 0 2px 0 rgba(0, 0, 0, 0.4);
    }
    .eg-audience-head {
      position: absolute;
      top: 0;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--skin, #E9B48A);
      border: 2px solid var(--ink-dark);
      z-index: 1;
    }
    .eg-audience-fig.playing .eg-audience-body {
      box-shadow: 0 0 10px rgba(255, 209, 59, 0.85), 0 2px 0 rgba(0, 0, 0, 0.4);
    }
    .eg-audience-fig.playing .eg-audience-head::after {
      content: '🎱';
      position: absolute;
      top: -12px;
      left: 0;
      font-size: 0.5rem;
    }
    .eg-audience-name {
      margin-top: 3px;
      font-size: 0.52rem;
      line-height: 1.15;
      color: var(--cream-muted);
      text-align: center;
      max-width: 56px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    @keyframes egAudienceSway {
      0%, 100% { transform: translateY(0) rotate(-1deg); }
      50% { transform: translateY(-2px) rotate(1deg); }
    }
    body.perf-low .eg-audience-fig {
      animation: none;
    }
    /* Automatic low-quality mode for slow devices (toggled by the FPS sampler). */
    body.perf-low .eg-canvas-box,
    body.perf-low .rocket-stage {
      box-shadow: none !important;
    }
    body.perf-low .eg-sinuca-lamp,
    body.perf-low .eg-lamp-glow {
      display: none !important;
    }
    body.perf-low .eg-stage-ribbon-dot {
      animation: none !important;
    }
    .eg-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .eg-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.08rem;
      line-height: 1.1;
      color: var(--gold);
      text-shadow: 2px 2px 0 var(--ink-dark);
    }
    .eg-meta-row {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
    }
    .eg-desc {
      margin: 0;
      font-size: 0.77rem;
      line-height: 1.3;
      color: var(--cream-muted);
    }
    .eg-stage {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .eg-box {
      padding: 11px;
      border-radius: var(--radius-sm);
      background: linear-gradient(165deg, rgba(43, 22, 82, 0.88) 0%, rgba(20, 11, 38, 0.92) 100%);
      border: 2px solid rgba(0, 240, 255, 0.28);
      box-shadow: inset 0 1px 0 rgba(255, 248, 231, 0.12), 0 4px 12px rgba(0, 0, 0, 0.35);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .eg-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .eg-grid-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 7px;
    }
    .eg-grid-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .eg-grid-4 {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
    }
    .eg-pill-btn {
      padding: 7px 8px;
      border: 2px solid var(--ink-dark);
      border-radius: var(--radius-sm);
      background: #1B1033;
      color: var(--cream);
      font-family: var(--font-ui);
      font-size: 0.76rem;
      font-weight: 800;
      cursor: pointer;
      box-shadow: 2px 2px 0 var(--ink-dark);
      transition: transform 0.08s ease, background 0.12s ease, border-color 0.12s ease;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
    }
    .eg-pill-btn:hover:not(:disabled) {
      transform: translateY(-1px);
      border-color: var(--neon-cyan);
    }
    .eg-pill-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .eg-pill-btn.active {
      background: var(--neon-cyan);
      color: var(--ink-dark);
      border-color: var(--cream);
    }
    .eg-pill-btn.active-magenta {
      background: var(--neon-magenta);
      color: var(--cream);
      border-color: var(--gold);
    }
    .eg-pill-btn.active-gold {
      background: var(--gold);
      color: var(--ink-dark);
      border-color: var(--cream);
    }
    .eg-pill-btn.active-red {
      background: var(--alert-red);
      color: var(--cream);
      border-color: var(--gold);
    }
    .eg-banner {
      padding: 9px 12px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--ink-dark);
      box-shadow: 3px 3px 0 var(--ink-dark);
      font-size: 0.82rem;
      font-weight: 800;
      line-height: 1.3;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .eg-banner-win {
      background: rgba(22, 163, 74, 0.28);
      border-color: var(--win-green);
      color: var(--cream);
    }
    .eg-banner-loss {
      background: rgba(255, 59, 48, 0.22);
      border-color: var(--alert-red);
      color: var(--cream);
    }
    .eg-banner-info {
      background: rgba(0, 240, 255, 0.14);
      border-color: var(--neon-cyan);
      color: var(--cream);
    }
    .eg-banner-error {
      background: rgba(255, 59, 48, 0.9);
      border-color: var(--ink-dark);
      color: var(--cream);
    }

    /* Wheel stages */
    .eg-wheel-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 6px 0;
    }
    .eg-wheel-pointer {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      transform-origin: 50% -10px;
      width: 0;
      height: 0;
      border-left: 10px solid transparent;
      border-right: 10px solid transparent;
      border-top: 18px solid var(--gold);
      filter: drop-shadow(0 2px 2px #0B0516);
      z-index: 3;
    }
    .eg-wheel-pointer.is-spinning {
      animation: egPointerTick 0.26s ease-in-out infinite;
    }
    @keyframes egPointerTick {
      0%, 100% { transform: translateX(-50%) rotate(-2deg); }
      50% { transform: translateX(-50%) rotate(5deg); }
    }
    .eg-wheel-svg {
      transition: transform 2.55s cubic-bezier(0.08, 0.92, 0.18, 1);
      filter: drop-shadow(0 0 14px rgba(255, 46, 136, 0.35)) drop-shadow(0 6px 14px rgba(0, 0, 0, 0.65));
    }
    .eg-chalk-toast {
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--neon-cyan);
      background: linear-gradient(90deg, rgba(0, 240, 255, 0.22), rgba(29, 78, 216, 0.32));
      color: var(--cream);
      font-size: 0.8rem;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      box-shadow: 0 0 14px rgba(0, 240, 255, 0.32);
      animation: egChalkPulse 0.45s ease-in-out infinite alternate;
    }
    @keyframes egChalkPulse {
      from { transform: scale(1); filter: brightness(1); }
      to { transform: scale(1.015); filter: brightness(1.15); }
    }

    /* Dice */
    .eg-die-3d {
      perspective: 280px;
      flex-shrink: 0;
    }
    .eg-die-face {
      width: 100%;
      height: 100%;
      position: relative;
      overflow: hidden;
      transform: rotateX(9deg) rotateZ(-2deg);
      transition: transform 0.22s ease;
    }
    .eg-die-3d:hover .eg-die-face {
      transform: rotateX(4deg) rotateZ(2deg) translateY(-2px);
    }
    .eg-die-shine {
      position: absolute;
      inset: 0;
      background: linear-gradient(150deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0) 42%);
      pointer-events: none;
    }
    .eg-die-rolling .eg-die-face {
      animation: egDiceTumble 0.4s linear infinite;
    }
    @keyframes egDiceTumble {
      0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1); }
      35% { transform: rotateX(32deg) rotateY(-18deg) rotateZ(120deg) scale(1.12, 0.92); }
      70% { transform: rotateX(-14deg) rotateY(22deg) rotateZ(260deg) scale(0.94, 1.1); }
      100% { transform: rotateX(0deg) rotateY(0deg) rotateZ(360deg) scale(1); }
    }
    .eg-dice-stage {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      min-height: 74px;
      padding: 8px;
      background: radial-gradient(circle at 50% 45%, #271447 0%, #10071E 100%);
      border-radius: var(--radius-sm);
      border: 2px solid rgba(255, 209, 59, 0.35);
    }
    .eg-die {
      border-radius: 12px;
      border: 3px solid var(--ink-dark);
      box-shadow: 0 5px 0 #8E836D, 4px 7px 0 var(--ink-dark);
      display: flex;
      align-items: center;
      justify-content: center;
      transform: perspective(180px) rotateX(6deg);
      transition: transform 0.25s ease;
      flex-shrink: 0;
    }
    .eg-die-hidden {
      background: linear-gradient(135deg, #3B0D24, #1B1033);
      color: var(--gold);
      font-family: var(--font-display);
      font-size: 1.4rem;
      box-shadow: 0 4px 0 #140B24, 4px 6px 0 var(--ink-dark);
    }
    .eg-die-rolling {
      animation: egDiceSpin 0.35s linear infinite;
    }
    @keyframes egDiceSpin {
      0% { transform: perspective(180px) rotateX(0deg) rotateZ(0deg) scale(1); }
      50% { transform: perspective(180px) rotateX(22deg) rotateZ(180deg) scale(1.12); }
      100% { transform: perspective(180px) rotateX(0deg) rotateZ(360deg) scale(1); }
    }

    /* Mines 5x5 grid */
    .eg-mines-grid {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 6px;
    }
    .eg-mine-cell {
      aspect-ratio: 1;
      border: 2px solid var(--ink-dark);
      border-radius: 8px;
      background: linear-gradient(160deg, #2B1A4E, #160C2B);
      color: var(--cream);
      font-family: var(--font-display);
      font-size: 1.05rem;
      cursor: pointer;
      box-shadow: 0 3px 0 #0B0516;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: transform 0.08s ease, background 0.14s ease;
    }
    .eg-mine-cell:hover:not(:disabled) {
      transform: translateY(-2px);
      border-color: var(--neon-cyan);
    }
    .eg-mine-cell.safe {
      background: linear-gradient(160deg, #22C55E, #16A34A);
      color: var(--ink-dark);
      box-shadow: 0 0 12px rgba(34, 197, 94, 0.45);
    }
    .eg-mine-cell.bomb {
      background: linear-gradient(160deg, #FF3B30, #991B1B);
      color: var(--cream);
      box-shadow: 0 0 14px rgba(255, 59, 48, 0.6);
    }
    .eg-mine-cell.bomb-peek {
      background: rgba(255, 59, 48, 0.25);
      border-color: rgba(255, 59, 48, 0.65);
    }
    .eg-mine-cell {
      position: relative;
      overflow: hidden;
      background: linear-gradient(160deg, #2f1c55 0%, #150b28 100%);
      box-shadow: inset 0 1px 0 rgba(255, 248, 231, 0.12), 0 3px 0 #07040f;
      font-size: 1.1rem;
    }
    .eg-mine-cell::before {
      content: '';
      position: absolute;
      inset: 3px;
      border-radius: 6px;
      border: 1px solid rgba(255, 248, 231, 0.06);
      pointer-events: none;
    }
    .eg-mine-cell.safe {
      background: radial-gradient(circle at 50% 30%, #4ade80 0%, #16a34a 60%, #0f7a37 100%);
      animation: egMinePop 0.42s cubic-bezier(0.2, 1.4, 0.4, 1) both;
    }
    .eg-mine-cell.bomb {
      background: radial-gradient(circle at 50% 40%, #ff8a5c 0%, #ef4444 45%, #7f1d1d 100%);
      animation: egMineBoom 0.6s ease-out both;
      box-shadow: 0 0 24px rgba(255, 59, 48, 0.75), inset 0 0 12px rgba(255, 255, 255, 0.25);
    }
    .eg-mine-mark {
      position: absolute;
      top: 2px;
      right: 4px;
      font-size: 0.6rem;
      font-weight: 900;
      color: rgba(255, 248, 231, 0.85);
      text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
    }
    .eg-mine-step {
      position: absolute;
      bottom: 1px;
      left: 0;
      right: 0;
      font-family: var(--font-mono);
      font-size: 0.55rem;
      font-weight: 800;
      color: #052e16;
    }
    @keyframes egMinePop {
      0% { transform: scale(0.6) rotate(-6deg); opacity: 0.4; }
      60% { transform: scale(1.12) rotate(2deg); }
      100% { transform: scale(1) rotate(0); opacity: 1; }
    }
    @keyframes egMineBoom {
      0% { transform: scale(0.4); opacity: 0.3; }
      30% { transform: scale(1.35); opacity: 1; }
      60% { transform: scale(0.95); }
      100% { transform: scale(1); }
    }
    .eg-mines-grid.eg-mines-blast {
      animation: egShake 0.5s ease-in-out;
      box-shadow: 0 0 0 2px rgba(255, 59, 48, 0.6), 0 0 26px rgba(255, 59, 48, 0.4);
    }
    .eg-mines-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: linear-gradient(90deg, rgba(255, 46, 136, 0.16), rgba(0, 240, 255, 0.1));
      border: 1px solid rgba(0, 240, 255, 0.3);
    }
    .eg-mines-mult {
      display: flex;
      flex-direction: column;
      line-height: 1.05;
    }
    .eg-mines-mult-label {
      font-size: 0.56rem;
      font-weight: 800;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--cream-muted);
    }
    .eg-mines-mult-value {
      font-size: 1.5rem;
      color: var(--gold);
      text-shadow: 0 0 14px rgba(255, 209, 59, 0.45);
    }
    .eg-mines-meta {
      display: flex;
      gap: 5px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .eg-mine-ladder {
      display: flex;
      align-items: center;
      gap: 3px;
    }
    .eg-mine-rung {
      flex: 1;
      text-align: center;
      padding: 3px 2px;
      border-radius: 5px;
      font-family: var(--font-mono);
      font-size: 0.6rem;
      font-weight: 800;
      color: rgba(233, 221, 248, 0.5);
      background: rgba(11, 5, 22, 0.55);
      border: 1px solid rgba(255, 248, 231, 0.08);
    }
    .eg-mine-rung.reached {
      color: var(--ink-dark);
      background: var(--win-green);
      border-color: var(--cream);
    }
    .eg-mine-rung.next {
      color: var(--ink-dark);
      background: var(--gold);
      border-color: var(--cream);
      animation: egBannerPop 0.5s ease-in-out infinite alternate;
    }

    /* Tower crates */
    .eg-tower-stack {
      display: flex;
      flex-direction: column-reverse;
      gap: 5px;
    }
    .eg-tower-floor {
      display: grid;
      grid-template-columns: 52px repeat(3, 1fr);
      gap: 6px;
      align-items: center;
      opacity: 0.55;
    }
    .eg-tower-floor.current {
      opacity: 1;
    }
    .eg-tower-floor.cleared {
      opacity: 0.85;
    }
    .eg-crate-btn {
      padding: 8px 4px;
      border: 2px solid var(--ink-dark);
      border-radius: 7px;
      background: linear-gradient(180deg, #92400E, #5C2809);
      color: var(--gold);
      font-family: var(--font-mono);
      font-weight: 800;
      font-size: 0.82rem;
      cursor: pointer;
      box-shadow: 2px 2px 0 var(--ink-dark);
    }
    .eg-crate-btn:hover:not(:disabled) {
      border-color: var(--neon-cyan);
      transform: translateY(-1px);
    }
    .eg-crate-btn.picked-safe {
      background: var(--win-green);
      color: var(--ink-dark);
    }
    .eg-crate-btn.picked-rotten {
      background: var(--alert-red);
      color: var(--cream);
    }

    /* Slots */
    .eg-slot-machine {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      padding: 10px;
      background: linear-gradient(180deg, #2D1142, #120720);
      border: 3px solid var(--gold);
      border-radius: var(--radius-md);
      box-shadow: inset 0 4px 12px rgba(0, 0, 0, 0.65);
    }
    .eg-reel-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
    }
    .eg-reel-window {
      width: 100%;
      height: 76px;
      border-radius: 10px;
      border: 2px solid var(--ink-dark);
      background: var(--cream);
      color: var(--ink-dark);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      font-size: 2rem;
      box-shadow: inset 0 4px 8px rgba(0, 0, 0, 0.35);
      transition: transform 0.14s ease;
    }
    .eg-reel-window.spinning {
      animation: egReelBlur 0.14s linear infinite;
    }
    .eg-reel-window.locked {
      border-color: var(--neon-cyan);
      box-shadow: 0 0 0 2px var(--neon-cyan), inset 0 4px 8px rgba(0,0,0,0.35);
    }
    .eg-reel-label {
      font-size: 0.68rem;
      font-weight: 800;
      text-transform: uppercase;
      color: var(--ink-dark);
      line-height: 1;
    }
    .eg-reel-window {
      height: 92px;
      padding: 0;
      overflow: hidden;
    }
    .eg-reel-strip {
      display: flex;
      flex-direction: column;
      width: 100%;
      will-change: transform;
    }
    .eg-reel-cell {
      height: 92px;
      flex: 0 0 92px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      font-size: 2rem;
    }
    .eg-reel-emoji {
      filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.22));
      line-height: 1;
    }
    .eg-reel-window.spinning .eg-reel-strip {
      animation: egReelRoll 0.44s linear infinite;
    }
    .eg-reel-window.spinning .eg-reel-cell {
      filter: blur(0.7px);
    }
    @keyframes egReelRoll {
      from { transform: translateY(0); }
      to { transform: translateY(-368px); }
    }
    @keyframes egReelBlur {
      0% { transform: translateY(-4px); filter: blur(1px); }
      50% { transform: translateY(4px); filter: blur(1.5px); }
      100% { transform: translateY(-4px); filter: blur(1px); }
    }

    /* Interactive 2D canvases */
    .eg-canvas-box {
      width: 100%;
      border-radius: var(--radius-sm);
      border: 3px solid var(--ink-dark);
      background: #0D061A;
      overflow: hidden;
      position: relative;
    }
    .eg-canvas {
      display: block;
      width: 100%;
      height: auto;
    }
    .eg-slider {
      width: 100%;
      accent-color: var(--neon-cyan);
      cursor: pointer;
    }

    /* Sinuca X1 scoreboard */
    .eg-duel-board {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: 8px;
      padding: 8px;
      border-radius: var(--radius-sm);
      border: 2px solid rgba(255, 209, 59, 0.4);
      background: linear-gradient(135deg, rgba(0, 240, 255, 0.12), rgba(255, 46, 136, 0.12));
    }
    .eg-duel-side {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      padding: 6px 8px;
      border-radius: var(--radius-sm);
      border: 2px solid transparent;
      transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.2s ease;
    }
    .eg-duel-side.is-turn {
      border-color: var(--gold);
      box-shadow: 0 0 16px rgba(255, 209, 59, 0.35), inset 0 0 10px rgba(255, 209, 59, 0.12);
      transform: translateY(-1px);
    }
    .eg-duel-name {
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--cream-muted);
      max-width: 120px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .eg-duel-score {
      font-size: 1.7rem;
      line-height: 1;
      color: var(--cream);
      text-shadow: 0 0 10px rgba(0, 240, 255, 0.4);
    }
    .eg-duel-vs {
      font-family: var(--font-display);
      font-size: 0.92rem;
      color: var(--gold);
      text-shadow: 2px 2px 0 var(--ink-dark);
    }
    .eg-duel-dot {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid rgba(255, 248, 231, 0.85);
      box-shadow: 0 0 8px rgba(0, 0, 0, 0.5);
    }
    .eg-duel-shots {
      font-size: 0.64rem;
      color: var(--cream-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    /* Sinuca table layout */
    .eg-box.eg-sinuca-stage {
      flex-direction: row;
      align-items: flex-start;
      gap: 14px;
      border-color: rgba(255, 209, 59, 0.5);
      background: radial-gradient(circle at 20% 0%, rgba(0, 240, 255, 0.12), transparent 45%),
        linear-gradient(165deg, rgba(43, 22, 82, 0.92) 0%, rgba(20, 11, 38, 0.95) 100%);
    }
    .eg-sinuca-table-col {
      flex: 1 1 60%;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .eg-sinuca-controls {
      flex: 0 0 330px;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .eg-sinuca-canvas-box {
      position: relative;
      box-shadow: 0 0 0 2px rgba(0, 240, 255, 0.12), 0 14px 30px rgba(0, 0, 0, 0.45);
    }
    .eg-sinuca-turn-flag {
      position: absolute;
      top: 9px;
      left: 9px;
      z-index: 2;
      padding: 4px 11px;
      border-radius: var(--radius-pill);
      border: 2px solid var(--neon-cyan);
      background: rgba(11, 5, 22, 0.82);
      color: var(--cream);
      font-family: var(--font-ui);
      font-size: 0.68rem;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      box-shadow: 0 0 12px rgba(0, 240, 255, 0.3);
      pointer-events: none;
    }
    .eg-sinuca-turn-flag.is-me {
      border-color: var(--win-green);
      color: #BBF7D0;
      box-shadow: 0 0 14px rgba(22, 163, 74, 0.5);
    }
    .eg-sinuca-turn-flag.is-opp {
      border-color: var(--neon-magenta);
      color: #FBCFE8;
      box-shadow: 0 0 14px rgba(255, 46, 136, 0.45);
    }
    .eg-shot-log {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 8px 10px;
      border-radius: var(--radius-sm);
      background: rgba(11, 5, 22, 0.55);
      border: 1px solid rgba(255, 248, 231, 0.1);
      max-height: 122px;
      overflow-y: auto;
    }
    .eg-shot-log-head {
      font-size: 0.64rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--gold);
    }
    .eg-shot-log-empty {
      font-size: 0.74rem;
      color: var(--cream-muted);
    }
    .eg-shot-log-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px;
      font-size: 0.74rem;
      line-height: 1.3;
      padding: 3px 0;
      border-bottom: 1px solid rgba(255, 248, 231, 0.06);
    }
    .eg-shot-log-row:last-child {
      border-bottom: none;
    }
    .eg-shot-log-row .who {
      font-weight: 800;
      color: var(--cream);
      white-space: nowrap;
    }
    .eg-shot-log-row.good .what {
      color: #7CFFB2;
      font-weight: 700;
    }
    .eg-shot-log-row.bad .what {
      color: #FF8A8A;
      font-weight: 800;
    }
    .eg-shot-log-row.neutral .what {
      color: var(--cream-muted);
    }
    /* ---- Stage polish & motion ------------------------------------------ */
    @keyframes egShellIn {
      from { opacity: 0; transform: translateY(10px) scale(0.985); }
      to { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes egBannerPop {
      0% { opacity: 0; transform: translateY(-7px) scale(0.95); }
      70% { opacity: 1; transform: translateY(1px) scale(1.015); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes egLogIn {
      from { opacity: 0; transform: translateX(-7px); }
      to { opacity: 1; transform: translateX(0); }
    }
    @keyframes egTableGlow {
      0%, 100% { box-shadow: 0 0 0 2px rgba(0, 240, 255, 0.12), 0 14px 30px rgba(0, 0, 0, 0.45); }
      50% { box-shadow: 0 0 0 3px rgba(0, 240, 255, 0.34), 0 18px 36px rgba(0, 0, 0, 0.55), 0 0 26px rgba(0, 240, 255, 0.2); }
    }
    @keyframes egLiveDot {
      0%, 100% { opacity: 0.35; transform: scale(0.85); }
      50% { opacity: 1; transform: scale(1.18); }
    }
    @keyframes egLampFlicker {
      0%, 100% { opacity: 0.82; }
      42% { opacity: 1; }
      47% { opacity: 0.7; }
      53% { opacity: 0.98; }
      57% { opacity: 0.78; }
    }

    .eg-shell {
      animation: egShellIn 0.34s cubic-bezier(0.22, 0.9, 0.26, 1) both;
    }
    .eg-banner {
      animation: egBannerPop 0.36s cubic-bezier(0.2, 1.3, 0.4, 1) both;
    }
    .eg-shot-log-row {
      animation: egLogIn 0.26s ease both;
    }
    .eg-sinuca-canvas-box {
      animation: egTableGlow 3.6s ease-in-out infinite;
    }
    .eg-stage-ribbon {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 4px 10px;
      border-radius: var(--radius-pill);
      background: linear-gradient(90deg, rgba(0, 240, 255, 0.16), rgba(255, 46, 136, 0.14));
      border: 1px solid rgba(0, 240, 255, 0.35);
      font-size: 0.64rem;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--cream);
    }
    .eg-stage-ribbon-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--win-green);
      box-shadow: 0 0 8px var(--win-green);
      animation: egLiveDot 1.4s ease-in-out infinite;
    }
    .eg-stage-ribbon-sep {
      color: rgba(255, 248, 231, 0.35);
    }
    .eg-stage-ribbon-sub {
      color: var(--cream-muted);
      font-weight: 700;
      letter-spacing: 0;
      text-transform: none;
    }
    .eg-stage-ribbon-aim {
      margin-left: auto;
      font-family: var(--font-mono);
      color: var(--neon-cyan);
      letter-spacing: 0;
      text-transform: none;
    }
    /* ---- Shared juice layer --------------------------------------------- */
    @keyframes egShake {
      0%, 100% { transform: translate(0, 0) rotate(0); }
      20% { transform: translate(-2px, 1px) rotate(-0.35deg); }
      40% { transform: translate(3px, -1px) rotate(0.35deg); }
      60% { transform: translate(-2px, 2px) rotate(-0.2deg); }
      80% { transform: translate(1px, -1px) rotate(0.2deg); }
    }
    @keyframes egJuiceFly {
      0% { opacity: 1; transform: translate(-50%, -50%) scale(1) rotate(0); }
      100% {
        opacity: 0;
        transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(0.4)
          rotate(var(--rot));
      }
    }
    @keyframes egBannerPopIn {
      0% { opacity: 0; transform: translateY(-8px) scale(0.94); }
      65% { opacity: 1; transform: translateY(1px) scale(1.02); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }

    .eg-shake {
      animation: egShake 0.5s ease-in-out;
    }
    .eg-banner-pop {
      animation: egBannerPopIn 0.4s cubic-bezier(0.2, 1.35, 0.4, 1) both;
    }
    .eg-juice-layer {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 5;
    }
    .eg-juice-p {
      position: absolute;
      width: 9px;
      height: 9px;
      border-radius: 2px;
      box-shadow: 0 0 8px rgba(0, 0, 0, 0.4);
      animation: egJuiceFly 0.9s cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
    }
    @keyframes egCalloutFloat {
      0% { opacity: 0; transform: translate(-50%, 8px) scale(0.75); }
      20% { opacity: 1; transform: translate(-50%, -8px) scale(1.12); }
      75% { opacity: 1; transform: translate(-50%, -36px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -56px) scale(0.92); }
    }
    .eg-stage {
      position: relative;
    }
    .eg-float-callout {
      position: absolute;
      left: 50%;
      top: 34%;
      z-index: 8;
      pointer-events: none;
      padding: 5px 14px;
      border-radius: var(--radius-pill);
      border: 2px solid var(--ink-dark);
      font-size: 1.05rem;
      font-weight: 900;
      letter-spacing: 0.02em;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
      animation: egCalloutFloat 1.3s cubic-bezier(0.18, 0.9, 0.32, 1) forwards;
    }
    .eg-float-callout.win {
      background: linear-gradient(135deg, #22C55E, #FFD13B);
      color: var(--ink-dark);
    }
    .eg-float-callout.loss {
      background: linear-gradient(135deg, #FF3B30, #991B1B);
      color: var(--cream);
    }
    .eg-stage .playing-card {
      transition: transform 0.16s ease, box-shadow 0.16s ease;
    }
    .eg-stage .playing-card:hover {
      transform: translateY(-3px) rotate(-1.5deg);
      box-shadow: 4px 6px 0 #0B0516, 0 0 12px rgba(0, 240, 255, 0.35);
    }
    .eg-wheel-slice {
      cursor: pointer;
      transition: filter 0.14s ease, opacity 0.14s ease;
    }
    .eg-wheel-slice:hover {
      filter: brightness(1.15);
    }
    @media (prefers-reduced-motion: reduce) {
      .eg-shake,
      .eg-banner-pop,
      .eg-juice-p,
      .eg-glance-status.me {
        animation: none;
      }
    }

    .eg-sinuca-lamp {
      position: absolute;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background: radial-gradient(
        ellipse at 50% -18%,
        rgba(255, 209, 59, 0.26),
        rgba(255, 209, 59, 0.06) 42%,
        transparent 66%
      );
      mix-blend-mode: screen;
      animation: egLampFlicker 6s ease-in-out infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .eg-shell,
      .eg-banner,
      .eg-shot-log-row,
      .eg-sinuca-canvas-box,
      .eg-sinuca-lamp,
      .eg-stage-ribbon-dot {
        animation: none;
      }
    }

    @media (max-width: 820px) {
      .eg-box.eg-sinuca-stage { flex-direction: column; }
      .eg-sinuca-controls { flex: 1 1 auto; width: 100%; }
      .eg-shot-log { max-height: 96px; }
    }
    @media (max-width: 420px) {
      .eg-duel-score { font-size: 1.35rem; }
      .eg-duel-name { max-width: 84px; }
    }
  `;
  document.head.appendChild(style);
}

export abstract class BaseGamePanel implements GamePanelController {
  protected readonly gameId: GameTableId;
  protected container!: HTMLElement;
  protected ctx!: ExtraGamePanelContext;
  protected selectedChip: number | 'ALLIN' = 100;
  protected pending = false;
  protected errorMsg: string | null = null;
  protected localResult: ExtraGameResult | null = null;
  /** Bordão fixo da mesa, sorteado quando o painel abre. */
  protected readonly tableMeme = randomMeme('ambient');

  protected headerEl!: HTMLElement;
  protected chipsEl!: HTMLElement;
  protected stageEl!: HTMLElement;
  protected bannerEl!: HTMLElement;
  protected portraitEl: HTMLElement | null = null;

  private avatarPortrait: AvatarPortrait | null = null;
  private lastBannerKey = '';
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;
  private readonly rafIds = new Set<number>();
  private readonly timerIds = new Set<number>();
  protected destroyed = false;

  constructor(gameId: GameTableId) {
    this.gameId = gameId;
  }

  public mount(container: HTMLElement, ctx: ExtraGamePanelContext): void {
    injectExtraGameStyles();
    initQualityMonitor();
    this.destroyed = false;
    this.container = container;
    this.ctx = ctx;
    this.errorMsg = null;
    this.localResult = null;
    this.pending = false;

    container.innerHTML = `
      <div class="eg-shell" data-game-id="${this.gameId}">
        <div class="eg-topbar">
          <div class="eg-header"></div>
          <div class="eg-avatar-portrait" data-eg-portrait aria-hidden="true"></div>
        </div>
        <div class="eg-chips-bar"></div>
        <div class="eg-stage"></div>
        <div class="eg-banner-wrap"></div>
      </div>
    `;

    this.headerEl = container.querySelector('.eg-header') as HTMLElement;
    this.chipsEl = container.querySelector('.eg-chips-bar') as HTMLElement;
    this.stageEl = container.querySelector('.eg-stage') as HTMLElement;
    this.bannerEl = container.querySelector('.eg-banner-wrap') as HTMLElement;
    this.portraitEl = container.querySelector('[data-eg-portrait]') as HTMLElement;

    // Focus the room while a table is open + show the player's own avatar.
    document.body.classList.add('table-focus');
    try {
      this.avatarPortrait = AvatarPortrait.shared();
      if (this.portraitEl) this.avatarPortrait.attach(this.portraitEl);
      this.avatarPortrait.setAvatar(ctx.localPlayer.avatar);
    } catch {
      // No WebGL available — the panel still works without the portrait.
      this.avatarPortrait = null;
    }

    this.buildStage(this.stageEl);
    this.update(ctx);

    this.keyHandler = (e: KeyboardEvent) => {
      if (this.destroyed || e.code !== 'Space' || e.repeat) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.tagName === 'SUMMARY' ||
          active.tagName === 'BUTTON')
      ) {
        return;
      }
      if (document.querySelector('.modal-backdrop')) return;
      const primary =
        this.stageEl.querySelector<HTMLButtonElement>('[data-eg-primary]:not(:disabled)') ??
        this.stageEl.querySelector<HTMLButtonElement>('.btn-lg:not(:disabled)');
      if (primary) {
        e.preventDefault();
        primary.click();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  public update(ctx: ExtraGamePanelContext): void {
    if (this.destroyed) return;
    this.ctx = ctx;
    const chips = ctx.localPlayer.chips;
    if (typeof this.selectedChip === 'number' && chips > 0 && chips < this.selectedChip) {
      this.selectedChip = chips >= 50 ? 50 : 'ALLIN';
    }
    this.renderHeader();
    this.renderChipsBar();
    this.avatarPortrait?.setAvatar(ctx.localPlayer.avatar);
    this.syncStage(ctx);
    this.renderBanner();
  }

  public unmount(): void {
    this.destroyed = true;
    for (const id of this.rafIds) {
      cancelAnimationFrame(id);
    }
    this.rafIds.clear();
    for (const id of this.timerIds) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    this.timerIds.clear();
    this.onCleanup();
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    document.body.classList.remove('table-focus');
    this.avatarPortrait?.detach();
    this.avatarPortrait = null;
    this.portraitEl = null;
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  protected onCleanup(): void {
    // Subclasses can override if they hold extra references
  }

  protected scheduleRaf(cb: (now: number) => void): number {
    if (this.destroyed) return 0;
    const id = requestAnimationFrame((now) => {
      this.rafIds.delete(id);
      if (!this.destroyed) cb(now);
    });
    this.rafIds.add(id);
    return id;
  }

  protected scheduleTimeout(cb: () => void, ms: number): number {
    if (this.destroyed) return 0;
    const id = window.setTimeout(() => {
      this.timerIds.delete(id);
      if (!this.destroyed) cb();
    }, ms);
    this.timerIds.add(id);
    return id;
  }

  protected scheduleInterval(cb: () => void, ms: number): number {
    if (this.destroyed) return 0;
    const id = window.setInterval(() => {
      if (!this.destroyed) cb();
    }, ms);
    this.timerIds.add(id);
    return id;
  }

  protected getMaxBet(): number | null {
    return null;
  }

  protected resolveBetAmount(): number {
    const chips = Math.max(0, Math.floor(this.ctx.localPlayer.chips));
    const raw = this.selectedChip === 'ALLIN' ? chips : Math.min(chips, this.selectedChip);
    const cap = this.getMaxBet();
    return cap !== null ? Math.min(cap, raw) : raw;
  }

  protected isMatchPlaying(): boolean {
    return this.ctx.room.phase === 'playing';
  }

  protected canAffordBet(): boolean {
    return this.isMatchPlaying() && this.resolveBetAmount() > 0 && !this.pending;
  }

  protected showChipBar(): boolean {
    return true;
  }

  protected getCustomStatusBadge(): string {
    return '';
  }

  /** Short "how to play" hint; falls back to the shared per-game guide. */
  protected getHowToPlay(): string {
    return HOW_TO_PLAY[this.gameId] ?? '';
  }

  /** Compact "read at a glance" status shown under the title (turn, round, etc.). */
  protected getGlanceStatus(): { text: string; tone: 'me' | 'opp' | 'idle' } | null {
    return null;
  }

  protected renderHeader(): void {
    const item = getCatalogItem(this.gameId);
    const isHot = this.ctx.room.hotTable === this.gameId;
    const hotBadge = isHot ? '<span class="badge badge-gold">🔥 2X COFRE</span>' : '';
    const waitBadge = !this.isMatchPlaying()
      ? '<span class="badge badge-red">Aguardando partida</span>'
      : '';
    const customBadge = this.getCustomStatusBadge();
    const glanceStatus = this.getGlanceStatus();
    const stake = this.resolveBetAmount();
    const howTo = this.getHowToPlay();
    const glanceHtml = `
      <div class="eg-glance">
        <span class="eg-glance-box">
          <span class="eg-glance-label">Aposta</span>
          <strong class="eg-glance-value mono-num">${formatChips(stake)}</strong>
        </span>
        <span class="eg-glance-box">
          <span class="eg-glance-label">Banca</span>
          <strong class="eg-glance-value mono-num">${formatChips(this.ctx.localPlayer.chips)}</strong>
        </span>
        ${glanceStatus ? `<span class="eg-glance-status ${glanceStatus.tone}">${esc(glanceStatus.text)}</span>` : ''}
      </div>
    `;

    this.headerEl.innerHTML = `
      <div class="eg-title-wrap">
        <h3 class="eg-title">${esc(item.name)}</h3>
        <div class="eg-meta-row">
          <span class="badge badge-cyan">${esc(item.volatility)}</span>
          ${hotBadge}
          ${waitBadge}
          ${customBadge}
        </div>
        <p class="eg-desc">${esc(item.description)}</p>
        <div class="eg-meme-strip">
          <span class="eg-meme-emoji">${this.tableMeme.emoji}</span>
          <span class="eg-meme-text">${esc(this.tableMeme.text)}</span>
        </div>
        ${glanceHtml}
        ${
          howTo
            ? `<details class="eg-howto">
                 <summary>❓ Como jogar</summary>
                 <p>${esc(howTo)}</p>
               </details>`
            : ''
        }
      </div>
      <button type="button" class="btn btn-red btn-sm" data-eg-close>Sair</button>
    `;

    const closeBtn = this.headerEl.querySelector<HTMLButtonElement>('[data-eg-close]');
    closeBtn?.addEventListener('click', () => {
      this.ctx.playSfx('click');
      this.ctx.onClose();
    });
  }

  protected renderChipsBar(): void {
    if (!this.showChipBar()) {
      this.chipsEl.innerHTML = '';
      return;
    }
    const chips = Math.max(0, Math.floor(this.ctx.localPlayer.chips));
    const cap = this.getMaxBet();
    const effectiveAllIn = cap !== null ? Math.min(cap, chips) : chips;
    const presets = CHIP_PRESETS.map((amt) => {
      const active = this.selectedChip === amt ? 'active' : '';
      const disabled = chips < amt || (cap !== null && amt > cap) ? 'disabled' : '';
      return `<button type="button" class="chip-btn ${active}" data-eg-chip="${amt}" ${disabled}>${amt} 🪙</button>`;
    }).join('');
    const allInActive = this.selectedChip === 'ALLIN' ? 'active' : '';
    const allInDisabled = effectiveAllIn <= 0 ? 'disabled' : '';

    this.chipsEl.innerHTML = `
      <div class="chip-selector">
        ${presets}
        <button type="button" class="chip-btn allin ${allInActive}" data-eg-chip="ALLIN" ${allInDisabled}>
          ${cap !== null && chips > cap ? `MÁX (${effectiveAllIn})` : `ALL-IN (${effectiveAllIn})`}
        </button>
      </div>
      ${renderChipStack(this.resolveBetAmount(), this.selectedChip === 'ALLIN')}
    `;

    this.chipsEl.querySelectorAll<HTMLButtonElement>('[data-eg-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ctx.playSfx('click');
        const raw = btn.dataset.egChip;
        this.selectedChip = raw === 'ALLIN' ? 'ALLIN' : Number(raw);
        this.renderChipsBar();
        this.syncStage(this.ctx);
      });
    });
  }

  protected renderBanner(): void {
    if (this.errorMsg) {
      this.bannerEl.innerHTML = `
        <div class="eg-banner eg-banner-error">
          <span>⚠️ ${esc(this.errorMsg)}</span>
        </div>
      `;
      return;
    }
    const serverResult = getGameState(this.ctx, this.gameId)?.lastResult ?? null;
    const res = this.localResult ?? serverResult;
    if (!res) {
      this.bannerEl.innerHTML = '';
      return;
    }
    const cls = res.won ? 'eg-banner-win' : res.net === 0 ? 'eg-banner-info' : 'eg-banner-loss';
    const netText =
      res.net > 0
        ? `+${res.net} 🪙`
        : res.net < 0
          ? `${res.net} 🪙`
          : '0 🪙';
    const multBadge =
      typeof res.multiplier === 'number' && res.multiplier > 0
        ? `<span class="badge badge-gold mono-num">${res.multiplier.toFixed(2)}x</span>`
        : '';

    this.bannerEl.innerHTML = `
      <div class="eg-banner ${cls}">
        <span>${esc(res.headline)}</span>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          ${multBadge}
          <span class="mono-num">${esc(netText)}</span>
        </div>
      </div>
    `;

    // Only celebrate brand-new results, not every re-render.
    const bannerKey = `${res.headline}|${res.net}`;
    if (bannerKey !== this.lastBannerKey) {
      this.lastBannerKey = bannerKey;
      const banner = this.bannerEl.querySelector<HTMLElement>('.eg-banner');
      if (banner) shakeElement(banner, 'eg-shake');
      if (res.won) juiceBurst(this.stageEl, 'win');
      else if (res.net < 0) juiceBurst(this.stageEl, 'loss', 12);
      if (res.net !== 0) floatChipCallout(this.stageEl, res.net);
    }
  }

  protected async sendAction(
    action: string,
    opts: {
      amount?: number;
      data?: Record<string, unknown>;
      sfx?: ExtraGameSfxKind;
      suppressResultSfx?: boolean;
    } = {},
  ): Promise<{ ok: boolean; error?: string; result?: ExtraGameResult }> {
    if (this.pending) {
      return { ok: false, error: 'Aguarde a ação atual...' };
    }
    this.pending = true;
    this.errorMsg = null;
    const betAmount = opts.amount;
    if (typeof betAmount === 'number' && betAmount > 0 && betAmount >= this.ctx.localPlayer.chips) {
      this.ctx.playSfx('allin');
    } else if (opts.sfx) {
      this.ctx.playSfx(opts.sfx);
    }
    this.syncStage(this.ctx);

    try {
      const res = await this.ctx.sendGameAction(this.gameId, action, betAmount, opts.data);
      if (this.destroyed) return res;
      if (!res.ok) {
        this.errorMsg = res.error ?? 'Ação recusada pelo servidor.';
      } else if (res.result) {
        this.localResult = res.result;
        this.avatarPortrait?.react(
          res.result.won ? 'win' : res.result.net < 0 ? 'lose' : 'idle',
        );
        if (!opts.suppressResultSfx) {
          this.ctx.playSfx(res.result.won ? 'win' : 'loss');
        }
      }
      return res;
    } finally {
      if (!this.destroyed) {
        this.pending = false;
        this.renderChipsBar();
        this.syncStage(this.ctx);
        this.renderBanner();
      }
    }
  }

  protected abstract buildStage(stageEl: HTMLElement): void;
  protected abstract syncStage(ctx: ExtraGamePanelContext): void;
}
