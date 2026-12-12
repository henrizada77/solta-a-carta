import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import type {
  AckResponse,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@cassino/shared';
import {
  forgiveLoan,
  offerRescue,
  repayLoan,
  respondRescue,
  takeHouseLoan,
} from './economy.js';
import {
  blackjackDouble,
  blackjackHit,
  blackjackStand,
  placeBlackjackBet,
} from './games/blackjack.js';
import { dispatchExtraGameAction } from './games/extraDispatcher.js';
import { cashoutRocket, placeRocketBet } from './games/rocket.js';
import { placeRouletteBet } from './games/roulette.js';
import { addJukeboxTrack, handleJukeboxEnded, voteSkipJukebox } from './jukebox.js';
import { startMatchLoops, submitVaultChoice, voteRuleCard } from './matchLoop.js';
import { RoomManager } from './roomManager.js';
import type { ServerContext, ServerRoom } from './types.js';

const PORT = Number(process.env.PORT) || 3001;

const app = express();
app.use(cors());
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

const rooms = new Map<string, ServerRoom>();
const ctx: ServerContext = { io, rooms };
const roomManager = new RoomManager(ctx);

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    status: 'up',
    rooms: rooms.size,
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

// Optional static serving when client/dist is built
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDistDir)) {
  app.use(express.static(clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      next();
      return;
    }
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

function reply<T>(
  socket: { emit: (ev: 'error:toast', payload: { message: string }) => void },
  cb: ((res: AckResponse<T>) => void) | undefined,
  res: AckResponse<T>,
): void {
  if (cb) {
    cb(res);
  } else if (!res.ok) {
    socket.emit('error:toast', { message: res.error });
  }
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload, cb) => {
    reply(socket, cb, roomManager.createRoom(socket, payload));
  });

  socket.on('room:join', (payload, cb) => {
    reply(socket, cb, roomManager.joinRoom(socket, payload));
  });

  socket.on('room:reconnect', (payload, cb) => {
    reply(socket, cb, roomManager.reconnectRoom(socket, payload));
  });

  socket.on('room:update_avatar', ({ avatar }) => {
    roomManager.updateAvatar(socket, avatar);
  });

  socket.on('host:start', (cb) => {
    reply(socket, cb, roomManager.hostStart(socket));
  });

  socket.on('host:reset', (cb) => {
    reply(socket, cb, roomManager.hostReset(socket));
  });

  socket.on('player:move', (transform) => {
    roomManager.movePlayer(socket, transform);
  });

  socket.on('table:sit', ({ tableId, seatIndex }, cb) => {
    reply(socket, cb, roomManager.sitAtTable(socket, tableId, seatIndex));
  });

  socket.on('table:leave', (cb) => {
    reply(socket, cb, roomManager.leaveTable(socket));
  });

  socket.on('emote:send', ({ emoteId }) => {
    roomManager.sendEmote(socket, emoteId);
  });

  socket.on('roulette:bet', ({ type, value, amount }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(
      socket,
      cb,
      placeRouletteBet(ctx, found.room, found.playerId, type, value, amount),
    );
  });

  socket.on('blackjack:bet', ({ amount }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, placeBlackjackBet(ctx, found.room, found.playerId, amount));
  });

  socket.on('blackjack:hit', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, blackjackHit(ctx, found.room, found.playerId));
  });

  socket.on('blackjack:stand', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, blackjackStand(ctx, found.room, found.playerId));
  });

  socket.on('blackjack:double', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, blackjackDouble(ctx, found.room, found.playerId));
  });

  socket.on('rocket:bet', ({ amount }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, placeRocketBet(ctx, found.room, found.playerId, amount));
  });

  socket.on('rocket:cashout', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, cashoutRocket(ctx, found.room, found.playerId));
  });

  socket.on('game:action', ({ gameId, action, amount, data }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(
      socket,
      cb,
      dispatchExtraGameAction(ctx, found.room, found.playerId, gameId, action, amount, data),
    );
  });

  socket.on('vault:choice', ({ choice }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, submitVaultChoice(ctx, found.room, found.playerId, choice));
  });

  socket.on('loan:house', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, takeHouseLoan(ctx, found.room, found.playerId));
  });

  socket.on('loan:repay', ({ loanId, amount }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, repayLoan(ctx, found.room, found.playerId, loanId, amount));
  });

  socket.on('loan:forgive', ({ loanId }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, forgiveLoan(ctx, found.room, found.playerId, loanId));
  });

  socket.on('rescue:offer', ({ debtorId, amount, clause }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(
      socket,
      cb,
      offerRescue(ctx, found.room, found.playerId, debtorId, amount, clause),
    );
  });

  socket.on('rescue:respond', ({ offerId, accept }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(
      socket,
      cb,
      respondRescue(ctx, found.room, found.playerId, offerId, accept),
    );
  });

  socket.on('rule:vote', ({ accept }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, voteRuleCard(ctx, found.room, found.playerId, accept));
  });

  socket.on('jukebox:add', async ({ urlOrId, title }, cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    const res = await addJukeboxTrack(ctx, found.room, found.playerId, urlOrId, title);
    reply(socket, cb, res);
  });

  socket.on('jukebox:skip', (cb) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) {
      reply(socket, cb, { ok: false, error: 'Você não está em uma sala.' });
      return;
    }
    reply(socket, cb, voteSkipJukebox(ctx, found.room, found.playerId));
  });

  socket.on('jukebox:ended', ({ trackId }) => {
    const found = roomManager.getRoomBySocket(socket.id);
    if (!found) return;
    handleJukeboxEnded(ctx, found.room, trackId);
  });

  socket.on('social:toast_drink', ({ targetPlayerId }, cb) => {
    reply(socket, cb, roomManager.toastDrink(socket, targetPlayerId));
  });

  socket.on('duel:challenge', ({ targetPlayerId, gameId, bet }, cb) => {
    reply(socket, cb, roomManager.challengeDuel(socket, targetPlayerId, gameId, bet));
  });

  socket.on('duel:respond', ({ challengeId, accept }, cb) => {
    reply(socket, cb, roomManager.respondDuel(socket, challengeId, accept));
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket);
  });
});

const stopLoops = startMatchLoops(ctx, (now) => roomManager.cleanupExpiredSessions(now));

httpServer.listen(PORT, () => {
  console.log(`[Solta a Carta!] Server running on http://localhost:${PORT}`);
});

function shutdown(): void {
  stopLoops();
  io.close();
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
