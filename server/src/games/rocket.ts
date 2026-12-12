import { type AckResponse, type RocketState } from '@cassino/shared';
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
  pushFeed,
  speakDono,
  updatePlayerTitle,
} from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import { progressContract } from '../contracts.js';

const BETTING_MS = 10_000;
const CRASHED_PAUSE_MS = 4_000;
const NORMAL_GROWTH_RATE = 0.000085;
const TURBO_GROWTH_RATE = 0.00013;
const LATENCY_GRACE_MS = 80;

export function generateCrashPoint(): number {
  const r = Math.random();
  if (r < 0.03) return 1.0;
  const raw = 0.96 / (1 - r);
  return Math.min(50, Math.max(1.02, Math.floor(raw * 100) / 100));
}

export function multiplierAtElapsed(elapsedMs: number, isTurbo: boolean): number {
  const rate = isTurbo ? TURBO_GROWTH_RATE : NORMAL_GROWTH_RATE;
  const val = Math.exp(Math.max(0, elapsedMs) * rate);
  return Math.max(1.0, Math.floor(val * 100) / 100);
}

function getGrowthRate(room: ServerRoom): number {
  return room.state.activeRuleCard?.id === 'rocket-turbo'
    ? TURBO_GROWTH_RATE
    : NORMAL_GROWTH_RATE;
}

function publicRocketPayload(room: ServerRoom): RocketState {
  const r = room.state.tables.rocket;
  return r.phase === 'flying' ? { ...r, crashPoint: null } : r;
}

export function createInitialRocketState(): RocketState {
  return {
    phase: 'betting',
    roundId: 1,
    phaseEndsAt: 0,
    startedAt: null,
    currentMultiplier: 1.0,
    crashPoint: null,
    bets: {},
    history: [],
  };
}

export function startRocketBetting(room: ServerRoom, now: number, advanceRound = false): void {
  const r = room.state.tables.rocket;
  r.phase = 'betting';
  if (advanceRound) {
    r.roundId += 1;
  }
  r.phaseEndsAt = now + BETTING_MS;
  r.startedAt = null;
  r.currentMultiplier = 1.0;
  r.crashPoint = null;
  r.bets = {};

  room.internal.rocketCrashPoint = null;
  room.internal.rocketCrashedAt = null;
  room.internal.rocketLossesSettled = false;
}

export function placeRocketBet(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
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

  const r = room.state.tables.rocket;
  if (r.phase !== 'betting') {
    return { ok: false, error: 'O foguete já decolou! Aguarde o próximo lançamento.' };
  }
  if (r.bets[playerId]) {
    return { ok: false, error: 'Você já embarcou neste voo!' };
  }

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const cleanAmount = Math.trunc(amount);
  const minBet = player.chips < 10 ? 1 : 10;
  if (cleanAmount < minBet || cleanAmount > player.chips) {
    return { ok: false, error: 'Valor de aposta inválido.' };
  }

  const seatRes = ensureSeatedForBet(ctx, room, player, 'rocket');
  if (!seatRes.ok) return seatRes;

  const isAllIn = cleanAmount === player.chips;
  applyChipDelta(room, playerId, -cleanAmount, 'bet_stake');

  player.stats.roundsBet += 1;
  player.stats.roundsWithoutBet = 0;

  r.bets[playerId] = {
    playerId: player.id,
    playerName: player.name,
    amount: cleanAmount,
    isAllIn,
    cashedOutAt: null,
    payout: 0,
  };

  notifySnitchBetIfCaloteiro(ctx, room, player, 'Foguete', `${cleanAmount} 🪙`);
  if (isAllIn) {
    emitAllIn(ctx, room, player, 'rocket', cleanAmount);
  }

  ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
  broadcastRoomState(ctx, room);
  return { ok: true };
}

export function cashoutRocket(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse<{ multiplier: number; payout: number }> {
  const r = room.state.tables.rocket;
  const bet = r.bets[playerId];
  if (!bet) {
    return { ok: false, error: 'Você não apostou neste voo.' };
  }
  if (bet.cashedOutAt !== null) {
    return { ok: false, error: 'Você já pulou fora deste voo!' };
  }
  if (r.startedAt === null) {
    return { ok: false, error: 'O foguete ainda não decolou.' };
  }

  const now = Date.now();
  const crashPoint = room.internal.rocketCrashPoint ?? 1.0;
  const rate = getGrowthRate(room);
  const crashTimeMs = Math.log(crashPoint) / rate;

  if (r.phase === 'betting') {
    return { ok: false, error: 'O foguete ainda está na plataforma.' };
  }

  if (r.phase === 'crashed') {
    const crashedAt = room.internal.rocketCrashedAt ?? 0;
    const withinGrace =
      !room.internal.rocketLossesSettled && now - crashedAt <= LATENCY_GRACE_MS;
    if (!withinGrace || crashPoint <= 1.01) {
      return { ok: false, error: 'Tarde demais! O foguete já explodiu!' };
    }
  }

  const rawElapsed = now - r.startedAt;
  const effectiveElapsed =
    rawElapsed >= crashTimeMs ? Math.max(0, rawElapsed - LATENCY_GRACE_MS) : rawElapsed;

  if (effectiveElapsed >= crashTimeMs || crashPoint <= 1.0) {
    return { ok: false, error: 'Tarde demais! O foguete explodiu!' };
  }

  const isTurbo = room.state.activeRuleCard?.id === 'rocket-turbo';
  const rawMult = multiplierAtElapsed(effectiveElapsed, isTurbo);
  const cashoutMult = Math.max(
    1.01,
    Math.min(Math.floor((crashPoint - 0.01) * 100) / 100, Math.max(1.01, rawMult)),
  );
  const payout = Math.round(bet.amount * cashoutMult);
  const net = payout - bet.amount;

  bet.cashedOutAt = cashoutMult;
  bet.payout = payout;

  const player = room.state.players[playerId];
  if (player) {
    applyChipDelta(room, playerId, payout, 'game_win');
    player.stats.totalWon += net;
    player.stats.lossStreak = 0;
    if (bet.isAllIn) {
      player.stats.allInWins += 1;
      player.stats.allInStreak += 1;
      progressContract(ctx, room, playerId, 'allin_winner', 1);
      if (room.state.activeRuleCard?.id === 'allin-bounty') {
        applyChipDelta(room, playerId, 200, 'allin_bounty');
      }
    }
    if (cashoutMult >= 4.0) {
      progressContract(ctx, room, playerId, 'rocket_4x', 1);
    }
    if (room.state.hotTable === 'rocket' && net > 0) {
      const bonus = Math.min(50, Math.max(10, Math.round(net * 0.1)));
      applyChipDelta(room, playerId, bonus, 'game_win');
    }
    applyWinGarnish(ctx, room, playerId, net);
    checkEquityRecovery(ctx, room, playerId);
    updatePlayerTitle(room, player);

    pushFeed(
      ctx,
      room,
      'win',
      `${player.name} pulou do Foguete em ${cashoutMult.toFixed(2)}x e levou ${payout} 🪙!`,
      { actorId: playerId, actorName: player.name, amount: payout },
    );
  }

  ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
  broadcastRoomState(ctx, room);
  return { ok: true, data: { multiplier: cashoutMult, payout } };
}

export function tickRocket(ctx: ServerContext, room: ServerRoom, now: number): void {
  if (room.state.phase !== 'playing') return;
  const r = room.state.tables.rocket;

  if (r.phase === 'betting') {
    if (r.phaseEndsAt === 0) {
      startRocketBetting(room, now, false);
      ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
      return;
    }
    if (now >= r.phaseEndsAt) {
      const hasBets = Object.keys(r.bets).length > 0;
      const hasSeated = Object.values(room.state.players).some(
        (p) => p.connected && p.seatedTable === 'rocket',
      );
      if (!hasBets && !hasSeated) {
        r.phaseEndsAt = now + BETTING_MS;
        ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
        return;
      }

      const crashPoint = generateCrashPoint();
      room.internal.rocketCrashPoint = crashPoint;
      room.internal.rocketCrashedAt = null;
      room.internal.rocketLossesSettled = false;
      room.internal.rocketLastBroadcastAt = now;

      r.phase = 'flying';
      r.startedAt = now;
      r.currentMultiplier = 1.0;
      r.crashPoint = null;
      r.phaseEndsAt = now + 120_000;

      ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
      broadcastRoomState(ctx, room);
    }
    return;
  }

  if (r.phase === 'flying') {
    const startedAt = r.startedAt ?? now;
    const crashPoint = room.internal.rocketCrashPoint ?? 1.05;
    const isTurbo = room.state.activeRuleCard?.id === 'rocket-turbo';
    const rate = getGrowthRate(room);
    const crashTimeMs = Math.log(crashPoint) / rate;
    const elapsed = now - startedAt;

    if (elapsed >= crashTimeMs) {
      r.phase = 'crashed';
      r.currentMultiplier = crashPoint;
      r.crashPoint = crashPoint;
      r.phaseEndsAt = now + CRASHED_PAUSE_MS;
      room.internal.rocketCrashedAt = now;
      room.internal.rocketLossesSettled = false;

      r.history.unshift(crashPoint);
      if (r.history.length > 15) {
        r.history.length = 15;
      }

      ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
      return;
    }

    r.currentMultiplier = multiplierAtElapsed(elapsed, isTurbo);
    if (now - room.internal.rocketLastBroadcastAt >= 120) {
      room.internal.rocketLastBroadcastAt = now;
      ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
    }
    return;
  }

  if (r.phase === 'crashed') {
    const crashedAt = room.internal.rocketCrashedAt ?? now;
    if (!room.internal.rocketLossesSettled && now - crashedAt >= 100) {
      room.internal.rocketLossesSettled = true;
      settleRocketLosses(ctx, room);
    }
    if (now >= r.phaseEndsAt) {
      startRocketBetting(room, now, true);
      ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
      broadcastRoomState(ctx, room);
    }
  }
}

function settleRocketLosses(ctx: ServerContext, room: ServerRoom): void {
  const r = room.state.tables.rocket;
  const losers: string[] = [];
  let winnersCount = 0;

  for (const bet of Object.values(r.bets)) {
    if (bet.cashedOutAt !== null) {
      winnersCount += 1;
      continue;
    }
    const player = room.state.players[bet.playerId];
    if (player) {
      player.stats.totalLost += bet.amount;
      player.stats.lossStreak += 1;
      player.stats.allInStreak = 0;
      contributeLossToVault(room, 'rocket', bet.amount);
      updatePlayerTitle(room, player);
      losers.push(player.id);
    }
  }

  const crashStr = (r.crashPoint ?? r.currentMultiplier).toFixed(2);
  if (losers.length > 0) {
    speakDono(ctx, room, 'loss');
    pushFeed(
      ctx,
      room,
      'loss',
      `KABUM! O Foguete explodiu em ${crashStr}x! (${losers.length} ficaram a pé!)`,
    );
  } else if (winnersCount > 0) {
    speakDono(ctx, room, 'win');
    pushFeed(
      ctx,
      room,
      'win',
      `Foguete explodiu em ${crashStr}x — todo mundo saltou a tempo!`,
    );
  }

  ctx.io.to(room.state.code).emit('table:rocket', publicRocketPayload(room));
  broadcastRoomState(ctx, room);

  for (const id of losers) {
    checkBankruptcy(ctx, room, id);
  }
}
