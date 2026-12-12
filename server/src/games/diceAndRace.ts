import { type GameTableId } from '@cassino/shared';
import { applyChipDelta, markBetRound } from '../economy.js';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

const DOG_NAMES = ['Fumaça', 'Biscoito', 'Turbo', 'Rei do Lixão'] as const;

interface PerudoActive {
  bet: number;
  isAllIn: boolean;
  playerDice: number[];
  donoDice: number[];
  donoDiceCount: number;
  bid: { count: number; face: number };
  stage: 'playing';
}

const perudoSecretDice = new WeakMap<ServerRoom, Map<string, number[]>>();

function getPerudoSecrets(room: ServerRoom): Map<string, number[]> {
  let m = perudoSecretDice.get(room);
  if (!m) {
    m = new Map();
    perudoSecretDice.set(room, m);
  }
  return m;
}

export function handleDiceAndRaceAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (gameId === 'dado-zoeiro') {
    return handleDadoZoeiro(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'dados-calcada') {
    return handleDadosCalcada(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'dado-mentiroso') {
    return handleDadoMentiroso(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'corrida-caramelos') {
    return handleCorridaCaramelos(ctx, room, playerId, action, amount, data);
  }
  return { ok: false, error: 'Jogo de dados/corrida desconhecido.' };
}

function checkDadoZoeiroPick(die: number, pick: string): boolean {
  if (pick === 'par') return die % 2 === 0;
  if (pick === 'impar') return die % 2 === 1;
  if (pick === 'maior') return die >= 4;
  return die <= 3; // 'menor'
}

function handleDadoZoeiro(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'dado-zoeiro');
  const meta = (state.meta ??= {});
  const rerollMap = ((meta.rerollByPlayer as Record<string, { bet: number; pick: string; isAllIn: boolean }>) ??= {});

  if (action === 'roll') {
    const rawPick = typeof data.pick === 'string' ? data.pick : 'par';
    const pick = ['par', 'impar', 'maior', 'menor'].includes(rawPick) ? rawPick : 'par';

    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'dado-zoeiro',
      amount,
      `Dado (${pick})`,
    );
    if (!stake.ok) return stake;

    const die = 1 + Math.floor(Math.random() * 6);
    const won = checkDadoZoeiroPick(die, pick);
    const payout = won ? Math.round(stake.bet * 1.95) : 0;
    const rerollCost = Math.max(10, Math.round(stake.bet * 0.45));

    if (!won && stake.player.chips >= rerollCost) {
      rerollMap[playerId] = { bet: stake.bet, pick, isAllIn: stake.isAllIn };
    } else {
      delete rerollMap[playerId];
    }

    return settleExtraGame(ctx, room, stake.player, 'dado-zoeiro', state, {
      bet: stake.bet,
      payout,
      isAllIn: stake.isAllIn,
      multiplier: won ? 1.95 : 0,
      headline: won
        ? `Dado caiu ${die}! Acertou "${pick.toUpperCase()}" e levou ${payout} 🪙!`
        : `Dado caiu ${die}! Errou "${pick.toUpperCase()}" — pode pagar re-roll!`,
      details: {
        die,
        pick,
        rerolled: false,
        canReroll: Boolean(rerollMap[playerId]),
        rerollCost,
      },
    });
  }

  if (action === 'reroll') {
    const player = room.state.players[playerId];
    const pending = rerollMap[playerId];
    if (!player || !pending) {
      return { ok: false, error: 'Nenhum dado disponível para re-roll.' };
    }
    const rerollCost = Math.max(10, Math.round(pending.bet * 0.45));
    if (player.chips < rerollCost) {
      return { ok: false, error: 'Fichas insuficientes para pagar o re-roll.' };
    }

    delete rerollMap[playerId];
    applyChipDelta(room, playerId, -rerollCost, 'bet_stake');
    markBetRound(player);

    const die = 1 + Math.floor(Math.random() * 6);
    const won = checkDadoZoeiroPick(die, pending.pick);
    const payout = won ? Math.round(pending.bet * 1.95) : 0;

    return settleExtraGame(ctx, room, player, 'dado-zoeiro', state, {
      bet: rerollCost,
      payout,
      isAllIn: player.chips === 0,
      multiplier: won ? 1.95 : 0,
      headline: won
        ? `RE-ROLL SALVOU! Dado caiu ${die} e pagou ${payout} 🪙!`
        : `RE-ROLL caiu ${die} de novo... não era seu dia!`,
      details: {
        die,
        pick: pending.pick,
        rerolled: true,
        canReroll: false,
        rerollCost,
      },
    });
  }

  return { ok: false, error: 'Ação inválida no Dado Zoeiro.' };
}

function handleDadosCalcada(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'roll') {
    return { ok: false, error: 'Ação inválida em Dados de Calçada.' };
  }

  const side = data.side === 'contra' ? 'contra' : 'favor';
  const doubleSeca = Boolean(data.doubleSeca) && side === 'contra';
  const requestedBase = Math.trunc(Number(amount ?? 0));
  const totalBet = doubleSeca ? requestedBase * 2 : requestedBase;

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'dados-calcada',
    totalBet,
    `${side.toUpperCase()}${doubleSeca ? ' (Dobrou a Seca!)' : ''}`,
  );
  if (!stake.ok) return stake;

  const d1 = 1 + Math.floor(Math.random() * 6);
  const d2 = 1 + Math.floor(Math.random() * 6);
  const sum = d1 + d2;

  const favorWins = sum >= 7 && sum !== 12;
  const won = side === 'favor' ? favorWins : !favorWins;
  const mult = won ? (doubleSeca ? 2.15 : 1.95) : 0;
  const payout = won ? Math.round(stake.bet * mult) : 0;

  const state = getOrCreateExtraState(room, 'dados-calcada');
  return settleExtraGame(ctx, room, stake.player, 'dados-calcada', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: mult,
    headline: won
      ? `Dados deram ${d1} + ${d2} = ${sum}! "${side.toUpperCase()}" levou ${payout} 🪙!`
      : `Dados deram ${d1} + ${d2} = ${sum}! A calçada levou sua aposta!`,
    details: { d1, d2, sum, side, doubleSeca },
  });
}

function countPerudoFace(allDice: number[], face: number): number {
  return allDice.filter((d) => d === face || (face !== 1 && d === 1)).length;
}

function handleDadoMentiroso(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'dado-mentiroso');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const secrets = getPerudoSecrets(room);

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Você já tem uma rodada de Perudo em andamento!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'dado-mentiroso',
      amount,
      'Dado Mentiroso',
    );
    if (!stake.ok) return stake;

    const playerDice = [
      1 + Math.floor(Math.random() * 6),
      1 + Math.floor(Math.random() * 6),
      1 + Math.floor(Math.random() * 6),
    ];
    const donoDice = [
      1 + Math.floor(Math.random() * 6),
      1 + Math.floor(Math.random() * 6),
      1 + Math.floor(Math.random() * 6),
    ];
    secrets.set(playerId, donoDice);

    const active: Omit<PerudoActive, 'donoDice'> = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      playerDice,
      donoDiceCount: 3,
      bid: { count: 1, face: 2 + Math.floor(Math.random() * 4) },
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
      headline: `Dono começou apostando ${active.bid.count}x dado(s) "${active.bid.face}"! Suba o lance ou grite É MENTIRA!`,
      details: {
        playerDice,
        bid: active.bid,
      },
    };
    emitExtraState(ctx, room, 'dado-mentiroso', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as Omit<PerudoActive, 'donoDice'> | undefined;
  const donoDice = secrets.get(playerId);
  if (!active || !donoDice) {
    return { ok: false, error: 'Comece uma rodada de Dado Mentiroso primeiro!' };
  }

  if (action === 'call_bluff') {
    const allDice = [...active.playerDice, ...donoDice];
    const actualCount = countPerudoFace(allDice, active.bid.face);
    const donoWasBluffing = actualCount < active.bid.count;
    const payout = donoWasBluffing ? Math.round(active.bet * 2.2) : 0;

    delete state.activePlayers[playerId];
    secrets.delete(playerId);

    return settleExtraGame(ctx, room, player, 'dado-mentiroso', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: donoWasBluffing ? 2.2 : 0,
      headline: donoWasBluffing
        ? `É MENTIRA! Havia só ${actualCount}x "${active.bid.face}"! Levou ${payout} 🪙!`
        : `TINHA ${actualCount}x "${active.bid.face}"! O Dono falou a verdade e levou!`,
      details: {
        playerDice: active.playerDice,
        donoDice,
        bid: active.bid,
        actualCount,
        calledBy: 'player',
      },
    });
  }

  if (action === 'raise') {
    const count = Math.trunc(Number(data.count ?? active.bid.count + 1));
    const face = Math.trunc(Number(data.face ?? active.bid.face));
    if (count < 1 || count > 6 || face < 1 || face > 6) {
      return { ok: false, error: 'Lance inválido (quantidade 1–6, face 1–6).' };
    }
    const isHigher =
      count > active.bid.count || (count === active.bid.count && face > active.bid.face);
    if (!isHigher) {
      return { ok: false, error: 'O novo lance precisa ser maior que o lance atual!' };
    }

    active.bid = { count, face };
    const allDice = [...active.playerDice, ...donoDice];
    const actualCount = countPerudoFace(allDice, face);

    // Dono calls bluff if bid looks risky or at max 6
    const donoCallsBluff = count >= 5 || (count >= 3 && Math.random() < 0.55);
    if (donoCallsBluff) {
      const playerTruthful = actualCount >= count;
      const payout = playerTruthful ? Math.round(active.bet * 2.3) : 0;
      delete state.activePlayers[playerId];
      secrets.delete(playerId);

      return settleExtraGame(ctx, room, player, 'dado-mentiroso', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: playerTruthful ? 2.3 : 0,
        headline: playerTruthful
          ? `Dono gritou É MENTIRA, mas havia ${actualCount}x "${face}"! Você ganhou ${payout} 🪙!`
          : `Dono te pegou no blefe! Havia só ${actualCount}x "${face}" contra seu lance de ${count}!`,
        details: {
          playerDice: active.playerDice,
          donoDice,
          bid: active.bid,
          actualCount,
          calledBy: 'dono',
        },
      });
    }

    // Dono raises back
    const nextFace = face < 6 ? face + 1 : face;
    const nextCount = face < 6 ? count : Math.min(6, count + 1);
    active.bid = { count: nextCount, face: nextFace };
    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: 0,
      net: 0,
      headline: `Dono cobriu e subiu para ${nextCount}x "${nextFace}"! Sua vez: suba ou grite É MENTIRA!`,
      details: {
        playerDice: active.playerDice,
        bid: active.bid,
      },
    };
    emitExtraState(ctx, room, 'dado-mentiroso', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  return { ok: false, error: 'Ação inválida no Dado Mentiroso.' };
}

function handleCorridaCaramelos(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (action !== 'race') {
    return { ok: false, error: 'Ação inválida na Corrida dos Caramelos.' };
  }

  const dog = Math.min(3, Math.max(0, Math.trunc(Number(data.dog ?? 0))));
  const boost = Boolean(data.boost);
  const hazard = Boolean(data.hazard);
  const baseBet = Math.trunc(Number(amount ?? 0));
  const extraFactor = 1 + (boost ? 0.2 : 0) + (hazard ? 0.2 : 0);
  const totalBet = Math.round(baseBet * extraFactor);

  const stake = validateAndStakeExtraBet(
    ctx,
    room,
    playerId,
    'corrida-caramelos',
    totalBet,
    `Caramelo #${dog + 1} (${DOG_NAMES[dog]})`,
  );
  if (!stake.ok) return stake;

  const pos = [0, 0, 0, 0];
  const frames: number[][] = [[0, 0, 0, 0]];
  const hazardTarget = (dog + 1 + Math.floor(Math.random() * 3)) % 4;
  const events: Array<{
    step: number;
    dog: number;
    kind: 'chinelo' | 'motoboy' | 'poca' | 'petisco' | 'sprint';
    line: string;
  }> = [];

  const chineloStep = 4 + Math.floor(Math.random() * 4);
  const chineloDog = Math.floor(Math.random() * 4);
  const motoboyStep = 9 + Math.floor(Math.random() * 4);
  const motoboyDog = Math.floor(Math.random() * 4);
  const pocaStep = hazard ? 10 : 12 + Math.floor(Math.random() * 4);
  const pocaDog = hazard ? hazardTarget : (dog + 2) % 4;
  let sprintAdded = false;

  for (let step = 0; step < 26; step++) {
    for (let d = 0; d < 4; d++) {
      let stepGain = 2.9 + Math.random() * 4.4;
      if (d === dog && boost && step >= 6 && step <= 16) {
        stepGain += 1.35;
        if (step === 6) {
          events.push({
            step,
            dog: d,
            kind: 'petisco',
            line: `🦴 PETISCO TURBO! ${DOG_NAMES[d]} ligou o nitro das 4 patas!`,
          });
        }
      }
      if (d === chineloDog && step === chineloStep) {
        stepGain *= 0.25;
        events.push({
          step,
          dog: d,
          kind: 'chinelo',
          line: `🩴 VOOU UM CHINELO HAVAIANA! ${DOG_NAMES[d]} desviou no susto!`,
        });
      }
      if (d === motoboyDog && step === motoboyStep) {
        stepGain += 3.6;
        events.push({
          step,
          dog: d,
          kind: 'motoboy',
          line: `🏍️ MOTOBOY CORTANDO GIRO! ${DOG_NAMES[d]} pegou vácuo e disparou!`,
        });
      }
      if (d === pocaDog && step === pocaStep) {
        stepGain *= 0.3;
        events.push({
          step,
          dog: d,
          kind: 'poca',
          line: `💦 SPLASH! ${DOG_NAMES[d]} escorregou na poça d'água!`,
        });
      }
      if (hazard && d === hazardTarget && step >= 8 && step <= 13) {
        stepGain *= 0.45;
      }
      pos[d] = Math.min(100, Number((pos[d]! + stepGain).toFixed(1)));
      if (!sprintAdded && pos[d]! >= 78) {
        sprintAdded = true;
        events.push({
          step,
          dog: d,
          kind: 'sprint',
          line: `🎙️ É TESTE PRA CARDÍACO! ${DOG_NAMES[d]} vem voando na reta final!`,
        });
      }
    }
    frames.push([...pos]);
    if (pos.some((p) => p >= 100)) break;
  }

  // Break ties cleanly and ensure 1 winner at 100
  const order = [0, 1, 2, 3].sort((a, b) => pos[b]! - pos[a]! || (a === dog ? -1 : 1));
  const winner = order[0]!;
  const won = winner === dog;
  const payout = won ? Math.round(baseBet * 3.2) : 0;

  const state = getOrCreateExtraState(room, 'corrida-caramelos');
  return settleExtraGame(ctx, room, stake.player, 'corrida-caramelos', state, {
    bet: stake.bet,
    payout,
    isAllIn: stake.isAllIn,
    multiplier: won ? 3.2 : 0,
    headline: won
      ? `${DOG_NAMES[winner]} CRUZOU EM 1º! Você levou ${payout} 🪙!`
      : `${DOG_NAMES[winner]} venceu a corrida! ${DOG_NAMES[dog]} ficou em ${order.indexOf(dog) + 1}º!`,
    details: {
      dog,
      winner,
      order,
      frames,
      events,
      boost,
      hazard,
      dogs: [...DOG_NAMES],
    },
  });
}
