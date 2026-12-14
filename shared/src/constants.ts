import type {
  AvatarConfig,
  AvatarPresetDef,
  BeardStyleId,
  BodySize,
  CheekStyleId,
  DonoEventKey,
  DuelGameId,
  EmoteDef,
  EyebrowStyleId,
  EyeStyleId,
  GameAla,
  GameStationDef,
  GameTableId,
  MapZoneDef,
  MapZoneId,
  MaterialFinishId,
  MouthStyleId,
  NpcDef,
  RuleCard,
  SecretContractDef,
  StyleOption,
  TableSeat,
  WingThemeDef,
} from './types.js';

/** Official Boteco Neon color palette (GDD Section 7.2) */
export const PALETTE = {
  bgHall: '#140B24',
  floorCarpet: '#3B0D24',
  neonMagenta: '#FF2E88',
  neonCyan: '#00F0FF',
  gold: '#FFD13B',
  alertRed: '#FF3B30',
  feltGreen: '#16A34A',
  winGreen: '#22C55E',
  cream: '#FFF8E7',
} as const;

/** Economy & match constants (GDD Sections 2, 3, 4, 19) */
export const STARTING_CHIPS = 1000;
export const REBIRTH_CHIPS = 300;
export const HOUSE_LOAN_AMOUNT = 500;
export const HOUSE_LOAN_FEE_RATE = 0.3;
export const HOUSE_LOAN_REPAY_AMOUNT = Math.round(HOUSE_LOAN_AMOUNT * (1 + HOUSE_LOAN_FEE_RATE));
export const HOUSE_LOAN_THRESHOLD = 200;
export const HOUSE_LOAN_DEADLINE_ROUNDS = 3;
export const TURTLE_TAX_RATE = 0.05;
export const TURTLE_IDLE_ROUNDS = 2;
export const VAULT_LOSS_SHARE = 0.15;
export const DEFAULT_MATCH_SECONDS = 1200;
export const FAST_MATCH_SECONDS = 900;
export const DEFAULT_VAULT_ROUNDS = 8;

export const MAX_PLAYERS_PER_ROOM = 6;
export const EMOTE_COOLDOWN_MS = 5000;
export const RESCUE_WINDOW_SECONDS = 15;
export const RESCUE_MIN_OFFER = 300;
export const RESCUE_MAX_OFFER = 500;
export const RESCUE_CREDITOR_MIN_CHIPS = 500;
export const RESCUE_RECOVERY_TARGET = 1000;
export const RESCUE_DEADLINE_ROUNDS = 4;
export const HOT_TABLE_INTERVAL_SECONDS = 120;
export const VAULT_EVENT_INTERVAL_SECONDS = 150;
export const ACTION_TIMEOUT_SECONDS = 20;
export const RECONNECT_GRACE_MS = 120_000;
export const BROKE_HAT_THRESHOLD = 100;

export const HALL_BOUNDS = {
  minX: -27,
  maxX: 27,
  minZ: -24,
  maxZ: 24,
} as const;

export const MVP_TABLE_IDS = ['roulette', 'blackjack', 'rocket'] as const;

export const ALL_GAME_IDS: readonly GameTableId[] = [
  'roulette',
  'chaos-roulette',
  'zodiac-boteco',
  'shame-wheel',
  'dado-zoeiro',
  'dados-calcada',
  'dado-mentiroso',
  'corrida-caramelos',
  'blackjack',
  'truco-relampago',
  'poquer-galpao',
  'passa-a-bomba',
  'cartas-mentiroso',
  'domino-boteco',
  'rocket',
  'campo-minado',
  'plinko-gambiarra',
  'torre-engradado',
  'tigrao-sortudo',
  'bichao-3000',
  'sinuca-boteco',
  'dardo-no-dono',
] as const;

export const ALL_TABLE_IDS: readonly GameTableId[] = ALL_GAME_IDS;

/** 5 themed casino wings arranged around the central Vault */
export const WING_THEMES: Record<GameAla, WingThemeDef> = {
  roletas: {
    ala: 'roletas',
    name: 'Ala das Roletas',
    subtitle: 'Giro, Caos & Vergonha',
    accentColor: PALETTE.neonMagenta,
    x: -15.5,
    z: -14.2,
    yaw: Math.PI * 0.25,
  },
  'dados-corridas': {
    ala: 'dados-corridas',
    name: 'Dados & Corridas',
    subtitle: 'Calçada, Blefe & Caramelos',
    accentColor: PALETTE.gold,
    x: 15.5,
    z: -14.2,
    yaw: -Math.PI * 0.25,
  },
  'cartas-blefe': {
    ala: 'cartas-blefe',
    name: 'Cartas & Blefe',
    subtitle: '21, Truco & Bomba',
    accentColor: PALETTE.winGreen,
    x: -16.2,
    z: 3.8,
    yaw: Math.PI * 0.5,
  },
  'crash-timing': {
    ala: 'crash-timing',
    name: 'Crash, Risco & Timing',
    subtitle: 'Foguete, Minas & Gambiarra',
    accentColor: PALETTE.neonCyan,
    x: 16.2,
    z: 3.8,
    yaw: -Math.PI * 0.5,
  },
  'slots-bar': {
    ala: 'slots-bar',
    name: 'Slots, Bar & Habilidade',
    subtitle: 'Tigrão, Bicho, Sinuca & Dardo',
    accentColor: '#A855F7',
    x: 0,
    z: 15.8,
    yaw: Math.PI,
  },
};

/** 8 Emotes for the Emote Wheel (GDD Section 9) */
export const EMOTES: readonly EmoteDef[] = [
  {
    id: 'to-de-olho',
    label: 'Tô de Olho',
    emoji: '👀',
    category: 'provocacao',
    line: 'Tô só olhando essa jogada aí...',
  },
  {
    id: 'e-mentira',
    label: 'É Mentira!',
    emoji: '🤥',
    category: 'provocacao',
    line: 'Isso aí é blefe puro, duvido!',
  },
  {
    id: 'cade-dinheiro',
    label: 'Cadê o Dinheiro?',
    emoji: '💸',
    category: 'provocacao',
    line: 'Paga o que deve, caloteiro!',
  },
  {
    id: 'vai-que-e-tua',
    label: 'Vai que é Tua!',
    emoji: '🎉',
    category: 'celebracao',
    line: 'SOLTA A CARTA! Hoje a banca estoura!',
  },
  {
    id: 'quebrei',
    label: 'Quebrei!',
    emoji: '💀',
    category: 'derrota',
    line: 'Fui de base... alguém me salva?',
  },
  {
    id: 'ta-bom-eu-sei',
    label: 'Tá Bom, Eu Sei',
    emoji: '🤡',
    category: 'derrota',
    line: 'Tá bom, eu sei... não precisava rir.',
  },
  {
    id: 'ai-meu-deus',
    label: 'Ai Meu Deus!',
    emoji: '😱',
    category: 'reacao',
    line: 'NÃO ACREDITO NO QUE ACABOU DE ACONTECER!',
  },
  {
    id: 'fala-dono',
    label: 'Fala, Dono!',
    emoji: '🎙️',
    category: 'dono',
    line: 'Solta uma verdade aí, Dono da Casa!',
  },
] as const;

export const DUEL_GAMES: readonly { id: DuelGameId; label: string; emoji: string }[] = [
  { id: 'sinuca-boteco', label: 'Sinuca de Boteco (X1)', emoji: '🎱' },
  { id: 'truco-relampago', label: 'Truco Relâmpago', emoji: '🃏' },
  { id: 'dado-mentiroso', label: 'Dado Mentiroso (Perudo)', emoji: '🎲' },
  { id: 'dardo-no-dono', label: 'Dardo no Dono', emoji: '🎯' },
] as const;

export const SECRET_CONTRACTS: readonly SecretContractDef[] = [
  {
    id: 'be_creditor',
    title: 'Agiota Amigo',
    description: 'Resgate 1 amigo falido com empréstimo de banca.',
    emoji: '🤵',
    rewardChips: 500,
    rewardStars: 60,
    target: 1,
  },
  {
    id: 'win_duel',
    title: 'Rei do X1',
    description: 'Vença 1 desafio X1 contra outro jogador no salão.',
    emoji: '⚔️',
    rewardChips: 500,
    rewardStars: 60,
    target: 1,
  },
  {
    id: 'rocket_4x',
    title: 'Astronauta Sangue Frio',
    description: 'Salte do Foguete em 4.0x ou mais.',
    emoji: '🚀',
    rewardChips: 500,
    rewardStars: 60,
    target: 1,
  },
  {
    id: 'blackjack_21',
    title: 'Cravador do 21',
    description: 'Bata 21 pontos exatos na mesa de Blackjack.',
    emoji: '🃏',
    rewardChips: 500,
    rewardStars: 60,
    target: 1,
  },
  {
    id: 'toast_twice',
    title: 'Parceiro de Copo',
    description: 'Brinde Água de Bandido com amigos 2 vezes.',
    emoji: '🥃',
    rewardChips: 500,
    rewardStars: 60,
    target: 2,
  },
  {
    id: 'dance_floor',
    title: 'Pé de Valsa do Boteco',
    description: 'Dance na pista da Jukebox 2 vezes.',
    emoji: '🕺',
    rewardChips: 500,
    rewardStars: 60,
    target: 2,
  },
  {
    id: 'visit_5_games',
    title: 'Turista do Salão',
    description: 'Aposte em 5 jogos diferentes durante a partida.',
    emoji: '🗺️',
    rewardChips: 500,
    rewardStars: 60,
    target: 5,
  },
  {
    id: 'allin_winner',
    title: 'Coração Valente',
    description: 'Vença 1 aposta ALL-IN em qualquer mesa.',
    emoji: '🔥',
    rewardChips: 500,
    rewardStars: 60,
    target: 1,
  },
] as const;

/** Dono da Casa rotating catchphrases by event (GDD Sections 6, 7.5, 10, 19) */
export const DONO_LINES: Record<DonoEventKey, readonly string[]> = {
  allin: [
    'ALL-IN! SEGURA O CORAÇÃO E A CADEIRA DE PLÁSTICO!',
    'JOGOU TUDO NA MESA! É CORAGEM OU DESESPERO?!',
    'OLHA O ALL-IN! SE DER BOM VIRA LENDA, SE DER RUIM VIRA MEME!',
    'SOLTA A CARTA QUE O MALUCO BOTOU ATÉ A ALMA NA FICHA!',
    'BORA BILL! ESSE ALL-IN VAI VIRAR MEME OU VIRAR LENDA!',
    'CONFIA QUE VAI DAR BOM... OU VAI DAR UMA BELA HISTÓRIA PRA CONTAR!',
  ],
  win: [
    'PODE COMEMORAR QUE A CASA PAGOU — MAS EU VOU BUSCAR DE VOLTA!',
    'ACERTOU NA VEIA! SÓ NÃO SE ACHA O REI DO BOTECO AINDA!',
    'CHUVA DE FICHAS! ALGUÉM ANOTA A PLACA DESSE SORTUDO!',
    'GANHOU BONITO! AGORA DOBRA SE TIVER CORAGEM... BRINCADEIRA, JOGA COM CALMA!',
    'CHUPA ESSA MANGA! A CASA PAGOU E A RESENHA JÁ COMEÇOU!',
    'QUEM SABE FAZ AO VIVO, AMIGÃO! TÁ PAGANDO QUANTO?',
  ],
  loss: [
    'A BOLINHA PAROU NO ZERO, MAS O ZERO ERA DO VIZINHO!',
    '21 É QUASE 22... QUASE QUE DEU CERTO, AMIGÃO!',
    'TAVA QUASE, BRO! O FOGUETE DEU RÉ NA HORA ERRADA!',
    'A CASA AGRADECE A DOAÇÃO VOLUNTÁRIA PRO COFRE!',
    'CALMA, CALABRESO! CHORA NÃO QUE A FICHA VOLTA... TALVEZ!',
    'TÁ BOM, EU SEI... FOI MAL, GALERA!',
  ],
  bankrupt: [
    'TEM GENTE NO CHÃO! QUEM SALVA ESSE FALIDO FAMOSO?!',
    'ZEROU A BANCA! ALGUÉM TRAZ O CHAPÉU DE FALIDO E UM COPO D’ÁGUA!',
    'FOI DE BASE! ABERTA A JANELA DE RESGATE DE 15 SEGUNDOS!',
    'BATEU ZERO NO PAINEL! QUEM VAI VIRAR AGIOTA AMIGO HOJE?!',
  ],
  rescue: [
    'PACTO FECHADO! AGORA O PADRINHO VAI TORCER MAIS QUE FINAL DE CAMPEONATO!',
    'RESGATADO DO BURACO! SÓ NÃO VAI SUMIR NO BAR QUANDO VENCER O PRAZO!',
    'OLHA O AGIOTA AMIGO EM AÇÃO! FICHAS NA MÃO, CONTRATO ASSINADO!',
    'SALVOU O COLEGA POR PURO INTERESSE! É DISSO QUE O BOTECO GOSTA!',
  ],
  calote: [
    'OLHA O CALOTEIRO! PROMETEU QUE PAGAVA NA PRÓXIMA E SUMIU NO BAR!',
    'SIRENE LIGADA! BOLA DE FERRO NEON NO PÉ DO CALOTEIRO OFICIAL!',
    'PASSOU O PRAZO E NADA DE FICHA! CADÊ O DINHEIRO DO CREDOR?!',
    'CARIMBO DO SPC DA ZOEIRA BATIDO COM SUCESSO! PAGA O QUE DEVE!',
  ],
  hotTable: [
    'MESA QUENTE ACESA! 2X PRO COFRE — VEM TODO MUNDO PRA CÁ!',
    'HOLOFOTE DOURADO NA ÁREA! ESSA MESA TÁ PEGANDO FOGO!',
    'HORA DE JUNTAR A GALERA! MESA QUENTE LIBERADA COM BÔNUS DE RESENHA!',
    'PILAR DE OURO NO SALÃO! QUEM IGNORAR A MESA QUENTE VAI SE ARREPENDER!',
    'METEU ESSA? A MESA QUENTE TÁ PEGANDO FOGO, VEM LOGO!',
  ],
  vaultStart: [
    'TOCANDO O SINO! TODO MUNDO PRO SALÃO CENTRAL — RODADA DE COFRE!',
    'O COFRE TÁ GORDO! QUEM LEVA ESSA BOLADA PRA CASA AGORA?!',
    'LARGUE O COPO E VEM PRO MEIO! EVENTO DO COFRE COMEÇANDO!',
    'A HORA DA VIRADA CHEGOU! COFRE ABERTO NO PALCO CENTRAL!',
  ],
  turtleTax: [
    'ESTACIONOU O ÔNIBUS! TAXA DE RETRANCA DE 5% DIRETO PRO COFRE!',
    'ACHAVA QUE IA SEGURAR A VANTAGEM SEM JOGAR? PAGA O PEDÁGIO DA RETRANCA!',
    'QUEM FICA SÓ OLHANDO PAGA A CONTA DO COFRE! BORA APOSTAR!',
    'RETRANCA DETECTADA! 5% DA BANCA VOOU PRO COFRE CENTRAL!',
  ],
};

/** Avatar Base Options (GDD Section 8 + Estúdio Pro) */
export const EYE_STYLES: readonly StyleOption<EyeStyleId>[] = [
  { id: 'classic', label: 'Pontinho Clássico', description: 'Padrão minimalista' },
  { id: 'suspicious', label: 'Desconfiado', description: 'Cara de leitura de blefe' },
  { id: 'wide', label: 'All-in / Arregalado', description: 'Esbugalhado de desespero' },
  { id: 'dollar', label: 'Cifrão ($$)', description: 'Pisca dourado ao vencer' },
  { id: 'star', label: 'Estrelinha', description: 'Iludido que vai virar o jogo' },
  { id: 'broke', label: 'Quebrado (X X)', description: 'Clássico de quem já faliu' },
  { id: 'wink', label: 'Piscadinha Malandra', description: 'Um olho fechado, um aberto' },
  { id: 'laser', label: 'Olho Laser', description: 'Pupila brilhante de quem lê o baralho' },
  { id: 'heart', label: 'Apaixonado ♥', description: 'Olhos de coração pela banca cheia' },
  { id: 'angry', label: 'Fúria All-in', description: 'Olhar intenso de acerto de contas' },
] as const;

export const EYEBROW_STYLES: readonly StyleOption<EyebrowStyleId>[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'thick', label: 'Grossa' },
  { id: 'arched', label: 'Arqueada' },
  { id: 'angry', label: 'Brava' },
  { id: 'unibrow', label: 'Monocelha' },
  { id: 'slit', label: 'Riscadinha na Régua' },
] as const;

export const MOUTH_STYLES: readonly StyleOption<MouthStyleId>[] = [
  { id: 'grin', label: 'Sorrisão Largo' },
  { id: 'poker', label: 'Boca de Pôquer' },
  { id: 'shout', label: 'Gritando' },
  { id: 'toothpick', label: 'Palito de Dente' },
  { id: 'tongue', label: 'Língua de Fora' },
  { id: 'gold-grill', label: 'Dente de Ouro' },
  { id: 'whistle', label: 'Assobiando' },
  { id: 'smirk', label: 'Sorriso Malandro' },
] as const;

export const BEARD_STYLES: readonly StyleOption<BeardStyleId>[] = [
  { id: 'none', label: 'Liso' },
  { id: 'stubble', label: 'Por Fazer' },
  { id: 'goatee', label: 'Cavanhaque' },
  { id: 'full-beard', label: 'Barba Cheia' },
  { id: 'handlebar', label: 'Bigode Guiador' },
  { id: 'van-dyke', label: 'Estilo Agiota' },
] as const;

export const CHEEK_STYLES: readonly StyleOption<CheekStyleId>[] = [
  { id: 'blush', label: 'Corado' },
  { id: 'freckles', label: 'Sardas' },
  { id: 'bandaid', label: 'Curativo' },
  { id: 'scar', label: 'Cicatriz' },
  { id: 'none', label: 'Nenhum' },
] as const;

export const BODY_SIZES: readonly BodySize[] = ['sm', 'md', 'lg'] as const;

export const BODY_SIZE_SCALES: Record<BodySize, { radius: number; height: number; label: string }> = {
  sm: { radius: 0.88, height: 0.88, label: 'Pequeno' },
  md: { radius: 1.0, height: 1.0, label: 'Médio' },
  lg: { radius: 1.15, height: 1.1, label: 'Grande' },
};

export const MATERIAL_FINISHES: readonly StyleOption<MaterialFinishId>[] = [
  { id: 'matte', label: 'Fosco Padrão', priceStars: 0 },
  { id: 'neon', label: 'Neon Brilhante', priceStars: 200 },
  { id: 'gold', label: 'Ouro Cafona Metálico', priceStars: 350 },
  { id: 'sunset', label: 'Degradê Pôr-do-Sol', priceStars: 300 },
  { id: 'tile', label: 'Azulejo de Boteco', priceStars: 400 },
  { id: 'holographic', label: 'Holográfico RGB', priceStars: 500 },
  { id: 'chrome', label: 'Cromado Espelhado', priceStars: 450 },
  { id: 'zebra', label: 'Zebra Neon VIP', priceStars: 350 },
] as const;

export const QUICK_COLORS: readonly string[] = [
  '#FF2E88', // Magenta Choque
  '#00F0FF', // Ciano Boteco
  '#FFD13B', // Ouro Cafona
  '#22C55E', // Verde Feltro
  '#A855F7', // Roxo Neon
  '#FF6B2B', // Laranja Boteco
  '#EF4444', // Vermelho Cassino
  '#3B82F6', // Azul Elétrico
  '#F8FAFC', // Branco Neve
  '#18181B', // Preto Galpão
] as const;

export const SECONDARY_COLORS: readonly string[] = [
  '#1E1B4B', // Índigo Noturno
  '#09090B', // Preto Piche
  '#334155', // Ardósia
  '#7C2D12', // Couro Boteco
  '#14532D', // Verde Sinuca Escuro
  '#4C1D95', // Roxo Imperial
  '#BE185D', // Vinho Choque
  '#FFF8E7', // Creme Claro
] as const;

export const SKIN_TONES: readonly string[] = [
  '#FCE0C8', // Marfim
  '#F2C9A8', // Pêssego claro
  '#E0A87C', // Bronze
  '#C98A5C', // Canela
  '#9C6238', // Castanho
  '#6B3F22', // Jambo
  '#452512', // Ébano
  '#A8E6CF', // Alienígena Boteco
] as const;

export const HAIR_COLORS: readonly string[] = [
  '#1C1917', // Preto
  '#451A03', // Castanho Escuro
  '#92400E', // Ruivo Cobre
  '#FACC15', // Loiro Pivete
  '#DC2626', // Vermelho Sangue
  '#F8FAFC', // Platinado
  '#FF2E88', // Rosa Neon
  '#00F0FF', // Ciano Neon
  '#A855F7', // Roxo Neon
  '#22C55E', // Verde Neon
] as const;

export const EYE_COLORS: readonly StyleOption<string>[] = [
  { id: '#140B24', label: 'Escuro' },
  { id: '#78350F', label: 'Castanho' },
  { id: '#00F0FF', label: 'Ciano Neon' },
  { id: '#22C55E', label: 'Esmeralda' },
  { id: '#FFD13B', label: 'Âmbar Ouro' },
  { id: '#A855F7', label: 'Roxo Místico' },
  { id: '#FF2E88', label: 'Rosa Choque' },
  { id: '#EF4444', label: 'Rubi' },
  { id: 'heterochromia', label: 'Heterocromia' },
] as const;

export const DEFAULT_SKIN_TONE = SKIN_TONES[2]!;

export const DEFAULT_AVATAR: AvatarConfig = {
  bodySize: 'md',
  color: QUICK_COLORS[0]!,
  secondaryColor: SECONDARY_COLORS[0]!,
  skinTone: DEFAULT_SKIN_TONE,
  hairColor: HAIR_COLORS[0]!,
  eyeColor: EYE_COLORS[2]!.id,
  eyeStyle: 'classic',
  eyebrowStyle: 'normal',
  mouthStyle: 'grin',
  beardStyle: 'none',
  cheekStyle: 'blush',
  materialFinish: 'matte',
  heightScale: 1,
  buildScale: 1,
  headScale: 1,
  equipped: {},
};

export const AVATAR_PRESETS: readonly AvatarPresetDef[] = [
  {
    id: 'magnata-allin',
    name: 'Magnata do All-in',
    emoji: '🎩',
    tagline: 'Dourado dos pés à cartola, exalando banca cheia.',
    avatar: {
      bodySize: 'lg',
      color: '#FFD13B',
      secondaryColor: '#09090B',
      skinTone: '#E0A87C',
      hairColor: '#1C1917',
      eyeColor: '#FFD13B',
      eyeStyle: 'dollar',
      eyebrowStyle: 'arched',
      mouthStyle: 'gold-grill',
      beardStyle: 'van-dyke',
      cheekStyle: 'none',
      materialFinish: 'gold',
      heightScale: 1.08,
      buildScale: 1.06,
      headScale: 1,
      equipped: {
        head: 'cartola-magico',
        face: 'monoculo-milionario',
        outfit: 'terno-dourado',
        back: 'capa-magnata',
        accessory: 'corrente-cifrao',
        effect: 'aura-estrelas',
      },
    },
  },
  {
    id: 'malandro-sinuca',
    name: 'Malandro da Sinuca',
    emoji: '🎱',
    tagline: 'Giz azul no taco, riscadinha na régua e zero medo.',
    avatar: {
      bodySize: 'md',
      color: '#22C55E',
      secondaryColor: '#1E1B4B',
      skinTone: '#9C6238',
      hairColor: '#1C1917',
      eyeColor: '#78350F',
      eyeStyle: 'suspicious',
      eyebrowStyle: 'slit',
      mouthStyle: 'toothpick',
      beardStyle: 'goatee',
      cheekStyle: 'scar',
      materialFinish: 'matte',
      heightScale: 1.02,
      buildScale: 0.98,
      headScale: 1,
      equipped: {
        hair: 'topete-guarana',
        head: 'bone-aba-torta',
        face: 'oculos-aviador-dourado',
        outfit: 'colete-sinuca',
        accessory: 'taco-sinuca-neon',
      },
    },
  },
  {
    id: 'cyber-boteco',
    name: 'Cyber Boteco',
    emoji: '⚡',
    tagline: 'Direto do futuro neon com heterocromia e asas RGB.',
    avatar: {
      bodySize: 'md',
      color: '#00F0FF',
      secondaryColor: '#4C1D95',
      skinTone: '#F2C9A8',
      hairColor: '#FF2E88',
      eyeColor: 'heterochromia',
      eyeStyle: 'laser',
      eyebrowStyle: 'arched',
      mouthStyle: 'smirk',
      beardStyle: 'none',
      cheekStyle: 'bandaid',
      materialFinish: 'holographic',
      heightScale: 1,
      buildScale: 0.95,
      headScale: 1.04,
      equipped: {
        hair: 'moicano-neon',
        head: 'fone-gamer-neon',
        face: 'visor-cyber',
        outfit: 'jaqueta-cyber',
        back: 'asas-neon',
        effect: 'aura-cyber',
      },
    },
  },
  {
    id: 'astronauta-crash',
    name: 'Piloto do Foguete',
    emoji: '🚀',
    tagline: 'Pronto pra pular em 10x antes da explosão!',
    avatar: {
      bodySize: 'md',
      color: '#F8FAFC',
      secondaryColor: '#334155',
      skinTone: '#C98A5C',
      hairColor: '#92400E',
      eyeColor: '#00F0FF',
      eyeStyle: 'wide',
      eyebrowStyle: 'normal',
      mouthStyle: 'shout',
      beardStyle: 'stubble',
      cheekStyle: 'freckles',
      materialFinish: 'chrome',
      heightScale: 1.04,
      buildScale: 1.05,
      headScale: 1.02,
      equipped: {
        head: 'capacete-espacial',
        outfit: 'moletom-street',
        back: 'jetpack-foguete',
        effect: 'aura-fogo',
        pet: 'mini-foguete',
      },
    },
  },
  {
    id: 'rei-da-resenha',
    name: 'Rei da Resenha',
    emoji: '👑',
    tagline: 'Som nas costas, capivara zen e camisa florida.',
    avatar: {
      bodySize: 'lg',
      color: '#FF6B2B',
      secondaryColor: '#7C2D12',
      skinTone: '#6B3F22',
      hairColor: '#1C1917',
      eyeColor: '#22C55E',
      eyeStyle: 'star',
      eyebrowStyle: 'thick',
      mouthStyle: 'grin',
      beardStyle: 'handlebar',
      cheekStyle: 'blush',
      materialFinish: 'sunset',
      heightScale: 1.02,
      buildScale: 1.08,
      headScale: 1,
      equipped: {
        head: 'chapeu-cangaceiro',
        face: 'oculos-juliete',
        outfit: 'camisa-florida',
        back: 'caixa-som-costas',
        effect: 'rastro-fichas',
        pet: 'capivara-zen',
      },
    },
  },
  {
    id: 'santo-do-blefe',
    name: 'Santo do Pau Oco',
    emoji: '😈',
    tagline: 'Cara de anjo, blefe de demônio no Truco Relâmpago.',
    avatar: {
      bodySize: 'sm',
      color: '#FF2E88',
      secondaryColor: '#09090B',
      skinTone: '#A8E6CF',
      hairColor: '#F8FAFC',
      eyeColor: '#EF4444',
      eyeStyle: 'angry',
      eyebrowStyle: 'angry',
      mouthStyle: 'smirk',
      beardStyle: 'none',
      cheekStyle: 'scar',
      materialFinish: 'zebra',
      heightScale: 0.96,
      buildScale: 0.94,
      headScale: 1.06,
      equipped: {
        hair: 'coque-samurai',
        head: 'chifres-diabinho',
        face: 'mascara-veneziana',
        outfit: 'smoking-gala',
        back: 'espada-pixel',
        effect: 'aura-raio',
        pet: 'pombo-vip',
      },
    },
  },
] as const;

function buildTwinZone(
  id: GameTableId,
  label: string,
  shortLabel: string,
  ala: GameAla,
  cx: number,
  cz: number,
  rotationY: number,
  axisAngle: number,
  radius = 1.85,
  interactRadius = 4.2,
  halfSpread = 1.85,
): MapZoneDef {
  const dx = Math.cos(axisAngle) * halfSpread;
  const dz = Math.sin(axisAngle) * halfSpread;
  const s1x = Number((cx - dx).toFixed(2));
  const s1z = Number((cz - dz).toFixed(2));
  const s2x = Number((cx + dx).toFixed(2));
  const s2z = Number((cz + dz).toFixed(2));

  const stations: readonly GameStationDef[] = [
    { id: `${id}-1`, label: `${shortLabel} #1`, x: s1x, z: s1z, rotationY },
    { id: `${id}-2`, label: `${shortLabel} #2`, x: s2x, z: s2z, rotationY },
  ];

  const seatRadius = 1.72;
  const buildArcSeats = (sx: number, sz: number): TableSeat[] => {
    const awayAngle = Math.atan2(sz - cz, sx - cx);
    return [-1.05, 0, 1.05].map((offset) => {
      const a = awayAngle + offset;
      const x = Number((sx + Math.cos(a) * seatRadius).toFixed(2));
      const z = Number((sz + Math.sin(a) * seatRadius).toFixed(2));
      const rotY = Number(Math.atan2(sx - x, sz - z).toFixed(3));
      return { x, z, rotY };
    });
  };

  return {
    id,
    label,
    shortLabel,
    ala,
    x: cx,
    y: 0,
    z: cz,
    radius,
    interactRadius,
    rotationY,
    stations,
    seats: [...buildArcSeats(s1x, s1z), ...buildArcSeats(s2x, s2z)],
  };
}

/** Shared world coordinates for the central vault, bar, mirror, and all 20 twin-station game pods (40 physical machines/tables) */
export const TABLE_POSITIONS: Record<MapZoneId, MapZoneDef> = {
  vault: {
    id: 'vault',
    label: 'Cofre Central',
    shortLabel: 'COFRE',
    x: 0,
    y: 0,
    z: 0,
    radius: 3.2,
    interactRadius: 5.2,
    rotationY: 0,
  },
  mirror: {
    id: 'mirror',
    label: 'Camarim & Espelho',
    shortLabel: 'CAMARIM',
    x: 6.8,
    y: 0,
    z: 9.2,
    radius: 1.7,
    interactRadius: 3.6,
    rotationY: -0.65,
  },
  bar: {
    id: 'bar',
    label: 'Bar da Resenha',
    shortLabel: 'BAR',
    x: 0,
    y: 0,
    z: 21.0,
    radius: 3.2,
    interactRadius: 5.0,
    rotationY: Math.PI,
    poolProp: {
      x: 5.5,
      y: 0,
      z: 15.8,
      rotationY: 0.1,
    },
  },

  // 1. Ala das Roletas (NW around -15.5, -14.2) — twin stations side-by-side along X
  roulette: buildTwinZone('roulette', 'Roleta da Sorte Torta', 'ROLETA', 'roletas', -10.5, -10.0, 0.25, 0, 1.9, 4.3, 1.85),
  'chaos-roulette': buildTwinZone('chaos-roulette', 'Roleta do Caos', 'CAOS', 'roletas', -20.5, -10.0, 0.2, 0, 1.85, 4.2, 1.85),
  'zodiac-boteco': buildTwinZone('zodiac-boteco', 'Zodíaco de Boteco', 'ZODÍACO', 'roletas', -10.5, -18.5, 0.15, 0, 1.85, 4.2, 1.85),
  'shame-wheel': buildTwinZone('shame-wheel', 'Roda da Vergonha', 'VERGONHA', 'roletas', -20.5, -18.5, 0.3, 0, 1.85, 4.2, 1.85),

  // 2. Ala dos Dados & Corridas (NE around 15.5, -14.2) — twin stations side-by-side along X
  'dado-zoeiro': buildTwinZone('dado-zoeiro', 'Dado Zoeiro', 'DADO ZOEIRO', 'dados-corridas', 10.5, -10.0, -0.25, 0, 1.8, 4.2, 1.85),
  'dados-calcada': buildTwinZone('dados-calcada', 'Dados de Calçada', 'CALÇADA', 'dados-corridas', 20.5, -10.0, -0.2, 0, 1.85, 4.2, 1.85),
  'dado-mentiroso': buildTwinZone('dado-mentiroso', 'Dado Mentiroso (Perudo)', 'PERUDO', 'dados-corridas', 10.5, -18.5, -0.15, 0, 1.8, 4.2, 1.85),
  'corrida-caramelos': buildTwinZone('corrida-caramelos', 'Corrida dos Caramelos', 'CARAMELOS', 'dados-corridas', 20.5, -18.5, -0.3, 0, 1.9, 4.3, 1.85),

  // 3. Ala das Cartas & Blefe (W around -16.2, 3.8) — twin stations side-by-side along Z
  blackjack: buildTwinZone('blackjack', 'Blackjack do Dono', 'BLACKJACK', 'cartas-blefe', -11.5, -0.5, Math.PI / 2, Math.PI / 2, 1.9, 4.3, 1.85),
  'truco-relampago': buildTwinZone('truco-relampago', 'Truco Relâmpago', 'TRUCO', 'cartas-blefe', -21.0, -0.5, Math.PI / 2, Math.PI / 2, 1.8, 4.2, 1.85),
  'poquer-galpao': buildTwinZone('poquer-galpao', 'Pôquer de Galpão (Texas Hold\'em)', 'PÔQUER', 'cartas-blefe', -11.5, 8.2, Math.PI * 0.45, Math.PI / 2, 1.85, 4.2, 1.85),
  'passa-a-bomba': buildTwinZone('passa-a-bomba', 'Passa a Bomba (Carta Maldita)', 'BOMBA', 'cartas-blefe', -21.0, 8.2, Math.PI * 0.45, Math.PI / 2, 1.8, 4.2, 1.85),
  'cartas-mentiroso': buildTwinZone('cartas-mentiroso', 'Cartas do Mentiroso (Liar\'s Bar)', 'MENTIROSO', 'cartas-blefe', -4.2, -14.5, 0, Math.PI / 2, 1.85, 4.2, 1.85),
  'domino-boteco': buildTwinZone('domino-boteco', 'Dominó de Boteco Online', 'DOMINÓ', 'slots-bar', 4.2, -14.5, 0, Math.PI / 2, 1.85, 4.2, 1.85),

  // 4. Ala do Crash, Risco & Timing (E around 16.2, 3.8) — twin stations side-by-side along Z
  rocket: buildTwinZone('rocket', 'Foguete (Crash)', 'FOGUETE', 'crash-timing', 11.5, -0.5, -Math.PI / 2, Math.PI / 2, 1.9, 4.3, 1.85),
  'campo-minado': buildTwinZone('campo-minado', 'Campo Minado (Mines)', 'MINES', 'crash-timing', 21.0, -0.5, -Math.PI / 2, Math.PI / 2, 1.85, 4.2, 1.85),
  'plinko-gambiarra': buildTwinZone('plinko-gambiarra', 'Plinko da Gambiarra', 'PLINKO', 'crash-timing', 11.5, 8.2, -Math.PI * 0.45, Math.PI / 2, 1.85, 4.2, 1.85),
  'torre-engradado': buildTwinZone('torre-engradado', 'Torre de Engradado ("Vai Cair!")', 'TORRE', 'crash-timing', 21.0, 8.2, -Math.PI * 0.45, Math.PI / 2, 1.8, 4.2, 1.85),

  // 5. Ala dos Slots, Bar & Habilidade (S around 0, 15.8) — twin stations side-by-side along X
  'tigrao-sortudo': buildTwinZone('tigrao-sortudo', 'Tigrão Sortudo', 'TIGRÃO', 'slots-bar', -15.5, 15.8, Math.PI * 0.9, 0, 1.75, 4.2, 1.65),
  'bichao-3000': buildTwinZone('bichao-3000', 'Bichão 3000 (Slot do Bicho)', 'BICHÃO', 'slots-bar', -5.5, 15.8, Math.PI, 0, 1.75, 4.2, 1.65),
  'sinuca-boteco': buildTwinZone('sinuca-boteco', 'Sinuca de Boteco (8-Ball Pool)', 'SINUCA', 'slots-bar', 5.5, 15.8, Math.PI, 0, 1.95, 4.4, 2.05),
  'dardo-no-dono': buildTwinZone('dardo-no-dono', 'Dardo no Dono', 'DARDO', 'slots-bar', 16.0, 15.8, -Math.PI * 0.9, 0, 1.8, 4.2, 1.75),
};

/** 6 entrance spawn points around the hall entrance corridor */
export const SPAWN_POINTS: readonly { x: number; z: number; rotY: number }[] = [
  { x: -2.6, z: 4.9, rotY: Math.PI },
  { x: -1.3, z: 5.4, rotY: Math.PI },
  { x: 0, z: 5.6, rotY: Math.PI },
  { x: 1.3, z: 5.4, rotY: Math.PI },
  { x: 2.6, z: 4.9, rotY: Math.PI },
  { x: 0, z: 4.5, rotY: Math.PI },
] as const;

/** Rule Cards deck for temporary mid-match twists (GDD Section 5) */
export const RULE_CARDS: readonly Omit<RuleCard, 'remainingRounds' | 'proposedBy'>[] = [
  {
    id: 'roulette-odd-only',
    title: 'Roleta Só Ímpar',
    description: 'Na Roleta, apostas em Par ficam bloqueadas — só Ímpar, Cores e Números valem!',
    durationRounds: 2,
  },
  {
    id: 'blackjack-three-cards',
    title: 'Blackjack 3 Cartas',
    description: 'No Blackjack, tem que pedir pelo menos 1 carta extra (mínimo 3 cartas)!',
    durationRounds: 2,
  },
  {
    id: 'double-vault',
    title: 'Cofre Turbinado',
    description: 'O Cofre Central recebe o DOBRO de cada perda nas mesas!',
    durationRounds: 2,
  },
  {
    id: 'rocket-turbo',
    title: 'Foguete no Nitro',
    description: 'O multiplicador do Foguete sobe mais rápido — reflexo em dia!',
    durationRounds: 2,
  },
  {
    id: 'heavy-turtle-tax',
    title: 'Imposto da Retranca 2x',
    description: 'Quem estacionar o ônibus paga 10% da banca direto pro Cofre!',
    durationRounds: 2,
  },
  {
    id: 'allin-bounty',
    title: 'Bônus do Corajoso',
    description: 'Quem vencer um All-in ganha +200 🪙 de bônus do Dono da Casa!',
    durationRounds: 2,
  },
] as const;

/** 5 interactive Brazilian boteco-casino NPCs patrolling safe walkways */
export const NPC_CATALOG: readonly NpcDef[] = [
  {
    id: 'ze-da-sinuca',
    name: 'Zé da Sinuca',
    role: 'Hustler do Bar',
    title: 'Rei do Giz Azul',
    avatar: {
      bodySize: 'md',
      color: '#16A34A',
      skinTone: SKIN_TONES[2],
      eyeStyle: 'wink',
      mouthStyle: 'toothpick',
      materialFinish: 'matte',
      equipped: {
        head: 'bone-aba-torta',
        face: 'bigode-agiota',
        outfit: 'regata-banca-fc',
        accessory: 'taco-sinuca-neon',
      },
    },
    homeX: 1.5,
    homeZ: 17.6,
    patrolRadius: 1.3,
    facingYaw: Math.PI * 0.85,
    ambientLines: [
      'Passa o giz direito nesse taco antes de rasgar o pano!',
      'Chamei caçapa do meio de olho fechado e caiu de tabela.',
      'Quem não aguenta a Sinuca vai jogar dado de plástico!',
      'Hoje o taco tá calibrado no veneno.',
    ],
    banterLines: {
      default: [
        'E aí, freguês! Vai encarar um X1 na Sinuca ou vai só assistir?',
        'Teu olhar tá dizendo que nunca encaçapou a 8 de primeira.',
        'Senta lá na Sinuca de Boteco que eu te ensino a dar efeito!',
      ],
      rich: [
        'Olha o patrão cheio de ficha! Vem doar um pouquinho ali na Sinuca.',
        'Banca gorda assim merece um desafio valendo honra na mesa verde!',
      ],
      broke: [
        'Tá liso, campeão? Relaxa, na sinuca até ficha de renascimento vale!',
        'Quebrou no Foguete e veio chorar pro Zé? Pega o taco e vira o jogo!',
      ],
      caloteiro: [
        'Eita, olha a bola de ferro no pé! Paga o povo antes de apostar no taco!',
        'Caloteiro Oficial na minha área? Aqui a cobrança é na caçapa!',
      ],
      roastBack: [
        'Fala muito e encaçapa pouco! Bora resolver isso na mesa verde!',
        'Essa provocação aí é mais torta que o meu boné!',
      ],
    },
    specialAction: {
      id: 'sinuca_x1',
      label: 'Desafiar pro X1 na Sinuca',
      emoji: '🎱',
      responseLine: 'FECHADO! Já passei giz azul no taco — te encontro na Sinuca de Boteco!',
      targetTableId: 'sinuca-boteco',
    },
  },
  {
    id: 'dona-neide',
    name: 'Dona Neide',
    role: 'Tia da Sorte',
    title: 'Oráculo do Tigrão',
    avatar: {
      bodySize: 'md',
      color: '#FFD13B',
      skinTone: SKIN_TONES[1],
      eyeStyle: 'star',
      mouthStyle: 'grin',
      materialFinish: 'gold',
      equipped: {
        hair: 'juba-leao',
        face: 'oculos-juliete',
        outfit: 'camisa-florida',
        pet: 'tigrinho-pelucia',
      },
    },
    homeX: -6.0,
    homeZ: -6.2,
    patrolRadius: 1.5,
    facingYaw: 0.55,
    ambientLines: [
      'Sonhei com o 17 vermelho... ou era o 23 preto? Aposta nos dois!',
      'Meu Tigrinho de pelúcia tá vibrando, hoje a roleta paga!',
      'Menino, não vai no par não que hoje o universo tá ímpar!',
      'Se perder a culpa é do mercúrio retrógrado, não minha!',
    ],
    banterLines: {
      default: [
        'Oi meu bem! Quer um palpite quentinho direto do além do boteco?',
        'Tô sentindo uma aura de 10x em você... ou de falência, tá meio turvo.',
        'Essa Roleta da Sorte Torta tá chamando o teu nome, vai lá!',
      ],
      rich: [
        'Abençoado(a) das fichas! Divide essa sorte com a Tia Neide!',
        'Tá brilhando mais que meu acabamento Ouro Cafona, parabéns!',
      ],
      broke: [
        'Ai tadinho(a), quebrou tudo! Vem cá que a Tia te sopra uma mandinga boa.',
        'Fica triste não, quem cai até o zero só tem um caminho: pro topo!',
      ],
      caloteiro: [
        'Cruzes, menino(a)! Paga esse empréstimo antes que o azar grude!',
        'Tô vendo no meu tarô um cobrador correndo atrás de você!',
      ],
      roastBack: [
        'Respeita a Tia Neide que eu já virei banca antes de você aprender a contar 21!',
        'Rindo do meu palpite? Quero ver quando bater o verde no zero!',
      ],
    },
    specialAction: {
      id: 'lucky_tip',
      label: 'Pedir Palpite Furado',
      emoji: '🔮',
      responseLine:
        'Anota aí: joga no ÍMPAR da Roleta ou sai do Foguete em 2.3x — 100% de chance de talvez dar certo!',
    },
  },
  {
    id: 'seu-bira',
    name: 'Seu Bira',
    role: 'Barman do Dono',
    title: 'Mestre do Copo Americano',
    avatar: {
      bodySize: 'lg',
      color: '#FF2E88',
      skinTone: SKIN_TONES[3],
      eyeStyle: 'classic',
      mouthStyle: 'grin',
      materialFinish: 'matte',
      equipped: {
        face: 'bigode-agiota',
        outfit: 'regata-banca-fc',
      },
    },
    homeX: 0,
    homeZ: 18.7,
    patrolRadius: 0.8,
    facingYaw: Math.PI,
    ambientLines: [
      'Dois dedos de Água de Bandido no copo americano, por conta da casa!',
      'Aqui ninguém sai com sede — só sem ficha, aí é com o Dono!',
      'Desce dois dedos de Água de Bandido que até o Tigrão respeita!',
      'Bateu a zica? Dois dedos de Água de Bandido cura na hora!',
    ],
    banterLines: {
      default: [
        'Chega mais, chefia! Vai encarar dois dedos de Água de Bandido no copo americano?',
        'Fala comigo! Água de Bandido aqui é zero dinheiro real e 100% coragem pro all-in.',
        'Bate dois dedos de Água de Bandido no balcão antes de voltar pras mesas!',
      ],
      rich: [
        'Opa, patrão! Banca gorda merece dois dedos de Água de Bandido reserva especial — por conta da casa!',
        'Chegou o magnata! Vai dois dedos de Água de Bandido pra comemorar ou já tá tremendo?',
      ],
      broke: [
        'Calma que dois dedos de Água de Bandido pro falido é cortesia do Seu Bira!',
        'Respira fundo, vira dois dedos de Água de Bandido e volta pro Cofre Central pra buscar a virada!',
      ],
      caloteiro: [
        'Dois dedos de Água de Bandido aqui é grátis, mas se o Cleitinho aparecer eu não vi nada!',
        'Sirene vermelha combina até com dois dedos de Água de Bandido no balcão, hein caloteiro!',
      ],
      roastBack: [
        'Ôpa, calma lá que quem mede os dois dedos de Água de Bandido aqui sou eu!',
        'Zoeira liberada no balcão, só não derruba minha Água de Bandido!',
      ],
    },
    specialAction: {
      id: 'order_drink',
      label: 'Pedir Dois Dedos de Água de Bandido',
      emoji: '🥃',
      responseLine:
        'Toma aí: dois dedos de Água de Bandido, sem gelo e sem miséria! Desce rasgando e sobe a coragem pro all-in!',
    },
  },
  {
    id: 'pitoco-caramelo',
    name: 'Pitoco',
    role: 'Caramelo VIP',
    title: 'Mascote do Salão',
    isDog: true,
    avatar: {
      bodySize: 'sm',
      color: '#D98A3A',
      skinTone: '#D98A3A',
      eyeStyle: 'wide',
      mouthStyle: 'tongue',
      materialFinish: 'matte',
      equipped: {
        head: 'coroa-papelao',
      },
    },
    homeX: 4.8,
    homeZ: -4.8,
    patrolRadius: 2.0,
    facingYaw: -0.75,
    ambientLines: [
      'Au! *abana o rabo perto do Cofre Central*',
      'Woof! *fareja fichas de ouro no tapete*',
      '*late animado toda vez que alguém grita ALL-IN!*',
      'Au au! *ajeita a coroa de papelão com orgulho*',
    ],
    banterLines: {
      default: [
        'Au! *pula feliz pedindo carinho atrás da orelha*',
        'Woof woof! *olha com cara de quem merece um petisco*',
        '*gira em círculos e abana o rabo na velocidade da luz*',
      ],
      rich: [
        'AU AU! *farejou tua banca cheia de fichas e virou teu melhor amigo*',
        '*deita nos teus pés esperando um petisco VIP*',
      ],
      broke: [
        '*encosta o focinho na tua perna pra te consolar da zica*',
        'Au... *dá a patinha pra trazer sorte na próxima rodada*',
      ],
      caloteiro: [
        'GRRR-AU! *cheirou a bola de ferro neon e latiu pro cobrador*',
        '*olha desconfiado pro teu crachá do SPC da Zoeira*',
      ],
      roastBack: [
        'AU AU AU! *latiu mais alto que a sirene do Dono da Casa!*',
        '*mostra a língua e corre em volta de você*',
      ],
    },
    specialAction: {
      id: 'pet_dog',
      label: 'Fazer Carinho no Pitoco',
      emoji: '🐾',
      responseLine:
        'AU AU! *Pitoco abana o rabo feito helicóptero e te abençoa com +1000 de sorte espiritual!*',
    },
  },
  {
    id: 'cleitinho-agiota',
    name: 'Cleitinho',
    role: 'Agiota Mirim',
    title: 'Consultor de Juros',
    avatar: {
      bodySize: 'sm',
      color: '#00F0FF',
      skinTone: SKIN_TONES[0],
      eyeStyle: 'dollar',
      mouthStyle: 'poker',
      materialFinish: 'neon',
      equipped: {
        hair: 'topete-guarana',
        face: 'monoculo-milionario',
        outfit: 'paleto-do-dono',
        accessory: 'relogio-ouro-falso',
      },
    },
    homeX: -6.6,
    homeZ: 4.0,
    patrolRadius: 1.4,
    facingYaw: 1.1,
    ambientLines: [
      '30% de taxa fixa no Dono da Casa? Isso aí é juros de mãe!',
      'Precisou de ficha? Só assinar aqui nas letras miúdas...',
      'Meu relógio de ouro falso nunca atrasa na hora de cobrar!',
      'Sócio Majoritário de 50% é o melhor investimento desse salão.',
    ],
    banterLines: {
      default: [
        'E aí, investidor! Precisando de capital de giro ou tá sobrando ficha?',
        'Se quebrar, nem esquenta: eu já tô com a calculadora ligada.',
        'Dica financeira do Cleitinho: nunca dê calote sem tênis de corrida.',
      ],
      rich: [
        'Opa, patrão! Tá com saldo sobrando? Resgata um falido pelo triplo!',
        'Bela banca! Já pensou em virar sócio de alguém que zerou?',
      ],
      broke: [
        'Opa, cliente potencial! Abaixo de 200 fichas o Agiota Oficial já libera 500!',
        'Tá no sufoco? Abre o menu de Dívidas & Empréstimos comigo agora mesmo!',
      ],
      caloteiro: [
        'AHAHAHA! Eu avisei pra ler o contrato! Agora aguenta a sirene!',
        'Paga logo essa dívida antes que eu penhore até teu chapéu!',
      ],
      roastBack: [
        'Pode rir do meu tamanho, só não ri da minha planilha de juros!',
        'Fala isso agora, quero ver quando bater zero no teu saldo!',
      ],
    },
    specialAction: {
      id: 'open_loans',
      label: 'Ver Dívidas & Empréstimos',
      emoji: '💸',
      responseLine:
        'Abrindo minha pastinha dourada de contratos! Confere teus empréstimos e o Agiota Oficial!',
    },
  },
] as const;
