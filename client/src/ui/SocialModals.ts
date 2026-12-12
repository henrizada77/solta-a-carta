import {
  DUEL_GAMES,
  type DuelChallenge,
  type DuelGameId,
  GAME_CATALOG,
  HOUSE_LOAN_AMOUNT,
  HOUSE_LOAN_THRESHOLD,
  NPC_CATALOG,
  RESCUE_CREDITOR_MIN_CHIPS,
  RESCUE_MAX_OFFER,
  RESCUE_MIN_OFFER,
  TABLE_POSITIONS,
  WING_THEMES,
  type AvatarConfig,
  type GameAla,
  type GameTableId,
  type MapZoneId,
  type NpcDef,
  type RescueClause,
  type RoomState,
} from '@cassino/shared';
import { AvatarPortrait } from '../scene/AvatarPortrait';
import { sfx } from '../audio/sfx';
import { loadStoredProfile, saveStoredProfile, socketClient } from '../net/socketClient';
import { AvatarCustomizerWidget } from './LobbyOverlay';

export interface SocialModalsCallbacks {
  onToast: (message: string, kind?: 'error' | 'info') => void;
  onTeleportZone: (zoneId: MapZoneId) => void;
  onTeleportAndSit: (tableId: GameTableId) => void;
  onNpcReaction: (npcId: string, emoteId: string, bubbleText?: string) => void;
}

export class SocialModals {
  private readonly root: HTMLElement;
  private readonly callbacks: SocialModalsCallbacks;

  private room: RoomState | null = null;
  private localPlayerId: string | null = null;
  private loansOpen = false;
  private minimapOpen = false;
  private mirrorOpen = false;
  private activeNpcId: string | null = null;
  private activeNpcLine = '';
  private mirrorWidget: AvatarCustomizerWidget | null = null;

  private rescueOfferAmount = 350;
  private rescueClause: RescueClause = 'triple';
  private lastVaultActive = false;
  private lastRescueId = '';
  private lastRuleVoteId = '';
  private lastFinished = false;
  private tickTimer: number | null = null;
  private activePlayerId: string | null = null;
  private lastDuelInviteId = '';
  private podiumMinimized = false;
  private selectedDuelGame: DuelGameId = 'sinuca-boteco';
  private selectedDuelBet = 100;

  private elVaultModal!: HTMLElement;
  private elRescueModal!: HTMLElement;
  private elLoansModal!: HTMLElement;
  private elMinimapModal!: HTMLElement;
  private elMirrorModal!: HTMLElement;
  private elNpcModal!: HTMLElement;
  private elPlayerModal!: HTMLElement;
  private elRuleToast!: HTMLElement;
  private elDuelToast!: HTMLElement;
  private elPodiumModal!: HTMLElement;

  constructor(mount: HTMLElement, callbacks: SocialModalsCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    mount.appendChild(this.root);

    this.root.innerHTML = `
      <div class="modal-backdrop hidden" data-modal="vault"></div>
      <div class="modal-backdrop hidden" data-modal="rescue"></div>
      <div class="modal-backdrop hidden" data-modal="loans"></div>
      <div class="modal-backdrop hidden" data-modal="minimap"></div>
      <div class="modal-backdrop hidden" data-modal="mirror"></div>
      <div class="modal-backdrop hidden" data-modal="npc"></div>
      <div class="modal-backdrop hidden" data-modal="player"></div>
      <div class="placa placa-neon-magenta rule-vote-toast hidden" data-modal="rule-vote"></div>
      <div class="placa placa-neon-cyan duel-invite-toast hidden" data-modal="duel-invite"></div>
      <div class="modal-backdrop hidden" data-modal="podium"></div>
    `;

    this.elVaultModal = this.root.querySelector('[data-modal="vault"]') as HTMLElement;
    this.elRescueModal = this.root.querySelector('[data-modal="rescue"]') as HTMLElement;
    this.elLoansModal = this.root.querySelector('[data-modal="loans"]') as HTMLElement;
    this.elMinimapModal = this.root.querySelector('[data-modal="minimap"]') as HTMLElement;
    this.elMirrorModal = this.root.querySelector('[data-modal="mirror"]') as HTMLElement;
    this.elNpcModal = this.root.querySelector('[data-modal="npc"]') as HTMLElement;
    this.elPlayerModal = this.root.querySelector('[data-modal="player"]') as HTMLElement;
    this.elRuleToast = this.root.querySelector('[data-modal="rule-vote"]') as HTMLElement;
    this.elDuelToast = this.root.querySelector('[data-modal="duel-invite"]') as HTMLElement;
    this.elPodiumModal = this.root.querySelector('[data-modal="podium"]') as HTMLElement;

    this.elLoansModal.addEventListener('click', (e) => {
      if (e.target === this.elLoansModal) this.closeLoansDrawer();
    });
    this.elMinimapModal.addEventListener('click', (e) => {
      if (e.target === this.elMinimapModal) this.closeMinimapModal();
    });
    this.elMirrorModal.addEventListener('click', (e) => {
      if (e.target === this.elMirrorModal) this.closeMirrorModal();
    });
    this.elNpcModal.addEventListener('click', (e) => {
      if (e.target === this.elNpcModal) this.closeNpcBanterModal();
    });
    this.elPlayerModal.addEventListener('click', (e) => {
      if (e.target === this.elPlayerModal) this.closePlayerInteractModal();
    });

    this.tickTimer = window.setInterval(() => {
      this.updateCountdowns();
    }, 250);
  }

  public isOverlayModalOpen(): boolean {
    return (
      this.loansOpen ||
      this.minimapOpen ||
      this.mirrorOpen ||
      this.activeNpcId !== null ||
      this.activePlayerId !== null
    );
  }

  public closeInteractiveModals(): void {
    this.closeLoansDrawer();
    this.closeMinimapModal();
    this.closeMirrorModal();
    this.closeNpcBanterModal();
    this.closePlayerInteractModal();
  }

  public openLoansDrawer(): void {
    this.closeMinimapModal();
    this.closeMirrorModal();
    this.closeNpcBanterModal();
    this.closePlayerInteractModal();
    this.loansOpen = true;
    if (this.room && this.localPlayerId) {
      this.renderLoansModal(this.room, this.localPlayerId);
    }
  }

  public closeLoansDrawer(): void {
    this.loansOpen = false;
    this.elLoansModal.classList.add('hidden');
  }

  public toggleMinimapModal(): void {
    if (this.minimapOpen) {
      this.closeMinimapModal();
    } else {
      this.openMinimapModal();
    }
  }

  public openMinimapModal(): void {
    this.closeLoansDrawer();
    this.closeMirrorModal();
    this.closeNpcBanterModal();
    this.minimapOpen = true;
    this.renderMinimapModal();
  }

  public closeMinimapModal(): void {
    this.minimapOpen = false;
    this.elMinimapModal.classList.add('hidden');
  }

  public toggleMirrorModal(): void {
    if (this.mirrorOpen) {
      this.closeMirrorModal();
    } else {
      this.openMirrorModal();
    }
  }

  public openMirrorModal(): void {
    this.closeLoansDrawer();
    this.closeMinimapModal();
    this.closeNpcBanterModal();
    this.mirrorOpen = true;
    this.renderMirrorModal();
  }

  public closeMirrorModal(): void {
    this.mirrorOpen = false;
    this.mirrorWidget?.dispose();
    this.mirrorWidget = null;
    this.elMirrorModal.classList.add('hidden');
    this.elMirrorModal.innerHTML = '';
  }

  public openNpcBanterModal(npcId: string): void {
    const npc = NPC_CATALOG.find((n) => n.id === npcId);
    if (!npc) return;
    this.closeLoansDrawer();
    this.closeMinimapModal();
    this.closeMirrorModal();
    this.activeNpcId = npcId;
    this.activeNpcLine = this.pickContextBanter(npc);
    this.renderNpcBanterModal(npc);
  }

  public closeNpcBanterModal(): void {
    if (this.activeNpcId !== null) {
      AvatarPortrait.shared().detach();
    }
    this.activeNpcId = null;
    this.elNpcModal.classList.add('hidden');
    this.elNpcModal.innerHTML = '';
  }

  public openPlayerInteractModal(targetPlayerId: string): void {
    this.closeLoansDrawer();
    this.closeMinimapModal();
    this.closeMirrorModal();
    this.closeNpcBanterModal();

    if (!this.room || !this.localPlayerId || targetPlayerId === this.localPlayerId) {
      return;
    }
    const target = this.room.players[targetPlayerId];
    const me = this.room.players[this.localPlayerId];
    if (!target || !me) {
      this.callbacks.onToast('Esse jogador saiu do boteco.', 'error');
      return;
    }

    this.activePlayerId = targetPlayerId;
    this.renderPlayerInteractModal(target, me);
  }

  public closePlayerInteractModal(): void {
    if (this.activePlayerId !== null) {
      AvatarPortrait.shared().detach();
    }
    this.activePlayerId = null;
    this.elPlayerModal.classList.add('hidden');
    this.elPlayerModal.innerHTML = '';
  }

  private renderPlayerInteractModal(
    target: RoomState['players'][string],
    me: RoomState['players'][string],
  ): void {
    const gamePills = DUEL_GAMES.map(
      (g) => `
        <button type="button" class="pill-choice ${this.selectedDuelGame === g.id ? 'active' : ''}" data-duel-game="${g.id}">
          ${g.emoji} ${this.escape(g.label)}
        </button>
      `,
    ).join('');

    const bets = [50, 100, 250, 500];
    const betPills = bets
      .map(
        (b) => `
        <button type="button" class="pill-choice mono-num ${this.selectedDuelBet === b ? 'active' : ''}" data-duel-bet="${b}">
          ${b} 🪙
        </button>
      `,
      )
      .join('');

    const canDuel = this.room?.phase === 'playing' && !target.seatedTable && me.chips >= this.selectedDuelBet && target.chips >= this.selectedDuelBet;
    const statusNote = target.seatedTable
      ? 'Jogador já está sentado numa mesa.'
      : this.room?.phase !== 'playing'
        ? 'X1 liberado quando a partida começar.'
        : '';

    this.elPlayerModal.classList.remove('hidden');
    this.elPlayerModal.innerHTML = `
      <div class="placa placa-neon-cyan modal-card" role="dialog" aria-label="Interação com ${this.escape(target.name)}" style="max-width:520px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <div>
            <span class="badge badge-cyan">🤝 RESENHA NO BOTECO</span>
            <h2 class="lobby-title" style="font-size:1.35rem; margin-top:4px;">${this.escape(target.name)}</h2>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="close-player">Fechar (Esc)</button>
        </div>

        <div class="npc-banter-hero">
          <div class="npc-portrait-frame" data-role="player-portrait-slot"></div>
          <div class="npc-banter-bubble" style="display:flex; flex-direction:column; gap:8px; justify-content:center;">
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
              <span class="badge badge-gold mono-num">🪙 ${target.chips.toLocaleString('pt-BR')}</span>
              <span class="badge badge-dark mono-num">⭐ ${target.zoeiraStars}</span>
              ${target.isCaloteiro ? '<span class="badge badge-red">🤡 CALOTEIRO</span>' : ''}
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-action="player-toast">
              🥃 Brindar Água de Bandido
            </button>
          </div>
        </div>

        <div class="placa-muted" style="padding:12px; display:flex; flex-direction:column; gap:10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:0.95rem; color:var(--gold);">⚔️ Desafiar pro X1 (Aposta Extra)</strong>
            ${statusNote ? `<span style="font-size:0.74rem; color:var(--cream-muted);">${this.escape(statusNote)}</span>` : ''}
          </div>
          <div class="pill-choice-row" style="flex-wrap:wrap;">${gamePills}</div>
          <div class="pill-choice-row">${betPills}</div>
          <button type="button" class="btn btn-magenta" data-action="player-duel" ${!canDuel ? 'disabled' : ''}>
            ⚔️ DESAFIAR (${this.selectedDuelBet} 🪙)
          </button>
        </div>
      </div>
    `;

    const slot = this.elPlayerModal.querySelector<HTMLElement>('[data-role="player-portrait-slot"]');
    if (slot) {
      const portrait = AvatarPortrait.shared();
      portrait.setAvatar(target.avatar);
      portrait.attach(slot);
      portrait.react('idle');
    }

    this.elPlayerModal.querySelector('[data-action="close-player"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closePlayerInteractModal();
    });

    this.elPlayerModal.querySelector('[data-action="player-toast"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.toastDrink(target.id).then((res) => {
        if (!res.ok) {
          this.callbacks.onToast(res.error);
        } else {
          this.closePlayerInteractModal();
        }
      });
    });

    this.elPlayerModal.querySelectorAll<HTMLElement>('[data-duel-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        const gid = btn.dataset.duelGame as DuelGameId | undefined;
        if (gid) {
          this.selectedDuelGame = gid;
          if (this.room && this.localPlayerId && this.activePlayerId) {
            const t = this.room.players[this.activePlayerId];
            const m = this.room.players[this.localPlayerId];
            if (t && m) this.renderPlayerInteractModal(t, m);
          }
        }
      });
    });

    this.elPlayerModal.querySelectorAll<HTMLElement>('[data-duel-bet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        const bet = Number(btn.dataset.duelBet || '100');
        if (Number.isFinite(bet) && bet > 0) {
          this.selectedDuelBet = bet;
          if (this.room && this.localPlayerId && this.activePlayerId) {
            const t = this.room.players[this.activePlayerId];
            const m = this.room.players[this.localPlayerId];
            if (t && m) this.renderPlayerInteractModal(t, m);
          }
        }
      });
    });

    this.elPlayerModal.querySelector('[data-action="player-duel"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.challengeDuel(target.id, this.selectedDuelGame, this.selectedDuelBet).then((res) => {
        if (!res.ok) {
          this.callbacks.onToast(res.error);
        } else {
          this.callbacks.onToast(`⚔️ Desafio X1 enviado para ${target.name}!`, 'info');
          this.closePlayerInteractModal();
        }
      });
    });
  }

  public hideAll(): void {
    this.closeInteractiveModals();
    this.elVaultModal.classList.add('hidden');
    this.elRescueModal.classList.add('hidden');
    this.elRuleToast.classList.add('hidden');
    this.elDuelToast.classList.add('hidden');
    this.elPodiumModal.classList.add('hidden');
  }

  public syncRoom(room: RoomState, localPlayerId: string): void {
    this.room = room;
    this.localPlayerId = localPlayerId;

    if (room.vaultEvent && room.vaultEvent.active && room.phase !== 'finished') {
      if (!this.lastVaultActive) {
        this.lastVaultActive = true;
        sfx.playVaultBell();
      }
      this.renderVaultModal(room, localPlayerId);
    } else {
      this.lastVaultActive = false;
      this.elVaultModal.classList.add('hidden');
    }

    if (room.activeRescue && room.phase === 'playing') {
      const rescueKey = `${room.activeRescue.debtorId}:${room.activeRescue.expiresAt}`;
      if (rescueKey !== this.lastRescueId) {
        this.lastRescueId = rescueKey;
        sfx.playAllInHorn();
      }
      this.renderRescueModal(room, localPlayerId);
    } else {
      this.lastRescueId = '';
      this.elRescueModal.classList.add('hidden');
    }

    if (this.loansOpen) {
      this.renderLoansModal(room, localPlayerId);
    }

    if (this.minimapOpen) {
      this.renderMinimapModal();
    }

    if (room.pendingRuleVote && room.phase === 'playing') {
      const voteKey = `${room.pendingRuleVote.card.id}:${room.pendingRuleVote.expiresAt}`;
      if (voteKey !== this.lastRuleVoteId) {
        this.lastRuleVoteId = voteKey;
        sfx.playEmotePop();
      }
      this.renderRuleVote(room, localPlayerId);
    } else {
      this.lastRuleVoteId = '';
      this.elRuleToast.classList.add('hidden');
    }

    const now = Date.now();
    const pendingDuel =
      room.phase === 'playing'
        ? (room.pendingDuels ?? []).find((d) => d.toId === localPlayerId && d.expiresAt > now)
        : undefined;
    if (pendingDuel) {
      if (pendingDuel.id !== this.lastDuelInviteId) {
        this.lastDuelInviteId = pendingDuel.id;
        sfx.playAllInHorn();
      }
      this.renderDuelInviteToast(pendingDuel);
    } else {
      this.lastDuelInviteId = '';
      this.elDuelToast.classList.add('hidden');
    }

    if (room.phase === 'finished' && room.podium) {
      if (!this.lastFinished) {
        this.lastFinished = true;
        this.podiumMinimized = false;
        sfx.playWin();
      }
      this.renderPodiumModal(room, localPlayerId);
    } else {
      this.lastFinished = false;
      this.podiumMinimized = false;
      this.elPodiumModal.classList.add('hidden');
    }
  }

  private updateCountdowns(): void {
    this.root.querySelectorAll<HTMLElement>('[data-countdown-end]').forEach((el) => {
      const end = Number(el.dataset.countdownEnd || '0');
      const secs = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      el.textContent = `${secs}s`;
    });
  }

  /* ========================================================================
     0A. 5-WING MINI-MAP / 20-GAME FAST TRAVEL
     ======================================================================== */
  private renderMinimapModal(): void {
    const hotTable = this.room?.hotTable ?? null;
    const wings = Object.values(WING_THEMES);

    const wingsHtml = wings
      .map((w) => {
        const games = GAME_CATALOG.filter((g) => g.ala === (w.ala as GameAla));
        const buttonsHtml = games
          .map((g) => {
            const isHot = hotTable === g.id;
            const stationCount = TABLE_POSITIONS[g.id]?.stations?.length ?? 2;
            return `
              <button type="button" class="wing-game-btn" data-teleport="${g.id}">
                <span>${this.escape(g.name)}</span>
                <span style="display:flex; gap:4px; align-items:center;">
                  ${isHot ? '<span class="badge badge-gold">🔥 2X</span>' : ''}
                  <span class="badge badge-cyan" title="${stationCount} estações no salão">${stationCount}x</span>
                  <span class="badge badge-dark">${this.escape(g.volatility)}</span>
                </span>
              </button>
            `;
          })
          .join('');

        return `
          <div class="wing-card" style="--wing-accent:${w.accentColor};">
            <div class="wing-card-head">
              <h3 class="wing-card-title">${this.escape(w.name)}</h3>
              <span class="wing-card-sub">${this.escape(w.subtitle)}</span>
            </div>
            <div class="wing-games-list">${buttonsHtml}</div>
          </div>
        `;
      })
      .join('');

    this.elMinimapModal.classList.remove('hidden');
    this.elMinimapModal.innerHTML = `
      <div class="placa placa-neon-cyan minimap-card" role="dialog" aria-label="Mapa das 5 Alas e 20 Jogos">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
          <div>
            <h2 class="lobby-card-title" style="margin:0;">🗺️ MEGA SALÃO — 5 ALAS, 20 JOGOS &amp; 40 ESTAÇÕES</h2>
            <span style="font-size:0.82rem; color:var(--cream-muted);">
              2 mesas/máquinas por jogo! Clique em qualquer estação para teleportar na hora.
            </span>
          </div>
          <button type="button" class="btn btn-red btn-sm" data-action="close-minimap">Fechar ✕</button>
        </div>

        <div class="minimap-landmarks">
          <button type="button" class="btn btn-gold btn-sm" data-teleport="vault">🏦 Cofre Central</button>
          <button type="button" class="btn btn-primary btn-sm" data-teleport="mirror">🪞 Camarim &amp; Espelho</button>
          <button type="button" class="btn btn-cyan btn-sm" data-teleport="bar">🍺 Bar da Resenha</button>
        </div>

        <div class="minimap-wings-grid">
          ${wingsHtml}
        </div>
      </div>
    `;

    this.elMinimapModal.querySelector('[data-action="close-minimap"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closeMinimapModal();
    });

    this.elMinimapModal.querySelectorAll<HTMLButtonElement>('[data-teleport]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        const zoneId = btn.dataset.teleport as MapZoneId;
        this.closeMinimapModal();
        this.callbacks.onTeleportZone(zoneId);
      });
    });
  }

  /* ========================================================================
     0B. IN-GAME CAMARIM / MIRROR AVATAR CUSTOMIZER
     ======================================================================== */
  private renderMirrorModal(): void {
    const me = this.room && this.localPlayerId ? this.room.players[this.localPlayerId] : null;
    const stored = loadStoredProfile();
    const initialAvatar: AvatarConfig = structuredClone(me?.avatar ?? stored.avatar);
    const caption = me?.name ?? (stored.playerName || 'Jogador(a)');

    this.elMirrorModal.classList.remove('hidden');
    this.elMirrorModal.innerHTML = `
      <div class="placa placa-neon-magenta mirror-modal-card" role="dialog" aria-label="Camarim e Espelho">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <div>
            <h2 class="lobby-card-title" style="margin:0; color:var(--neon-magenta);">🪞 CAMARIM &amp; ESPELHO NEON</h2>
            <span style="font-size:0.8rem; color:var(--cream-muted);">
              Suas alterações são sincronizadas ao vivo para todos na sala!
            </span>
          </div>
          <button type="button" class="btn btn-green btn-sm" data-action="close-mirror">Pronto ✓</button>
        </div>
        <div data-role="mirror-customizer-mount"></div>
      </div>
    `;

    const mount = this.elMirrorModal.querySelector('[data-role="mirror-customizer-mount"]') as HTMLElement;
    this.mirrorWidget?.dispose();
    this.mirrorWidget = new AvatarCustomizerWidget(mount, {
      avatar: initialAvatar,
      caption,
      onChange: (nextAvatar) => {
        const profile = loadStoredProfile();
        profile.avatar = nextAvatar;
        saveStoredProfile(profile);
        socketClient.updateAvatar(nextAvatar);
      },
    });

    window.requestAnimationFrame(() => this.mirrorWidget?.resize());

    this.elMirrorModal.querySelector('[data-action="close-mirror"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closeMirrorModal();
    });
  }

  private pickContextBanter(npc: NpcDef): string {
    const me = this.room && this.localPlayerId ? this.room.players[this.localPlayerId] : null;
    let pool: readonly string[] = npc.banterLines.default;
    if (me?.isCaloteiro && npc.banterLines.caloteiro.length > 0) {
      pool = npc.banterLines.caloteiro;
    } else if (me && me.chips < 200 && npc.banterLines.broke.length > 0) {
      pool = npc.banterLines.broke;
    } else if (me && me.chips >= 1500 && npc.banterLines.rich.length > 0) {
      pool = npc.banterLines.rich;
    }
    return pool[Math.floor(Math.random() * pool.length)] ?? npc.ambientLines[0] ?? 'Bora resenhar!';
  }

  private renderNpcBanterModal(npc: NpcDef): void {
    this.elNpcModal.classList.remove('hidden');
    this.elNpcModal.innerHTML = `
      <div class="placa placa-gold npc-banter-card" role="dialog" aria-label="Resenha com ${this.escape(npc.name)}">
        <div class="npc-banter-header">
          <div class="npc-banter-portrait" data-role="npc-portrait-slot">${npc.isDog ? '🐶' : ''}</div>
          <div style="flex:1; min-width:0;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <h2 class="lobby-card-title" style="margin:0; color:var(--gold);">${this.escape(npc.name)}</h2>
              <span class="badge badge-cyan">${this.escape(npc.role)}</span>
            </div>
            <div style="font-size:0.78rem; color:var(--cream-muted); margin-top:3px;">
              ${this.escape(npc.title)}
            </div>
          </div>
          <button type="button" class="btn btn-red btn-sm" data-action="close-npc">Fechar</button>
        </div>

        <div class="npc-banter-speech" data-role="npc-speech">
          “${this.escape(this.activeNpcLine)}”
        </div>

        <div class="npc-banter-actions">
          <button type="button" class="btn btn-primary" data-action="npc-roast">
            Zuar de volta 😂
          </button>
          <button type="button" class="btn btn-gold" data-action="npc-special">
            ${npc.specialAction.emoji} ${this.escape(npc.specialAction.label)}
          </button>
        </div>
      </div>
    `;

    if (!npc.isDog) {
      const slot = this.elNpcModal.querySelector<HTMLElement>('[data-role="npc-portrait-slot"]');
      if (slot) {
        const portrait = AvatarPortrait.shared();
        portrait.setAvatar(npc.avatar);
        portrait.attach(slot);
        portrait.react('idle');
      }
    }

    const speechEl = this.elNpcModal.querySelector<HTMLElement>('[data-role="npc-speech"]');

    this.elNpcModal.querySelector('[data-action="close-npc"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closeNpcBanterModal();
    });

    this.elNpcModal.querySelector('[data-action="npc-roast"]')?.addEventListener('click', () => {
      const roasts = npc.banterLines.roastBack;
      const line = roasts[Math.floor(Math.random() * roasts.length)] ?? 'Olha o respeito no meu boteco!';
      this.activeNpcLine = line;
      if (speechEl) speechEl.textContent = `“${line}”`;

      const emoteId = npc.isDog ? 'ai-meu-deus' : 'e-mentira';
      if (npc.isDog) sfx.playDog();
      else sfx.playEmotePop(emoteId);
      if (!npc.isDog) AvatarPortrait.shared().react('win');
      this.callbacks.onNpcReaction(npc.id, emoteId, line);
    });

    this.elNpcModal.querySelector('[data-action="npc-special"]')?.addEventListener('click', () => {
      const sa = npc.specialAction;
      if (sa.id === 'sinuca_x1') {
        sfx.playCue();
        this.callbacks.onNpcReaction(npc.id, 'vai-que-e-tua', sa.responseLine);
        this.closeNpcBanterModal();
        this.callbacks.onTeleportAndSit(sa.targetTableId ?? 'sinuca-boteco');
      } else if (sa.id === 'order_drink') {
        sfx.playWin();
        this.activeNpcLine = sa.responseLine;
        if (speechEl) speechEl.textContent = `“${sa.responseLine}”`;
        if (!npc.isDog) AvatarPortrait.shared().react('win');
        this.callbacks.onNpcReaction(npc.id, 'vai-que-e-tua', sa.responseLine);
        this.callbacks.onToast('🥃 Seu Bira serviu dois dedos de Água de Bandido (por conta da casa!)', 'info');
      } else if (sa.id === 'pet_dog') {
        sfx.playDog();
        this.activeNpcLine = sa.responseLine;
        if (speechEl) speechEl.textContent = `“${sa.responseLine}”`;
        this.callbacks.onNpcReaction(npc.id, 'vai-que-e-tua', sa.responseLine);
        this.callbacks.onToast('🐾 Pitoco abanou o rabo e pediu mais carinho!', 'info');
      } else if (sa.id === 'lucky_tip') {
        sfx.playCoin();
        const game = GAME_CATALOG[Math.floor(Math.random() * GAME_CATALOG.length)];
        const tipLine = `${sa.responseLine} Hoje a boa tá em "${game?.name ?? 'Roleta da Sorte Torta'}" — vai sem olhar!`;
        this.activeNpcLine = tipLine;
        if (speechEl) speechEl.textContent = `“${tipLine}”`;
        if (!npc.isDog) AvatarPortrait.shared().react('win');
        this.callbacks.onNpcReaction(npc.id, 'to-de-olho', tipLine);
      } else if (sa.id === 'open_loans') {
        sfx.playClick();
        this.callbacks.onNpcReaction(npc.id, 'cade-dinheiro', sa.responseLine);
        this.closeNpcBanterModal();
        this.openLoansDrawer();
      }
    });
  }

  /* ========================================================================
     1. VAULT CENTRAL 30s MINI-EVENT
     ======================================================================== */
  private renderVaultModal(room: RoomState, localId: string): void {
    const ve = room.vaultEvent;
    if (!ve) return;
    const me = room.players[localId];
    const myEntry = ve.participants[localId];
    const secs = Math.max(0, Math.ceil((ve.endsAt - Date.now()) / 1000));
    const hasSubmitted = ve.kind !== 'button_rush' && Boolean(myEntry && myEntry.choice !== undefined);

    let controlsHtml = '';
    if (ve.resolved) {
      controlsHtml = `
        <div class="placa placa-gold" style="padding:14px; text-align:center;">
          <div class="display-font" style="font-size:1.25rem; color:var(--gold);">
            🏆 ${ve.winnerName ? `${this.escape(ve.winnerName)} LEVOU O COFRE!` : 'COFRE ACUMULADO!'}
          </div>
          <div class="mono-num" style="margin-top:6px; color:var(--win-green);">
            Prêmio: ${ve.prizePool.toLocaleString('pt-BR')} 🪙
          </div>
        </div>
      `;
    } else if (hasSubmitted) {
      controlsHtml = `
        <div class="badge badge-green" style="justify-content:center; padding:10px;">
          ✅ Jogada registrada (${String(myEntry?.choice)})! Aguardando o resto do salão...
        </div>
      `;
    } else if (ve.kind === 'blind_auction') {
      const maxBid = me?.chips ?? 0;
      const bids = [50, 150, 300, maxBid].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i);
      controlsHtml = `
        <div style="font-size:0.84rem; color:var(--cream-muted);">
          Dê um lance secreto! O maior lance leva <strong class="mono-num">${ve.prizePool} 🪙</strong> do Cofre.
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${bids
            .map(
              (b) =>
                `<button type="button" class="btn btn-gold" data-vault-choice="${b}">Ofertar ${b} 🪙</button>`,
            )
            .join('')}
          <button type="button" class="btn btn-ghost" data-vault-choice="0">Passar (0 🪙)</button>
        </div>
      `;
    } else if (ve.kind === 'high_card') {
      controlsHtml = `
        <div style="font-size:0.84rem; color:var(--cream-muted);">Escolha uma carta da mesa do Cofre — maior valor vence!</div>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px;">
          <button type="button" class="btn btn-primary btn-lg" data-vault-choice="1">🃏 Carta 1</button>
          <button type="button" class="btn btn-cyan btn-lg" data-vault-choice="2">🃏 Carta 2</button>
          <button type="button" class="btn btn-gold btn-lg" data-vault-choice="3">🃏 Carta 3</button>
        </div>
      `;
    } else if (ve.kind === 'vault_dice') {
      controlsHtml = `
        <div style="font-size:0.84rem; color:var(--cream-muted);">Role os dados do Cofre agora!</div>
        <button type="button" class="btn btn-gold btn-lg" data-vault-choice="roll">🎲 ROLAR DADO DO COFRE!</button>
      `;
    } else {
      const myClicks = myEntry?.score ?? 0;
      controlsHtml = `
        <div style="font-size:0.84rem; color:var(--cream-muted);">
          Clique o máximo que conseguir antes do sino! Seus cliques: <strong class="mono-num" style="color:var(--gold);">${myClicks}</strong>
        </div>
        <button type="button" class="btn btn-primary btn-lg" data-vault-choice="press">🚨 BATER NO BOTÃO DO COFRE! (${myClicks})</button>
      `;
    }

    const participantsHtml = Object.values(ve.participants)
      .map((p) => {
        const badge =
          p.score !== undefined && ve.resolved
            ? `<span class="badge badge-gold mono-num">${p.score}</span>`
            : p.choice !== undefined
              ? '<span class="badge badge-green">Pronto</span>'
              : '<span class="badge badge-dark">Pensando...</span>';
        return `<div class="player-mini-row"><span>${this.escape(p.playerName)}</span>${badge}</div>`;
      })
      .join('');

    this.elVaultModal.classList.remove('hidden');
    this.elVaultModal.innerHTML = `
      <div class="placa placa-gold modal-card" role="dialog" aria-label="Rodada do Cofre Central">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <h2 class="lobby-card-title" style="margin:0; color:var(--gold);">🏦 ${this.escape(ve.title)}</h2>
          <span class="badge badge-magenta mono-num" data-countdown-end="${ve.endsAt}">${secs}s</span>
        </div>
        <p style="margin:0; font-size:0.88rem; color:var(--cream);">${this.escape(ve.description)}</p>
        <div class="hud-pill hud-pill-gold" style="justify-content:center;">
          <span>Prêmio da Rodada ${ve.roundNumber}:</span>
          <span class="mono-num" style="color:var(--gold); font-size:1.15rem;">${ve.prizePool.toLocaleString('pt-BR')} 🪙</span>
        </div>
        ${controlsHtml}
        <div style="display:flex; flex-direction:column; gap:5px; padding:10px; background:rgba(11,5,22,0.6); border-radius:var(--radius-sm);">
          ${participantsHtml || '<span style="font-size:0.78rem; color:var(--cream-muted);">Nenhum participante ainda.</span>'}
        </div>
      </div>
    `;

    this.elVaultModal.querySelectorAll<HTMLButtonElement>('[data-vault-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playCoin();
        const raw = btn.dataset.vaultChoice ?? '1';
        const num = Number(raw);
        const choice = Number.isNaN(num) ? raw : num;
        void socketClient.submitVaultChoice(choice).then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
        });
      });
    });
  }

  /* ========================================================================
     2. BANKRUPTCY RESCUE 15s AUCTION
     ======================================================================== */
  private renderRescueModal(room: RoomState, localId: string): void {
    const rescue = room.activeRescue;
    if (!rescue) return;
    const me = room.players[localId];
    const isDebtor = localId === rescue.debtorId;
    const secs = Math.max(0, Math.ceil((rescue.expiresAt - Date.now()) / 1000));

    let bodyHtml = '';
    if (isDebtor) {
      const offersHtml =
        rescue.offers.length > 0
          ? rescue.offers
              .map((o) => {
                const clauseText =
                  o.clause === 'triple'
                    ? `Devolver o TRIPLO (${o.amount * 3} 🪙) em 4 rodadas`
                    : 'Sócio Majoritário: 50% da sua banca ao bater 1.000 🪙';
                return `
                  <div class="catalog-item">
                    <div class="catalog-item-head">
                      <strong>${this.escape(o.creditorName)} oferece ${o.amount} 🪙</strong>
                      <button type="button" class="btn btn-green btn-sm" data-accept-offer="${o.id}">Aceitar!</button>
                    </div>
                    <div class="catalog-item-desc">${clauseText}</div>
                  </div>
                `;
              })
              .join('')
          : `<div style="font-size:0.84rem; color:var(--cream-muted);">Aguardando propostas de resgate dos amigos...</div>`;

      bodyHtml = `
        <p style="margin:0; font-size:0.88rem;">
          Você zerou a banca! Aceite um padrinho agiota ou recuse tudo para pegar o <strong>Renascimento de 300 🪙</strong> (com débito na Banca Final).
        </p>
        <div style="display:flex; flex-direction:column; gap:8px;">${offersHtml}</div>
        <button type="button" class="btn btn-ghost" data-action="decline-rescue">
          Recusar e Renascer (300 🪙 de débito)
        </button>
      `;
    } else {
      const canOffer = (me?.chips ?? 0) >= RESCUE_CREDITOR_MIN_CHIPS;
      const alreadyOffered = rescue.offers.some((o) => o.creditorId === localId);
      const amounts = [RESCUE_MIN_OFFER, 400, RESCUE_MAX_OFFER];

      bodyHtml = `
        <p style="margin:0; font-size:0.88rem;">
          <strong>${this.escape(rescue.debtorName)}</strong> quebrou! Quer salvar e virar padrinho com cláusula de resenha?
        </p>
        ${
          alreadyOffered
            ? `<div class="badge badge-green">✅ Sua proposta já foi enviada!</div>`
            : !canOffer
              ? `<div class="badge badge-dark">Precisa de pelo menos ${RESCUE_CREDITOR_MIN_CHIPS} 🪙 para resgatar.</div>`
              : `
                <div>
                  <span class="field-label">Valor do Resgate</span>
                  <div class="chip-grid">
                    ${amounts
                      .map(
                        (a) =>
                          `<button type="button" class="pill-choice ${this.rescueOfferAmount === a ? 'active' : ''}" data-r-amt="${a}">${a} 🪙</button>`,
                      )
                      .join('')}
                  </div>
                </div>
                <div>
                  <span class="field-label">Cláusula do Pacto</span>
                  <div class="chip-grid">
                    <button type="button" class="pill-choice ${this.rescueClause === 'triple' ? 'active' : ''}" data-r-clause="triple">
                      Triplo ou Nada (3x)
                    </button>
                    <button type="button" class="pill-choice ${this.rescueClause === 'equity' ? 'active' : ''}" data-r-clause="equity">
                      50% Pós-Recuperação
                    </button>
                  </div>
                </div>
                <button type="button" class="btn btn-primary btn-lg" data-action="send-rescue-offer">
                  🤝 ENVIAR PROPOSTA (${this.rescueOfferAmount} 🪙)
                </button>
              `
        }
      `;
    }

    this.elRescueModal.classList.remove('hidden');
    this.elRescueModal.innerHTML = `
      <div class="placa placa-red modal-card" role="dialog" aria-label="Janela de Resgate de Falido">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <h2 class="lobby-card-title" style="margin:0; color:var(--alert-red);">🆘 TEM GENTE NO CHÃO!</h2>
          <span class="badge badge-gold mono-num" data-countdown-end="${rescue.expiresAt}">${secs}s</span>
        </div>
        ${bodyHtml}
      </div>
    `;

    this.elRescueModal.querySelectorAll<HTMLButtonElement>('[data-accept-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playCoin();
        const offerId = btn.dataset.acceptOffer!;
        void socketClient.respondRescue(true, offerId).then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
        });
      });
    });

    this.elRescueModal.querySelector('[data-action="decline-rescue"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.respondRescue(false).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.elRescueModal.querySelectorAll<HTMLButtonElement>('[data-r-amt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.rescueOfferAmount = Number(btn.dataset.rAmt);
        this.renderRescueModal(room, localId);
      });
    });

    this.elRescueModal.querySelectorAll<HTMLButtonElement>('[data-r-clause]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.rescueClause = btn.dataset.rClause === 'equity' ? 'equity' : 'triple';
        this.renderRescueModal(room, localId);
      });
    });

    this.elRescueModal.querySelector('[data-action="send-rescue-offer"]')?.addEventListener('click', () => {
      sfx.playCoin();
      void socketClient.offerRescue(rescue.debtorId, this.rescueOfferAmount, this.rescueClause).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });
  }

  /* ========================================================================
     3. ACTIVE LOANS / REPAY / FORGIVE DRAWER
     ======================================================================== */
  private renderLoansModal(room: RoomState, localId: string): void {
    const me = room.players[localId];
    const canHouseLoan = Boolean(
      me && room.phase === 'playing' && me.chips < HOUSE_LOAN_THRESHOLD && !me.houseLoanUsed,
    );

    const loansHtml =
      room.loans.length > 0
        ? room.loans
            .map((loan) => {
              const remaining = Math.max(0, loan.amountOwed - loan.amountPaid);
              const isDebtor = loan.debtorId === localId;
              const isCreditor = loan.creditorId === localId;
              const statusBadge =
                loan.status === 'active'
                  ? `<span class="badge badge-gold">Vence R${loan.dueAtVaultRound}</span>`
                  : loan.status === 'defaulted'
                    ? `<span class="badge badge-red">CALOTE!</span>`
                    : loan.status === 'forgiven'
                      ? `<span class="badge badge-cyan">PERDOADA</span>`
                      : `<span class="badge badge-green">QUITADA</span>`;

              const canPay =
                isDebtor &&
                (loan.status === 'active' || loan.status === 'defaulted') &&
                (me?.chips ?? 0) > 0 &&
                remaining > 0;
              const canForgive = isCreditor && (loan.status === 'active' || loan.status === 'defaulted');

              return `
                <div class="catalog-item">
                  <div class="catalog-item-head">
                    <strong>${this.escape(loan.debtorName)} → ${this.escape(loan.creditorName)}</strong>
                    ${statusBadge}
                  </div>
                  <div class="catalog-item-desc mono-num">
                    Pegou: ${loan.principal} 🪙 • Falta: ${remaining} 🪙
                    ${loan.kind === 'rescue_equity' ? ' (Cláusula 50%)' : ''}
                  </div>
                  <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
                    ${canPay ? `<button type="button" class="btn btn-green btn-sm" data-repay-all="${loan.id}">Pagar Tudo (${Math.min(me?.chips ?? 0, remaining)} 🪙)</button>` : ''}
                    ${canForgive ? `<button type="button" class="btn btn-cyan btn-sm" data-forgive="${loan.id}">Perdoar Dívida</button>` : ''}
                  </div>
                </div>
              `;
            })
            .join('')
        : `<div style="font-size:0.86rem; color:var(--cream-muted);">Nenhum empréstimo registrado na sala ainda.</div>`;

    this.elLoansModal.classList.remove('hidden');
    this.elLoansModal.innerHTML = `
      <div class="placa placa-neon-cyan modal-card" role="dialog" aria-label="Empréstimos e Dívidas">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <h2 class="lobby-card-title" style="margin:0;">💸 CADERNINHO DO BOTECO</h2>
          <button type="button" class="btn btn-red btn-sm" data-action="close-loans">Fechar ✕</button>
        </div>
        ${
          canHouseLoan
            ? `<button type="button" class="btn btn-gold" data-action="take-house-loan">
                 🤵 Pegar Agiota Oficial (+${HOUSE_LOAN_AMOUNT} 🪙 • taxa 30% em 3 rodadas)
               </button>`
            : ''
        }
        <div style="display:flex; flex-direction:column; gap:8px; max-height:55vh; overflow-y:auto;">
          ${loansHtml}
        </div>
      </div>
    `;

    this.elLoansModal.querySelector('[data-action="close-loans"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closeLoansDrawer();
    });

    this.elLoansModal.querySelector('[data-action="take-house-loan"]')?.addEventListener('click', () => {
      sfx.playCoin();
      void socketClient.takeHouseLoan().then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.elLoansModal.querySelectorAll<HTMLButtonElement>('[data-repay-all]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playCoin();
        const loanId = btn.dataset.repayAll!;
        void socketClient.repayLoan(loanId).then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
        });
      });
    });

    this.elLoansModal.querySelectorAll<HTMLButtonElement>('[data-forgive]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playEmotePop();
        const loanId = btn.dataset.forgive!;
        void socketClient.forgiveLoan(loanId).then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
          else this.callbacks.onToast('Dívida perdoada! "Tá perdoado, mas não esquece."', 'info');
        });
      });
    });
  }

  /* ========================================================================
     4. RULE CARD VOTE TOAST
     ======================================================================== */
  private renderRuleVote(room: RoomState, localId: string): void {
    const rv = room.pendingRuleVote;
    if (!rv) return;
    const secs = Math.max(0, Math.ceil((rv.expiresAt - Date.now()) / 1000));
    const myVote = rv.votes[localId];
    const yesCount = Object.values(rv.votes).filter(Boolean).length;
    const noCount = Object.values(rv.votes).filter((v) => !v).length;

    this.elRuleToast.classList.remove('hidden');
    this.elRuleToast.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <strong class="display-font" style="color:var(--gold); font-size:0.98rem;">📜 CARTA DE REGRA: ${this.escape(rv.card.title)}</strong>
        <span class="badge badge-cyan mono-num" data-countdown-end="${rv.expiresAt}">${secs}s</span>
      </div>
      <div style="font-size:0.84rem; color:var(--cream);">${this.escape(rv.card.description)}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <span style="font-size:0.76rem; color:var(--cream-muted);">Votos: 👍 ${yesCount} • 👎 ${noCount}</span>
        ${
          myVote === undefined
            ? `<div style="display:flex; gap:8px;">
                 <button type="button" class="btn btn-green btn-sm" data-rule-vote="yes">Aceitar Regra</button>
                 <button type="button" class="btn btn-red btn-sm" data-rule-vote="no">Regra de Fora de Hora!</button>
               </div>`
            : `<span class="badge badge-gold">Você votou: ${myVote ? 'ACEITAR' : 'CANCELAR'}</span>`
        }
      </div>
    `;

    this.elRuleToast.querySelector('[data-rule-vote="yes"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.voteRule(true).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });

    this.elRuleToast.querySelector('[data-rule-vote="no"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.voteRule(false).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });
  }

  /* ========================================================================
     5. END-OF-MATCH PODIUM + TROPHIES + ZOEIRA STARS (⭐)
     ======================================================================== */
  private renderDuelInviteToast(duel: DuelChallenge): void {
    const gameMeta = DUEL_GAMES.find((g) => g.id === duel.gameId);
    const gameTitle = gameMeta ? `${gameMeta.emoji} ${gameMeta.label}` : duel.gameId;

    this.elDuelToast.classList.remove('hidden');
    this.elDuelToast.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <span class="badge badge-cyan">⚔️ DESAFIO X1!</span>
        <span class="badge badge-dark mono-num" data-countdown-end="${duel.expiresAt}">18s</span>
      </div>
      <div style="font-size:0.9rem;">
        <strong>${this.escape(duel.fromName)}</strong> te chamou pro X1 em <strong>${this.escape(gameTitle)}</strong>!
      </div>
      <div class="mono-num" style="font-size:0.84rem; color:var(--gold);">
        Aposta extra da mesa: ${duel.bet.toLocaleString('pt-BR')} 🪙
      </div>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;" data-action="duel-accept">
          ✅ Aceitar X1
        </button>
        <button type="button" class="btn btn-danger btn-sm" style="flex:1;" data-action="duel-decline">
          🏃 Correr
        </button>
      </div>
    `;

    this.elDuelToast.querySelector('[data-action="duel-accept"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.respondDuel(duel.id, true).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
        this.elDuelToast.classList.add('hidden');
      });
    });
    this.elDuelToast.querySelector('[data-action="duel-decline"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.respondDuel(duel.id, false).then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
        this.elDuelToast.classList.add('hidden');
      });
    });
  }

  private renderPodiumModal(room: RoomState, localId: string): void {
    const podium = room.podium ?? [];
    const trophies = room.trophies ?? [];
    const me = room.players[localId];
    const isHost = Boolean(me?.isHost);

    const podiumHtml = podium
      .map((p) => {
        const medal = p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : `#${p.rank}`;
        const contractBadge = p.contractBonus
          ? p.contractBonus.completed
            ? `<div style="font-size:0.72rem; color:var(--neon-cyan); margin-top:2px;">🕵️ ${p.contractBonus.emoji} ${this.escape(p.contractBonus.title)} (+${p.contractBonus.rewardChips} 🪙)</div>`
            : `<div style="font-size:0.7rem; color:var(--cream-muted); opacity:0.72; margin-top:2px;">🕵️ Contrato falhou: ${this.escape(p.contractBonus.title)}</div>`
          : '';
        return `
          <div class="podium-row ${p.rank === 1 ? 'rank-1' : ''}">
            <div>
              <strong style="font-size:0.98rem;">${medal} ${this.escape(p.playerName)}</strong>
              <div style="font-size:0.75rem; color:var(--cream-muted);">${this.escape(p.title)}</div>
              ${contractBadge}
            </div>
            <div style="text-align:right;">
              <div class="mono-num" style="color:var(--gold); font-size:1rem;">${p.finalBankroll.toLocaleString('pt-BR')} 🪙</div>
              <div class="mono-num" style="font-size:0.76rem; color:var(--neon-cyan);">+${p.earnedStars} ⭐</div>
            </div>
          </div>
        `;
      })
      .join('');

    const trophiesHtml = trophies
      .map(
        (t) => `
        <div class="catalog-item">
          <div class="catalog-item-head">
            <strong style="color:var(--gold);">🏆 ${this.escape(t.title)}</strong>
            <span class="badge badge-cyan mono-num">+${t.rewardStars} ⭐</span>
          </div>
          <div class="catalog-item-desc">${this.escape(t.winnerName)} — ${this.escape(t.statLabel)}</div>
        </div>
      `,
      )
      .join('');

    this.elPodiumModal.className = `modal-backdrop podium-dock${this.podiumMinimized ? ' podium-minimized' : ''}`;

    if (this.podiumMinimized) {
      this.elPodiumModal.innerHTML = `
        <div class="placa placa-gold" style="pointer-events:auto; padding:10px 14px; display:flex; align-items:center; gap:10px;">
          <strong style="font-size:0.86rem;">🏆 Pódio 3D ao Vivo</strong>
          <button type="button" class="btn btn-primary btn-sm" data-action="toggle-podium-view">📊 Abrir Placar Final</button>
        </div>
      `;
      this.elPodiumModal.querySelector('[data-action="toggle-podium-view"]')?.addEventListener('click', () => {
        sfx.playClick();
        this.podiumMinimized = false;
        this.renderPodiumModal(room, localId);
      });
      return;
    }

    this.elPodiumModal.innerHTML = `
      <div class="placa placa-gold modal-card" role="dialog" aria-label="Pódio Final da Partida">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <h2 class="lobby-title" style="font-size:1.35rem;">FIM DE NOITE NO BOTECO!</h2>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-podium-view">🎬 Admirar Pódio 3D</button>
        </div>
        <div style="display:flex; flex-direction:column; gap:8px;">${podiumHtml}</div>
        ${
          trophies.length > 0
            ? `<div>
                 <span class="field-label">Troféus da Zoeira (⭐)</span>
                 <div class="trophy-grid">${trophiesHtml}</div>
               </div>`
            : ''
        }
        ${
          isHost
            ? `<button type="button" class="btn btn-primary btn-lg" data-action="play-again">
                 🔄 JOGAR DE NOVO (NOVA PARTIDA)
               </button>`
            : `<div class="badge badge-dark" style="justify-content:center; padding:10px;">
                 Aguardando o host iniciar outra partida...
               </div>`
        }
      </div>
    `;

    this.elPodiumModal.querySelector('[data-action="toggle-podium-view"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.podiumMinimized = true;
      this.renderPodiumModal(room, localId);
    });

    this.elPodiumModal.querySelector('[data-action="play-again"]')?.addEventListener('click', () => {
      sfx.playClick();
      void socketClient.resetMatch().then((res) => {
        if (!res.ok) this.callbacks.onToast(res.error);
      });
    });
  }

  private escape(str: string): string {
    return str
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  public dispose(): void {
    this.mirrorWidget?.dispose();
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    this.root.remove();
  }
}
