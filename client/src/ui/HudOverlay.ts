import {
  EMOTE_COOLDOWN_MS,
  EMOTES,
  HOUSE_LOAN_AMOUNT,
  HOUSE_LOAN_REPAY_AMOUNT,
  HOUSE_LOAN_THRESHOLD,
  NPC_CATALOG,
  TABLE_POSITIONS,
  type DonoMood,
  type FeedEntry,
  type GameTableId,
  type PlayerState,
  type RoomState,
  type SecretContractState,
} from '@cassino/shared';
import { sfx } from '../audio/sfx';
import { socketClient } from '../net/socketClient';
import {
  cycleGraphicsQuality,
  GRAPHICS_LABELS,
  loadGraphicsQuality,
  onGraphicsQualityChange,
  type GraphicsQuality,
} from '../scene/graphics';
import { MemeTicker, type MemeMood } from './memes';

export interface HudCallbacks {
  onSitNearby: (tableId: GameTableId) => void;
  onLeaveTable: () => void;
  onOpenLoans: () => void;
  onOpenMinimap: () => void;
  onOpenMirror: () => void;
  onOpenJukebox: () => void;
  onInteractNpc: (npcId: string) => void;
  onInteractPlayer: (playerId: string) => void;
  onDance: () => void;
  onToggleCamera: () => void;
  onSendEmote: (emoteId: string) => void;
}

const ACT_LABELS: Record<1 | 2 | 3, string> = {
  1: 'ATO 1 • AQUECIMENTO',
  2: 'ATO 2 • CAOS',
  3: 'ATO 3 • HORA DO ALL-IN!',
};

const MOOD_EMOJI: Record<DonoMood, string> = {
  animado: '🤑',
  zoeiro: '😏',
  bravo: '🤬',
  cansado: '🥱',
};

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const min = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export class HudOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: HudCallbacks;

  private nearbyTable: GameTableId | null = null;
  private nearbyMirror = false;
  private nearbyJukebox = false;
  private nearbyNpcId: string | null = null;
  private nearbyPlayerId: string | null = null;
  private nearDanceFloor = false;
  private cameraMode: 'first-person' | 'third-person' = 'first-person';
  private graphicsQuality: GraphicsQuality = loadGraphicsQuality();
  private unsubGraphics: (() => void) | null = null;
  private lastRoom: RoomState | null = null;
  private localPlayerId: string | null = null;
  private lastEmoteSentAt = 0;
  private cooldownTimer: number | null = null;
  private donoClearTimer: number | null = null;
  private allInTimer: number | null = null;
  private caloteTimer: number | null = null;
  private bigWinTimer: number | null = null;

  private elTimer!: HTMLElement;
  private elActBadge!: HTMLElement;
  private elVaultVal!: HTMLElement;
  private elHotTable!: HTMLElement;
  private elRuleBadge!: HTMLElement;
  private elRoomCodeBtn!: HTMLButtonElement;
  private elMinimapBtn!: HTMLButtonElement;
  private elMirrorBtn!: HTMLButtonElement;
  private elJukeboxBtn!: HTMLButtonElement;
  private elCameraBtn!: HTMLButtonElement;
  private elGraphicsBtn!: HTMLButtonElement;
  private elMuteBtn!: HTMLButtonElement;
  private elStartBtn!: HTMLButtonElement;
  private elLobbyWaitBadge!: HTMLElement;

  private elChipsVal!: HTMLElement;
  private elNetWorthVal!: HTMLElement;
  private elPlayerTitle!: HTMLElement;
  private elAgiotaBtn!: HTMLButtonElement;
  private elLoansBtn!: HTMLButtonElement;
  private elSitPrompt!: HTMLButtonElement;
  private elMirrorPrompt!: HTMLButtonElement;
  private elJukeboxPrompt!: HTMLButtonElement;
  private elNpcPrompt!: HTMLButtonElement;
  private elPlayerPrompt!: HTMLButtonElement;
  private elDancePrompt!: HTMLButtonElement;
  private elContractPill!: HTMLElement;
  private elLeaveBtn!: HTMLButtonElement;

  private elCrosshairWrap!: HTMLElement;
  private elReticle!: HTMLElement;
  private elCrosshairLabel!: HTMLElement;

  private elDonoToast!: HTMLElement;
  private elDonoMood!: HTMLElement;
  private elDonoQuote!: HTMLElement;
  private elFeedBox!: HTMLElement;
  private elPlayersList!: HTMLElement;
  private elLiveRanking!: HTMLElement;
  private elBigWinToast!: HTMLElement;
  private elAllInSide!: HTMLElement;
  private elAllInDramatic!: HTMLElement;
  private elCaloteStamp!: HTMLElement;
  private elToastStack!: HTMLElement;
  private elEmoteCooldown!: HTMLElement;
  private elScreenFlash!: HTMLElement;
  private memeTicker: MemeTicker | null = null;
  private emoteButtons: HTMLButtonElement[] = [];

  constructor(mount: HTMLElement, callbacks: HudCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'hud-root hidden';
    mount.appendChild(this.root);
    this.renderShell();
  }

  public show(): void {
    this.root.classList.remove('hidden');
    this.syncMuteBtn();
    this.syncCameraBtn();
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }

  public setNearbyTable(tableId: GameTableId | null): void {
    this.nearbyTable = tableId;
    this.refreshInteractPrompts();
  }

  public setNearbyMirror(near: boolean): void {
    this.nearbyMirror = near;
    this.refreshInteractPrompts();
  }

  public setNearbyJukebox(near: boolean): void {
    this.nearbyJukebox = near;
    this.refreshInteractPrompts();
  }

  public setNearbyNpc(npcId: string | null): void {
    this.nearbyNpcId = npcId;
    this.refreshInteractPrompts();
  }

  public setNearbyPlayer(playerId: string | null): void {
    this.nearbyPlayerId = playerId;
    this.refreshInteractPrompts();
  }

  public setNearDanceFloor(near: boolean): void {
    this.nearDanceFloor = near;
    this.refreshInteractPrompts();
  }

  public setSecretContract(contract: SecretContractState | null): void {
    if (!this.elContractPill) return;
    if (!contract) {
      this.elContractPill.classList.add('hidden');
      this.elContractPill.innerHTML = '';
      return;
    }
    this.elContractPill.classList.remove('hidden');
    this.elContractPill.classList.toggle('completed', contract.completed);
    this.elContractPill.title = contract.description;
    this.elContractPill.innerHTML = `
      <span>🕵️ ${contract.emoji} <strong>${contract.title}</strong></span>
      <span class="mono-num">${contract.completed ? `✅ +${contract.rewardChips} 🪙` : `${contract.progress}/${contract.target}`}</span>
    `;
  }

  public setCameraMode(mode: 'first-person' | 'third-person'): void {
    this.cameraMode = mode;
    this.syncCameraBtn();
    this.refreshInteractPrompts();
  }

  public showToast(message: string, kind: 'error' | 'info' = 'error'): void {
    const item = document.createElement('div');
    item.className = `toast-item ${kind === 'info' ? 'info' : ''}`;
    item.textContent = message;
    this.elToastStack.appendChild(item);
    window.setTimeout(() => item.remove(), 3500);
  }

  public showDonoSpeak(text: string, mood: DonoMood): void {
    this.elDonoMood.textContent = MOOD_EMOJI[mood] ?? '🎙️';
    this.elDonoQuote.textContent = text;
    this.elDonoToast.classList.remove('hidden');
    if (this.donoClearTimer) window.clearTimeout(this.donoClearTimer);
    this.donoClearTimer = window.setTimeout(() => {
      this.elDonoToast.classList.add('hidden');
    }, 6500);
  }

  public showAllInAlert(
    playerName: string,
    tableId: GameTableId,
    amount: number,
    isInRocket: boolean,
  ): void {
    const tableName = TABLE_POSITIONS[tableId]?.label ?? tableId;
    if (isInRocket) {
      this.elAllInSide.textContent = `🔥 ALL-IN! ${playerName} botou ${amount} 🪙 em ${tableName}!`;
      this.elAllInSide.classList.remove('hidden');
      if (this.allInTimer) window.clearTimeout(this.allInTimer);
      this.allInTimer = window.setTimeout(() => {
        this.elAllInSide.classList.add('hidden');
      }, 3600);
    } else {
      const sub = this.elAllInDramatic.querySelector('[data-role="allin-sub"]') as HTMLElement;
      sub.textContent = `${playerName} jogou ${amount} 🪙 em ${tableName}!`;
      this.elAllInDramatic.classList.remove('hidden');
      if (this.allInTimer) window.clearTimeout(this.allInTimer);
      this.allInTimer = window.setTimeout(() => {
        this.elAllInDramatic.classList.add('hidden');
      }, 2400);
    }
  }

  public showCaloteStamp(debtorName: string, amountOwed: number): void {
    this.elCaloteStamp.textContent = `🚨 CALOTEIRO! ${debtorName} deve ${amountOwed} 🪙`;
    this.elCaloteStamp.classList.remove('hidden');
    if (this.caloteTimer) window.clearTimeout(this.caloteTimer);
    this.caloteTimer = window.setTimeout(() => {
      this.elCaloteStamp.classList.add('hidden');
    }, 3400);
  }

  public showBigWinCallout(playerName: string, amount: number): void {
    if (!this.elBigWinToast) return;
    this.elBigWinToast.textContent = `🏆 MÃO QUENTE! ${playerName} faturou +${amount.toLocaleString('pt-BR')} 🪙!`;
    this.elBigWinToast.classList.remove('hidden');
    if (this.bigWinTimer) window.clearTimeout(this.bigWinTimer);
    this.bigWinTimer = window.setTimeout(() => {
      this.elBigWinToast.classList.add('hidden');
    }, 3200);
  }

  public appendFeedEntry(entry: FeedEntry): void {
    const row = document.createElement('div');
    row.className = `feed-row kind-${entry.kind}`;
    row.textContent = entry.text;
    this.elFeedBox.appendChild(row);
    while (this.elFeedBox.childElementCount > 30) {
      this.elFeedBox.firstElementChild?.remove();
    }
    this.elFeedBox.scrollTop = this.elFeedBox.scrollHeight;
  }

  public syncRoom(room: RoomState, localPlayerId: string): void {
    this.lastRoom = room;
    this.localPlayerId = localPlayerId;
    const me = room.players[localPlayerId];

    this.elTimer.textContent = formatClock(room.timeRemainingSeconds);
    this.elActBadge.textContent = ACT_LABELS[room.act];
    this.elActBadge.className = `badge ${room.act === 3 ? 'badge-magenta' : room.act === 2 ? 'badge-cyan' : 'badge-gold'}`;
    this.elVaultVal.textContent = `${room.vaultChips.toLocaleString('pt-BR')} 🪙 (R${room.vaultRound}/${room.config.maxVaultRounds})`;

    if (room.hotTable) {
      const label = TABLE_POSITIONS[room.hotTable]?.label ?? room.hotTable;
      this.elHotTable.textContent = `🔥 Mesa Quente: ${label} (2x Cofre)`;
      this.elHotTable.classList.remove('hidden');
    } else {
      this.elHotTable.classList.add('hidden');
    }

    if (room.activeRuleCard) {
      this.elRuleBadge.textContent = `📜 ${room.activeRuleCard.title}`;
      this.elRuleBadge.title = room.activeRuleCard.description;
      this.elRuleBadge.classList.remove('hidden');
    } else {
      this.elRuleBadge.classList.add('hidden');
    }

    this.elRoomCodeBtn.textContent = `📋 Sala: ${room.code}`;

    const isLobby = room.phase === 'lobby';
    const isHost = Boolean(me?.isHost);
    this.elStartBtn.classList.toggle('hidden', !(isLobby && isHost));
    this.elLobbyWaitBadge.classList.toggle('hidden', !(isLobby && !isHost));

    if (me) {
      this.elChipsVal.textContent = `${me.chips.toLocaleString('pt-BR')} 🪙`;
      const debtNote = me.rebirthDebt > 0 ? ` (Débito Renasc.: -${me.rebirthDebt} 🪙)` : '';
      this.elNetWorthVal.textContent = `Banca Final: ${me.netWorth.toLocaleString('pt-BR')} 🪙${debtNote}`;
      this.elPlayerTitle.textContent = me.title;

      const canHouseLoan =
        room.phase === 'playing' && me.chips < HOUSE_LOAN_THRESHOLD && !me.houseLoanUsed;
      this.elAgiotaBtn.classList.toggle('hidden', !canHouseLoan);
    }

    const activeLoansCount = room.loans.filter((l) => l.status === 'active').length;
    this.elLoansBtn.textContent = activeLoansCount > 0 ? `💸 Dívidas (${activeLoansCount})` : '💸 Dívidas';

    if (this.elJukeboxBtn) {
      const curTrack = room.jukebox?.current;
      this.elJukeboxBtn.textContent = curTrack
        ? `🎵 ${curTrack.title.slice(0, 18)}${curTrack.title.length > 18 ? '…' : ''}`
        : '🎵 Jukebox';
    }

    this.refreshInteractPrompts();
    this.renderPlayersList(Object.values(room.players), localPlayerId);
    this.renderLiveRanking(Object.values(room.players), localPlayerId);

    if (this.elFeedBox.childElementCount === 0 && room.feed.length > 0) {
      room.feed.slice(-15).forEach((entry) => this.appendFeedEntry(entry));
    }
  }

  private renderPlayersList(players: PlayerState[], localId: string): void {
    this.elPlayersList.innerHTML = '';
    const sorted = [...players].sort((a, b) => b.netWorth - a.netWorth);
    sorted.forEach((p) => {
      const row = document.createElement('div');
      row.className = 'player-mini-row';
      if (p.id !== localId) {
        row.style.cursor = 'pointer';
        row.title = `Clique para Interagir / Desafiar pro X1 / Brindar com ${p.name}`;
        row.addEventListener('click', () => {
          sfx.playClick();
          this.callbacks.onInteractPlayer(p.id);
        });
      }

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '6px';
      left.style.minWidth = '0';

      const dot = document.createElement('span');
      dot.className = 'player-dot';
      dot.style.backgroundColor = p.avatar.color;

      const name = document.createElement('span');
      name.style.overflow = 'hidden';
      name.style.textOverflow = 'ellipsis';
      name.style.whiteSpace = 'nowrap';
      name.style.fontWeight = p.id === localId ? '800' : '600';
      const tags = `${p.isHost ? '👑 ' : ''}${p.isCaloteiro ? '🚨 ' : ''}${!p.connected ? '💤 ' : ''}`;
      name.textContent = `${tags}${p.name}`;

      left.append(dot, name);

      const chips = document.createElement('span');
      chips.className = 'mono-num';
      chips.style.color = 'var(--gold)';
      chips.textContent = `${p.chips} 🪙`;

      row.append(left, chips);
      this.elPlayersList.appendChild(row);
    });
  }

  private renderLiveRanking(players: PlayerState[], localId: string): void {
    if (!this.elLiveRanking) return;
    const top = [...players].sort((a, b) => b.netWorth - a.netWorth).slice(0, 3);
    const medals = ['🥇', '🥈', '🥉'];
    this.elLiveRanking.innerHTML = top
      .map((p, idx) => {
        const isMe = p.id === localId;
        return `<span class="rank-pill-item ${isMe ? 'me' : ''}">${medals[idx] ?? '🏅'} ${p.name} <strong class="mono-num">${p.netWorth}</strong></span>`;
      })
      .join('');
  }

  private refreshInteractPrompts(): void {
    const me = this.lastRoom && this.localPlayerId ? this.lastRoom.players[this.localPlayerId] : null;
    const seated = me?.seatedTable ?? null;

    // Os memes só aparecem enquanto o jogador está andando pelo salão.
    this.memeTicker?.setVisible(!seated);

    // Crosshair reticle only shown while standing in the hall
    const showCrosshair = !seated;
    this.elCrosshairWrap.classList.toggle('hidden', !showCrosshair);

    if (seated) {
      this.elSitPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elDancePrompt.classList.add('hidden');
      this.elLeaveBtn.classList.remove('hidden');
      this.elLeaveBtn.textContent = `Levantar (${TABLE_POSITIONS[seated]?.label ?? seated})`;
      return;
    }

    this.elLeaveBtn.classList.add('hidden');
    this.elDancePrompt.classList.toggle('hidden', !this.nearDanceFloor);

    if (this.nearbyPlayerId && this.lastRoom?.players[this.nearbyPlayerId]) {
      const friend = this.lastRoom.players[this.nearbyPlayerId]!;
      this.elSitPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.remove('hidden');
      this.elPlayerPrompt.textContent = `E • Interagir com ${friend.name}`;
      this.elReticle.className = 'fp-reticle npc';
      this.elCrosshairLabel.className = 'fp-crosshair-label npc';
      this.elCrosshairLabel.textContent = `[E] X1 ou Brindar com ${friend.name}`;
    } else if (this.nearbyNpcId) {
      const npc = NPC_CATALOG.find((n) => n.id === this.nearbyNpcId);
      const npcName = npc?.name ?? this.nearbyNpcId;
      this.elSitPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.remove('hidden');
      this.elNpcPrompt.textContent = `E • Resenhar com ${npcName}`;
      this.elReticle.className = 'fp-reticle npc';
      this.elCrosshairLabel.className = 'fp-crosshair-label npc';
      this.elCrosshairLabel.textContent = `[E] Resenhar com ${npcName}`;
    } else if (this.nearbyMirror) {
      this.elSitPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.remove('hidden');
      this.elReticle.className = 'fp-reticle mirror';
      this.elCrosshairLabel.className = 'fp-crosshair-label mirror';
      this.elCrosshairLabel.textContent = '[E] Abrir Camarim';
    } else if (this.nearbyJukebox) {
      this.elSitPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.remove('hidden');
      this.elReticle.className = 'fp-reticle mirror';
      this.elCrosshairLabel.className = 'fp-crosshair-label mirror';
      this.elCrosshairLabel.textContent = '[E] Abrir Jukebox do Bar';
    } else if (this.nearbyTable) {
      const label = TABLE_POSITIONS[this.nearbyTable]?.label ?? this.nearbyTable;
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elSitPrompt.classList.remove('hidden');
      this.elSitPrompt.textContent = `E • Jogar ${label}`;
      this.elReticle.className = 'fp-reticle active';
      this.elCrosshairLabel.className = 'fp-crosshair-label';
      this.elCrosshairLabel.textContent = `[E] Jogar ${label}`;
    } else {
      this.elSitPrompt.classList.add('hidden');
      this.elMirrorPrompt.classList.add('hidden');
      this.elJukeboxPrompt.classList.add('hidden');
      this.elNpcPrompt.classList.add('hidden');
      this.elPlayerPrompt.classList.add('hidden');
      this.elReticle.className = 'fp-reticle';
      this.elCrosshairLabel.className = 'fp-crosshair-label hidden';
    }
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="hud-topbar">
        <div class="hud-cluster">
          <div class="hud-pill hud-pill-cyan">
            <span>⏱️</span>
            <span class="mono-num" data-role="timer">20:00</span>
          </div>
          <span class="badge badge-gold" data-role="act-badge">ATO 1 • AQUECIMENTO</span>
          <div class="hud-pill hud-pill-gold" title="Cofre Central">
            <span>🏦 Cofre:</span>
            <span class="mono-num" data-role="vault-val">0 🪙</span>
          </div>
          <span class="badge badge-gold hidden" data-role="hot-table"></span>
          <span class="badge badge-magenta hidden" data-role="rule-badge"></span>
          <div class="hud-pill hud-rank-pill" data-role="live-ranking" title="Ranking ao Vivo (Top 3)"></div>
        </div>

        <div class="hud-cluster">
          <button type="button" class="btn btn-primary btn-sm hidden" data-action="host-start">
            ▶ INICIAR PARTIDA
          </button>
          <span class="badge badge-dark hidden" data-role="lobby-wait">
            Aguardando host iniciar...
          </span>
          <button type="button" class="btn btn-gold btn-sm" data-action="open-minimap" title="Mapa das 5 Alas e 20 Jogos (M)">
            🗺️ Mapa (20 Jogos)
          </button>
          <button type="button" class="btn btn-primary btn-sm" data-action="open-mirror" title="Personalizar Boneco e Cosméticos (C)">
            🪞 Camarim
          </button>
          <button type="button" class="btn btn-cyan btn-sm" data-action="open-jukebox" title="Jukebox do Bar — Ouvir música do YouTube (J)">
            🎵 Jukebox
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-camera" title="Alternar 1ª / 3ª Pessoa (V)">
            👁️ 1ª Pessoa
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="cycle-graphics" title="Qualidade Gráfica (Baixo / Médio / Alto)">
            ⚙️ ${GRAPHICS_LABELS[this.graphicsQuality]}
          </button>
          <button type="button" class="btn btn-cyan btn-sm mono-num" data-action="copy-code" title="Copiar link de convite">
            📋 Sala: -----
          </button>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-mute">
            🔊
          </button>
        </div>
      </div>

      <div class="hud-middle">
        <div class="hud-left-stack">
          <div class="dono-toast hidden" data-role="dono-toast">
            <div class="dono-avatar-badge" data-role="dono-mood">🎙️</div>
            <div class="dono-text-wrap">
              <span class="dono-name">Dono da Casa</span>
              <span class="dono-quote" data-role="dono-quote"></span>
            </div>
          </div>
          <div class="feed-box" data-role="feed-box" aria-live="polite"></div>
        </div>

        <div class="hud-right-stack">
          <div class="contract-pill hidden" data-role="contract-pill"></div>
          <div class="players-mini-list" data-role="players-list"></div>
          <div class="allin-side-banner hidden" data-role="allin-side"></div>
        </div>
      </div>

      <div class="hud-bottom-stack">
        <div class="meme-ticker-host" data-role="meme-ticker-host"></div>
        <div class="hud-bottombar">
          <div class="bankroll-card">
            <div class="bankroll-main">
              <span class="bankroll-value mono-num" data-role="chips-val">1.000 🪙</span>
              <span class="bankroll-sub" data-role="net-worth">Banca Final: 1.000 🪙</span>
            </div>
            <span class="badge badge-dark" data-role="player-title">Novato(a) do Boteco</span>
            <button type="button" class="btn btn-gold btn-sm hidden" data-action="house-loan" title="Pegar ${HOUSE_LOAN_AMOUNT} 🪙 e devolver ${HOUSE_LOAN_REPAY_AMOUNT} 🪙 em 3 rodadas">
              🤵 Agiota Oficial (+${HOUSE_LOAN_AMOUNT} 🪙)
            </button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="open-loans">
              💸 Dívidas
            </button>
          </div>

          <div class="hud-cluster">
            <button type="button" class="interact-prompt hidden" data-action="sit-nearby"></button>
            <button type="button" class="interact-prompt mirror-prompt hidden" data-action="interact-mirror">E • Abrir Camarim</button>
            <button type="button" class="interact-prompt mirror-prompt hidden" data-action="interact-jukebox">E • Jukebox do Bar</button>
            <button type="button" class="interact-prompt hidden" style="background:var(--gold); color:var(--ink-dark);" data-action="interact-npc"></button>
            <button type="button" class="interact-prompt hidden" style="background:var(--neon-cyan); color:var(--ink-dark);" data-action="interact-player"></button>
            <button type="button" class="interact-prompt dance-prompt-btn hidden" data-action="dance-floor">🕺 Dançar no Ritmo</button>
            <button type="button" class="btn btn-red btn-sm hidden" data-action="leave-table"></button>
          </div>

          <div class="emote-bar-wrap" data-role="emote-bar" aria-label="Roda de Emotes">
            <span class="emote-cooldown-tag hidden" data-role="emote-cd">5s</span>
          </div>
        </div>

        <div class="controls-legend">
          WASD Andar • Espaço Pular • Mouse Olhar • E Jogar/NPC/Jukebox • 1-8 Emotes • M Mapa • J Jukebox • C Customizar • V Câmera
        </div>
      </div>

      <div class="fp-crosshair-wrap" data-role="fp-crosshair">
        <div class="fp-reticle" data-role="fp-reticle"></div>
        <div class="fp-crosshair-label hidden" data-role="fp-label"></div>
      </div>

      <div class="allin-dramatic-overlay hidden" data-role="allin-dramatic">
        <div class="allin-dramatic-banner">
          <div class="allin-dramatic-title">ALL-IN!</div>
          <div style="font-weight:800; color:var(--cream);" data-role="allin-sub"></div>
        </div>
      </div>

      <div class="calote-stamp-banner hidden" data-role="calote-stamp"></div>
      <div class="big-win-banner hidden" data-role="big-win-toast"></div>
      <div class="screen-flash" data-role="screen-flash"></div>
      <div class="toast-stack" data-role="toast-stack"></div>
    `;

    this.elTimer = this.root.querySelector('[data-role="timer"]') as HTMLElement;
    this.elActBadge = this.root.querySelector('[data-role="act-badge"]') as HTMLElement;
    this.elVaultVal = this.root.querySelector('[data-role="vault-val"]') as HTMLElement;
    this.elHotTable = this.root.querySelector('[data-role="hot-table"]') as HTMLElement;
    this.elRuleBadge = this.root.querySelector('[data-role="rule-badge"]') as HTMLElement;
    this.elRoomCodeBtn = this.root.querySelector('[data-action="copy-code"]') as HTMLButtonElement;
    this.elMinimapBtn = this.root.querySelector('[data-action="open-minimap"]') as HTMLButtonElement;
    this.elMirrorBtn = this.root.querySelector('[data-action="open-mirror"]') as HTMLButtonElement;
    this.elJukeboxBtn = this.root.querySelector('[data-action="open-jukebox"]') as HTMLButtonElement;
    this.elCameraBtn = this.root.querySelector('[data-action="toggle-camera"]') as HTMLButtonElement;
    this.elGraphicsBtn = this.root.querySelector('[data-action="cycle-graphics"]') as HTMLButtonElement;
    this.unsubGraphics = onGraphicsQualityChange((q) => {
      this.graphicsQuality = q;
      if (this.elGraphicsBtn) {
        this.elGraphicsBtn.textContent = `⚙️ ${GRAPHICS_LABELS[q]}`;
      }
    });
    this.elMuteBtn = this.root.querySelector('[data-action="toggle-mute"]') as HTMLButtonElement;
    this.elStartBtn = this.root.querySelector('[data-action="host-start"]') as HTMLButtonElement;
    this.elLobbyWaitBadge = this.root.querySelector('[data-role="lobby-wait"]') as HTMLElement;

    this.elChipsVal = this.root.querySelector('[data-role="chips-val"]') as HTMLElement;
    this.elNetWorthVal = this.root.querySelector('[data-role="net-worth"]') as HTMLElement;
    this.elPlayerTitle = this.root.querySelector('[data-role="player-title"]') as HTMLElement;
    this.elAgiotaBtn = this.root.querySelector('[data-action="house-loan"]') as HTMLButtonElement;
    this.elLoansBtn = this.root.querySelector('[data-action="open-loans"]') as HTMLButtonElement;
    this.elSitPrompt = this.root.querySelector('[data-action="sit-nearby"]') as HTMLButtonElement;
    this.elMirrorPrompt = this.root.querySelector('[data-action="interact-mirror"]') as HTMLButtonElement;
    this.elJukeboxPrompt = this.root.querySelector('[data-action="interact-jukebox"]') as HTMLButtonElement;
    this.elNpcPrompt = this.root.querySelector('[data-action="interact-npc"]') as HTMLButtonElement;
    this.elPlayerPrompt = this.root.querySelector('[data-action="interact-player"]') as HTMLButtonElement;
    this.elDancePrompt = this.root.querySelector('[data-action="dance-floor"]') as HTMLButtonElement;
    this.elContractPill = this.root.querySelector('[data-role="contract-pill"]') as HTMLElement;
    this.elLeaveBtn = this.root.querySelector('[data-action="leave-table"]') as HTMLButtonElement;

    this.elCrosshairWrap = this.root.querySelector('[data-role="fp-crosshair"]') as HTMLElement;
    this.elReticle = this.root.querySelector('[data-role="fp-reticle"]') as HTMLElement;
    this.elCrosshairLabel = this.root.querySelector('[data-role="fp-label"]') as HTMLElement;

    this.elDonoToast = this.root.querySelector('[data-role="dono-toast"]') as HTMLElement;
    this.elDonoMood = this.root.querySelector('[data-role="dono-mood"]') as HTMLElement;
    this.elDonoQuote = this.root.querySelector('[data-role="dono-quote"]') as HTMLElement;
    this.elFeedBox = this.root.querySelector('[data-role="feed-box"]') as HTMLElement;
    this.elPlayersList = this.root.querySelector('[data-role="players-list"]') as HTMLElement;
    this.elLiveRanking = this.root.querySelector('[data-role="live-ranking"]') as HTMLElement;
    this.elBigWinToast = this.root.querySelector('[data-role="big-win-toast"]') as HTMLElement;
    this.elAllInSide = this.root.querySelector('[data-role="allin-side"]') as HTMLElement;
    this.elAllInDramatic = this.root.querySelector('[data-role="allin-dramatic"]') as HTMLElement;
    this.elCaloteStamp = this.root.querySelector('[data-role="calote-stamp"]') as HTMLElement;
    this.elToastStack = this.root.querySelector('[data-role="toast-stack"]') as HTMLElement;
    this.elEmoteCooldown = this.root.querySelector('[data-role="emote-cd"]') as HTMLElement;
    this.elScreenFlash = this.root.querySelector('[data-role="screen-flash"]') as HTMLElement;

    const memeHost = this.root.querySelector('[data-role="meme-ticker-host"]') as HTMLElement | null;
    if (memeHost) {
      this.memeTicker = new MemeTicker(memeHost);
    }

    const emoteBar = this.root.querySelector('[data-role="emote-bar"]') as HTMLElement;
    EMOTES.forEach((em, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-btn';
      btn.textContent = em.emoji;
      btn.title = `${em.label} (${idx + 1}): "${em.line}"`;
      btn.addEventListener('click', () => this.triggerEmote(em.id));
      emoteBar.insertBefore(btn, this.elEmoteCooldown);
      this.emoteButtons.push(btn);
    });

    this.elRoomCodeBtn.addEventListener('click', () => {
      sfx.playClick();
      if (!this.lastRoom) return;
      const inviteUrl = `${window.location.origin}/?sala=${this.lastRoom.code}`;
      void navigator.clipboard?.writeText(inviteUrl).then(
        () => this.showToast(`🔗 Link copiado! Manda no grupo dos mlk (?sala=${this.lastRoom?.code})`, 'info'),
        () => this.showToast(`Código da sala: ${this.lastRoom?.code}`, 'info'),
      );
    });

    this.elMinimapBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenMinimap();
    });

    this.elMirrorBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenMirror();
    });

    this.elJukeboxBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenJukebox();
    });

    this.elMirrorPrompt.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenMirror();
    });

    this.elJukeboxPrompt.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenJukebox();
    });

    this.elNpcPrompt.addEventListener('click', () => {
      if (this.nearbyNpcId) {
        sfx.playClick();
        this.callbacks.onInteractNpc(this.nearbyNpcId);
      }
    });

    this.elPlayerPrompt.addEventListener('click', () => {
      if (this.nearbyPlayerId) {
        sfx.playClick();
        this.callbacks.onInteractPlayer(this.nearbyPlayerId);
      }
    });

    this.elDancePrompt.addEventListener('click', () => {
      sfx.playEmotePop('vai-que-e-tua');
      socketClient.sendEmote('danca-boteco');
      this.callbacks.onDance();
    });

    this.elGraphicsBtn.addEventListener('click', () => {
      sfx.playClick();
      const next = cycleGraphicsQuality(this.graphicsQuality);
      this.showToast(`Gráficos: ${GRAPHICS_LABELS[next]}`, 'info');
    });

    this.elCameraBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onToggleCamera();
    });

    this.elMuteBtn.addEventListener('click', () => {
      sfx.toggleMute();
      this.syncMuteBtn();
      if (!sfx.isMuted()) sfx.playClick();
    });

    this.elStartBtn.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.startMatch().then((res) => {
        if (!res.ok) this.showToast(res.error);
      });
    });

    this.elAgiotaBtn.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.takeHouseLoan().then((res) => {
        if (!res.ok) {
          this.showToast(res.error);
        } else {
          sfx.playCoin();
          this.showToast(
            `Agiota Oficial liberou +${HOUSE_LOAN_AMOUNT} 🪙! Devolva ${HOUSE_LOAN_REPAY_AMOUNT} 🪙 em 3 rodadas.`,
            'info',
          );
        }
      });
    });

    this.elLoansBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onOpenLoans();
    });

    this.elSitPrompt.addEventListener('click', () => {
      if (this.nearbyTable) {
        sfx.playClick();
        this.callbacks.onSitNearby(this.nearbyTable);
      }
    });

    this.elLeaveBtn.addEventListener('click', () => {
      sfx.playClick();
      this.callbacks.onLeaveTable();
    });
  }

  /** Reage com um meme na hora (vitória, derrota, all-in, cofre). */
  public reactMeme(kind: MemeMood): void {
    this.memeTicker?.react(kind);
  }

  /** Flash curto na tela inteira nos momentos grandes. */
  public flash(kind: 'win' | 'loss'): void {
    if (!this.elScreenFlash) return;
    this.elScreenFlash.className = 'screen-flash';
    void this.elScreenFlash.offsetWidth;
    this.elScreenFlash.classList.add(kind);
    window.setTimeout(() => {
      this.elScreenFlash.className = 'screen-flash';
    }, 900);
  }

  public triggerEmote(emoteId: string): void {
    const now = Date.now();
    if (now - this.lastEmoteSentAt < EMOTE_COOLDOWN_MS) return;
    this.lastEmoteSentAt = now;
    sfx.playEmotePop(emoteId);
    socketClient.sendEmote(emoteId);
    this.callbacks.onSendEmote(emoteId);
    this.startCooldownDisplay();
  }

  private startCooldownDisplay(): void {
    if (this.cooldownTimer) window.clearInterval(this.cooldownTimer);
    const update = () => {
      const leftMs = EMOTE_COOLDOWN_MS - (Date.now() - this.lastEmoteSentAt);
      if (leftMs <= 0) {
        this.emoteButtons.forEach((b) => {
          b.disabled = false;
        });
        this.elEmoteCooldown.classList.add('hidden');
        if (this.cooldownTimer) {
          window.clearInterval(this.cooldownTimer);
          this.cooldownTimer = null;
        }
      } else {
        this.emoteButtons.forEach((b) => {
          b.disabled = true;
        });
        this.elEmoteCooldown.classList.remove('hidden');
        this.elEmoteCooldown.textContent = `${Math.ceil(leftMs / 1000)}s`;
      }
    };
    update();
    this.cooldownTimer = window.setInterval(update, 250);
  }

  private syncMuteBtn(): void {
    this.elMuteBtn.textContent = sfx.isMuted() ? '🔇' : '🔊';
    this.elMuteBtn.title = sfx.isMuted() ? 'Ativar som' : 'Silenciar som';
  }

  private syncCameraBtn(): void {
    this.elCameraBtn.textContent =
      this.cameraMode === 'first-person' ? '👁️ 1ª Pessoa' : '🎥 3ª Pessoa';
  }

  public dispose(): void {
    this.unsubGraphics?.();
    this.unsubGraphics = null;
    if (this.cooldownTimer) window.clearInterval(this.cooldownTimer);
    if (this.donoClearTimer) window.clearTimeout(this.donoClearTimer);
    if (this.allInTimer) window.clearTimeout(this.allInTimer);
    if (this.caloteTimer) window.clearTimeout(this.caloteTimer);
    this.memeTicker?.dispose();
    this.memeTicker = null;
    this.root.remove();
  }
}
