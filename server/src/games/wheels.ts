import { type GameTableId } from '@cassino/shared';
import { pickRandom } from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

interface ChaosSector {
  id: string;
  label: string;
  multiplier: number;
  weight: number;
}

const CHAOS_SECTORS: readonly ChaosSector[] = [
  { id: 'mult4x', label: '4x Caos', multiplier: 4, weight: 8 },
  { id: 'confisca', label: 'Dono Confisca', multiplier: 0, weight: 22 },
  { id: '2x', label: 'Dobrou 2x', multiplier: 2, weight: 16 },
  { id: 'imposto', label: 'Imposto do Líder (0.5x)', multiplier: 0.5, weight: 16 },
  { id: 'mult8x', label: '8x Insano', multiplier: 8, weight: 3 },
  { id: 'dobra_nada', label: 'Dobra ou Nada 3x', multiplier: 3, weight: 10 },
  { id: 'salvo', label: 'Salvo 1.5x', multiplier: 1.5, weight: 15 },
  { id: 'nada', label: 'Nada (0x)', multiplier: 0, weight: 10 },
];

const ZODIAC_SIGNS = [
  'aries',
  'touro',
  'gemeos',
  'cancer',
  'leao',
  'virgem',
  'libra',
  'escorpiao',
  'sagitario',
  'capricornio',
  'aquario',
  'peixes',
] as const;

const SHAME_WEDGES: readonly { label: string; multiplier: number }[] = [
  { label: '0.5x Troco', multiplier: 0.5 },
  { label: '1.2x Cafezinho', multiplier: 1.2 },
  { label: '1.5x Cervejinha', multiplier: 1.5 },
  { label: '2x Resenha', multiplier: 2.0 },
  { label: '2.5x Moral', multiplier: 2.5 },
  { label: '3x Luxo', multiplier: 3.0 },
  { label: '0x Vergonha', multiplier: 0 },
  { label: '1.8x Milagre', multiplier: 1.8 },
];

function weightedChaosPick(bannedSector: string): { index: number; sector: ChaosSector; triggeredReroll: boolean } {
  const pickOne = (): number => {
    const total = CHAOS_SECTORS.reduce((acc, s) => acc + s.weight, 0);
    let r = Math.random() * total;
    for (let i = 0; i < CHAOS_SECTORS.length; i++) {
      r -= CHAOS_SECTORS[i]!.weight;
      if (r <= 0) return i;
    }
    return 0;
  };

  let idx = pickOne();
  let triggeredReroll = false;
  if (bannedSector && bannedSector !== 'none' && CHAOS_SECTORS[idx]!.id === bannedSector) {
    triggeredReroll = true;
    idx = pickOne();
  }
  return { index: idx, sector: CHAOS_SECTORS[idx]!, triggeredReroll };
}

export function handleWheelsAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (gameId === 'chaos-roulette') {
    return handleChaosRoulette(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'zodiac-boteco') {
    return handleZodiacBoteco(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'shame-wheel') {
    return handleShameWheel(ctx, room, playerId, action, amount);
  }
  return { ok: false, error: 'Jogo de roleta desconhecido.' };
}

function handleChaosRoulette(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'spin') {
    return { ok: false, error: 'Ação inválida na Roleta do Caos.' };
  }
  const banSector = typeof data.banSector === 'string' ? data.banSector : 'none';
  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'chaos-roulette',
    amount,
    banSector !== 'none' ? `Caos (ban ${banSector})` : 'Roleta do Caos',
  );
  if (!stake.ok) return stake;

  const state = getOrCreateExtraState(room, 'chaos-roulette');
  const { index, sector, triggeredReroll } = weightedChaosPick(banSector);

  // Banning a sector costs 10% protection fee from effective payout basis
  const effectiveStake = banSector !== 'none' ? Math.round(stake.bet * 0.9) : stake.bet;
  const payout = Math.round(effectiveStake * sector.multiplier);
  const headline =
    payout >= stake.bet
      ? `${sector.label}! Levou ${payout} 🪙!`
      : payout > 0
        ? `${sector.label} — sobrou ${payout} 🪙!`
        : `${sector.label}! Perdeu tudo!`;

  return settleExtraGame(ctx, room, stake.player, 'chaos-roulette', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: sector.multiplier,
    headline,
    details: {
      sectorId: sector.id,
      sectorLabel: sector.label,
      sectorIndex: index,
      bannedSector: banSector,
      multiplier: sector.multiplier,
      triggeredReroll,
    },
  });
}

function handleZodiacBoteco(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'spin') {
    return { ok: false, error: 'Ação inválida no Zodíaco de Boteco.' };
  }
  const rawSign = typeof data.sign === 'string' ? data.sign.toLowerCase() : 'touro';
  const pickedSign = (ZODIAC_SIGNS as readonly string[]).includes(rawSign) ? rawSign : 'touro';

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'zodiac-boteco',
    amount,
    `Signo ${pickedSign}`,
  );
  if (!stake.ok) return stake;

  const state = getOrCreateExtraState(room, 'zodiac-boteco');
  const meta = (state.meta ??= {});
  const multipliers = ((meta.multipliers as Record<string, number>) ??= {});
  const counts = ((meta.counts as Record<string, number>) ??= {});

  for (const sign of ZODIAC_SIGNS) {
    if (multipliers[sign] === undefined) multipliers[sign] = 9;
    if (counts[sign] === undefined) counts[sign] = 0;
  }

  counts[pickedSign] = (counts[pickedSign] ?? 0) + 1;
  const appliedMult = multipliers[pickedSign] ?? 9;

  const winningIndex = Math.floor(Math.random() * ZODIAC_SIGNS.length);
  const winningSign = ZODIAC_SIGNS[winningIndex]!;
  const won = winningSign === pickedSign;
  const payout = won ? Math.round(stake.bet * appliedMult) : 0;

  // Recompute underdog dynamic multipliers for the next round (range 5x..14x)
  const maxCount = Math.max(1, ...Object.values(counts));
  for (const sign of ZODIAC_SIGNS) {
    const ratio = (counts[sign] ?? 0) / maxCount;
    multipliers[sign] = Math.round(14 - ratio * 8);
  }

  const headline = won
    ? `DEU ${winningSign.toUpperCase()} (${appliedMult}x)! Levou ${payout} 🪙!`
    : `Caiu em ${winningSign.toUpperCase()} — seu signo ${pickedSign.toUpperCase()} ficou na saudade!`;

  return settleExtraGame(ctx, room, stake.player, 'zodiac-boteco', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: won ? appliedMult : 0,
    headline,
    details: {
      pickedSign,
      winningSign,
      winningIndex,
      multiplier: appliedMult,
    },
  });
}

interface ShameActive {
  bet: number;
  prize: number;
  multiplier: number;
  wedgeIndex: number;
  isAllIn: boolean;
  stage: 'choose_pin';
}

function handleShameWheel(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'shame-wheel');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  if (action === 'spin') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Escolha Levar ou Girar o Pino Dourado primeiro!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'shame-wheel',
      amount,
      'Roda da Vergonha',
    );
    if (!stake.ok) return stake;

    const wedgeIndex = Math.floor(Math.random() * SHAME_WEDGES.length);
    const wedge = SHAME_WEDGES[wedgeIndex]!;

    if (wedge.multiplier <= 0) {
      return settleExtraGame(ctx, room, stake.player, 'shame-wheel', state, {
        bet: stake.bet,
        payout: 0,
        isAllIn: stake.isAllIn,
        multiplier: 0,
        headline: 'Perda Total + Chapéu de Palhaço na primeira girada!',
        details: {
          stage: 'pin_bust',
          multiplier: 0,
          wedgeIndex,
        },
      });
    }

    const prize = Math.round(stake.bet * wedge.multiplier);
    const entry: ShameActive = {
      bet: stake.bet,
      prize,
      multiplier: wedge.multiplier,
      wedgeIndex,
      isAllIn: stake.isAllIn,
      stage: 'choose_pin',
    };
    state.activePlayers[playerId] = entry;
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: prize,
      net: prize - stake.bet,
      multiplier: wedge.multiplier,
      headline: `Caiu em ${wedge.label} (${prize} 🪙)! Vai LEVAR ou girar o PINO DOURADO?`,
      details: {
        stage: 'spun',
        multiplier: wedge.multiplier,
        wedgeIndex,
      },
    };
    emitExtraState(ctx, room, 'shame-wheel', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as ShameActive | undefined;
  if (!active) {
    return { ok: false, error: 'Gire a Roda da Vergonha primeiro!' };
  }

  if (action === 'take') {
    delete state.activePlayers[playerId];
    return settleExtraGame(ctx, room, player, 'shame-wheel', state, {
      bet: active.bet,
      payout: active.prize,
      isAllIn: active.isAllIn,
      multiplier: active.multiplier,
      headline: `Jogou seguro e levou ${active.prize} 🪙 (${active.multiplier}x)!`,
      details: {
        stage: 'taken',
        multiplier: active.multiplier,
        wedgeIndex: active.wedgeIndex,
      },
    });
  }

  if (action === 'double_pin') {
    delete state.activePlayers[playerId];
    const lucky = Math.random() < 0.48;
    const finalMult = lucky ? active.multiplier * 2 : 0;
    const payout = lucky ? active.prize * 2 : 0;
    return settleExtraGame(ctx, room, player, 'shame-wheel', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: finalMult,
      headline: lucky
        ? `PINO DOURADO BATEU! Dobrou para ${payout} 🪙 (${finalMult}x)!`
        : 'PINO DOURADO CAIU NA VERGONHA! Perda total + Chapéu de Palhaço!',
      details: {
        stage: lucky ? 'pin_won' : 'pin_bust',
        multiplier: finalMult,
        wedgeIndex: active.wedgeIndex,
      },
    });
  }

  void pickRandom;
  return { ok: false, error: 'Ação inválida na Roda da Vergonha.' };
}
