import {
  evaluatePokerHand,
  type CardRank,
  type CardSuit,
  type ExtraGameState,
  type PlayingCard,
  type PvpPrivatePayload,
  type PvpTableGameId,
} from '@cassino/shared';
import {
  applyChipDelta,
  applyWinGarnish,
  checkBankruptcy,
  checkEquityRecovery,
  markBetRound,
  resolveActiveDuelOnWin,
} from '../economy.js';
import { makeId, pushFeed, speakDono, updatePlayerTitle } from '../helpers.js';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

export const MAX_PVP_PLAYERS = 4;
export const MIN_PVP_PLAYERS = 2;

type LiarCard = 'A' | 'K' | 'Q' | 'JOKER';
type DominoTile = [number, number];

const SUITS: readonly CardSuit[] = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS: readonly CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const GAME_DISPLAY: Record<PvpTableGameId, string> = {
  'poquer-galpao': "Pôquer de Galpão (Texas Hold'em) PvP",
  'dado-mentiroso': 'Dado Mentiroso (Perudo) PvP',
  'passa-a-bomba': 'Passa a Bomba PvP',
  'cartas-mentiroso': "Cartas do Mentiroso (Liar's Bar) PvP",
  'domino-boteco': 'Dominó de Boteco Online PvP',
};

interface PvpSeatCommon {
  playerId: string;
  playerName: string;
  antePaid: number;
  // Poker
  roundBet?: number;
  folded?: boolean;
  allIn?: boolean;
  acted?: boolean;
  revealedCards?: PlayingCard[];
  revealedRank?: string;
  // Perudo
  diceCount?: number;
  eliminated?: boolean;
  lastRevealedDice?: number[];
  // Bomb
  totalBet?: number;
  // Liar's Bar
  liarCardCount?: number;
  chamberUsed?: number;
  // Domino
  dominoCount?: number;
  dominoLastTiles?: DominoTile[];
}

interface PvpPublicState {
  id: string;
  gameId: PvpTableGameId;
  status: 'waiting' | 'active' | 'finished';
  hostId: string;
  hostName: string;
  ante: number;
  pot: number;
  maxPlayers: number;
  seats: PvpSeatCommon[];
  turnPlayerId: string | null;
  winnerId: string | null;
  winnerIds?: string[];
  winnerName: string | null;
  headline: string;
  // Poker Hold'em
  street?: 'flop' | 'turn' | 'river';
  communityCards?: PlayingCard[];
  currentBet?: number;
  raiseCount?: number;
  // Perudo
  roundNum?: number;
  lastBidderId?: string | null;
  bid?: { count: number; face: number } | null;
  totalDice?: number;
  lastReveal?: {
    bid: { count: number; face: number };
    actualCount: number;
    callerName: string;
    bidderName: string;
    loserName: string;
  } | null;
  // Bomb
  holderId?: string | null;
  direction?: 1 | -1;
  ticksElapsed?: number;
  dangerLevel?: 'calm' | 'warm' | 'hot' | 'critical';
  lastActionText?: string;
  // Liar's Bar
  tableRank?: 'A' | 'K' | 'Q';
  liarLastPlay?: { playerId: string; playerName: string; count: number } | null;
  liarMustCall?: boolean;
  liarLastReveal?: {
    callerName: string;
    targetName: string;
    cards: LiarCard[];
    wasHonest: boolean;
    loserName: string;
    shotFired: boolean;
  } | null;
  // Domino
  dominoBoard?: DominoTile[];
  dominoLeftEnd?: number | null;
  dominoRightEnd?: number | null;
  dominoBoneyardCount?: number;
  dominoConsecutivePasses?: number;
}

interface RoomPvpSecrets {
  pokerMatches: Map<string, { communityCards: PlayingCard[] }>;
  pokerHands: Map<string, { matchId: string; cards: PlayingCard[] }>;
  perudoDice: Map<string, { matchId: string; dice: number[] }>;
  bombFuse: Map<PvpTableGameId, { matchId: string; remaining: number }>;
  liarMatch: Map<
    string,
    {
      matchId: string;
      hands: Map<string, LiarCard[]>;
      bullets: Map<string, number>;
      lastPlayedCards: LiarCard[];
    }
  >;
  dominoMatch: Map<
    string,
    {
      matchId: string;
      hands: Map<string, DominoTile[]>;
      boneyard: DominoTile[];
    }
  >;
}

const roomSecrets = new WeakMap<ServerRoom, RoomPvpSecrets>();

function getSecrets(room: ServerRoom): RoomPvpSecrets {
  let s = roomSecrets.get(room);
  if (!s) {
    s = {
      pokerMatches: new Map(),
      pokerHands: new Map(),
      perudoDice: new Map(),
      bombFuse: new Map(),
      liarMatch: new Map(),
      dominoMatch: new Map(),
    };
    roomSecrets.set(room, s);
  }
  return s;
}

function getPvpState(state: ExtraGameState): PvpPublicState | null {
  const raw = state.meta?.pvp;
  if (!raw || typeof raw !== 'object') return null;
  return raw as PvpPublicState;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

function buildShuffledDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return shuffle(deck);
}

function buildLiarDeck(): LiarCard[] {
  return shuffle([
    'A', 'A', 'A', 'A', 'A', 'A',
    'K', 'K', 'K', 'K', 'K', 'K',
    'Q', 'Q', 'Q', 'Q', 'Q', 'Q',
    'JOKER', 'JOKER',
  ]);
}

function buildDominoSet(): DominoTile[] {
  const tiles: DominoTile[] = [];
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      tiles.push([a, b]);
    }
  }
  return shuffle(tiles);
}

function canPlayDominoTile(tile: DominoTile, leftEnd: number | null, rightEnd: number | null): boolean {
  if (leftEnd === null || rightEnd === null) return true;
  return tile[0] === leftEnd || tile[1] === leftEnd || tile[0] === rightEnd || tile[1] === rightEnd;
}

function placeDominoTile(
  board: DominoTile[],
  leftEnd: number | null,
  rightEnd: number | null,
  tile: DominoTile,
  preferredSide: 'left' | 'right',
): { ok: true; leftEnd: number; rightEnd: number } | { ok: false } {
  const [a, b] = tile;
  if (board.length === 0 || leftEnd === null || rightEnd === null) {
    board.push([a, b]);
    return { ok: true, leftEnd: a, rightEnd: b };
  }

  const tryLeft = (): { ok: true; leftEnd: number; rightEnd: number } | null => {
    if (b === leftEnd) {
      board.unshift([a, b]);
      return { ok: true, leftEnd: a, rightEnd };
    }
    if (a === leftEnd) {
      board.unshift([b, a]);
      return { ok: true, leftEnd: b, rightEnd };
    }
    return null;
  };

  const tryRight = (): { ok: true; leftEnd: number; rightEnd: number } | null => {
    if (a === rightEnd) {
      board.push([a, b]);
      return { ok: true, leftEnd, rightEnd: b };
    }
    if (b === rightEnd) {
      board.push([b, a]);
      return { ok: true, leftEnd, rightEnd: a };
    }
    return null;
  };

  if (preferredSide === 'left') {
    return tryLeft() ?? tryRight() ?? { ok: false };
  }
  return tryRight() ?? tryLeft() ?? { ok: false };
}

function tilePipSum(tiles: DominoTile[]): number {
  return tiles.reduce((acc, [a, b]) => acc + a + b, 0);
}

function rollDice(count: number): number[] {
  return Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6));
}

function countPerudoFace(allDice: number[], face: number): number {
  return allDice.filter((d) => d === face || (face !== 1 && d === 1)).length;
}

function emitPrivateToPlayer(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  payload: PvpPrivatePayload,
): void {
  const sockId = room.sessions.get(playerId)?.socketId;
  if (!sockId) return;
  ctx.io.to(sockId).emit('pvp:private', payload);
}

function emitPokerPrivateToSeats(
  ctx: ServerContext,
  room: ServerRoom,
  pvp: PvpPublicState,
): void {
  const sec = getSecrets(room);
  const community = pvp.communityCards ?? [];
  for (const s of pvp.seats) {
    const hole = sec.pokerHands.get(s.playerId);
    if (!hole || hole.matchId !== pvp.id) continue;
    const ev = evaluatePokerHand([...hole.cards, ...community]);
    emitPrivateToPlayer(ctx, room, s.playerId, {
      gameId: 'poquer-galpao',
      matchId: pvp.id,
      cards: hole.cards,
      rankLabel: ev.label,
      handTier: ev.tier,
      handDetail: ev.detail,
      strengthPct: ev.strengthPct,
    });
  }
}

export function syncPvpPrivateForPlayer(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  const sec = getSecrets(room);

  const poker = sec.pokerHands.get(playerId);
  if (poker) {
    const pvp = getPvpState(getOrCreateExtraState(room, 'poquer-galpao'));
    if (pvp?.status === 'active' && pvp.id === poker.matchId) {
      const ev = evaluatePokerHand([...poker.cards, ...(pvp.communityCards ?? [])]);
      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'poquer-galpao',
        matchId: poker.matchId,
        cards: poker.cards,
        rankLabel: ev.label,
        handTier: ev.tier,
        handDetail: ev.detail,
        strengthPct: ev.strengthPct,
      });
    }
  }

  const perudo = sec.perudoDice.get(playerId);
  if (perudo) {
    const pvp = getPvpState(getOrCreateExtraState(room, 'dado-mentiroso'));
    if (pvp?.status === 'active' && pvp.id === perudo.matchId) {
      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'dado-mentiroso',
        matchId: perudo.matchId,
        dice: perudo.dice,
      });
    }
  }

  const liarPvp = getPvpState(getOrCreateExtraState(room, 'cartas-mentiroso'));
  if (liarPvp?.status === 'active') {
    const lSec = sec.liarMatch.get('cartas-mentiroso');
    const hand = lSec?.matchId === liarPvp.id ? lSec.hands.get(playerId) : undefined;
    if (hand) {
      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'cartas-mentiroso',
        matchId: liarPvp.id,
        liarCards: [...hand],
      });
    }
  }

  const dominoPvp = getPvpState(getOrCreateExtraState(room, 'domino-boteco'));
  if (dominoPvp?.status === 'active') {
    const dSec = sec.dominoMatch.get('domino-boteco');
    const hand = dSec?.matchId === dominoPvp.id ? dSec.hands.get(playerId) : undefined;
    if (hand) {
      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'domino-boteco',
        matchId: dominoPvp.id,
        dominoTiles: hand.map(([a, b]) => [a, b] as DominoTile),
      });
    }
  }
}

function awardPvpPot(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  pvp: PvpPublicState,
  winnerIds: string[],
  headline: string,
  actingPlayerId: string,
): ExtraGameActionResponse {
  const pot = pvp.pot;
  const cleanWinners = winnerIds.filter((id) => Boolean(room.state.players[id]));
  const winnersToPay = cleanWinners.length > 0 ? cleanWinners : winnerIds;

  pvp.status = 'finished';
  pvp.turnPlayerId = null;
  pvp.holderId = null;
  pvp.winnerIds = [...winnersToPay];
  pvp.winnerId = winnersToPay[0] ?? null;
  pvp.winnerName = winnersToPay
    .map((id) => pvp.seats.find((s) => s.playerId === id)?.playerName ?? 'Vencedor')
    .join(' & ');
  pvp.headline = headline;

  const baseShare = winnersToPay.length > 0 ? Math.floor(pot / winnersToPay.length) : 0;
  let rem = winnersToPay.length > 0 ? pot % winnersToPay.length : 0;

  for (const wId of winnersToPay) {
    const wPlayer = room.state.players[wId];
    const seat = pvp.seats.find((s) => s.playerId === wId);
    const share = baseShare + (rem > 0 ? 1 : 0);
    if (rem > 0) rem -= 1;

    if (wPlayer && share > 0) {
      const won = applyChipDelta(room, wId, share, 'game_win');
      const staked = seat?.antePaid ?? pvp.ante;
      const netProfit = Math.max(0, won - staked);
      wPlayer.stats.totalWon += netProfit;
      wPlayer.stats.lossStreak = 0;
      applyWinGarnish(ctx, room, wId, netProfit);
      checkEquityRecovery(ctx, room, wId);
      updatePlayerTitle(room, wPlayer);
      resolveActiveDuelOnWin(ctx, room, wId, pvp.gameId);
    }
  }

  const loserIds: string[] = [];
  for (const s of pvp.seats) {
    if (winnersToPay.includes(s.playerId)) continue;
    loserIds.push(s.playerId);
    const lPlayer = room.state.players[s.playerId];
    if (lPlayer) {
      lPlayer.stats.totalLost += s.antePaid;
      lPlayer.stats.lossStreak += 1;
      lPlayer.stats.allInStreak = 0;
      updatePlayerTitle(room, lPlayer);
    }
  }

  pushFeed(ctx, room, 'win', `🏆 ${pvp.winnerName} venceu ${GAME_DISPLAY[pvp.gameId]} (${pot} 🪙)!`, {
    actorId: pvp.winnerId ?? undefined,
    actorName: pvp.winnerName ?? undefined,
    amount: pot,
  });
  speakDono(
    ctx,
    room,
    'win',
    `${pvp.winnerName} limpou a mesa de ${GAME_DISPLAY[pvp.gameId]} e levou ${pot} 🪙 dos amigos!`,
  );

  const sec = getSecrets(room);
  if (pvp.gameId === 'poquer-galpao') {
    for (const s of pvp.seats) sec.pokerHands.delete(s.playerId);
    sec.pokerMatches.delete(pvp.id);
  } else if (pvp.gameId === 'dado-mentiroso') {
    for (const s of pvp.seats) sec.perudoDice.delete(s.playerId);
  } else if (pvp.gameId === 'passa-a-bomba') {
    sec.bombFuse.delete('passa-a-bomba');
  } else if (pvp.gameId === 'cartas-mentiroso') {
    sec.liarMatch.delete('cartas-mentiroso');
  } else if (pvp.gameId === 'domino-boteco') {
    sec.dominoMatch.delete('domino-boteco');
  }

  const actingSeat = pvp.seats.find((s) => s.playerId === actingPlayerId);
  const actingWon = winnersToPay.includes(actingPlayerId);
  const actingPayout = actingWon ? baseShare : 0;

  const result = {
    ok: true,
    won: actingWon,
    bet: actingSeat?.antePaid ?? pvp.ante,
    payout: actingPayout,
    net: actingPayout - (actingSeat?.antePaid ?? pvp.ante),
    multiplier:
      actingSeat && actingSeat.antePaid > 0
        ? Number((actingPayout / actingSeat.antePaid).toFixed(2))
        : 0,
    headline,
    details: { pvp: pvp as unknown as Record<string, unknown> },
  };
  state.lastResult = result;
  state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';
  emitExtraState(ctx, room, pvp.gameId, state);

  for (const lId of loserIds) {
    checkBankruptcy(ctx, room, lId);
  }

  return { ok: true, data: { result, state } };
}

function nextActiveSeatId(
  seats: PvpSeatCommon[],
  fromId: string,
  predicate: (s: PvpSeatCommon) => boolean,
  step: 1 | -1 = 1,
): string | null {
  if (seats.length === 0) return null;
  const startIdx = Math.max(
    0,
    seats.findIndex((s) => s.playerId === fromId),
  );
  for (let offset = 1; offset <= seats.length; offset++) {
    const idx = (startIdx + offset * step + seats.length * 4) % seats.length;
    const candidate = seats[idx]!;
    if (predicate(candidate)) return candidate.playerId;
  }
  return null;
}

export function handlePvpPlayerLeft(
  ctx: ServerContext,
  room: ServerRoom,
  gameId: PvpTableGameId,
  playerId: string,
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, gameId);
  const pvp = getPvpState(state);
  if (!pvp) return { ok: true, data: { state } };

  const idx = pvp.seats.findIndex((s) => s.playerId === playerId);
  if (idx === -1) return { ok: true, data: { state } };

  if (pvp.status === 'waiting') {
    const removed = pvp.seats.splice(idx, 1)[0]!;
    applyChipDelta(room, playerId, removed.antePaid, 'game_push');
    pvp.pot = Math.max(0, pvp.pot - removed.antePaid);
    if (pvp.seats.length === 0) {
      if (state.meta) delete state.meta.pvp;
      state.phase = Object.keys(state.activePlayers).length > 0 ? 'active' : 'idle';
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }
    if (pvp.hostId === playerId) {
      pvp.hostId = pvp.seats[0]!.playerId;
      pvp.hostName = pvp.seats[0]!.playerName;
    }
    pvp.headline = `${removed.playerName} saiu da mesa (${pvp.seats.length}/${MAX_PVP_PLAYERS}).`;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (pvp.status !== 'active') {
    return { ok: true, data: { state } };
  }

  const leaver = pvp.seats[idx]!;
  if (gameId === 'poquer-galpao') {
    if (leaver.folded) return { ok: true, data: { state } };
    leaver.folded = true;
    leaver.acted = true;
    const alive = pvp.seats.filter((s) => !s.folded);
    if (alive.length === 1) {
      return awardPvpPot(
        ctx,
        room,
        state,
        pvp,
        [alive[0]!.playerId],
        `${leaver.playerName} abandonou a mão! ${alive[0]!.playerName} levou ${pvp.pot} 🪙!`,
        alive[0]!.playerId,
      );
    }
    if (shouldPokerStreetEnd(pvp)) {
      return advancePokerStreetOrShowdown(ctx, room, state, pvp, playerId);
    }
    if (pvp.turnPlayerId === playerId) {
      pvp.turnPlayerId = nextActiveSeatId(pvp.seats, playerId, (s) => !s.folded && !s.allIn);
    }
    pvp.headline = `${leaver.playerName} saiu da mesa e deu fold.`;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (gameId === 'dado-mentiroso') {
    if (leaver.eliminated) return { ok: true, data: { state } };
    leaver.eliminated = true;
    leaver.diceCount = 0;
    const alive = pvp.seats.filter((s) => !s.eliminated);
    if (alive.length === 1) {
      return awardPvpPot(
        ctx,
        room,
        state,
        pvp,
        [alive[0]!.playerId],
        `${leaver.playerName} saiu da mesa! ${alive[0]!.playerName} venceu o pote de ${pvp.pot} 🪙!`,
        alive[0]!.playerId,
      );
    }
    startNextPerudoRound(
      ctx,
      room,
      pvp,
      nextActiveSeatId(pvp.seats, playerId, (s) => !s.eliminated) ?? alive[0]!.playerId,
    );
    pvp.headline = `${leaver.playerName} saiu da mesa! Nova rodada de dados rolando.`;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (gameId === 'cartas-mentiroso') {
    if (leaver.eliminated) return { ok: true, data: { state } };
    leaver.eliminated = true;
    leaver.liarCardCount = 0;
    const alive = pvp.seats.filter((s) => !s.eliminated);
    if (alive.length === 1) {
      return awardPvpPot(
        ctx,
        room,
        state,
        pvp,
        [alive[0]!.playerId],
        `${leaver.playerName} correu da mesa! ${alive[0]!.playerName} levou ${pvp.pot} 🪙!`,
        alive[0]!.playerId,
      );
    }
    startNextLiarRound(
      ctx,
      room,
      pvp,
      nextActiveSeatId(pvp.seats, playerId, (s) => !s.eliminated) ?? alive[0]!.playerId,
    );
    pvp.headline = `${leaver.playerName} abandonou! Nova carta da mesa sorteada.`;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (gameId === 'domino-boteco') {
    if (leaver.eliminated) return { ok: true, data: { state } };
    leaver.eliminated = true;
    const alive = pvp.seats.filter((s) => !s.eliminated);
    if (alive.length === 1) {
      return awardPvpPot(
        ctx,
        room,
        state,
        pvp,
        [alive[0]!.playerId],
        `${leaver.playerName} abandonou o dominó! ${alive[0]!.playerName} venceu ${pvp.pot} 🪙!`,
        alive[0]!.playerId,
      );
    }
    if (pvp.turnPlayerId === playerId) {
      pvp.turnPlayerId =
        nextActiveSeatId(pvp.seats, playerId, (s) => !s.eliminated) ?? alive[0]!.playerId;
    }
    pvp.headline = `${leaver.playerName} saiu da mesa de dominó.`;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  // passa-a-bomba
  if (leaver.eliminated) return { ok: true, data: { state } };
  leaver.eliminated = true;
  const alive = pvp.seats.filter((s) => !s.eliminated);
  if (alive.length === 1) {
    return awardPvpPot(
      ctx,
      room,
      state,
      pvp,
      [alive[0]!.playerId],
      `${leaver.playerName} vazou com a bomba! ${alive[0]!.playerName} levou ${pvp.pot} 🪙!`,
      alive[0]!.playerId,
    );
  }
  if (pvp.holderId === playerId) {
    igniteNextBomb(
      room,
      pvp,
      nextActiveSeatId(pvp.seats, playerId, (s) => !s.eliminated, pvp.direction ?? 1) ??
        alive[0]!.playerId,
    );
  }
  pvp.headline = `${leaver.playerName} pulou fora! A bomba segue viva!`;
  emitExtraState(ctx, room, gameId, state);
  return { ok: true, data: { state } };
}

function shouldPokerStreetEnd(pvp: PvpPublicState): boolean {
  const nonFolded = pvp.seats.filter((s) => !s.folded);
  if (nonFolded.length <= 1) return true;
  const currentBet = pvp.currentBet ?? 0;
  const canStillAct = nonFolded.filter((s) => !s.allIn);
  if (canStillAct.length === 0) return true;
  return canStillAct.every((s) => s.acted && (s.roundBet ?? 0) >= currentBet);
}

function advancePokerStreetOrShowdown(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  pvp: PvpPublicState,
  actingPlayerId: string,
): ExtraGameActionResponse {
  const sec = getSecrets(room);
  const fullBoard = sec.pokerMatches.get(pvp.id)?.communityCards ?? [];
  const nonFolded = pvp.seats.filter((s) => !s.folded);
  const canActCount = nonFolded.filter((s) => !s.allIn).length;

  // If everyone is all-in (or at most 1 non-all-in left) and river isn't out yet, skip straight to full 5-card Showdown
  if (pvp.street === 'river' || canActCount <= 1) {
    pvp.street = 'river';
    if (fullBoard.length === 5) pvp.communityCards = [...fullBoard];
    return resolvePokerShowdown(ctx, room, state, pvp, actingPlayerId);
  }

  pvp.street = pvp.street === 'flop' ? 'turn' : 'river';
  const count = pvp.street === 'turn' ? 4 : 5;
  pvp.communityCards = fullBoard.slice(0, count);
  pvp.currentBet = 0;
  pvp.raiseCount = 0;
  for (const s of pvp.seats) {
    s.roundBet = 0;
    s.acted = false;
  }

  const nextActor =
    pvp.seats.find((s) => !s.folded && !s.allIn)?.playerId ?? pvp.seats[0]!.playerId;
  pvp.turnPlayerId = nextActor;
  const streetTitle = pvp.street === 'turn' ? 'TURN (4ª carta)' : 'RIVER (5ª carta)';
  pvp.headline = `${streetTitle} na mesa! Pote: ${pvp.pot} 🪙`;

  emitPokerPrivateToSeats(ctx, room, pvp);
  emitExtraState(ctx, room, 'poquer-galpao', state);
  return { ok: true, data: { state } };
}

function resolvePokerShowdown(
  ctx: ServerContext,
  room: ServerRoom,
  state: ExtraGameState,
  pvp: PvpPublicState,
  actingPlayerId: string,
): ExtraGameActionResponse {
  const sec = getSecrets(room);
  const fullBoard = sec.pokerMatches.get(pvp.id)?.communityCards ?? pvp.communityCards ?? [];
  pvp.communityCards = [...fullBoard];
  let bestScore = -1;
  let winnerIds: string[] = [];

  for (const seat of pvp.seats) {
    if (seat.folded) continue;
    const hand = sec.pokerHands.get(seat.playerId);
    if (!hand) continue;
    const ev = evaluatePokerHand([...hand.cards, ...fullBoard]);
    seat.revealedCards = hand.cards;
    seat.revealedRank = ev.detail;
    if (ev.score > bestScore) {
      bestScore = ev.score;
      winnerIds = [seat.playerId];
    } else if (ev.score === bestScore) {
      winnerIds.push(seat.playerId);
    }
  }

  const winNames = winnerIds
    .map((id) => pvp.seats.find((s) => s.playerId === id)?.playerName ?? 'Jogador')
    .join(' & ');
  const winRank =
    pvp.seats.find((s) => s.playerId === winnerIds[0])?.revealedRank ?? 'Carta Alta';
  const headline =
    winnerIds.length > 1
      ? `EMPATE NO SHOWDOWN (${winRank})! ${winNames} dividiram ${pvp.pot} 🪙!`
      : `🏆 SHOWDOWN! ${winNames} venceu com ${winRank} e levou ${pvp.pot} 🪙!`;

  return awardPvpPot(ctx, room, state, pvp, winnerIds, headline, actingPlayerId);
}

function startNextPerudoRound(
  ctx: ServerContext,
  room: ServerRoom,
  pvp: PvpPublicState,
  starterId: string,
): void {
  const sec = getSecrets(room);
  pvp.roundNum = (pvp.roundNum ?? 0) + 1;
  pvp.bid = null;
  pvp.lastBidderId = null;
  pvp.turnPlayerId = starterId;

  let totalDice = 0;
  for (const s of pvp.seats) {
    if (s.eliminated || !s.diceCount || s.diceCount <= 0) {
      s.eliminated = true;
      s.diceCount = 0;
      sec.perudoDice.delete(s.playerId);
      continue;
    }
    const rolled = rollDice(s.diceCount);
    totalDice += rolled.length;
    sec.perudoDice.set(s.playerId, { matchId: pvp.id, dice: rolled });
    emitPrivateToPlayer(ctx, room, s.playerId, {
      gameId: 'dado-mentiroso',
      matchId: pvp.id,
      dice: rolled,
    });
  }
  pvp.totalDice = totalDice;
}

function startNextLiarRound(
  ctx: ServerContext,
  room: ServerRoom,
  pvp: PvpPublicState,
  starterId: string,
): void {
  const sec = getSecrets(room);
  const existingSec = sec.liarMatch.get('cartas-mentiroso');
  const bullets = existingSec?.bullets ?? new Map<string, number>();

  const ranks: readonly ('A' | 'K' | 'Q')[] = ['A', 'K', 'Q'];
  const tableRank = ranks[Math.floor(Math.random() * ranks.length)]!;
  const deck = buildLiarDeck();
  const hands = new Map<string, LiarCard[]>();

  let deckIdx = 0;
  for (const s of pvp.seats) {
    if (s.eliminated) {
      s.liarCardCount = 0;
      continue;
    }
    if (!bullets.has(s.playerId)) {
      bullets.set(s.playerId, 1 + Math.floor(Math.random() * 6));
    }
    const hand = deck.slice(deckIdx, deckIdx + 5);
    deckIdx += 5;
    hands.set(s.playerId, hand);
    s.liarCardCount = hand.length;
    emitPrivateToPlayer(ctx, room, s.playerId, {
      gameId: 'cartas-mentiroso',
      matchId: pvp.id,
      liarCards: hand,
    });
  }

  sec.liarMatch.set('cartas-mentiroso', {
    matchId: pvp.id,
    hands,
    bullets,
    lastPlayedCards: [],
  });

  pvp.roundNum = (pvp.roundNum ?? 0) + 1;
  pvp.tableRank = tableRank;
  pvp.liarLastPlay = null;
  pvp.liarMustCall = false;
  pvp.turnPlayerId = starterId;
}

function igniteNextBomb(room: ServerRoom, pvp: PvpPublicState, nextHolderId: string): void {
  const sec = getSecrets(room);
  pvp.roundNum = (pvp.roundNum ?? 0) + 1;
  pvp.holderId = nextHolderId;
  pvp.turnPlayerId = nextHolderId;
  pvp.ticksElapsed = 0;
  pvp.dangerLevel = 'calm';
  sec.bombFuse.set('passa-a-bomba', {
    matchId: pvp.id,
    remaining: 5 + Math.floor(Math.random() * 5),
  });
}

function bombDanger(ticks: number): 'calm' | 'warm' | 'hot' | 'critical' {
  if (ticks >= 7) return 'critical';
  if (ticks >= 5) return 'hot';
  if (ticks >= 3) return 'warm';
  return 'calm';
}

export function handlePvpTableAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: PvpTableGameId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, gameId);
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const existing = getPvpState(state);

  if (action === 'pvp_create') {
    if (existing && (existing.status === 'waiting' || existing.status === 'active')) {
      return { ok: false, error: 'Já tem uma mesa PvP rolando aqui! Entre ou aguarde.' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      gameId,
      amount,
      GAME_DISPLAY[gameId],
    );
    if (!stake.ok) return stake;

    const pvp: PvpPublicState = {
      id: makeId('pvp'),
      gameId,
      status: 'waiting',
      hostId: playerId,
      hostName: player.name,
      ante: stake.bet,
      pot: stake.bet,
      maxPlayers: MAX_PVP_PLAYERS,
      seats: [
        {
          playerId,
          playerName: player.name,
          antePaid: stake.bet,
          totalBet: stake.bet,
        },
      ],
      turnPlayerId: null,
      winnerId: null,
      winnerName: null,
      headline: `${player.name} abriu mesa PvP (1/${MAX_PVP_PLAYERS}) • Entrada: ${stake.bet} 🪙`,
    };
    state.meta = state.meta ?? {};
    state.meta.pvp = pvp;
    state.phase = 'active';
    pushFeed(
      ctx,
      room,
      'allin',
      `👥 ${player.name} abriu Mesa PvP de ${GAME_DISPLAY[gameId]} (entrada ${stake.bet} 🪙, até 4 jogadores)!`,
      { actorId: playerId, actorName: player.name, amount: stake.bet },
    );
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (!existing) {
    return { ok: false, error: 'Nenhuma mesa PvP aberta ainda. Clique em Abrir Mesa PvP!' };
  }

  if (action === 'pvp_join') {
    if (existing.status !== 'waiting') {
      return { ok: false, error: 'A partida PvP já começou! Aguarde a próxima.' };
    }
    if (existing.seats.some((s) => s.playerId === playerId)) {
      return { ok: false, error: 'Você já está sentado nessa mesa PvP.' };
    }
    if (existing.seats.length >= MAX_PVP_PLAYERS) {
      return { ok: false, error: `Mesa cheia! Limite máximo de ${MAX_PVP_PLAYERS} jogadores.` };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      gameId,
      existing.ante,
      GAME_DISPLAY[gameId],
    );
    if (!stake.ok) return stake;

    existing.seats.push({
      playerId,
      playerName: player.name,
      antePaid: stake.bet,
      totalBet: stake.bet,
    });
    existing.pot += stake.bet;
    existing.headline = `${player.name} entrou na mesa (${existing.seats.length}/${MAX_PVP_PLAYERS}) • Pote: ${existing.pot} 🪙`;
    pushFeed(
      ctx,
      room,
      'system',
      `${player.name} entrou em ${GAME_DISPLAY[gameId]} (${existing.seats.length}/4 • Pote ${existing.pot} 🪙)!`,
    );
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (action === 'pvp_leave') {
    return handlePvpPlayerLeft(ctx, room, gameId, playerId);
  }

  if (action === 'pvp_start') {
    if (existing.status !== 'waiting') {
      return { ok: false, error: 'A partida já está em andamento.' };
    }
    if (existing.hostId !== playerId) {
      return { ok: false, error: `Apenas ${existing.hostName} pode iniciar a mesa.` };
    }
    if (existing.seats.length < MIN_PVP_PLAYERS || existing.seats.length > MAX_PVP_PLAYERS) {
      return {
        ok: false,
        error: `Precisa de ${MIN_PVP_PLAYERS} a ${MAX_PVP_PLAYERS} jogadores para começar.`,
      };
    }

    existing.status = 'active';
    const sec = getSecrets(room);

    if (gameId === 'poquer-galpao') {
      const deck = buildShuffledDeck();
      let deckIdx = 0;
      const communityCards = [
        deck[deckIdx++]!,
        deck[deckIdx++]!,
        deck[deckIdx++]!,
        deck[deckIdx++]!,
        deck[deckIdx++]!,
      ];
      sec.pokerMatches.set(existing.id, { communityCards });

      existing.street = 'flop';
      existing.communityCards = communityCards.slice(0, 3);
      existing.currentBet = 0;
      existing.raiseCount = 0;

      for (const s of existing.seats) {
        const hole = [deck[deckIdx++]!, deck[deckIdx++]!];
        const p = room.state.players[s.playerId];
        s.roundBet = 0;
        s.folded = false;
        s.allIn = Boolean(p && p.chips <= 0);
        s.acted = false;
        delete s.revealedCards;
        delete s.revealedRank;

        sec.pokerHands.set(s.playerId, {
          matchId: existing.id,
          cards: hole,
        });
      }

      emitPokerPrivateToSeats(ctx, room, existing);
      const firstTurn =
        existing.seats.find((s) => !s.allIn)?.playerId ?? existing.seats[0]!.playerId;
      existing.turnPlayerId = firstTurn;
      existing.headline = `FLOP na mesa (${existing.seats.length} jogadores)! Pote: ${existing.pot} 🪙`;

      if (shouldPokerStreetEnd(existing)) {
        return advancePokerStreetOrShowdown(ctx, room, state, existing, playerId);
      }
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (gameId === 'dado-mentiroso') {
      existing.roundNum = 0;
      existing.lastReveal = null;
      for (const s of existing.seats) {
        s.diceCount = 3;
        s.eliminated = false;
        delete s.lastRevealedDice;
      }
      startNextPerudoRound(ctx, room, existing, existing.seats[0]!.playerId);
      existing.headline = `Perudo PvP iniciado (${existing.totalDice} dados na mesa)! Vez de ${existing.seats[0]!.playerName}!`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (gameId === 'cartas-mentiroso') {
      existing.roundNum = 0;
      existing.liarLastReveal = null;
      for (const s of existing.seats) {
        s.eliminated = false;
        s.chamberUsed = 0;
        s.liarCardCount = 5;
      }
      sec.liarMatch.delete('cartas-mentiroso');
      startNextLiarRound(ctx, room, existing, existing.seats[0]!.playerId);
      existing.headline = `Liar's Bar iniciado! Carta da Mesa: "${existing.tableRank}" — vez de ${existing.seats[0]!.playerName}!`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (gameId === 'domino-boteco') {
      const tiles = buildDominoSet();
      let cursor = 0;
      const hands = new Map<string, DominoTile[]>();
      let starterId = existing.seats[0]!.playerId;
      let bestStartScore = -1;

      for (const s of existing.seats) {
        const hand = tiles.slice(cursor, cursor + 7);
        cursor += 7;
        hands.set(s.playerId, hand);
        s.eliminated = false;
        s.dominoCount = hand.length;
        for (const [a, b] of hand) {
          const val = a === b ? 100 + a : a + b;
          if (val > bestStartScore) {
            bestStartScore = val;
            starterId = s.playerId;
          }
        }
        emitPrivateToPlayer(ctx, room, s.playerId, {
          gameId: 'domino-boteco',
          matchId: existing.id,
          dominoTiles: hand.map(([a, b]) => [a, b] as DominoTile),
        });
      }

      const boneyard = tiles.slice(cursor);
      sec.dominoMatch.set('domino-boteco', { matchId: existing.id, hands, boneyard });
      existing.dominoBoard = [];
      existing.dominoLeftEnd = null;
      existing.dominoRightEnd = null;
      existing.dominoBoneyardCount = boneyard.length;
      existing.dominoConsecutivePasses = 0;
      existing.turnPlayerId = starterId;
      const sName = existing.seats.find((s) => s.playerId === starterId)?.playerName ?? '';
      existing.headline = `Dominó Online iniciado! ${sName} sai jogando!`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    // passa-a-bomba
    existing.roundNum = 0;
    existing.direction = 1;
    for (const s of existing.seats) {
      s.eliminated = false;
      s.totalBet = s.antePaid;
    }
    const starter = existing.seats[Math.floor(Math.random() * existing.seats.length)]!;
    igniteNextBomb(room, existing, starter.playerId);
    existing.lastActionText = `💣 A bomba acendeu na mão de ${starter.playerName}!`;
    existing.headline = existing.lastActionText;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  if (existing.status !== 'active') {
    return { ok: false, error: 'A partida PvP não está ativa.' };
  }
  const seat = existing.seats.find((s) => s.playerId === playerId);
  if (!seat) {
    return { ok: false, error: 'Você não está jogando nesta mesa PvP.' };
  }

  // ==================== PÔQUER HOLD'EM PvP ====================
  if (gameId === 'poquer-galpao') {
    if (existing.turnPlayerId !== playerId) {
      return { ok: false, error: 'Aguarde sua vez de agir!' };
    }
    if (seat.folded || seat.allIn) {
      return { ok: false, error: 'Você não pode agir nesta rodada.' };
    }

    if (action === 'pvp_fold') {
      seat.folded = true;
      seat.acted = true;
      const alive = existing.seats.filter((s) => !s.folded);
      if (alive.length === 1) {
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          [alive[0]!.playerId],
          `Todos correram! ${alive[0]!.playerName} levou ${existing.pot} 🪙 sem mostrar carta!`,
          playerId,
        );
      }
      if (shouldPokerStreetEnd(existing)) {
        return advancePokerStreetOrShowdown(ctx, room, state, existing, playerId);
      }
      existing.turnPlayerId = nextActiveSeatId(
        existing.seats,
        playerId,
        (s) => !s.folded && !s.allIn && (!s.acted || (s.roundBet ?? 0) < (existing.currentBet ?? 0)),
      );
      existing.headline = `${player.name} correu!`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_raise') {
      if ((existing.raiseCount ?? 0) >= 2) {
        return { ok: false, error: 'Limite de 2 aumentos na rua atingido — pague ou corra!' };
      }
      if (player.chips <= 0) {
        return { ok: false, error: 'Sem fichas extras para aumentar!' };
      }
      const nextBet = (existing.currentBet ?? 0) + existing.ante;
      const diff = Math.max(0, nextBet - (seat.roundBet ?? 0));
      const pay = Math.min(player.chips, diff);
      if (pay <= 0) {
        return { ok: false, error: 'Sem fichas suficientes para aumentar.' };
      }
      applyChipDelta(room, playerId, -pay, 'bet_stake');
      markBetRound(player);
      seat.roundBet = (seat.roundBet ?? 0) + pay;
      seat.antePaid += pay;
      existing.pot += pay;
      existing.currentBet = Math.max(existing.currentBet ?? 0, seat.roundBet);
      existing.raiseCount = (existing.raiseCount ?? 0) + 1;
      if (player.chips === 0) seat.allIn = true;

      for (const s of existing.seats) {
        s.acted = s.playerId === playerId;
      }

      if (shouldPokerStreetEnd(existing)) {
        return advancePokerStreetOrShowdown(ctx, room, state, existing, playerId);
      }
      existing.turnPlayerId = nextActiveSeatId(
        existing.seats,
        playerId,
        (s) => !s.folded && !s.allIn,
      );
      existing.headline = `🔥 ${player.name} aumentou a aposta (Pote: ${existing.pot} 🪙)!`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_call') {
      const diff = Math.max(0, (existing.currentBet ?? 0) - (seat.roundBet ?? 0));
      const pay = Math.min(player.chips, diff);
      if (pay > 0) {
        applyChipDelta(room, playerId, -pay, 'bet_stake');
        markBetRound(player);
        seat.roundBet = (seat.roundBet ?? 0) + pay;
        seat.antePaid += pay;
        existing.pot += pay;
      }
      if (player.chips === 0 && diff > 0) seat.allIn = true;
      seat.acted = true;

      if (shouldPokerStreetEnd(existing)) {
        return advancePokerStreetOrShowdown(ctx, room, state, existing, playerId);
      }
      existing.turnPlayerId = nextActiveSeatId(
        existing.seats,
        playerId,
        (s) => !s.folded && !s.allIn && (!s.acted || (s.roundBet ?? 0) < (existing.currentBet ?? 0)),
      );
      existing.headline =
        pay > 0
          ? `${player.name} pagou ${pay} 🪙 (Pote: ${existing.pot} 🪙)`
          : `${player.name} deu mesa (Check).`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    return { ok: false, error: 'Ação inválida no Pôquer PvP.' };
  }

  // ==================== DADO MENTIROSO (PERUDO) PvP ====================
  if (gameId === 'dado-mentiroso') {
    if (existing.turnPlayerId !== playerId) {
      return { ok: false, error: 'Aguarde sua vez no Perudo!' };
    }
    if (seat.eliminated) return { ok: false, error: 'Você já foi eliminado desta mesa.' };

    if (action === 'pvp_raise') {
      const maxDice = Math.max(1, existing.totalDice ?? 12);
      const count = Math.trunc(Number(data.count ?? 1));
      const face = Math.trunc(Number(data.face ?? 1));
      if (count < 1 || count > maxDice || face < 1 || face > 6) {
        return { ok: false, error: `Lance inválido (quantidade 1–${maxDice}, face 1–6).` };
      }
      const prev = existing.bid;
      const isHigher =
        !prev || count > prev.count || (count === prev.count && face > prev.face);
      if (!isHigher) {
        return { ok: false, error: 'O lance precisa ser maior que o lance atual!' };
      }
      existing.bid = { count, face };
      existing.lastBidderId = playerId;
      const nextId =
        nextActiveSeatId(existing.seats, playerId, (s) => !s.eliminated) ?? playerId;
      const nextName = existing.seats.find((s) => s.playerId === nextId)?.playerName ?? '';
      existing.turnPlayerId = nextId;
      existing.headline = `${player.name} apostou ${count}× Dado ${face}! Vez de ${nextName}.`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_call_bluff') {
      if (!existing.bid || !existing.lastBidderId) {
        return { ok: false, error: 'Ninguém deu lance ainda nesta rodada! Faça o primeiro lance.' };
      }
      const sec = getSecrets(room);
      const allDice: number[] = [];
      for (const s of existing.seats) {
        if (s.eliminated) {
          s.lastRevealedDice = [];
          continue;
        }
        const priv = sec.perudoDice.get(s.playerId)?.dice ?? [];
        s.lastRevealedDice = [...priv];
        allDice.push(...priv);
      }

      const actualCount = countPerudoFace(allDice, existing.bid.face);
      const bidderSeat = existing.seats.find((s) => s.playerId === existing.lastBidderId)!;
      const liarWasCaught = actualCount < existing.bid.count;
      const loserSeat = liarWasCaught ? bidderSeat : seat;

      loserSeat.diceCount = Math.max(0, (loserSeat.diceCount ?? 1) - 1);
      if (loserSeat.diceCount <= 0) loserSeat.eliminated = true;

      existing.lastReveal = {
        bid: { ...existing.bid },
        actualCount,
        callerName: player.name,
        bidderName: bidderSeat.playerName,
        loserName: loserSeat.playerName,
      };

      const alive = existing.seats.filter((s) => !s.eliminated);
      if (alive.length === 1) {
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          [alive[0]!.playerId],
          `🚨 ${player.name} gritou É MENTIRA (${actualCount}×)! ${alive[0]!.playerName} sobreviveu e levou ${existing.pot} 🪙!`,
          playerId,
        );
      }

      const nextStarter = !loserSeat.eliminated
        ? loserSeat.playerId
        : (nextActiveSeatId(existing.seats, loserSeat.playerId, (s) => !s.eliminated) ??
          alive[0]!.playerId);
      startNextPerudoRound(ctx, room, existing, nextStarter);
      const starterName = existing.seats.find((s) => s.playerId === nextStarter)?.playerName ?? '';
      existing.headline = `🚨 Havia ${actualCount}× Dado ${existing.lastReveal.bid.face}! ${loserSeat.playerName} perdeu 1 dado! Começa ${starterName}.`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    return { ok: false, error: 'Ação inválida no Perudo PvP.' };
  }

  // ==================== CARTAS DO MENTIROSO PvP ====================
  if (gameId === 'cartas-mentiroso') {
    if (existing.turnPlayerId !== playerId) {
      return { ok: false, error: 'Aguarde sua vez na mesa do Mentiroso!' };
    }
    if (seat.eliminated) return { ok: false, error: 'Você já foi eliminado!' };

    const sec = getSecrets(room).liarMatch.get('cartas-mentiroso');
    const hand = sec?.matchId === existing.id ? sec.hands.get(playerId) : undefined;
    if (!sec || !hand) return { ok: false, error: 'Baralho da mesa não encontrado.' };

    if (action === 'pvp_play_cards') {
      if (existing.liarMustCall) {
        return { ok: false, error: 'Só você tem cartas na mão — grite MENTIROSO!' };
      }
      const rawIndices = Array.isArray(data.indices)
        ? data.indices.map((n) => Math.trunc(Number(n)))
        : [];
      const unique = [...new Set(rawIndices)].filter((i) => i >= 0 && i < hand.length);
      if (unique.length < 1 || unique.length > 3) {
        return { ok: false, error: 'Selecione entre 1 e 3 cartas da sua mão.' };
      }

      const played: LiarCard[] = [];
      unique
        .sort((a, b) => b - a)
        .forEach((i) => {
          const c = hand.splice(i, 1)[0];
          if (c) played.push(c);
        });

      sec.lastPlayedCards = played;
      seat.liarCardCount = hand.length;
      existing.liarLastPlay = {
        playerId,
        playerName: player.name,
        count: played.length,
      };
      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'cartas-mentiroso',
        matchId: existing.id,
        liarCards: [...hand],
      });

      const nextId =
        nextActiveSeatId(
          existing.seats,
          playerId,
          (s) => !s.eliminated && (s.liarCardCount ?? 0) > 0,
        ) ??
        nextActiveSeatId(existing.seats, playerId, (s) => !s.eliminated) ??
        playerId;
      const aliveWithCards = existing.seats.filter(
        (s) => !s.eliminated && (s.liarCardCount ?? 0) > 0,
      );
      existing.liarMustCall =
        aliveWithCards.length === 0 ||
        (aliveWithCards.length === 1 && aliveWithCards[0]!.playerId === nextId);
      existing.turnPlayerId = nextId;
      const nextName = existing.seats.find((s) => s.playerId === nextId)?.playerName ?? '';
      existing.headline = `${player.name} desceu ${played.length} carta(s) como "${existing.tableRank}"! Vez de ${nextName}.`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_call_liar') {
      if (!existing.liarLastPlay) {
        return { ok: false, error: 'Ninguém jogou cartas ainda nesta rodada!' };
      }
      const targetSeat = existing.seats.find((s) => s.playerId === existing.liarLastPlay!.playerId);
      if (!targetSeat) return { ok: false, error: 'Jogador alvo inválido.' };

      const revealed = [...sec.lastPlayedCards];
      const rank = existing.tableRank ?? 'A';
      const wasHonest = revealed.every((c) => c === rank || c === 'JOKER');
      const loserSeat = wasHonest ? seat : targetSeat;

      loserSeat.chamberUsed = (loserSeat.chamberUsed ?? 0) + 1;
      const bullet = sec.bullets.get(loserSeat.playerId) ?? 3;
      const shotFired = loserSeat.chamberUsed >= bullet;
      if (shotFired) loserSeat.eliminated = true;

      existing.liarLastReveal = {
        callerName: player.name,
        targetName: targetSeat.playerName,
        cards: revealed,
        wasHonest,
        loserName: loserSeat.playerName,
        shotFired,
      };

      const alive = existing.seats.filter((s) => !s.eliminated);
      if (alive.length === 1) {
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          [alive[0]!.playerId],
          `💥 BANG! ${loserSeat.playerName} caiu na roleta russa (${revealed.join(', ')})! ${alive[0]!.playerName} ganhou ${existing.pot} 🪙!`,
          playerId,
        );
      }

      const nextStarter = !loserSeat.eliminated
        ? loserSeat.playerId
        : (nextActiveSeatId(existing.seats, loserSeat.playerId, (s) => !s.eliminated) ??
          alive[0]!.playerId);
      startNextLiarRound(ctx, room, existing, nextStarter);
      const starterName = existing.seats.find((s) => s.playerId === nextStarter)?.playerName ?? '';
      existing.headline = shotFired
        ? `💥 BANG em ${loserSeat.playerName}! Nova Carta da Mesa: "${existing.tableRank}" — vez de ${starterName}.`
        : `🔫 *CLICK!* ${loserSeat.playerName} escapou (${loserSeat.chamberUsed}/6)! Nova Carta: "${existing.tableRank}".`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    return { ok: false, error: 'Ação inválida em Cartas do Mentiroso PvP.' };
  }

  // ==================== DOMINÓ DE BOTECO PvP ====================
  if (gameId === 'domino-boteco') {
    if (existing.turnPlayerId !== playerId) {
      return { ok: false, error: 'Aguarde sua vez no Dominó!' };
    }
    if (seat.eliminated) return { ok: false, error: 'Você está fora desta rodada.' };

    const dSec = getSecrets(room).dominoMatch.get('domino-boteco');
    const hand = dSec?.matchId === existing.id ? dSec.hands.get(playerId) : undefined;
    if (!dSec || !hand) return { ok: false, error: 'Pedras da mesa não encontradas.' };

    const board = (existing.dominoBoard ??= []);
    const leftEnd = existing.dominoLeftEnd ?? null;
    const rightEnd = existing.dominoRightEnd ?? null;

    if (action === 'pvp_play_tile') {
      const tileIndex = Math.trunc(Number(data.tileIndex ?? -1));
      const side: 'left' | 'right' = data.side === 'left' ? 'left' : 'right';
      const tile = hand[tileIndex];
      if (!tile) return { ok: false, error: 'Pedra inválida.' };
      if (!canPlayDominoTile(tile, leftEnd, rightEnd)) {
        return { ok: false, error: `A pedra [${tile[0]}|${tile[1]}] não encaixa nas pontas!` };
      }

      hand.splice(tileIndex, 1);
      const placed = placeDominoTile(board, leftEnd, rightEnd, tile, side);
      if (placed.ok) {
        existing.dominoLeftEnd = placed.leftEnd;
        existing.dominoRightEnd = placed.rightEnd;
      }
      existing.dominoConsecutivePasses = 0;
      seat.dominoCount = hand.length;

      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'domino-boteco',
        matchId: existing.id,
        dominoTiles: hand.map(([a, b]) => [a, b] as DominoTile),
      });

      if (hand.length === 0) {
        for (const s of existing.seats) {
          s.dominoLastTiles = [...(dSec.hands.get(s.playerId) ?? [])];
        }
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          [playerId],
          `🎉 BATEU! ${player.name} zerou as pedras com [${tile[0]}|${tile[1]}] e levou ${existing.pot} 🪙!`,
          playerId,
        );
      }

      const nextId =
        nextActiveSeatId(existing.seats, playerId, (s) => !s.eliminated) ?? playerId;
      const nextName = existing.seats.find((s) => s.playerId === nextId)?.playerName ?? '';
      existing.turnPlayerId = nextId;
      existing.headline = `${player.name} jogou [${tile[0]}|${tile[1]}]! Vez de ${nextName}.`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_draw_tile') {
      const hasPlayable = hand.some((t) => canPlayDominoTile(t, leftEnd, rightEnd));
      if (hasPlayable) {
        return { ok: false, error: 'Você tem pedra que encaixa — jogue em vez de comprar!' };
      }
      if (dSec.boneyard.length === 0) {
        return { ok: false, error: 'Monte vazio! Passe a vez.' };
      }
      const popped = dSec.boneyard.pop()!;
      hand.push(popped);
      seat.dominoCount = hand.length;
      existing.dominoBoneyardCount = dSec.boneyard.length;

      emitPrivateToPlayer(ctx, room, playerId, {
        gameId: 'domino-boteco',
        matchId: existing.id,
        dominoTiles: hand.map(([a, b]) => [a, b] as DominoTile),
      });
      existing.headline = `${player.name} comprou uma pedra (${dSec.boneyard.length} no monte).`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    if (action === 'pvp_pass_turn') {
      const hasPlayable = hand.some((t) => canPlayDominoTile(t, leftEnd, rightEnd));
      if (hasPlayable) {
        return { ok: false, error: 'Você tem pedra jogável!' };
      }
      if (dSec.boneyard.length > 0) {
        return { ok: false, error: 'Ainda há pedras no monte — compre primeiro!' };
      }

      existing.dominoConsecutivePasses = (existing.dominoConsecutivePasses ?? 0) + 1;
      const alive = existing.seats.filter((s) => !s.eliminated);
      if (existing.dominoConsecutivePasses >= alive.length) {
        let bestSum = Infinity;
        let winnerIds: string[] = [];
        for (const s of alive) {
          const sHand = dSec.hands.get(s.playerId) ?? [];
          s.dominoLastTiles = [...sHand];
          const sum = tilePipSum(sHand);
          if (sum < bestSum) {
            bestSum = sum;
            winnerIds = [s.playerId];
          } else if (sum === bestSum) {
            winnerIds.push(s.playerId);
          }
        }
        const wNames = winnerIds
          .map((id) => existing.seats.find((s) => s.playerId === id)?.playerName ?? '')
          .join(' & ');
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          winnerIds,
          `🔒 JOGO TRANCADO! Menor soma (${bestSum} pts): ${wNames} levou ${existing.pot} 🪙!`,
          playerId,
        );
      }

      const nextId =
        nextActiveSeatId(existing.seats, playerId, (s) => !s.eliminated) ?? playerId;
      const nextName = existing.seats.find((s) => s.playerId === nextId)?.playerName ?? '';
      existing.turnPlayerId = nextId;
      existing.headline = `${player.name} passou! Vez de ${nextName}.`;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    return { ok: false, error: 'Ação inválida no Dominó Online.' };
  }

  // ==================== PASSA A BOMBA PvP ====================
  if (gameId === 'passa-a-bomba') {
    if (existing.holderId !== playerId) {
      return { ok: false, error: 'A bomba não está na sua mão!' };
    }
    if (seat.eliminated) return { ok: false, error: 'Você já explodiu nesta mesa!' };

    const sec = getSecrets(room);
    const fuse = sec.bombFuse.get('passa-a-bomba') ?? {
      matchId: existing.id,
      remaining: 3,
    };

    let burn = 1;
    let skipCount = 1;
    let actionLabel = `${player.name} passou a bomba`;

    if (action === 'pvp_boost_pass') {
      const extra = Math.max(10, Math.round(existing.ante * 0.5));
      if (player.chips < extra) {
        return { ok: false, error: `Precisa de ${extra} 🪙 para turbinar o pote e pular!` };
      }
      applyChipDelta(room, playerId, -extra, 'bet_stake');
      markBetRound(player);
      existing.pot += extra;
      seat.antePaid += extra;
      seat.totalBet = seat.antePaid;
      skipCount = 2;
      burn = 1;
      actionLabel = `🔥 ${player.name} turbinou +${extra} 🪙 no pote e pulou a bomba`;
    } else if (action === 'pvp_reverse') {
      existing.direction = existing.direction === -1 ? 1 : -1;
      burn = 1;
      actionLabel = `🔄 ${player.name} inverteu o sentido e passou a bomba`;
    } else if (action === 'pvp_pass') {
      burn = Math.random() < 0.3 ? 2 : 1;
    } else {
      return { ok: false, error: 'Ação inválida no Passa a Bomba PvP.' };
    }

    fuse.remaining -= burn;
    existing.ticksElapsed = (existing.ticksElapsed ?? 0) + burn;
    existing.dangerLevel = bombDanger(existing.ticksElapsed);
    sec.bombFuse.set('passa-a-bomba', fuse);

    if (fuse.remaining <= 0) {
      seat.eliminated = true;
      const alive = existing.seats.filter((s) => !s.eliminated);
      if (alive.length === 1) {
        return awardPvpPot(
          ctx,
          room,
          state,
          existing,
          [alive[0]!.playerId],
          `💥 KABUM NA MÃO DE ${player.name.toUpperCase()}! ${alive[0]!.playerName} sobreviveu e ganhou ${existing.pot} 🪙!`,
          playerId,
        );
      }
      const nextHolder =
        nextActiveSeatId(
          existing.seats,
          playerId,
          (s) => !s.eliminated,
          existing.direction ?? 1,
        ) ?? alive[0]!.playerId;
      igniteNextBomb(room, existing, nextHolder);
      const nextName = existing.seats.find((s) => s.playerId === nextHolder)?.playerName ?? '';
      existing.lastActionText = `💥 ${player.name} EXPLODIU! Nova bomba acendeu com ${nextName}!`;
      existing.headline = existing.lastActionText;
      emitExtraState(ctx, room, gameId, state);
      return { ok: true, data: { state } };
    }

    let targetId = playerId;
    const dir = existing.direction ?? 1;
    for (let step = 0; step < skipCount; step++) {
      targetId =
        nextActiveSeatId(existing.seats, targetId, (s) => !s.eliminated && s.playerId !== playerId, dir) ??
        nextActiveSeatId(existing.seats, targetId, (s) => !s.eliminated, dir) ??
        playerId;
    }
    existing.holderId = targetId;
    existing.turnPlayerId = targetId;
    const targetName = existing.seats.find((s) => s.playerId === targetId)?.playerName ?? '';
    existing.lastActionText = `${actionLabel} para ${targetName}!`;
    existing.headline = existing.lastActionText;
    emitExtraState(ctx, room, gameId, state);
    return { ok: true, data: { state } };
  }

  return { ok: false, error: 'Ação PvP desconhecida.' };
}
