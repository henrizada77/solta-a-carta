import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
  PlayingCard,
  RoomState,
  RouletteBetType,
  ServerToClientEvents,
} from '@cassino/shared';

export type TypedIO = Server<ClientToServerEvents, ServerToClientEvents>;

export interface SessionRecord {
  playerId: string;
  sessionToken: string;
  socketId: string | null;
  disconnectedAt: number | null;
}

export interface ServerRoom {
  state: RoomState;
  sessions: Map<string, SessionRecord>; // playerId -> SessionRecord
  tokenToPlayer: Map<string, string>; // sessionToken -> playerId
  socketToPlayer: Map<string, string>; // socketId -> playerId
  pendingBankruptIds: string[];
  lastRuleVoteAt: number;
  lastVaultTickSecond: number;
  internal: {
    blackjackDeck: PlayingCard[];
    blackjackDealerHiddenRevealed: boolean;
    rouletteBlindChoices: Map<number, RouletteBetType>; // bet index -> resolved blind side
    rocketCrashPoint: number | null;
    rocketCrashedAt: number | null;
    rocketLossesSettled: boolean;
    rocketLastBroadcastAt: number;
  };
}

export interface ServerContext {
  io: TypedIO;
  rooms: Map<string, ServerRoom>;
}
