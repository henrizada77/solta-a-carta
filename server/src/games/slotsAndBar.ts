import {
  clonePoolBalls,
  computeNpcPoolShot,
  createInitialPoolRack,
  findSafeCueSpot,
  simulatePoolShot,
  type ExtraGameState,
  type GameTableId,
  type PoolBallState,
} from '@cassino/shared';
import {
  applyChipDelta,
  applyWinGarnish,
  checkBankruptcy,
  checkEquityRecovery,
  contributeLossToVault,
  markBetRound,
  resolveActiveDuelOnWin,
} from '../economy.js';
import { makeId, pickRandom, pushFeed, speakDono, updatePlayerTitle } from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

const TIGER_SYMBOLS = ['tigre', 'diamante', 'ficha', 'cerveja', 'sino', 'limao'] as const;
const BICHAO_ANIMALS = [
  'Capivara',
  'Pombo',
  'Caramelo',
  'Jacaré',
  'Tucano',
  'Gato',
  'Tamanduá',
  'Onça',
] as const;

function scoreTigerReels(reels: [string, string, string]): { mult: number; label: string } {
  const [a, b, c] = reels;
  if (a === b && b === c) {
    if (a === 'tigre') return { mult: 15, label: 'JACKPOT DO TIGRÃO (15x)!' };
    if (a === 'diamante') return { mult: 10, label: 'TRIO DE DIAMANTES (10x)!' };
    return { mult: 5, label: `TRIO DE ${a.toUpperCase()} (5x)!` };
  }
  const tigerCount = reels.filter((s) => s === 'tigre').length;
  if (tigerCount === 2) return { mult: 2.2, label: 'DOIS TIGRÕES (2.2x)!' };
  if (a === b || b === c || a === c) return { mult: 1.4, label: 'PARZINHO SORTUDO (1.4x)!' };
  return { mult: 0, label: 'O Tigrão fugiu com a ficha!' };
}

export function handleSlotsAndBarAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (gameId === 'tigrao-sortudo') {
    return handleTigrao(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'bichao-3000') {
    return handleBichao(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'sinuca-boteco') {
    return handleSinuca(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'dardo-no-dono') {
    return handleDardo(ctx, room, playerId, action, amount, data);
  }
  return { ok: false, error: 'Jogo de slot/bar desconhecido.' };
}

function handleTigrao(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'tigrao-sortudo');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const meta = (state.meta ??= {});
  const lastPlays = ((meta.lastPlays as Record<
    string,
    { bet: number; reels: [string, string, string]; lastPayout: number; canRespin: boolean; canDouble: boolean }
  >) ??= {});

  if (action === 'spin') {
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'tigrao-sortudo',
      amount,
      'Tigrão Sortudo',
    );
    if (!stake.ok) return stake;

    const reels: [string, string, string] = [
      TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
      TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
      TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
    ];
    const evalRes = scoreTigerReels(reels);
    const payout = Math.round(stake.bet * evalRes.mult);
    const respinCost = Math.max(10, Math.round(stake.bet * 0.5));

    lastPlays[playerId] = {
      bet: stake.bet,
      reels,
      lastPayout: payout,
      canRespin: evalRes.mult === 0 && stake.player.chips >= respinCost,
      canDouble: payout > 0 && stake.player.chips >= payout,
    };

    return settleExtraGame(ctx, room, stake.player, 'tigrao-sortudo', state, {
      bet: stake.bet,
      payout,
      isAllIn: stake.isAllIn,
      multiplier: evalRes.mult,
      headline:
        payout > 0
          ? `${evalRes.label} Levou ${payout} 🪙!`
          : `${evalRes.label} Trave 1 rolo ou tente de novo!`,
      details: {
        reels,
        multiplier: evalRes.mult,
        canRespin: lastPlays[playerId]!.canRespin,
        respinCost,
        canDouble: lastPlays[playerId]!.canDouble,
      },
    });
  }

  if (action === 'respin') {
    const prev = lastPlays[playerId];
    if (!prev || !prev.canRespin) {
      return { ok: false, error: 'Nenhum giro disponível para travar rolo!' };
    }
    const lockReel = Math.min(2, Math.max(0, Math.trunc(Number(data.lockReel ?? 0))));
    const respinCost = Math.max(10, Math.round(prev.bet * 0.5));
    if (player.chips < respinCost) {
      return { ok: false, error: 'Fichas insuficientes para re-spin.' };
    }

    applyChipDelta(room, playerId, -respinCost, 'bet_stake');
    markBetRound(player);

    const reels: [string, string, string] = [
      lockReel === 0
        ? prev.reels[0]
        : TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
      lockReel === 1
        ? prev.reels[1]
        : TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
      lockReel === 2
        ? prev.reels[2]
        : TIGER_SYMBOLS[Math.floor(Math.random() * TIGER_SYMBOLS.length)]!,
    ];
    const evalRes = scoreTigerReels(reels);
    const payout = Math.round(prev.bet * evalRes.mult);

    lastPlays[playerId] = {
      bet: prev.bet,
      reels,
      lastPayout: payout,
      canRespin: false,
      canDouble: payout > 0 && player.chips >= payout,
    };

    return settleExtraGame(ctx, room, player, 'tigrao-sortudo', state, {
      bet: respinCost,
      payout,
      isAllIn: player.chips === 0,
      multiplier: evalRes.mult,
      headline:
        payout > 0
          ? `RE-SPIN TRAVADO NO ROLO #${lockReel + 1}! ${evalRes.label} (+${payout} 🪙)!`
          : `Re-spin no rolo #${lockReel + 1} não encaixou!`,
      details: {
        reels,
        multiplier: evalRes.mult,
        canRespin: false,
        respinCost,
        canDouble: lastPlays[playerId]!.canDouble,
      },
    });
  }

  if (action === 'double') {
    const prev = lastPlays[playerId];
    if (!prev || !prev.canDouble || prev.lastPayout <= 0) {
      return { ok: false, error: 'Nenhum prêmio disponível para Dobra ou Zera!' };
    }
    if (player.chips < prev.lastPayout) {
      return { ok: false, error: 'Fichas insuficientes para arriscar o prêmio!' };
    }

    const riskStake = prev.lastPayout;
    applyChipDelta(room, playerId, -riskStake, 'bet_stake');
    markBetRound(player);

    const won = Math.random() < 0.49;
    const payout = won ? riskStake * 2 : 0;
    lastPlays[playerId]!.canDouble = false;

    return settleExtraGame(ctx, room, player, 'tigrao-sortudo', state, {
      bet: riskStake,
      payout,
      isAllIn: player.chips === 0,
      multiplier: won ? 2 : 0,
      headline: won
        ? `DOBRA OU ZERA BATEU! Virou ${payout} 🪙!`
        : 'ZEROU NO DOBRA OU ZERA! O Tigrão riu de você!',
      details: {
        reels: prev.reels,
        multiplier: won ? 2 : 0,
        canRespin: false,
        respinCost: 0,
        canDouble: false,
      },
    });
  }

  return { ok: false, error: 'Ação inválida no Tigrão Sortudo.' };
}

function handleBichao(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'spin') {
    return { ok: false, error: 'Ação inválida no Bichão 3000.' };
  }

  const mainAnimal = Math.min(7, Math.max(0, Math.trunc(Number(data.mainAnimal ?? 0))));
  const rawSafe =
    data.safeAnimal !== undefined ? Math.min(7, Math.max(0, Math.trunc(Number(data.safeAnimal)))) : (mainAnimal + 1) % 8;
  const safeAnimal = rawSafe === mainAnimal ? (mainAnimal + 1) % 8 : rawSafe;

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'bichao-3000',
    amount,
    `Bichão (${BICHAO_ANIMALS[mainAnimal]})`,
  );
  if (!stake.ok) return stake;

  // 1/16 chance of 15x jackpot (~93.75% RTP on main + safe refund)
  const roll = Math.random();
  let winningAnimal: number;
  let reels: [number, number, number];
  let outcome: 'jackpot' | 'safe' | 'miss';
  let payout = 0;
  let mult = 0;

  if (roll < 1 / 16) {
    winningAnimal = mainAnimal;
    reels = [mainAnimal, mainAnimal, mainAnimal];
    outcome = 'jackpot';
    mult = 15;
    payout = stake.bet * 15;
  } else {
    const others = [0, 1, 2, 3, 4, 5, 6, 7].filter((a) => a !== mainAnimal);
    winningAnimal = others[Math.floor(Math.random() * others.length)]!;
    const r0 = winningAnimal;
    const r1 = roll < 0.28 ? safeAnimal : others[Math.floor(Math.random() * others.length)]!;
    const r2 = others[Math.floor(Math.random() * others.length)]!;
    reels = [r0, r1, r2];

    if (reels.includes(safeAnimal)) {
      outcome = 'safe';
      mult = 0.5;
      payout = Math.round(stake.bet * 0.5);
    } else {
      outcome = 'miss';
      mult = 0;
      payout = 0;
    }
  }

  const state = getOrCreateExtraState(room, 'bichao-3000');
  const headline =
    outcome === 'jackpot'
      ? `JACKPOT NO ${BICHAO_ANIMALS[mainAnimal]!.toUpperCase()} (15x)! Levou ${payout} 🪙!`
      : outcome === 'safe'
        ? `Bicho Seguro (${BICHAO_ANIMALS[safeAnimal]}) apareceu! Devolveu ${payout} 🪙 (50%)!`
        : `Deu ${BICHAO_ANIMALS[winningAnimal]} — passou longe!`;

  return settleExtraGame(ctx, room, stake.player, 'bichao-3000', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: mult,
    headline,
    details: {
      mainAnimal,
      safeAnimal,
      reels,
      winningAnimal,
      outcome,
      animals: [...BICHAO_ANIMALS],
    },
  });
}

interface SinucaActive {
  bet: number;
  isAllIn: boolean;
  balls: PoolBallState[];
  ballsLeft: number;
  eightBallReady: boolean;
  pocketed: number[];
  multiplier: number;
  shotsLeft: number;
  stage: 'playing';
}

interface SinucaDuelShot {
  shotId: number;
  shooterId: string;
  shooterName: string;
  angle: number;
  power: number;
  calledPocket: number;
  pocketed: boolean;
  pocketedIds: number[];
  hitCalled: boolean;
  foul: boolean;
  pocketIndex: number | null;
  startBalls: PoolBallState[];
  endBalls: PoolBallState[];
  at: number;
}

interface SinucaDuel {
  id: string;
  status: 'open' | 'active' | 'finished';
  challengerId: string;
  challengerName: string;
  targetId: string;
  targetName: string;
  opponentId: string | null;
  opponentName: string | null;
  bet: number;
  pot: number;
  turnPlayerId: string | null;
  groups: Record<string, 'solid' | 'stripe'>;
  balls: PoolBallState[];
  scores: Record<string, number>;
  shotsTaken: Record<string, number>;
  shotsPerPlayer: number;
  roundsPlayed: number;
  lastShot: SinucaDuelShot | null;
  lastShotSeq: number;
  winnerId: string | null;
  winnerName: string | null;
  headline: string;
  createdAt: number;
  startedAt: number | null;
}

function getSinucaDuel(state: ExtraGameState): SinucaDuel | null {
  const raw = state.meta?.duel;
  if (!raw || typeof raw !== 'object') return null;
  return raw as SinucaDuel;
}

function isInSinucaDuel(duel: SinucaDuel | null, playerId: string): boolean {
  if (!duel || duel.status !== 'active') return false;
  return duel.challengerId === playerId || duel.opponentId === playerId;
}

const ZE_NPC_ID = 'NPC_ZE';
const ZE_NPC_NAME = 'Zé da Sinuca';
const ZE_HIT_LINES = [
  'Zé da Sinuca: "Essa caçapa já tem meu CPF, freguês!"',
  'Zé da Sinuca: "Aprende com quem dorme embaixo da mesa de sinuca!"',
  'Zé da Sinuca: "Efeito de boteco! Vai buscar o giz que o pai tá on!"',
] as const;
const ZE_MISS_LINES = [
  'Zé da Sinuca: "Pano torto! Esse giz azul tá vencido!"',
  'Zé da Sinuca: "Deixei na boca pra você não chorar pro Dono!"',
  'Zé da Sinuca: "Esperei a cerveja baixar... na próxima eu mato!"',
] as const;

function finishSinucaDuel(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  duel: SinucaDuel,
  winnerId: string,
  headline: string,
  actingPlayerId: string,
  extraDetails?: Record<string, unknown>,
): ExtraGameActionResponse {
  const loserId =
    winnerId === duel.challengerId ? duel.opponentId : duel.challengerId;
  const winner = winnerId !== ZE_NPC_ID ? room.state.players[winnerId] : undefined;
  const loser = loserId && loserId !== ZE_NPC_ID ? room.state.players[loserId] : undefined;
  const pot = duel.bet * 2;
  const winnerName = winnerId === ZE_NPC_ID ? ZE_NPC_NAME : (winner?.name ?? 'Vencedor');
  const loserName = loserId === ZE_NPC_ID ? ZE_NPC_NAME : (loser?.name ?? 'Adversário');

  duel.status = 'finished';
  duel.turnPlayerId = null;
  duel.winnerId = winnerId;
  duel.winnerName = winnerName;
  duel.headline = headline;

  if (winner) {
    const won = applyChipDelta(room, winnerId, pot, 'game_win');
    const netProfit = Math.max(0, won - duel.bet);
    winner.stats.totalWon += netProfit;
    winner.stats.lossStreak = 0;
    applyWinGarnish(ctx, room, winner.id, netProfit);
    checkEquityRecovery(ctx, room, winner.id);
    updatePlayerTitle(room, winner);
    resolveActiveDuelOnWin(ctx, room, winner.id, 'sinuca-boteco');
  }
  if (loser) {
    loser.stats.totalLost += duel.bet;
    loser.stats.lossStreak += 1;
    loser.stats.allInStreak = 0;
    if (winnerId === ZE_NPC_ID) {
      contributeLossToVault(room, 'sinuca-boteco', duel.bet);
    }
    updatePlayerTitle(room, loser);
  }

  pushFeed(
    ctx,
    room,
    winnerId === ZE_NPC_ID ? 'loss' : 'win',
    `${winnerName} venceu o X1 de Sinuca contra ${loserName} (${pot} 🪙)!`,
    { actorId: winner?.id ?? loser?.id, actorName: winnerName, amount: pot },
  );
  speakDono(
    ctx,
    room,
    winnerId === ZE_NPC_ID ? 'loss' : 'win',
    `X1 DE SINUCA! ${winnerName} deu aula de taco em ${loserName} e levou ${pot} 🪙!`,
  );

  const result = {
    ok: true,
    won: winnerId === actingPlayerId,
    bet: duel.bet,
    payout: winnerId === actingPlayerId ? pot : 0,
    net: winnerId === actingPlayerId ? duel.bet : -duel.bet,
    multiplier: 2,
    headline,
    details: {
      duel: duel as unknown as Record<string, unknown>,
      ...(extraDetails ?? {}),
    },
  };
  state.lastResult =
    duel.opponentId === ZE_NPC_ID
      ? result
      : { ...result, won: false, payout: 0, net: 0 };
  state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';

  emitExtraState(ctx, room, 'sinuca-boteco', state);
  if (loser) checkBankruptcy(ctx, room, loser.id);
  return { ok: true, data: { result, state } };
}

function drawSinucaDuel(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  duel: SinucaDuel,
  headline: string,
  extraDetails?: Record<string, unknown>,
): ExtraGameActionResponse {
  duel.status = 'finished';
  duel.turnPlayerId = null;
  duel.winnerId = null;
  duel.winnerName = 'Empate';
  duel.headline = headline;

  const challenger = room.state.players[duel.challengerId];
  if (challenger) {
    applyChipDelta(room, challenger.id, duel.bet, 'game_push');
    updatePlayerTitle(room, challenger);
  }
  if (duel.opponentId && duel.opponentId !== ZE_NPC_ID) {
    const opp = room.state.players[duel.opponentId];
    if (opp) {
      applyChipDelta(room, opp.id, duel.bet, 'game_push');
      updatePlayerTitle(room, opp);
    }
  }

  pushFeed(ctx, room, 'system', headline);
  const result = {
    ok: true,
    won: true,
    bet: duel.bet,
    payout: duel.bet,
    net: 0,
    multiplier: 1,
    headline,
    details: {
      duel: duel as unknown as Record<string, unknown>,
      ...(extraDetails ?? {}),
    },
  };
  state.lastResult = result;
  state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';
  emitExtraState(ctx, room, 'sinuca-boteco', state);
  return { ok: true, data: { result, state } };
}

/**
 * Refunds an open challenge (cancel, decline or player walked away) and clears the table.
 */
function refundSinucaDuel(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  duel: SinucaDuel,
  feedText: string,
): void {
  if (duel.status === 'open') {
    applyChipDelta(room, duel.challengerId, duel.bet, 'game_push');
    pushFeed(ctx, room, 'system', feedText);
  }
  state.meta = state.meta ?? {};
  delete state.meta.duel;
  state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';
  emitExtraState(ctx, room, 'sinuca-boteco', state);
}

/**
 * Called when a player stands up. Open invites are refunded; a running 1v1 is a forfeit.
 */
export function handleSinucaPlayerLeft(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  const state = room.state.extraGames['sinuca-boteco'];
  if (!state) return;
  const duel = getSinucaDuel(state);
  if (!duel) return;

  if (duel.status === 'open' && (duel.challengerId === playerId || duel.targetId === playerId)) {
    refundSinucaDuel(
      ctx,
      room,
      state,
      duel,
      `${duel.challengerName} saiu da mesa e o desafio de X1 foi cancelado (aposta devolvida).`,
    );
    return;
  }

  if (duel.status === 'active' && isInSinucaDuel(duel, playerId)) {
    const opponentId =
      duel.challengerId === playerId ? duel.opponentId : duel.challengerId;
    if (opponentId === ZE_NPC_ID) {
      finishSinucaDuel(
        ctx,
        room,
        state,
        duel,
        ZE_NPC_ID,
        `${ZE_NPC_NAME} venceu por W.O.: ${room.state.players[playerId]?.name ?? 'o adversário'} levantou da mesa!`,
        ZE_NPC_ID,
      );
      return;
    }
    const opponent = opponentId ? room.state.players[opponentId] : undefined;
    if (opponentId && opponent) {
      finishSinucaDuel(
        ctx,
        room,
        state,
        duel,
        opponentId,
        `${opponent.name} venceu por W.O.: ${room.state.players[playerId]?.name ?? 'o adversário'} levantou da mesa!`,
        opponentId,
      );
    }
  }
}

function countGroupRemaining(balls: readonly PoolBallState[], group: 'solid' | 'stripe'): number {
  return balls.filter((b) => b.group === group && !b.pocketed).length;
}

function countGroupPocketed(balls: readonly PoolBallState[], group: 'solid' | 'stripe'): number {
  return balls.filter((b) => b.group === group && b.pocketed).length;
}

function respawnCueIfNeeded(balls: PoolBallState[]): void {
  const cue = balls.find((b) => b.id === 0);
  if (cue && cue.pocketed) {
    const spot = findSafeCueSpot(balls);
    cue.x = spot.x;
    cue.y = spot.y;
    cue.vx = 0;
    cue.vy = 0;
    cue.pocketed = false;
  }
}

function makeSoloRack(): PoolBallState[] {
  // Solo mode uses cue + 3 solids + 8-ball so 3+1 balls match 5-shot arcade pacing
  return createInitialPoolRack().filter((b) => b.group !== 'stripe');
}

function handleSinucaDuel(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'sinuca-boteco');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const existing = getSinucaDuel(state);

  if (action === 'duel_npc') {
    if (existing) {
      if (existing.status === 'active') {
        return { ok: false, error: 'Já tem um X1 rolando nessa mesa! Espera acabar.' };
      }
      if (existing.status === 'open' && Date.now() - existing.createdAt < 120_000) {
        return { ok: false, error: 'Já tem um desafio de X1 aberto nessa mesa!' };
      }
      if (existing.status === 'open') {
        applyChipDelta(room, existing.challengerId, existing.bet, 'game_push');
        pushFeed(ctx, room, 'system', 'Desafio de X1 antigo expirou e a aposta foi devolvida.');
        delete state.meta!.duel;
      }
    }

    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Encerre sua mesa solo antes de desafiar o Zé da Sinuca.' };
    }

    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'sinuca-boteco',
      amount,
      'X1 vs Zé da Sinuca',
    );
    if (!stake.ok) return stake;

    const duel: SinucaDuel = {
      id: makeId('duel'),
      status: 'active',
      challengerId: playerId,
      challengerName: player.name,
      targetId: ZE_NPC_ID,
      targetName: ZE_NPC_NAME,
      opponentId: ZE_NPC_ID,
      opponentName: ZE_NPC_NAME,
      bet: stake.bet,
      pot: stake.bet * 2,
      turnPlayerId: playerId,
      groups: { [playerId]: 'solid', [ZE_NPC_ID]: 'stripe' },
      balls: createInitialPoolRack(),
      scores: { [playerId]: 0, [ZE_NPC_ID]: 0 },
      shotsTaken: { [playerId]: 0, [ZE_NPC_ID]: 0 },
      shotsPerPlayer: 8,
      roundsPlayed: 0,
      lastShot: null,
      lastShotSeq: 0,
      winnerId: null,
      winnerName: null,
      headline: `X1 vs ${ZE_NPC_NAME}! Você joga nas LISAS e o Zé nas LISTRADAS — mate a Bola 8!`,
      createdAt: Date.now(),
      startedAt: Date.now(),
    };
    state.meta = state.meta ?? {};
    state.meta.duel = duel;
    state.phase = 'active';
    const result = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: duel.headline,
      details: { duel: duel as unknown as Record<string, unknown> },
    };
    state.lastResult = result;

    pushFeed(
      ctx,
      room,
      'allin',
      `${player.name} desafiou ${ZE_NPC_NAME} pro X1 de Sinuca valendo ${stake.bet} 🪙 (pote ${duel.pot} 🪙)!`,
      { actorId: playerId, actorName: player.name, amount: stake.bet },
    );
    speakDono(
      ctx,
      room,
      'allin',
      `X1 NA ÁREA! ${player.name} encarou ${ZE_NPC_NAME} valendo ${duel.pot} 🪙!`,
    );
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { result, state } };
  }

  if (action === 'duel_open' || action === 'duel_create') {
    if (existing) {
      if (existing.status === 'active') {
        return { ok: false, error: 'Já tem um X1 rolando nessa mesa! Espera acabar.' };
      }
      if (existing.status === 'open' && Date.now() - existing.createdAt < 120_000) {
        return { ok: false, error: 'Já tem um desafio de X1 aberto nessa mesa!' };
      }
      if (existing.status === 'open') {
        applyChipDelta(room, existing.challengerId, existing.bet, 'game_push');
        pushFeed(ctx, room, 'system', 'Desafio de X1 antigo expirou e a aposta foi devolvida.');
        delete state.meta!.duel;
      }
    }

    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Encerre sua mesa solo antes de chamar alguém pro X1.' };
    }

    const targetId = String(data.targetId ?? '');
    const target = room.state.players[targetId];
    if (!target || target.id === playerId) {
      return { ok: false, error: 'Escolha um parceiro de verdade pra chamar pro X1.' };
    }
    if (!target.connected) {
      return { ok: false, error: `${target.name} está desconectado(a) agora.` };
    }

    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'sinuca-boteco',
      amount,
      `X1 de Sinuca vs ${target.name}`,
    );
    if (!stake.ok) return stake;

    const duel: SinucaDuel = {
      id: makeId('duel'),
      status: 'open',
      challengerId: playerId,
      challengerName: player.name,
      targetId: target.id,
      targetName: target.name,
      opponentId: null,
      opponentName: null,
      bet: stake.bet,
      pot: stake.bet * 2,
      turnPlayerId: null,
      groups: { [playerId]: 'solid', [target.id]: 'stripe' },
      balls: createInitialPoolRack(),
      scores: {},
      shotsTaken: {},
      shotsPerPlayer: 8,
      roundsPlayed: 0,
      lastShot: null,
      lastShotSeq: 0,
      winnerId: null,
      winnerName: null,
      headline: `${player.name} desafiou ${target.name} pro X1 de Sinuca!`,
      createdAt: Date.now(),
      startedAt: null,
    };
    state.meta = state.meta ?? {};
    state.meta.duel = duel;
    state.phase = 'active';

    pushFeed(
      ctx,
      room,
      'allin',
      `${player.name} chamou ${target.name} pro X1 de Sinuca valendo ${stake.bet} 🪙! ${target.name}, senta na mesa pra aceitar!`,
      { actorId: playerId, actorName: player.name, amount: stake.bet },
    );
    speakDono(
      ctx,
      room,
      'allin',
      `X1 DE SINUCA! ${player.name} desafiou ${target.name} valendo ${stake.bet} 🪙! Aceita ou arrega!`,
    );
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { state } };
  }

  if (action === 'duel_accept') {
    if (!existing || existing.status !== 'open') {
      return { ok: false, error: 'Nenhum desafio de X1 aberto pra aceitar.' };
    }
    if (existing.targetId !== playerId) {
      return { ok: false, error: 'Esse desafio não foi feito pra você.' };
    }
    if (player.seatedTable !== 'sinuca-boteco') {
      return { ok: false, error: 'Senta na mesa de Sinuca pra aceitar o X1!' };
    }
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Encerre sua mesa solo antes de entrar no X1.' };
    }

    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'sinuca-boteco',
      existing.bet,
      `X1 de Sinuca vs ${existing.challengerName}`,
    );
    if (!stake.ok) return stake;

    existing.status = 'active';
    existing.opponentId = playerId;
    existing.opponentName = player.name;
    existing.pot = existing.bet * 2;
    existing.turnPlayerId = existing.challengerId;
    existing.groups = { [existing.challengerId]: 'solid', [playerId]: 'stripe' };
    existing.balls = createInitialPoolRack();
    existing.scores = { [existing.challengerId]: 0, [playerId]: 0 };
    existing.shotsTaken = { [existing.challengerId]: 0, [playerId]: 0 };
    existing.roundsPlayed = 0;
    existing.lastShot = null;
    existing.lastShotSeq = 0;
    existing.startedAt = Date.now();
    existing.headline = `X1 valendo ${existing.pot} 🪙: ${existing.challengerName} (Lisas) x ${player.name} (Listradas)!`;
    state.phase = 'active';

    pushFeed(
      ctx,
      room,
      'allin',
      `X1 DE SINUCA COMEÇOU: ${existing.challengerName} x ${player.name} — pote de ${existing.pot} 🪙!`,
      { actorId: playerId, actorName: player.name, amount: existing.pot },
    );
    speakDono(
      ctx,
      room,
      'allin',
      `X1 NA MESA! ${existing.challengerName} contra ${player.name} por ${existing.pot} 🪙!`,
    );
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { state } };
  }

  if (action === 'duel_decline') {
    if (!existing || existing.status !== 'open' || existing.targetId !== playerId) {
      return { ok: false, error: 'Nenhum desafio seu pra recusar.' };
    }
    refundSinucaDuel(
      ctx,
      room,
      state,
      existing,
      `${player.name} recusou o X1 de ${existing.challengerName}. Aposta devolvida!`,
    );
    return { ok: true, data: { state } };
  }

  if (action === 'duel_cancel') {
    if (!existing || existing.status !== 'open' || existing.challengerId !== playerId) {
      return { ok: false, error: 'Nenhum desafio seu pra cancelar.' };
    }
    refundSinucaDuel(
      ctx,
      room,
      state,
      existing,
      `${existing.challengerName} cancelou o desafio de X1. Aposta devolvida!`,
    );
    return { ok: true, data: { state } };
  }

  if (!existing || existing.status !== 'active') {
    return { ok: false, error: 'Nenhum X1 rolando agora.' };
  }
  if (!isInSinucaDuel(existing, playerId)) {
    return { ok: false, error: 'Você não está jogando esse X1.' };
  }

  const opponentId =
    existing.challengerId === playerId ? existing.opponentId : existing.challengerId;

  if (action === 'duel_flee' || action === 'duel_forfeit') {
    if (!opponentId) return { ok: false, error: 'Adversário não encontrado.' };
    if (opponentId === ZE_NPC_ID) {
      return finishSinucaDuel(
        ctx,
        room,
        state,
        existing,
        ZE_NPC_ID,
        `${player.name} arregou! ${ZE_NPC_NAME} levou o pote de ${existing.pot} 🪙.`,
        playerId,
      );
    }
    const opponent = room.state.players[opponentId];
    return finishSinucaDuel(
      ctx,
      room,
      state,
      existing,
      opponentId,
      `${player.name} arregou! ${opponent?.name ?? 'O adversário'} levou o pote de ${existing.pot} 🪙.`,
      playerId,
    );
  }

  if (action === 'duel_wo') {
    const opponent = opponentId ? room.state.players[opponentId] : undefined;
    if (!opponent || opponent.connected) {
      return { ok: false, error: 'O adversário ainda está conectado. Jogue a sério!' };
    }
    return finishSinucaDuel(
      ctx,
      room,
      state,
      existing,
      playerId,
      `${player.name} venceu por W.O. contra ${opponent.name} e levou ${existing.pot} 🪙!`,
      playerId,
    );
  }

  if (action === 'duel_shoot') {
    if (existing.turnPlayerId !== playerId) {
      const current = existing.turnPlayerId
        ? room.state.players[existing.turnPlayerId]?.name ?? 'o adversário'
        : 'o adversário';
      return { ok: false, error: `Calma no taco! É a vez de ${current}.` };
    }

    const power = Math.min(1, Math.max(0.08, Number(data.power ?? 0.6)));
    const angle = Number(data.angle ?? 0);
    const calledPocket = Math.min(5, Math.max(0, Math.trunc(Number(data.calledPocket ?? 0))));

    const shooterGroup = existing.groups[playerId] ?? 'solid';
    const oppGroup: 'solid' | 'stripe' = shooterGroup === 'solid' ? 'stripe' : 'solid';
    const remainingBefore = countGroupRemaining(existing.balls, shooterGroup);

    const startBalls = clonePoolBalls(existing.balls);
    respawnCueIfNeeded(startBalls);
    const sim = simulatePoolShot(startBalls, angle, power);
    respawnCueIfNeeded(sim.endBalls);
    existing.balls = sim.endBalls;

    const myGroupPocketed = sim.pocketedIds.filter(
      (id) => startBalls.find((b) => b.id === id)?.group === shooterGroup,
    );
    const oppGroupPocketed = sim.pocketedIds.filter(
      (id) => startBalls.find((b) => b.id === id)?.group === oppGroup,
    );
    const eightPocketed = sim.pocketedIds.includes(8);
    const firstHitBall =
      sim.firstHitId !== null ? startBalls.find((b) => b.id === sim.firstHitId) : undefined;
    const hitWrongFirst =
      firstHitBall !== undefined &&
      firstHitBall.group !== shooterGroup &&
      !(remainingBefore === 0 && firstHitBall.group === 'eight');
    const foul = sim.scratched || sim.firstHitId === null || (hitWrongFirst && myGroupPocketed.length === 0);

    const pocketedOwn = myGroupPocketed.length > 0 && !foul;
    const primaryPocketId =
      myGroupPocketed[0] ?? sim.pocketedIds.find((id) => id !== 0) ?? null;
    const pocketIndex =
      primaryPocketId !== null ? (sim.pocketMap[primaryPocketId] ?? null) : null;
    const hitCalled = pocketIndex !== null && pocketIndex === calledPocket;

    existing.shotsTaken[playerId] = (existing.shotsTaken[playerId] ?? 0) + 1;
    existing.scores[playerId] = countGroupPocketed(existing.balls, shooterGroup);
    if (opponentId) {
      existing.scores[opponentId] = countGroupPocketed(existing.balls, oppGroup);
    }

    existing.lastShotSeq += 1;
    const shot: SinucaDuelShot = {
      shotId: existing.lastShotSeq,
      shooterId: playerId,
      shooterName: player.name,
      angle: Number(angle.toFixed(3)),
      power: Number(power.toFixed(2)),
      calledPocket,
      pocketed: myGroupPocketed.length > 0 || eightPocketed,
      pocketedIds: sim.pocketedIds,
      hitCalled,
      foul,
      pocketIndex,
      startBalls,
      endBalls: clonePoolBalls(existing.balls),
      at: Date.now(),
    };
    existing.lastShot = shot;

    // 8-Ball Immediate Win / Loss Check
    if (eightPocketed) {
      const legalEightWin = remainingBefore === 0 && !sim.scratched;
      if (legalEightWin) {
        existing.scores[playerId] = 4;
        return finishSinucaDuel(
          ctx,
          room,
          state,
          existing,
          playerId,
          `🎱 BOLA 8 NA CAÇAPA! ${player.name} limpou a mesa e faturou ${existing.pot} 🪙!`,
          playerId,
          {
            duelShot: shot as unknown as Record<string, unknown>,
            startBalls,
            endBalls: shot.endBalls,
            pocketedIds: sim.pocketedIds,
            scratched: sim.scratched,
            chalkTip: true,
          },
        );
      }

      if (opponentId) {
        const oppName = opponentId === ZE_NPC_ID ? ZE_NPC_NAME : (room.state.players[opponentId]?.name ?? 'Adversário');
        return finishSinucaDuel(
          ctx,
          room,
          state,
          existing,
          opponentId,
          `💀 BOLA 8 PREMATURA / FALTA! ${player.name} entregou o pote de ${existing.pot} 🪙 pra ${oppName}!`,
          playerId,
          {
            duelShot: shot as unknown as Record<string, unknown>,
            startBalls,
            endBalls: shot.endBalls,
            pocketedIds: sim.pocketedIds,
            scratched: sim.scratched,
            chalkTip: true,
          },
        );
      }
    }

    const keepTurn = pocketedOwn && !foul;
    const headline = foul
      ? sim.scratched
        ? `FALTA! ${player.name} matou a branca — passa a vez!`
        : `FALTA! ${player.name} não acertou bola do seu grupo — passa a vez!`
      : pocketedOwn
        ? `BOA! ${player.name} encaçapou (${myGroupPocketed.length}) e continua no taco!`
        : oppGroupPocketed.length > 0
          ? `${player.name} ajudou o adversário e perdeu a vez!`
          : `${player.name} bateu firme, mas não caiu. Passa a vez!`;

    // If playing vs Zé da Sinuca: keep turn on legal pot, else simulate Zé's physics turn!
    if (opponentId === ZE_NPC_ID) {
      if (keepTurn) {
        existing.turnPlayerId = playerId;
        existing.headline = headline;
        state.phase = 'active';
        const result = {
          ok: true,
          won: true,
          bet: existing.bet,
          payout: 0,
          net: 0,
          headline,
          details: {
            duelShot: shot as unknown as Record<string, unknown>,
            zeShots: [],
            startBalls,
            endBalls: shot.endBalls,
            angle: shot.angle,
            power: shot.power,
            pocketedIds: sim.pocketedIds,
            pocketedThisShot: true,
            pocketIndex,
            hitCalled,
            foul: false,
            scratched: sim.scratched,
            scores: existing.scores,
            turnPlayerId: playerId,
            chalkTip: true,
          },
        };
        state.lastResult = result;
        emitExtraState(ctx, room, 'sinuca-boteco', state);
        return { ok: true, data: { result, state } };
      }

      // Zé da Sinuca's turn (can chain up to 2 shots if he legally sinks a stripe!)
      const zeShots: SinucaDuelShot[] = [];
      let zeLine = '';
      let zeFinishedWinner: string | null = null;
      let zeFinishHeadline = '';

      for (let zTurn = 0; zTurn < 2; zTurn++) {
        const zeStart = clonePoolBalls(existing.balls);
        respawnCueIfNeeded(zeStart);
        const zeRemain = countGroupRemaining(zeStart, 'stripe');
        const aiPlan = computeNpcPoolShot(zeStart, zeRemain === 0 ? 'eight' : 'stripe');
        const zeSim = simulatePoolShot(zeStart, aiPlan.angle, aiPlan.power);
        respawnCueIfNeeded(zeSim.endBalls);
        existing.balls = zeSim.endBalls;

        const zeOwn = zeSim.pocketedIds.filter(
          (id) => zeStart.find((b) => b.id === id)?.group === 'stripe',
        );
        const zeEight = zeSim.pocketedIds.includes(8);
        const zeFirst =
          zeSim.firstHitId !== null ? zeStart.find((b) => b.id === zeSim.firstHitId) : undefined;
        const zeWrongFirst =
          zeFirst !== undefined &&
          zeFirst.group !== 'stripe' &&
          !(zeRemain === 0 && zeFirst.group === 'eight');
        const zeFoul =
          zeSim.scratched || zeSim.firstHitId === null || (zeWrongFirst && zeOwn.length === 0);
        const zePocketedOwn = zeOwn.length > 0 && !zeFoul;
        const zePId = zeOwn[0] ?? zeSim.pocketedIds.find((id) => id !== 0) ?? null;
        const zePocketIdx = zePId !== null ? (zeSim.pocketMap[zePId] ?? null) : null;

        existing.shotsTaken[ZE_NPC_ID] = (existing.shotsTaken[ZE_NPC_ID] ?? 0) + 1;
        existing.scores[playerId] = countGroupPocketed(existing.balls, 'solid');
        existing.scores[ZE_NPC_ID] = countGroupPocketed(existing.balls, 'stripe');
        existing.lastShotSeq += 1;

        const zShot: SinucaDuelShot = {
          shotId: existing.lastShotSeq,
          shooterId: ZE_NPC_ID,
          shooterName: ZE_NPC_NAME,
          angle: aiPlan.angle,
          power: aiPlan.power,
          calledPocket: aiPlan.calledPocket,
          pocketed: zeOwn.length > 0 || zeEight,
          pocketedIds: zeSim.pocketedIds,
          hitCalled: zePocketIdx !== null && zePocketIdx === aiPlan.calledPocket,
          foul: zeFoul,
          pocketIndex: zePocketIdx,
          startBalls: zeStart,
          endBalls: clonePoolBalls(existing.balls),
          at: Date.now(),
        };
        zeShots.push(zShot);
        existing.lastShot = zShot;

        if (zeEight) {
          if (zeRemain === 0 && !zeSim.scratched) {
            existing.scores[ZE_NPC_ID] = 4;
            zeFinishedWinner = ZE_NPC_ID;
            zeFinishHeadline = `🎱 ${ZE_NPC_NAME} encaçapou a Bola 8 e levou ${existing.pot} 🪙!`;
          } else {
            zeFinishedWinner = playerId;
            zeFinishHeadline = `😂 ${ZE_NPC_NAME} matou a Bola 8 antes da hora! ${player.name} levou ${existing.pot} 🪙!`;
          }
          break;
        }

        zeLine = zePocketedOwn ? pickRandom(ZE_HIT_LINES) : pickRandom(ZE_MISS_LINES);
        if (!zePocketedOwn) break;
      }

      const pScore = existing.scores[playerId] ?? 0;
      const zScore = existing.scores[ZE_NPC_ID] ?? 0;
      existing.roundsPlayed += 1;

      const sharedDetails: Record<string, unknown> = {
        duelShot: shot as unknown as Record<string, unknown>,
        zeShot: zeShots[0] as unknown as Record<string, unknown> | undefined,
        zeShots: zeShots as unknown as Array<Record<string, unknown>>,
        startBalls,
        endBalls: clonePoolBalls(existing.balls),
        angle: shot.angle,
        power: shot.power,
        calledPocket,
        pocketedIds: sim.pocketedIds,
        pocketedThisShot: pocketedOwn,
        pocketIndex,
        hitCalled,
        foul,
        scratched: sim.scratched,
        scores: existing.scores,
        turnPlayerId: playerId,
        chalkTip: true,
      };

      if (zeFinishedWinner) {
        return finishSinucaDuel(
          ctx,
          room,
          state,
          existing,
          zeFinishedWinner,
          zeFinishHeadline,
          playerId,
          sharedDetails,
        );
      }

      existing.turnPlayerId = playerId;
      existing.headline = `${zeLine} (${pScore} x ${zScore})`;
      state.phase = 'active';
      const result = {
        ok: true,
        won: pocketedOwn,
        bet: existing.bet,
        payout: 0,
        net: 0,
        headline: `${headline} | ${zeLine}`,
        details: sharedDetails,
      };
      state.lastResult = result;
      emitExtraState(ctx, room, 'sinuca-boteco', state);
      return { ok: true, data: { result, state } };
    }

    // PvP X1 turn switch
    existing.turnPlayerId = keepTurn ? playerId : opponentId;
    existing.roundsPlayed += keepTurn ? 0 : 1;
    existing.headline = headline;
    state.phase = 'active';
    const result = {
      ok: true,
      won: pocketedOwn,
      bet: existing.bet,
      payout: 0,
      net: 0,
      headline,
      details: {
        duelShot: shot as unknown as Record<string, unknown>,
        startBalls,
        endBalls: shot.endBalls,
        angle: shot.angle,
        power: shot.power,
        calledPocket,
        pocketedIds: sim.pocketedIds,
        pocketedThisShot: pocketedOwn,
        pocketIndex,
        hitCalled,
        foul,
        scratched: sim.scratched,
        scores: existing.scores,
        turnPlayerId: existing.turnPlayerId,
        chalkTip: true,
      },
    };
    state.lastResult = result;
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { result, state } };
  }

  return { ok: false, error: 'Jogada de X1 inválida.' };
}

function handleSinuca(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'sinuca-boteco');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  if (action.startsWith('duel_')) {
    return handleSinucaDuel(ctx, room, playerId, action, amount, data);
  }

  const currentDuel = getSinucaDuel(state);
  if (isInSinucaDuel(currentDuel, playerId)) {
    return { ok: false, error: 'Você está no X1 de Sinuca! Use as jogadas do duelo.' };
  }

  if (action === 'start') {
    if (currentDuel?.status === 'open' && currentDuel.challengerId === playerId) {
      return { ok: false, error: 'Você já tem um X1 aberto aguardando o parceiro!' };
    }
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Já tem uma partida de Sinuca aberta!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'sinuca-boteco',
      amount,
      'Sinuca de Boteco',
    );
    if (!stake.ok) return stake;

    const initialBalls = makeSoloRack();
    const active: SinucaActive = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      balls: initialBalls,
      ballsLeft: 3,
      eightBallReady: false,
      pocketed: [],
      multiplier: 0,
      shotsLeft: 5,
      stage: 'playing',
    };
    state.activePlayers[playerId] = active;
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: 'Sinuca valendo! Mire com o taco na mesa e dê a tacada!',
      details: {
        cuePower: 0,
        aimAngle: 0,
        chalkTip: true,
        balls: initialBalls,
        pocketedThisShot: false,
        pocketedIds: [],
        pocketIndex: null,
        calledPocket: 0,
        hitCalled: false,
        foul: false,
        ballsLeft: 3,
        eightBallReady: false,
        shotsLeft: 5,
        multiplier: 0,
      },
    };
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  let active = state.activePlayers[playerId] as SinucaActive | undefined;
  if (action === 'shoot' && !active) {
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'sinuca-boteco',
      amount,
      'Sinuca de Boteco',
    );
    if (!stake.ok) return stake;
    active = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      balls: makeSoloRack(),
      ballsLeft: 3,
      eightBallReady: false,
      pocketed: [],
      multiplier: 0,
      shotsLeft: 5,
      stage: 'playing',
    };
    state.activePlayers[playerId] = active;
  }

  if (!active) {
    return { ok: false, error: 'Inicie a Sinuca de Boteco primeiro!' };
  }

  if (action === 'cashout') {
    const payout = Math.round(active.bet * active.multiplier);
    const mult = active.multiplier;
    delete state.activePlayers[playerId];
    return settleExtraGame(ctx, room, player, 'sinuca-boteco', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: mult,
      headline:
        payout > 0
          ? `Encerrou a mesa com ${mult.toFixed(2)}x (${payout} 🪙)!`
          : 'Guardou o taco sem encaçapar nada!',
      details: {
        cuePower: 0,
        aimAngle: 0,
        chalkTip: true,
        pocketedThisShot: false,
        pocketedIds: [],
        pocketIndex: null,
        calledPocket: 0,
        hitCalled: false,
        foul: false,
        ballsLeft: active.ballsLeft,
        eightBallReady: active.eightBallReady,
        shotsLeft: active.shotsLeft,
        multiplier: mult,
      },
    });
  }

  if (action === 'shoot') {
    const power = Math.min(1, Math.max(0.08, Number(data.power ?? 0.6)));
    const angle = Number(data.angle ?? 0);
    const calledPocket = Math.min(5, Math.max(0, Math.trunc(Number(data.calledPocket ?? 0))));

    const startBalls = clonePoolBalls(active.balls);
    respawnCueIfNeeded(startBalls);
    const sim = simulatePoolShot(startBalls, angle, power);
    respawnCueIfNeeded(sim.endBalls);
    active.balls = sim.endBalls;

    const solidsPocketed = sim.pocketedIds.filter((id) => id === 1 || id === 2 || id === 3);
    const eightPocketed = sim.pocketedIds.includes(8);
    const foul = sim.scratched || sim.firstHitId === null;

    active.shotsLeft -= 1;

    // Early 8-ball bust or 8-ball scratch
    if (eightPocketed) {
      const legalEightWin = active.eightBallReady && !sim.scratched;
      if (!legalEightWin) {
        delete state.activePlayers[playerId];
        return settleExtraGame(ctx, room, player, 'sinuca-boteco', state, {
          bet: active.bet,
          payout: 0,
          isAllIn: active.isAllIn,
          multiplier: 0,
          headline: sim.scratched
            ? '💀 FALTA NA BOLA 8! Branca caiu junto e zerou a mesa!'
            : '💀 MATOU A BOLA 8 ANTES DA HORA! Perdeu a aposta!',
          details: {
            cuePower: Number(power.toFixed(2)),
            aimAngle: Number(angle.toFixed(3)),
            chalkTip: true,
            startBalls,
            endBalls: clonePoolBalls(active.balls),
            pocketedIds: sim.pocketedIds,
            pocketedThisShot: true,
            pocketIndex: sim.pocketMap[8] ?? null,
            calledPocket,
            hitCalled: false,
            foul: true,
            scratched: sim.scratched,
            ballsLeft: active.ballsLeft,
            eightBallReady: active.eightBallReady,
            shotsLeft: 0,
            multiplier: 0,
          },
        });
      }

      const pocketIndex = sim.pocketMap[8] ?? 0;
      const hitCalled = pocketIndex === calledPocket;
      active.multiplier = Number((active.multiplier + (hitCalled ? 2.2 : 1.6)).toFixed(2));
      const payout = Math.round(active.bet * active.multiplier);
      const mult = active.multiplier;
      delete state.activePlayers[playerId];

      return settleExtraGame(ctx, room, player, 'sinuca-boteco', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: mult,
        headline: `🎱 BOLA 8 NA CAÇAPA #${pocketIndex + 1}! REI DO TACO! Levou ${payout} 🪙 (${mult}x)!`,
        details: {
          cuePower: Number(power.toFixed(2)),
          aimAngle: Number(angle.toFixed(3)),
          chalkTip: true,
          startBalls,
          endBalls: clonePoolBalls(active.balls),
          pocketedIds: sim.pocketedIds,
          pocketedThisShot: true,
          pocketIndex,
          calledPocket,
          hitCalled,
          foul: false,
          scratched: false,
          ballsLeft: 0,
          eightBallReady: true,
          shotsLeft: active.shotsLeft,
          multiplier: mult,
        },
      });
    }

    let pocketIndex: number | null = null;
    let hitCalled = false;
    if (solidsPocketed.length > 0 && !foul) {
      for (const id of solidsPocketed) {
        if (!active.pocketed.includes(id)) active.pocketed.push(id);
        const pIdx = sim.pocketMap[id] ?? 0;
        if (pocketIndex === null) pocketIndex = pIdx;
        const calledBonus = pIdx === calledPocket;
        if (calledBonus) hitCalled = true;
        active.multiplier = Number((active.multiplier + (calledBonus ? 0.85 : 0.55)).toFixed(2));
      }
      active.ballsLeft = countGroupRemaining(active.balls, 'solid');
      if (active.ballsLeft === 0) {
        active.eightBallReady = true;
      }
    } else if (foul) {
      active.multiplier = Math.max(0, Number((active.multiplier - 0.15).toFixed(2)));
    }

    const pocketedThisShot = solidsPocketed.length > 0 && !foul;

    if (active.shotsLeft <= 0) {
      const payout = Math.round(active.bet * active.multiplier);
      const mult = active.multiplier;
      const ballsLeft = active.ballsLeft;
      const eightBallReady = active.eightBallReady;
      delete state.activePlayers[playerId];

      return settleExtraGame(ctx, room, player, 'sinuca-boteco', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: mult,
        headline:
          payout > 0
            ? `Fim das tacadas! Encaçapou até ${mult}x (${payout} 🪙)!`
            : 'Raspou o giz e não matou nenhuma! O Dono riu!',
        details: {
          cuePower: Number(power.toFixed(2)),
          aimAngle: Number(angle.toFixed(3)),
          chalkTip: true,
          startBalls,
          endBalls: clonePoolBalls(active.balls),
          pocketedIds: sim.pocketedIds,
          pocketedThisShot,
          pocketIndex,
          calledPocket,
          hitCalled,
          foul,
          scratched: sim.scratched,
          ballsLeft,
          eightBallReady,
          shotsLeft: 0,
          multiplier: mult,
        },
      });
    }

    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: pocketedThisShot,
      bet: active.bet,
      payout: Math.round(active.bet * active.multiplier),
      net: Math.round(active.bet * active.multiplier) - active.bet,
      multiplier: active.multiplier,
      headline: foul
        ? sim.scratched
          ? `FALTA! Branca caiu na caçapa! (${active.shotsLeft} tacadas restantes)`
          : `FALTA! Tacada no vazio sem acertar bola! (${active.shotsLeft} tacadas)`
        : pocketedThisShot
          ? hitCalled
            ? `CHAMOU E MATOU NA CAÇAPA #${pocketIndex! + 1}! (${active.multiplier}x)`
            : `Matou ${solidsPocketed.length} bola(s)! (${active.multiplier}x)`
          : `Passou tirando tinta! (${active.shotsLeft} tacadas restantes)`,
      details: {
        cuePower: Number(power.toFixed(2)),
        aimAngle: Number(angle.toFixed(3)),
        chalkTip: true,
        startBalls,
        endBalls: clonePoolBalls(active.balls),
        pocketedIds: sim.pocketedIds,
        pocketedThisShot,
        pocketIndex,
        calledPocket,
        hitCalled,
        foul,
        scratched: sim.scratched,
        ballsLeft: active.ballsLeft,
        eightBallReady: active.eightBallReady,
        shotsLeft: active.shotsLeft,
        multiplier: active.multiplier,
      },
    };
    emitExtraState(ctx, room, 'sinuca-boteco', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  return { ok: false, error: 'Ação inválida na Sinuca de Boteco.' };
}

function handleDardo(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'throw') {
    return { ok: false, error: 'Ação inválida em Dardo no Dono.' };
  }
  if (Number(amount ?? 0) > 500) {
    return { ok: false, error: 'Aposta máxima no Dardo no Dono é 500 🪙!' };
  }

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'dardo-no-dono',
    amount,
    'Dardo no Dono',
  );
  if (!stake.ok) return stake;

  const clientOffset = Math.min(1, Math.max(0, Number(data.offset ?? 0.5)));
  const wobble = (Math.random() - 0.5) * 0.16;
  const finalOffset = Math.min(1, Math.max(0, Number((clientOffset + wobble).toFixed(3))));

  let zone: 'bullseye' | 'inner' | 'outer' | 'mirror';
  let mult: number;
  let headline: string;
  let vaultLossMult = 1;

  if (finalOffset < 0.14) {
    zone = 'bullseye';
    mult = 2.8;
    headline = `NA MOSCA! Acertou o nariz do Dono (2.8x = ${Math.round(stake.bet * 2.8)} 🪙)!`;
  } else if (finalOffset < 0.38) {
    zone = 'inner';
    mult = 1.4;
    headline = `Anel Interno! Acertou bem (1.4x = ${Math.round(stake.bet * 1.4)} 🪙)!`;
  } else if (finalOffset < 0.68) {
    zone = 'outer';
    mult = 0.6;
    headline = `Borda! Raspou e recuperou só ${Math.round(stake.bet * 0.6)} 🪙 (0.6x).`;
  } else {
    zone = 'mirror';
    mult = 0;
    vaultLossMult = 1.5;
    headline = 'CRASH! Quebrou o espelho do Bar! Multa de 1.5x pro Cofre!';
  }

  const payout = Math.round(stake.bet * mult);
  const state = getOrCreateExtraState(room, 'dardo-no-dono');
  return settleExtraGame(ctx, room, stake.player, 'dardo-no-dono', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: mult,
    headline,
    vaultLossMultiplier: vaultLossMult,
    details: { finalOffset, zone, multiplier: mult },
  });
}
