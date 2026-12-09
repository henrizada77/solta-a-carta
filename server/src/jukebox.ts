import type {
  AckResponse,
  JukeboxState,
  JukeboxTrack,
} from '@cassino/shared';
import { broadcastRoomState, makeId, pushFeed, sanitizePlayerName } from './helpers.js';
import type { ServerContext, ServerRoom } from './types.js';

const MAX_QUEUE_LENGTH = 15;

export function createInitialJukeboxState(): JukeboxState {
  return {
    current: null,
    startedAt: null,
    queue: [],
    skipVotes: [],
  };
}

export function extractYouTubeVideoId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;

  if (/^[A-Za-z0-9_-]{11}$/.test(raw)) {
    return raw;
  }

  let url: URL;
  try {
    url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    candidate = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (
    host === 'youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'music.youtube.com' ||
    host === 'youtube-nocookie.com'
  ) {
    if (url.pathname === '/watch') {
      candidate = url.searchParams.get('v');
    } else {
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        candidate = parts[1] ?? null;
      }
    }
  }

  if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
    return candidate;
  }
  return null;
}

async function fetchYouTubeTitle(videoId: string, fallback?: string): Promise<string> {
  const cleanFallback = fallback?.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2400);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const res = await fetch(oembedUrl, { signal: controller.signal });
    if (res.ok) {
      const json = (await res.json()) as { title?: string };
      if (typeof json.title === 'string' && json.title.trim().length > 0) {
        return json.title.trim().slice(0, 80);
      }
    }
  } catch {
    // Offline or blocked oEmbed: safely use fallback below
  } finally {
    clearTimeout(timer);
  }
  return cleanFallback && cleanFallback.length > 0
    ? cleanFallback.slice(0, 80)
    : `Som do YouTube (${videoId})`;
}

function broadcastJukebox(ctx: ServerContext, room: ServerRoom): void {
  ctx.io.to(room.state.code).emit('jukebox:update', room.state.jukebox);
  broadcastRoomState(ctx, room);
}

function advanceJukeboxQueue(room: ServerRoom): void {
  const jb = room.state.jukebox;
  const next = jb.queue.shift() ?? null;
  jb.current = next;
  jb.startedAt = next ? Date.now() : null;
  jb.skipVotes = [];
}

export async function addJukeboxTrack(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  urlOrId: string,
  customTitle?: string,
): Promise<AckResponse<JukeboxTrack>> {
  const player = room.state.players[playerId];
  if (!player) {
    return { ok: false, error: 'Jogador não encontrado na sala.' };
  }

  const videoId = extractYouTubeVideoId(urlOrId);
  if (!videoId) {
    return {
      ok: false,
      error: 'Link do YouTube inválido! Cole uma URL (youtube.com ou youtu.be) ou ID de 11 letras.',
    };
  }

  const jb = room.state.jukebox;
  if (jb.queue.length >= MAX_QUEUE_LENGTH) {
    return { ok: false, error: 'A fila da Jukebox já está cheia (máx. 15 músicas)!' };
  }

  const title = await fetchYouTubeTitle(videoId, customTitle);
  const track: JukeboxTrack = {
    id: makeId('trk'),
    videoId,
    title,
    addedById: playerId,
    addedByName: sanitizePlayerName(player.name),
    addedAt: Date.now(),
  };

  if (!jb.current) {
    jb.current = track;
    jb.startedAt = Date.now();
    jb.skipVotes = [];
    pushFeed(ctx, room, 'system', `🎵 ${player.name} soltou "${track.title}" na Jukebox do Bar!`, {
      actorId: playerId,
      actorName: player.name,
    });
  } else {
    jb.queue.push(track);
    pushFeed(ctx, room, 'system', `🎶 ${player.name} colocou "${track.title}" na fila da Jukebox!`, {
      actorId: playerId,
      actorName: player.name,
    });
  }

  broadcastJukebox(ctx, room);
  return { ok: true, data: track };
}

export function voteSkipJukebox(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse {
  const player = room.state.players[playerId];
  if (!player) {
    return { ok: false, error: 'Jogador não encontrado.' };
  }
  const jb = room.state.jukebox;
  if (!jb.current) {
    return { ok: false, error: 'Não tem nenhuma música tocando agora.' };
  }

  const connectedCount = Math.max(
    1,
    Object.values(room.state.players).filter((p) => p.connected).length,
  );
  const needed = Math.max(1, Math.ceil(connectedCount / 2));

  if (player.isHost || playerId === jb.current.addedById) {
    const skippedTitle = jb.current.title;
    advanceJukeboxQueue(room);
    pushFeed(ctx, room, 'system', `⏭️ ${player.name} pulou "${skippedTitle}".`);
    broadcastJukebox(ctx, room);
    return { ok: true };
  }

  if (!jb.skipVotes.includes(playerId)) {
    jb.skipVotes.push(playerId);
  }

  if (jb.skipVotes.length >= needed) {
    const skippedTitle = jb.current.title;
    advanceJukeboxQueue(room);
    pushFeed(ctx, room, 'system', `⏭️ A mesa votou e pulou "${skippedTitle}".`);
  } else {
    pushFeed(
      ctx,
      room,
      'system',
      `⏭️ ${player.name} votou para pular (${jb.skipVotes.length}/${needed}).`,
    );
  }

  broadcastJukebox(ctx, room);
  return { ok: true };
}

export function handleJukeboxEnded(
  ctx: ServerContext,
  room: ServerRoom,
  trackId: string,
): void {
  const jb = room.state.jukebox;
  if (!jb.current || jb.current.id !== trackId) return;
  advanceJukeboxQueue(room);
  broadcastJukebox(ctx, room);
}
