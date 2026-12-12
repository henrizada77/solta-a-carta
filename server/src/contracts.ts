import {
  SECRET_CONTRACTS,
  type SecretContractId,
  type SecretContractState,
} from '@cassino/shared';
import type { ServerContext, ServerRoom } from './types.js';

const contractsByRoom = new WeakMap<ServerRoom, Map<string, SecretContractState>>();

function getRoomContractMap(room: ServerRoom): Map<string, SecretContractState> {
  let map = contractsByRoom.get(room);
  if (!map) {
    map = new Map<string, SecretContractState>();
    contractsByRoom.set(room, map);
  }
  return map;
}

function makeContractState(defIdx: number): SecretContractState {
  const def = SECRET_CONTRACTS[defIdx % SECRET_CONTRACTS.length]!;
  return {
    ...def,
    progress: 0,
    completed: false,
  };
}

export function getPlayerContract(
  room: ServerRoom,
  playerId: string,
): SecretContractState | null {
  return getRoomContractMap(room).get(playerId) ?? null;
}

export function emitContractToSocket(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  const session = room.sessions.get(playerId);
  if (!session?.socketId) return;
  const contract = getPlayerContract(room, playerId);
  ctx.io.to(session.socketId).emit('contract:update', contract);
}

export function assignContractsForRoom(ctx: ServerContext, room: ServerRoom): void {
  const map = new Map<string, SecretContractState>();
  contractsByRoom.set(room, map);

  const indices = SECRET_CONTRACTS.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = tmp;
  }

  const players = Object.values(room.state.players);
  players.forEach((p, idx) => {
    const state = makeContractState(indices[idx % indices.length]!);
    map.set(p.id, state);
    emitContractToSocket(ctx, room, p.id);
  });
}

export function assignContractToPlayer(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  const map = getRoomContractMap(room);
  if (map.has(playerId)) {
    emitContractToSocket(ctx, room, playerId);
    return;
  }

  const usedIds = new Set(Array.from(map.values()).map((c) => c.id));
  const unusedIndices = SECRET_CONTRACTS.map((c, idx) => ({ id: c.id, idx }))
    .filter((entry) => !usedIds.has(entry.id))
    .map((entry) => entry.idx);

  const pickIdx =
    unusedIndices.length > 0
      ? unusedIndices[Math.floor(Math.random() * unusedIndices.length)]!
      : Math.floor(Math.random() * SECRET_CONTRACTS.length);

  map.set(playerId, makeContractState(pickIdx));
  emitContractToSocket(ctx, room, playerId);
}

export function clearRoomContracts(room: ServerRoom): void {
  contractsByRoom.delete(room);
}

export function progressContract(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  contractId: SecretContractId,
  increment = 1,
  setAbsolute?: number,
): void {
  if (room.state.phase !== 'playing' && room.state.phase !== 'vault_event') return;
  const contract = getPlayerContract(room, playerId);
  if (!contract || contract.id !== contractId || contract.completed) return;

  const nextVal =
    typeof setAbsolute === 'number' ? setAbsolute : contract.progress + increment;
  contract.progress = Math.min(contract.target, Math.max(contract.progress, nextVal));

  if (contract.progress >= contract.target) {
    contract.completed = true;
    const session = room.sessions.get(playerId);
    if (session?.socketId) {
      ctx.io
        .to(session.socketId)
        .emit('error:toast', {
          message: `🕵️ Contrato Secreto "${contract.title}" cumprido! +${contract.rewardChips} 🪙 no fim da partida!`,
        });
    }
  }

  emitContractToSocket(ctx, room, playerId);
}
