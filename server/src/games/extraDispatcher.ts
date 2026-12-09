import { type GameTableId } from '@cassino/shared';
import type { ServerContext, ServerRoom } from '../types.js';
import { handleCardsAction } from './cards.js';
import { handleDiceAndRaceAction } from './diceAndRace.js';
import { type ExtraGameActionResponse } from './extraGameUtils.js';
import { handleRiskTimingAction } from './riskTiming.js';
import { handleSlotsAndBarAction } from './slotsAndBar.js';
import { handleWheelsAction } from './wheels.js';

export function dispatchExtraGameAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data?: Record<string, unknown>,
): ExtraGameActionResponse {
  switch (gameId) {
    case 'chaos-roulette':
    case 'zodiac-boteco':
    case 'shame-wheel':
      return handleWheelsAction(ctx, room, playerId, gameId, action, amount, data);

    case 'dado-zoeiro':
    case 'dados-calcada':
    case 'dado-mentiroso':
    case 'corrida-caramelos':
      return handleDiceAndRaceAction(ctx, room, playerId, gameId, action, amount, data);

    case 'truco-relampago':
    case 'poquer-galpao':
    case 'passa-a-bomba':
      return handleCardsAction(ctx, room, playerId, gameId, action, amount);

    case 'campo-minado':
    case 'plinko-gambiarra':
    case 'torre-engradado':
      return handleRiskTimingAction(ctx, room, playerId, gameId, action, amount, data);

    case 'tigrao-sortudo':
    case 'bichao-3000':
    case 'sinuca-boteco':
    case 'dardo-no-dono':
      return handleSlotsAndBarAction(ctx, room, playerId, gameId, action, amount, data);

    default:
      return {
        ok: false,
        error: `Mesa "${gameId}" usa os controles dedicados da mesa.`,
      };
  }
}
