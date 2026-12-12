import type { JukeboxState } from '@cassino/shared';
import { sfx } from '../audio/sfx';
import { socketClient } from '../net/socketClient';

interface YTPlayerInstance {
  loadVideoById: (opts: { videoId: string; startSeconds?: number }) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (vol: number) => void;
  mute: () => void;
  unMute: () => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      playerVars?: Record<string, number | string>;
      events?: {
        onReady?: () => void;
        onStateChange?: (ev: { data: number }) => void;
        onError?: () => void;
      };
    },
  ) => YTPlayerInstance;
  PlayerState?: { ENDED: number; PLAYING: number; PAUSED: number };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface JukeboxCallbacks {
  onToast: (message: string, kind?: 'error' | 'info') => void;
  onAutoplayBlockedChange?: (blocked: boolean) => void;
  onDance?: () => void;
}

const BOTECO_PRESETS: ReadonlyArray<{ title: string; urlOrId: string }> = [
  { title: '☕ Lo-Fi Boteco Beats (24/7)', urlOrId: 'jfKfPfyJRdk' },
  { title: '🎷 Jazz & Cassino Clássico', urlOrId: 'Dx5qFachd3A' },
  { title: '🌃 Synthwave Vegas Neon', urlOrId: '4xDzrJKXOOY' },
  { title: '🥁 Samba & Resenha Instrumental', urlOrId: '5qap5aO4i9A' },
];

const JUKEBOX_VOL_KEY = 'solta_carta_jukebox_vol';
const JUKEBOX_MUTE_KEY = 'solta_carta_jukebox_mute';

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT?.Player) {
        resolve(window.YT);
      }
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => reject(new Error('Falha ao carregar YouTube IFrame API'));
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export class JukeboxPanel {
  private readonly mount: HTMLElement;
  private readonly callbacks: JukeboxCallbacks;
  private readonly backdrop: HTMLDivElement;
  private readonly playerDock: HTMLDivElement;
  private playerHost: HTMLDivElement;

  private jukeboxState: JukeboxState = {
    current: null,
    startedAt: null,
    queue: [],
    skipVotes: [],
  };
  private localPlayerId: string | null = null;
  private open = false;
  private showVideo = false;
  private volume = Number(localStorage.getItem(JUKEBOX_VOL_KEY) ?? '45');
  private muted = localStorage.getItem(JUKEBOX_MUTE_KEY) === '1';

  private ytPlayer: YTPlayerInstance | null = null;
  private ytReady = false;
  private ytInitStarted = false;
  private activeTrackId: string | null = null;
  private pendingStartSeconds = 0;

  private elInput!: HTMLInputElement;
  private elNowPlaying!: HTMLElement;
  private elQueueList!: HTMLElement;
  private elVolVal!: HTMLElement;
  private elMuteBtn!: HTMLButtonElement;
  private elVideoToggle!: HTMLButtonElement;

  constructor(mount: HTMLElement, callbacks: JukeboxCallbacks) {
    this.mount = mount;
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop hidden';
    this.mount.appendChild(this.backdrop);

    // Persistent hidden/floating YT host so music keeps playing when modal closes
    this.playerDock = document.createElement('div');
    this.playerDock.className = 'jukebox-mini-video hidden';
    this.playerHost = document.createElement('div');
    this.playerDock.appendChild(this.playerHost);
    this.mount.appendChild(this.playerDock);

    this.render();
  }

  public isOpen(): boolean {
    return this.open;
  }

  public openModal(): void {
    this.open = true;
    this.backdrop.classList.remove('hidden');
    this.renderContent();
    window.setTimeout(() => this.elInput?.focus(), 40);
  }

  public closeModal(): void {
    this.open = false;
    this.backdrop.classList.add('hidden');
  }

  public toggleModal(): void {
    if (this.open) this.closeModal();
    else this.openModal();
  }

  public unlockAudio(): void {
    this.muted = false;
    localStorage.setItem(JUKEBOX_MUTE_KEY, '0');
    this.ytPlayer?.unMute();
    this.ytPlayer?.setVolume(this.volume);
    this.ytPlayer?.playVideo();
    this.callbacks.onAutoplayBlockedChange?.(false);
    this.renderContent();
  }

  public syncState(state: JukeboxState, localPlayerId: string | null): void {
    this.jukeboxState = state;
    this.localPlayerId = localPlayerId;
    this.syncPlayback();
    if (this.open) {
      this.renderContent();
    }
  }

  private render(): void {
    this.backdrop.innerHTML = `
      <div class="modal-card jukebox-modal">
        <div class="modal-header">
          <div>
            <h2 class="modal-title" style="margin:0;">🎵 Jukebox do Bar</h2>
            <span style="font-size:0.78rem;color:var(--cream-muted);">Cole um link do YouTube para toda a sala ouvir junta!</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-jb-close>Fechar</button>
        </div>

        <form class="jukebox-add-form" data-jb-form>
          <input
            type="text"
            class="input"
            data-jb-input
            placeholder="Cole link do YouTube (ex: youtube.com/watch?v=... ou youtu.be/...)"
          />
          <button type="submit" class="btn btn-primary">➕ Tocar / Fila</button>
        </form>

        <div>
          <span class="field-label" style="margin-bottom:6px;">Sugestões Rápidas do Boteco</span>
          <div class="jukebox-presets" data-jb-presets></div>
        </div>

        <div class="jukebox-now-card" data-jb-now></div>

        <div class="jukebox-audio-bar">
          <div style="display:flex;align-items:center;gap:8px;flex:1;">
            <button type="button" class="btn btn-ghost btn-sm" data-jb-mute></button>
            <input type="range" class="eg-slider" min="0" max="100" value="${this.volume}" data-jb-vol />
            <span class="mono-num" data-jb-vol-val style="min-width:40px;font-size:0.78rem;">${this.volume}%</span>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-jb-dance>🕺 Dançar no Ritmo</button>
          <button type="button" class="btn btn-cyan btn-sm" data-jb-video></button>
        </div>

        <div>
          <span class="field-label" style="margin-bottom:6px;">Próximas na Fila</span>
          <div class="jukebox-queue" data-jb-queue></div>
        </div>
      </div>
    `;

    this.elInput = this.backdrop.querySelector('[data-jb-input]') as HTMLInputElement;
    this.elNowPlaying = this.backdrop.querySelector('[data-jb-now]') as HTMLElement;
    this.elQueueList = this.backdrop.querySelector('[data-jb-queue]') as HTMLElement;
    this.elVolVal = this.backdrop.querySelector('[data-jb-vol-val]') as HTMLElement;
    this.elMuteBtn = this.backdrop.querySelector('[data-jb-mute]') as HTMLButtonElement;
    this.elVideoToggle = this.backdrop.querySelector('[data-jb-video]') as HTMLButtonElement;

    this.backdrop.querySelector('[data-jb-close]')?.addEventListener('click', () => {
      sfx.playClick();
      this.closeModal();
    });
    this.backdrop.querySelector('[data-jb-dance]')?.addEventListener('click', () => {
      sfx.playEmotePop('vai-que-e-tua');
      socketClient.sendEmote('danca-boteco');
      this.callbacks.onDance?.();
      this.closeModal();
    });
    this.backdrop.addEventListener('click', (ev) => {
      if (ev.target === this.backdrop) this.closeModal();
    });

    const form = this.backdrop.querySelector('[data-jb-form]') as HTMLFormElement;
    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const val = this.elInput.value.trim();
      if (!val) return;
      void this.submitTrack(val);
    });

    const presetsEl = this.backdrop.querySelector('[data-jb-presets]') as HTMLElement;
    BOTECO_PRESETS.forEach((p) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'eg-pill-btn';
      btn.textContent = p.title;
      btn.addEventListener('click', () => {
        sfx.playClick();
        void this.submitTrack(p.urlOrId, p.title);
      });
      presetsEl.appendChild(btn);
    });

    this.elMuteBtn.addEventListener('click', () => {
      this.muted = !this.muted;
      localStorage.setItem(JUKEBOX_MUTE_KEY, this.muted ? '1' : '0');
      if (this.muted) this.ytPlayer?.mute();
      else {
        this.ytPlayer?.unMute();
        this.ytPlayer?.setVolume(this.volume);
      }
      this.renderAudioBar();
    });

    this.backdrop.querySelector<HTMLInputElement>('[data-jb-vol]')?.addEventListener('input', (ev) => {
      this.volume = Number((ev.target as HTMLInputElement).value);
      localStorage.setItem(JUKEBOX_VOL_KEY, String(this.volume));
      this.elVolVal.textContent = `${this.volume}%`;
      if (this.volume > 0 && this.muted) {
        this.muted = false;
        localStorage.setItem(JUKEBOX_MUTE_KEY, '0');
        this.ytPlayer?.unMute();
      }
      this.ytPlayer?.setVolume(this.volume);
      this.renderAudioBar();
    });

    this.elVideoToggle.addEventListener('click', () => {
      this.showVideo = !this.showVideo;
      this.playerDock.classList.toggle('hidden', !this.showVideo || !this.jukeboxState.current);
      this.renderAudioBar();
    });

    this.renderContent();
  }

  private async submitTrack(urlOrId: string, customTitle?: string): Promise<void> {
    sfx.playClick();
    const res = await socketClient.addJukeboxTrack(urlOrId, customTitle);
    if (!res.ok) {
      this.callbacks.onToast(res.error);
      return;
    }
    this.elInput.value = '';
    sfx.playCoin();
    this.callbacks.onToast(`🎵 "${res.data?.title ?? 'Música'}" adicionada à Jukebox!`, 'info');
  }

  private renderAudioBar(): void {
    if (!this.elMuteBtn || !this.elVideoToggle) return;
    this.elMuteBtn.textContent = this.muted ? '🔇 Mudo' : '🔊 Som';
    this.elVideoToggle.textContent = this.showVideo ? '📺 Ocultar Vídeo' : '📺 Ver Vídeo';
  }

  private renderContent(): void {
    this.renderAudioBar();
    const cur = this.jukeboxState.current;

    if (!cur) {
      this.elNowPlaying.innerHTML = `
        <div style="text-align:center;padding:8px;">
          <div style="font-size:1.3rem;">🔇</div>
          <strong style="color:var(--cream);">Nenhuma música tocando</strong>
          <div style="font-size:0.78rem;color:var(--cream-muted);">Cole um link do YouTube acima ou clique numa sugestão!</div>
        </div>
      `;
    } else {
      const voted = this.localPlayerId ? this.jukeboxState.skipVotes.includes(this.localPlayerId) : false;
      this.elNowPlaying.innerHTML = `
        <div class="jukebox-now-info">
          <span class="badge badge-magenta">TOCANDO AGORA</span>
          <strong class="jukebox-track-title">${cur.title}</strong>
          <span style="font-size:0.76rem;color:var(--cream-muted);">Pedida por ${cur.addedByName}</span>
        </div>
        <button type="button" class="btn btn-gold btn-sm" data-jb-skip ${voted ? 'disabled' : ''}>
          ⏭️ ${voted ? `Votado (${this.jukeboxState.skipVotes.length})` : 'Pular Música'}
        </button>
      `;
      this.elNowPlaying.querySelector('[data-jb-skip]')?.addEventListener('click', () => {
        sfx.playClick();
        void socketClient.skipJukebox().then((res) => {
          if (!res.ok) this.callbacks.onToast(res.error);
        });
      });
    }

    if (this.jukeboxState.queue.length === 0) {
      this.elQueueList.innerHTML = `<div style="font-size:0.78rem;color:var(--cream-muted);padding:6px;">Fila vazia — a próxima música que alguém mandar toca logo em seguida.</div>`;
    } else {
      this.elQueueList.innerHTML = this.jukeboxState.queue
        .map(
          (t, i) => `
            <div class="jukebox-queue-row">
              <span class="mono-num" style="color:var(--neon-cyan);">#${i + 1}</span>
              <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.title}</span>
              <span style="font-size:0.74rem;color:var(--cream-muted);">${t.addedByName}</span>
            </div>
          `,
        )
        .join('');
    }
  }

  private syncPlayback(): void {
    const cur = this.jukeboxState.current;
    this.playerDock.classList.toggle('hidden', !this.showVideo || !cur);

    if (!cur) {
      this.activeTrackId = null;
      if (this.ytReady && this.ytPlayer) {
        try {
          this.ytPlayer.stopVideo();
        } catch {}
      }
      this.callbacks.onAutoplayBlockedChange?.(false);
      return;
    }

    const offsetSec = this.jukeboxState.startedAt
      ? Math.max(0, Math.floor((Date.now() - this.jukeboxState.startedAt) / 1000))
      : 0;

    if (cur.id === this.activeTrackId) return;
    this.activeTrackId = cur.id;
    this.pendingStartSeconds = offsetSec;

    if (!this.ytInitStarted) {
      this.ytInitStarted = true;
      void loadYouTubeApi()
        .then((YT) => {
          const track = this.jukeboxState.current;
          if (!track) return;
          this.ytPlayer = new YT.Player(this.playerHost, {
            width: 280,
            height: 158,
            videoId: track.videoId,
            playerVars: {
              autoplay: 1,
              controls: 1,
              rel: 0,
              start: this.pendingStartSeconds,
              playsinline: 1,
            },
            events: {
              onReady: () => {
                this.ytReady = true;
                if (this.muted) this.ytPlayer?.mute();
                else {
                  this.ytPlayer?.unMute();
                  this.ytPlayer?.setVolume(this.volume);
                }
                const latest = this.jukeboxState.current;
                if (latest) {
                  const sec = this.jukeboxState.startedAt
                    ? Math.max(0, Math.floor((Date.now() - this.jukeboxState.startedAt) / 1000))
                    : 0;
                  this.ytPlayer?.loadVideoById({ videoId: latest.videoId, startSeconds: sec });
                }
              },
              onStateChange: (ev) => {
                const endedCode = window.YT?.PlayerState?.ENDED ?? 0;
                const playingCode = window.YT?.PlayerState?.PLAYING ?? 1;
                if (ev.data === playingCode) {
                  this.callbacks.onAutoplayBlockedChange?.(false);
                } else if (ev.data === endedCode && this.activeTrackId) {
                  socketClient.notifyJukeboxEnded(this.activeTrackId);
                }
              },
              onError: () => {
                this.callbacks.onToast('Não foi possível tocar este vídeo do YouTube (incorporação bloqueada).');
              },
            },
          });
        })
        .catch(() => {
          this.callbacks.onToast('YouTube player indisponível no momento.');
        });
      return;
    }

    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.loadVideoById({ videoId: cur.videoId, startSeconds: offsetSec });
        if (this.muted) this.ytPlayer.mute();
        else this.ytPlayer.setVolume(this.volume);
      } catch {
        this.callbacks.onAutoplayBlockedChange?.(true);
      }
    }
  }

  public dispose(): void {
    try {
      this.ytPlayer?.destroy();
    } catch {}
    this.ytPlayer = null;
    this.backdrop.remove();
    this.playerDock.remove();
  }
}
