import type { CosmeticCatalogItem, GameCatalogItem } from './types.js';

/** Full 20-game parodic catalog (GDD Section 6) */
export const GAME_CATALOG: readonly GameCatalogItem[] = [
  // 6.1 Ala das Roletas (4)
  {
    id: 'roulette',
    name: 'Roleta da Sorte Torta',
    ala: 'roletas',
    status: 'mvp',
    playable: true,
    volatility: 'Baixa → Alta',
    description:
      'Cor, número ou aposta "no escuro" com multiplicador maior. "A bolinha parou no zero, mas o zero era do vizinho."',
  },
  {
    id: 'chaos-roulette',
    name: 'Roleta do Caos',
    ala: 'roletas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Extrema',
    description:
      'Pague taxa para banir ou proteger 1 setor antes do giro (Dono Confisca, Imposto do Líder, 4x/8x, Dobra ou Nada).',
  },
  {
    id: 'zodiac-boteco',
    name: 'Zodíaco de Boteco',
    ala: 'roletas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média-Alta',
    description:
      '12 signos zoeiros (Touro do Calote, Peixes do All-in): o signo com menos gente apostando paga multiplicador maior.',
  },
  {
    id: 'shame-wheel',
    name: 'Roda da Vergonha',
    ala: 'roletas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média',
    description:
      'Após cair num prêmio, escolha Levar ou Girar o Pino Dourado (dobra tudo ou cai na Perda Total + Chapéu de Palhaço).',
  },

  // 6.2 Ala dos Dados & Corridas de Boteco (4)
  {
    id: 'dado-zoeiro',
    name: 'Dado Zoeiro',
    ala: 'dados-corridas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Baixa',
    description: 'Balcão relâmpago: par/ímpar ou maior/menor com opção de pagar por 1 re-roll.',
  },
  {
    id: 'dados-calcada',
    name: 'Dados de Calçada',
    ala: 'dados-corridas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média',
    description:
      'Craps de esquina: um jogador é o Atirador e os outros apostam A Favor ou Contra (Secando) podendo Dobrar a Seca.',
  },
  {
    id: 'dado-mentiroso',
    name: 'Dado Mentiroso (Perudo)',
    ala: 'dados-corridas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média-Alta (PvP)',
    description:
      '3 dados ocultos por jogador; turnos de 10s para subir o lance total da mesa ou gritar "É MENTIRA!".',
  },
  {
    id: 'corrida-caramelos',
    name: 'Corrida dos Caramelos',
    ala: 'dados-corridas',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média-Alta',
    description:
      'Hipódromo de vira-latas (Fumaça, Biscoito, Turbo): jogue 1 Petisco (boost) ou Poça d’Água no rival no meio da corrida.',
  },

  // 6.3 Ala das Cartas & Blefe (4)
  {
    id: 'blackjack',
    name: 'Blackjack do Dono',
    ala: 'cartas-blefe',
    status: 'mvp',
    playable: true,
    volatility: 'Baixa-Média',
    description:
      'Mesa 21 com dealer falante: pedir, parar ou dobrar. Bordão: "21 é quase 22". Estourar dá Reset de Dignidade.',
  },
  {
    id: 'truco-relampago',
    name: 'Truco Relâmpago',
    ala: 'cartas-blefe',
    status: 'post-mvp',
    playable: true,
    volatility: 'Alta (PvP)',
    description:
      '1 carta oculta por jogador na mesa de plástico; qualquer um grita "TRUCO / DOBRA!" para forçar pagar ou correr.',
  },
  {
    id: 'poquer-galpao',
    name: 'Pôquer de Galpão (3 Cartas)',
    ala: 'cartas-blefe',
    status: 'post-mvp',
    playable: true,
    volatility: 'Alta (PvP)',
    description: 'Velho Oeste de papelão em versão turbo de 40s: apostar no pré-flop ou correr rápido.',
  },
  {
    id: 'passa-a-bomba',
    name: 'Passa a Bomba (Carta Maldita)',
    ala: 'cartas-blefe',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média-Alta (PvP)',
    description:
      'Compre cartas para subir o pote sem puxar a Carta do Dono; dá para pagar fichas e empurrar a compra pro próximo.',
  },

  // 6.4 Ala do Crash, Risco & Timing (4)
  {
    id: 'rocket',
    name: 'Foguete (Crash)',
    ala: 'crash-timing',
    status: 'mvp',
    playable: true,
    volatility: 'Alta / Extrema',
    description:
      'Foguete de sucata espacial: timing exato de saltar antes da explosão ("tava quase, bro").',
  },
  {
    id: 'campo-minado',
    name: 'Campo Minado (Mines)',
    ala: 'crash-timing',
    status: 'post-mvp',
    playable: true,
    volatility: 'Configurável',
    description:
      'Grade de bombas cartunescas: escolha de 3 a 20 bombas no grid e decida quando sacar ("só mais uma casa").',
  },
  {
    id: 'plinko-gambiarra',
    name: 'Plinko da Gambiarra',
    ala: 'crash-timing',
    status: 'post-mvp',
    playable: true,
    volatility: 'Configurável',
    description:
      'Parede de cano PVC, prego e neon: escolha o risco e o ponto de soltura com vento/ímã variando por rodada.',
  },
  {
    id: 'torre-engradado',
    name: 'Torre de Engradado ("Vai Cair!")',
    ala: 'crash-timing',
    status: 'post-mvp',
    playable: true,
    volatility: 'Alta',
    description:
      'Empilhe caixas de bebida até o teto: escolha 1 de 3 engradados (2 firmes, 1 podre) para subir o multiplicador.',
  },

  // 6.5 Ala dos Slots, Bar & Habilidade (4)
  {
    id: 'tigrao-sortudo',
    name: 'Tigrão Sortudo',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Alta',
    description:
      'Paródia escancarada de slot: trave 1 rolo para re-spin pago ou arrisque o ganho no "Dobra ou Zera".',
  },
  {
    id: 'bichao-3000',
    name: 'Bichão 3000 (Slot do Bicho)',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Extrema (Jackpot)',
    description:
      'Máquina retrô (Capivara, Pombo, Caramelo, Jacaré): escolha 1 bicho principal (15x) e 1 bicho seguro (devolve 50%).',
  },
  {
    id: 'sinuca-boteco',
    name: 'Sinuca de Boteco (8-Ball Relâmpago)',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média (Habilidade + PvP)',
    description:
      '3 bolas por jogador + Bola 8 no Bar: mira, força, efeito, "Chamar Caçapa" e arena de Acerto de Contas.',
  },
  {
    id: 'dardo-no-dono',
    name: 'Dardo no Dono',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Baixa-Média (Habilidade)',
    description:
      'Alvo giratório no Bar com a cara do Dono: borda paga 1.5x, centro paga 5x, errar tudo quebra o espelho do bar.',
  },
] as const;

/** Full 20-cosmetic permanent catalog priced in Pontos de Zoeira ⭐ (GDD Section 16.1) */
export const COSMETIC_CATALOG: readonly CosmeticCatalogItem[] = [
  // Cabelo (3)
  {
    id: 'topete-guarana',
    name: 'Topete Guaraná',
    slot: 'hair',
    priceStars: 120,
    description: 'Topete alto com mecha rebelde, combina com qualquer chapéu.',
  },
  {
    id: 'juba-leao',
    name: 'Juba de Leão da Resenha',
    slot: 'hair',
    priceStars: 180,
    description: 'Cabeleira armada que balança junto com os emotes.',
  },
  {
    id: 'franja-boteco',
    name: 'Franja de Boteco',
    slot: 'hair',
    priceStars: 150,
    description: 'Franja em V, estilo quem acabou de acordar na mesa de sinuca.',
  },

  // Cabeça (5)
  {
    id: 'bone-aba-torta',
    name: 'Boné de Aba Torta',
    slot: 'head',
    priceStars: 150,
    description: 'Clássico da resenha, cor acompanha o boneco.',
  },
  {
    id: 'bandana-ninja',
    name: 'Bandana Ninja de Boteco',
    slot: 'head',
    priceStars: 200,
    description: 'Duas pontinhas que balançam ao andar.',
  },
  {
    id: 'bucket-hat-neon',
    name: 'Chapéu de Balde (Bucket Hat Neon)',
    slot: 'head',
    priceStars: 250,
    description: 'Vibe festival de beira de estrada.',
  },
  {
    id: 'cartola-magico',
    name: 'Cartola de Mágico Duvidoso',
    slot: 'head',
    priceStars: 300,
    description: 'Roxo escuro com faixa dourada.',
  },
  {
    id: 'coroa-papelao',
    name: 'Coroa de Papelão Dourado',
    slot: 'head',
    priceStars: 400,
    description: 'Papelão pintado com tinta spray ouro.',
  },

  // Rosto (6)
  {
    id: 'oculos-aviador-dourado',
    name: 'Óculos de Aviador Dourado',
    slot: 'face',
    priceStars: 220,
    description: 'Lente âmbar espelhada, vibe de quem venceu o all-in.',
  },
  {
    id: 'piercing-sobrancelha',
    name: 'Piercing de Sobrancelha',
    slot: 'face',
    priceStars: 90,
    description: 'Argolinha prateada que brilha na luz do bar.',
  },
  {
    id: 'bigode-agiota',
    name: 'Bigode de Agiota Clássico',
    slot: 'face',
    priceStars: 150,
    description: 'Bigodão grosso que treme nos emotes.',
  },
  {
    id: 'oculos-juliete',
    name: 'Óculos Juliete Neon',
    slot: 'face',
    priceStars: 200,
    description: 'Lente espelhada magenta/ciano.',
  },
  {
    id: 'oculos-pixelado',
    name: 'Óculos Pixelado ("Turn Down")',
    slot: 'face',
    priceStars: 250,
    description: 'Clássico pós-all-in vencedor.',
  },
  {
    id: 'monoculo-milionario',
    name: 'Monóculo de Milionário Falso',
    slot: 'face',
    priceStars: 300,
    description: 'Cai do olho toda vez que perde uma mão.',
  },

  // Roupa (4)
  {
    id: 'camisa-florida',
    name: 'Camisa Florida de Domingo',
    slot: 'outfit',
    priceStars: 200,
    description: 'Estampa tropical brega de férias.',
  },
  {
    id: 'regata-banca-fc',
    name: 'Regata "Banca FC #10"',
    slot: 'outfit',
    priceStars: 200,
    description: 'Camisa de time fictício, vibe bar de esquina.',
  },
  {
    id: 'camisa-legging',
    name: 'Camisa Legging',
    slot: 'outfit',
    priceStars: 250,
    description: 'Piada interna, cor e estampa fixas.',
  },
  {
    id: 'paleto-do-dono',
    name: 'Paletó do Dono (Versão Pirata)',
    slot: 'outfit',
    priceStars: 350,
    description: 'Terno magenta com gravata borboleta torta.',
  },

  // Acessório (3)
  {
    id: 'colar-dado-gigante',
    name: 'Colar de Dado Gigante',
    slot: 'accessory',
    priceStars: 250,
    description: 'Correntão dourado com um dado pendurado.',
  },
  {
    id: 'relogio-ouro-falso',
    name: 'Relógio de Ouro Falso',
    slot: 'accessory',
    priceStars: 300,
    description: 'Grande demais pro braço, solta brilho bling.',
  },
  {
    id: 'taco-sinuca-neon',
    name: 'Taco de Sinuca Neon',
    slot: 'accessory',
    priceStars: 300,
    description: 'Fica nas costas no salão e aparece na Sinuca do Bar.',
  },

  // Efeito (1)
  {
    id: 'rastro-fichas',
    name: 'Rastro de Fichas Voando',
    slot: 'effect',
    priceStars: 450,
    description: 'Partículas leves de moedinhas ao andar.',
  },

  // Pet (3)
  {
    id: 'tigrinho-pelucia',
    name: 'Tigrinho de Pelúcia Torto',
    slot: 'pet',
    priceStars: 400,
    description: 'Paródia low-poly, dá pulinho quando você ganha.',
  },
  {
    id: 'caramelo-lowpoly',
    name: 'Vira-Lata Caramelo Low-Poly',
    slot: 'pet',
    priceStars: 450,
    description: 'Abana o rabo e late quando alguém grita ALL-IN!.',
  },
  {
    id: 'dado-falante',
    name: 'Dado Falante de Perninhas',
    slot: 'pet',
    priceStars: 500,
    description: 'Rola atrás de você e cai no lado 1 quando você perde.',
  },
] as const;
