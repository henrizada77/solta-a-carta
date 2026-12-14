export type EyeStyleId =
  | 'classic'
  | 'suspicious'
  | 'wide'
  | 'dollar'
  | 'star'
  | 'broke'
  | 'wink'
  | 'laser'
  | 'heart'
  | 'angry';

export type EyebrowStyleId = 'normal' | 'thick' | 'arched' | 'angry' | 'unibrow' | 'slit';

export type MouthStyleId =
  | 'grin'
  | 'poker'
  | 'shout'
  | 'toothpick'
  | 'tongue'
  | 'gold-grill'
  | 'whistle'
  | 'smirk';

export type BeardStyleId = 'none' | 'stubble' | 'goatee' | 'full-beard' | 'handlebar' | 'van-dyke';

export type CheekStyleId = 'blush' | 'freckles' | 'bandaid' | 'scar' | 'none';

export type BodySize = 'sm' | 'md' | 'lg';

export type MaterialFinishId =
  | 'matte'
  | 'neon'
  | 'gold'
  | 'sunset'
  | 'tile'
  | 'holographic'
  | 'chrome'
  | 'zebra';

export type CosmeticSlot =
  | 'hair'
  | 'head'
  | 'face'
  | 'outfit'
  | 'back'
  | 'accessory'
  | 'effect'
  | 'pet';

export type GameAla =
  | 'roletas'
  | 'dados-corridas'
  | 'cartas-blefe'
  | 'crash-timing'
  | 'slots-bar';

export type GameStatus = 'mvp' | 'post-mvp';

export type GameTableId =
  | 'roulette'
  | 'chaos-roulette'
  | 'zodiac-boteco'
  | 'shame-wheel'
  | 'dado-zoeiro'
  | 'dados-calcada'
  | 'dado-mentiroso'
  | 'corrida-caramelos'
  | 'blackjack'
  | 'truco-relampago'
  | 'poquer-galpao'
  | 'passa-a-bomba'
  | 'cartas-mentiroso'
  | 'domino-boteco'
  | 'rocket'
  | 'campo-minado'
  | 'plinko-gambiarra'
  | 'torre-engradado'
  | 'tigrao-sortudo'
  | 'bichao-3000'
  | 'sinuca-boteco'
  | 'dardo-no-dono';

export type MvpTableId = GameTableId;

export type MapZoneId = GameTableId | 'vault' | 'bar' | 'mirror';

export type PlayerAnimState = 'idle' | 'walk' | 'sit' | 'win' | 'lose' | 'emote';

export type MatchPhase = 'lobby' | 'playing' | 'vault_event' | 'finished';

export type MatchAct = 1 | 2 | 3;

export type DonoMood = 'animado' | 'zoeiro' | 'bravo' | 'cansado';

export type DonoEventKey =
  | 'allin'
  | 'win'
  | 'loss'
  | 'bankrupt'
  | 'rescue'
  | 'calote'
  | 'hotTable'
  | 'vaultStart'
  | 'turtleTax';

export type EmoteCategory = 'provocacao' | 'celebracao' | 'derrota' | 'reacao' | 'dono';

export type PlayerTitle =
  | 'Novato(a) do Boteco'
  | 'Falido(a) Famoso(a)'
  | 'Caloteiro(a) Oficial'
  | 'Fanático(a) do All-in'
  | 'Mão Fria'
  | 'Caçador(a) de Cofre';

export interface EmoteDef {
  id: string;
  label: string;
  emoji: string;
  category: EmoteCategory;
  line: string;
}

export interface StyleOption<T extends string> {
  id: T;
  label: string;
  description?: string;
  priceStars?: number;
}

export interface TableSeat {
  x: number;
  z: number;
  rotY: number;
}

export interface GameStationDef {
  id: string;
  label: string;
  x: number;
  z: number;
  rotationY: number;
}

export interface MapZoneDef {
  id: MapZoneId;
  label: string;
  shortLabel?: string;
  ala?: GameAla;
  x: number;
  y: number;
  z: number;
  radius: number;
  interactRadius: number;
  rotationY: number;
  stations?: readonly GameStationDef[];
  seats?: readonly TableSeat[];
  poolProp?: {
    x: number;
    y: number;
    z: number;
    rotationY: number;
  };
}

export interface WingThemeDef {
  ala: GameAla;
  name: string;
  subtitle: string;
  accentColor: string;
  x: number;
  z: number;
  yaw: number;
}

export interface GameCatalogItem {
  id: GameTableId;
  name: string;
  ala: GameAla;
  status: GameStatus;
  playable: boolean;
  volatility: string;
  description: string;
}

export interface CosmeticCatalogItem {
  id: string;
  name: string;
  slot: CosmeticSlot;
  priceStars: number;
  description: string;
}

export interface AvatarConfig {
  bodySize: BodySize;
  color: string;
  secondaryColor?: string;
  /** Skin tone for head, ears, arms and hands — separate from the outfit colour. */
  skinTone?: string;
  hairColor?: string;
  eyeColor?: string;
  eyeStyle: EyeStyleId;
  eyebrowStyle?: EyebrowStyleId;
  mouthStyle: MouthStyleId;
  beardStyle?: BeardStyleId;
  cheekStyle?: CheekStyleId;
  materialFinish: MaterialFinishId;
  heightScale?: number;
  buildScale?: number;
  headScale?: number;
  equipped: Partial<Record<CosmeticSlot, string>>;
}

export interface AvatarPresetDef {
  id: string;
  name: string;
  emoji: string;
  tagline: string;
  avatar: AvatarConfig;
}

export type NpcSpecialActionId =
  | 'sinuca_x1'
  | 'order_drink'
  | 'pet_dog'
  | 'lucky_tip'
  | 'open_loans';

export interface NpcDef {
  id: string;
  name: string;
  role: string;
  title: string;
  isDog?: boolean;
  avatar: AvatarConfig;
  homeX: number;
  homeZ: number;
  patrolRadius: number;
  facingYaw: number;
  ambientLines: readonly string[];
  banterLines: {
    default: readonly string[];
    rich: readonly string[];
    broke: readonly string[];
    caloteiro: readonly string[];
    roastBack: readonly string[];
  };
  specialAction: {
    id: NpcSpecialActionId;
    label: string;
    emoji: string;
    responseLine: string;
    targetTableId?: GameTableId;
  };
}

export interface PlayerTransform {
  x: number;
  z: number;
  rotY: number;
  anim: PlayerAnimState;
}

export interface PlayerStats {
  allInWins: number;
  allInStreak: number;
  totalLost: number;
  totalWon: number;
  lossStreak: number;
  tablesVisited: MvpTableId[];
  vaultWins: number;
  roundsBet: number;
  roundsWithoutBet: number;
  bankruptcies: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isHost: boolean;
  connected: boolean;
  avatar: AvatarConfig;
  chips: number;
  rebirthDebt: number;
  netWorth: number;
  zoeiraStars: number;
  title: PlayerTitle;
  isCaloteiro: boolean;
  hasBrokeHat: boolean;
  houseLoanUsed: boolean;
  transform: PlayerTransform;
  seatedTable: MvpTableId | null;
  seatIndex: number | null;
  lastEmoteAt: number;
  activeEmote: { emoteId: string; expiresAt: number } | null;
  stats: PlayerStats;
}

export type LoanKind = 'house' | 'p2p' | 'rescue_triple' | 'rescue_equity';

export type LoanStatus = 'active' | 'paid' | 'defaulted' | 'forgiven';

export type CalotePenalty = 'garnish' | 'snitch';

export interface LoanContract {
  id: string;
  kind: LoanKind;
  creditorId: string | 'HOUSE';
  creditorName: string;
  debtorId: string;
  debtorName: string;
  principal: number;
  amountOwed: number;
  amountPaid: number;
  equityShare?: number;
  recoveryTarget?: number;
  createdAtVaultRound: number;
  dueAtVaultRound: number;
  status: LoanStatus;
  penalty?: CalotePenalty | null;
  penaltyRoundsLeft?: number;
}

export type RescueClause = 'triple' | 'equity';

export interface RescueOffer {
  id: string;
  creditorId: string;
  creditorName: string;
  debtorId: string;
  amount: number;
  clause: RescueClause;
  createdAt: number;
}

export interface RescueWindowState {
  debtorId: string;
  debtorName: string;
  expiresAt: number;
  offers: RescueOffer[];
}

export interface RuleCard {
  id: string;
  title: string;
  description: string;
  durationRounds: number;
  remainingRounds: number;
  proposedBy?: string;
}

export interface RuleCardVoteState {
  card: RuleCard;
  expiresAt: number;
  votes: Record<string, boolean>;
}

export type VaultEventKind = 'blind_auction' | 'high_card' | 'vault_dice' | 'button_rush';

export interface VaultParticipantEntry {
  playerId: string;
  playerName: string;
  choice?: number | string;
  submittedAt?: number;
  score?: number;
  revealed?: boolean;
}

export interface VaultEventState {
  active: boolean;
  roundNumber: number;
  kind: VaultEventKind;
  title: string;
  description: string;
  pot: number;
  prizePool: number;
  endsAt: number;
  participants: Record<string, VaultParticipantEntry>;
  winnerId: string | null;
  winnerName: string | null;
  resolved: boolean;
}

export type RouletteBetType = 'red' | 'black' | 'odd' | 'even' | 'green' | 'number' | 'blind';

export type RouletteColor = 'red' | 'black' | 'green';

export interface RouletteBet {
  playerId: string;
  playerName: string;
  type: RouletteBetType;
  value?: number;
  amount: number;
  isAllIn: boolean;
}

export interface RoulettePayoutEntry {
  playerId: string;
  playerName: string;
  bet: number;
  payout: number;
  net: number;
}

export interface RouletteResult {
  number: number;
  color: RouletteColor;
  payouts: RoulettePayoutEntry[];
}

export interface RouletteState {
  phase: 'betting' | 'spinning' | 'payout';
  roundId: number;
  phaseEndsAt: number;
  bets: RouletteBet[];
  lastResult: RouletteResult | null;
  history: Array<{ number: number; color: RouletteColor }>;
}

export type CardSuit = 'hearts' | 'diamonds' | 'clubs' | 'spades';

export type CardRank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export interface PlayingCard {
  suit: CardSuit;
  rank: CardRank;
  hidden?: boolean;
}

export type BlackjackHandStatus =
  | 'betting'
  | 'playing'
  | 'stand'
  | 'bust'
  | 'blackjack'
  | 'win'
  | 'lose'
  | 'push';

export interface BlackjackHand {
  playerId: string;
  playerName: string;
  bet: number;
  isAllIn: boolean;
  cards: PlayingCard[];
  score: number;
  status: BlackjackHandStatus;
  doubled: boolean;
  payout: number;
}

export interface BlackjackState {
  phase: 'betting' | 'player_turns' | 'dealer_turn' | 'payout';
  roundId: number;
  phaseEndsAt: number;
  dealerCards: PlayingCard[];
  dealerScore: number;
  activePlayerId: string | null;
  hands: Record<string, BlackjackHand>;
}

export interface RocketBet {
  playerId: string;
  playerName: string;
  amount: number;
  isAllIn: boolean;
  cashedOutAt: number | null;
  payout: number;
}

export interface RocketState {
  phase: 'betting' | 'flying' | 'crashed';
  roundId: number;
  phaseEndsAt: number;
  startedAt: number | null;
  currentMultiplier: number;
  crashPoint: number | null;
  bets: Record<string, RocketBet>;
  history: number[];
}

export interface ExtraGameResult {
  ok: boolean;
  won: boolean;
  bet: number;
  payout: number;
  net: number;
  multiplier?: number;
  headline: string;
  details?: Record<string, unknown>;
}

export interface ExtraGameState {
  gameId: GameTableId;
  phase: string;
  roundId: number;
  activePlayers: Record<string, unknown>;
  lastResult?: ExtraGameResult | null;
  history: Array<Record<string, unknown>>;
  meta?: Record<string, unknown>;
}

export type FeedEntryKind =
  | 'dono'
  | 'allin'
  | 'win'
  | 'loss'
  | 'vault'
  | 'loan'
  | 'rescue'
  | 'calote'
  | 'rule'
  | 'system';

export interface FeedEntry {
  id: string;
  timestamp: number;
  kind: FeedEntryKind;
  text: string;
  actorId?: string;
  actorName?: string;
  amount?: number;
}

export interface TrophyAward {
  id: string;
  title: string;
  description: string;
  winnerId: string;
  winnerName: string;
  rewardStars: number;
  statLabel: string;
}

export interface PodiumEntry {
  rank: number;
  playerId: string;
  playerName: string;
  avatar: AvatarConfig;
  chips: number;
  rebirthDebt: number;
  finalBankroll: number;
  earnedStars: number;
  title: PlayerTitle;
  contractBonus?: {
    title: string;
    emoji: string;
    completed: boolean;
    rewardChips: number;
  };
}

export type DuelGameId = 'sinuca-boteco' | 'truco-relampago' | 'dado-mentiroso' | 'dardo-no-dono';

export type PvpTableGameId =
  | 'poquer-galpao'
  | 'dado-mentiroso'
  | 'passa-a-bomba'
  | 'cartas-mentiroso'
  | 'domino-boteco';

export interface PvpPrivatePayload {
  gameId: 'poquer-galpao' | 'dado-mentiroso' | 'cartas-mentiroso' | 'domino-boteco';
  matchId: string;
  cards?: PlayingCard[];
  rankLabel?: string;
  handTier?: import('./pokerEval.js').PokerHandTier;
  handDetail?: string;
  strengthPct?: number;
  dice?: number[];
  liarCards?: Array<'A' | 'K' | 'Q' | 'JOKER'>;
  dominoTiles?: Array<[number, number]>;
}

export interface DuelChallenge {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  gameId: DuelGameId;
  bet: number;
  expiresAt: number;
}

export interface ActiveDuel {
  id: string;
  gameId: DuelGameId;
  bet: number;
  challengerId: string;
  challengerName: string;
  opponentId: string;
  opponentName: string;
  startedAt: number;
}

export type SecretContractId =
  | 'be_creditor'
  | 'win_duel'
  | 'rocket_4x'
  | 'blackjack_21'
  | 'toast_twice'
  | 'dance_floor'
  | 'visit_5_games'
  | 'allin_winner';

export interface SecretContractDef {
  id: SecretContractId;
  title: string;
  description: string;
  emoji: string;
  rewardChips: number;
  rewardStars: number;
  target: number;
}

export interface SecretContractState extends SecretContractDef {
  progress: number;
  completed: boolean;
}

export interface RoomConfig {
  durationSeconds: number;
  maxVaultRounds: number;
  mode: 'standard' | 'fast';
}

export interface DonoMessage {
  text: string;
  event: DonoEventKey | 'idle';
  timestamp: number;
}

export interface JukeboxTrack {
  id: string;
  videoId: string;
  title: string;
  addedById: string;
  addedByName: string;
  addedAt: number;
}

export interface JukeboxState {
  current: JukeboxTrack | null;
  startedAt: number | null;
  queue: JukeboxTrack[];
  skipVotes: string[];
}

export interface RoomState {
  code: string;
  phase: MatchPhase;
  config: RoomConfig;
  startedAt: number | null;
  endsAt: number | null;
  timeRemainingSeconds: number;
  act: MatchAct;
  vaultChips: number;
  vaultRound: number;
  nextVaultAt: number | null;
  hotTable: MvpTableId | null;
  hotTableEndsAt: number | null;
  donoMood: DonoMood;
  donoMessage: DonoMessage | null;
  players: Record<string, PlayerState>;
  loans: LoanContract[];
  activeRescue: RescueWindowState | null;
  activeRuleCard: RuleCard | null;
  pendingRuleVote: RuleCardVoteState | null;
  vaultEvent: VaultEventState | null;
  tables: {
    roulette: RouletteState;
    blackjack: BlackjackState;
    rocket: RocketState;
  };
  extraGames: Record<string, ExtraGameState>;
  jukebox: JukeboxState;
  pendingDuels: DuelChallenge[];
  activeDuel: ActiveDuel | null;
  feed: FeedEntry[];
  podium: PodiumEntry[] | null;
  trophies: TrophyAward[] | null;
}

export type AckResponse<T = undefined> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export interface RoomSessionPayload {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

export interface ClientToServerEvents {
  'room:create': (
    payload: { playerName: string; avatar: AvatarConfig; config?: Partial<RoomConfig> },
    cb: (res: AckResponse<RoomSessionPayload>) => void,
  ) => void;
  'room:join': (
    payload: { roomCode: string; playerName: string; avatar: AvatarConfig },
    cb: (res: AckResponse<RoomSessionPayload>) => void,
  ) => void;
  'room:reconnect': (
    payload: { roomCode: string; sessionToken: string },
    cb: (res: AckResponse<RoomSessionPayload>) => void,
  ) => void;
  'room:update_avatar': (payload: { avatar: AvatarConfig }) => void;
  'host:start': (cb?: (res: AckResponse) => void) => void;
  'host:reset': (cb?: (res: AckResponse) => void) => void;

  'player:move': (payload: PlayerTransform) => void;
  'table:sit': (
    payload: { tableId: MvpTableId; seatIndex?: number },
    cb?: (res: AckResponse) => void,
  ) => void;
  'table:leave': (cb?: (res: AckResponse) => void) => void;

  'emote:send': (payload: { emoteId: string }) => void;

  'roulette:bet': (
    payload: { type: RouletteBetType; value?: number; amount: number },
    cb?: (res: AckResponse) => void,
  ) => void;

  'blackjack:bet': (
    payload: { amount: number },
    cb?: (res: AckResponse) => void,
  ) => void;
  'blackjack:hit': (cb?: (res: AckResponse) => void) => void;
  'blackjack:stand': (cb?: (res: AckResponse) => void) => void;
  'blackjack:double': (cb?: (res: AckResponse) => void) => void;

  'rocket:bet': (
    payload: { amount: number },
    cb?: (res: AckResponse) => void,
  ) => void;
  'rocket:cashout': (
    cb?: (res: AckResponse<{ multiplier: number; payout: number }>) => void,
  ) => void;

  'game:action': (
    payload: {
      gameId: GameTableId;
      action: string;
      amount?: number;
      data?: Record<string, unknown>;
    },
    cb?: (res: AckResponse<{ result?: ExtraGameResult; state: ExtraGameState }>) => void,
  ) => void;

  'vault:choice': (
    payload: { choice: number | string },
    cb?: (res: AckResponse) => void,
  ) => void;

  'loan:house': (cb?: (res: AckResponse<LoanContract>) => void) => void;
  'loan:repay': (
    payload: { loanId: string; amount?: number },
    cb?: (res: AckResponse) => void,
  ) => void;
  'loan:forgive': (
    payload: { loanId: string },
    cb?: (res: AckResponse) => void,
  ) => void;

  'rescue:offer': (
    payload: { debtorId: string; amount: number; clause: RescueClause },
    cb?: (res: AckResponse) => void,
  ) => void;
  'rescue:respond': (
    payload: { offerId?: string; accept: boolean },
    cb?: (res: AckResponse) => void,
  ) => void;

  'rule:vote': (
    payload: { accept: boolean },
    cb?: (res: AckResponse) => void,
  ) => void;

  'jukebox:add': (
    payload: { urlOrId: string; title?: string },
    cb?: (res: AckResponse<JukeboxTrack>) => void,
  ) => void;
  'jukebox:skip': (cb?: (res: AckResponse) => void) => void;
  'jukebox:ended': (payload: { trackId: string }) => void;

  'social:toast_drink': (
    payload: { targetPlayerId: string },
    cb?: (res: AckResponse) => void,
  ) => void;
  'duel:challenge': (
    payload: { targetPlayerId: string; gameId: DuelGameId; bet: number },
    cb?: (res: AckResponse) => void,
  ) => void;
  'duel:respond': (
    payload: { challengeId: string; accept: boolean },
    cb?: (res: AckResponse) => void,
  ) => void;
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void;
  'player:moved': (payload: { playerId: string; transform: PlayerTransform }) => void;
  'emote:play': (payload: {
    playerId: string;
    playerName: string;
    emoteId: string;
    expiresAt: number;
  }) => void;
  'player:allin': (payload: {
    playerId: string;
    playerName: string;
    tableId: MvpTableId;
    amount: number;
  }) => void;
  'dono:speak': (payload: {
    text: string;
    event: DonoEventKey | 'idle';
    mood: DonoMood;
    timestamp: number;
  }) => void;
  'table:roulette': (state: RouletteState) => void;
  'table:blackjack': (state: BlackjackState) => void;
  'table:rocket': (state: RocketState) => void;
  'game:state': (payload: { gameId: GameTableId; state: ExtraGameState }) => void;
  'vault:update': (state: VaultEventState) => void;
  'rescue:open': (state: RescueWindowState) => void;
  'rescue:closed': (payload: {
    debtorId: string;
    outcome: 'rescued' | 'rebirth';
    creditorName?: string;
  }) => void;
  'calote:shame': (payload: {
    debtorId: string;
    debtorName: string;
    creditorName: string;
    amountOwed: number;
  }) => void;
  'rule:vote_open': (state: RuleCardVoteState) => void;
  'feed:entry': (entry: FeedEntry) => void;
  'jukebox:update': (state: JukeboxState) => void;
  'social:toast_play': (payload: {
    fromId: string;
    fromName: string;
    toId: string;
    toName: string;
  }) => void;
  'duel:started': (payload: { duel: ActiveDuel }) => void;
  'contract:update': (contract: SecretContractState | null) => void;
  'pvp:private': (payload: PvpPrivatePayload) => void;
  'match:finished': (payload: { podium: PodiumEntry[]; trophies: TrophyAward[] }) => void;
  'error:toast': (payload: { message: string }) => void;
}
