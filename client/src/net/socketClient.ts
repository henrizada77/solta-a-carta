import { io, type Socket } from 'socket.io-client';
import {
  DEFAULT_AVATAR,
  type AckResponse,
  type AvatarConfig,
  type ClientToServerEvents,
  type DuelGameId,
  type ExtraGameResult,
  type ExtraGameState,
  type GameTableId,
  type JukeboxTrack,
  type LoanContract,
  type PlayerTransform,
  type RescueClause,
  type RoomConfig,
  type RoomSessionPayload,
  type RouletteBetType,
  type ServerToClientEvents,
} from '@cassino/shared';

const SESSION_STORAGE_KEY = 'cassino_zoeira_session';
const PROFILE_STORAGE_KEY = 'cassino_zoeira_profile';
const SAVED_LOOKS_KEY = 'solta_carta_saved_looks_v1';

export function loadSavedLooks(): Array<AvatarConfig | null> {
  try {
    const raw = localStorage.getItem(SAVED_LOOKS_KEY);
    if (!raw) return [null, null, null];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return [0, 1, 2].map((i) =>
        parsed[i] && typeof parsed[i] === 'object' ? (parsed[i] as AvatarConfig) : null,
      );
    }
  } catch {
    // ignore storage errors
  }
  return [null, null, null];
}

export function saveLookSlot(idx: 0 | 1 | 2, avatar: AvatarConfig): Array<AvatarConfig | null> {
  const looks = loadSavedLooks();
  looks[idx] = structuredClone(avatar);
  try {
    localStorage.setItem(SAVED_LOOKS_KEY, JSON.stringify(looks));
  } catch {
    // ignore storage errors
  }
  return looks;
}

export interface StoredProfile {
  playerName: string;
  avatar: AvatarConfig;
}

export interface StoredSession {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export type TypedCasinoSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function getInviteCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('sala') ?? params.get('room') ?? '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

export function setRoomUrlParam(roomCode: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (roomCode) {
    url.searchParams.set('sala', roomCode);
  } else {
    url.searchParams.delete('sala');
  }
  window.history.replaceState({}, '', url.toString());
}

export function loadStoredProfile(): StoredProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      return { playerName: '', avatar: structuredClone(DEFAULT_AVATAR) };
    }
    const parsed = JSON.parse(raw) as Partial<StoredProfile>;
    return {
      playerName: typeof parsed.playerName === 'string' ? parsed.playerName.slice(0, 18) : '',
      avatar: {
        ...DEFAULT_AVATAR,
        ...(parsed.avatar ?? {}),
        equipped: {
          ...DEFAULT_AVATAR.equipped,
          ...(parsed.avatar?.equipped ?? {}),
        },
      },
    };
  } catch {
    return { playerName: '', avatar: structuredClone(DEFAULT_AVATAR) };
  }
}

export function saveStoredProfile(profile: StoredProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.roomCode && parsed.playerId && parsed.sessionToken) {
      return {
        roomCode: parsed.roomCode,
        playerId: parsed.playerId,
        sessionToken: parsed.sessionToken,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore sessionStorage errors
  }
}

export function clearStoredSession(): void {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

class CasinoSocketClient {
  public readonly socket: TypedCasinoSocket;
  public session: StoredSession | null = null;
  private lastMoveSentAt = 0;

  constructor() {
    this.socket = io({
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 800,
    });
    this.session = loadStoredSession();
  }

  private emitAck<T = undefined>(
    send: (cb: (res: AckResponse<T>) => void) => void,
  ): Promise<AckResponse<T>> {
    return new Promise((resolve) => {
      if (!this.socket.connected) {
        this.socket.connect();
      }
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ ok: false, error: 'Servidor demorou para responder. Verifique se está rodando.' });
        }
      }, 7000);

      send((res) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(res);
        }
      });
    });
  }

  public async createRoom(
    playerName: string,
    avatar: AvatarConfig,
    config?: Partial<RoomConfig>,
  ): Promise<AckResponse<RoomSessionPayload>> {
    const res = await this.emitAck<RoomSessionPayload>((cb) => {
      this.socket.emit('room:create', { playerName, avatar, config }, cb);
    });
    if (res.ok && res.data) {
      this.session = res.data;
      saveStoredSession(res.data);
      setRoomUrlParam(res.data.roomCode);
    }
    return res;
  }

  public async joinRoom(
    roomCode: string,
    playerName: string,
    avatar: AvatarConfig,
  ): Promise<AckResponse<RoomSessionPayload>> {
    const code = roomCode.trim().toUpperCase();
    const res = await this.emitAck<RoomSessionPayload>((cb) => {
      this.socket.emit('room:join', { roomCode: code, playerName, avatar }, cb);
    });
    if (res.ok && res.data) {
      this.session = res.data;
      saveStoredSession(res.data);
      setRoomUrlParam(res.data.roomCode);
    }
    return res;
  }

  public async reconnectRoom(
    roomCode: string,
    sessionToken: string,
  ): Promise<AckResponse<RoomSessionPayload>> {
    const res = await this.emitAck<RoomSessionPayload>((cb) => {
      this.socket.emit('room:reconnect', { roomCode, sessionToken }, cb);
    });
    if (res.ok && res.data) {
      this.session = res.data;
      saveStoredSession(res.data);
    } else if (!res.ok) {
      clearStoredSession();
      this.session = null;
    }
    return res;
  }

  public updateAvatar(avatar: AvatarConfig): void {
    this.socket.emit('room:update_avatar', { avatar });
  }

  public startMatch(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('host:start', cb));
  }

  public resetMatch(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('host:reset', cb));
  }

  public sendMove(transform: PlayerTransform): void {
    const now = performance.now();
    // Cap at ~20 Hz to match GDD Section 17.1
    if (now - this.lastMoveSentAt < 50 && transform.anim === 'walk') {
      return;
    }
    this.lastMoveSentAt = now;
    this.socket.emit('player:move', transform);
  }

  public sitTable(tableId: GameTableId, seatIndex?: number): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('table:sit', { tableId, seatIndex }, cb));
  }

  public leaveTable(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('table:leave', cb));
  }

  public sendEmote(emoteId: string): void {
    this.socket.emit('emote:send', { emoteId });
  }

  public placeRouletteBet(
    type: RouletteBetType,
    amount: number,
    value?: number,
  ): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('roulette:bet', { type, value, amount }, cb));
  }

  public placeBlackjackBet(amount: number): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('blackjack:bet', { amount }, cb));
  }

  public blackjackHit(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('blackjack:hit', cb));
  }

  public blackjackStand(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('blackjack:stand', cb));
  }

  public blackjackDouble(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('blackjack:double', cb));
  }

  public placeRocketBet(amount: number): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('rocket:bet', { amount }, cb));
  }

  public rocketCashout(): Promise<AckResponse<{ multiplier: number; payout: number }>> {
    return this.emitAck((cb) => this.socket.emit('rocket:cashout', cb));
  }

  public sendGameAction(
    gameId: GameTableId,
    action: string,
    amount?: number,
    data?: Record<string, unknown>,
  ): Promise<AckResponse<{ result?: ExtraGameResult; state: ExtraGameState }>> {
    return this.emitAck((cb) =>
      this.socket.emit('game:action', { gameId, action, amount, data }, cb),
    );
  }

  public submitVaultChoice(choice: number | string): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('vault:choice', { choice }, cb));
  }

  public takeHouseLoan(): Promise<AckResponse<LoanContract>> {
    return this.emitAck((cb) => this.socket.emit('loan:house', cb));
  }

  public repayLoan(loanId: string, amount?: number): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('loan:repay', { loanId, amount }, cb));
  }

  public forgiveLoan(loanId: string): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('loan:forgive', { loanId }, cb));
  }

  public offerRescue(
    debtorId: string,
    amount: number,
    clause: RescueClause,
  ): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('rescue:offer', { debtorId, amount, clause }, cb));
  }

  public respondRescue(accept: boolean, offerId?: string): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('rescue:respond', { accept, offerId }, cb));
  }

  public voteRule(accept: boolean): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('rule:vote', { accept }, cb));
  }

  public addJukeboxTrack(urlOrId: string, title?: string): Promise<AckResponse<JukeboxTrack>> {
    return this.emitAck<JukeboxTrack>((cb) =>
      this.socket.emit('jukebox:add', { urlOrId, title }, cb),
    );
  }

  public skipJukebox(): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('jukebox:skip', cb));
  }

  public notifyJukeboxEnded(trackId: string): void {
    this.socket.emit('jukebox:ended', { trackId });
  }

  public toastDrink(targetPlayerId: string): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('social:toast_drink', { targetPlayerId }, cb));
  }

  public challengeDuel(
    targetPlayerId: string,
    gameId: DuelGameId,
    bet: number,
  ): Promise<AckResponse> {
    return this.emitAck((cb) =>
      this.socket.emit('duel:challenge', { targetPlayerId, gameId, bet }, cb),
    );
  }

  public respondDuel(challengeId: string, accept: boolean): Promise<AckResponse> {
    return this.emitAck((cb) => this.socket.emit('duel:respond', { challengeId, accept }, cb));
  }
}

export const socketClient = new CasinoSocketClient();
