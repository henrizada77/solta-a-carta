import {
  ALL_GAME_IDS,
  HOT_TABLE_INTERVAL_SECONDS,
  RULE_CARDS,
  TABLE_POSITIONS,
  VAULT_EVENT_INTERVAL_SECONDS,
  type AckResponse,
  type MatchAct,
  type PodiumEntry,
  type TrophyAward,
  type VaultEventKind,
  type VaultEventState,
} from '@cassino/shared';
import {
  applyChipDelta,
  applyTurtleTaxes,
  checkEquityRecovery,
  checkLoanDeadlines,
  tickRescueWindow,
} from './economy.js';
import { startBlackjackBetting, tickBlackjack } from './games/blackjack.js';
import { startRocketBetting, tickRocket } from './games/rocket.js';
import { startRouletteBetting, tickRoulette } from './games/roulette.js';
import {
  broadcastRoomState,
  pickRandom,
  pushFeed,
  recomputeNetWorth,
  speakDono,
  updatePlayerTitle,
} from './helpers.js';
import {
  assignContractsForRoom,
  clearRoomContracts,
  getPlayerContract,
} from './contracts.js';
import type { ServerContext, ServerRoom } from './types.js';

const VAULT_EVENT_KINDS: readonly VaultEventKind[] = [
  'high_card',
  'vault_dice',
  'blind_auction',
  'button_rush',
];

const VAULT_EVENT_META: Record<
  VaultEventKind,
  { title: string; description: string }
> = {
  high_card: {
    title: 'Duelo de Carta Alta',
    description: 'Puxe 1 carta secreta do baralho do Dono. A maior carta leva o prêmio do Cofre!',
  },
  vault_dice: {
    title: 'Dado do Cofre',
    description: 'Role 2 dados de boteco! A maior soma leva a bolada do Cofre Central!',
  },
  blind_auction: {
    title: 'Leilão às Cegas',
    description: 'Dê um lance secreto de fichas. Quem der o maior lance paga ao Cofre e leva o prêmio!',
  },
  button_rush: {
    title: 'Corrida do Botão',
    description: 'Clique o mais rápido possível durante 30s! Quem bater mais vezes leva o Cofre!',
  },
};

const ACTIVITY_WINDOW_MS = 45_000;
const VAULT_DURATION_MS = 30_000;
const VAULT_REVEAL_PAUSE_MS = 3_500;
const RULE_VOTE_DURATION_MS = 15_000;

const lastRoundsBetByRoom = new WeakMap<ServerRoom, Map<string, number>>();
const lastActivityCheckByRoom = new WeakMap<ServerRoom, number>();
const vaultRevealUntilByRoom = new WeakMap<ServerRoom, number>();

function getVaultIntervalMs(room: ServerRoom): number {
  const baseSec =
    room.state.config.mode === 'fast'
      ? Math.round(VAULT_EVENT_INTERVAL_SECONDS * 0.75)
      : VAULT_EVENT_INTERVAL_SECONDS;
  return baseSec * 1000;
}

function getHotTableIntervalMs(room: ServerRoom): number {
  const baseSec =
    room.state.config.mode === 'fast'
      ? Math.round(HOT_TABLE_INTERVAL_SECONDS * 0.75)
      : HOT_TABLE_INTERVAL_SECONDS;
  return baseSec * 1000;
}

export function startMatchTimers(ctx: ServerContext, room: ServerRoom, now: number): void {
  const { config } = room.state;
  room.state.phase = 'playing';
  room.state.startedAt = now;
  room.state.endsAt = now + config.durationSeconds * 1000;
  room.state.timeRemainingSeconds = config.durationSeconds;
  room.state.act = 1;
  room.state.vaultRound = 0;
  room.state.nextVaultAt = now + getVaultIntervalMs(room);
  room.state.podium = null;
  room.state.trophies = null;
  room.state.vaultEvent = null;
  room.state.activeRuleCard = null;
  room.state.pendingRuleVote = null;
  room.state.pendingDuels = [];
  room.state.activeDuel = null;

  assignContractsForRoom(ctx, room);
  rotateHotTable(ctx, room, now, false);

  startRouletteBetting(room, now, false);
  startBlackjackBetting(room, now, false);
  startRocketBetting(room, now, false);

  const snap = new Map<string, number>();
  for (const p of Object.values(room.state.players)) {
    snap.set(p.id, p.stats.roundsBet);
  }
  lastRoundsBetByRoom.set(room, snap);
  lastActivityCheckByRoom.set(room, now);
  room.lastRuleVoteAt = now;

  pushFeed(ctx, room, 'system', 'Partida iniciada! Façam suas apostas no Boteco Neon!');
  speakDono(ctx, room, 'hotTable', 'SEJAM BEM-VINDOS! SOLTA A CARTA QUE A BANCA TÁ ABERTA!');
  broadcastRoomState(ctx, room);
}

function rotateHotTable(
  ctx: ServerContext,
  room: ServerRoom,
  now: number,
  announce = true,
): void {
  const candidates = ALL_GAME_IDS.filter((t) => t !== room.state.hotTable);
  const chosen = pickRandom(candidates);
  room.state.hotTable = chosen;
  room.state.hotTableEndsAt = now + getHotTableIntervalMs(room);

  if (announce) {
    const label = TABLE_POSITIONS[chosen]?.label ?? chosen;
    speakDono(ctx, room, 'hotTable');
    pushFeed(
      ctx,
      room,
      'dono',
      `MESA QUENTE! ${label} agora alimenta o Cofre em 2x e dá bônus de resenha!`,
    );
    broadcastRoomState(ctx, room);
  }
}

function computeMatchAct(room: ServerRoom, now: number): MatchAct {
  const startedAt = room.state.startedAt ?? now;
  const endsAt = room.state.endsAt ?? now + 1;
  const total = Math.max(1, endsAt - startedAt);
  const progress = Math.min(1, Math.max(0, (now - startedAt) / total));
  if (progress < 0.25) return 1;
  if (progress < 0.75) return 2;
  return 3;
}

function openVaultEvent(ctx: ServerContext, room: ServerRoom, now: number): void {
  const kindIndex = room.state.vaultRound % VAULT_EVENT_KINDS.length;
  const kind = VAULT_EVENT_KINDS[kindIndex]!;
  const meta = VAULT_EVENT_META[kind];
  const pot = room.state.vaultChips;
  const isAct3 = room.state.act === 3;
  const minSeed = isAct3 ? 300 : 150;
  const rawShare = isAct3 ? pot : Math.floor(pot * 0.5);
  const prizePool = Math.max(minSeed, rawShare);

  const eventState: VaultEventState = {
    active: true,
    roundNumber: room.state.vaultRound + 1,
    kind,
    title: meta.title,
    description: meta.description,
    pot,
    prizePool,
    endsAt: now + VAULT_DURATION_MS,
    participants: {},
    winnerId: null,
    winnerName: null,
    resolved: false,
  };

  room.state.phase = 'vault_event';
  room.state.vaultEvent = eventState;
  vaultRevealUntilByRoom.delete(room);

  ctx.io.to(room.state.code).emit('vault:update', eventState);
  speakDono(ctx, room, 'vaultStart');
  pushFeed(
    ctx,
    room,
    'vault',
    `RODADA DE COFRE #${eventState.roundNumber}: ${meta.title} valendo ${prizePool} 🪙!`,
  );
  broadcastRoomState(ctx, room);
}

export function submitVaultChoice(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  choice: number | string,
): AckResponse {
  if (room.state.phase !== 'vault_event' || !room.state.vaultEvent?.active) {
    return { ok: false, error: 'Nenhum Evento do Cofre ativo no momento.' };
  }
  const ev = room.state.vaultEvent;
  if (ev.resolved) {
    return { ok: false, error: 'Evento do Cofre já foi encerrado!' };
  }

  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const existing = ev.participants[playerId];
  if (ev.kind !== 'button_rush' && existing) {
    return { ok: false, error: 'Você já enviou sua jogada neste Cofre!' };
  }

  const now = Date.now();
  if (ev.kind === 'high_card') {
    const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const suits = ['♣', '♦', '♥', '♠'];
    const rIdx = Math.floor(Math.random() * ranks.length);
    const sIdx = Math.floor(Math.random() * suits.length);
    const cardLabel = `${ranks[rIdx]}${suits[sIdx]}`;
    const score = (rIdx + 2) * 10 + sIdx;
    ev.participants[playerId] = {
      playerId,
      playerName: player.name,
      choice: cardLabel,
      submittedAt: now,
      score,
      revealed: true,
    };
  } else if (ev.kind === 'vault_dice') {
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const sum = d1 + d2;
    ev.participants[playerId] = {
      playerId,
      playerName: player.name,
      choice: `${d1} + ${d2} = ${sum}`,
      submittedAt: now,
      score: sum + Math.random() * 0.01,
      revealed: true,
    };
  } else if (ev.kind === 'blind_auction') {
    const bid = Math.trunc(Number(choice));
    if (!Number.isFinite(bid) || bid < 0 || bid > player.chips) {
      return { ok: false, error: 'Lance inválido para sua banca.' };
    }
    ev.participants[playerId] = {
      playerId,
      playerName: player.name,
      choice: bid,
      submittedAt: now,
      score: bid,
      revealed: false,
    };
  } else if (ev.kind === 'button_rush') {
    const nextCount = (existing?.score ?? 0) + 1;
    ev.participants[playerId] = {
      playerId,
      playerName: player.name,
      choice: `${nextCount} cliques`,
      submittedAt: existing?.submittedAt ?? now,
      score: nextCount,
      revealed: true,
    };
  }

  ctx.io.to(room.state.code).emit('vault:update', ev);
  broadcastRoomState(ctx, room);

  if (ev.kind !== 'button_rush') {
    const connectedIds = Object.values(room.state.players)
      .filter((p) => p.connected)
      .map((p) => p.id);
    if (connectedIds.length > 0 && connectedIds.every((id) => Boolean(ev.participants[id]))) {
      resolveVaultEvent(ctx, room, now);
    }
  }

  return { ok: true };
}

function resolveVaultEvent(ctx: ServerContext, room: ServerRoom, now: number): void {
  const ev = room.state.vaultEvent;
  if (!ev || ev.resolved) return;

  ev.resolved = true;
  for (const entry of Object.values(ev.participants)) {
    entry.revealed = true;
  }

  const entries = Object.values(ev.participants);
  let winnerEntry = null;

  if (ev.kind === 'blind_auction') {
    const validBids = entries
      .filter((e) => {
        const p = room.state.players[e.playerId];
        const bid = Number(e.score ?? 0);
        return Boolean(p && bid > 0 && p.chips >= bid);
      })
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || (a.submittedAt ?? 0) - (b.submittedAt ?? 0));
    winnerEntry = validBids[0] ?? null;

    if (winnerEntry) {
      const bidAmount = Math.trunc(winnerEntry.score ?? 0);
      applyChipDelta(room, winnerEntry.playerId, -bidAmount, 'vault_bid');
      room.state.vaultChips += bidAmount;
    }
  } else {
    const sorted = [...entries].sort(
      (a, b) => (b.score ?? 0) - (a.score ?? 0) || (a.submittedAt ?? 0) - (b.submittedAt ?? 0),
    );
    winnerEntry = sorted[0] ?? null;
  }

  if (winnerEntry) {
    ev.winnerId = winnerEntry.playerId;
    ev.winnerName = winnerEntry.playerName;
    const winner = room.state.players[winnerEntry.playerId];
    const vaultDeduction = Math.min(room.state.vaultChips, ev.prizePool);
    room.state.vaultChips = Math.max(0, room.state.vaultChips - vaultDeduction);

    if (winner) {
      applyChipDelta(room, winner.id, ev.prizePool, 'vault_prize');
      winner.stats.vaultWins += 1;
      checkEquityRecovery(ctx, room, winner.id);
      updatePlayerTitle(room, winner);
    }

    speakDono(ctx, room, 'win');
    pushFeed(
      ctx,
      room,
      'vault',
      `${winnerEntry.playerName} venceu o Cofre (${ev.title}) e levou ${ev.prizePool} 🪙!`,
      { actorId: winnerEntry.playerId, actorName: winnerEntry.playerName, amount: ev.prizePool },
    );
  } else {
    pushFeed(ctx, room, 'vault', `Ninguém levou o Cofre (${ev.title})! O prêmio ficou acumulado.`);
  }

  ctx.io.to(room.state.code).emit('vault:update', ev);
  broadcastRoomState(ctx, room);
  vaultRevealUntilByRoom.set(room, now + VAULT_REVEAL_PAUSE_MS);
}

function finishVaultEventTransition(ctx: ServerContext, room: ServerRoom, now: number): void {
  room.state.vaultEvent = null;
  room.state.vaultRound += 1;
  vaultRevealUntilByRoom.delete(room);

  if (room.state.activeRuleCard) {
    room.state.activeRuleCard.remainingRounds -= 1;
    if (room.state.activeRuleCard.remainingRounds <= 0) {
      pushFeed(
        ctx,
        room,
        'rule',
        `Carta de Regra "${room.state.activeRuleCard.title}" expirou!`,
      );
      room.state.activeRuleCard = null;
    }
  }

  checkLoanDeadlines(ctx, room);
  applyTurtleTaxes(ctx, room);

  if (room.state.vaultRound >= room.state.config.maxVaultRounds) {
    finishMatch(ctx, room);
    return;
  }

  room.state.phase = 'playing';
  room.state.nextVaultAt = now + getVaultIntervalMs(room);

  // Refresh table phase deadlines cleanly so paused tables don't immediately auto-timeout
  if (room.state.tables.roulette.phase === 'betting') {
    room.state.tables.roulette.phaseEndsAt = now + 15_000;
  }
  if (room.state.tables.blackjack.phase === 'betting') {
    room.state.tables.blackjack.phaseEndsAt = now + 12_000;
  } else if (room.state.tables.blackjack.phase === 'player_turns') {
    room.state.tables.blackjack.phaseEndsAt = now + 20_000;
  }
  if (room.state.tables.rocket.phase === 'betting') {
    room.state.tables.rocket.phaseEndsAt = now + 10_000;
  }

  if (!room.state.activeRuleCard && !room.state.pendingRuleVote && room.state.act >= 2) {
    openRuleVote(ctx, room, now);
  }

  broadcastRoomState(ctx, room);
}

export function openRuleVote(ctx: ServerContext, room: ServerRoom, now: number): void {
  if (room.state.pendingRuleVote || room.state.activeRuleCard) return;
  const template = pickRandom(RULE_CARDS);
  const voteState = {
    card: {
      ...template,
      remainingRounds: template.durationRounds,
    },
    expiresAt: now + RULE_VOTE_DURATION_MS,
    votes: {},
  };
  room.state.pendingRuleVote = voteState;
  room.lastRuleVoteAt = now;

  ctx.io.to(room.state.code).emit('rule:vote_open', voteState);
  pushFeed(
    ctx,
    room,
    'rule',
    `Carta de Regra em votação: "${template.title}" — ${template.description}`,
  );
  broadcastRoomState(ctx, room);
}

export function voteRuleCard(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  accept: boolean,
): AckResponse {
  const vote = room.state.pendingRuleVote;
  if (!vote) {
    return { ok: false, error: 'Nenhuma Carta de Regra em votação.' };
  }
  if (!room.state.players[playerId]) {
    return { ok: false, error: 'Jogador não encontrado.' };
  }

  vote.votes[playerId] = accept;
  broadcastRoomState(ctx, room);

  const connected = Object.values(room.state.players).filter((p) => p.connected);
  if (connected.length > 0 && connected.every((p) => vote.votes[p.id] !== undefined)) {
    resolveRuleVote(ctx, room);
  }
  return { ok: true };
}

function resolveRuleVote(ctx: ServerContext, room: ServerRoom): void {
  const vote = room.state.pendingRuleVote;
  if (!vote) return;

  let yes = 0;
  let no = 0;
  for (const v of Object.values(vote.votes)) {
    if (v) yes += 1;
    else no += 1;
  }

  room.state.pendingRuleVote = null;

  if (yes > 0 && yes >= no) {
    room.state.activeRuleCard = { ...vote.card };
    pushFeed(
      ctx,
      room,
      'rule',
      `Carta de Regra APROVADA (${yes}x${no}): "${vote.card.title}" está valendo!`,
    );
  } else {
    pushFeed(
      ctx,
      room,
      'rule',
      `Regra de fora de hora! "${vote.card.title}" foi CANCELADA pela mesa!`,
    );
  }

  broadcastRoomState(ctx, room);
}

export function finishMatch(ctx: ServerContext, room: ServerRoom): void {
  if (room.state.phase === 'finished') return;

  room.state.phase = 'finished';
  room.state.timeRemainingSeconds = 0;
  room.state.activeRescue = null;
  room.state.vaultEvent = null;
  room.state.pendingRuleVote = null;
  room.state.pendingDuels = [];
  room.state.activeDuel = null;

  const players = Object.values(room.state.players);
  const revealedContracts = new Map<
    string,
    { title: string; emoji: string; completed: boolean; rewardChips: number }
  >();

  for (const p of players) {
    const c = getPlayerContract(room, p.id);
    if (!c) continue;
    revealedContracts.set(p.id, {
      title: c.title,
      emoji: c.emoji,
      completed: c.completed,
      rewardChips: c.completed ? c.rewardChips : 0,
    });
    if (c.completed) {
      applyChipDelta(room, p.id, c.rewardChips, 'allin_bounty');
      p.zoeiraStars += c.rewardStars;
      recomputeNetWorth(p);
      pushFeed(
        ctx,
        room,
        'win',
        `🕵️ CONTRATO REVELADO! ${p.name} cumpriu "${c.title}" e faturou +${c.rewardChips} 🪙!`,
        { actorId: p.id, actorName: p.name, amount: c.rewardChips },
      );
    }
  }
  clearRoomContracts(room);

  const sorted = [...players].sort((a, b) => {
    const netA = a.chips - a.rebirthDebt;
    const netB = b.chips - b.rebirthDebt;
    if (netB !== netA) return netB - netA;
    if (b.chips !== a.chips) return b.chips - a.chips;
    return b.stats.totalWon - a.stats.totalWon;
  });

  const trophies: TrophyAward[] = [];
  const trophyBonusByPlayer = new Map<string, number>();

  const grantTrophy = (
    id: string,
    title: string,
    description: string,
    winnerId: string,
    winnerName: string,
    rewardStars: number,
    statLabel: string,
  ) => {
    trophies.push({ id, title, description, winnerId, winnerName, rewardStars, statLabel });
    trophyBonusByPlayer.set(winnerId, (trophyBonusByPlayer.get(winnerId) ?? 0) + rewardStars);
  };

  const topAllIn = [...players]
    .filter((p) => p.stats.allInWins > 0)
    .sort((a, b) => b.stats.allInWins - a.stats.allInWins)[0];
  if (topAllIn) {
    grantTrophy(
      'king-allin',
      'Rei/Rainha do All-in',
      'Mais all-ins vencedores na partida.',
      topAllIn.id,
      topAllIn.name,
      50,
      `${topAllIn.stats.allInWins} all-ins vencidos`,
    );
  }

  const topLost = [...players]
    .filter((p) => p.stats.totalLost > 0)
    .sort((a, b) => b.stats.totalLost - a.stats.totalLost)[0];
  if (topLost) {
    grantTrophy(
      'heavy-hand',
      'Mão Pesada',
      'Maior doador(a) voluntário(a) pro Cofre Central.',
      topLost.id,
      topLost.name,
      40,
      `${topLost.stats.totalLost} 🪙 perdidos`,
    );
  }

  const topExplorer = [...players]
    .filter((p) => p.stats.tablesVisited.length > 0)
    .sort((a, b) => b.stats.tablesVisited.length - a.stats.tablesVisited.length)[0];
  if (topExplorer) {
    grantTrophy(
      'table-hunter',
      'Caçador(a) de Mesa',
      'Passou pela maior quantidade de mesas diferentes.',
      topExplorer.id,
      topExplorer.name,
      40,
      `${topExplorer.stats.tablesVisited.length}/${ALL_GAME_IDS.length} mesas`,
    );
  }

  const topVault = [...players]
    .filter((p) => p.stats.vaultWins > 0)
    .sort((a, b) => b.stats.vaultWins - a.stats.vaultWins)[0];
  if (topVault) {
    grantTrophy(
      'vault-boss',
      'Dono(a) do Cofre',
      'Mais vitórias nos Eventos do Cofre Central.',
      topVault.id,
      topVault.name,
      50,
      `${topVault.stats.vaultWins} cofres levados`,
    );
  }

  const podium: PodiumEntry[] = sorted.map((p, idx) => {
    const rank = idx + 1;
    const rankStars = rank === 1 ? 150 : rank === 2 ? 100 : rank === 3 ? 75 : 50;
    const earnedStars = rankStars + (trophyBonusByPlayer.get(p.id) ?? 0);
    p.zoeiraStars += earnedStars;
    return {
      rank,
      playerId: p.id,
      playerName: p.name,
      avatar: p.avatar,
      chips: p.chips,
      rebirthDebt: p.rebirthDebt,
      finalBankroll: p.chips - p.rebirthDebt,
      earnedStars,
      title: p.title,
      contractBonus: revealedContracts.get(p.id),
    };
  });

  room.state.podium = podium;
  room.state.trophies = trophies;

  const champ = podium[0];
  if (champ) {
    speakDono(
      ctx,
      room,
      'win',
      `FIM DE JOGO! ${champ.playerName} levou a noite com ${champ.finalBankroll} 🪙 de Banca Final!`,
    );
  }
  pushFeed(ctx, room, 'system', 'Partida encerrada! Confira o Pódio Final e suas Estrelas ⭐!');

  ctx.io.to(room.state.code).emit('match:finished', { podium, trophies });
  broadcastRoomState(ctx, room);
}

export function tickRoomSecond(ctx: ServerContext, room: ServerRoom, now: number): void {
  const { phase } = room.state;
  if (phase === 'lobby' || phase === 'finished') return;

  // Clear expired active emotes
  let emoteCleared = false;
  for (const player of Object.values(room.state.players)) {
    if (player.activeEmote && now >= player.activeEmote.expiresAt) {
      player.activeEmote = null;
      emoteCleared = true;
    }
  }
  if (emoteCleared) {
    broadcastRoomState(ctx, room);
  }

  if (room.state.pendingDuels.length > 0) {
    const before = room.state.pendingDuels.length;
    room.state.pendingDuels = room.state.pendingDuels.filter((d) => d.expiresAt > now);
    if (room.state.pendingDuels.length !== before) {
      broadcastRoomState(ctx, room);
    }
  }

  tickRescueWindow(ctx, room, now);

  if (room.state.endsAt) {
    const remaining = Math.max(0, Math.ceil((room.state.endsAt - now) / 1000));
    room.state.timeRemainingSeconds = remaining;
    if (remaining <= 0) {
      finishMatch(ctx, room);
      return;
    }
  }

  const nextAct = computeMatchAct(room, now);
  if (nextAct !== room.state.act) {
    room.state.act = nextAct;
    const actMsg =
      nextAct === 2
        ? 'ATO 2 — CAOS! Mesas Quentes, Empréstimos e Cartas de Regra liberados!'
        : 'ATO 3 — HORA DO ALL-IN! O Cofre Final paga tudo — ninguém segura vantagem!';
    speakDono(ctx, room, 'hotTable', actMsg);
    pushFeed(ctx, room, 'system', actMsg);
    broadcastRoomState(ctx, room);
  }

  if (room.state.pendingRuleVote && now >= room.state.pendingRuleVote.expiresAt) {
    resolveRuleVote(ctx, room);
  }

  if (phase === 'vault_event') {
    const revealUntil = vaultRevealUntilByRoom.get(room);
    if (revealUntil !== undefined) {
      if (now >= revealUntil) {
        finishVaultEventTransition(ctx, room, now);
      }
      return;
    }
    const ev = room.state.vaultEvent;
    if (ev && !ev.resolved && now >= ev.endsAt) {
      resolveVaultEvent(ctx, room, now);
    }
    return;
  }

  // phase === 'playing'
  if (room.state.hotTableEndsAt && now >= room.state.hotTableEndsAt) {
    rotateHotTable(ctx, room, now, true);
  }

  if (
    !room.state.activeRuleCard &&
    !room.state.pendingRuleVote &&
    room.state.act >= 2 &&
    now - room.lastRuleVoteAt >= 120_000
  ) {
    openRuleVote(ctx, room, now);
  }

  // Activity window -> Turtle Tax check every 45s
  const lastActCheck = lastActivityCheckByRoom.get(room) ?? now;
  if (now - lastActCheck >= ACTIVITY_WINDOW_MS) {
    lastActivityCheckByRoom.set(room, now);
    let snap = lastRoundsBetByRoom.get(room);
    if (!snap) {
      snap = new Map();
      lastRoundsBetByRoom.set(room, snap);
    }
    for (const p of Object.values(room.state.players)) {
      if (!p.connected) continue;
      const prev = snap.get(p.id) ?? 0;
      if (p.stats.roundsBet === prev && p.chips > 0) {
        p.stats.roundsWithoutBet += 1;
      } else {
        p.stats.roundsWithoutBet = 0;
      }
      snap.set(p.id, p.stats.roundsBet);
    }
    applyTurtleTaxes(ctx, room);
  }

  // Trigger Vault Event on interval (avoid interrupting active rocket flight or roulette spin)
  if (room.state.nextVaultAt && now >= room.state.nextVaultAt) {
    const rocketFlying = room.state.tables.rocket.phase === 'flying';
    const rouletteSpinning = room.state.tables.roulette.phase === 'spinning';
    const bjBusy =
      room.state.tables.blackjack.phase === 'player_turns' ||
      room.state.tables.blackjack.phase === 'dealer_turn';

    if (!rocketFlying && !rouletteSpinning && !bjBusy) {
      openVaultEvent(ctx, room, now);
      return;
    }
  }

  tickRoulette(ctx, room, now);
  tickBlackjack(ctx, room, now);
}

export function startMatchLoops(ctx: ServerContext, cleanupExpiredSessions: (now: number) => void): () => void {
  const fastTimer = setInterval(() => {
    const now = Date.now();
    for (const room of ctx.rooms.values()) {
      if (room.state.phase === 'playing') {
        tickRocket(ctx, room, now);
      }
    }
  }, 100);

  const secondTimer = setInterval(() => {
    const now = Date.now();
    cleanupExpiredSessions(now);
    for (const room of ctx.rooms.values()) {
      tickRoomSecond(ctx, room, now);
    }
  }, 1000);

  return () => {
    clearInterval(fastTimer);
    clearInterval(secondTimer);
  };
}
