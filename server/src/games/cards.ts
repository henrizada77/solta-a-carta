import {
  evaluatePokerHand,
  type CardRank,
  type CardSuit,
  type GameTableId,
  type PlayingCard,
} from '@cassino/shared';
import { applyChipDelta, markBetRound } from '../economy.js';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

const SUITS: readonly CardSuit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: readonly CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const TRUCO_ORDER: Record<string, number> = {
  '4': 1,
  '5': 2,
  '6': 3,
  '7': 4,
  Q: 5,
  J: 6,
  K: 7,
  A: 8,
  '2': 9,
  '3': 10,
};
const SUIT_BONUS: Record<CardSuit, number> = {
  diamonds: 0.1,
  spades: 0.2,
  hearts: 0.3,
  clubs: 0.4,
};

function drawRandomCard(used = new Set<string>()): PlayingCard {
  for (let i = 0; i < 40; i++) {
    const suit = SUITS[Math.floor(Math.random() * SUITS.length)]!;
    const rank = RANKS[Math.floor(Math.random() * RANKS.length)]!;
    const key = `${rank}-${suit}`;
    if (!used.has(key)) {
      used.add(key);
      return { suit, rank };
    }
  }
  return { suit: 'spades', rank: 'A' };
}

function trucoPower(card: PlayingCard): number {
  return (TRUCO_ORDER[card.rank] ?? 1) + SUIT_BONUS[card.suit];
}

const trucoSecrets = new WeakMap<ServerRoom, Map<string, PlayingCard>>();
const pokerSecrets = new WeakMap<
  ServerRoom,
  Map<string, { donoCards: PlayingCard[]; communityCards: PlayingCard[] }>
>();
const bombSecrets = new WeakMap<ServerRoom, Map<string, string[]>>();

export function handleCardsAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
): ExtraGameActionResponse {
  if (gameId === 'truco-relampago') {
    return handleTruco(ctx, room, playerId, action, amount);
  }
  if (gameId === 'poquer-galpao') {
    return handlePoquer(ctx, room, playerId, action, amount);
  }
  if (gameId === 'passa-a-bomba') {
    return handlePassaBomba(ctx, room, playerId, action, amount);
  }
  return { ok: false, error: 'Jogo de cartas desconhecido.' };
}

function handleTruco(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'truco-relampago');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = trucoSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    trucoSecrets.set(room, secrets);
  }

  if (action === 'deal') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Finalize a mão atual do Truco antes de dar novas cartas.' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'truco-relampago',
      amount,
      'Truco Relâmpago',
    );
    if (!stake.ok) return stake;

    const used = new Set<string>();
    const playerCard = drawRandomCard(used);
    const donoCard = drawRandomCard(used);
    secrets.set(playerId, donoCard);

    state.activePlayers[playerId] = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      playerCard,
      trucoLevel: 1,
      stage: 'dealt',
    };
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: `Sua carta: ${playerCard.rank}! Vai gritar TRUCO, Pagar ou Correr?`,
      details: { playerCard, trucoLevel: 1 },
    };
    emitExtraState(ctx, room, 'truco-relampago', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as
    | { bet: number; isAllIn: boolean; playerCard: PlayingCard; trucoLevel: number }
    | undefined;
  const donoCard = secrets.get(playerId);
  if (!active || !donoCard) {
    return { ok: false, error: 'Clique em Dar Carta primeiro!' };
  }

  if (action === 'fold') {
    delete state.activePlayers[playerId];
    secrets.delete(playerId);
    const refund = Math.round(active.bet * 0.4);
    return settleExtraGame(ctx, room, player, 'truco-relampago', state, {
      bet: active.bet,
      payout: refund,
      isAllIn: active.isAllIn,
      multiplier: 0.4,
      headline: `Correu do Truco! Recuperou ${refund} 🪙.`,
      details: {
        playerCard: active.playerCard,
        donoCard,
        trucoLevel: active.trucoLevel,
        outcome: 'player_fold',
      },
    });
  }

  let totalStake = active.bet;
  let trucoLevel = active.trucoLevel;
  let isAllIn = active.isAllIn;

  if (action === 'truco') {
    const extra = Math.min(player.chips, active.bet);
    if (extra > 0) {
      applyChipDelta(room, playerId, -extra, 'bet_stake');
      markBetRound(player);
      totalStake += extra;
      if (player.chips === 0) isAllIn = true;
    }
    trucoLevel = 2;

    // Dono might fold to intimidation if his card is weak!
    if (trucoPower(donoCard) < 4.5 && Math.random() < 0.45) {
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      const payout = Math.round(totalStake * 1.65);
      return settleExtraGame(ctx, room, player, 'truco-relampago', state, {
        bet: totalStake,
        payout,
        isAllIn,
        multiplier: 1.65,
        headline: `TRUCOOOO! O Dono pipocou e correu! Você levou ${payout} 🪙!`,
        details: {
          playerCard: active.playerCard,
          donoCard,
          trucoLevel,
          outcome: 'dono_fold',
        },
      });
    }
  } else if (action !== 'accept') {
    return { ok: false, error: 'Ação inválida no Truco Relâmpago.' };
  }

  delete state.activePlayers[playerId];
  secrets.delete(playerId);

  const pPow = trucoPower(active.playerCard);
  const dPow = trucoPower(donoCard);
  const won = pPow > dPow;
  const payout = won ? totalStake * 2 : 0;

  return settleExtraGame(ctx, room, player, 'truco-relampago', state, {
    bet: totalStake,
    payout,
    isAllIn,
    multiplier: won ? 2 : 0,
    headline: won
      ? `MANILHA! ${active.playerCard.rank} bateu ${donoCard.rank} do Dono! Levou ${payout} 🪙!`
      : `O Dono virou ${donoCard.rank} contra seu ${active.playerCard.rank}! Levou tudo!`,
    details: {
      playerCard: active.playerCard,
      donoCard,
      trucoLevel,
      outcome: won ? 'win' : 'lose',
    },
  });
}

function handlePoquer(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'poquer-galpao');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = pokerSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    pokerSecrets.set(room, secrets);
  }

  if (action === 'deal') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Já existe uma mão de Pôquer aberta!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'poquer-galpao',
      amount,
      'Pôquer de Galpão',
    );
    if (!stake.ok) return stake;

    const used = new Set<string>();
    const playerCards = [drawRandomCard(used), drawRandomCard(used)];
    const donoCards = [drawRandomCard(used), drawRandomCard(used)];
    const communityCards = [
      drawRandomCard(used),
      drawRandomCard(used),
      drawRandomCard(used),
      drawRandomCard(used),
      drawRandomCard(used),
    ];
    secrets.set(playerId, { donoCards, communityCards });

    const visibleBoard = communityCards.slice(0, 3);
    const playerEval = evaluatePokerHand([...playerCards, ...visibleBoard]);
    state.activePlayers[playerId] = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      playerCards,
      communityCards: visibleBoard,
      playerRank: playerEval.label,
      handTier: playerEval.tier,
      handDetail: playerEval.detail,
      strengthPct: playerEval.strengthPct,
      stage: 'dealt',
    };
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: `Flop na mesa! Você está com ${playerEval.detail}! Vai PAGAR ou CORRER?`,
      details: {
        playerCards,
        communityCards: visibleBoard,
        playerRank: playerEval.label,
        handTier: playerEval.tier,
        handDetail: playerEval.detail,
        strengthPct: playerEval.strengthPct,
      },
    };
    emitExtraState(ctx, room, 'poquer-galpao', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as
    | {
        bet: number;
        isAllIn: boolean;
        playerCards: PlayingCard[];
        communityCards: PlayingCard[];
        playerRank: string;
        handTier: string;
        handDetail: string;
        strengthPct: number;
      }
    | undefined;
  const secret = secrets.get(playerId);
  if (!active || !secret) {
    return { ok: false, error: 'Dê as cartas primeiro!' };
  }

  if (action === 'fold') {
    delete state.activePlayers[playerId];
    secrets.delete(playerId);
    const refund = Math.round(active.bet * 0.35);
    const pEval = evaluatePokerHand([...active.playerCards, ...secret.communityCards]);
    const dEval = evaluatePokerHand([...secret.donoCards, ...secret.communityCards]);
    return settleExtraGame(ctx, room, player, 'poquer-galpao', state, {
      bet: active.bet,
      payout: refund,
      isAllIn: active.isAllIn,
      multiplier: 0.35,
      headline: `Correu no Flop e salvou ${refund} 🪙.`,
      details: {
        playerCards: active.playerCards,
        donoCards: secret.donoCards,
        communityCards: secret.communityCards,
        playerRank: pEval.label,
        handTier: pEval.tier,
        handDetail: pEval.detail,
        strengthPct: pEval.strengthPct,
        donoRank: dEval.detail,
        outcome: 'fold',
      },
    });
  }

  if (action === 'play') {
    let totalStake = active.bet;
    let isAllIn = active.isAllIn;
    const extra = Math.min(player.chips, active.bet);
    if (extra > 0) {
      applyChipDelta(room, playerId, -extra, 'bet_stake');
      markBetRound(player);
      totalStake += extra;
      if (player.chips === 0) isAllIn = true;
    }

    delete state.activePlayers[playerId];
    secrets.delete(playerId);

    const pEval = evaluatePokerHand([...active.playerCards, ...secret.communityCards]);
    const dEval = evaluatePokerHand([...secret.donoCards, ...secret.communityCards]);
    const won = pEval.score > dEval.score;
    const push = pEval.score === dEval.score;
    const bonusMult =
      pEval.tier === 'royal_flush' || pEval.tier === 'straight_flush'
        ? 5
        : pEval.tier === 'four_of_a_kind' || pEval.tier === 'full_house'
          ? 3
          : 2;
    const payout = won ? totalStake * bonusMult : push ? totalStake : 0;

    return settleExtraGame(ctx, room, player, 'poquer-galpao', state, {
      bet: totalStake,
      payout,
      isAllIn,
      multiplier: won ? bonusMult : push ? 1 : 0,
      headline: won
        ? `${pEval.detail} venceu ${dEval.detail} do Dono! Levou ${payout} 🪙!`
        : push
          ? `Empate (${pEval.detail})! Fichas devolvidas.`
          : `Dono mostrou ${dEval.detail} contra seu ${pEval.detail}!`,
      details: {
        playerCards: active.playerCards,
        donoCards: secret.donoCards,
        communityCards: secret.communityCards,
        playerRank: pEval.label,
        handTier: pEval.tier,
        handDetail: pEval.detail,
        strengthPct: pEval.strengthPct,
        donoRank: dEval.detail,
        outcome: won ? 'win' : push ? 'push' : 'lose',
      },
    });
  }

  return { ok: false, error: 'Ação inválida no Pôquer de Galpão.' };
}

function handlePassaBomba(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'passa-a-bomba');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = bombSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    bombSecrets.set(room, secrets);
  }

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Você já está com uma rodada de Passa a Bomba aberta!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'passa-a-bomba',
      amount,
      'Passa a Bomba',
    );
    if (!stake.ok) return stake;

    const deck = [
      '💣',
      '💣',
      '🍀',
      '🪙',
      '🃏',
      '🍺',
      '💎',
      '🎲',
      '⭐',
      '🔥',
      '👑',
      '⚡',
    ];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    secrets.set(playerId, deck);

    state.activePlayers[playerId] = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      multiplier: 1.0,
      draws: 0,
      passesLeft: 2,
      cardsLeft: deck.length,
      drawnCards: [],
      stage: 'playing',
    };
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: stake.bet,
      net: 0,
      headline: 'Baralho armado com 2 Cartas do Dono (💣)! Compre, passe ou saque!',
      details: { exploded: false, draws: 0, multiplier: 1.0 },
    };
    emitExtraState(ctx, room, 'passa-a-bomba', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as
    | {
        bet: number;
        isAllIn: boolean;
        multiplier: number;
        draws: number;
        passesLeft: number;
        cardsLeft: number;
        drawnCards: string[];
      }
    | undefined;
  const deck = secrets.get(playerId);
  if (!active || !deck) {
    return { ok: false, error: 'Inicie o Passa a Bomba primeiro!' };
  }

  if (action === 'pass') {
    if (active.passesLeft <= 0) {
      return { ok: false, error: 'Sem passes restantes!' };
    }
    const passCost = Math.min(player.chips, Math.max(10, Math.round(active.bet * 0.15)));
    if (passCost > 0) {
      applyChipDelta(room, playerId, -passCost, 'bet_stake');
      active.bet += passCost;
    }
    active.passesLeft -= 1;
    const passedCard = deck.pop() ?? '🍀';
    active.cardsLeft = deck.length;
    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: Math.round(active.bet * active.multiplier),
      net: 0,
      headline:
        passedCard === '💣'
          ? 'GENIAL! Empurrou a CARTA BOMBA (💣) pro próximo!'
          : `Empurrou ${passedCard} pro lado! Ainda restam ${deck.length} cartas.`,
      details: {
        exploded: false,
        draws: active.draws,
        multiplier: active.multiplier,
        passedCard,
      },
    };
    emitExtraState(ctx, room, 'passa-a-bomba', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  if (action === 'draw') {
    const cardDrawn = deck.pop() ?? '🍀';
    active.cardsLeft = deck.length;
    active.drawnCards.push(cardDrawn);

    if (cardDrawn === '💣') {
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'passa-a-bomba', state, {
        bet: active.bet,
        payout: 0,
        isAllIn: active.isAllIn,
        multiplier: 0,
        headline: 'KABUM! Puxou a Carta do Dono (💣) e perdeu o pote!',
        details: {
          exploded: true,
          draws: active.draws,
          multiplier: 0,
          cardDrawn,
        },
      });
    }

    active.draws += 1;
    active.multiplier = Number((1 + active.draws * 0.45).toFixed(2));

    const noSafeLeft = !deck.includes('🍀') && deck.every((c) => c === '💣');
    if (noSafeLeft || deck.length === 0) {
      const payout = Math.round(active.bet * active.multiplier);
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'passa-a-bomba', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: active.multiplier,
        headline: `SOBREVIVENTE! Limpou todas as cartas seguras (${active.multiplier}x = ${payout} 🪙)!`,
        details: {
          exploded: false,
          draws: active.draws,
          multiplier: active.multiplier,
          cardDrawn,
        },
      });
    }

    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: Math.round(active.bet * active.multiplier),
      net: Math.round(active.bet * active.multiplier) - active.bet,
      multiplier: active.multiplier,
      headline: `Puxou ${cardDrawn}! Pote subiu para ${active.multiplier}x!`,
      details: {
        exploded: false,
        draws: active.draws,
        multiplier: active.multiplier,
        cardDrawn,
      },
    };
    emitExtraState(ctx, room, 'passa-a-bomba', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  if (action === 'cashout') {
    const payout = Math.round(active.bet * active.multiplier);
    delete state.activePlayers[playerId];
    secrets.delete(playerId);
    return settleExtraGame(ctx, room, player, 'passa-a-bomba', state, {
      bet: active.bet,
      payout,
      isAllIn: active.isAllIn,
      multiplier: active.multiplier,
      headline: `Sacou a tempo em ${active.multiplier}x e levou ${payout} 🪙!`,
      details: {
        exploded: false,
        draws: active.draws,
        multiplier: active.multiplier,
      },
    });
  }

  return { ok: false, error: 'Ação inválida em Passa a Bomba.' };
}
