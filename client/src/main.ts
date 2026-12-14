import './styles/main.css';
import { EMOTES, type GameTableId, type RoomState } from '@cassino/shared';
import { CasinoWorld } from './scene/CasinoWorld';
import { onGraphicsQualityChange } from './scene/graphics';
import { sfx } from './audio/sfx';
import {
  clearStoredSession,
  getInviteCodeFromUrl,
  loadStoredSession,
  socketClient,
} from './net/socketClient';
import { LobbyOverlay } from './ui/LobbyOverlay';
import { HudOverlay } from './ui/HudOverlay';
import { JukeboxPanel } from './ui/JukeboxPanel';
import { TablePanels } from './ui/TablePanels';
import { SocialModals } from './ui/SocialModals';

const appMount = document.getElementById('app');
if (!appMount) {
  throw new Error('Missing #app container in index.html');
}

const worldContainer = document.createElement('div');
worldContainer.className = 'world-container';
const uiLayer = document.createElement('div');
uiLayer.className = 'ui-layer';
appMount.append(worldContainer, uiLayer);

let currentRoom: RoomState | null = null;
let localPlayerId: string | null = null;
let lastSeatedTable: GameTableId | null = null;
let lastRocketPhase: string | null = null;
let lastKnownChips: number | null = null;

function releasePointerLock(): void {
  if (document.pointerLockElement) {
    document.exitPointerLock?.();
  }
}

const world = new CasinoWorld(worldContainer, {
  onMove: (transform) => {
    if (localPlayerId) {
      socketClient.sendMove(transform);
    }
  },
  onInteractTable: (tableId) => {
    if (!localPlayerId) return;
    sfx.playClick();
    releasePointerLock();
    void socketClient.sitTable(tableId).then((res) => {
      if (!res.ok) {
        hud.showToast(res.error);
      } else {
        world.focusTable(tableId);
      }
    });
  },
  onNearbyTableChange: (tableId) => {
    hud.setNearbyTable(tableId);
  },
  onInteractMirror: () => {
    if (!localPlayerId) return;
    sfx.playClick();
    releasePointerLock();
    socialModals.openMirrorModal();
  },
  onNearbyMirrorChange: (near) => {
    hud.setNearbyMirror(near);
  },
  onInteractJukebox: () => {
    if (!localPlayerId) return;
    sfx.playClick();
    releasePointerLock();
    jukeboxPanel.openModal();
  },
  onNearbyJukeboxChange: (near) => {
    hud.setNearbyJukebox(near);
  },
  onInteractNpc: (npcId) => {
    if (!localPlayerId) return;
    sfx.playClick();
    releasePointerLock();
    socialModals.openNpcBanterModal(npcId);
  },
  onNearbyNpcChange: (npcId) => {
    hud.setNearbyNpc(npcId);
  },
  onNearbyPlayerChange: (playerId) => {
    hud.setNearbyPlayer(playerId);
  },
  onInteractPlayer: (playerId) => {
    if (!localPlayerId) return;
    sfx.playClick();
    releasePointerLock();
    socialModals.openPlayerInteractModal(playerId);
  },
  onNearDanceFloorChange: (near) => {
    hud.setNearDanceFloor(near);
  },
});

onGraphicsQualityChange((quality) => {
  world.setGraphicsQuality(quality);
});

const handleLeaveTable = (): void => {
  void socketClient.leaveTable().then((res) => {
    if (!res.ok) {
      hud.showToast(res.error);
    } else {
      world.focusTable(null);
    }
  });
};

const handleToggleCamera = (): void => {
  const next = world.getCameraMode() === 'first-person' ? 'third-person' : 'first-person';
  world.setCameraMode(next);
  hud.setCameraMode(next);
  hud.showToast(next === 'first-person' ? 'Câmera: 1ª Pessoa' : 'Câmera: 3ª Pessoa', 'info');
};

const hud = new HudOverlay(uiLayer, {
  onSitNearby: (tableId) => {
    releasePointerLock();
    void socketClient.sitTable(tableId).then((res) => {
      if (!res.ok) {
        hud.showToast(res.error);
      } else {
        world.focusTable(tableId);
      }
    });
  },
  onLeaveTable: handleLeaveTable,
  onOpenLoans: () => {
    releasePointerLock();
    socialModals.openLoansDrawer();
  },
  onOpenMinimap: () => {
    releasePointerLock();
    socialModals.toggleMinimapModal();
  },
  onOpenMirror: () => {
    releasePointerLock();
    socialModals.toggleMirrorModal();
  },
  onOpenJukebox: () => {
    releasePointerLock();
    jukeboxPanel.toggleModal();
  },
  onInteractNpc: (npcId) => {
    releasePointerLock();
    socialModals.openNpcBanterModal(npcId);
  },
  onInteractPlayer: (playerId) => {
    releasePointerLock();
    socialModals.openPlayerInteractModal(playerId);
  },
  onDance: () => {
    if (!localPlayerId) return;
    world.triggerEmote(localPlayerId, 'danca-boteco');
    void socketClient.sendEmote('danca-boteco');
  },
  onToggleCamera: handleToggleCamera,
  onSendEmote: (emoteId) => {
    if (localPlayerId) {
      world.triggerEmote(localPlayerId, emoteId);
    }
  },
});

const tablePanels = new TablePanels(uiLayer, {
  onToast: (message, kind) => hud.showToast(message, kind),
  onLeaveTable: handleLeaveTable,
  onLocalWin: (amount) => {
    if (localPlayerId) {
      world.triggerWin(localPlayerId, amount);
    }
  },
  onChalk: () => {
    world.triggerChalkAnimation();
  },
});

const socialModals = new SocialModals(uiLayer, {
  onToast: (message, kind) => hud.showToast(message, kind),
  onTeleportZone: (zoneId) => {
    const me = currentRoom && localPlayerId ? currentRoom.players[localPlayerId] : null;
    if (me?.seatedTable) {
      void socketClient.leaveTable().then(() => {
        world.focusTable(null);
        world.teleportToZone(zoneId);
      });
    } else {
      world.teleportToZone(zoneId);
    }
  },
  onTeleportAndSit: (tableId) => {
    releasePointerLock();
    const sitNow = () => {
      world.teleportToZone(tableId);
      void socketClient.sitTable(tableId).then((res) => {
        if (!res.ok) hud.showToast(res.error);
        else world.focusTable(tableId);
      });
    };
    const me = currentRoom && localPlayerId ? currentRoom.players[localPlayerId] : null;
    if (me?.seatedTable) {
      void socketClient.leaveTable().then(() => {
        world.focusTable(null);
        sitNow();
      });
    } else {
      sitNow();
    }
  },
  onNpcReaction: (npcId, emoteId, bubbleText) => {
    world.triggerNpcReaction(npcId, emoteId, bubbleText);
  },
});

const jukeboxPanel = new JukeboxPanel(uiLayer, {
  onToast: (message, kind) => hud.showToast(message, kind),
  onDance: () => {
    if (!localPlayerId) return;
    world.triggerEmote(localPlayerId, 'danca-boteco');
    void socketClient.sendEmote('danca-boteco');
  },
});

const lobby = new LobbyOverlay(uiLayer, {
  onJoinedRoom: (_roomCode, playerId) => {
    enterRoomView(playerId);
  },
});

function enterRoomView(playerId: string): void {
  localPlayerId = playerId;
  lobby.hide();
  hud.show();
  hud.setCameraMode(world.getCameraMode());
  world.resize();
  if (currentRoom) {
    syncAllViews(currentRoom);
  }
}

function syncAllViews(room: RoomState): void {
  currentRoom = room;
  if (!localPlayerId) return;

  const me = room.players[localPlayerId];
  const seated = me?.seatedTable ?? null;
  if (seated !== lastSeatedTable) {
    lastSeatedTable = seated;
    if (seated) releasePointerLock();
    world.focusTable(seated);
  }

  if (me) {
    if (lastKnownChips !== null && me.chips > lastKnownChips + 40 && room.phase === 'playing') {
      const gained = me.chips - lastKnownChips;
      world.triggerWin(localPlayerId, gained);
      hud.flash('win');
      hud.reactMeme('win');
      if (gained >= 350) {
        sfx.playBigWin();
        hud.showBigWinCallout(me.name, gained);
      }
    }
    lastKnownChips = me.chips;
  }

  world.syncRoom(room, localPlayerId);
  hud.syncRoom(room, localPlayerId);
  tablePanels.syncRoom(room, localPlayerId);
  socialModals.syncRoom(room, localPlayerId);
  if (room.jukebox) {
    jukeboxPanel.syncState(room.jukebox, localPlayerId);
  }
}

/* ==========================================================================
   Socket.IO Real-Time Event Listeners
   ========================================================================== */

const sock = socketClient.socket;

sock.on('room:state', (room) => {
  syncAllViews(room);
});

sock.on('player:moved', ({ playerId, transform }) => {
  if (!currentRoom || !localPlayerId || playerId === localPlayerId) return;
  const target = currentRoom.players[playerId];
  if (!target) return;
  target.transform = transform;
  world.syncRoom(currentRoom, localPlayerId);
});

sock.on('emote:play', ({ playerId, emoteId }) => {
  if (playerId !== localPlayerId) {
    sfx.playEmotePop(emoteId);
  }
  world.triggerEmote(playerId, emoteId);
});

sock.on('player:allin', ({ playerId, playerName, tableId, amount }) => {
  if (!localPlayerId) return;
  const isInRocket = currentRoom?.players[localPlayerId]?.seatedTable === 'rocket';
  sfx.playAllInHorn();
  world.triggerAllIn(playerId, tableId, isInRocket);
  hud.showAllInAlert(playerName, tableId, amount, isInRocket);
  hud.reactMeme('allin');
});

sock.on('dono:speak', ({ text, mood }) => {
  hud.showDonoSpeak(text, mood);
});

sock.on('table:roulette', (rouletteState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.tables.roulette = rouletteState;
  tablePanels.syncRoom(currentRoom, localPlayerId);
  world.syncRoom(currentRoom, localPlayerId);
});

sock.on('table:blackjack', (bjState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.tables.blackjack = bjState;
  tablePanels.syncRoom(currentRoom, localPlayerId);
  world.syncRoom(currentRoom, localPlayerId);
});

sock.on('table:rocket', (rocketState) => {
  if (!currentRoom || !localPlayerId) return;
  if (rocketState.phase === 'crashed' && lastRocketPhase !== 'crashed') {
    world.triggerCrashExplosion();
    hud.flash('loss');
    hud.reactMeme('loss');
  }
  lastRocketPhase = rocketState.phase;
  currentRoom.tables.rocket = rocketState;
  tablePanels.syncRoom(currentRoom, localPlayerId);
  world.syncRoom(currentRoom, localPlayerId);
});

sock.on('game:state', ({ gameId, state }) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.extraGames[gameId] = state;
  tablePanels.syncRoom(currentRoom, localPlayerId);
});

sock.on('vault:update', (vaultState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.vaultEvent = vaultState;
  releasePointerLock();
  socialModals.syncRoom(currentRoom, localPlayerId);
  if (vaultState.active && !vaultState.resolved) {
    hud.reactMeme('vault');
  } else if (vaultState.resolved) {
    hud.flash(vaultState.winnerId === localPlayerId ? 'win' : 'loss');
    hud.reactMeme(vaultState.winnerId === localPlayerId ? 'win' : 'loss');
  }
});

sock.on('rescue:open', (rescueState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.activeRescue = rescueState;
  releasePointerLock();
  socialModals.syncRoom(currentRoom, localPlayerId);
});

sock.on('rescue:closed', ({ outcome, creditorName }) => {
  if (currentRoom && localPlayerId) {
    currentRoom.activeRescue = null;
    socialModals.syncRoom(currentRoom, localPlayerId);
  }
  if (outcome === 'rescued' && creditorName) {
    hud.showToast(`Resgate fechado por ${creditorName}!`, 'info');
  } else {
    hud.showToast('Renascimento automático: +300 🪙 (com débito na Banca Final).', 'info');
  }
});

sock.on('calote:shame', ({ debtorId, debtorName, amountOwed }) => {
  sfx.playCaloteSiren();
  world.triggerCaloteShame(debtorId);
  hud.showCaloteStamp(debtorName, amountOwed);
  hud.reactMeme('loss');
});

sock.on('rule:vote_open', (voteState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.pendingRuleVote = voteState;
  socialModals.syncRoom(currentRoom, localPlayerId);
});

sock.on('feed:entry', (entry) => {
  hud.appendFeedEntry(entry);
});

sock.on('jukebox:update', (jbState) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.jukebox = jbState;
  world.syncRoom(currentRoom, localPlayerId);
  hud.syncRoom(currentRoom, localPlayerId);
  jukeboxPanel.syncState(jbState, localPlayerId);
});

sock.on('contract:update', (contract) => {
  hud.setSecretContract(contract);
});

sock.on('pvp:private', (payload) => {
  tablePanels.setPvpPrivate(payload);
});

sock.on('social:toast_play', ({ fromName, toName }) => {
  sfx.playWin();
  hud.showToast(`🥃 ${fromName} e ${toName} brindaram Água de Bandido!`, 'info');
});

sock.on('duel:started', ({ duel }) => {
  sfx.playAllInHorn();
  if (!currentRoom || !localPlayerId) return;
  if (duel.challengerId === localPlayerId || duel.opponentId === localPlayerId) {
    releasePointerLock();
    world.focusTable(duel.gameId);
  }
});

sock.on('match:finished', ({ podium, trophies }) => {
  if (!currentRoom || !localPlayerId) return;
  currentRoom.phase = 'finished';
  currentRoom.podium = podium;
  currentRoom.trophies = trophies;
  releasePointerLock();
  world.focusTable(null);
  world.syncRoom(currentRoom, localPlayerId);
  tablePanels.syncRoom(currentRoom, localPlayerId);
  socialModals.syncRoom(currentRoom, localPlayerId);
});

sock.on('error:toast', ({ message }) => {
  hud.showToast(message, 'error');
});

/* ==========================================================================
   Keyboard Shortcuts, Resize & F5 Reconnection
   ========================================================================== */

window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (!localPlayerId || !currentRoom) return;

  const key = e.key.toLowerCase();
  if (key === 'm' && !e.repeat) {
    sfx.playClick();
    releasePointerLock();
    socialModals.toggleMinimapModal();
  } else if (key === 'c' && !e.repeat) {
    sfx.playClick();
    releasePointerLock();
    socialModals.toggleMirrorModal();
  } else if (key === 'j' && !e.repeat) {
    sfx.playClick();
    releasePointerLock();
    jukeboxPanel.toggleModal();
  } else if (key === 'v' && !e.repeat) {
    // CasinoWorld handles the V camera toggle itself; sync HUD state after it runs
    queueMicrotask(() => {
      const mode = world.getCameraMode();
      hud.setCameraMode(mode);
      hud.showToast(mode === 'first-person' ? 'Câmera: 1ª Pessoa' : 'Câmera: 3ª Pessoa', 'info');
    });
  } else if (e.key === 'Escape') {
    if (jukeboxPanel.isOpen()) {
      jukeboxPanel.closeModal();
      return;
    }
    if (socialModals.isOverlayModalOpen()) {
      socialModals.closeInteractiveModals();
      return;
    }
    const me = currentRoom.players[localPlayerId];
    if (me?.seatedTable) {
      handleLeaveTable();
    }
  } else if (e.key >= '1' && e.key <= '8') {
    const idx = Number(e.key) - 1;
    const emote = EMOTES[idx];
    if (emote) {
      hud.triggerEmote(emote.id);
    }
  }
});

window.addEventListener('resize', () => {
  world.resize();
});

async function tryAutoReconnect(): Promise<void> {
  const saved = loadStoredSession();
  const urlCode = getInviteCodeFromUrl();
  if (!saved) return;
  if (urlCode && urlCode !== saved.roomCode) {
    clearStoredSession();
    return;
  }

  lobby.setStatus(`Reconectando à sala ${saved.roomCode}...`);
  const res = await socketClient.reconnectRoom(saved.roomCode, saved.sessionToken);
  if (res.ok && res.data) {
    enterRoomView(res.data.playerId);
  } else {
    lobby.setStatus('');
  }
}

void tryAutoReconnect();
