import type {
  ExtraGameResult,
  ExtraGameState,
  GameTableId,
  PlayerState,
  PvpPrivatePayload,
  RoomState,
} from '@cassino/shared';

export type ExtraGameSfxKind =
  | 'click'
  | 'coin'
  | 'win'
  | 'loss'
  | 'allin'
  | 'dice'
  | 'card'
  | 'spin'
  | 'cue'
  | 'chalk'
  | 'dart'
  | 'dog'
  | 'boom'
  | 'peg'
  | 'bigwin';

export interface ExtraGamePanelContext {
  room: RoomState;
  localPlayer: PlayerState;
  sendGameAction: (
    gameId: GameTableId,
    action: string,
    amount?: number,
    data?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; error?: string; result?: ExtraGameResult }>;
  pvpPrivate?: PvpPrivatePayload | null;
  onClose: () => void;
  playSfx: (kind: ExtraGameSfxKind) => void;
}

export interface GamePanelController {
  mount(container: HTMLElement, ctx: ExtraGamePanelContext): void;
  update(ctx: ExtraGamePanelContext): void;
  unmount(): void;
}

export type ExtraGameId = Exclude<GameTableId, 'roulette' | 'blackjack' | 'rocket'>;

export const EXTRA_GAME_IDS: readonly ExtraGameId[] = [
  'chaos-roulette',
  'zodiac-boteco',
  'shame-wheel',
  'dado-zoeiro',
  'dados-calcada',
  'dado-mentiroso',
  'corrida-caramelos',
  'truco-relampago',
  'poquer-galpao',
  'passa-a-bomba',
  'cartas-mentiroso',
  'domino-boteco',
  'campo-minado',
  'plinko-gambiarra',
  'torre-engradado',
  'tigrao-sortudo',
  'bichao-3000',
  'sinuca-boteco',
  'dardo-no-dono',
] as const;

export type GameStateGetter = (ctx: ExtraGamePanelContext) => ExtraGameState | undefined;
