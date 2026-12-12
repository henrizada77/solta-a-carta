import {
  ALL_GAME_IDS,
  MVP_TABLE_IDS,
  type AckResponse,
  type ExtraGameResult,
  type ExtraGameState,
  type GameTableId,
  type PlayerState,
} from '@cassino/shared';
import {
  applyChipDelta,
  applyWinGarnish,
  checkBankruptcy,
  checkEquityRecovery,
  contributeLossToVault,
  markBetRound,
  notifySnitchBetIfCaloteiro,
  resolveActiveDuelOnWin,
} from '../economy.js';
import { progressContract } from '../contracts.js';
import {
  broadcastRoomState,
  emitAllIn,
  ensureSeatedForBet,
  pushFeed,
  speakDono,
  updatePlayerTitle,
} from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';

export type ExtraGameActionResponse = AckResponse<{
  result?: ExtraGameResult;
  state: ExtraGameState;
}>;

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

export const EXTRA_GAME_IDS: readonly GameTableId[] = ALL_GAME_IDS.filter(
  (id) => !(MVP_TABLE_IDS as readonly string[]).includes(id),
);

export function createInitialExtraGamesState(): Record<string, ExtraGameState> {
  const result: Record<string, ExtraGameState> = {};
  for (const gameId of EXTRA_GAME_IDS) {
    const base: ExtraGameState = {
      gameId,
      phase: 'idle',
      roundId: 1,
      activePlayers: {},
      lastResult: null,
      history: [],
      meta: {},
    };

    if (gameId === 'zodiac-boteco') {
      const multipliers: Record<string, number> = {};
      const counts: Record<string, number> = {};
      for (const sign of ZODIAC_SIGNS) {
        multipliers[sign] = 9;
        counts[sign] = 0;
      }
      base.meta = { multipliers, counts };
    } else if (gameId === 'chaos-roulette') {
      base.meta = {
        sectors: [
          { id: 'mult4x', label: '4x Caos', multiplier: 4 },
          { id: 'confisca', label: 'Dono Confisca (0x)', multiplier: 0 },
          { id: '2x', label: 'Dobrou (2x)', multiplier: 2 },
          { id: 'imposto', label: 'Imposto (0.5x)', multiplier: 0.5 },
          { id: 'mult8x', label: '8x Insano', multiplier: 8 },
          { id: 'dobra_nada', label: 'Dobra ou Nada (3x)', multiplier: 3 },
          { id: 'salvo', label: 'Salvo (1.5x)', multiplier: 1.5 },
          { id: 'nada', label: 'Nada (0x)', multiplier: 0 },
        ],
      };
    }
    result[gameId] = base;
  }
  return result;
}

export function getOrCreateExtraState(
  room: ServerRoom,
  gameId: GameTableId,
): ExtraGameState {
  let state = room.state.extraGames[gameId];
  if (!state) {
    state = {
      gameId,
      phase: 'idle',
      roundId: 1,
      activePlayers: {},
      lastResult: null,
      history: [],
      meta: {},
    };
    room.state.extraGames[gameId] = state;
  }
  return state;
}

export function validateAndStakeExtraBet(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  rawAmount: number | undefined,
  betDetailLabel: string,
):
  | { ok: true; player: PlayerState; bet: number; isAllIn: boolean }
  | { ok: false; error: string } {
  if (room.state.phase !== 'playing') {
    return {
      ok: false,
      error:
        room.state.phase === 'vault_event'
          ? 'Rodada de Cofre em andamento no Salão Central!'
          : 'A partida não está em andamento.',
    };
  }

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const cleanAmount = Math.trunc(Number(rawAmount ?? 0));
  const minBet = player.chips < 10 ? 1 : 10;
  if (!Number.isFinite(cleanAmount) || cleanAmount < minBet || cleanAmount > player.chips) {
    return { ok: false, error: 'Valor de aposta inválido para sua banca.' };
  }

  const seatRes = ensureSeatedForBet(ctx, room, player, gameId);
  if (!seatRes.ok) return seatRes;

  const isAllIn = cleanAmount === player.chips;
  applyChipDelta(room, playerId, -cleanAmount, 'bet_stake');
  markBetRound(player);

  notifySnitchBetIfCaloteiro(ctx, room, player, gameId, `${betDetailLabel} (${cleanAmount} 🪙)`);
  if (isAllIn) {
    emitAllIn(ctx, room, player, gameId, cleanAmount);
  }

  return { ok: true, player, bet: cleanAmount, isAllIn };
}

export function chargeExtraAddOn(
  room: ServerRoom,
  player: PlayerState,
  cost: number,
  gameId: GameTableId,
): boolean {
  const cleanCost = Math.trunc(cost);
  if (cleanCost <= 0 || player.chips < cleanCost) return false;
  applyChipDelta(room, player.id, -cleanCost, 'bet_stake');
  markBetRound(player);
  if (player.chips === 0) {
    // caller can emitAllIn if appropriate
    void gameId;
  }
  return true;
}

export function emitExtraState(
  ctx: ServerContext,
  room: ServerRoom,
  gameId: GameTableId,
  state: ExtraGameState,
): void {
  ctx.io.to(room.state.code).emit('game:state', { gameId, state });
  broadcastRoomState(ctx, room);
}

export function settleExtraGame(
  ctx: ServerContext,
  room: ServerRoom,
  player: PlayerState,
  gameId: GameTableId,
  state: ExtraGameState,
  opts: {
    bet: number;
    payout: number;
    isAllIn: boolean;
    headline: string;
    multiplier?: number;
    details?: Record<string, unknown>;
    vaultLossMultiplier?: number;
    historyEntry?: Record<string, unknown>;
    suppressDono?: boolean;
  },
): ExtraGameActionResponse {
  const payout = Math.max(0, Math.round(opts.payout));
  const net = payout - opts.bet;
  const won = payout > 0 && payout >= opts.bet;

  if (payout > 0) {
    applyChipDelta(room, player.id, payout, 'game_win');
  }

  if (net > 0) {
    player.stats.totalWon += net;
    player.stats.lossStreak = 0;
    if (opts.isAllIn) {
      player.stats.allInWins += 1;
      player.stats.allInStreak += 1;
      progressContract(ctx, room, player.id, 'allin_winner', 1);
      if (room.state.activeRuleCard?.id === 'allin-bounty') {
        applyChipDelta(room, player.id, 200, 'allin_bounty');
        pushFeed(
          ctx,
          room,
          'rule',
          `Bônus do Corajoso! ${player.name} ganhou +200 🪙 pelo All-in vencedor!`,
          { actorId: player.id, actorName: player.name, amount: 200 },
        );
      }
    }
    if (room.state.hotTable === gameId) {
      const bonus = Math.min(50, Math.max(10, Math.round(net * 0.1)));
      applyChipDelta(room, player.id, bonus, 'game_win');
    }
    applyWinGarnish(ctx, room, player.id, net);
    checkEquityRecovery(ctx, room, player.id);
    if (!opts.suppressDono) {
      speakDono(ctx, room, 'win');
    }
  } else if (payout < opts.bet) {
    const loss = opts.bet - payout;
    player.stats.totalLost += loss;
    player.stats.lossStreak += 1;
    player.stats.allInStreak = 0;
    const vaultMult = opts.vaultLossMultiplier ?? 1;
    contributeLossToVault(room, gameId, loss * vaultMult);
    if (!opts.suppressDono) {
      speakDono(ctx, room, 'loss');
    }
  }

  updatePlayerTitle(room, player);

  const result: ExtraGameResult = {
    ok: true,
    won,
    bet: opts.bet,
    payout,
    net,
    multiplier: opts.multiplier,
    headline: opts.headline,
    details: opts.details,
  };

  state.lastResult = result;
  state.roundId += 1;
  state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';
  state.history.unshift(
    opts.historyEntry ?? {
      roundId: state.roundId - 1,
      playerName: player.name,
      won,
      bet: opts.bet,
      payout,
      multiplier: opts.multiplier,
      headline: opts.headline,
    },
  );
  if (state.history.length > 12) {
    state.history.length = 12;
  }

  pushFeed(
    ctx,
    room,
    net >= 0 ? 'win' : 'loss',
    `${player.name} em ${gameId}: ${opts.headline}`,
    { actorId: player.id, actorName: player.name, amount: payout || opts.bet },
  );

  if (won) {
    resolveActiveDuelOnWin(ctx, room, player.id, gameId);
  }
  progressContract(ctx, room, player.id, 'visit_5_games', 0, player.stats.tablesVisited.length);

  emitExtraState(ctx, room, gameId, state);
  checkBankruptcy(ctx, room, player.id);

  return { ok: true, data: { result, state } };
}
