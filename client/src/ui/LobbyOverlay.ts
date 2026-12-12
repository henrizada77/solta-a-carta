import {
  AVATAR_PRESETS,
  BEARD_STYLES,
  BODY_SIZES,
  BODY_SIZE_SCALES,
  CHEEK_STYLES,
  COSMETIC_CATALOG,
  DEFAULT_AVATAR,
  DEFAULT_MATCH_SECONDS,
  EMOTES,
  EYE_COLORS,
  EYE_STYLES,
  EYEBROW_STYLES,
  FAST_MATCH_SECONDS,
  GAME_CATALOG,
  HAIR_COLORS,
  MATERIAL_FINISHES,
  MOUTH_STYLES,
  QUICK_COLORS,
  SECONDARY_COLORS,
  SKIN_TONES,
  WING_THEMES,
  type AvatarConfig,
  type CosmeticSlot,
  type RoomConfig,
} from '@cassino/shared';
import { AvatarPreview, type PreviewFocusMode } from '../scene/AvatarPreview';
import { sfx } from '../audio/sfx';
import { AMBIENT_MEMES, WIN_MEMES, randomMeme } from './memes';
import {
  getInviteCodeFromUrl,
  loadSavedLooks,
  loadStoredProfile,
  saveLookSlot,
  saveStoredProfile,
  socketClient,
} from '../net/socketClient';
import {
  cycleGraphicsQuality,
  GRAPHICS_LABELS,
  loadGraphicsQuality,
  onGraphicsQualityChange,
  type GraphicsQuality,
} from '../scene/graphics';

export interface LobbyCallbacks {
  onJoinedRoom: (roomCode: string, playerId: string) => void;
}

const WARDROBE_SLOTS: ReadonlyArray<{ id: CosmeticSlot; label: string }> = [
  { id: 'head', label: '🎩 Cabeça' },
  { id: 'face', label: '🕶️ Rosto' },
  { id: 'outfit', label: '👕 Roupa' },
  { id: 'back', label: '🪽 Costas' },
  { id: 'accessory', label: '💎 Acessório' },
  { id: 'effect', label: '✨ Aura' },
  { id: 'pet', label: '🐶 Pet' },
];

type StudioTabId = 'body' | 'face' | 'wardrobe' | 'presets';

export interface AvatarCustomizerOptions {
  avatar: AvatarConfig;
  caption?: string;
  onChange: (avatar: AvatarConfig) => void;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/**
 * Reusable live 3D Avatar Pro Studio (used in both Lobby and In-Game Camarim Mirror).
 * Features 4 tabs (Corpo, Rosto, Guarda-Roupa, Presets), turntable zoom/spin/randomizer,
 * independent colors for every body zone, proportion sliders, and 61 cosmetics across 8 slots.
 */
export class AvatarCustomizerWidget {
  private readonly mount: HTMLElement;
  private readonly onChange: (avatar: AvatarConfig) => void;
  private avatar: AvatarConfig;
  private activeTab: StudioTabId = 'body';
  private activeSlot: CosmeticSlot = 'head';
  private focusMode: PreviewFocusMode = 'full';
  private autoSpin = true;
  private captionText: string;
  private preview: AvatarPreview | null = null;

  private elPrimaryPicker!: HTMLInputElement;
  private elSecondaryPicker!: HTMLInputElement;
  private elSkinPicker!: HTMLInputElement;
  private elHairPicker!: HTMLInputElement;
  private elCaption!: HTMLElement;
  private elSlotTabs!: HTMLElement;
  private elCosmeticItems!: HTMLElement;
  private elCosmeticDesc!: HTMLElement;

  constructor(mount: HTMLElement, options: AvatarCustomizerOptions) {
    this.mount = mount;
    this.avatar = {
      ...structuredClone(DEFAULT_AVATAR),
      ...structuredClone(options.avatar),
      equipped: { ...(options.avatar.equipped ?? {}) },
    };
    this.captionText = options.caption ?? 'Jogador(a) do Boteco';
    this.onChange = options.onChange;
    this.render();
  }

  public setAvatar(next: AvatarConfig): void {
    this.avatar = {
      ...structuredClone(DEFAULT_AVATAR),
      ...structuredClone(next),
      equipped: { ...(next.equipped ?? {}) },
    };
    this.preview?.updateConfig(this.avatar);
    this.refreshAllControls();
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

  private randomizeAvatar(): void {
    const equipped: Partial<Record<CosmeticSlot, string>> = {};
    const bySlot = (slot: CosmeticSlot) => COSMETIC_CATALOG.filter((c) => c.slot === slot);
    if (Math.random() > 0.15) equipped.hair = pickRandom(bySlot('hair')).id;
    if (Math.random() > 0.35) equipped.head = pickRandom(bySlot('head')).id;
    if (Math.random() > 0.35) equipped.face = pickRandom(bySlot('face')).id;
    if (Math.random() > 0.25) equipped.outfit = pickRandom(bySlot('outfit')).id;
    if (Math.random() > 0.45) equipped.back = pickRandom(bySlot('back')).id;
    if (Math.random() > 0.45) equipped.accessory = pickRandom(bySlot('accessory')).id;
    if (Math.random() > 0.5) equipped.effect = pickRandom(bySlot('effect')).id;
    if (Math.random() > 0.55) equipped.pet = pickRandom(bySlot('pet')).id;

    this.avatar = {
      bodySize: pickRandom(BODY_SIZES),
      color: pickRandom(QUICK_COLORS),
      secondaryColor: pickRandom(SECONDARY_COLORS),
      skinTone: pickRandom(SKIN_TONES),
      hairColor: pickRandom(HAIR_COLORS),
      eyeColor: pickRandom(EYE_COLORS).id,
      eyeStyle: pickRandom(EYE_STYLES).id,
      eyebrowStyle: pickRandom(EYEBROW_STYLES).id,
      mouthStyle: pickRandom(MOUTH_STYLES).id,
      beardStyle: pickRandom(BEARD_STYLES).id,
      cheekStyle: pickRandom(CHEEK_STYLES).id,
      materialFinish: pickRandom(MATERIAL_FINISHES).id,
      heightScale: Number((0.92 + Math.random() * 0.2).toFixed(2)),
      buildScale: Number((0.9 + Math.random() * 0.22).toFixed(2)),
      headScale: Number((0.94 + Math.random() * 0.18).toFixed(2)),
      equipped,
    };

    sfx.playWin();
    this.preview?.playEmotePreview(pickRandom(EMOTES).id);
    this.refreshAllControls();
    this.emitChange();
  }

  private render(): void {
    this.mount.innerHTML = `
      <div class="avatar-stage-wrap">
        <div class="avatar-turntable-col">
          <div class="avatar-preview-box" data-role="preview-box" title="Arraste para girar • Scroll para dar zoom">
            <div class="avatar-preview-caption" data-role="preview-caption"></div>
          </div>

          <div class="studio-toolbar">
            <button type="button" class="pill-choice active" data-focus="full" title="Câmera corpo inteiro">🧍 Corpo</button>
            <button type="button" class="pill-choice" data-focus="face" title="Zoom no rosto">😀 Rosto</button>
            <button type="button" class="pill-choice active" data-action="toggle-spin" title="Girar sozinho">🔄</button>
            <button type="button" class="pill-choice" data-action="randomize" title="Sortear visual completo">🎲</button>
          </div>

          <div class="saved-looks-bar" data-role="saved-looks">
            <span class="field-label" style="margin:0; grid-column: 1 / -1;">Looks Salvos (clique pra vestir • 💾 salva)</span>
            <button type="button" class="pill-choice look-btn" data-look-load="0">Look 1</button>
            <button type="button" class="pill-choice look-save-btn" data-look-save="0" title="Salvar no Look 1">💾</button>
            <button type="button" class="pill-choice look-btn" data-look-load="1">Look 2</button>
            <button type="button" class="pill-choice look-save-btn" data-look-save="1" title="Salvar no Look 2">💾</button>
            <button type="button" class="pill-choice look-btn" data-look-load="2">Look 3</button>
            <button type="button" class="pill-choice look-save-btn" data-look-save="2" title="Salvar no Look 3">💾</button>
          </div>
        </div>

        <div class="avatar-controls">
          <div class="customizer-tabs-bar" role="tablist">
            <button type="button" class="customizer-tab-btn active" role="tab" data-ctab="body">🎨 Corpo</button>
            <button type="button" class="customizer-tab-btn" role="tab" data-ctab="face">😀 Rosto</button>
            <button type="button" class="customizer-tab-btn" role="tab" data-ctab="wardrobe">🎩 Visual</button>
            <button type="button" class="customizer-tab-btn" role="tab" data-ctab="presets">⚡ Presets</button>
          </div>

          <!-- Tab 1: Body, Colors & Proportions -->
          <div class="customizer-tab-panel studio-scroll-panel" data-cpanel="body">
            <div>
              <span class="field-label">Cor Principal / Roupa</span>
              <div class="color-row" data-role="color-presets"></div>
            </div>
            <div>
              <span class="field-label">Calça, Tênis &amp; Detalhes</span>
              <div class="color-row" data-role="secondary-colors"></div>
            </div>
            <div>
              <span class="field-label">Tom de Pele</span>
              <div class="color-row" data-role="skin-tones"></div>
            </div>
            <div>
              <span class="field-label">Tamanho Base</span>
              <div class="chip-grid" data-role="body-sizes"></div>
            </div>
            <div class="proportion-sliders">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span class="field-label" style="margin:0;">Ajuste Fino de Proporções</span>
                <button type="button" class="btn btn-ghost btn-sm" style="padding:2px 8px; font-size:0.7rem;" data-action="reset-proportions">Padrão</button>
              </div>
              <label class="slider-row">
                <span>Altura</span>
                <input type="range" min="0.85" max="1.18" step="0.01" data-slider="heightScale" />
                <strong class="mono-num" data-slider-val="heightScale">100%</strong>
              </label>
              <label class="slider-row">
                <span>Porte</span>
                <input type="range" min="0.82" max="1.22" step="0.01" data-slider="buildScale" />
                <strong class="mono-num" data-slider-val="buildScale">100%</strong>
              </label>
              <label class="slider-row">
                <span>Cabeça</span>
                <input type="range" min="0.85" max="1.22" step="0.01" data-slider="headScale" />
                <strong class="mono-num" data-slider-val="headScale">100%</strong>
              </label>
            </div>
            <div>
              <span class="field-label">Acabamento (${MATERIAL_FINISHES.length} materiais)</span>
              <div class="chip-grid" data-role="material-finishes"></div>
            </div>
          </div>

          <!-- Tab 2: Face, Hair, Eyes, Eyebrows, Mouth, Beard & Cheeks -->
          <div class="customizer-tab-panel studio-scroll-panel hidden" data-cpanel="face">
            <div>
              <span class="field-label">Cor do Cabelo &amp; Barba</span>
              <div class="color-row" data-role="hair-colors"></div>
            </div>
            <div>
              <span class="field-label">Corte de Cabelo (10 estilos)</span>
              <div class="chip-grid" data-role="hair-styles"></div>
            </div>
            <div>
              <span class="field-label">Cor da Íris</span>
              <div class="color-row" data-role="eye-colors"></div>
            </div>
            <div>
              <span class="field-label">Olhos (${EYE_STYLES.length} estilos)</span>
              <div class="chip-grid" data-role="eye-styles"></div>
            </div>
            <div>
              <span class="field-label">Sobrancelha (${EYEBROW_STYLES.length} estilos)</span>
              <div class="chip-grid" data-role="eyebrow-styles"></div>
            </div>
            <div>
              <span class="field-label">Boca (${MOUTH_STYLES.length} estilos)</span>
              <div class="chip-grid" data-role="mouth-styles"></div>
            </div>
            <div>
              <span class="field-label">Barba &amp; Bigode (${BEARD_STYLES.length} estilos)</span>
              <div class="chip-grid" data-role="beard-styles"></div>
            </div>
            <div>
              <span class="field-label">Detalhe no Rosto</span>
              <div class="chip-grid" data-role="cheek-styles"></div>
            </div>
          </div>

          <!-- Tab 3: Wardrobe (7 Wearable Slots: head, face, outfit, back, accessory, effect, pet) -->
          <div class="customizer-tab-panel studio-scroll-panel hidden" data-cpanel="wardrobe">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="field-label" style="margin:0;">Guarda-Roupa (${COSMETIC_CATALOG.length} itens)</span>
              <button type="button" class="btn btn-ghost btn-sm" data-action="clear-wardrobe">Limpar Tudo</button>
            </div>
            <div class="cosmetic-slot-tabs" data-role="cosmetic-slot-tabs"></div>
            <div class="cosmetic-items-box">
              <div class="chip-grid" data-role="cosmetic-slot-items"></div>
            </div>
            <div style="font-size:0.74rem; color:var(--gold); min-height:1.2em;" data-role="cosmetic-item-desc"></div>
            <div style="font-size:0.74rem; color:var(--cream-muted); line-height:1.4;" data-role="wardrobe-summary"></div>
          </div>

          <!-- Tab 4: Presets & Emote Showcase -->
          <div class="customizer-tab-panel studio-scroll-panel hidden" data-cpanel="presets">
            <span class="field-label" style="margin:0;">Combos Prontos de Boteco (1 clique)</span>
            <div class="preset-grid" data-role="preset-grid"></div>
            <div>
              <span class="field-label" style="margin-bottom:4px;">Testar Emotes 3D no Palco</span>
              <div class="emote-preview-strip" data-role="emote-preview-strip"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    const previewHost = this.mount.querySelector('[data-role="preview-box"]') as HTMLElement;
    this.elCaption = this.mount.querySelector('[data-role="preview-caption"]') as HTMLElement;
    this.elSlotTabs = this.mount.querySelector('[data-role="cosmetic-slot-tabs"]') as HTMLElement;
    this.elCosmeticItems = this.mount.querySelector('[data-role="cosmetic-slot-items"]') as HTMLElement;
    this.elCosmeticDesc = this.mount.querySelector('[data-role="cosmetic-item-desc"]') as HTMLElement;
    this.elCaption.textContent = this.captionText;

    // 4-Tab Switcher
    this.mount.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        sfx.playClick();
        const nextTab = (tabBtn.dataset.ctab as StudioTabId) || 'body';
        this.activeTab = nextTab;
        if (nextTab === 'face') {
          this.setFocusMode('face');
        } else if (nextTab === 'body' || nextTab === 'presets') {
          this.setFocusMode('full');
        }
        this.syncCustomizerTabs();
      });
    });

    // Studio Turntable Controls
    this.mount.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.setFocusMode(btn.dataset.focus === 'face' ? 'face' : 'full');
      });
    });
    const spinBtn = this.mount.querySelector<HTMLButtonElement>('[data-action="toggle-spin"]');
    spinBtn?.addEventListener('click', () => {
      sfx.playClick();
      this.autoSpin = !this.autoSpin;
      this.preview?.setAutoSpin(this.autoSpin);
      spinBtn.classList.toggle('active', this.autoSpin);
    });
    this.mount.querySelector('[data-action="randomize"]')?.addEventListener('click', () => {
      this.randomizeAvatar();
    });

    // Saved Looks (1 / 2 / 3)
    const syncLooksUi = () => {
      const looks = loadSavedLooks();
      [0, 1, 2].forEach((i) => {
        const loadBtn = this.mount.querySelector<HTMLButtonElement>(`[data-look-load="${i}"]`);
        if (loadBtn) {
          const has = Boolean(looks[i]);
          loadBtn.textContent = has ? `Look ${i + 1} ✓` : `Look ${i + 1}`;
          loadBtn.classList.toggle('active-gold', has);
          loadBtn.disabled = !has;
        }
      });
    };
    syncLooksUi();

    ([0, 1, 2] as const).forEach((idx) => {
      this.mount.querySelector(`[data-look-save="${idx}"]`)?.addEventListener('click', () => {
        sfx.playCoin();
        saveLookSlot(idx, this.avatar);
        syncLooksUi();
      });
      this.mount.querySelector(`[data-look-load="${idx}"]`)?.addEventListener('click', () => {
        const looks = loadSavedLooks();
        const saved = looks[idx];
        if (!saved) return;
        sfx.playClick();
        this.avatar = {
          ...structuredClone(DEFAULT_AVATAR),
          ...structuredClone(saved),
          equipped: { ...(saved.equipped ?? {}) },
        };
        this.refreshAllControls();
        this.emitChange();
      });
    });

    this.mount.querySelector('[data-action="clear-wardrobe"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.avatar.equipped = {};
      this.refreshAllControls();
      this.emitChange();
    });

    // Primary color swatches + native picker
    const colorRow = this.mount.querySelector('[data-role="color-presets"]') as HTMLElement;
    QUICK_COLORS.forEach((hex) => {
      const btn = this.createSwatch(hex, () => {
        this.avatar.color = hex;
        this.elPrimaryPicker.value = hex;
      }, 'primary');
      colorRow.appendChild(btn);
    });
    this.elPrimaryPicker = this.createNativePicker(this.avatar.color, (val) => {
      this.avatar.color = val;
    });
    colorRow.appendChild(this.elPrimaryPicker);

    // Secondary color swatches + native picker
    const secRow = this.mount.querySelector('[data-role="secondary-colors"]') as HTMLElement;
    SECONDARY_COLORS.forEach((hex) => {
      const btn = this.createSwatch(hex, () => {
        this.avatar.secondaryColor = hex;
        this.elSecondaryPicker.value = hex;
      }, 'secondary');
      secRow.appendChild(btn);
    });
    this.elSecondaryPicker = this.createNativePicker(this.avatar.secondaryColor || '#1E1B4B', (val) => {
      this.avatar.secondaryColor = val;
    });
    secRow.appendChild(this.elSecondaryPicker);

    // Skin tones + native picker
    const skinRow = this.mount.querySelector('[data-role="skin-tones"]') as HTMLElement;
    SKIN_TONES.forEach((hex) => {
      skinRow.appendChild(
        this.createSwatch(hex, () => {
          this.avatar.skinTone = hex;
          this.elSkinPicker.value = hex;
        }, 'skin'),
      );
    });
    this.elSkinPicker = this.createNativePicker(this.avatar.skinTone || SKIN_TONES[2]!, (val) => {
      this.avatar.skinTone = val;
    });
    skinRow.appendChild(this.elSkinPicker);

    // Hair colors + native picker
    const hairColorRow = this.mount.querySelector('[data-role="hair-colors"]') as HTMLElement;
    HAIR_COLORS.forEach((hex) => {
      hairColorRow.appendChild(
        this.createSwatch(hex, () => {
          this.avatar.hairColor = hex;
          this.elHairPicker.value = hex;
        }, 'hairColor'),
      );
    });
    this.elHairPicker = this.createNativePicker(this.avatar.hairColor || HAIR_COLORS[0]!, (val) => {
      this.avatar.hairColor = val;
    });
    hairColorRow.appendChild(this.elHairPicker);

    // Eye colors (including Heterocromia!)
    const eyeColorRow = this.mount.querySelector('[data-role="eye-colors"]') as HTMLElement;
    EYE_COLORS.forEach((ec) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch';
      btn.dataset.swatchGroup = 'eyeColor';
      btn.dataset.swatchVal = ec.id;
      btn.title = ec.label;
      if (ec.id === 'heterochromia') {
        btn.style.background = 'linear-gradient(135deg, #00F0FF 50%, #FF2E88 50%)';
      } else {
        btn.style.backgroundColor = ec.id;
      }
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.eyeColor = ec.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      eyeColorRow.appendChild(btn);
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

    // Proportion Sliders
    (['heightScale', 'buildScale', 'headScale'] as const).forEach((key) => {
      const input = this.mount.querySelector<HTMLInputElement>(`[data-slider="${key}"]`);
      if (!input) return;
      input.addEventListener('input', () => {
        this.avatar[key] = Number(input.value);
        this.syncSliders();
        this.emitChange();
      });
    });
    this.mount.querySelector('[data-action="reset-proportions"]')?.addEventListener('click', () => {
      sfx.playClick();
      this.avatar.heightScale = 1;
      this.avatar.buildScale = 1;
      this.avatar.headScale = 1;
      this.syncSliders();
      this.emitChange();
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

    // Hair Styles inside Face Tab
    const hairStyleRow = this.mount.querySelector('[data-role="hair-styles"]') as HTMLElement;
    const noneHairBtn = document.createElement('button');
    noneHairBtn.type = 'button';
    noneHairBtn.className = 'pill-choice';
    noneHairBtn.dataset.hairStyle = '';
    noneHairBtn.textContent = 'Careca / Sem';
    noneHairBtn.addEventListener('click', () => {
      sfx.playClick();
      delete this.avatar.equipped.hair;
      this.refreshChoiceStates();
      this.emitChange();
    });
    hairStyleRow.appendChild(noneHairBtn);
    COSMETIC_CATALOG.filter((c) => c.slot === 'hair').forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.hairStyle = item.id;
      btn.title = item.description;
      btn.textContent = item.name;
      btn.addEventListener('click', () => {
        sfx.playClick();
        if (this.avatar.equipped.hair === item.id) delete this.avatar.equipped.hair;
        else this.avatar.equipped.hair = item.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      hairStyleRow.appendChild(btn);
    });

    // Eye Styles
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

    // Eyebrow Styles
    const browRow = this.mount.querySelector('[data-role="eyebrow-styles"]') as HTMLElement;
    EYEBROW_STYLES.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.eyebrow = b.id;
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.eyebrowStyle = b.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      browRow.appendChild(btn);
    });

    // Mouth Styles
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

    // Beard Styles
    const beardRow = this.mount.querySelector('[data-role="beard-styles"]') as HTMLElement;
    BEARD_STYLES.forEach((bd) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.beard = bd.id;
      btn.textContent = bd.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.beardStyle = bd.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      beardRow.appendChild(btn);
    });

    // Cheek Details
    const cheekRow = this.mount.querySelector('[data-role="cheek-styles"]') as HTMLElement;
    CHEEK_STYLES.forEach((ck) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-choice';
      btn.dataset.cheek = ck.id;
      btn.textContent = ck.label;
      btn.addEventListener('click', () => {
        sfx.playClick();
        this.avatar.cheekStyle = ck.id;
        this.refreshChoiceStates();
        this.emitChange();
      });
      cheekRow.appendChild(btn);
    });

    // Wardrobe 7 Slot Tabs
    WARDROBE_SLOTS.forEach((slot) => {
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

    // 6 Ready-Made Presets
    const presetGrid = this.mount.querySelector('[data-role="preset-grid"]') as HTMLElement;
    AVATAR_PRESETS.forEach((preset) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'preset-card';
      card.innerHTML = `
        <span class="preset-emoji">${preset.emoji}</span>
        <span class="preset-info">
          <strong>${preset.name}</strong>
          <small>${preset.tagline}</small>
        </span>
      `;
      card.addEventListener('click', () => {
        sfx.playWin();
        this.avatar = structuredClone(preset.avatar);
        this.setFocusMode('full');
        this.preview?.playEmotePreview('vai-que-e-tua');
        this.refreshAllControls();
        this.emitChange();
      });
      presetGrid.appendChild(card);
    });

    // 8 Emote Preview buttons
    const emoteStrip = this.mount.querySelector('[data-role="emote-preview-strip"]') as HTMLElement;
    EMOTES.forEach((em) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'emote-preview-btn';
      btn.textContent = `${em.emoji} ${em.label}`;
      btn.title = `Testar ${em.label}`;
      btn.addEventListener('click', () => {
        sfx.playEmotePop(em.id);
        this.preview?.playEmotePreview(em.id);
      });
      emoteStrip.appendChild(btn);
    });

    this.syncCustomizerTabs();
    this.refreshAllControls();
    this.preview = new AvatarPreview(previewHost, this.avatar);
  }

  private createSwatch(hex: string, onPick: () => void, group: string): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.dataset.swatchGroup = group;
    btn.dataset.swatchVal = hex;
    btn.style.backgroundColor = hex;
    btn.title = hex;
    btn.addEventListener('click', () => {
      sfx.playClick();
      onPick();
      this.refreshChoiceStates();
      this.emitChange();
    });
    return btn;
  }

  private createNativePicker(initialHex: string, onPick: (val: string) => void): HTMLInputElement {
    const input = document.createElement('input');
    input.type = 'color';
    input.className = 'color-picker-native';
    input.value = initialHex;
    input.title = 'Escolher qualquer cor';
    input.addEventListener('input', () => {
      onPick(input.value);
      this.refreshChoiceStates();
      this.emitChange();
    });
    return input;
  }

  private setFocusMode(mode: PreviewFocusMode): void {
    this.focusMode = mode;
    this.preview?.setCameraFocus(mode);
    this.mount.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.focus === mode);
    });
  }

  private syncCustomizerTabs(): void {
    this.mount.querySelectorAll<HTMLElement>('[data-cpanel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.cpanel !== this.activeTab);
    });
    this.mount.querySelectorAll<HTMLButtonElement>('[data-ctab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.ctab === this.activeTab);
    });
  }

  private syncSliders(): void {
    (['heightScale', 'buildScale', 'headScale'] as const).forEach((key) => {
      const val = this.avatar[key] ?? 1;
      const input = this.mount.querySelector<HTMLInputElement>(`[data-slider="${key}"]`);
      const label = this.mount.querySelector<HTMLElement>(`[data-slider-val="${key}"]`);
      if (input) input.value = String(val);
      if (label) label.textContent = `${Math.round(val * 100)}%`;
    });
  }

  private refreshAllControls(): void {
    if (this.elPrimaryPicker) this.elPrimaryPicker.value = this.avatar.color;
    if (this.elSecondaryPicker) this.elSecondaryPicker.value = this.avatar.secondaryColor || '#1E1B4B';
    if (this.elSkinPicker) this.elSkinPicker.value = this.avatar.skinTone || SKIN_TONES[2]!;
    if (this.elHairPicker) this.elHairPicker.value = this.avatar.hairColor || HAIR_COLORS[0]!;
    this.syncSliders();
    this.refreshChoiceStates();
    this.renderCosmeticSlotItems();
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
    const activeItemObj = slotItems.find((it) => it.id === currentEquipped);
    if (this.elCosmeticDesc) {
      this.elCosmeticDesc.textContent = activeItemObj ? activeItemObj.description : '';
    }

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
          ? `${equippedCount} item(ns) equipados no seu boneco agora.`
          : 'Nenhum cosmético equipado — escolha um slot acima para experimentar!';
    }
  }

  private refreshChoiceStates(): void {
    const a = this.avatar;
    this.mount.querySelectorAll<HTMLElement>('.color-swatch').forEach((el) => {
      const grp = el.dataset.swatchGroup;
      const val = (el.dataset.swatchVal ?? '').toLowerCase();
      if (grp === 'primary') el.classList.toggle('active', val === a.color.toLowerCase());
      else if (grp === 'secondary') el.classList.toggle('active', val === (a.secondaryColor ?? '#1e1b4b').toLowerCase());
      else if (grp === 'skin') el.classList.toggle('active', val === (a.skinTone ?? '').toLowerCase());
      else if (grp === 'hairColor') el.classList.toggle('active', val === (a.hairColor ?? '#1c1917').toLowerCase());
      else if (grp === 'eyeColor') el.classList.toggle('active', val === (a.eyeColor ?? '#00f0ff').toLowerCase());
    });
    this.mount.querySelectorAll<HTMLElement>('[data-size]').forEach((el) => {
      el.classList.toggle('active', el.dataset.size === a.bodySize);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-finish]').forEach((el) => {
      el.classList.toggle('active', el.dataset.finish === a.materialFinish);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-hair-style]').forEach((el) => {
      el.classList.toggle('active', el.dataset.hairStyle === (a.equipped.hair ?? ''));
    });
    this.mount.querySelectorAll<HTMLElement>('[data-eye]').forEach((el) => {
      el.classList.toggle('active', el.dataset.eye === a.eyeStyle);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-eyebrow]').forEach((el) => {
      el.classList.toggle('active', el.dataset.eyebrow === (a.eyebrowStyle ?? 'normal'));
    });
    this.mount.querySelectorAll<HTMLElement>('[data-mouth]').forEach((el) => {
      el.classList.toggle('active', el.dataset.mouth === a.mouthStyle);
    });
    this.mount.querySelectorAll<HTMLElement>('[data-beard]').forEach((el) => {
      el.classList.toggle('active', el.dataset.beard === (a.beardStyle ?? 'none'));
    });
    this.mount.querySelectorAll<HTMLElement>('[data-cheek]').forEach((el) => {
      el.classList.toggle('active', el.dataset.cheek === (a.cheekStyle ?? 'blush'));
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
  private elGraphicsBtn!: HTMLButtonElement;
  private graphicsQuality: GraphicsQuality = loadGraphicsQuality();
  private unsubGraphics: (() => void) | null = null;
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
            <button type="button" class="btn btn-ghost btn-sm" data-action="cycle-graphics">
              ⚙️ Gráficos: ${GRAPHICS_LABELS[this.graphicsQuality]}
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
            <button type="button" class="btn btn-sm" data-tab="cosmetics">Cosméticos (${COSMETIC_CATALOG.length}) ⭐</button>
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
    this.elGraphicsBtn = this.root.querySelector('[data-action="cycle-graphics"]') as HTMLButtonElement;
    this.unsubGraphics = onGraphicsQualityChange((q) => {
      this.graphicsQuality = q;
      if (this.elGraphicsBtn) {
        this.elGraphicsBtn.textContent = `⚙️ Gráficos: ${GRAPHICS_LABELS[q]}`;
      }
    });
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

    this.elGraphicsBtn?.addEventListener('click', () => {
      sfx.playClick();
      cycleGraphicsQuality(this.graphicsQuality);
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
    this.unsubGraphics?.();
    this.unsubGraphics = null;
    if (this.donoMemeTimer !== null) {
      window.clearInterval(this.donoMemeTimer);
      this.donoMemeTimer = null;
    }
    this.customizer?.dispose();
    this.customizer = null;
    this.root.remove();
  }
}
