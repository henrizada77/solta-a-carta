import {
  HOUSE_LOAN_AMOUNT,
  HOUSE_LOAN_DEADLINE_ROUNDS,
  HOUSE_LOAN_REPAY_AMOUNT,
  HOUSE_LOAN_THRESHOLD,
  REBIRTH_CHIPS,
  RESCUE_CREDITOR_MIN_CHIPS,
  RESCUE_DEADLINE_ROUNDS,
  RESCUE_MAX_OFFER,
  RESCUE_MIN_OFFER,
  RESCUE_RECOVERY_TARGET,
  RESCUE_WINDOW_SECONDS,
  TURTLE_IDLE_ROUNDS,
  TURTLE_TAX_RATE,
  VAULT_LOSS_SHARE,
  type AckResponse,
  type LoanContract,
  type MvpTableId,
  type PlayerState,
  type RescueClause,
} from '@cassino/shared';
import {
  broadcastRoomState,
  hasActiveTableBets,
  makeId,
  pushFeed,
  recomputeNetWorth,
  speakDono,
  updatePlayerTitle,
} from './helpers.js';
import type { ServerContext, ServerRoom } from './types.js';
import { progressContract } from './contracts.js';

export type LedgerReason =
  | 'bet_stake'
  | 'game_win'
  | 'game_push'
  | 'allin_bounty'
  | 'vault_prize'
  | 'vault_bid'
  | 'house_loan'
  | 'loan_repay'
  | 'rescue_transfer'
  | 'rebirth'
  | 'turtle_tax'
  | 'garnish_transfer'
  | 'equity_settlement'
  | 'duel_sidebet';

/**
 * Single authoritative ledger function for ALL chip mutations on a player.
 * Never lets player.chips drop below 0 and keeps netWorth / hasBrokeHat / titles synced.
 */
export function applyChipDelta(
  room: ServerRoom,
  playerId: string,
  delta: number,
  _reason: LedgerReason,
): number {
  const player = room.state.players[playerId];
  if (!player) return 0;

  const rounded = Math.trunc(delta);
  const nextChips = Math.max(0, player.chips + rounded);
  const actualDelta = nextChips - player.chips;
  player.chips = nextChips;

  recomputeNetWorth(player);
  updatePlayerTitle(room, player);
  return actualDelta;
}

/**
 * Transfers chips atomically from one player to another via the single ledger.
 */
export function transferChips(
  room: ServerRoom,
  fromPlayerId: string,
  toPlayerId: string,
  amount: number,
  reason: LedgerReason,
): number {
  const from = room.state.players[fromPlayerId];
  const to = room.state.players[toPlayerId];
  if (!from || !to || amount <= 0) return 0;

  const actualTaken = -applyChipDelta(room, fromPlayerId, -Math.min(from.chips, Math.trunc(amount)), reason);
  if (actualTaken <= 0) return 0;
  applyChipDelta(room, toPlayerId, actualTaken, reason);
  return actualTaken;
}

/**
 * Feeds the Central Vault from a table loss (15% base, 2x on Hot Table and/or Cofre Turbinado).
 */
export function contributeLossToVault(
  room: ServerRoom,
  tableId: MvpTableId,
  lossAmount: number,
): number {
  if (lossAmount <= 0) return 0;
  let share = VAULT_LOSS_SHARE;
  if (room.state.hotTable === tableId) {
    share *= 2;
  }
  if (room.state.activeRuleCard?.id === 'double-vault') {
    share *= 2;
  }
  const contribution = Math.max(1, Math.round(lossAmount * share));
  room.state.vaultChips += contribution;
  return contribution;
}

/**
 * Grants the 1x House Loan (Agiota Oficial: 500 chips, 650 repay in 3 vault rounds).
 */
export function takeHouseLoan(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): AckResponse<LoanContract> {
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };
  if (room.state.phase === 'finished') {
    return { ok: false, error: 'Partida encerrada.' };
  }
  if (player.houseLoanUsed) {
    return { ok: false, error: 'Você já usou o Empréstimo do Dono nesta partida!' };
  }
  if (player.chips >= HOUSE_LOAN_THRESHOLD) {
    return {
      ok: false,
      error: `Disponível apenas com menos de ${HOUSE_LOAN_THRESHOLD} 🪙.`,
    };
  }

  const activeDebts = room.state.loans.filter(
    (l) => l.debtorId === playerId && (l.status === 'active' || l.status === 'defaulted'),
  );
  if (activeDebts.length >= 2) {
    return { ok: false, error: 'Limite de 2 empréstimos ativos atingido.' };
  }

  player.houseLoanUsed = true;
  applyChipDelta(room, playerId, HOUSE_LOAN_AMOUNT, 'house_loan');

  const contract: LoanContract = {
    id: makeId('loan'),
    kind: 'house',
    creditorId: 'HOUSE',
    creditorName: 'Agiota Oficial (Dono da Casa)',
    debtorId: player.id,
    debtorName: player.name,
    principal: HOUSE_LOAN_AMOUNT,
    amountOwed: HOUSE_LOAN_REPAY_AMOUNT,
    amountPaid: 0,
    createdAtVaultRound: room.state.vaultRound,
    dueAtVaultRound: room.state.vaultRound + HOUSE_LOAN_DEADLINE_ROUNDS,
    status: 'active',
  };
  room.state.loans.push(contract);

  pushFeed(
    ctx,
    room,
    'loan',
    `${player.name} pegou ${HOUSE_LOAN_AMOUNT} 🪙 com o Agiota Oficial (devolve ${HOUSE_LOAN_REPAY_AMOUNT} 🪙)!`,
    { actorId: player.id, actorName: player.name, amount: HOUSE_LOAN_AMOUNT },
  );
  broadcastRoomState(ctx, room);
  return { ok: true, data: contract };
}

/**
 * Repays part or all of an active/defaulted loan.
 */
export function repayLoan(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  loanId: string,
  requestedAmount?: number,
): AckResponse {
  const player = room.state.players[playerId];
  if (!player) return { ok: false, error: 'Jogador não encontrado.' };

  const loan = room.state.loans.find((l) => l.id === loanId);
  if (!loan) return { ok: false, error: 'Empréstimo não encontrado.' };
  if (loan.debtorId !== playerId) return { ok: false, error: 'Esse empréstimo não é seu.' };
  if (loan.status !== 'active' && loan.status !== 'defaulted') {
    return { ok: false, error: 'Este empréstimo já foi encerrado.' };
  }
  if (player.chips <= 0) {
    return { ok: false, error: 'Você está sem fichas para pagar.' };
  }

  const desired = requestedAmount && requestedAmount > 0 ? Math.trunc(requestedAmount) : loan.amountOwed;
  const pay = Math.min(desired, loan.amountOwed, player.chips);
  if (pay <= 0) return { ok: false, error: 'Valor inválido para pagamento.' };

  if (loan.creditorId === 'HOUSE') {
    applyChipDelta(room, playerId, -pay, 'loan_repay');
  } else {
    transferChips(room, playerId, loan.creditorId, pay, 'loan_repay');
  }

  loan.amountPaid += pay;
  loan.amountOwed = Math.max(0, loan.amountOwed - pay);

  if (loan.amountOwed === 0) {
    loan.status = 'paid';
    loan.penalty = null;
    loan.penaltyRoundsLeft = 0;
  }

  updatePlayerTitle(room, player);

  pushFeed(
    ctx,
    room,
    'loan',
    loan.status === 'paid'
      ? `${player.name} quitou a dívida com ${loan.creditorName}!`
      : `${player.name} pagou ${pay} 🪙 para ${loan.creditorName} (resta ${loan.amountOwed} 🪙).`,
    { actorId: player.id, actorName: player.name, amount: pay },
  );

  broadcastRoomState(ctx, room);
  checkBankruptcy(ctx, room, playerId);
  return { ok: true };
}

/**
 * Creditor forgives a P2P/Rescue loan.
 */
export function forgiveLoan(
  ctx: ServerContext,
  room: ServerRoom,
  creditorId: string,
  loanId: string,
): AckResponse {
  const loan = room.state.loans.find((l) => l.id === loanId);
  if (!loan) return { ok: false, error: 'Empréstimo não encontrado.' };
  if (loan.creditorId !== creditorId) {
    return { ok: false, error: 'Apenas o credor pode perdoar essa dívida.' };
  }
  if (loan.status !== 'active' && loan.status !== 'defaulted') {
    return { ok: false, error: 'Empréstimo já encerrado.' };
  }

  loan.status = 'forgiven';
  loan.amountOwed = 0;
  loan.penalty = null;
  loan.penaltyRoundsLeft = 0;

  const debtor = room.state.players[loan.debtorId];
  if (debtor) {
    updatePlayerTitle(room, debtor);
  }

  pushFeed(
    ctx,
    room,
    'loan',
    `${loan.creditorName} perdoou a dívida de ${loan.debtorName}: "tá perdoado, mas não esquece!"`,
    { actorId: creditorId, actorName: loan.creditorName },
  );

  broadcastRoomState(ctx, room);
  return { ok: true };
}

/**
 * Checks if a player went bankrupt (0 chips and no pending bets) and opens the 15s Rescue Window.
 */
export function checkBankruptcy(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  if (room.state.phase === 'finished' || room.state.phase === 'lobby') return;
  const player = room.state.players[playerId];
  if (!player || !player.connected) return;
  if (player.chips > 0) return;
  if (hasActiveTableBets(room, playerId)) return;

  if (room.state.activeRescue?.debtorId === playerId) return;
  if (room.pendingBankruptIds.includes(playerId)) return;

  if (room.state.activeRescue) {
    room.pendingBankruptIds.push(playerId);
    return;
  }

  openRescueWindow(ctx, room, player);
}

function openRescueWindow(ctx: ServerContext, room: ServerRoom, debtor: PlayerState): void {
  debtor.stats.bankruptcies += 1;
  updatePlayerTitle(room, debtor);

  const windowState = {
    debtorId: debtor.id,
    debtorName: debtor.name,
    expiresAt: Date.now() + RESCUE_WINDOW_SECONDS * 1000,
    offers: [],
  };
  room.state.activeRescue = windowState;

  ctx.io.to(room.state.code).emit('rescue:open', windowState);
  speakDono(ctx, room, 'bankrupt');
  pushFeed(
    ctx,
    room,
    'rescue',
    `${debtor.name} ZEROU A BANCA! Janela de Resgate aberta por ${RESCUE_WINDOW_SECONDS}s!`,
    { actorId: debtor.id, actorName: debtor.name },
  );
  broadcastRoomState(ctx, room);
}

export function offerRescue(
  ctx: ServerContext,
  room: ServerRoom,
  creditorId: string,
  debtorId: string,
  amount: number,
  clause: RescueClause,
): AckResponse {
  const rescue = room.state.activeRescue;
  if (!rescue || rescue.debtorId !== debtorId) {
    return { ok: false, error: 'Não há janela de resgate aberta para esse jogador.' };
  }
  if (creditorId === debtorId) {
    return { ok: false, error: 'Você não pode resgatar a si mesmo!' };
  }

  const creditor = room.state.players[creditorId];
  const debtor = room.state.players[debtorId];
  if (!creditor || !debtor) return { ok: false, error: 'Jogador não encontrado.' };

  if (creditor.chips < RESCUE_CREDITOR_MIN_CHIPS) {
    return {
      ok: false,
      error: `Precisa ter pelo menos ${RESCUE_CREDITOR_MIN_CHIPS} 🪙 para ser Agiota Amigo.`,
    };
  }

  const cleanAmount = Math.trunc(amount);
  if (cleanAmount < RESCUE_MIN_OFFER || cleanAmount > RESCUE_MAX_OFFER) {
    return {
      ok: false,
      error: `Oferta deve ser entre ${RESCUE_MIN_OFFER} e ${RESCUE_MAX_OFFER} 🪙.`,
    };
  }
  if (creditor.chips < cleanAmount) {
    return { ok: false, error: 'Fichas insuficientes.' };
  }

  const alreadyCreditor = room.state.loans.some(
    (l) =>
      l.creditorId === creditorId &&
      l.debtorId === debtorId &&
      (l.status === 'active' || l.status === 'defaulted'),
  );
  if (alreadyCreditor) {
    return { ok: false, error: 'Esse jogador já deve para você!' };
  }

  const debtorActiveLoans = room.state.loans.filter(
    (l) => l.debtorId === debtorId && (l.status === 'active' || l.status === 'defaulted'),
  );
  if (debtorActiveLoans.length >= 2) {
    return { ok: false, error: 'Devedor já atingiu o limite de 2 empréstimos ativos.' };
  }
  const hasActiveRescueLoan = debtorActiveLoans.some(
    (l) => l.kind === 'rescue_triple' || l.kind === 'rescue_equity',
  );
  if (hasActiveRescueLoan) {
    return { ok: false, error: 'Devedor já tem um Pacto de Resgate ativo.' };
  }

  // Replace previous offer from same creditor in this window if any
  rescue.offers = rescue.offers.filter((o) => o.creditorId !== creditorId);
  rescue.offers.push({
    id: makeId('offer'),
    creditorId,
    creditorName: creditor.name,
    debtorId,
    amount: cleanAmount,
    clause,
    createdAt: Date.now(),
  });

  ctx.io.to(room.state.code).emit('rescue:open', rescue);
  pushFeed(
    ctx,
    room,
    'rescue',
    `${creditor.name} ofereceu ${cleanAmount} 🪙 para salvar ${debtor.name} (${clause === 'triple' ? 'Cláusula 3x' : '50% Pós-Recuperação'})!`,
    { actorId: creditorId, actorName: creditor.name, amount: cleanAmount },
  );
  broadcastRoomState(ctx, room);
  return { ok: true };
}

export function respondRescue(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  offerId: string | undefined,
  accept: boolean,
): AckResponse {
  const rescue = room.state.activeRescue;
  if (!rescue || rescue.debtorId !== playerId) {
    return { ok: false, error: 'Nenhuma janela de resgate ativa para você.' };
  }

  const debtor = room.state.players[playerId];
  if (!debtor) return { ok: false, error: 'Jogador não encontrado.' };

  if (!accept) {
    if (offerId) {
      rescue.offers = rescue.offers.filter((o) => o.id !== offerId);
      if (rescue.offers.length > 0) {
        ctx.io.to(room.state.code).emit('rescue:open', rescue);
        broadcastRoomState(ctx, room);
        return { ok: true };
      }
    }
    applyAutomaticRebirth(ctx, room, debtor);
    return { ok: true };
  }

  const offer = offerId
    ? rescue.offers.find((o) => o.id === offerId)
    : rescue.offers[0];
  if (!offer) return { ok: false, error: 'Oferta não encontrada.' };

  const creditor = room.state.players[offer.creditorId];
  if (!creditor || creditor.chips < offer.amount) {
    rescue.offers = rescue.offers.filter((o) => o.id !== offer.id);
    return { ok: false, error: 'Credor não tem mais fichas suficientes.' };
  }

  transferChips(room, creditor.id, debtor.id, offer.amount, 'rescue_transfer');

  const contract: LoanContract =
    offer.clause === 'triple'
      ? {
          id: makeId('loan'),
          kind: 'rescue_triple',
          creditorId: creditor.id,
          creditorName: creditor.name,
          debtorId: debtor.id,
          debtorName: debtor.name,
          principal: offer.amount,
          amountOwed: offer.amount * 3,
          amountPaid: 0,
          createdAtVaultRound: room.state.vaultRound,
          dueAtVaultRound: room.state.vaultRound + RESCUE_DEADLINE_ROUNDS,
          status: 'active',
        }
      : {
          id: makeId('loan'),
          kind: 'rescue_equity',
          creditorId: creditor.id,
          creditorName: creditor.name,
          debtorId: debtor.id,
          debtorName: debtor.name,
          principal: offer.amount,
          amountOwed: Math.round(offer.amount * 1.5),
          amountPaid: 0,
          equityShare: 0.5,
          recoveryTarget: RESCUE_RECOVERY_TARGET,
          createdAtVaultRound: room.state.vaultRound,
          dueAtVaultRound: room.state.vaultRound + RESCUE_DEADLINE_ROUNDS,
          status: 'active',
        };

  room.state.loans.push(contract);
  room.state.activeRescue = null;

  progressContract(ctx, room, creditor.id, 'be_creditor', 1);

  ctx.io.to(room.state.code).emit('rescue:closed', {
    debtorId: debtor.id,
    outcome: 'rescued',
    creditorName: creditor.name,
  });
  speakDono(ctx, room, 'rescue');
  pushFeed(
    ctx,
    room,
    'rescue',
    `${debtor.name} aceitou o resgate de ${offer.amount} 🪙 de ${creditor.name}!`,
    { actorId: debtor.id, actorName: debtor.name, amount: offer.amount },
  );

  broadcastRoomState(ctx, room);
  flushNextPendingBankrupt(ctx, room);
  return { ok: true };
}

export function applyAutomaticRebirth(
  ctx: ServerContext,
  room: ServerRoom,
  debtor: PlayerState,
): void {
  room.state.activeRescue = null;
  debtor.rebirthDebt += REBIRTH_CHIPS;
  applyChipDelta(room, debtor.id, REBIRTH_CHIPS, 'rebirth');

  ctx.io.to(room.state.code).emit('rescue:closed', {
    debtorId: debtor.id,
    outcome: 'rebirth',
  });
  pushFeed(
    ctx,
    room,
    'rescue',
    `${debtor.name} recebeu Renascimento Automático de ${REBIRTH_CHIPS} 🪙 (+${REBIRTH_CHIPS} de débito na Banca Final).`,
    { actorId: debtor.id, actorName: debtor.name, amount: REBIRTH_CHIPS },
  );
  broadcastRoomState(ctx, room);
  flushNextPendingBankrupt(ctx, room);
}

function flushNextPendingBankrupt(ctx: ServerContext, room: ServerRoom): void {
  while (room.pendingBankruptIds.length > 0 && !room.state.activeRescue) {
    const nextId = room.pendingBankruptIds.shift()!;
    const p = room.state.players[nextId];
    if (p && p.connected && p.chips <= 0 && !hasActiveTableBets(room, nextId)) {
      openRescueWindow(ctx, room, p);
      break;
    }
  }
}

export function tickRescueWindow(ctx: ServerContext, room: ServerRoom, now: number): void {
  const rescue = room.state.activeRescue;
  if (!rescue) return;
  if (now >= rescue.expiresAt) {
    const debtor = room.state.players[rescue.debtorId];
    if (debtor && debtor.chips <= 0) {
      applyAutomaticRebirth(ctx, room, debtor);
    } else {
      room.state.activeRescue = null;
      broadcastRoomState(ctx, room);
      flushNextPendingBankrupt(ctx, room);
    }
  }
}

/**
 * Checks if debtor with an active 'rescue_equity' contract hit recoveryTarget (1000 chips).
 */
export function checkEquityRecovery(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
): void {
  const debtor = room.state.players[playerId];
  if (!debtor) return;

  const equityLoans = room.state.loans.filter(
    (l) =>
      l.debtorId === playerId &&
      l.kind === 'rescue_equity' &&
      l.status === 'active' &&
      debtor.chips >= (l.recoveryTarget ?? RESCUE_RECOVERY_TARGET),
  );

  for (const loan of equityLoans) {
    const share = loan.equityShare ?? 0.5;
    const payout = Math.floor(debtor.chips * share);
    if (payout > 0) {
      transferChips(room, debtor.id, loan.creditorId, payout, 'equity_settlement');
      loan.amountPaid += payout;
      loan.amountOwed = 0;
      loan.status = 'paid';
      updatePlayerTitle(room, debtor);

      pushFeed(
        ctx,
        room,
        'loan',
        `Sócio Majoritário! ${debtor.name} bateu a meta e transferiu ${payout} 🪙 (50%) para ${loan.creditorName}!`,
        { actorId: debtor.id, actorName: debtor.name, amount: payout },
      );
    }
  }
}

/**
 * Applies 40% profit garnish when a caloteiro wins with an active 'garnish' penalty.
 * Returns the actual amount garnished from netProfit.
 */
export function applyWinGarnish(
  ctx: ServerContext,
  room: ServerRoom,
  playerId: string,
  netProfit: number,
): number {
  if (netProfit <= 0) return 0;
  const player = room.state.players[playerId];
  if (!player) return 0;

  const garnishLoan = room.state.loans.find(
    (l) =>
      l.debtorId === playerId &&
      l.status === 'defaulted' &&
      l.penalty === 'garnish' &&
      (l.penaltyRoundsLeft ?? 0) > 0 &&
      l.amountOwed > 0,
  );
  if (!garnishLoan) return 0;

  const rawGarnish = Math.floor(netProfit * 0.4);
  const garnish = Math.min(rawGarnish, garnishLoan.amountOwed, player.chips);
  if (garnish <= 0) return 0;

  if (garnishLoan.creditorId === 'HOUSE') {
    applyChipDelta(room, playerId, -garnish, 'garnish_transfer');
  } else {
    transferChips(room, playerId, garnishLoan.creditorId, garnish, 'garnish_transfer');
  }

  garnishLoan.amountPaid += garnish;
  garnishLoan.amountOwed = Math.max(0, garnishLoan.amountOwed - garnish);
  garnishLoan.penaltyRoundsLeft = Math.max(0, (garnishLoan.penaltyRoundsLeft ?? 1) - 1);

  if (garnishLoan.amountOwed === 0) {
    garnishLoan.status = 'paid';
    garnishLoan.penalty = null;
  }
  updatePlayerTitle(room, player);

  pushFeed(
    ctx,
    room,
    'calote',
    `Penhora de Lucro! ${garnish} 🪙 (40%) do lucro de ${player.name} foi direto para ${garnishLoan.creditorName}!`,
    { actorId: playerId, actorName: player.name, amount: garnish },
  );
  return garnish;
}

/**
 * Broadcasts a public snitch announcement if a caloteiro has active 'snitch' penalty.
 */
export function notifySnitchBetIfCaloteiro(
  ctx: ServerContext,
  room: ServerRoom,
  player: PlayerState,
  tableLabel: string,
  betDetail: string,
): void {
  const snitchLoan = room.state.loans.find(
    (l) =>
      l.debtorId === player.id &&
      l.status === 'defaulted' &&
      l.penalty === 'snitch' &&
      (l.penaltyRoundsLeft ?? 0) > 0,
  );
  if (!snitchLoan) return;

  snitchLoan.penaltyRoundsLeft = Math.max(0, (snitchLoan.penaltyRoundsLeft ?? 1) - 1);
  const msg = `DEDO-DURO DO DONO! ${player.name} apostou em ${betDetail} na mesa ${tableLabel}!`;
  speakDono(ctx, room, 'calote', msg);
  pushFeed(ctx, room, 'calote', msg, { actorId: player.id, actorName: player.name });
}

/**
 * Evaluates all active loans when vaultRound advances and marks expired loans as 'defaulted' (Calote).
 */
export function checkLoanDeadlines(ctx: ServerContext, room: ServerRoom): void {
  const currentRound = room.state.vaultRound;
  let changed = false;

  for (const loan of room.state.loans) {
    if (loan.status !== 'active') continue;
    if (currentRound < loan.dueAtVaultRound) continue;

    const debtor = room.state.players[loan.debtorId];
    if (!debtor) continue;

    if (loan.kind === 'rescue_equity' && debtor.chips > loan.principal) {
      const payout = Math.floor(debtor.chips * (loan.equityShare ?? 0.5));
      if (payout > 0) {
        transferChips(room, debtor.id, loan.creditorId, payout, 'equity_settlement');
        loan.amountPaid += payout;
        loan.amountOwed = 0;
        loan.status = 'paid';
        updatePlayerTitle(room, debtor);
        pushFeed(
          ctx,
          room,
          'loan',
          `Prazo do Sócio Majoritário! ${debtor.name} transferiu ${payout} 🪙 para ${loan.creditorName}.`,
          { actorId: debtor.id, actorName: debtor.name, amount: payout },
        );
        changed = true;
        continue;
      }
    }

    // Defaulted -> Calote!
    loan.status = 'defaulted';
    const defaultedCount = room.state.loans.filter((l) => l.status === 'defaulted').length;
    loan.penalty = defaultedCount % 3 === 0 ? 'snitch' : 'garnish';
    loan.penaltyRoundsLeft = loan.penalty === 'garnish' ? 3 : 2;
    updatePlayerTitle(room, debtor);

    ctx.io.to(room.state.code).emit('calote:shame', {
      debtorId: debtor.id,
      debtorName: debtor.name,
      creditorName: loan.creditorName,
      amountOwed: loan.amountOwed,
    });
    speakDono(ctx, room, 'calote');
    pushFeed(
      ctx,
      room,
      'calote',
      `CALOTEIRO OFICIAL! ${debtor.name} deu calote de ${loan.amountOwed} 🪙 em ${loan.creditorName} (${loan.penalty === 'garnish' ? 'Penhora 40%' : 'Aposta Dedo-Duro'})!`,
      { actorId: debtor.id, actorName: debtor.name, amount: loan.amountOwed },
    );
    changed = true;
  }

  if (changed) {
    broadcastRoomState(ctx, room);
  }
}

/**
 * Applies Turtle Tax (5% or 10% under Imposto da Retranca 2x) to players idle for >= 2 rounds.
 */
export function applyTurtleTaxes(ctx: ServerContext, room: ServerRoom): void {
  const rate =
    room.state.activeRuleCard?.id === 'heavy-turtle-tax'
      ? TURTLE_TAX_RATE * 2
      : TURTLE_TAX_RATE;

  let taxedAny = false;
  for (const player of Object.values(room.state.players)) {
    if (!player.connected || player.chips <= 0) continue;

    if (player.stats.roundsWithoutBet >= TURTLE_IDLE_ROUNDS) {
      const tax = Math.max(1, Math.floor(player.chips * rate));
      const paid = -applyChipDelta(room, player.id, -tax, 'turtle_tax');
      if (paid > 0) {
        room.state.vaultChips += paid;
        player.stats.roundsWithoutBet = 0;
        taxedAny = true;

        pushFeed(
          ctx,
          room,
          'vault',
          `${player.name} estacionou o ônibus! Taxa de Retranca de ${paid} 🪙 direto pro Cofre!`,
          { actorId: player.id, actorName: player.name, amount: paid },
        );
      }
    }
  }

  if (taxedAny) {
    speakDono(ctx, room, 'turtleTax');
    broadcastRoomState(ctx, room);
  }
}

/**
 * Marks a player as having bet this round (resets idle counter and increments roundsBet).
 */
export function markBetRound(player: PlayerState): void {
  player.stats.roundsBet += 1;
  player.stats.roundsWithoutBet = 0;
}

/**
 * Marks a player as having bet this round (resets idle counter) and increments idle counter on others.
 */
export function recordRoundParticipation(room: ServerRoom, bettorIds: Set<string>): void {
  for (const player of Object.values(room.state.players)) {
    if (!player.connected) continue;
    if (bettorIds.has(player.id)) {
      player.stats.roundsWithoutBet = 0;
    } else if (player.chips > 0) {
      player.stats.roundsWithoutBet += 1;
    }
  }
}

export function resolveActiveDuelOnWin(
  ctx: ServerContext,
  room: ServerRoom,
  winnerId: string,
  gameId: string,
): void {
  const duel = room.state.activeDuel;
  if (!duel || duel.gameId !== gameId) return;
  if (duel.challengerId !== winnerId && duel.opponentId !== winnerId) return;

  const loserId = duel.challengerId === winnerId ? duel.opponentId : duel.challengerId;
  const winner = room.state.players[winnerId];
  const loser = room.state.players[loserId];

  room.state.activeDuel = null;
  if (!winner || !loser) return;

  const paid = transferChips(room, loserId, winnerId, duel.bet, 'duel_sidebet');
  progressContract(ctx, room, winnerId, 'win_duel', 1);
  pushFeed(
    ctx,
    room,
    'win',
    `⚔️ X1 RESOLVIDO! ${winner.name} derrotou ${loser.name} em ${gameId} e faturou +${paid} 🪙!`,
    { actorId: winnerId, actorName: winner.name, amount: paid },
  );
  speakDono(ctx, room, 'win', `X1 ENCERRADO! ${winner.name} AMASSOU ${loser.name} NO DESAFIO!`);
}
