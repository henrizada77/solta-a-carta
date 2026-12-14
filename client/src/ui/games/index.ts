import type { GameTableId } from '@cassino/shared';
import { PassaBombaPanel, PoquerGalpaoPanel, TrucoRelampagoPanel } from './CardPanels';
import { CartasMentirosoPanel, DominoBotecoPanel } from './LiarDominoPanels';
import {
  CorridaCaramelosPanel,
  DadoMentirosoPanel,
  DadosCalcadaPanel,
  DadoZoeiroPanel,
} from './DiceRacePanels';
import {
  CampoMinadoPanel,
  PlinkoGambiarraPanel,
  TorreEngradadoPanel,
} from './RiskTimingPanels';
import { DardoNoDonoPanel } from './DardoNoDonoPanel';
import { SinucaMinigamePanel } from './SinucaMinigamePanel';
import {
  Bichao3000Panel,
  TigraoSortudoPanel,
} from './SlotsBarPanels';
import {
  EXTRA_GAME_IDS,
  type ExtraGameId,
  type ExtraGamePanelContext,
  type ExtraGameSfxKind,
  type GamePanelController,
} from './types';
import { ChaosRoulettePanel, ShameWheelPanel, ZodiacBotecoPanel } from './WheelPanels';

export type { ExtraGameId, ExtraGamePanelContext, ExtraGameSfxKind, GamePanelController } from './types';
export { EXTRA_GAME_IDS } from './types';

type PanelFactory = () => GamePanelController;

const PANEL_REGISTRY: Record<ExtraGameId, PanelFactory> = {
  // 1. Ala das Roletas
  'chaos-roulette': () => new ChaosRoulettePanel(),
  'zodiac-boteco': () => new ZodiacBotecoPanel(),
  'shame-wheel': () => new ShameWheelPanel(),
  // 2. Ala dos Dados & Corridas
  'dado-zoeiro': () => new DadoZoeiroPanel(),
  'dados-calcada': () => new DadosCalcadaPanel(),
  'dado-mentiroso': () => new DadoMentirosoPanel(),
  'corrida-caramelos': () => new CorridaCaramelosPanel(),
  // 3. Ala das Cartas & Blefe
  'truco-relampago': () => new TrucoRelampagoPanel(),
  'poquer-galpao': () => new PoquerGalpaoPanel(),
  'passa-a-bomba': () => new PassaBombaPanel(),
  'cartas-mentiroso': () => new CartasMentirosoPanel(),
  'domino-boteco': () => new DominoBotecoPanel(),
  // 4. Ala do Crash, Risco & Timing
  'campo-minado': () => new CampoMinadoPanel(),
  'plinko-gambiarra': () => new PlinkoGambiarraPanel(),
  'torre-engradado': () => new TorreEngradadoPanel(),
  // 5. Ala dos Slots, Bar & Habilidade
  'tigrao-sortudo': () => new TigraoSortudoPanel(),
  'bichao-3000': () => new Bichao3000Panel(),
  'sinuca-boteco': () => new SinucaMinigamePanel(),
  'dardo-no-dono': () => new DardoNoDonoPanel(),
};

const SUPPORTED_SET = new Set<string>(EXTRA_GAME_IDS);

export class ExtraGamePanelHost {
  private readonly container: HTMLElement;
  private currentGameId: GameTableId | null = null;
  private currentPanel: GamePanelController | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  public isSupported(gameId: GameTableId): boolean {
    return SUPPORTED_SET.has(gameId);
  }

  public mount(gameId: GameTableId, ctx: ExtraGamePanelContext): void {
    if (!this.isSupported(gameId)) {
      this.unmount();
      return;
    }

    if (this.currentGameId === gameId && this.currentPanel) {
      this.currentPanel.update(ctx);
      return;
    }

    this.unmount();
    const factory = PANEL_REGISTRY[gameId as ExtraGameId];
    const panel = factory();
    this.currentGameId = gameId;
    this.currentPanel = panel;
    panel.mount(this.container, ctx);
  }

  public update(ctx: ExtraGamePanelContext): void {
    if (this.currentPanel) {
      this.currentPanel.update(ctx);
    }
  }

  public unmount(): void {
    if (this.currentPanel) {
      this.currentPanel.unmount();
      this.currentPanel = null;
    }
    this.currentGameId = null;
    this.container.innerHTML = '';
  }
}
