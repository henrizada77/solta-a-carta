import { type ExtraGameState, type GameTableId } from '@cassino/shared';
import type { ServerContext, ServerRoom } from '../types.js';
import {
  type ExtraGameActionResponse,
  emitExtraState,
  getOrCreateExtraState,
  settleExtraGame,
  validateAndStakeExtraBet,
} from './extraGameUtils.js';

type LiarCard = 'A' | 'K' | 'Q' | 'JOKER';
type DominoTile = [number, number];

interface LiarSoloActive {
  bet: number;
  isAllIn: boolean;
  roundNum: number;
  tableRank: 'A' | 'K' | 'Q';
  playerCards: LiarCard[];
  zeCardsCount: number;
  playerChamberUsed: number;
  zeChamberUsed: number;
  lastPlay: { by: 'player' | 'ze'; count: number } | null;
  mustCallLiar: boolean;
  turn: 'player';
  stage: 'playing';
}

interface LiarSoloSecret {
  zeCards: LiarCard[];
  playerBullet: number;
  zeBullet: number;
  lastPlayedCards: LiarCard[];
}

interface DominoSoloActive {
  bet: number;
  isAllIn: boolean;
  board: DominoTile[];
  leftEnd: number | null;
  rightEnd: number | null;
  playerTiles: DominoTile[];
  zeTilesCount: number;
  boneyardCount: number;
  consecutivePasses: number;
  turn: 'player';
  stage: 'playing';
}

interface DominoSoloSecret {
  zeTiles: DominoTile[];
  boneyard: DominoTile[];
}

const liarSecrets = new WeakMap<ServerRoom, Map<string, LiarSoloSecret>>();
const dominoSecrets = new WeakMap<ServerRoom, Map<string, DominoSoloSecret>>();

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function buildLiarDeck(): LiarCard[] {
  const deck: LiarCard[] = [
    'A', 'A', 'A', 'A', 'A', 'A',
    'K', 'K', 'K', 'K', 'K', 'K',
    'Q', 'Q', 'Q', 'Q', 'Q', 'Q',
    'JOKER', 'JOKER',
  ];
  return shuffle(deck);
}

function dealLiarRound(): {
  tableRank: 'A' | 'K' | 'Q';
  playerCards: LiarCard[];
  zeCards: LiarCard[];
} {
  const ranks: readonly ('A' | 'K' | 'Q')[] = ['A', 'K', 'Q'];
  const tableRank = ranks[Math.floor(Math.random() * ranks.length)]!;
  const deck = buildLiarDeck();
  return {
    tableRank,
    playerCards: deck.slice(0, 5),
    zeCards: deck.slice(5, 10),
  };
}

function isHonestLiarPlay(cards: LiarCard[], tableRank: 'A' | 'K' | 'Q'): boolean {
  return cards.every((c) => c === tableRank || c === 'JOKER');
}

function buildDominoSet(): DominoTile[] {
  const set: DominoTile[] = [];
  for (let a = 0; a <= 6; a++) {
    for (let b = a; b <= 6; b++) {
      set.push([a, b]);
    }
  }
  return shuffle(set);
}

function tilePipSum(tiles: DominoTile[]): number {
  return tiles.reduce((acc, [a, b]) => acc + a + b, 0);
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

export function handleLiarDominoSoloAction(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  gameId: GameTableId,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  if (gameId === 'cartas-mentiroso') {
    return handleCartasMentirosoSolo(ctx, room, playerId, action, amount, data);
  }
  if (gameId === 'domino-boteco') {
    return handleDominoSolo(ctx, room, playerId, action, amount, data);
  }
  return { ok: false, error: 'Jogo desconhecido.' };
}

function handleCartasMentirosoSolo(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'cartas-mentiroso');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = liarSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    liarSecrets.set(room, secrets);
  }

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Você já está jogando Cartas do Mentiroso!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'cartas-mentiroso',
      amount,
      'Cartas do Mentiroso',
    );
    if (!stake.ok) return stake;

    const deal = dealLiarRound();
    secrets.set(playerId, {
      zeCards: deal.zeCards,
      playerBullet: 1 + Math.floor(Math.random() * 6),
      zeBullet: 1 + Math.floor(Math.random() * 6),
      lastPlayedCards: [],
    });

    const active: LiarSoloActive = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      roundNum: 1,
      tableRank: deal.tableRank,
      playerCards: deal.playerCards,
      zeCardsCount: deal.zeCards.length,
      playerChamberUsed: 0,
      zeChamberUsed: 0,
      lastPlay: null,
      mustCallLiar: false,
      turn: 'player',
      stage: 'playing',
    };
    state.activePlayers[playerId] = active;
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: `Carta da Mesa: "${deal.tableRank}"! Desça 1–3 cartas (verdade ou blefe)!`,
      details: { tableRank: deal.tableRank },
    };
    emitExtraState(ctx, room, 'cartas-mentiroso', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as LiarSoloActive | undefined;
  const sec = secrets.get(playerId);
  if (!active || !sec) {
    return { ok: false, error: 'Inicie uma partida contra o Zé Mentiroso primeiro!' };
  }

  const resolveZePlay = (prefixText: string): ExtraGameActionResponse => {
    // Zé plays 1 or 2 cards (prefers honest cards if available)
    const honestIndices: number[] = [];
    sec.zeCards.forEach((c, idx) => {
      if (c === active.tableRank || c === 'JOKER') honestIndices.push(idx);
    });
    const chosen: number[] = [];
    if (honestIndices.length > 0 && Math.random() < 0.65) {
      const want = Math.min(honestIndices.length, Math.random() < 0.35 ? 2 : 1);
      for (let i = 0; i < want; i++) chosen.push(honestIndices[i]!);
    } else {
      const want = Math.min(sec.zeCards.length, Math.random() < 0.25 ? 2 : 1);
      for (let i = 0; i < want; i++) chosen.push(i);
    }
    const played: LiarCard[] = [];
    chosen.sort((a, b) => b - a).forEach((idx) => {
      const removed = sec.zeCards.splice(idx, 1)[0];
      if (removed) played.push(removed);
    });
    sec.lastPlayedCards = played;
    active.zeCardsCount = sec.zeCards.length;
    active.lastPlay = { by: 'ze', count: played.length };
    active.mustCallLiar = active.playerCards.length === 0 || sec.zeCards.length === 0;

    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: 0,
      net: 0,
      headline: `${prefixText} Zé desceu ${played.length} carta(s) como "${active.tableRank}"! Acredita ou grita MENTIROSO?`,
      details: { tableRank: active.tableRank, zePlayedCount: played.length },
    };
    emitExtraState(ctx, room, 'cartas-mentiroso', state);
    return { ok: true, data: { result: state.lastResult, state } };
  };

  const resetSoloRound = (headline: string, reveal?: Record<string, unknown>): ExtraGameActionResponse => {
    const next = dealLiarRound();
    active.roundNum += 1;
    active.tableRank = next.tableRank;
    active.playerCards = next.playerCards;
    sec.zeCards = next.zeCards;
    sec.lastPlayedCards = [];
    active.zeCardsCount = next.zeCards.length;
    active.lastPlay = null;
    active.mustCallLiar = false;

    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: 0,
      net: 0,
      headline,
      details: { ...(reveal ?? {}), tableRank: next.tableRank },
    };
    emitExtraState(ctx, room, 'cartas-mentiroso', state);
    return { ok: true, data: { result: state.lastResult, state } };
  };

  if (action === 'play_cards') {
    if (active.mustCallLiar) {
      return { ok: false, error: 'Zé ficou sem cartas — você precisa chamar MENTIROSO!' };
    }
    const rawIndices = Array.isArray(data.indices) ? data.indices.map((n) => Math.trunc(Number(n))) : [];
    const unique = [...new Set(rawIndices)].filter((i) => i >= 0 && i < active.playerCards.length);
    if (unique.length < 1 || unique.length > 3) {
      return { ok: false, error: 'Escolha entre 1 e 3 cartas para baixar.' };
    }
    const played: LiarCard[] = [];
    unique.sort((a, b) => b - a).forEach((idx) => {
      const removed = active.playerCards.splice(idx, 1)[0];
      if (removed) played.push(removed);
    });
    sec.lastPlayedCards = played;
    active.lastPlay = { by: 'player', count: played.length };

    const zeCalls = active.playerCards.length === 0 || (played.length >= 2 ? Math.random() < 0.42 : Math.random() < 0.24);
    if (!zeCalls && sec.zeCards.length > 0) {
      return resolveZePlay(`Você desceu ${played.length}× "${active.tableRank}".`);
    }

    const honest = isHonestLiarPlay(played, active.tableRank);
    if (honest) {
      active.zeChamberUsed += 1;
      if (active.zeChamberUsed >= sec.zeBullet) {
        delete state.activePlayers[playerId];
        secrets.delete(playerId);
        const payout = Math.round(active.bet * 1.95);
        return settleExtraGame(ctx, room, player, 'cartas-mentiroso', state, {
          bet: active.bet,
          payout,
          isAllIn: active.isAllIn,
          multiplier: 1.95,
          headline: `💥 Zé duvidou da sua verdade e TOMOU O TIRO! Você ganhou ${payout} 🪙!`,
          details: { revealedCards: played, winner: 'player' },
        });
      }
      return resetSoloRound(
        `🔫 Zé duvidou, você falou a verdade! *CLICK* (${active.zeChamberUsed}/6). Nova Carta: Nova rodada!`,
        { revealedCards: played },
      );
    }

    active.playerChamberUsed += 1;
    if (active.playerChamberUsed >= sec.playerBullet) {
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'cartas-mentiroso', state, {
        bet: active.bet,
        payout: 0,
        isAllIn: active.isAllIn,
        multiplier: 0,
        headline: `💥 Zé gritou MENTIROSO e te pegou no blefe! BANG (${active.playerChamberUsed}/6)!`,
        details: { revealedCards: played, winner: 'ze' },
      });
    }
    return resetSoloRound(
      `🔫 Zé te pegou no blefe! *CLICK* você escapou (${active.playerChamberUsed}/6)! Nova rodada!`,
      { revealedCards: played },
    );
  }

  if (action === 'call_liar') {
    if (!active.lastPlay || active.lastPlay.by !== 'ze') {
      return { ok: false, error: 'Espere o Zé descer cartas antes de chamar MENTIROSO!' };
    }
    const played = [...sec.lastPlayedCards];
    const honest = isHonestLiarPlay(played, active.tableRank);
    if (!honest) {
      active.zeChamberUsed += 1;
      if (active.zeChamberUsed >= sec.zeBullet) {
        delete state.activePlayers[playerId];
        secrets.delete(playerId);
        const payout = Math.round(active.bet * 1.95);
        return settleExtraGame(ctx, room, player, 'cartas-mentiroso', state, {
          bet: active.bet,
          payout,
          isAllIn: active.isAllIn,
          multiplier: 1.95,
          headline: `💥 PEGOU O ZÉ NO BLEFE (${played.join(', ')})! BANG! Levou ${payout} 🪙!`,
          details: { revealedCards: played, winner: 'player' },
        });
      }
      return resetSoloRound(
        `🎯 Pegou o Zé mentindo (${played.join(', ')})! *CLICK* Zé escapou (${active.zeChamberUsed}/6). Nova rodada!`,
        { revealedCards: played },
      );
    }

    active.playerChamberUsed += 1;
    if (active.playerChamberUsed >= sec.playerBullet) {
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'cartas-mentiroso', state, {
        bet: active.bet,
        payout: 0,
        isAllIn: active.isAllIn,
        multiplier: 0,
        headline: `💥 Zé falou a verdade (${played.join(', ')})! BANG na sua vez (${active.playerChamberUsed}/6)!`,
        details: { revealedCards: played, winner: 'ze' },
      });
    }
    return resetSoloRound(
      `😬 Zé não estava mentindo (${played.join(', ')})! *CLICK* você escapou (${active.playerChamberUsed}/6). Nova rodada!`,
      { revealedCards: played },
    );
  }

  return { ok: false, error: 'Ação inválida em Cartas do Mentiroso.' };
}

function handleDominoSolo(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  action: string,
  amount?: number,
  data: Record<string, unknown> = {},
): ExtraGameActionResponse {
  const state = getOrCreateExtraState(room, 'domino-boteco');
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  let secrets = dominoSecrets.get(room);
  if (!secrets) {
    secrets = new Map();
    dominoSecrets.set(room, secrets);
  }

  const runZeTurn = (active: DominoSoloActive, sec: DominoSoloSecret, prefix: string): ExtraGameActionResponse => {
    let drewCount = 0;
    let playIdx = sec.zeTiles.findIndex((t) => canPlayDominoTile(t, active.leftEnd, active.rightEnd));
    while (playIdx === -1 && sec.boneyard.length > 0) {
      const popped = sec.boneyard.pop()!;
      sec.zeTiles.push(popped);
      drewCount += 1;
      if (canPlayDominoTile(popped, active.leftEnd, active.rightEnd)) {
        playIdx = sec.zeTiles.length - 1;
      }
    }

    active.boneyardCount = sec.boneyard.length;
    active.zeTilesCount = sec.zeTiles.length;

    if (playIdx !== -1) {
      const tile = sec.zeTiles.splice(playIdx, 1)[0]!;
      const placed = placeDominoTile(active.board, active.leftEnd, active.rightEnd, tile, 'right');
      if (placed.ok) {
        active.leftEnd = placed.leftEnd;
        active.rightEnd = placed.rightEnd;
      }
      active.consecutivePasses = 0;
      active.zeTilesCount = sec.zeTiles.length;

      if (sec.zeTiles.length === 0) {
        delete state.activePlayers[playerId];
        secrets.delete(playerId);
        return settleExtraGame(ctx, room, player, 'domino-boteco', state, {
          bet: active.bet,
          payout: 0,
          isAllIn: active.isAllIn,
          multiplier: 0,
          headline: `🁣 Zé bateu com [${tile[0]}|${tile[1]}] e venceu o dominó!`,
          details: { board: active.board, zeTilesRemaining: sec.zeTiles },
        });
      }

      const drawNote = drewCount > 0 ? ` (comprou ${drewCount})` : '';
      state.lastResult = {
        ok: true,
        won: true,
        bet: active.bet,
        payout: 0,
        net: 0,
        headline: `${prefix} Zé jogou [${tile[0]}|${tile[1]}]${drawNote}. Sua vez!`,
        details: { board: active.board },
      };
      emitExtraState(ctx, room, 'domino-boteco', state);
      return { ok: true, data: { result: state.lastResult, state } };
    }

    active.consecutivePasses += 1;
    if (active.consecutivePasses >= 2) {
      const pSum = tilePipSum(active.playerTiles);
      const zSum = tilePipSum(sec.zeTiles);
      const won = pSum < zSum;
      const push = pSum === zSum;
      const mult = won ? 1.95 : push ? 1 : 0;
      const payout = Math.round(active.bet * mult);
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'domino-boteco', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: mult,
        headline: won
          ? `🔒 JOGO TRANCADO! Seus pontos (${pSum}) bateram Zé (${zSum})! Levou ${payout} 🪙!`
          : push
            ? `🔒 JOGO TRANCADO EMPATADO (${pSum}×${zSum})! Apostas devolvidas.`
            : `🔒 JOGO TRANCADO! Zé tinha menos pontos (${zSum} contra ${pSum})!`,
        details: { board: active.board, pSum, zSum },
      });
    }

    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: 0,
      net: 0,
      headline: `${prefix} Zé passou a vez! Sua vez.`,
      details: { board: active.board },
    };
    emitExtraState(ctx, room, 'domino-boteco', state);
    return { ok: true, data: { result: state.lastResult, state } };
  };

  if (action === 'start') {
    if (state.activePlayers[playerId]) {
      return { ok: false, error: 'Você já está jogando Dominó de Boteco!' };
    }
    const stake = validateAndStakeExtraBet(
      ctx,
      room,
      playerId,
      'domino-boteco',
      amount,
      'Dominó de Boteco',
    );
    if (!stake.ok) return stake;

    const tiles = buildDominoSet();
    const playerTiles = tiles.slice(0, 7);
    const zeTiles = tiles.slice(7, 14);
    const boneyard = tiles.slice(14);
    secrets.set(playerId, { zeTiles, boneyard });

    const active: DominoSoloActive = {
      bet: stake.bet,
      isAllIn: stake.isAllIn,
      board: [],
      leftEnd: null,
      rightEnd: null,
      playerTiles,
      zeTilesCount: zeTiles.length,
      boneyardCount: boneyard.length,
      consecutivePasses: 0,
      turn: 'player',
      stage: 'playing',
    };
    state.activePlayers[playerId] = active;
    state.phase = 'active';
    state.lastResult = {
      ok: true,
      won: true,
      bet: stake.bet,
      payout: 0,
      net: 0,
      headline: 'Dominó de Boteco aberto (7 peças cada)! Jogue sua primeira pedra.',
      details: { board: [] },
    };
    emitExtraState(ctx, room, 'domino-boteco', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  const active = state.activePlayers[playerId] as DominoSoloActive | undefined;
  const sec = secrets.get(playerId);
  if (!active || !sec) {
    return { ok: false, error: 'Abra uma partida de Dominó primeiro!' };
  }

  if (action === 'play_tile') {
    const idx = Math.trunc(Number(data.tileIndex ?? -1));
    const side: 'left' | 'right' = data.side === 'left' ? 'left' : 'right';
    const tile = active.playerTiles[idx];
    if (!tile) return { ok: false, error: 'Pedra inválida.' };
    if (!canPlayDominoTile(tile, active.leftEnd, active.rightEnd)) {
      return { ok: false, error: `A pedra [${tile[0]}|${tile[1]}] não encaixa nas pontas!` };
    }
    active.playerTiles.splice(idx, 1);
    const placed = placeDominoTile(active.board, active.leftEnd, active.rightEnd, tile, side);
    if (placed.ok) {
      active.leftEnd = placed.leftEnd;
      active.rightEnd = placed.rightEnd;
    }
    active.consecutivePasses = 0;

    if (active.playerTiles.length === 0) {
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      const payout = Math.round(active.bet * 1.95);
      return settleExtraGame(ctx, room, player, 'domino-boteco', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: 1.95,
        headline: `🎉 BATEU NO DOMINÓ COM [${tile[0]}|${tile[1]}]! Levou ${payout} 🪙!`,
        details: { board: active.board },
      });
    }

    return runZeTurn(active, sec, `Você jogou [${tile[0]}|${tile[1]}].`);
  }

  if (action === 'draw_tile') {
    const hasPlayable = active.playerTiles.some((t) =>
      canPlayDominoTile(t, active.leftEnd, active.rightEnd),
    );
    if (hasPlayable) {
      return { ok: false, error: 'Você já tem peça que encaixa na mesa!' };
    }
    if (sec.boneyard.length === 0) {
      return { ok: false, error: 'Monte vazio! Passe a vez.' };
    }
    const popped = sec.boneyard.pop()!;
    active.playerTiles.push(popped);
    active.boneyardCount = sec.boneyard.length;
    state.lastResult = {
      ok: true,
      won: true,
      bet: active.bet,
      payout: 0,
      net: 0,
      headline: `Comprou [${popped[0]}|${popped[1]}] do monte (${active.boneyardCount} restantes).`,
      details: { board: active.board },
    };
    emitExtraState(ctx, room, 'domino-boteco', state);
    return { ok: true, data: { result: state.lastResult, state } };
  }

  if (action === 'pass_turn') {
    const hasPlayable = active.playerTiles.some((t) =>
      canPlayDominoTile(t, active.leftEnd, active.rightEnd),
    );
    if (hasPlayable) {
      return { ok: false, error: 'Você tem pedra jogável — jogue antes de passar!' };
    }
    if (sec.boneyard.length > 0) {
      return { ok: false, error: 'Ainda há pedras no monte — compre primeiro!' };
    }
    active.consecutivePasses += 1;
    if (active.consecutivePasses >= 2) {
      const pSum = tilePipSum(active.playerTiles);
      const zSum = tilePipSum(sec.zeTiles);
      const won = pSum < zSum;
      const push = pSum === zSum;
      const mult = won ? 1.95 : push ? 1 : 0;
      const payout = Math.round(active.bet * mult);
      delete state.activePlayers[playerId];
      secrets.delete(playerId);
      return settleExtraGame(ctx, room, player, 'domino-boteco', state, {
        bet: active.bet,
        payout,
        isAllIn: active.isAllIn,
        multiplier: mult,
        headline: won
          ? `🔒 JOGO TRANCADO! Seus pontos (${pSum}) bateram Zé (${zSum})! Levou ${payout} 🪙!`
          : push
            ? `🔒 JOGO TRANCADO EMPATADO (${pSum}×${zSum})! Apostas devolvidas.`
            : `🔒 JOGO TRANCADO! Zé tinha menos pontos (${zSum} contra ${pSum})!`,
        details: { board: active.board, pSum, zSum },
      });
    }
    return runZeTurn(active, sec, 'Você passou a vez.');
  }

  return { ok: false, error: 'Ação inválida no Dominó de Boteco.' };
}
