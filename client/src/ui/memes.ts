/**
 * Memes brasileiros do Boteco Neon.
 * Frases curtas, sem personagens/franquias: só o bordão que a mesa já grita.
 */

export type MemeMood = 'ambient' | 'win' | 'loss' | 'allin' | 'vault';

export interface BrMeme {
  emoji: string;
  text: string;
}

export const AMBIENT_MEMES: readonly BrMeme[] = [
  { emoji: '🧢', text: 'BORA BILL!' },
  { emoji: '🧘', text: 'CALMA, CALABRESO' },
  { emoji: '🤡', text: 'TÁ BOM, EU SEI' },
  { emoji: '🤞', text: 'CONFIA' },
  { emoji: '🎣', text: 'CAIU NA REDE É PEIXE' },
  { emoji: '😤', text: 'NÃO É POSSÍVEL' },
  { emoji: '🎯', text: 'É HOJE QUE EU VIRO O DONO' },
  { emoji: '🍀', text: 'VAI DAR BOM' },
  { emoji: '🫀', text: 'SEGURA O CORAÇÃO' },
  { emoji: '🥂', text: 'TÔ NO CAMAROTE' },
  { emoji: '🕶️', text: 'METEU ESSA?' },
  { emoji: '🐟', text: 'AÍ É OUTRA HISTÓRIA' },
  { emoji: '🧃', text: 'SUCO DE CANA E ALL-IN' },
  { emoji: '🎤', text: 'QUE PAPO É ESSE?' },
  { emoji: '🚀', text: 'SIMBORA' },
  { emoji: '🧨', text: 'É DISSO QUE EU TÔ FALANDO' },
  { emoji: '🍿', text: 'ESSE JOGO É UMA NOVELA' },
  { emoji: '🦜', text: 'FALA SÉRIO' },
  { emoji: '🛸', text: 'SUMIDO, MAS PRESENTE' },
  { emoji: '🥤', text: 'UM COPO D’ÁGUA PRA ESSE FALIDO' },
  { emoji: '🧠', text: 'JOGO É JOGO, ZOEIRA É ZOEIRA' },
  { emoji: '🎺', text: 'OLHA A EXPLOSÃO' },
] as const;

export const WIN_MEMES: readonly BrMeme[] = [
  { emoji: '🏆', text: 'CHUPA ESSA MANGA!' },
  { emoji: '🎉', text: 'BORA BILL, TÁ PAGO!' },
  { emoji: '😎', text: 'QUEM SABE FAZ AO VIVO' },
  { emoji: '🤑', text: 'TÁ PAGANDO QUANTO?' },
  { emoji: '🕺', text: 'ESSE AÍ TÁ VOANDO' },
  { emoji: '🧢', text: 'O BONDE PASSOU' },
] as const;

export const LOSS_MEMES: readonly BrMeme[] = [
  { emoji: '💀', text: 'TÁ BOM, EU SEI' },
  { emoji: '🧘', text: 'CALMA, CALABRESO' },
  { emoji: '🙏', text: 'FOI MAL, GALERA' },
  { emoji: '😭', text: 'NÃO FOI DESSA VEZ' },
  { emoji: '💸', text: 'CADÊ O DINHEIRO?' },
  { emoji: '🤡', text: 'MAIS UMA PRA COLEÇÃO' },
] as const;

export const ALLIN_MEMES: readonly BrMeme[] = [
  { emoji: '🔥', text: 'VAI DAR BOM' },
  { emoji: '🫀', text: 'SEGURA O CORAÇÃO' },
  { emoji: '🦈', text: 'É TUDO OU NADA, MEU PATRÃO' },
  { emoji: '🎰', text: 'AGORA É PESSOAL' },
] as const;

export const VAULT_MEMES: readonly BrMeme[] = [
  { emoji: '🏦', text: 'O COFRE É MEU' },
  { emoji: '⏰', text: 'CHEGOU A HORA' },
  { emoji: '🧲', text: 'VEM, BOLADA' },
] as const;

const MOOD_POOLS: Record<MemeMood, readonly BrMeme[]> = {
  ambient: AMBIENT_MEMES,
  win: WIN_MEMES,
  loss: LOSS_MEMES,
  allin: ALLIN_MEMES,
  vault: VAULT_MEMES,
};

/** Escolhe um meme do clima pedido, evitando repetir o último da tela. */
export function randomMeme(kind: MemeMood = 'ambient', lastText = ''): BrMeme {
  const pool = MOOD_POOLS[kind];
  const fresh = pool.filter((meme) => meme.text !== lastText);
  const list = fresh.length > 0 ? fresh : pool;
  return list[Math.floor(Math.random() * list.length)] ?? { emoji: '🎲', text: 'BORA JOGAR!' };
}

const AMBIENT_MIN_MS = 9000;
const AMBIENT_MAX_MS = 15000;
const REACTION_HOLD_MS = 7000;

/**
 * Balão de meme no rodapé do HUD: fica rotacionando enquanto o jogador anda
 * pelo salão e reage na hora quando ele ganha, perde ou manda um all-in.
 */
export class MemeTicker {
  private readonly el: HTMLDivElement;
  private readonly emojiEl: HTMLSpanElement;
  private readonly textEl: HTMLSpanElement;
  private timer: number | null = null;
  private lastText = '';
  private visible = true;

  constructor(mount: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'meme-ticker';
    this.el.setAttribute('aria-hidden', 'true');

    this.emojiEl = document.createElement('span');
    this.emojiEl.className = 'meme-ticker-emoji';
    this.textEl = document.createElement('span');
    this.textEl.className = 'meme-ticker-text';

    this.el.append(this.emojiEl, this.textEl);
    mount.appendChild(this.el);

    this.show('ambient', this.nextAmbientDelay());
  }

  private nextAmbientDelay(): number {
    return AMBIENT_MIN_MS + Math.random() * (AMBIENT_MAX_MS - AMBIENT_MIN_MS);
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private show(kind: MemeMood, nextInMs: number): void {
    const meme = randomMeme(kind, this.lastText);
    this.lastText = meme.text;
    this.emojiEl.textContent = meme.emoji;
    this.textEl.textContent = meme.text;

    this.el.classList.remove('hot');
    // Força o reinício da animação de "pop" mesmo repetindo a mesma classe.
    void this.el.offsetWidth;
    if (kind !== 'ambient') {
      this.el.classList.add('hot');
    }

    this.clearTimer();
    this.timer = window.setTimeout(() => {
      if (this.visible) {
        this.show('ambient', this.nextAmbientDelay());
      }
    }, nextInMs);
  }

  /** Reação imediata (vitória, derrota, all-in, cofre). */
  public react(kind: MemeMood): void {
    if (!this.visible) return;
    this.show(kind, REACTION_HOLD_MS);
  }

  public setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.el.classList.toggle('meme-ticker--off', !visible);
    if (visible) {
      this.show('ambient', this.nextAmbientDelay());
    } else {
      this.clearTimer();
    }
  }

  public dispose(): void {
    this.clearTimer();
    this.el.remove();
  }
}
