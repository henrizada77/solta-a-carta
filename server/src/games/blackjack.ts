import {
  ACTION_TIMEOUT_SECONDS,
  type AckResponse,
  type BlackjackHand,
  type BlackjackState,
  type CardRank,
  type CardSuit,
  type PlayingCard,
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
  pushFeed,
  speakDono,
  updatePlayerTitle,
} from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import { progressContract } from '../contracts.js';

const SUITS: readonly CardSuit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: readonly CardRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

const BETTING_MS = 12_000;
const DEALER_PAUSE_MS = 1_500;
const PAYOUT_MS = 4_000;

export function buildShuffledShoe(decks = 4): PlayingCard[] {
  const cards: PlayingCard[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ suit, rank });
      }
    }
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
}

function drawCard(room: ServerRoom, hidden = false): PlayingCard {
  if (room.internal.blackjackDeck.length < 20) {
    room.internal.blackjackDeck = buildShuffledShoe(4);
  }
  const card = room.internal.blackjackDeck.pop()!;
  return hidden ? { ...card, hidden: true } : { ...card, hidden: false };
}

export function computeBlackjackScore(cards: readonly PlayingCard[]): number {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    if (card.hidden) continue;
    if (card.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J') {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

export function createInitialBlackjackState(): BlackjackState {
  return {
    phase: 'betting',
    roundId: 1,
    phaseEndsAt: 0,
    dealerCards: [],
    dealerScore: 0,
    activePlayerId: null,
    hands: {},
  };
}

export function startBlackjackBetting(room: ServerRoom, now: number, advanceRound = false): void {
  const bj = room.state.tables.blackjack;
  bj.phase = 'betting';
  if (advanceRound) {
    bj.roundId += 1;
  }
  bj.phaseEndsAt = now + BETTING_MS;
  bj.dealerCards = [];
  bj.dealerScore = 0;
  bj.activePlayerId = null;
  bj.hands = {};
  room.internal.blackjackDealerHiddenRevealed = false;
}

export function placeBlackjackBet(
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

  const bj = room.state.tables.blackjack;
  if (bj.phase !== 'betting') {
    return { ok: false, error: 'Mão em andamento! Aguarde a próxima rodada.' };
  }
  if (bj.hands[playerId]) {
    return { ok: false, error: 'Você já apostou nesta mão.' };
  }

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const cleanAmount = Math.trunc(amount);
  const minBet = player.chips < 10 ? 1 : 10;
  if (cleanAmount < minBet || cleanAmount > player.chips) {
    return { ok: false, error: 'Valor de aposta inválido.' };
  }

  const seatRes = ensureSeatedForBet(ctx, room, player, 'blackjack');
  if (!seatRes.ok) return seatRes;

  const isAllIn = cleanAmount === player.chips;
  applyChipDelta(room, playerId, -cleanAmount, 'bet_stake');

  player.stats.roundsBet += 1;
  player.stats.roundsWithoutBet = 0;

  bj.hands[playerId] = {
    playerId: player.id,
    playerName: player.name,
    bet: cleanAmount,
    isAllIn,
    cards: [],
    score: 0,
    status: 'betting',
    doubled: false,
    payout: 0,
  };

  notifySnitchBetIfCaloteiro(ctx, room, player, 'Blackjack', `${cleanAmount} 🪙`);
  if (isAllIn) {
    emitAllIn(ctx, room, player, 'blackjack', cleanAmount);
  }

  // If every player seated at blackjack has bet, speed up the deal to 1.5s
  const seatedAtBj = Object.values(room.state.players).filter(
    (p) => p.connected && p.seatedTable === 'blackjack',
  );
  if (seatedAtBj.length > 0 && seatedAtBj.every((p) => Boolean(bj.hands[p.id]))) {
    bj.phaseEndsAt = Math.min(bj.phaseEndsAt || Date.now() + 1500, Date.now() + 1500);
  }

  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);
  return { ok: true };
}

function dealInitialCards(ctx: ServerContext, room: ServerRoom, now: number): void {
  const bj = room.state.tables.blackjack;
  const handList = Object.values(bj.hands);

  for (const hand of handList) {
    hand.cards = [drawCard(room), drawCard(room)];
    hand.score = computeBlackjackScore(hand.cards);
    hand.status = hand.score === 21 ? 'blackjack' : 'playing';
    if (hand.score === 21) {
      progressContract(ctx, room, hand.playerId, 'blackjack_21', 1);
    }
  }

  bj.dealerCards = [drawCard(room, false), drawCard(room, true)];
  bj.dealerScore = computeBlackjackScore(bj.dealerCards);
  room.internal.blackjackDealerHiddenRevealed = false;

  const nextPlaying = handList.find((h) => h.status === 'playing');
  if (!nextPlaying) {
    startDealerTurn(ctx, room, now);
    return;
  }

  bj.phase = 'player_turns';
  bj.activePlayerId = nextPlaying.playerId;
  bj.phaseEndsAt = now + ACTION_TIMEOUT_SECONDS * 1000;

  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);
}

function advanceTurn(ctx: ServerContext, room: ServerRoom, now: number): void {
  const bj = room.state.tables.blackjack;
  const nextHand = Object.values(bj.hands).find((h) => h.status === 'playing');
  if (!nextHand) {
    startDealerTurn(ctx, room, now);
    return;
  }

  bj.activePlayerId = nextHand.playerId;
  bj.phaseEndsAt = now + ACTION_TIMEOUT_SECONDS * 1000;
  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);
}

function startDealerTurn(ctx: ServerContext, room: ServerRoom, now: number): void {
  const bj = room.state.tables.blackjack;
  bj.phase = 'dealer_turn';
  bj.activePlayerId = null;

  for (const card of bj.dealerCards) {
    card.hidden = false;
  }
  room.internal.blackjackDealerHiddenRevealed = true;
  bj.dealerScore = computeBlackjackScore(bj.dealerCards);

  const anyContender = Object.values(bj.hands).some(
    (h) => h.status === 'stand' || h.status === 'blackjack',
  );
  if (anyContender) {
    while (bj.dealerScore < 17) {
      bj.dealerCards.push(drawCard(room, false));
      bj.dealerScore = computeBlackjackScore(bj.dealerCards);
    }
  }

  bj.phaseEndsAt = now + DEALER_PAUSE_MS;
  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);
}

export function blackjackHit(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse {
  const bj = room.state.tables.blackjack;
  if (bj.phase !== 'player_turns' || bj.activePlayerId !== playerId) {
    return { ok: false, error: 'Não é a sua vez no Blackjack.' };
  }

  const hand = bj.hands[playerId];
  if (!hand || hand.status !== 'playing') {
    return { ok: false, error: 'Sua mão já foi encerrada.' };
  }

  const now = Date.now();
  hand.cards.push(drawCard(room, false));
  hand.score = computeBlackjackScore(hand.cards);

  if (hand.score > 21) {
    hand.status = 'bust';
    pushFeed(
      ctx,
      room,
      'loss',
      `${hand.playerName} estourou (${hand.score}) no Blackjack! Reset de Dignidade ativado!`,
      { actorId: playerId, actorName: hand.playerName },
    );
    advanceTurn(ctx, room, now);
    return { ok: true };
  }

  if (hand.score === 21) {
    hand.status = 'stand';
    progressContract(ctx, room, hand.playerId, 'blackjack_21', 1);
    advanceTurn(ctx, room, now);
    return { ok: true };
  }

  bj.phaseEndsAt = now + ACTION_TIMEOUT_SECONDS * 1000;
  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);
  return { ok: true };
}

export function blackjackStand(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse {
  const bj = room.state.tables.blackjack;
  if (bj.phase !== 'player_turns' || bj.activePlayerId !== playerId) {
    return { ok: false, error: 'Não é a sua vez no Blackjack.' };
  }

  const hand = bj.hands[playerId];
  if (!hand || hand.status !== 'playing') {
    return { ok: false, error: 'Sua mão já foi encerrada.' };
  }

  if (room.state.activeRuleCard?.id === 'blackjack-three-cards' && hand.cards.length < 3) {
    return {
      ok: false,
      error: 'Carta de Regra ativa: Blackjack 3 Cartas! Peça pelo menos 3 cartas antes de parar.',
    };
  }

  hand.status = 'stand';
  advanceTurn(ctx, room, Date.now());
  return { ok: true };
}

export function blackjackDouble(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse {
  const bj = room.state.tables.blackjack;
  if (bj.phase !== 'player_turns' || bj.activePlayerId !== playerId) {
    return { ok: false, error: 'Não é a sua vez no Blackjack.' };
  }

  const hand = bj.hands[playerId];
  const player = room.state.players[playerId];
  if (!hand || !player || hand.status !== 'playing') {
    return { ok: false, error: 'Mão inválida para dobrar.' };
  }
  if (hand.cards.length !== 2) {
    return { ok: false, error: 'Só é possível dobrar nas 2 cartas iniciais.' };
  }
  if (player.chips < hand.bet) {
    return { ok: false, error: 'Fichas insuficientes para dobrar a aposta.' };
  }

  const now = Date.now();
  const extraBet = hand.bet;
  const goesAllIn = extraBet === player.chips;
  applyChipDelta(room, playerId, -extraBet, 'bet_stake');
  hand.bet += extraBet;
  hand.doubled = true;
  if (goesAllIn) {
    hand.isAllIn = true;
    emitAllIn(ctx, room, player, 'blackjack', hand.bet);
  }

  hand.cards.push(drawCard(room, false));
  hand.score = computeBlackjackScore(hand.cards);

  if (hand.score > 21) {
    hand.status = 'bust';
    pushFeed(
      ctx,
      room,
      'loss',
      `${hand.playerName} dobrou e estourou (${hand.score})! Reset de Dignidade!`,
      { actorId: playerId, actorName: hand.playerName },
    );
  } else {
    hand.status = 'stand';
  }

  advanceTurn(ctx, room, now);
  return { ok: true };
}

function settleBlackjack(ctx: ServerContext, room: ServerRoom, now: number): void {
  const bj = room.state.tables.blackjack;
  const dealerScore = bj.dealerScore;
  const dealerNatural = dealerScore === 21 && bj.dealerCards.length === 2;

  let anyWinner = false;
  let anyLoser = false;

  for (const hand of Object.values(bj.hands)) {
    const player = room.state.players[hand.playerId];
    let payout = 0;

    if (hand.status === 'bust') {
      payout = 0;
    } else if (hand.status === 'blackjack') {
      if (dealerNatural) {
        hand.status = 'push';
        payout = hand.bet;
      } else {
        hand.status = 'win';
        payout = Math.round(hand.bet * 2.5);
      }
    } else if (dealerScore > 21 || hand.score > dealerScore) {
      hand.status = 'win';
      payout = hand.bet * 2;
    } else if (hand.score === dealerScore) {
      hand.status = 'push';
      payout = hand.bet;
    } else {
      hand.status = 'lose';
      payout = 0;
    }

    hand.payout = payout;

    if (player) {
      const net = payout - hand.bet;
      if (hand.status === 'win') {
        anyWinner = true;
        applyChipDelta(room, player.id, payout, 'game_win');
        player.stats.totalWon += net;
        player.stats.lossStreak = 0;
        if (hand.isAllIn) {
          player.stats.allInWins += 1;
          player.stats.allInStreak += 1;
          progressContract(ctx, room, player.id, 'allin_winner', 1);
          if (room.state.activeRuleCard?.id === 'allin-bounty') {
            applyChipDelta(room, player.id, 200, 'allin_bounty');
          }
        }
        if (room.state.hotTable === 'blackjack') {
          const bonus = Math.min(50, Math.max(10, Math.round(net * 0.1)));
          applyChipDelta(room, player.id, bonus, 'game_win');
        }
        applyWinGarnish(ctx, room, player.id, net);
        checkEquityRecovery(ctx, room, player.id);
      } else if (hand.status === 'push') {
        applyChipDelta(room, player.id, payout, 'game_push');
      } else {
        anyLoser = true;
        player.stats.totalLost += hand.bet;
        player.stats.lossStreak += 1;
        player.stats.allInStreak = 0;
        contributeLossToVault(room, 'blackjack', hand.bet);
      }
      updatePlayerTitle(room, player);
    }
  }

  bj.phase = 'payout';
  bj.phaseEndsAt = now + PAYOUT_MS;

  if (anyWinner) {
    speakDono(ctx, room, 'win');
  } else if (anyLoser) {
    speakDono(ctx, room, 'loss');
  }

  pushFeed(
    ctx,
    room,
    anyWinner ? 'win' : 'loss',
    `Blackjack do Dono: Dono fez ${dealerScore}${dealerScore > 21 ? ' (ESTOUROU!)' : ''}.`,
  );

  ctx.io.to(room.state.code).emit('table:blackjack', bj);
  broadcastRoomState(ctx, room);

  for (const hand of Object.values(bj.hands)) {
    checkBankruptcy(ctx, room, hand.playerId);
  }
}

export function tickBlackjack(ctx: ServerContext, room: ServerRoom, now: number): void {
  if (room.state.phase !== 'playing') return;
  const bj = room.state.tables.blackjack;

  if (bj.phase === 'betting') {
    if (bj.phaseEndsAt === 0) {
      startBlackjackBetting(room, now, false);
      ctx.io.to(room.state.code).emit('table:blackjack', bj);
      return;
    }
    if (now >= bj.phaseEndsAt) {
      if (Object.keys(bj.hands).length === 0) {
        bj.phaseEndsAt = now + BETTING_MS;
        ctx.io.to(room.state.code).emit('table:blackjack', bj);
        return;
      }
      dealInitialCards(ctx, room, now);
    }
    return;
  }

  if (bj.phase === 'player_turns') {
    if (now >= bj.phaseEndsAt && bj.activePlayerId) {
      const hand = bj.hands[bj.activePlayerId];
      if (hand && hand.status === 'playing') {
        hand.status = 'stand';
        pushFeed(
          ctx,
          room,
          'dono',
          `Tempo esgotado! ${hand.playerName} travou com ${hand.score} no Blackjack!`,
          { actorId: hand.playerId, actorName: hand.playerName },
        );
      }
      advanceTurn(ctx, room, now);
    }
    return;
  }

  if (bj.phase === 'dealer_turn') {
    if (now >= bj.phaseEndsAt) {
      settleBlackjack(ctx, room, now);
    }
    return;
  }

  if (bj.phase === 'payout') {
    if (now >= bj.phaseEndsAt) {
      startBlackjackBetting(room, now, true);
      ctx.io.to(room.state.code).emit('table:blackjack', bj);
      broadcastRoomState(ctx, room);
    }
  }
}
