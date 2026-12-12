import crypto from 'node:crypto';
import {
  BROKE_HAT_THRESHOLD,
  DONO_LINES,
  TABLE_POSITIONS,
  type AckResponse,
  type DonoEventKey,
  type FeedEntry,
  type FeedEntryKind,
  type MvpTableId,
  type PlayerState,
  type PlayerTitle,
  type RoomState,
} from '@cassino/shared';
import type { ServerContext, ServerRoom } from './types.js';
import { progressContract } from './contracts.js';

export function makeId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]!;
}

export function sanitizePlayerName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 18);
  return cleaned.length >= 2 ? cleaned : 'Jogador';
}

export function recomputeNetWorth(player: PlayerState): void {
  player.netWorth = player.chips - player.rebirthDebt;
  player.hasBrokeHat = player.chips < BROKE_HAT_THRESHOLD;
}

export function updatePlayerTitle(room: ServerRoom, player: PlayerState): void {
  const hasDefaulted = room.state.loans.some(
    (l) => l.debtorId === player.id && l.status === 'defaulted',
  );
  player.isCaloteiro = hasDefaulted;

  let nextTitle: PlayerTitle = 'Novato(a) do Boteco';
  if (hasDefaulted) {
    nextTitle = 'Caloteiro(a) Oficial';
  } else if (player.stats.bankruptcies > 0 && player.chips < BROKE_HAT_THRESHOLD) {
    nextTitle = 'Falido(a) Famoso(a)';
  } else if (player.stats.allInStreak >= 5) {
    nextTitle = 'Fanático(a) do All-in';
  } else if (player.stats.vaultWins >= 2) {
    nextTitle = 'Caçador(a) de Cofre';
  } else if (player.stats.lossStreak >= 3) {
    nextTitle = 'Mão Fria';
  } else if (player.stats.bankruptcies > 0) {
    nextTitle = 'Falido(a) Famoso(a)';
  }

  player.title = nextTitle;
}

export function pushFeed(
  ctx: ServerContext,
  room: ServerRoom,
  kind: FeedEntryKind,
  text: string,
  extra?: { actorId?: string; actorName?: string; amount?: number },
): FeedEntry {
  const entry: FeedEntry = {
    id: makeId('feed'),
    timestamp: Date.now(),
    kind,
    text,
    ...extra,
  };
  room.state.feed.push(entry);
  if (room.state.feed.length > 40) {
    room.state.feed.splice(0, room.state.feed.length - 40);
  }
  ctx.io.to(room.state.code).emit('feed:entry', entry);
  return entry;
}

export function speakDono(
  ctx: ServerContext,
  room: ServerRoom,
  event: DonoEventKey,
  customText?: string,
): void {
  const text = customText ?? pickRandom(DONO_LINES[event]);
  const now = Date.now();

  if (event === 'calote' || event === 'turtleTax') {
    room.state.donoMood = 'bravo';
  } else if (event === 'win' || event === 'hotTable' || event === 'vaultStart') {
    room.state.donoMood = 'animado';
  } else if (event === 'allin' || event === 'rescue') {
    room.state.donoMood = 'zoeiro';
  }

  room.state.donoMessage = {
    text,
    event,
    timestamp: now,
  };

  ctx.io.to(room.state.code).emit('dono:speak', {
    text,
    event,
    mood: room.state.donoMood,
    timestamp: now,
  });
}

export function sanitizePublicRoomState(room: ServerRoom): RoomState {
  const state = room.state;
  const rocket = state.tables.rocket;
  const publicRocket =
    rocket.phase === 'flying' ? { ...rocket, crashPoint: null } : rocket;

  return {
    ...state,
    tables: {
      ...state.tables,
      rocket: publicRocket,
    },
  };
}

export function broadcastRoomState(ctx: ServerContext, room: ServerRoom): void {
  ctx.io.to(room.state.code).emit('room:state', sanitizePublicRoomState(room));
}

export function emitAllIn(
  ctx: ServerContext,
  room: ServerRoom,
  player: PlayerState,
  tableId: MvpTableId,
  amount: number,
): void {
  ctx.io.to(room.state.code).emit('player:allin', {
    playerId: player.id,
    playerName: player.name,
    tableId,
    amount,
  });
  speakDono(ctx, room, 'allin');
  pushFeed(ctx, room, 'allin', `${player.name} mandou ALL-IN de ${amount} 🪙 na mesa ${tableId}!`, {
    actorId: player.id,
    actorName: player.name,
    amount,
  });
}

export function hasActiveTableBets(room: ServerRoom, playerId: string): boolean {
  const { roulette, blackjack, rocket } = room.state.tables;
  if (
    (roulette.phase === 'betting' || roulette.phase === 'spinning') &&
    roulette.bets.some((b) => b.playerId === playerId)
  ) {
    return true;
  }
  if (
    (blackjack.phase === 'betting' ||
      blackjack.phase === 'player_turns' ||
      blackjack.phase === 'dealer_turn') &&
    Boolean(blackjack.hands[playerId])
  ) {
    return true;
  }
  if (
    (rocket.phase === 'betting' || rocket.phase === 'flying') &&
    rocket.bets[playerId] &&
    rocket.bets[playerId].cashedOutAt === null
  ) {
    return true;
  }
  for (const eg of Object.values(room.state.extraGames)) {
    if (eg.activePlayers[playerId]) {
      return true;
    }
  }
  return false;
}

export function seatPlayerAtTable(
  ctx: ServerContext,
  room: ServerRoom,
  player: PlayerState,
  tableId: MvpTableId,
  requestedSeatIndex?: number,
): AckResponse {
  const tableDef = TABLE_POSITIONS[tableId];
  const seats = tableDef.seats ?? [];
  if (seats.length === 0) {
    return { ok: false, error: 'Mesa sem assentos disponíveis.' };
  }

  if (player.seatedTable === tableId && player.seatIndex !== null) {
    if (requestedSeatIndex === undefined || requestedSeatIndex === player.seatIndex) {
      return { ok: true };
    }
  }

  const occupied = new Set<number>();
  for (const other of Object.values(room.state.players)) {
    if (other.id !== player.id && other.seatedTable === tableId && other.seatIndex !== null) {
      occupied.add(other.seatIndex);
    }
  }

  let targetSeat: number | null = null;
  if (
    requestedSeatIndex !== undefined &&
    requestedSeatIndex >= 0 &&
    requestedSeatIndex < seats.length &&
    !occupied.has(requestedSeatIndex)
  ) {
    targetSeat = requestedSeatIndex;
  } else {
    for (let i = 0; i < seats.length; i++) {
      if (!occupied.has(i)) {
        targetSeat = i;
        break;
      }
    }
  }

  if (targetSeat === null) {
    return { ok: false, error: 'Todos os assentos desta mesa estão ocupados!' };
  }

  const seatPos = seats[targetSeat]!;
  player.seatedTable = tableId;
  player.seatIndex = targetSeat;
  player.transform = {
    x: seatPos.x,
    z: seatPos.z,
    rotY: seatPos.rotY,
    anim: 'sit',
  };

  if (!player.stats.tablesVisited.includes(tableId)) {
    player.stats.tablesVisited.push(tableId);
  }
  progressContract(ctx, room, player.id, 'visit_5_games', 0, player.stats.tablesVisited.length);

  ctx.io.to(room.state.code).emit('player:moved', {
    playerId: player.id,
    transform: player.transform,
  });
  broadcastRoomState(ctx, room);
  return { ok: true };
}

export function ensureSeatedForBet(
  ctx: ServerContext,
  room: ServerRoom,
  player: PlayerState,
  tableId: MvpTableId,
): AckResponse {
  if (player.seatedTable === tableId) return { ok: true };
  if (player.seatedTable !== null) {
    return { ok: false, error: 'Saia da outra mesa antes de apostar aqui!' };
  }
  return seatPlayerAtTable(ctx, room, player, tableId);
}
