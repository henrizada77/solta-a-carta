import { type GameTableId } from '@cassino/shared';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

const PLINKO_TABLES: Record<'low' | 'med' | 'insane', readonly number[]> = {
  low: [3.2, 1.8, 1.2, 0.9, 0.6, 0.9, 1.2, 1.8, 3.2],
  med: [8.0, 2.8, 1.4, 0.7, 0.4, 0.7, 1.4, 2.8, 8.0],
  insane: [21.0, 4.4, 1.45, 0.3, 0.2, 0.3, 1.45, 4.4, 21.0],
};

function minesMultiplier(totalCells: number, mines: number, revealedCount: number): number {
  if (revealedCount <= 0) return 1.0;
  let prob = 1;
  for (let i = 0; i < revealedCount; i++) {
    prob *= (totalCells - mines - i) / (totalCells - i);
  }
  const raw = 0.97 / Math.max(1e-6, prob);
  return Math.max(1.05, Number(raw.toFixed(2)));
}

const minesSecrets = new WeakMap<ServerRoom, Map<string, number[]>>();
const towerSecrets = new WeakMap<ServerRoom, Map<string, number[]>>();

export function handleRiskTimingAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (gameId === 'campo-minado') {
    return handleCampoMinado(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'plinko-gambiarra') {
    return handlePlinko(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'torre-engradado') {
    return handleTorreEngradado(ctx, room, playerId, action, amount, data);
  }
  return { ok: false, error: 'Jogo de risco/timing desconhecido.' };
}

function handleCampoMinado(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'campo-minado');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = minesSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    minesSecrets.set(room, secrets);
  }

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Já existe um Campo Minado em andamento!' };
    }
    const minesCount = Math.min(20, Math.max(3, Math.trunc(Number(data.mines ?? 5))));
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'campo-minado',
      amount,
      `Mines (${minesCount} bombas)`,
    );
    if (!stake.ok) return stake;

    const indices = Array.from({ length: 25 }, (_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j]!, indices[i]!];
    }
    const minePositions = indices.slice(0, minesCount);
    secrets.set(playerId, minePositions);

    const nextMult = minesMultiplier(25, minesCount, 1);
    state.activePlayers[playerId] = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      mines: minesCount,
      revealed: [],
      multiplier: 1.0,
      nextMultiplier: nextMult,
      stage: 'playing',
    };
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: stake.bet,
      net: 0,
      headline: `Grid 5x5 armado com ${minesCount} bombas! Escolha uma casa!`,
      details: { hitMine: false, revealed: [], multiplier: 1.0, minesPositions: [] },
    };
    emitExtraState(ctx, room, 'campo-minado', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as
    | {
        bet: number;
        isAllIn: boolean;
        mines: number;
        revealed: number[];
        multiplier: number;
        nextMultiplier: number;
      }
    | undefined;
  const minePositions = secrets.get(playerId);
  if (!active || !minePositions) {
    return { ok: false, error: 'Inicie uma partida de Campo Minado primeiro!' };
  }

  if (action === 'reveal') {
    const cell = Math.trunc(Number(data.cell ?? -1));
    if (cell < 0 || cell > 24 || active.revealed.includes(cell)) {
      return { ok: false, error: 'Casa inválida ou já revelada.' };
    }

    if (minePositions.includes(cell)) {
      const revealed = [...active.revealed];
      delete state.activePlayers[playerId];
      secrets.delete(playerId);

      return settleExtraGame(ctx, room, player, 'campo-minado', state, {
        bet: active.bet,
        payout: 0,
        isAllIn: active.isAllIn,
        multiplier: 0,
        headline: `BOOM! Pisou na bomba da casa #${cell + 1}!`,
        details: {
          hitMine: true,
          cell,
          minesPositions: minePositions,
          revealed,
          multiplier: 0,
        },
      });
    }

    active.revealed.push(cell);
    active.multiplier = minesMultiplier(25, active.mines, active.revealed.length);
    active.nextMultiplier = minesMultiplier(25, active.mines, active.revealed.length + 1);

    const safeTotal = 25 - active.mines;
    if (active.revealed.length >= safeTotal) {
      const payout = Math.round(active.bet * active.multiplier);
      const revealed = [...active.revealed];
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'campo-minado', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: active.multiplier,
        headline: `MITO DO CAMPO MINADO! Limpou todas as casas (${active.multiplier}x = ${payout} 🪙)!`,
        details: {
          hitMine: false,
          cell,
          minesPositions: minePositions,
          revealed,
          multiplier: active.multiplier,
        },
      });
    }

    const currentPayout = Math.round(active.bet * active.multiplier);
    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: currentPayout,
      net: currentPayout - active.bet,
      multiplier: active.multiplier,
      headline: `Casa limpa! Multiplicador em ${active.multiplier}x (${currentPayout} 🪙)!`,
      details: {
        hitMine: false,
        cell,
        minesPositions: [],
        revealed: [...active.revealed],
        multiplier: active.multiplier,
      },
    };
    emitExtraState(ctx, room, 'campo-minado', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  if (action === 'cashout') {
    const payout =
      active.revealed.length > 0 ? Math.round(active.bet * active.multiplier) : active.bet;
    const revealed = [...active.revealed];
    const mult = active.revealed.length > 0 ? active.multiplier : 1.0;
    delete state.activePlayers[playerId];
    secrets.delete(playerId);

    return settleExtraGame(ctx, room, player, 'campo-minado', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: mult,
      headline: `Sacou em ${mult}x e garantiu ${payout} 🪙!`,
      details: {
        hitMine: false,
        minesPositions: minePositions,
        revealed,
        multiplier: mult,
      },
    });
  }

  return { ok: false, error: 'Ação inválida no Campo Minado.' };
}

function handlePlinko(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'drop') {
    return { ok: false, error: 'Ação inválida no Plinko da Gambiarra.' };
  }

  const rawRisk = typeof data.risk === 'string' ? data.risk : 'med';
  const risk: 'low' | 'med' | 'insane' =
    rawRisk === 'low' || rawRisk === 'insane' ? rawRisk : 'med';
  const slot = Math.min(8, Math.max(0, Math.trunc(Number(data.slot ?? 4))));
  const balls = Math.min(10, Math.max(1, Math.trunc(Number(data.balls ?? 1))));

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const betPerBall = Math.trunc(Number(amount ?? 0));
  const minBet = player.chips < 10 ? 1 : 10;
  if (!Number.isFinite(betPerBall) || betPerBall < minBet) {
    return { ok: false, error: 'Valor de aposta inválido para sua banca.' };
  }

  const totalStake = betPerBall * balls;
  if (player.chips < totalStake) {
    return {
      ok: false,
      error: `Fichas insuficientes para soltar ${balls} bolinhas!`,
    };
  }

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'plinko-gambiarra',
    totalStake,
    balls > 1 ? `Plinko (${risk}, ${balls}x)` : `Plinko (${risk})`,
  );
  if (!stake.ok) return stake;

  const drops: Array<{ path: number[]; bucket: number; multiplier: number; payout: number }> = [];
  let totalPayout = 0;
  let bestIdx = 0;

  for (let b = 0; b < balls; b++) {
    // Funnel all pipes cleanly into the pyramid apex (pos = 4) so Pino 1/9 cannot exploit edge buckets.
    // Exact 8-row 50/50 binomial bounces -> Binomial(8, 0.5) matching PLINKO_TABLES (~95% RTP).
    let pos = 4;
    const path: number[] = [pos];
    for (let row = 0; row < 8; row++) {
      const goRight = Math.random() < 0.5;
      pos = Math.min(8, Math.max(0, pos + (goRight ? 0.5 : -0.5)));
      path.push(Number(pos.toFixed(1)));
    }

    const bucket = Math.min(8, Math.max(0, Math.round(pos)));
    const multiplier = PLINKO_TABLES[risk][bucket] ?? 1.0;
    const payout = Math.round(betPerBall * multiplier);
    totalPayout += payout;
    drops.push({ path, bucket, multiplier, payout });
    if (multiplier > drops[bestIdx]!.multiplier) {
      bestIdx = b;
    }
  }

  const best = drops[bestIdx]!;
  const avgMultiplier = Number((totalPayout / totalStake).toFixed(2));
  const headline =
    balls === 1
      ? best.multiplier >= 1
        ? `Bolinha caiu no balde ${best.multiplier}x! Levou ${totalPayout} 🪙!`
        : `Bolinha bateu no cano PVC e caiu em ${best.multiplier}x (${totalPayout} 🪙)!`
      : avgMultiplier >= 1
        ? `CHUVA DE ${balls} BOLINHAS! Melhor balde ${best.multiplier}x — levou ${totalPayout} 🪙!`
        : `Soltou ${balls} bolinhas (melhor ${best.multiplier}x) e voltou ${totalPayout} 🪙!`;

  const state = getOrCreateExtraState(room, 'plinko-gambiarra');
  return settleExtraGame(ctx, room, stake.player, 'plinko-gambiarra', state, {
    bet: totalStake,
    payout: totalPayout,
    isAllIn: stake.isAllIn,
    multiplier: avgMultiplier,
    headline,
    details: {
      risk,
      slot,
      bucket: best.bucket,
      path: best.path,
      multiplier: avgMultiplier,
      drops,
      ballCount: balls,
      betPerBall,
      totalBet: totalStake,
      totalPayout,
      bestMultiplier: best.multiplier,
    },
  });
}

function handleTorreEngradado(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'torre-engradado');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = towerSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    towerSecrets.set(room, secrets);
  }

  const MAX_FLOORS = 8;

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Você já está subindo a Torre de Engradado!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'torre-engradado',
      amount,
      'Torre de Engradado',
    );
    if (!stake.ok) return stake;

    const rottenPerFloor = Array.from({ length: MAX_FLOORS }, () =>
      Math.floor(Math.random() * 3),
    );
    secrets.set(playerId, rottenPerFloor);

    state.activePlayers[playerId] = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      floor: 0,
      maxFloors: MAX_FLOORS,
      pickedCols: [],
      multiplier: 1.0,
      nextMultiplier: 1.42,
      stage: 'playing',
    };
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: stake.bet,
      net: 0,
      headline: 'Andar 1: escolha 1 de 3 engradados (2 firmes, 1 podre)!',
      details: { collapsed: false, floor: 0, pickedCols: [], multiplier: 1.0 },
    };
    emitExtraState(ctx, room, 'torre-engradado', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as
    | {
        bet: number;
        isAllIn: boolean;
        floor: number;
        maxFloors: number;
        pickedCols: number[];
        multiplier: number;
        nextMultiplier: number;
      }
    | undefined;
  const rottenPerFloor = secrets.get(playerId);
  if (!active || !rottenPerFloor) {
    return { ok: false, error: 'Comece a Torre de Engradado primeiro!' };
  }

  if (action === 'pick') {
    const col = Math.trunc(Number(data.col ?? -1));
    if (col < 0 || col > 2) {
      return { ok: false, error: 'Escolha um engradado válido (0, 1 ou 2).' };
    }

    const rottenCol = rottenPerFloor[active.floor] ?? 0;
    if (col === rottenCol) {
      const floorReached = active.floor;
      const pickedCols = [...active.pickedCols];
      delete state.activePlayers[playerId];
      secrets.delete(playerId);

      return settleExtraGame(ctx, room, player, 'torre-engradado', state, {
        bet: active.bet,
        payout: 0,
        isAllIn: active.isAllIn,
        multiplier: 0,
        headline: `CRACK! Engradado #${col + 1} estava podre — a torre caiu no andar ${floorReached + 1}!`,
        details: {
          collapsed: true,
          floor: floorReached,
          pickedCols,
          rottenCol,
          multiplier: 0,
        },
      });
    }

    active.pickedCols.push(col);
    active.floor += 1;
    active.multiplier = Number(Math.pow(1.42, active.floor).toFixed(2));
    active.nextMultiplier = Number(Math.pow(1.42, active.floor + 1).toFixed(2));

    if (active.floor >= MAX_FLOORS) {
      const payout = Math.round(active.bet * active.multiplier);
      const pickedCols = [...active.pickedCols];
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'torre-engradado', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: active.multiplier,
        headline: `CHEGOU NO TETO! ${MAX_FLOORS} andares (${active.multiplier}x = ${payout} 🪙)!`,
        details: {
          collapsed: false,
          floor: MAX_FLOORS,
          pickedCols,
          rottenCol,
          multiplier: active.multiplier,
        },
      });
    }

    const currPayout = Math.round(active.bet * active.multiplier);
    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: currPayout,
      net: currPayout - active.bet,
      multiplier: active.multiplier,
      headline: `Andar ${active.floor} firme! Agora vale ${active.multiplier}x (${currPayout} 🪙)!`,
      details: {
        collapsed: false,
        floor: active.floor,
        pickedCols: [...active.pickedCols],
        rottenCol,
        multiplier: active.multiplier,
      },
    };
    emitExtraState(ctx, room, 'torre-engradado', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  if (action === 'cashout') {
    const payout =
      active.floor > 0 ? Math.round(active.bet * active.multiplier) : active.bet;
    const mult = active.floor > 0 ? active.multiplier : 1.0;
    const floorReached = active.floor;
    const pickedCols = [...active.pickedCols];
    delete state.activePlayers[playerId];
    secrets.delete(playerId);

    return settleExtraGame(ctx, room, player, 'torre-engradado', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: mult,
      headline: `Desceu no andar ${floorReached} com ${payout} 🪙 (${mult}x)!`,
      details: {
        collapsed: false,
        floor: floorReached,
        pickedCols,
        multiplier: mult,
      },
    });
  }

  return { ok: false, error: 'Ação inválida na Torre de Engradado.' };
}
