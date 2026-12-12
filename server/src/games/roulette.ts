import {
  type AckResponse,
  type RouletteBet,
  type RouletteBetType,
  type RouletteColor,
  type RoulettePayoutEntry,
  type RouletteState,
} from '@cassino/shared';
import {
  applyChipDelta,
  applyWinGarnish,
  checkBankruptcy,
  checkEquityRecovery,
  contributeLossToVault,
  notifySnitchBetIfCaloteiro,
} from '../economy.js';
import {
  broadcastRoomState,
  emitAllIn,
  ensureSeatedForBet,
  pickRandom,
  pushFeed,
  speakDono,
  updatePlayerTitle,
} from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import { progressContract } from '../contracts.js';

const RED_NUMBERS = new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

const BETTING_MS = 15_000;
const SPINNING_MS = 3_500;
const PAYOUT_MS = 4_000;

export function getRouletteColor(num: number): RouletteColor {
  if (num === 0) return 'green';
  return RED_NUMBERS.has(num) ? 'red' : 'black';
}

export function createInitialRouletteState(): RouletteState {
  return {
    phase: 'betting',
    roundId: 1,
    phaseEndsAt: 0,
    bets: [],
    lastResult: null,
    history: [],
  };
}

export function startRouletteBetting(room: ServerRoom, now: number, advanceRound = false): void {
  const r = room.state.tables.roulette;
  r.phase = 'betting';
  if (advanceRound) {
    r.roundId += 1;
  }
  r.phaseEndsAt = now + BETTING_MS;
  r.bets = [];
  room.internal.rouletteBlindChoices.clear();
}

export function placeRouletteBet(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  type: RouletteBetType,
  value: number | undefined,
  amount: number,
): AckResponse {
  if (room.state.phase !== 'playing') {
    return {
      ok: false,
      error:
        room.state.phase === 'vault_event'
          ? 'Rodada de Cofre em andamento no Salão Central!'
          : 'A partida não está em andamento.',
    };
  }

  const r = room.state.tables.roulette;
  if (r.phase !== 'betting') {
    return { ok: false, error: 'Apostas fechadas! Aguarde o giro terminar.' };
  }

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  if (room.state.activeRuleCard?.id === 'roulette-odd-only' && type === 'even') {
    return {
      ok: false,
      error: 'Carta de Regra ativa: Roleta Só Ímpar! Apostas em Par estão bloqueadas.',
    };
  }

  if (type === 'number') {
    if (value === undefined || !Number.isInteger(value) || value < 0 || value > 36) {
      return { ok: false, error: 'Escolha um número válido entre 0 e 36.' };
    }
  }

  const cleanAmount = Math.trunc(amount);
  const minBet = player.chips < 10 ? 1 : 10;
  if (cleanAmount < minBet || cleanAmount > player.chips) {
    return { ok: false, error: 'Valor de aposta inválido para sua banca.' };
  }

  const seatRes = ensureSeatedForBet(ctx, room, player, 'roulette');
  if (!seatRes.ok) return seatRes;

  const isAllIn = cleanAmount === player.chips;
  applyChipDelta(room, playerId, -cleanAmount, 'bet_stake');

  player.stats.roundsBet += 1;
  player.stats.roundsWithoutBet = 0;

  const betIndex = r.bets.length;
  const bet: RouletteBet = {
    playerId: player.id,
    playerName: player.name,
    type,
    ...(type === 'number' ? { value } : {}),
    amount: cleanAmount,
    isAllIn,
  };
  r.bets.push(bet);

  if (type === 'blind') {
    const blindPool: RouletteBetType[] =
      room.state.activeRuleCard?.id === 'roulette-odd-only'
        ? ['red', 'black', 'odd']
        : ['red', 'black', 'odd', 'even'];
    room.internal.rouletteBlindChoices.set(betIndex, pickRandom(blindPool));
  }

  const betLabel =
    type === 'number'
      ? `número ${value}`
      : type === 'blind'
        ? 'NO ESCURO'
        : type.toUpperCase();
  notifySnitchBetIfCaloteiro(ctx, room, player, 'Roleta', `${betLabel} (${cleanAmount} 🪙)`);

  if (isAllIn) {
    emitAllIn(ctx, room, player, 'roulette', cleanAmount);
  }

  ctx.io.to(room.state.code).emit('table:roulette', r);
  broadcastRoomState(ctx, room);
  return { ok: true };
}

function resolveBetWin(
  room: ServerRoom,
  bet: RouletteBet,
  betIndex: number,
  winNumber: number,
  winColor: RouletteColor,
): number {
  let effectiveType = bet.type;
  let multiplier = 0;

  if (bet.type === 'blind') {
    effectiveType = room.internal.rouletteBlindChoices.get(betIndex) ?? 'red';
    multiplier = 2.5;
  }

  switch (effectiveType) {
    case 'red':
      return winNumber !== 0 && winColor === 'red' ? Math.round(bet.amount * (multiplier || 2)) : 0;
    case 'black':
      return winNumber !== 0 && winColor === 'black' ? Math.round(bet.amount * (multiplier || 2)) : 0;
    case 'even':
      return winNumber !== 0 && winNumber % 2 === 0 ? Math.round(bet.amount * (multiplier || 2)) : 0;
    case 'odd': {
      const oddMult =
        multiplier || (room.state.activeRuleCard?.id === 'roulette-odd-only' ? 2.5 : 2);
      return winNumber !== 0 && winNumber % 2 === 1 ? Math.round(bet.amount * oddMult) : 0;
    }
    case 'green':
      return winNumber === 0 ? bet.amount * 36 : 0;
    case 'number':
      return winNumber === bet.value ? bet.amount * 36 : 0;
    default:
      return 0;
  }
}

export function tickRoulette(ctx: ServerContext, room: ServerRoom, now: number): void {
  if (room.state.phase !== 'playing') return;
  const r = room.state.tables.roulette;

  if (r.phase === 'betting') {
    if (r.phaseEndsAt === 0) {
      startRouletteBetting(room, now, false);
      ctx.io.to(room.state.code).emit('table:roulette', r);
      return;
    }
    if (now >= r.phaseEndsAt) {
      if (r.bets.length === 0) {
        r.phaseEndsAt = now + BETTING_MS;
        ctx.io.to(room.state.code).emit('table:roulette', r);
        return;
      }
      r.phase = 'spinning';
      r.phaseEndsAt = now + SPINNING_MS;
      ctx.io.to(room.state.code).emit('table:roulette', r);
      broadcastRoomState(ctx, room);
    }
    return;
  }

  if (r.phase === 'spinning') {
    if (now >= r.phaseEndsAt) {
      settleRouletteSpin(ctx, room, now);
    }
    return;
  }

  if (r.phase === 'payout') {
    if (now >= r.phaseEndsAt) {
      startRouletteBetting(room, now, true);
      ctx.io.to(room.state.code).emit('table:roulette', r);
      broadcastRoomState(ctx, room);
    }
  }
}

function settleRouletteSpin(ctx: ServerContext, room: ServerRoom, now: number): void {
  const r = room.state.tables.roulette;
  const winNumber = Math.floor(Math.random() * 37);
  const winColor = getRouletteColor(winNumber);

  const perPlayer = new Map<
    string,
    { playerName: string; bet: number; payout: number; hasAllIn: boolean }
  >();

  r.bets.forEach((bet, idx) => {
    const payout = resolveBetWin(room, bet, idx, winNumber, winColor);
    const existing = perPlayer.get(bet.playerId) ?? {
      playerName: bet.playerName,
      bet: 0,
      payout: 0,
      hasAllIn: false,
    };
    existing.bet += bet.amount;
    existing.payout += payout;
    if (bet.isAllIn) existing.hasAllIn = true;
    perPlayer.set(bet.playerId, existing);
  });

  const payouts: RoulettePayoutEntry[] = [];
  let totalNet = 0;

  for (const [playerId, summary] of perPlayer.entries()) {
    const player = room.state.players[playerId];
    const net = summary.payout - summary.bet;
    totalNet += net;

    if (player) {
      if (summary.payout > 0) {
        applyChipDelta(room, playerId, summary.payout, 'game_win');
        if (net > 0) {
          player.stats.totalWon += net;
          player.stats.lossStreak = 0;
          if (summary.hasAllIn) {
            player.stats.allInWins += 1;
            player.stats.allInStreak += 1;
            progressContract(ctx, room, playerId, 'allin_winner', 1);
            if (room.state.activeRuleCard?.id === 'allin-bounty') {
              applyChipDelta(room, playerId, 200, 'allin_bounty');
              pushFeed(
                ctx,
                room,
                'rule',
                `Bônus do Corajoso! ${player.name} levou +200 🪙 pelo All-in vencedor!`,
                { actorId: playerId, actorName: player.name, amount: 200 },
              );
            }
          }
          if (room.state.hotTable === 'roulette') {
            const resenhaBonus = Math.min(50, Math.max(10, Math.round(net * 0.1)));
            applyChipDelta(room, playerId, resenhaBonus, 'game_win');
          }
          applyWinGarnish(ctx, room, playerId, net);
          checkEquityRecovery(ctx, room, playerId);
        }
      } else {
        player.stats.totalLost += summary.bet;
        player.stats.lossStreak += 1;
        player.stats.allInStreak = 0;
        contributeLossToVault(room, 'roulette', summary.bet);
      }
      updatePlayerTitle(room, player);
    }

    payouts.push({
      playerId,
      playerName: summary.playerName,
      bet: summary.bet,
      payout: summary.payout,
      net,
    });
  }

  r.lastResult = { number: winNumber, color: winColor, payouts };
  r.history.unshift({ number: winNumber, color: winColor });
  if (r.history.length > 15) {
    r.history.length = 15;
  }

  r.phase = 'payout';
  r.phaseEndsAt = now + PAYOUT_MS;

  const colorPt = winColor === 'red' ? 'Vermelho' : winColor === 'black' ? 'Preto' : 'Verde (0)';
  pushFeed(
    ctx,
    room,
    totalNet > 0 ? 'win' : 'loss',
    `Roleta parou no ${winNumber} (${colorPt})!`,
  );
  speakDono(ctx, room, totalNet > 0 ? 'win' : 'loss');

  ctx.io.to(room.state.code).emit('table:roulette', r);
  broadcastRoomState(ctx, room);

  for (const playerId of perPlayer.keys()) {
    checkBankruptcy(ctx, room, playerId);
  }
}
