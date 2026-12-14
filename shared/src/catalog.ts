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
    name: 'Pôquer de Galpão (Texas Hold\'em)',
    ala: 'cartas-blefe',
    status: 'post-mvp',
    playable: true,
    volatility: 'Alta (PvP)',
    description:
      'Texas Hold\'em completo: 2 cartas na mão + Flop, Turn e River comunitários, até 4 jogadores no pote com ranking ao vivo!',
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
  {
    id: 'cartas-mentiroso',
    name: 'Cartas do Mentiroso (Liar\'s Bar)',
    ala: 'cartas-blefe',
    status: 'post-mvp',
    playable: true,
    volatility: 'Extrema (Blefe + Roleta Russa)',
    description:
      'Estilo Liar\'s Bar (2–4 jogadores): desça cartas fechadas dizendo ser a Carta da Mesa ou blefe. Quem for pego puxa o gatilho!',
  },
  {
    id: 'domino-boteco',
    name: 'Dominó de Boteco Online',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média (Estratégia + PvP)',
    description:
      'Dominó clássico de 28 peças apostado para até 4 jogadores! Encaixe nas pontas, compre do monte e bata primeiro para levar o pote.',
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
    name: 'Sinuca de Boteco (8-Ball Pool)',
    ala: 'slots-bar',
    status: 'post-mvp',
    playable: true,
    volatility: 'Média (Habilidade + PvP)',
    description:
      'Mesa completa de 15 bolas (Lisas 1-7 x Listradas 9-15 + Bola 8): saída, mesa aberta, bola na mão após falta e X1!',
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

/** Full 61-cosmetic permanent catalog priced in Pontos de Zoeira ⭐ across 8 slots */
export const COSMETIC_CATALOG: readonly CosmeticCatalogItem[] = [
  // Cabelo (10)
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
  {
    id: 'moicano-neon',
    name: 'Moicano Neon',
    slot: 'hair',
    priceStars: 220,
    description: 'Crista punk brilhante pra intimidar na mesa de Truco.',
  },
  {
    id: 'black-power',
    name: 'Black Power VIP',
    slot: 'hair',
    priceStars: 200,
    description: 'Volumão estiloso e arredondado com presença de sobra.',
  },
  {
    id: 'coque-samurai',
    name: 'Coque Samurai',
    slot: 'hair',
    priceStars: 190,
    description: 'Puxado firme com palitinho de madeira, foco total no all-in.',
  },
  {
    id: 'trancas-longas',
    name: 'Tranças & Dreads',
    slot: 'hair',
    priceStars: 240,
    description: 'Tranças longas caindo pelos ombros enquanto dança.',
  },
  {
    id: 'cabelo-tigelinha',
    name: 'Corte Tigelinha',
    slot: 'hair',
    priceStars: 110,
    description: 'Clássico retrô cortado na régua da tigela de boteco.',
  },
  {
    id: 'maria-chiquinha',
    name: 'Maria-Chiquinha Neon',
    slot: 'hair',
    priceStars: 180,
    description: 'Dois pompons laterais com elásticos brilhantes.',
  },
  {
    id: 'cabelo-espetado',
    name: 'Espetado Super Sayajin',
    slot: 'hair',
    priceStars: 280,
    description: 'Pontas agressivas pra quando você dobra a aposta no talo.',
  },

  // Cabeça (10)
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
  {
    id: 'chapeu-cangaceiro',
    name: 'Chapéu de Cangaceiro',
    slot: 'head',
    priceStars: 320,
    description: 'Couro estilizado com estrelas douradas de respeito.',
  },
  {
    id: 'fone-gamer-neon',
    name: 'Headset Gamer RGB',
    slot: 'head',
    priceStars: 260,
    description: 'Conchas iluminadas em neon + microfone de call.',
  },
  {
    id: 'capacete-espacial',
    name: 'Capacete Espacial do Crash',
    slot: 'head',
    priceStars: 450,
    description: 'Visor espelhado para voar no Foguete em 100x.',
  },
  {
    id: 'chifres-diabinho',
    name: 'Chifres do Blefe',
    slot: 'head',
    priceStars: 340,
    description: 'Brilho vermelho neon para quem blefa sorrindo.',
  },
  {
    id: 'aureola-santo',
    name: 'Auréola do Inocente',
    slot: 'head',
    priceStars: 360,
    description: 'Flutua em cima da cabeça de quem "nunca roubou no truco".',
  },

  // Rosto (9)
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
  {
    id: 'visor-cyber',
    name: 'Visor Cyberpunk RGB',
    slot: 'face',
    priceStars: 340,
    description: 'Lente futurista curvada que lê as chances do adversário.',
  },
  {
    id: 'mascara-veneziana',
    name: 'Máscara de Baile VIP',
    slot: 'face',
    priceStars: 360,
    description: 'Dourada com detalhes neon, puro mistério no salão.',
  },
  {
    id: 'oculos-coracao',
    name: 'Óculos Coração Choque',
    slot: 'face',
    priceStars: 230,
    description: 'Armação estilosa para apaixonados pela roleta.',
  },

  // Roupa (9)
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
  {
    id: 'jaqueta-cyber',
    name: 'Jaqueta Cyber Neon',
    slot: 'outfit',
    priceStars: 400,
    description: 'Gola alta iluminada com placas futuristas.',
  },
  {
    id: 'terno-dourado',
    name: 'Terno Ouro Maciço',
    slot: 'outfit',
    priceStars: 450,
    description: 'Brilha mais que o Cofre Central inteiro.',
  },
  {
    id: 'moletom-street',
    name: 'Moletom Street Boteco',
    slot: 'outfit',
    priceStars: 280,
    description: 'Capuz 3D nas costas e bolso canguru estilizado.',
  },
  {
    id: 'colete-sinuca',
    name: 'Colete Profissional de Sinuca',
    slot: 'outfit',
    priceStars: 320,
    description: 'Padrão feltro verde com gravatinha pronta pro X1.',
  },
  {
    id: 'smoking-gala',
    name: 'Smoking de Gala VIP',
    slot: 'outfit',
    priceStars: 420,
    description: 'Smoking preto com rosa vermelha na lapela.',
  },

  // Costas (6 — Novo Slot!)
  {
    id: 'asas-neon',
    name: 'Asas Neon Futuristas',
    slot: 'back',
    priceStars: 500,
    description: 'Batem suavemente enquanto você anda pelo salão.',
  },
  {
    id: 'jetpack-foguete',
    name: 'Jetpack do Crash',
    slot: 'back',
    priceStars: 480,
    description: 'Turbinas duplas com chama acesa nas costas.',
  },
  {
    id: 'capa-magnata',
    name: 'Capa Real de Magnata',
    slot: 'back',
    priceStars: 420,
    description: 'Capa majestosa com fecho dourado.',
  },
  {
    id: 'mochila-fichas',
    name: 'Mochila Lotada de Fichas',
    slot: 'back',
    priceStars: 350,
    description: 'Cheia até a boca transbordando fichas douradas.',
  },
  {
    id: 'espada-pixel',
    name: 'Katana Neon nas Costas',
    slot: 'back',
    priceStars: 440,
    description: 'Lâmina luminosa estilo cyberpunk de boteco.',
  },
  {
    id: 'caixa-som-costas',
    name: 'Caixa de Som Paredão',
    slot: 'back',
    priceStars: 390,
    description: 'Subwoofers pulsando no ritmo da Jukebox!',
  },

  // Acessório (6)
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
  {
    id: 'corrente-cifrao',
    name: 'Correntão de Cifrão ($$)',
    slot: 'accessory',
    priceStars: 340,
    description: 'Peso pesado no pescoço ostentando a banca.',
  },
  {
    id: 'lenco-pescoco',
    name: 'Lenço Estilizado',
    slot: 'accessory',
    priceStars: 180,
    description: 'Cachecol de malandro amarrado no pescoço.',
  },
  {
    id: 'luvas-boxe-neon',
    name: 'Luvas de Ouro VIP',
    slot: 'accessory',
    priceStars: 380,
    description: 'Aparece até nas mãos em Primeira Pessoa!',
  },

  // Efeito / Aura (5)
  {
    id: 'rastro-fichas',
    name: 'Rastro & Órbita de Fichas',
    slot: 'effect',
    priceStars: 450,
    description: 'Fichas giram em torno de você e deixam rastro ao andar.',
  },
  {
    id: 'aura-fogo',
    name: 'Aura Chamas do All-in',
    slot: 'effect',
    priceStars: 500,
    description: 'Brasas flamejantes subindo ao redor do personagem.',
  },
  {
    id: 'aura-cyber',
    name: 'Aura Anéis Holográficos',
    slot: 'effect',
    priceStars: 480,
    description: 'Dois anéis neon inclinados orbitando seu corpo.',
  },
  {
    id: 'aura-estrelas',
    name: 'Constelação Dourada',
    slot: 'effect',
    priceStars: 520,
    description: 'Estrelas douradas 3D flutuando ao redor do campeão.',
  },
  {
    id: 'aura-raio',
    name: 'Aura Descarga Elétrica',
    slot: 'effect',
    priceStars: 500,
    description: 'Raios ciano e ouro crepitando em alta voltagem.',
  },

  // Pet (6)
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
  {
    id: 'capivara-zen',
    name: 'Capivara Zen de Óculos',
    slot: 'pet',
    priceStars: 550,
    description: 'Nada abala essa capivara usando Juliete escura.',
  },
  {
    id: 'mini-foguete',
    name: 'Mini Foguete Parceiro',
    slot: 'pet',
    priceStars: 480,
    description: 'Flutua do seu lado com chama acesa pronto pra decolar.',
  },
  {
    id: 'pombo-vip',
    name: 'Pombo de Boteco VIP',
    slot: 'pet',
    priceStars: 420,
    description: 'Pombo reizinho de coroa vigiando suas fichas.',
  },
] as const;
