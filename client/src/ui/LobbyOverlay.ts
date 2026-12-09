import {
  BODY_SIZES,
  BODY_SIZE_SCALES,
  COSMETIC_CATALOG,
  DEFAULT_MATCH_SECONDS,
  EMOTES,
  EYE_STYLES,
  FAST_MATCH_SECONDS,
  GAME_CATALOG,
  MATERIAL_FINISHES,
  MOUTH_STYLES,
  QUICK_COLORS,
  SKIN_TONES,
  WING_THEMES,
  type AvatarConfig,
  type CosmeticSlot,
  type RoomConfig,
} from '@cassino/shared';
import { AvatarPreview } from '../scene/AvatarPreview';
import { sfx } from '../audio/sfx';
import { AMBIENT_MEMES, WIN_MEMES, randomMeme } from './memes';
import {
  getInviteCodeFromUrl,
  loadStoredProfile,
  saveStoredProfile,
  socketClient,
} from '../net/socketClient';

export interface LobbyCallbacks {
  onJoinedRoom: (roomCode: string, playerId: string) => void;
}

const COSMETIC_SLOTS: ReadonlyArray<{ id: CosmeticSlot; label: string }> = [
  { id: 'hair', label: '💈 Cabelo' },
  { id: 'head', label: '🎩 Cabeça' },
  { id: 'face', label: '🕶️ Rosto' },
  { id: 'outfit', label: '👕 Roupa' },
  { id: 'accessory', label: '🎱 Acessório' },
  { id: 'effect', label: '✨ Efeito' },
  { id: 'pet', label: '🐶 Pet' },
];

export interface AvatarCustomizerOptions {
  avatar: AvatarConfig;
  caption?: string;
  onChange: (avatar: AvatarConfig) => void;
}

/**
 * Reusable live 3D Avatar Customizer widget (used in both Lobby and In-Game Camarim Mirror).
 * Organized into a sleek 2-tab switcher (Aparência / Guarda-Roupa) beside the tall neon turntable arch.
 */
export class AvatarCustomizerWidget {
  private readonly mount: HTMLElement;
  private readonly onChange: (avatar: AvatarConfig) => void;
  private avatar: AvatarConfig;
  private activeTab: 'appearance' | 'wardrobe' = 'appearance';
  private activeSlot: CosmeticSlot = 'hair';
  private captionText: string;
  private preview: AvatarPreview | null = null;
  private elColorPicker!: HTMLInputElement;
  private elCaption!: HTMLElement;
  private elSlotTabs!: HTMLElement;
  private elCosmeticItems!: HTMLElement;
  private elAppearancePanel!: HTMLElement;
  private elWardrobePanel!: HTMLElement;

  constructor(mount: HTMLElement, options: AvatarCustomizerOptions) {
    this.mount = mount;
    this.avatar = structuredClone(options.avatar);
    this.captionText = options.caption ?? 'Jogador(a) do Boteco';
    this.onChange = options.onChange;
    this.render();
  }

  public setAvatar(next: AvatarConfig): void {
    this.avatar = structuredClone(next);
    this.preview?.updateConfig(this.avatar);
    this.refreshChoiceStates();
    this.renderCosmeticSlotItems();
  }

  public setCaption(text: string): void {
    this.captionText = text || 'Jogador(a) do Boteco';
    if (this.elCaption) {
      this.elCaption.textContent = this.captionText;
    }
  }

  public resize(): void {
    this.preview?.resize();
  }

  private emitChange(): void {
    this.preview?.updateConfig(this.avatar);
    this.onChange(structuredClone(this.avatar));
  }

  private render(): void {
    this.mount.innerHTML = `
      <div class="avatar-stage-wrap">
        <div class="avatar-turntable-col">
          <div class="avatar-preview-box" data-role="preview-box">
            <div class="avatar-preview-caption" data-role="preview-caption"></div>
          </div>
          <div>
            <span class="field-label" style="margin-bottom:4px;">Testar Emotes 3D</span>
            <div class="emote-preview-strip" data-role="emote-preview-strip"></div>
          </div>
        </div>

        <div class="avatar-controls">
          <div class="customizer-tabs-bar" role="tablist">
            <button type="button" class="customizer-tab-btn active" role="tab" data-ctab="appearance">
              ✨ Aparência
            </button>
            <button type="button" class="customizer-tab-btn" role="tab" data-ctab="wardrobe">
              🎩 Guarda-Roupa
            </button>
          </div>

          <!-- Tab 1: Appearance -->
          <div class="customizer-tab-panel" data-cpanel="appearance">
            <div>
              <span class="field-label">Cor da Roupa</span>
              <div class="color-row" data-role="color-presets"></div>
            </div>

            <div>
              <span class="field-label">Tom de Pele</span>
              <div class="color-row" data-role="skin-tones"></div>
            </div>

            <div>
              <span class="field-label">Tamanho do Corpo</span>
              <div class="chip-grid" data-role="body-sizes"></div>
            </div>

            <div>
              <span class="field-label">Acabamento</span>
              <div class="chip-grid" data-role="material-finishes"></div>
            </div>

            <div>
              <span class="field-label">Olhos (7 estilos)</span>
              <div class="chip-grid" data-role="eye-styles"></div>
            </div>

            <div>
              <span class="field-label">Boca (5 estilos)</span>
              <div class="chip-grid" data-role="mouth-styles"></div>
            </div>
          </div>

          <!-- Tab 2: Wardrobe (all 7 cosmetic slots including hair) -->
          <div class="customizer-tab-panel hidden" data-cpanel="wardrobe">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="field-label" style="margin:0;">Cosméticos por Categoria</span>
              <button type="button" class="btn btn-ghost btn-sm" data-action="clear-wardrobe">
                Limpar Tudo
              </button>
            </div>
            <div class="cosmetic-slot-tabs" data-role="cosmetic-slot-tabs"></div>
            <div class="cosmetic-items-box">
              <div class="chip-grid" data-role="cosmetic-slot-items"></div>
            </div>
            <div style="font-size:0.74rem; color:var(--cream-muted); line-height:1.4;" data-role="wardrobe-summary"></div>
          </div>
        </div>
      </div>
    `;

    const previewHost = this.mount.querySelector('[data-role="preview-box"]') as HTMLElement;
    this.elCaption = this.mount.querySelector('[data-role="preview-caption"]') as HTMLElement;
    this.elSlotTabs = this.mount.querySelector('[data-role="cosmetic-slot-tabs"]') as HTMLElement;
    this.elCosmeticItems = this.mount.querySelector('[data-role="cosmetic-slot-items"]') as HTMLElement;
    this.elAppearancePanel = this.mount.querySelector('[data-cpanel="appearance"]') as HTMLElement;
    this.elWardrobePanel = this.mount.querySelector('[data-cpanel="wardrobe"]') as HTMLElement;
    this.elCaption.textContent = this.captionText;

    // 2-Tab Customizer Switcher
    this.mount.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        sfx.playClick();
        this.activeTab = tabBtn.dataset.ctab === 'wardrobe' ? 'wardrobe' : 'appearance';
        this.syncCustomizerTabs();
      });
    });

    this.mount.querySelector('[data-action="clear-wardrobe"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.avatar.equipped = {};
      this.renderCosmeticSlotItems();
      this.emitChange();
    });

    // 8 Emote Preview buttons
    const emoteStrip = this.mount.querySelector('[data-role="emote-preview-strip"]') as HTMLElement;
    EMOTES.forEach((em) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-preview-btn';
      btn.textContent = em.emoji;
      btn.title = `Testar ${em.label}`;
      btn.addEventListener('click', () => {
        sfx.playEmotePop(em.id);
        this.preview?.playEmotePreview(em.id);
      });
      emoteStrip.appendChild(btn);
    });

    // Colors + Native picker
    const colorRow = this.mount.querySelector('[data-role="color-presets"]') as HTMLElement;
    QUICK_COLORS.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.color = hex;
        this.elColorPicker.value = hex;
        this.refreshChoiceStates();
        this.emitChange();
      });
      colorRow.appendChild(btn);
    });

    this.elColorPicker = document.createElement('input');
    this.elColorPicker.type = 'color';
    this.elColorPicker.className = 'color-picker-native';
    this.elColorPicker.value = this.avatar.color;
    this.elColorPicker.title = 'Escolher qualquer cor';
    this.elColorPicker.addEventListener('input', () => {
      this.avatar.color = this.elColorPicker.value;
      this.refreshChoiceStates();
      this.emitChange();
    });
    colorRow.appendChild(this.elColorPicker);

    // Skin tones
    const skinRow = this.mount.querySelector('[data-role="skin-tones"]') as HTMLElement;
    SKIN_TONES.forEach((hex) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.dataset.skin = hex;
      btn.style.backgroundColor = hex;
      btn.title = `Pele ${hex}`;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.skinTone = hex;
        this.refreshChoiceStates();
        this.emitChange();
      });
      skinRow.appendChild(btn);
    });

    // Body Sizes
    const sizeRow = this.mount.querySelector('[data-role="body-sizes"]') as HTMLElement;
    BODY_SIZES.forEach((size) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.size = size;
      btn.textContent = BODY_SIZE_SCALES[size].label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.bodySize = size;
        this.refreshChoiceStates();
        this.emitChange();
      });
      sizeRow.appendChild(btn);
    });

    // Material Finishes
    const finishRow = this.mount.querySelector('[data-role="material-finishes"]') as HTMLElement;
    MATERIAL_FINISHES.forEach((fin) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.finish = fin.id;
      btn.textContent = fin.priceStars ? `${fin.label} (${fin.priceStars}⭐)` : fin.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.materialFinish = fin.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      finishRow.appendChild(btn);
    });

    // 7 Eye Styles
    const eyeRow = this.mount.querySelector('[data-role="eye-styles"]') as HTMLElement;
    EYE_STYLES.forEach((eye) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.eye = eye.id;
      btn.title = eye.description ?? '';
      btn.textContent = eye.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.eyeStyle = eye.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      eyeRow.appendChild(btn);
    });

    // 5 Mouth Styles
    const mouthRow = this.mount.querySelector('[data-role="mouth-styles"]') as HTMLElement;
    MOUTH_STYLES.forEach((mouth) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.mouth = mouth.id;
      btn.textContent = mouth.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.mouthStyle = mouth.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      mouthRow.appendChild(btn);
    });

    // 7 Cosmetic Slot Tabs
    COSMETIC_SLOTS.forEach((slot) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.slotTab = slot.id;
      btn.textContent = slot.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.activeSlot = slot.id;
        this.renderCosmeticSlotItems();
      });
      this.elSlotTabs.appendChild(btn);
    });

    this.syncCustomizerTabs();
    this.refreshChoiceStates();
    this.renderCosmeticSlotItems();
    this.preview = new AvatarPreview(previewHost, this.avatar);
  }

  private syncCustomizerTabs(): void {
    const isWardrobe = this.activeTab === 'wardrobe';
    this.elAppearancePanel.classList.toggle('hidden', isWardrobe);
    this.elWardrobePanel.classList.toggle('hidden', !isWardrobe);
    this.mount.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ctab === this.activeTab);
    });
  }

  private renderCosmeticSlotItems(): void {
    this.elSlotTabs.querySelectorAll<HTMLElement>('[data-slot-tab]').forEach((tab) => {
      const s = tab.dataset.slotTab as CosmeticSlot;
      const equippedInSlot = Boolean(this.avatar.equipped[s]);
      tab.classList.toggle('active', s === this.activeSlot);
      tab.classList.toggle('active-gold', s !== this.activeSlot && equippedInSlot);
    });

    this.elCosmeticItems.innerHTML = '';
    const slotItems = COSMETIC_CATALOG.filter((item) => item.slot === this.activeSlot);
    const currentEquipped = this.avatar.equipped[this.activeSlot];

    const noneBtn = document.createElement('button');
    noneBtn.type = 'button';
    noneBtn.className = `pill-choice ${!currentEquipped ? 'active' : ''}`;
    noneBtn.textContent = 'Nenhum';
    noneBtn.addEventListener('click', () => {
      sfx.playClick();
      delete this.avatar.equipped[this.activeSlot];
      this.renderCosmeticSlotItems();
      this.emitChange();
    });
    this.elCosmeticItems.appendChild(noneBtn);

    slotItems.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = currentEquipped === item.id;
      btn.className = `pill-choice ${isSelected ? 'active-gold' : ''}`;
      btn.textContent = `${item.name} (${item.priceStars}⭐)`;
      btn.title = item.description;
      btn.addEventListener('click', () => {
        sfx.playClick();
        if (isSelected) {
          delete this.avatar.equipped[this.activeSlot];
        } else {
          this.avatar.equipped[this.activeSlot] = item.id;
        }
        this.renderCosmeticSlotItems();
        this.emitChange();
      });
      this.elCosmeticItems.appendChild(btn);
    });

    const summaryEl = this.mount.querySelector('[data-role="wardrobe-summary"]');
    if (summaryEl) {
      const equippedCount = Object.values(this.avatar.equipped).filter(Boolean).length;
      summaryEl.textContent =
        equippedCount > 0
          ? `${equippedCount} item(ns) equipados no seu boneco.`
          : 'Nenhum cosmético equipado — escolha um slot acima para experimentar!';
    }
  }

  private refreshChoiceStates(): void {
    const a = this.avatar;
    this.mount.querySelectorAll<HTMLElement>('.color-swatch').forEach((el) => {
      if (el.dataset.skin) {
        el.classList.toggle('active', el.dataset.skin === (a.skinTone ?? ''));
        return;
      }
      el.classList.toggle('active', el.title.toLowerCase() === a.color.toLowerCase());
    });
    this.mount.querySelectorAll<HTMLElement>('[data-size]').forEach((el) => {
      el.classList.toggle('active', el.dataset.size === a.bodySize);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-finish]').forEach((el) => {
      el.classList.toggle('active', el.dataset.finish === a.materialFinish);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-eye]').forEach((el) => {
      el.classList.toggle('active', el.dataset.eye === a.eyeStyle);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-mouth]').forEach((el) => {
      el.classList.toggle('active', el.dataset.mouth === a.mouthStyle);
    });
  }

  public dispose(): void {
    this.preview?.dispose();
    this.preview = null;
  }
}

export class LobbyOverlay {
  private readonly root: HTMLElement;
  private readonly callbacks: LobbyCallbacks;
  private customizer: AvatarCustomizerWidget | null = null;
  private profile = loadStoredProfile();
  private selectedDuration: number = DEFAULT_MATCH_SECONDS;
  private joinCode: string = getInviteCodeFromUrl();
  private busy = false;
  private drawerOpen = false;
  private drawerTab: 'games' | 'cosmetics' = 'games';

  private elStatus!: HTMLElement;
  private elNameInput!: HTMLInputElement;
  private elCodeInput!: HTMLInputElement;
  private elDrawerBackdrop!: HTMLElement;
  private elDrawerScroll!: HTMLElement;
  private elMuteBtn!: HTMLButtonElement;
  private elDonoMeme!: HTMLElement;
  private donoMemeTimer: number | null = null;
  private lastDonoMeme = '';

  private readonly onWindowResize = (): void => {
    this.customizer?.resize();
  };

  constructor(mount: HTMLElement, callbacks: LobbyCallbacks) {
    this.callbacks = callbacks;
    this.root = document.createElement('div');
    this.root.className = 'lobby-backdrop';
    mount.appendChild(this.root);

    this.render();
    window.addEventListener('resize', this.onWindowResize);
  }

  public show(): void {
    this.root.classList.remove('hidden');
    this.syncMuteButton();
    window.requestAnimationFrame(() => this.customizer?.resize());
  }

  public hide(): void {
    this.root.classList.add('hidden');
  }

  public setStatus(message: string, isError = false): void {
    if (!this.elStatus) return;
    this.elStatus.textContent = message;
    this.elStatus.classList.toggle('error', isError);
  }

  private render(): void {
    const wingsSummary = Object.values(WING_THEMES)
      .map((w) => w.name)
      .join(' • ');

    const marqueeItems = [...AMBIENT_MEMES, ...WIN_MEMES].slice(0, 14);
    const marqueeHalf = marqueeItems
      .map((m) => `<span class="meme-chip">${m.emoji} ${m.text}</span>`)
      .join('');
    const marquee = `
      <div class="lobby-marquee" aria-hidden="true">
        <div class="lobby-marquee-track">${marqueeHalf}${marqueeHalf}</div>
      </div>
    `;

    this.root.innerHTML = `
      <div class="lobby-shell">
        <header class="lobby-header">
          <div class="lobby-brand">
            <h1 class="lobby-title">SOLTA A CARTA!</h1>
            <p class="lobby-subtitle">Boteco Vegas Lounge 3D • 20 Jogos em 5 Alas • 5 NPCs • Até 6 amigos</p>
          </div>
          <div class="lobby-header-actions">
            <button type="button" class="btn btn-cyan btn-sm" data-action="open-catalog">
              Catálogo (20 Jogos &amp; Cosméticos)
            </button>
            <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-mute">
              ${sfx.isMuted() ? '🔇 Som: OFF' : '🔊 Som: ON'}
            </button>
          </div>
        </header>

        ${marquee}

        <div class="lobby-grid">
          <!-- Left Hero Showcase: 3D Avatar Arch + 2-Tab Customizer -->
          <section class="placa placa-neon-cyan lobby-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <h2 class="lobby-card-title" style="margin:0;">SEU BONECO NO LOUNGE</h2>
              <div style="flex:1; min-width:190px; max-width:260px;">
                <input
                  id="lobby-player-name"
                  class="input"
                  type="text"
                  maxlength="18"
                  placeholder="Apelido (Ex: Zé do All-in)"
                />
              </div>
            </div>
            <div data-role="customizer-mount"></div>
          </section>

          <!-- Right Command Center: Create / Join Room -->
          <section class="placa placa-neon-magenta lobby-card">
            <h2 class="lobby-card-title">ENTRAR NO SALÃO</h2>

            <div class="dono-callout">
              <div class="dono-callout-face" aria-hidden="true">🎙️</div>
              <div class="dono-callout-body">
                <span class="dono-callout-name">DONO DA CASA DIZ</span>
                <p class="dono-callout-quote" data-role="dono-meme">BORA BILL!</p>
              </div>
            </div>

            <div class="lobby-actions-split">
              <div class="action-box">
                <span class="field-label">Criar Sala Privada</span>
                <div class="duration-toggle">
                  <button type="button" class="pill-choice" data-duration="${FAST_MATCH_SECONDS}">
                    Rápida (15m)
                  </button>
                  <button type="button" class="pill-choice" data-duration="${DEFAULT_MATCH_SECONDS}">
                    Padrão (20m)
                  </button>
                </div>
                <button type="button" class="btn btn-primary btn-lg" data-action="create-room">
                  CRIAR SALA
                </button>
                <span style="font-size:0.73rem; color:var(--cream-muted);">
                  Todos começam com <strong class="mono-num" style="color:var(--gold);">1.000 🪙</strong>.
                </span>
              </div>

              <div class="action-box">
                <label class="field-label" for="lobby-room-code">Entrar por Código</label>
                <input
                  id="lobby-room-code"
                  class="input input-code"
                  type="text"
                  maxlength="5"
                  placeholder="ZOEIR"
                />
                <button type="button" class="btn btn-gold btn-lg" data-action="join-room">
                  ENTRAR NA SALA
                </button>
                <span style="font-size:0.73rem; color:var(--cream-muted);">
                  Links <code>?sala=CODIGO</code> preenchem na hora.
                </span>
              </div>
            </div>

            <div class="placa" style="padding:10px 12px; border-color:rgba(255,209,59,0.55); background:rgba(34,17,66,0.72);">
              <div style="font-size:0.78rem; font-weight:800; color:var(--gold); margin-bottom:3px;">
                5 ALAS • 40 ESTAÇÕES • 5 NPCs INTERATIVOS
              </div>
              <div style="font-size:0.76rem; color:var(--cream-muted); line-height:1.4;">
                ${wingsSummary}
              </div>
            </div>

            <div class="lobby-status-bar" data-role="status-bar" role="status" aria-live="polite"></div>
          </section>
        </div>

        <footer class="disclaimer-banner">
          <span>⚠️ Jogo fictício, fichas sem valor real. Brincadeira entre amigos.</span>
          <span style="color:var(--cream-muted); font-size:0.76rem;">
            WASD Andar • Mouse Olhar • E Jogar / Camarim / Resenhar com NPC • M Mapa • C Customizar • V Câmera
          </span>
        </footer>
      </div>

      <!-- Catalog Drawer -->
      <div class="drawer-backdrop hidden" data-role="catalog-drawer">
        <aside class="drawer-panel" role="dialog" aria-label="Catálogo do Solta a Carta!">
          <div class="drawer-header">
            <h2 class="lobby-card-title" style="margin:0;">CATÁLOGO OFICIAL</h2>
            <button type="button" class="btn btn-red btn-sm" data-action="close-catalog">Fechar ✕</button>
          </div>
          <div class="drawer-tabs">
            <button type="button" class="btn btn-sm" data-tab="games">20 Jogos</button>
            <button type="button" class="btn btn-sm" data-tab="cosmetics">Cosméticos (⭐)</button>
          </div>
          <div class="drawer-scroll" data-role="drawer-scroll"></div>
        </aside>
      </div>
    `;

    this.elStatus = this.root.querySelector('[data-role="status-bar"]') as HTMLElement;
    this.elNameInput = this.root.querySelector('#lobby-player-name') as HTMLInputElement;
    this.elCodeInput = this.root.querySelector('#lobby-room-code') as HTMLInputElement;
    this.elDrawerBackdrop = this.root.querySelector('[data-role="catalog-drawer"]') as HTMLElement;
    this.elDrawerScroll = this.root.querySelector('[data-role="drawer-scroll"]') as HTMLElement;
    this.elMuteBtn = this.root.querySelector('[data-action="toggle-mute"]') as HTMLButtonElement;
    this.elDonoMeme = this.root.querySelector('[data-role="dono-meme"]') as HTMLElement;

    this.startDonoMeme();

    this.elNameInput.value = this.profile.playerName;
    this.elCodeInput.value = this.joinCode;

    const customizerMount = this.root.querySelector('[data-role="customizer-mount"]') as HTMLElement;
    this.customizer = new AvatarCustomizerWidget(customizerMount, {
      avatar: this.profile.avatar,
      caption: this.profile.playerName || 'Jogador(a) do Boteco',
      onChange: (nextAvatar) => {
        this.profile.avatar = nextAvatar;
        saveStoredProfile(this.profile);
      },
    });

    this.elNameInput.addEventListener('input', () => {
      this.profile.playerName = this.elNameInput.value.slice(0, 18);
      this.customizer?.setCaption(this.profile.playerName);
      saveStoredProfile(this.profile);
    });

    this.elCodeInput.addEventListener('input', () => {
      this.joinCode = this.elCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      this.elCodeInput.value = this.joinCode;
    });

    this.elCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        void this.handleJoin();
      }
    });

    this.syncDurationButtons();
    this.renderDrawerContent();
    this.bindActions();
  }

  private startDonoMeme(): void {
    if (!this.elDonoMeme) return;
    const swap = () => {
      const meme = randomMeme('ambient', this.lastDonoMeme);
      this.lastDonoMeme = meme.text;
      this.elDonoMeme.textContent = `${meme.emoji} ${meme.text}`;
      this.elDonoMeme.classList.remove('dono-meme-pop');
      void this.elDonoMeme.offsetWidth;
      this.elDonoMeme.classList.add('dono-meme-pop');
    };
    swap();
    this.donoMemeTimer = window.setInterval(swap, 5200);
  }

  private syncDurationButtons(): void {
    this.root.querySelectorAll<HTMLElement>('[data-duration]').forEach((btn) => {
      const val = Number(btn.dataset.duration);
      btn.classList.toggle('active', val === this.selectedDuration);
    });
  }

  private syncMuteButton(): void {
    if (this.elMuteBtn) {
      this.elMuteBtn.textContent = sfx.isMuted() ? '🔇 Som: OFF' : '🔊 Som: ON';
    }
  }

  private bindActions(): void {
    this.root.querySelectorAll<HTMLElement>('[data-duration]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.selectedDuration = Number(btn.dataset.duration) || DEFAULT_MATCH_SECONDS;
        this.syncDurationButtons();
      });
    });

    this.root.querySelector('[data-action="create-room"]')?.addEventListener('click', () => {
      void this.handleCreate();
    });

    this.root.querySelector('[data-action="join-room"]')?.addEventListener('click', () => {
      void this.handleJoin();
    });

    this.elMuteBtn.addEventListener('click', () => {
      sfx.toggleMute();
      this.syncMuteButton();
      if (!sfx.isMuted()) sfx.playClick();
    });

    this.root.querySelector('[data-action="open-catalog"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.drawerOpen = true;
      this.elDrawerBackdrop.classList.remove('hidden');
      this.renderDrawerContent();
    });

    this.root.querySelector('[data-action="close-catalog"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.drawerOpen = false;
      this.elDrawerBackdrop.classList.add('hidden');
    });

    this.elDrawerBackdrop.addEventListener('click', (e) => {
      if (e.target === this.elDrawerBackdrop) {
        this.drawerOpen = false;
        this.elDrawerBackdrop.classList.add('hidden');
      }
    });

    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.drawerTab = btn.dataset.tab === 'cosmetics' ? 'cosmetics' : 'games';
        this.renderDrawerContent();
      });
    });
  }

  private renderDrawerContent(): void {
    if (!this.drawerOpen) return;
    this.root.querySelectorAll<HTMLElement>('[data-tab]').forEach((btn) => {
      const isSelected = btn.dataset.tab === this.drawerTab;
      btn.classList.toggle('btn-cyan', isSelected);
      btn.classList.toggle('btn-ghost', !isSelected);
    });

    this.elDrawerScroll.innerHTML = '';

    if (this.drawerTab === 'games') {
      GAME_CATALOG.forEach((g, idx) => {
        const card = document.createElement('div');
        card.className = 'catalog-item';

        const head = document.createElement('div');
        head.className = 'catalog-item-head';

        const name = document.createElement('span');
        name.className = 'catalog-item-name';
        name.textContent = `${idx + 1}. ${g.name}`;

        const badges = document.createElement('div');
        badges.style.display = 'flex';
        badges.style.gap = '6px';

        const statusBadge = document.createElement('span');
        statusBadge.className = `badge ${g.playable ? 'badge-green' : 'badge-dark'}`;
        statusBadge.textContent = g.playable ? 'JOGÁVEL NO SALÃO' : 'EM BREVE';

        const volBadge = document.createElement('span');
        volBadge.className = 'badge badge-gold';
        volBadge.textContent = g.volatility;

        badges.append(statusBadge, volBadge);
        head.append(name, badges);

        const desc = document.createElement('div');
        desc.className = 'catalog-item-desc';
        desc.textContent = g.description;

        card.append(head, desc);
        this.elDrawerScroll.appendChild(card);
      });
    } else {
      COSMETIC_CATALOG.forEach((c, idx) => {
        const card = document.createElement('div');
        card.className = 'catalog-item';

        const head = document.createElement('div');
        head.className = 'catalog-item-head';

        const name = document.createElement('span');
        name.className = 'catalog-item-name';
        name.textContent = `${idx + 1}. ${c.name}`;

        const badges = document.createElement('div');
        badges.style.display = 'flex';
        badges.style.gap = '6px';

        const slotBadge = document.createElement('span');
        slotBadge.className = 'badge badge-cyan';
        slotBadge.textContent = c.slot.toUpperCase();

        const priceBadge = document.createElement('span');
        priceBadge.className = 'badge badge-gold mono-num';
        priceBadge.textContent = `${c.priceStars} ⭐`;

        badges.append(slotBadge, priceBadge);
        head.append(name, badges);

        const desc = document.createElement('div');
        desc.className = 'catalog-item-desc';
        desc.textContent = c.description;

        card.append(head, desc);
        this.elDrawerScroll.appendChild(card);
      });
    }
  }

  private resolvePlayerName(): string {
    const raw = this.elNameInput.value.trim();
    const fallback = `Amigo-${Math.floor(10 + Math.random() * 89)}`;
    const name = (raw || fallback).slice(0, 18);
    this.profile.playerName = name;
    this.elNameInput.value = name;
    this.customizer?.setCaption(name);
    saveStoredProfile(this.profile);
    return name;
  }

  private async handleCreate(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    sfx.playClick();
    this.setStatus('Abrindo sala no Boteco Vegas Lounge...');

    const playerName = this.resolvePlayerName();
    const config: Partial<RoomConfig> = {
      durationSeconds: this.selectedDuration,
      mode: this.selectedDuration === FAST_MATCH_SECONDS ? 'fast' : 'standard',
    };

    const res = await socketClient.createRoom(playerName, this.profile.avatar, config);
    this.busy = false;

    if (!res.ok || !res.data) {
      this.setStatus(res.ok ? 'Erro ao criar sala.' : res.error, true);
      return;
    }

    sfx.playCoin();
    this.setStatus(`Sala ${res.data.roomCode} criada! Entrando...`);
    this.callbacks.onJoinedRoom(res.data.roomCode, res.data.playerId);
  }

  private async handleJoin(): Promise<void> {
    if (this.busy) return;
    const code = this.elCodeInput.value.trim().toUpperCase();
    if (code.length < 4) {
      this.setStatus('Digite o código da sala (5 letras/números).', true);
      this.elCodeInput.focus();
      return;
    }

    this.busy = true;
    sfx.playClick();
    this.setStatus(`Entrando na sala ${code}...`);

    const playerName = this.resolvePlayerName();
    const res = await socketClient.joinRoom(code, playerName, this.profile.avatar);
    this.busy = false;

    if (!res.ok || !res.data) {
      this.setStatus(res.ok ? 'Erro ao entrar na sala.' : res.error, true);
      return;
    }

    sfx.playCoin();
    this.callbacks.onJoinedRoom(res.data.roomCode, res.data.playerId);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onWindowResize);
    if (this.donoMemeTimer !== null) {
      window.clearInterval(this.donoMemeTimer);
      this.donoMemeTimer = null;
    }
    this.customizer?.dispose();
    this.customizer = null;
    this.root.remove();
  }
}
