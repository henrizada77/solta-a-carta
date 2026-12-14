import crypto from 'node:crypto';
import type { Socket } from 'socket.io';
import {
  DEFAULT_AVATAR,
  DEFAULT_MATCH_SECONDS,
  DEFAULT_VAULT_ROUNDS,
  DUEL_GAMES,
  EMOTES,
  EMOTE_COOLDOWN_MS,
  FAST_MATCH_SECONDS,
  HALL_BOUNDS,
  MAX_PLAYERS_PER_ROOM,
  RECONNECT_GRACE_MS,
  SPAWN_POINTS,
  STARTING_CHIPS,
  type AckResponse,
  type AvatarConfig,
  type ClientToServerEvents,
  type DuelChallenge,
  type DuelGameId,
  type MvpTableId,
  type PlayerState,
  type PlayerStats,
  type PlayerTransform,
  type RoomConfig,
  type RoomSessionPayload,
  type RoomState,
  type ServerToClientEvents,
} from '@cassino/shared';
import {
  buildShuffledShoe,
  createInitialBlackjackState,
} from './games/blackjack.js';
import { createInitialExtraGamesState } from './games/extraGameUtils.js';
import { handlePvpPlayerLeft, syncPvpPrivateForPlayer } from './games/pvpTables.js';
import { handleSinucaPlayerLeft } from './games/slotsAndBar.js';
import { createInitialRocketState } from './games/rocket.js';
import { createInitialRouletteState } from './games/roulette.js';
import { createInitialJukeboxState } from './jukebox.js';
import {
  assignContractToPlayer,
  clearRoomContracts,
  emitContractToSocket,
  progressContract,
} from './contracts.js';
import {
  broadcastRoomState,
  clamp,
  makeId,
  pushFeed,
  recomputeNetWorth,
  sanitizePlayerName,
  sanitizePublicRoomState,
  seatPlayerAtTable,
  speakDono,
} from './helpers.js';
import { startMatchTimers } from './matchLoop.js';
import type { ServerContext, ServerRoom } from './types.js';

type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, ServerRoom>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]!;
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').slice(0, 5).toUpperCase();
}

function createDefaultStats(): PlayerStats {
  return {
    allInWins: 0,
    allInStreak: 0,
    totalLost: 0,
    totalWon: 0,
    lossStreak: 0,
    tablesVisited: [],
    vaultWins: 0,
    roundsBet: 0,
    roundsWithoutBet: 0,
    bankruptcies: 0,
  };
}

function clampScale(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? val : fallback;
  return Number(clamp(n, min, max).toFixed(3));
}

function sanitizeAvatar(avatar?: Partial<AvatarConfig>): AvatarConfig {
  return {
    bodySize: avatar?.bodySize ?? DEFAULT_AVATAR.bodySize,
    color: avatar?.color ?? DEFAULT_AVATAR.color,
    secondaryColor: avatar?.secondaryColor ?? DEFAULT_AVATAR.secondaryColor,
    skinTone: avatar?.skinTone ?? DEFAULT_AVATAR.skinTone,
    hairColor: avatar?.hairColor ?? DEFAULT_AVATAR.hairColor,
    eyeColor: avatar?.eyeColor ?? DEFAULT_AVATAR.eyeColor,
    eyeStyle: avatar?.eyeStyle ?? DEFAULT_AVATAR.eyeStyle,
    eyebrowStyle: avatar?.eyebrowStyle ?? DEFAULT_AVATAR.eyebrowStyle,
    mouthStyle: avatar?.mouthStyle ?? DEFAULT_AVATAR.mouthStyle,
    beardStyle: avatar?.beardStyle ?? DEFAULT_AVATAR.beardStyle,
    cheekStyle: avatar?.cheekStyle ?? DEFAULT_AVATAR.cheekStyle,
    materialFinish: avatar?.materialFinish ?? DEFAULT_AVATAR.materialFinish,
    heightScale: clampScale(avatar?.heightScale, 0.85, 1.18, DEFAULT_AVATAR.heightScale ?? 1),
    buildScale: clampScale(avatar?.buildScale, 0.82, 1.22, DEFAULT_AVATAR.buildScale ?? 1),
    headScale: clampScale(avatar?.headScale, 0.85, 1.22, DEFAULT_AVATAR.headScale ?? 1),
    equipped: { ...(avatar?.equipped ?? {}) },
  };
}

function createPlayerState(
  id: string,
  name: string,
  isHost: boolean,
  avatar: AvatarConfig,
  chips: number,
  spawnIndex: number,
): PlayerState {
  const spawn = SPAWN_POINTS[spawnIndex % SPAWN_POINTS.length]!;
  const player: PlayerState = {
    id,
    name: sanitizePlayerName(name),
    isHost,
    connected: true,
    avatar: sanitizeAvatar(avatar),
    chips,
    rebirthDebt: 0,
    netWorth: chips,
    zoeiraStars: 0,
    title: 'Novato(a) do Boteco',
    isCaloteiro: false,
    hasBrokeHat: false,
    houseLoanUsed: false,
    transform: {
      x: spawn.x,
      z: spawn.z,
      rotY: spawn.rotY,
      anim: 'idle',
    },
    seatedTable: null,
    seatIndex: null,
    lastEmoteAt: 0,
    activeEmote: null,
    stats: createDefaultStats(),
  };
  recomputeNetWorth(player);
  return player;
}

function createRoomState(code: string, configInput?: Partial<RoomConfig>): RoomState {
  const mode = configInput?.mode === 'fast' ? 'fast' : 'standard';
  const durationSeconds =
    configInput?.durationSeconds && configInput.durationSeconds >= 120
      ? Math.min(1800, Math.trunc(configInput.durationSeconds))
      : mode === 'fast'
        ? FAST_MATCH_SECONDS
        : DEFAULT_MATCH_SECONDS;
  const maxVaultRounds =
    configInput?.maxVaultRounds && configInput.maxVaultRounds >= 2
      ? Math.min(20, Math.trunc(configInput.maxVaultRounds))
      : DEFAULT_VAULT_ROUNDS;

  return {
    code,
    phase: 'lobby',
    config: {
      mode,
      durationSeconds,
      maxVaultRounds,
    },
    startedAt: null,
    endsAt: null,
    timeRemainingSeconds: durationSeconds,
    act: 1,
    vaultChips: 0,
    vaultRound: 0,
    nextVaultAt: null,
    hotTable: null,
    hotTableEndsAt: null,
    donoMood: 'animado',
    donoMessage: {
      text: 'BEM-VINDOS AO SOLTA A CARTA! CHAMA A GALERA PRO SALÃO!',
      event: 'idle',
      timestamp: Date.now(),
    },
    players: {},
    loans: [],
    activeRescue: null,
    activeRuleCard: null,
    pendingRuleVote: null,
    vaultEvent: null,
    tables: {
      roulette: createInitialRouletteState(),
      blackjack: createInitialBlackjackState(),
      rocket: createInitialRocketState(),
    },
    extraGames: createInitialExtraGamesState(),
    jukebox: createInitialJukeboxState(),
    pendingDuels: [],
    activeDuel: null,
    feed: [],
    podium: null,
    trophies: null,
  };
}

export class RoomManager {
  private readonly socketRoomMap = new Map<string, string>();

  constructor(private readonly ctx: ServerContext) {}

  getRoomBySocket(socketId: string): { room: ServerRoom; playerId: string } | null {
    const code = this.socketRoomMap.get(socketId);
    if (!code) return null;
    const room = this.ctx.rooms.get(code);
    if (!room) return null;
    const playerId = room.socketToPlayer.get(socketId);
    if (!playerId) return null;
    return { room, playerId };
  }

  private detachSocketFromCurrentRoom(socket: TypedSocket): void {
    const prev = this.getRoomBySocket(socket.id);
    if (!prev) return;
    const { room, playerId } = prev;
    socket.leave(room.state.code);
    this.socketRoomMap.delete(socket.id);
    room.socketToPlayer.delete(socket.id);
    const session = room.sessions.get(playerId);
    if (session && session.socketId === socket.id) {
      session.socketId = null;
      session.disconnectedAt = Date.now();
    }
    const p = room.state.players[playerId];
    if (p) {
      p.connected = false;
      broadcastRoomState(this.ctx, room);
    }
  }

  createRoom(
    socket: TypedSocket,
    payload: { playerName: string; avatar: AvatarConfig; config?: Partial<RoomConfig> },
  ): AckResponse<RoomSessionPayload> {
    this.detachSocketFromCurrentRoom(socket);

    const code = generateRoomCode(this.ctx.rooms);
    const state = createRoomState(code, payload.config);

    const room: ServerRoom = {
      state,
      sessions: new Map(),
      tokenToPlayer: new Map(),
      socketToPlayer: new Map(),
      pendingBankruptIds: [],
      lastRuleVoteAt: Date.now(),
      lastVaultTickSecond: 0,
      internal: {
        blackjackDeck: buildShuffledShoe(4),
        blackjackDealerHiddenRevealed: false,
        rouletteBlindChoices: new Map(),
        rocketCrashPoint: null,
        rocketCrashedAt: null,
        rocketLossesSettled: false,
        rocketLastBroadcastAt: 0,
      },
    };

    const playerId = makeId('p');
    const sessionToken = crypto.randomBytes(16).toString('hex');
    const player = createPlayerState(
      playerId,
      payload.playerName,
      true,
      payload.avatar,
      STARTING_CHIPS,
      0,
    );

    room.state.players[playerId] = player;
    room.sessions.set(playerId, {
      playerId,
      sessionToken,
      socketId: socket.id,
      disconnectedAt: null,
    });
    room.tokenToPlayer.set(sessionToken, playerId);
    room.socketToPlayer.set(socket.id, playerId);

    this.ctx.rooms.set(code, room);
    this.socketRoomMap.set(socket.id, code);
    socket.join(code);

    pushFeed(this.ctx, room, 'system', `${player.name} abriu a sala ${code}!`);
    socket.emit('room:state', sanitizePublicRoomState(room));

    return {
      ok: true,
      data: { roomCode: code, playerId, sessionToken },
    };
  }

  joinRoom(
    socket: TypedSocket,
    payload: { roomCode: string; playerName: string; avatar: AvatarConfig },
  ): AckResponse<RoomSessionPayload> {
    const code = payload.roomCode.trim().toUpperCase();
    const room = this.ctx.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Sala "${code}" não encontrada.` };
    }

    if (room.state.phase === 'finished') {
      return { ok: false, error: 'Esta partida já terminou.' };
    }

    const activeCount = Object.keys(room.state.players).length;
    if (activeCount >= MAX_PLAYERS_PER_ROOM) {
      return { ok: false, error: `Sala cheia (máximo ${MAX_PLAYERS_PER_ROOM} jogadores).` };
    }

    this.detachSocketFromCurrentRoom(socket);

    let startChips = STARTING_CHIPS;
    if (room.state.phase === 'playing' || room.state.phase === 'vault_event') {
      const chipValues = Object.values(room.state.players).map((p) => p.chips);
      const lowest = chipValues.length > 0 ? Math.min(...chipValues) : STARTING_CHIPS;
      startChips = Math.max(500, lowest);
    }

    const playerId = makeId('p');
    const sessionToken = crypto.randomBytes(16).toString('hex');
    const player = createPlayerState(
      playerId,
      payload.playerName,
      false,
      payload.avatar,
      startChips,
      activeCount,
    );

    room.state.players[playerId] = player;
    room.sessions.set(playerId, {
      playerId,
      sessionToken,
      socketId: socket.id,
      disconnectedAt: null,
    });
    room.tokenToPlayer.set(sessionToken, playerId);
    room.socketToPlayer.set(socket.id, playerId);
    this.socketRoomMap.set(socket.id, code);
    socket.join(code);

    if (room.state.phase === 'playing' || room.state.phase === 'vault_event') {
      assignContractToPlayer(this.ctx, room, playerId);
    }

    pushFeed(this.ctx, room, 'system', `${player.name} entrou no Boteco Neon!`);
    broadcastRoomState(this.ctx, room);

    return {
      ok: true,
      data: { roomCode: code, playerId, sessionToken },
    };
  }

  reconnectRoom(
    socket: TypedSocket,
    payload: { roomCode: string; sessionToken: string },
  ): AckResponse<RoomSessionPayload> {
    const code = payload.roomCode.trim().toUpperCase();
    const room = this.ctx.rooms.get(code);
    if (!room) {
      return { ok: false, error: 'Sala expirada ou inexistente.' };
    }

    const playerId = room.tokenToPlayer.get(payload.sessionToken);
    if (!playerId) {
      return { ok: false, error: 'Sessão de reconexão inválida.' };
    }

    const session = room.sessions.get(playerId);
    const player = room.state.players[playerId];
    if (!session || !player) {
      return { ok: false, error: 'Jogador não encontrado nesta sala.' };
    }

    const now = Date.now();
    if (session.disconnectedAt !== null && now - session.disconnectedAt > RECONNECT_GRACE_MS) {
      return { ok: false, error: 'Tempo de reconexão expirado.' };
    }

    if (session.socketId && session.socketId !== socket.id) {
      room.socketToPlayer.delete(session.socketId);
      this.socketRoomMap.delete(session.socketId);
    }

    session.socketId = socket.id;
    session.disconnectedAt = null;
    player.connected = true;

    room.socketToPlayer.set(socket.id, playerId);
    this.socketRoomMap.set(socket.id, code);
    socket.join(code);

    pushFeed(this.ctx, room, 'system', `${player.name} reconectou na sala!`);
    broadcastRoomState(this.ctx, room);
    emitContractToSocket(this.ctx, room, playerId);
    syncPvpPrivateForPlayer(this.ctx, room, playerId);

    return {
      ok: true,
      data: { roomCode: code, playerId, sessionToken: session.sessionToken },
    };
  }

  updateAvatar(socket: TypedSocket, avatar: AvatarConfig): void {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return;
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player) return;

    player.avatar = sanitizeAvatar(avatar);
    broadcastRoomState(this.ctx, room);
  }

  hostStart(socket: TypedSocket): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player?.isHost) {
      return { ok: false, error: 'Apenas o anfitrião pode iniciar a partida.' };
    }
    if (room.state.phase !== 'lobby') {
      return { ok: false, error: 'A partida já foi iniciada.' };
    }

    startMatchTimers(this.ctx, room, Date.now());
    return { ok: true };
  }

  hostReset(socket: TypedSocket): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player?.isHost) {
      return { ok: false, error: 'Apenas o anfitrião pode reiniciar a sala.' };
    }

    const s = room.state;
    s.phase = 'lobby';
    s.startedAt = null;
    s.endsAt = null;
    s.timeRemainingSeconds = s.config.durationSeconds;
    s.act = 1;
    s.vaultChips = 0;
    s.vaultRound = 0;
    s.nextVaultAt = null;
    s.hotTable = null;
    s.hotTableEndsAt = null;
    s.loans = [];
    s.activeRescue = null;
    s.activeRuleCard = null;
    s.pendingRuleVote = null;
    s.vaultEvent = null;
    s.pendingDuels = [];
    s.activeDuel = null;
    s.podium = null;
    s.trophies = null;
    clearRoomContracts(room);
    s.tables = {
      roulette: createInitialRouletteState(),
      blackjack: createInitialBlackjackState(),
      rocket: createInitialRocketState(),
    };
    s.extraGames = createInitialExtraGamesState();
    room.pendingBankruptIds = [];
    room.internal.blackjackDeck = buildShuffledShoe(4);
    room.internal.rouletteBlindChoices.clear();
    room.internal.rocketCrashPoint = null;
    room.internal.rocketCrashedAt = null;
    room.internal.rocketLossesSettled = false;

    let idx = 0;
    for (const p of Object.values(s.players)) {
      const spawn = SPAWN_POINTS[idx % SPAWN_POINTS.length]!;
      idx += 1;
      p.chips = STARTING_CHIPS;
      p.rebirthDebt = 0;
      p.houseLoanUsed = false;
      p.isCaloteiro = false;
      p.hasBrokeHat = false;
      p.title = 'Novato(a) do Boteco';
      p.seatedTable = null;
      p.seatIndex = null;
      p.activeEmote = null;
      p.stats = createDefaultStats();
      p.transform = { x: spawn.x, z: spawn.z, rotY: spawn.rotY, anim: 'idle' };
      recomputeNetWorth(p);
    }

    pushFeed(this.ctx, room, 'system', 'Sala reiniciada pelo anfitrião! Nova rodada pronta.');
    broadcastRoomState(this.ctx, room);
    return { ok: true };
  }

  movePlayer(socket: TypedSocket, transform: PlayerTransform): void {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return;
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player || player.seatedTable !== null) return;

    const clamped: PlayerTransform = {
      x: clamp(Number(transform.x) || 0, HALL_BOUNDS.minX, HALL_BOUNDS.maxX),
      z: clamp(Number(transform.z) || 0, HALL_BOUNDS.minZ, HALL_BOUNDS.maxZ),
      rotY: Number(transform.rotY) || 0,
      anim: transform.anim === 'walk' ? 'walk' : 'idle',
    };
    player.transform = clamped;

    socket.to(room.state.code).emit('player:moved', {
      playerId,
      transform: clamped,
    });
  }

  sitAtTable(socket: TypedSocket, tableId: MvpTableId, seatIndex?: number): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player) return { ok: false, error: 'Jogador não encontrado.' };

    return seatPlayerAtTable(this.ctx, room, player, tableId, seatIndex);
  }

  leaveTable(socket: TypedSocket): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player) return { ok: false, error: 'Jogador não encontrado.' };

    if (player.seatedTable === null) {
      return { ok: true };
    }

    if (player.seatedTable === 'sinuca-boteco') {
      handleSinucaPlayerLeft(this.ctx, room, playerId);
    } else if (
      player.seatedTable === 'poquer-galpao' ||
      player.seatedTable === 'dado-mentiroso' ||
      player.seatedTable === 'passa-a-bomba' ||
      player.seatedTable === 'cartas-mentiroso' ||
      player.seatedTable === 'domino-boteco'
    ) {
      handlePvpPlayerLeft(this.ctx, room, player.seatedTable, playerId);
    }

    player.seatedTable = null;
    player.seatIndex = null;
    player.transform = {
      ...player.transform,
      anim: 'idle',
    };

    this.ctx.io.to(room.state.code).emit('player:moved', {
      playerId,
      transform: player.transform,
    });
    broadcastRoomState(this.ctx, room);
    return { ok: true };
  }

  sendEmote(socket: TypedSocket, emoteId: string): void {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return;
    const { room, playerId } = found;
    const player = room.state.players[playerId];
    if (!player) return;

    const isSpecialDance = emoteId === 'danca-boteco';
    const isSpecialToast = emoteId === 'brinde-bandido';
    const emote = EMOTES.find((e) => e.id === emoteId);
    if (!emote && !isSpecialDance && !isSpecialToast) return;

    const now = Date.now();
    if (!isSpecialDance && now - player.lastEmoteAt < EMOTE_COOLDOWN_MS) {
      socket.emit('error:toast', { message: 'Aguarde o cooldown do emote (5s).' });
      return;
    }

    player.lastEmoteAt = now;
    const expiresAt = now + (isSpecialDance ? 8000 : 3500);
    player.activeEmote = { emoteId, expiresAt };

    this.ctx.io.to(room.state.code).emit('emote:play', {
      playerId,
      playerName: player.name,
      emoteId,
      expiresAt,
    });

    if (isSpecialDance) {
      progressContract(this.ctx, room, playerId, 'dance_floor', 1);
    } else if (emote?.id === 'fala-dono') {
      speakDono(
        this.ctx,
        room,
        'allin',
        `${player.name} pediu a palavra: "${emote.line}" — SOLTA A CARTA!`,
      );
    }

    broadcastRoomState(this.ctx, room);
  }

  toastDrink(socket: TypedSocket, targetPlayerId: string): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const me = room.state.players[playerId];
    const target = room.state.players[targetPlayerId];
    if (!me || !target || targetPlayerId === playerId) {
      return { ok: false, error: 'Jogador alvo inválido para brindar.' };
    }

    const now = Date.now();
    const expiresAt = now + 3500;
    me.activeEmote = { emoteId: 'brinde-bandido', expiresAt };
    target.activeEmote = { emoteId: 'brinde-bandido', expiresAt };

    for (const p of [me, target]) {
      this.ctx.io.to(room.state.code).emit('emote:play', {
        playerId: p.id,
        playerName: p.name,
        emoteId: 'brinde-bandido',
        expiresAt,
      });
    }

    this.ctx.io.to(room.state.code).emit('social:toast_play', {
      fromId: me.id,
      fromName: me.name,
      toId: target.id,
      toName: target.name,
    });

    progressContract(this.ctx, room, me.id, 'toast_twice', 1);
    progressContract(this.ctx, room, target.id, 'toast_twice', 1);

    pushFeed(
      this.ctx,
      room,
      'system',
      `🥃 ${me.name} e ${target.name} brindaram dois dedos de Água de Bandido!`,
      { actorId: me.id, actorName: me.name },
    );
    broadcastRoomState(this.ctx, room);
    return { ok: true };
  }

  challengeDuel(
    socket: TypedSocket,
    targetPlayerId: string,
    gameId: DuelGameId,
    bet: number,
  ): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    if (room.state.phase !== 'playing') {
      return { ok: false, error: 'O X1 só pode ser desafiado com a partida em andamento.' };
    }

    const me = room.state.players[playerId];
    const target = room.state.players[targetPlayerId];
    if (!me || !target || targetPlayerId === playerId) {
      return { ok: false, error: 'Escolha um amigo válido para o X1.' };
    }
    if (!DUEL_GAMES.some((g) => g.id === gameId)) {
      return { ok: false, error: 'Modalidade de X1 inválida.' };
    }

    const cleanBet = Math.round(clamp(Number(bet) || 50, 50, 500));
    if (me.chips < cleanBet) {
      return { ok: false, error: 'Você não tem fichas suficientes para apostar nesse X1.' };
    }
    if (target.chips < cleanBet) {
      return { ok: false, error: `${target.name} não tem ${cleanBet} 🪙 para cobrir o desafio!` };
    }

    const now = Date.now();
    room.state.pendingDuels = room.state.pendingDuels.filter(
      (d) => d.expiresAt > now && !(d.fromId === me.id && d.toId === target.id),
    );

    const gameLabel = DUEL_GAMES.find((g) => g.id === gameId)?.label ?? gameId;
    const challenge: DuelChallenge = {
      id: makeId('duel'),
      fromId: me.id,
      fromName: me.name,
      toId: target.id,
      toName: target.name,
      gameId,
      bet: cleanBet,
      expiresAt: now + 20_000,
    };
    room.state.pendingDuels.push(challenge);

    pushFeed(
      this.ctx,
      room,
      'allin',
      `⚔️ ${me.name} desafiou ${target.name} pro X1 em ${gameLabel} valendo +${cleanBet} 🪙!`,
      { actorId: me.id, actorName: me.name, amount: cleanBet },
    );
    broadcastRoomState(this.ctx, room);
    return { ok: true };
  }

  respondDuel(socket: TypedSocket, challengeId: string, accept: boolean): AckResponse {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return { ok: false, error: 'Você não está em uma sala.' };
    const { room, playerId } = found;
    const me = room.state.players[playerId];
    if (!me) return { ok: false, error: 'Jogador não encontrado.' };

    const idx = room.state.pendingDuels.findIndex(
      (d) => d.id === challengeId && d.toId === playerId,
    );
    if (idx === -1) {
      return { ok: false, error: 'Desafio X1 expirado ou não encontrado.' };
    }
    const ch = room.state.pendingDuels[idx]!;
    room.state.pendingDuels.splice(idx, 1);

    if (!accept) {
      pushFeed(this.ctx, room, 'system', `🏃 ${me.name} correu do X1 contra ${ch.fromName}!`);
      broadcastRoomState(this.ctx, room);
      return { ok: true };
    }

    const challenger = room.state.players[ch.fromId];
    if (!challenger) {
      broadcastRoomState(this.ctx, room);
      return { ok: false, error: 'Desafiante saiu da sala.' };
    }
    if (challenger.chips < ch.bet || me.chips < ch.bet) {
      broadcastRoomState(this.ctx, room);
      return { ok: false, error: 'Um dos jogadores não tem mais fichas suficientes para o X1.' };
    }

    const activeDuel = {
      id: ch.id,
      gameId: ch.gameId,
      bet: ch.bet,
      challengerId: challenger.id,
      challengerName: challenger.name,
      opponentId: me.id,
      opponentName: me.name,
      startedAt: Date.now(),
    };
    room.state.activeDuel = activeDuel;

    seatPlayerAtTable(this.ctx, room, challenger, ch.gameId);
    seatPlayerAtTable(this.ctx, room, me, ch.gameId);

    this.ctx.io.to(room.state.code).emit('duel:started', { duel: activeDuel });
    speakDono(
      this.ctx,
      room,
      'allin',
      `X1 FECHADO! ${challenger.name} vs ${me.name} VALENDO +${ch.bet} 🪙 BÔNUS!`,
    );
    pushFeed(
      this.ctx,
      room,
      'allin',
      `⚔️ X1 FECHADO! ${challenger.name} vs ${me.name} valendo +${ch.bet} 🪙 bônus!`,
      { actorId: me.id, actorName: me.name, amount: ch.bet },
    );
    broadcastRoomState(this.ctx, room);
    return { ok: true };
  }

  handleDisconnect(socket: TypedSocket): void {
    const found = this.getRoomBySocket(socket.id);
    if (!found) return;
    const { room, playerId } = found;

    this.socketRoomMap.delete(socket.id);
    room.socketToPlayer.delete(socket.id);

    const session = room.sessions.get(playerId);
    if (session && session.socketId === socket.id) {
      session.socketId = null;
      session.disconnectedAt = Date.now();
    }

    const player = room.state.players[playerId];
    if (player) {
      player.connected = false;
      pushFeed(this.ctx, room, 'system', `${player.name} perdeu a conexão (2 min para voltar).`);
      broadcastRoomState(this.ctx, room);
    }
  }

  cleanupExpiredSessions(now: number): void {
    for (const [code, room] of this.ctx.rooms.entries()) {
      let changed = false;

      for (const [playerId, session] of room.sessions.entries()) {
        if (session.disconnectedAt !== null && now - session.disconnectedAt > RECONNECT_GRACE_MS) {
          const player = room.state.players[playerId];
          const wasHost = Boolean(player?.isHost);
          const playerName = player?.name ?? 'Jogador';

          room.sessions.delete(playerId);
          room.tokenToPlayer.delete(session.sessionToken);
          delete room.state.players[playerId];
          for (const eg of Object.values(room.state.extraGames)) {
            delete eg.activePlayers[playerId];
          }
          changed = true;

          pushFeed(this.ctx, room, 'system', `${playerName} saiu da sala (tempo esgotado).`);

          if (wasHost) {
            const nextHost = Object.values(room.state.players).find((p) => p.connected);
            if (nextHost) {
              nextHost.isHost = true;
              pushFeed(this.ctx, room, 'system', `${nextHost.name} agora é o anfitrião da sala.`);
            }
          }
        }
      }

      if (Object.keys(room.state.players).length === 0) {
        this.ctx.rooms.delete(code);
        continue;
      }

      if (changed) {
        broadcastRoomState(this.ctx, room);
      }
    }
  }
}
