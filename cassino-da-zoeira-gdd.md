# Cassino da Zoeira: Documento de Design (GDD v0.6)

> Jogo social de cassino fictício para até 6 jogadores. Fichas virtuais, zero dinheiro de verdade, muita resenha.

---

## 1. Conceito

Um andar de cassino 3D estilizado onde até 6 amigos andam livremente, sentam nas mesas que quiserem, dão all-in quando bem entenderem e zoam uns aos outros com emotes e falas do Dono da Casa. Não é um tabuleiro com trilha fixa. É uma mesa de amigos bagunçada com cara de cassino de beira de estrada.

**Pilares do jogo**
1. **Liberdade:** ninguém é obrigado a seguir um caminho. Você escolhe mesa, aposta e momento.
2. **Resenha:** o jogo existe para gerar conversa, provocação e risada entre os jogadores.
3. **Partida que acaba:** nada de partida de 3 horas. O jogo é pensado para terminar com clímax.
4. **Fichas de mentira, zoeira de verdade:** a moeda não tem valor real e as piadas não dependem de dinheiro.

---

## 2. Loop Principal (Core Loop) e Ritmo da Partida

### 2.1 Camadas do Loop

- **Micro-loop (~20–30 segundos — o teste da diversão):**
  `Escolher mesa / aposta → Tomar decisão real (sair do foguete, pedir carta, blefar, chamar caçapa) → Feedback explosivo (Dono da Casa + emotes) → Resultado (fichas + alimentar Cofre) → Repetir ou trocar de mesa`
- **Meso-loop (~2–3 minutos — convergência social):**
  `Mesa Quente rotativa (2x Cofre) → Carta de Regra → Rodada de Cofre no Salão Central`
- **Macro-loop (15–20 minutos — partida fechada):**
  `Acumular maior Banca Final → Clímax do Cofre Final → Pódio e Troféus → Ganhar Pontos de Zoeira (⭐) para cosméticos permanentes`

### 2.2 Mecânica do Cofre Central e Mesa Quente

Para evitar que 6 amigos fiquem espalhados sem interagir ("grupo dividido"), o salão pulsa em ciclos:
- **Mesa Quente:** a cada 2 minutos, o Dono da Casa ilumina 1 mesa como *Mesa Quente* (alimenta o Cofre em 2x e paga bônus de resenha). Ninguém é obrigado a ir, mas o incentivo puxa o grupo naturalmente para o mesmo lugar.
- **Rodada de Cofre:** a cada ~2,5 minutos (ou quando o Cofre atinge a meta da rodada), um sino toca e todos são convidados ao **Salão Central** para um mini-evento rápido de 30 segundos (ex.: *Leilão às Cegas*, *Duelo de Carta Alta*, *Dado do Cofre* ou *Corrida do Botão*). Quem vence leva o Cofre da rodada (ou metade, acumulando o resto para o Clímax).

### 2.3 Ritmo em 3 Atos (Partida Padrão de 20 min)

1. **Ato 1 — Aquecimento (0 a 5 min):** vitórias rápidas, mesas normais, exploração do salão e primeiras provocações.
2. **Ato 2 — Caos (5 a 15 min):** entram Cartas de Regra, Mesa Quente, empréstimos entre jogadores, calotes e desafios no Bar (Sinuca).
3. **Ato 3 — Clímax / "Hora do All-in" (últimos 5 min):** o Cofre Final fica gordo o suficiente para virar o placar, os multiplicadores sobem e ninguém consegue ganhar apenas segurando vantagem.

---

## 3. Objetivo e condições de vitória

**Objetivo principal:** terminar a partida com a maior **Banca Final** (saldo líquido de Fichas da Partida, descontando eventuais créditos de renascimento).

**Formas de terminar a partida**
- **Partida padrão:** 20 minutos ou 8 rodadas de cofre, o que vier primeiro (configurável até 30 min).
- **Partida rápida (modo 12–15 min):** cofre cresce mais rápido e eventos acontecem com mais frequência.
- **Modo Sobrevivência (Último de pé):** variante opcional em que cada jogador tem direito a apenas **1 renascimento** de falência; quem zerar pela segunda vez vira "Espectador Zoeiro" (pode mandar emotes, votar em cartas de regra e fazer apostas simbólicas de torcida) até sobrar só um com banca positiva.

**Desempate:** duelo de blefe de 1 rodada entre os empatados, decidido por carta alta (ou 1 lance de Dado Mentiroso) e um emote de "vai ou não vai" obrigatório.

**Troféus de final de partida** (rendem **Pontos de Zoeira ⭐** para cosméticos e títulos, **nunca** bônus de fichas que distorçam o vencedor):
- "Rei/Rainha do All-in": mais all-ins vencedores.
- "Dono(a) do Tigrão": maior número de rodadas em slots.
- "Mão Pesada": maior perda no total (título cômico/cosmético, sem vantagem competitiva).
- "Caçador de Mesa": passou pela maior quantidade de mesas diferentes.
- "Rei/Rainha do Taco": mais vitórias na Sinuca do Bar.

---

## 4. Banca e economia de fichas

Para proteger o equilíbrio da partida e evitar *pay-to-win* entre veteranos e novatos, o jogo usa **duas moedas separadas**:
- **Fichas da Partida (🪙):** moeda temporária da sala. Todos começam toda partida iguais com **1.000 🪙**. Serve para apostar, pagar dívidas e comprar buffs daquela partida. Zera ao fim da partida.
- **Pontos de Zoeira (⭐):** moeda persistente de perfil, ganha ao terminar partidas e conquistar troféus. Serve **apenas** para comprar cosméticos permanentes na Loja.

**Regras da banca**
- **Banca mínima:** nenhuma aposta pode deixar o jogador abaixo de 0.
- **Falência não é eliminação (com Resgate entre Jogadores e sem exploit):** quem zera a banca vira **"Falido(a) Famoso(a)"** e abre uma **Janela de Resgate de 15s** na sala para outros jogadores fazerem propostas de salvação (como **pedir o triplo** ou **metade da banca pós-recuperação** — ver Seção 19.2). Se ninguém resgatar (ou o falido recusar as propostas abusivas), o sistema dá o **Renascimento automático de 300 🪙**, que entra como **débito de renascimento** na Banca Final — eliminando o exploit de quebrar de propósito com 50 fichas para lucrar 300.
- **Taxa de Retranca (anti-turtling):** para impedir que o líder pare de jogar e se esconda até o tempo acabar, quem ficar **2 rodadas seguidas sem apostar** em nenhuma mesa (nem em duelo valendo fichas na Sinuca do Bar) paga **5% da banca** direto para o Cofre Central, enquanto o Dono da Casa anuncia na sala que o jogador "estacionou o ônibus".
- **Empréstimo do Dono da Casa (Agiota Oficial):** regra única — disponível 1 vez por partida para quem estiver abaixo de 200 🪙. Empresta **500 🪙** com **taxa fixa de 30%** (devolve 650 🪙 em prazo curto de 3 rodadas de cofre). Os 150 🪙 de taxa são retirados da economia (*sink*).
- **Cofre central:** parte de cada perda nas mesas (ex.: 15%) e as Taxas de Retranca vão para o Cofre.
- **Sem troca real:** fichas nunca são compradas, vendidas ou convertidas em dinheiro real. Transferências entre jogadores existem apenas dentro da partida via **Empréstimos** (Seção 19) ou **Side Bets**.

**Side bets (apostas sobre coisas do jogo ou da vida dos jogadores)**
- Apostas do tipo "aposto que você não dá all-in essa rodada" ou "aposto 100 🪙 que você erra essa bola na sinuca" usam Fichas da Partida e são acordadas dentro da sala.
- Não podem envolver dinheiro real, prendas com risco físico ou exposição de dados pessoais.
- Qualquer jogador pode recusar um side bet sem penalidade, e a recusa vira emote de zoeira.

---

## 5. Anti-tédio (para ninguém morgar)

Este é o ponto mais importante do design. Os riscos de tédio são: espera longa, eliminação cedo, grupo dividido, líder retrancado e mesa sem graça.

| Risco | Solução |
|---|---|
| Espera longa na vez | Timer de 20s por ação, com "tempo esgotado" virando piada do Dono da Casa |
| Ficar fora cedo | Falência vira "Renascimento" com 300 🪙 (com débito na Banca Final para evitar exploit) |
| Grupo espalhado nas mesas | **Mesa Quente** rotativa e **Rodadas de Cofre** no Salão Central puxam todos juntos |
| Líder parar de jogar | **Taxa de Retranca** (5% pro Cofre) + **Cofre Final** capaz de virar o jogo |
| Jogo previsível | Eventos aleatórios a cada 2–3 minutos (ex.: "o Tigrão fugiu", "o foguete deu ré") |
| Mesa parada | Mesas rotacionam bônus, o cofre atrai gente e a Carta de Regra muda a mesa no meio |
| Só um ganha sempre | Renascimento + empréstimos + eventos de tomada de cofre equilibram |
| Esperar a vez dos outros | Ações simultâneas nas mesas (ex.: roleta e foguete aceitam apostas de todos ao mesmo tempo) |
| Interrupção injusta | Alerta de all-in em outra mesa aparece como banner para quem está em ação de timing (Foguete/Sinuca), sem roubar a câmera |
| Quem entrou depois fica pra trás | Entrada no meio da partida com banca igual à do último colocado (mínimo 500 🪙) |
| Sair sem querer no meio | Reconexão automática por 2 minutos e banca preservada |
| Partida arrastada | Ritmo em 3 atos, modo rápido (12–15 min) e Clímax automático nos últimos 5 min |

**Cartas de regra:** a cada X rodadas, alguém tira uma carta que cria uma regra temporária (ex: "roleta só vale ímpar", "blackjack com 3 cartas no mínimo", "slots sem bônus por 1 rodada"). Todos votam se aceitam ou se é "regra de fora de hora" e ela fica cancelada.

**Dono da Casa com humor:** ele tem um medidor de paciência que sobe ou desce conforme a mesa faz besteira. Quando está muito bravo, ele solta eventos. Quando está animado, o cofre cresce mais.

---

## 6. Catálogo de 20 Jogos e Rotação de Salão

Todas as mesas usam nomes e estética **paródicas**, sem marcas registradas de jogos reais. A zoeira aponta para os jogos da vida real, mas o conteúdo é original.

**Regra de ouro das mesas:** nenhuma mesa pode ser **somente sorte sem decisão**. Cada uma precisa ter pelo menos uma escolha real do jogador (risco, blefe, timing ou mira), para a zoeira não virar só clique.

**Cardápio da Noite (Rotação de Salão):** para evitar que 20 mesas espalhem uma sala de 6 amigos, cada partida abre **5 a 6 mesas ativas** sorteadas do catálogo de 20 (ou por modo temático escolhido pelo host: *Noite do Boteco*, *Noite do Caos*, *Noite do Blefe*, *Clássico*). Assim o salão fica sempre cheio e cada partida tem cara nova.

### 6.1 Ala das Roletas (4 jogos)

| # | Jogo | Status | Tema | Volatilidade | Decisão Real / Resenha |
|---|---|---|---|---|---|
| 1 | **Roleta da Sorte Torta** | `[MVP]` | Cassino cafona clássico | Baixa → Alta | Cor/número ou aposta **"no escuro"** com multiplicador maior. Piada: *"a bolinha parou no zero, mas o zero era do vizinho"*. |
| 2 | **Roleta do Caos** | `[Pós-MVP]` | Programa de TV duvidoso | **Extrema** | Pagar pequena taxa para **banir ou proteger 1 setor** antes do giro (*Dono Confisca*, *Imposto do Líder*, *4x/8x*, *Dobra ou Nada*). |
| 3 | **Zodíaco de Boteco** | `[Pós-MVP]` | 12 signos zoeiros (*Touro do Calote*, *Peixes do All-in*) | Média-Alta | Signo com menos gente apostando paga multiplicador maior — incentiva ler a mesa e ir contra a maioria. |
| 4 | **Roda da Vergonha** | `[Pós-MVP]` | Roda da Fortuna de domingo | Média | Após cair num prêmio, escolher **Levar** ou **Girar o Pino Dourado** (dobra tudo ou cai na Perda Total + Chapéu de Palhaço). |

### 6.2 Ala dos Dados & Corridas de Boteco (4 jogos)

| # | Jogo | Status | Tema | Volatilidade | Decisão Real / Resenha |
|---|---|---|---|---|---|
| 5 | **Dado Zoeiro** | `[Pós-MVP]` | Balcão relâmpago | **Baixa** | Par/ímpar ou maior/menor + opção de pagar por **1 re-roll**. |
| 6 | **Dados de Calçada** | `[Pós-MVP]` | Craps de esquina | Média | Um jogador é o **Atirador**; os outros apostam **A Favor** ou **Contra (Secando)** e podem clicar em **"Dobrar a Seca"** no meio da jogada. |
| 7 | **Dado Mentiroso (Perudo)** | `[Pós-MVP]` | Copo de couro e blefe | Média-Alta *(PvP)* | 3 dados ocultos por jogador; turnos de 10s para subir o lance total da mesa ou gritar **"É MENTIRA!"**. |
| 8 | **Corrida dos Caramelos** | `[Pós-MVP]` | Hipódromo de vira-latas (*Fumaça*, *Biscoito*, *Turbo*) | Média-Alta | Escolher o corredor e gastar fichas no meio da corrida pra jogar **1 Petisco** (boost) ou **Poça d'Água** no rival. |

### 6.3 Ala das Cartas & Blefe (4 jogos)

| # | Jogo | Status | Tema | Volatilidade | Decisão Real / Resenha |
|---|---|---|---|---|---|
| 9 | **Blackjack do Dono** | `[MVP]` | Mesa 21 com dealer falante | Baixa-Média | Pedir, parar, dobrar ou dividir. Bordão: *"21 é quase 22"*. Estourar dá "Reset de Dignidade" cosmético. |
| 10 | **Truco Relâmpago** | `[Pós-MVP]` | Mesa de plástico de bar | **Alta** *(PvP)* | 1 carta oculta por jogador; qualquer um pode gritar **"TRUCO / DOBRA!"** pra forçar os outros a pagar ou correr. |
| 11 | **Pôquer de Galpão (3 Cartas)** | `[Pós-MVP]` | Velho Oeste de papelão | **Alta** *(PvP)* | Versão turbo de 40s (sem enrolação): apostar no pré-flop ou correr rápido. |
| 12 | **Passa a Bomba (Carta Maldita)** | `[Pós-MVP]` | Mico explosivo | Média-Alta *(PvP)* | Comprar cartas para subir o pote sem puxar a *Carta do Dono* (explode); dá para pagar fichas para **empurrar a compra pro próximo**. |

### 6.4 Ala do Crash, Risco & Timing (4 jogos)

| # | Jogo | Status | Tema | Volatilidade | Decisão Real / Resenha |
|---|---|---|---|---|---|
| 13 | **Foguete (Crash)** | `[MVP]` | Foguete de sucata espacial | **Alta / Extrema** | Timing exato de sair antes da explosão (*"tava quase, bro"*). |
| 14 | **Campo Minado (Mines)** | `[Pós-MVP]` | Grade de bombas cartunescas | **Configurável** (Baixa → Extrema) | Escolher quantas bombas entram no grid (3 a 20) e quando sacar (*"só mais uma casa"*). |
| 15 | **Plinko da Gambiarra** | `[Pós-MVP]` | Parede de cano PVC, prego e neon | **Configurável** (Baixa / Média / Insana) | Escolher o risco da parede e o ponto de soltura da bolinha (com vento/ímã variando por rodada). |
| 16 | **Torre de Engradado ("Vai Cair!")** | `[Pós-MVP]` | Empilhar caixas de bebida até o teto | **Alta** | A cada andar, escolher 1 de 3 engradados (2 firmes, 1 podre); sacar ou subir pelo multiplicador exponencial. |

### 6.5 Ala dos Slots, Bar & Habilidade (4 jogos)

| # | Jogo | Status | Tema | Volatilidade | Decisão Real / Resenha |
|---|---|---|---|---|---|
| 17 | **Tigrão Sortudo** | `[Pós-MVP]` | Paródia escancarada de slot | **Alta** | Após o giro, **travar 1 rolo** para re-spin pago ou arriscar o ganho no *"Dobra ou Zera"*. Bônus dá a coroa *"Dono(a) do Tigrão"*. |
| 18 | **Bichão 3000 (Slot do Bicho)** | `[Pós-MVP]` | Máquina retrô (Capivara, Pombo, Caramelo, Jacaré) | **Extrema** *(Jackpot)* | Escolher 1 bicho principal (15x) e 1 "bicho seguro" (devolve 50% se aparecer). |
| 19 | **Sinuca de Boteco (8-Ball Relâmpago)** | `[Pós-MVP]` | Mesa verde rasgada no Bar | Média *(Habilidade + PvP)* | 3 bolas por jogador + Bola 8 (~60–90s); mira, força, efeito e **"Chamar Caçapa"** (bônus se acertar, taxa e zoeira se furar). Plateia faz *side bets* e serve de arena de **Acerto de Contas** de caloteiros. |
| 20 | **Dardo no Dono** | `[Pós-MVP]` | Alvo giratório no fundo do Bar com a cara do Dono | Baixa-Média *(Habilidade)* | Timing de arremesso: borda paga seguro (1,5x), centro paga 5x, errar tudo quebra o espelho do bar (multa pro Cofre). |

---

## 7. Identidade Visual, Mapa e 3D

### 7.1 Direção de Arte — "Las Vegas de Beira de Estrada + Boteco Neon"

A identidade visual mistura o **glamour cafona de cassino retrô** (letreiros piscando com uma letra falhando, tapete vinho estampado brega, moldura dourada descascada) com a **estética de boteco brasileiro raiz** (cadeira/mesa de plástico estilizada, giz azul de sinuca, copo americano de vidro, luminoso de bebida fictícia, azulejo geométrico). O tom é colorido, exagerado e cômico — nunca sério ou com cara de casa de apostas real.

### 7.2 Paleta de Cores Oficial

| Papel | Nome | Hex | Uso principal |
|---|---|---|---|
| Fundo / Salão | Roxo Meia-Noite | `#140B24` | Paredes, sombras, fundo de modais e contraste pros neons |
| Chão / Clima | Vinho Tapete | `#3B0D24` | Carpete estampado do salão e cortinas do palco |
| Neon Primário | Magenta Choque | `#FF2E88` | All-in, botões de ação quente, placas principais |
| Neon Secundário | Ciano Boteco | `#00F0FF` | Buffs, destaques de UI, linhas de mira da Sinuca |
| Ouro / Moeda | Ouro Cafona | `#FFD13B` | Fichas (🪙), Cofre Central, Mesa Quente e troféus |
| Alerta / Risco | Vermelho Sirene | `#FF3B30` | Calote, bombas (Mines), explosão do Foguete |
| Feltro / Vitória | Verde Feltro | `#16A34A` / `#22C55E` | Pano das mesas de cartas/sinuca e ganhos |
| Texto / Letreiro | Creme Letreiro | `#FFF8E7` | Tipografia principal (mais quente e legível que branco puro) |

### 7.3 Tipografia (HUD + Letreiros 3D)

- **Títulos, Placas e Gritos (*ALL-IN!*, *CALOTEIRO!*):** fonte display gorda, inclinada e de alto impacto (ex.: **Bungee**, **Archivo Black** ou **Rubik Mono One**) com contorno escuro e sombra deslocada estilo letreiro de arcade.
- **Números, Banca e Multiplicadores:** fonte monoespaçada/tabular pesada (ex.: **JetBrains Mono ExtraBold** ou **Space Mono Bold**) para evitar que os números "pulem" lateralmente durante o Foguete ou a contagem do Cofre.
- **Interface, Falas do Dono da Casa e Emotes:** sans-serif geométrica limpa e legível em tela pequena (ex.: **Plus Jakarta Sans** ou **Nunito Bold**).

### 7.4 Estética 3D, Iluminação e HUD

- **3D Low-Poly com Personalidade:** modelos simples (300–600 triângulos nos avatares) usando **iluminação estilizada (toon/cel-shading leve ou *rim light* neon)** para os bonecos, dados, fichas e mesas saltarem do fundo roxo escuro sem pesar no navegador.
- **Iluminação em 3 Camadas:** luz ambiente roxa suave + *spotlights* quentes em cada mesa (pilar dourado na *Mesa Quente*, sirene vermelha na *Bronca de Calote*) + brilho emissivo (*bloom* moderado) apenas nos neons, fichas e letreiros.
- **HUD "Adesivo de Boteco + Placa de Cassino":** bordas grossas, cantos arredondados, sombras duras deslocadas (*hard drop-shadow*) e ícones grandes.
  - **Topo:** relógio da partida, indicador do Ato atual (1/2/3) e valor ao vivo do **Cofre Central**.
  - **Base:** sua Banca (`🪙`), roda de Emotes e slots de Buffs ativos.
  - **Centro:** sempre limpo para as mesas, animações e provocações.

### 7.5 Assinatura Visual dos Momentos-Chave

- **All-in:** bordas da tela pulsam em Magenta (`#FF2E88`), banner inclinado estilo jogo de luta, tela treme e o Dono da Casa grita *"ALL-IN!"*. Quem está livre ou na mesma mesa foca a câmera no lance; quem está em ação de timing (Foguete, Sinuca ou Dardo) recebe apenas banner lateral e som para não ser prejudicado.
- **Bronca de Calote:** holofote vermelho piscando no caloteiro, bola de ferro neon no pé e carimbo animado **"CALOTEIRO"** batendo na tela.
- **Mesa Quente:** pilar de luz dourada (`#FFD13B`) e letreiro giratório *"2X COFRE"* acima da mesa.
- **Vitória grande:** confete geométrico low-poly, letreiro piscando, som curto de caça-níquel.
- **Derrota / Bomba / Furo na Sinuca:** avatar encolhe com *"tá bom, eu sei"*, explosão cartunesca de fumaça colorida (Mines) ou som de taco raspando no giz com risada do Dono da Casa.

### 7.6 Estrutura do Mapa 3D

- **Salão central:** o Cofre gigante, com um Dono da Casa animado no palco (onde acontecem as Rodadas de Cofre).
- **Mesas em volta (Cardápio da Noite):** 5 a 6 "pods" 3D ativos com cadeiras e placas neon exclusivas de cada jogo. Ao sentar, a câmera foca na mesa.
- **Bar & Sinuca:** balcão com bebidas fictícias, área de resenha, **Mesa de Sinuca de Boteco** (iluminação verde baixa e espaço de plateia) e o alvo de **Dardo no Dono** na parede do fundo.
- **Loja de Customização:** espelho iluminado estilo camarim para trocar o visual do avatar e gastar Pontos de Zoeira (⭐).
- **Saída e entrada:** porta de vidro com letreiro piscando onde novos jogadores entram no meio da partida.
- **Corredores:** caminhos com pôsteres paródicos, eventos aleatórios e placas de zoeira.

**Câmera:** orbital, com zoom. Ao entrar numa mesa ou na Sinuca, troca para uma visão dedicada.

**Otimização**
- Modelos baixos, texturas pequenas, atlas de UI.
- Luz baked nas paredes e luz dinâmica só nas mesas.
- Versão de celular com câmera fixa e menos partículas.

**Motor sugerido:** Three.js (web, roda no navegador do celular) ou Unity / Godot (app nativo). Para MVP e para rodar no celular de todo mundo, **Three.js ou Godot Web** são as melhores opções.

---

## 8. Avatares e customização

**Personalização Base (grátis no lobby para todos)**
- **Corpo base:** 3 formatos (pequeno, médio, grande, sem julgamento) + seleção livre de **cor da cápsula** (roda de cores + 6 cores neon rápidas).
- **Acabamentos de material** *(desbloqueáveis por ⭐)*: Fosco Padrão *(grátis)*, Neon Brilhante, Ouro Cafona Metálico, Degradê Pôr-do-Sol e Estampa de Azulejo de Boteco.
- **Olhos (7 estilos em textura simples):**
  1. *Pontinho Clássico* (padrão minimalista)
  2. *Desconfiado* (pálpebra meia-altura, cara de leitura de blefe)
  3. *All-in / Arregalado* (esbugalhado de desespero)
  4. *Cifrão (`$$`)* (pisca dourado ao vencer uma aposta)
  5. *Estrelinha* (iludido que vai virar o jogo)
  6. *Quebrado (`X X`)* (clássico de quem já faliu várias vezes)
  7. *Piscadinha Malandra* (um olho fechado, um aberto)
- **Bocas e detalhes:** sorrisão largo, boca reta de pôquer, boca aberta gritando, palito de dente no canto da boca, língua de fora.
- **Slots de cosméticos:** Chapéu/Cabeça, Rosto/Óculos, Roupa/Tronco, Acessório/Taco, Rastro e Pet de companhia (catálogo de 20 itens na Seção 16.1).

**Títulos de avatar** (aparecem embaixo do nome, mudam com as ações):
- "Falido(a) Famoso(a)" após falência.
- "Caloteiro(a) Oficial" após calote em empréstimo.
- "Fanático(a) do All-in" após 5 all-ins seguidos.
- "Mão Fria" após 3 perdas seguidas.
- "Caçador(a) de Cofre" após vencer 2 eventos de cofre.

**Desbloqueio de cosméticos**
- Por **Pontos de Zoeira (⭐)** ganhos ao concluir partidas e conquistar troféus.
- Por marcos de partidas jogadas (ex.: 10 partidas = chapéu bobo).
- **Nada de cosmético por dinheiro real** na versão inicial. Cosméticos nunca dão vantagem nas apostas.

---

## 9. Emotes e comunicação

**Roda de emotes:** 8 slots por jogador, ativados com um toque. Cooldown de 5 segundos para evitar spam.

**Categorias de emote**
- **Provocação:** "tô de olho", "é mentira?", "cadê o dinheiro?".
- **Celebração:** dança, confete, "vai que é tua".
- **Derrota:** "quebrei", "fui de base", "tá bom, eu sei".
- **Reação:** surpresa, risada, "ai meu Deus", "alguém pode me explicar?".
- **Dono da Casa:** comandos para ele falar (ex: "fala uma piada", "fala uma verdade").

**Chat de texto:** opcional, com filtro de palavrões e de ataques pessoais. Emotes são o principal meio de zoeira.

**Regra de ouro:** provocação sim, humilhação de identidade não. Zoeira é com a derrota e a sorte, nunca com a aparência, raça, gênero, orientação, corpo ou vida pessoal.

---

## 10. Dono da Casa (mascote)

- Personagem 3D com cara de apresentador de cassino caricato, sorriso largo e fala exagerada.
- Bordões rotativos por mesa e por situação (vitória, derrota, all-in, empate).
- Tem "humor" que muda conforme a partida: bravo, animado, cansado, zoeiro.
- Cada grupo pode votar para ele trocar de bordão, mudar de humor ou tomar um "café" que muda a energia da partida.

---

## 11. Social e segurança

- **Votação de remoção:** se alguém estiver atrapalhando, a mesa pode votar para mutar ou remover o jogador da partida.
- **Mute individual:** qualquer jogador pode silenciar emotes e chat de outro.
- **Salas privadas:** partidas com código e convite, sem entrada aleatória.
- **Moderação:** filtro de texto e denúncia com registro.
- **Lei da zoeira:** lista de temas proibidos (identidade, aparência, violência, dinheiro real, dados pessoais).

---

## 12. Responsabilidade (fichas, não dinheiro)

Como o jogo tem cara de cassino, algumas regras são essenciais:

- **Fichas fictícias:** nunca podem ser trocadas por dinheiro ou por itens de valor real.
- **Sem compra de fichas:** a banca não pode ser comprada. Se houver monetização no futuro, é só em cosmético, sem relação com fichas.
- **Sem pressão de aposta:** o jogo não diz "vai ou não vai?" com contagem regressiva fazendo o jogador apostar mais do que quer. O timer de 20s é só para ritmo, e o all-in é sempre opção, nunca obrigação.
- **Sem "ganho fácil" como mensagem:** as piadas sobre slots e crash não dizem que é fácil ganhar. A mensagem do jogo é que a sorte é sempre aleatória.
- **Sem recompensa competitiva por perder:** nenhum mecanismo dá fichas ou vantagem na partida por perder propositalmente (títulos cômicos como "Mão Pesada" são apenas cosméticos).
- **Aviso visível:** na tela inicial e nas configurações: "Jogo fictício, fichas sem valor real. Brincadeira entre amigos."
- **Limite opcional:** cada jogador pode definir um tempo máximo de jogo por dia e receber um aviso quando chegar perto.
- **Sem interface de "apostar mais":** nada de botão de "dobrar" aparecendo em destaque quando a banca está baixa.

---

## 13. Escopo do MVP

**Regra de produção:** validar a diversão do **micro-loop de 30 segundos** (aposta + decisão + feedback + zoeira + 1 rodada de cofre) com amigos antes de expandir para sistemas secundários.

**Dentro do MVP**
- Mapa 3D com salão central (Cofre), 3 mesas (Roleta da Sorte Torta, Blackjack do Dono, Foguete) e corredor.
- Até 6 jogadores em sala privada por código.
- Banca inicial (1.000 🪙), falência com reinício (com débito na Banca Final), Taxa de Retranca e Agiota Oficial (Dono da Casa).
- Mesa Quente rotativa e Rodadas de Cofre simples.
- Avatar modular básico (corpo, cabelo, roupa, 1 acessório).
- Roda de emotes com 8 slots.
- Partida padrão (20 min ou 8 rodadas de cofre) com ritmo em 3 atos.
- Cartas de regra e votação simples.

**Fora do MVP (próximas versões)**
- Minigame de Sinuca de Boteco no Bar.
- Roletas temáticas (Roleta do Caos, Zodíaco de Boteco).
- Jogos de dados (Dados de Calçada, Dado Mentiroso, Dado Zoeiro) e Truco Relâmpago.
- Slots (Tigrão com trava de rolo) e Campo Minado.
- Empréstimos entre jogadores, Loja de cosméticos (⭐) e Buffs de partida.
- Pets, títulos completos, modo Sobrevivência e chat de texto com filtro.

---

## 14. Roadmap sugerido

1. **Semana 1-2:** protótipo do loop de 30s em Three.js — 1 sala, 1 mesa (Roleta), banca e feedback de all-in.
2. **Semana 3-4:** emotes, avatar básico, sala de 6 jogadores e primeira Rodada de Cofre (playtest com amigos).
3. **Semana 5-6:** Blackjack, Foguete, Mesa Quente, Cartas de Regra e ritmo em 3 atos.
4. **Semana 7-8:** falência balanceada, Taxa de Retranca, Agiota Oficial e tela de pódio/troféus.
5. **Semana 9+:** Sinuca no Bar, jogos de dados, roletas temáticas, empréstimos P2P e Loja/Buffs.

---

## 15. Questões em aberto

- O tempo padrão de 20 minutos (8 rodadas de cofre) está ideal ou prefere 15?
- Quer que o Dono da Casa tenha voz (TTS) ou só texto?
- Vai ser app nativo ou web (navegador)?
- Qual jogo pós-MVP entra primeiro após a validação: **Sinuca no Bar** ou **Dado Mentiroso**?
- Quantas falas o Dono da Casa precisa no início? (sugestão: 50 por situação principal)

---

## 16. Loja, buffs e economia interna

**Princípio:** duas economias separadas. **Cosméticos permanentes** são comprados com **Pontos de Zoeira (⭐)** ganhos no fim das partidas. **Buffs temporários** são comprados com **Fichas da Partida (🪙)** durante o jogo, funcionando como decisão estratégica de risco (gastar placar atual para ganhar vantagem tática). Não existe compra com dinheiro real.

### 16.1 Catálogo de 20 Cosméticos Permanentes (preço em Pontos de Zoeira ⭐, sem sorteio)

| # | Item | Categoria | Preço (⭐) | Observação / Zoeira |
|---|---|---|---|---|
| 1 | **Boné de Aba Torta** | Cabeça | 150 | Clássico da resenha, cor acompanha o boneco |
| 2 | **Bandana Ninja de Boteco** | Cabeça | 200 | Duas pontinhas que balançam ao andar |
| 3 | **Chapéu de Balde (Bucket Hat Neon)** | Cabeça | 250 | Vibe festival de beira de estrada |
| 4 | **Cartola de Mágico Duvidoso** | Cabeça | 300 | Roxo escuro com faixa dourada |
| 5 | **Coroa de Papelão Dourado** | Cabeça | 400 | Papelão pintado com tinta spray ouro |
| 6 | **Bigode de Agiota Clássico** | Rosto | 150 | Bigodão grosso que treme nos emotes |
| 7 | **Óculos Juliete Neon** | Rosto | 200 | Lente espelhada magenta/ciano |
| 8 | **Óculos Pixelado ("Turn Down")** | Rosto | 250 | Clássico pós-all-in vencedor |
| 9 | **Monóculo de Milionário Falso** | Rosto | 300 | Cai do olho toda vez que perde uma mão |
| 10 | **Camisa Florida de Domingo** | Roupa | 200 | Estampa tropical brega de férias |
| 11 | **Regata "Banca FC #10"** | Roupa | 200 | Camisa de time fictício, vibe bar de esquina |
| 12 | **Camisa Legging** | Roupa | 250 | Piada interna, cor e estampa fixas |
| 13 | **Paletó do Dono (Versão Pirata)** | Roupa | 350 | Terno magenta com gravata borboleta torta |
| 14 | **Colar de Dado Gigante** | Acessório | 250 | Correntão dourado com um dado pendurado |
| 15 | **Relógio de Ouro Falso** | Acessório | 300 | Grande demais pro braço, solta brilho *bling* |
| 16 | **Taco de Sinuca Neon** | Acessório | 300 | Fica nas costas no salão e aparece na Sinuca do Bar |
| 17 | **Rastro de Fichas Voando** | Efeito | 450 | Partículas leves de moedinhas ao andar |
| 18 | **Tigrinho de Pelúcia Torto** | Pet | 400 | Paródia low-poly, dá pulinho quando você ganha |
| 19 | **Vira-Lata Caramelo Low-Poly** | Pet | 450 | Abana o rabo e late quando alguém grita *ALL-IN!* |
| 20 | **Dado Falante de Perninhas** | Pet | 500 | Rola atrás de você e cai no lado `1` quando você perde |

### 16.2 Buffs da partida (comprados com Fichas da Partida 🪙, uso limitado)

| Buff | Efeito | Preço (🪙) | Limite |
|---|---|---|---|
| Espiada | Vê a próxima carta do baralho (só informação) | 300 | 1 por partida |
| Pé no freio | Sai do foguete com 0,1x a mais de multiplicador | 400 | 1 por partida |
| Dica do campo | Mostra 1 casa segura no Campo Minado | 350 | 1 por partida |
| Giz Mágico | Mostra linha de trajetória estendida em 1 tacada da Sinuca | 250 | 1 por partida |
| Cofre de bolso | Guarda 10% da sua perda para a próxima rodada | 500 | 1 por partida |

**Regras de balanceamento**
- Máximo de **2 buffs ativos** por jogador ao mesmo tempo.
- Máximo de **1 compra de buff por rodada**, para ninguém comprar a vitória no fim.
- Nenhum buff altera a probabilidade real de um resultado, o RNG é sempre do servidor.
- Buffs de informação (Espiada, Dica) não podem ser usados para zerar a incerteza. A dica mostra uma casa, não a última.

### 16.3 Itens de zoeira sem vantagem (cosméticos negativos)

- **Patrocínio Suspeito:** ganha 50 🪙 na hora, mas o Dono da Casa te denuncia em público e a mesa pode votar para tirar 10% da sua banca. Não é buff de divulgação, é um item que zoa quem tenta isso.
- **Chapéu de falido:** aparece automaticamente em quem está abaixo de 100 🪙. Sem efeito, só humilhação visual.

### 16.4 Sinks e fontes

- **Fontes de 🪙 (na partida):** banca inicial (1.000), vitórias em mesa/sinuca e eventos do Cofre Central.
- **Sinks de 🪙 (na partida):** compra de buffs, taxa fixa de 30% do Agiota Oficial (Dono da Casa) e Taxa de Retranca (que alimenta o Cofre).
- **Fontes de ⭐ (meta-progressão):** conclusão de partidas, pódio, troféus e bônus diário pequeno (até 100 ⭐).

---

## 17. Arquitetura técnica e Multiplayer Online

**Visão geral:** cliente web (Three.js no navegador desktop/mobile) + servidor autoritativo em Node.js/TypeScript. O cliente só renderiza e envia intenções; quem decide resultado, RNG, física de tacada, saldo e compra é **sempre o servidor**.

```
[Cliente: Navegador (Three.js + HUD HTML/CSS)]
  Envia intenções: mover, apostar, sair do foguete, tacada, emote
  Recebe estado autoritativo + interpolação suave
          |
          |  WebSocket (Socket.IO)
          v
[Servidor Autoritativo: Node.js + TypeScript (Render / Fly.io)]
  - RoomManager: salas privadas por código de 5 letras (até 6 jogadores)
  - MatchLoop: relógio dos 3 Atos, Mesa Quente, Rodadas de Cofre, Taxa de Retranca
  - GameEngines: módulos isolados por jogo (roleta, blackjack, foguete, sinuca...)
  - EconomyLedger: função única para alterar banca, empréstimos e cofre
          |
          v
[Banco: PostgreSQL]
  - Perfis (opcional — convidado entra sem cadastro)
  - Pontos de Zoeira (⭐) e Inventário de Cosméticos
  - Histórico de partidas e auditoria de ledger
```

### 17.1 Como funciona o Online na prática

1. **Entrada sem atrito (Zero cadastro obrigatório):**
   - O host clica em **"Criar Sala"**, escolhe o *Cardápio da Noite* e a duração (15 ou 20 min) e recebe um link pronto (`/?sala=ZOEIR`).
   - Os amigos clicam no link, escolhem nome + olhos/cor do boneco (salvos no `localStorage`) e entram direto na sala em menos de 5 segundos. Login só é necessário para sincronizar Pontos de Zoeira (`⭐`) entre dispositivos.
2. **3 Canais de Sincronização (para rodar liso mesmo no 4G):**
   - **Movimento no Salão (15–20 Hz):** o cliente envia `{ x, z, rotY, anim }` apenas quando o boneco se move; o servidor repassa para a sala e os clientes aplicam **interpolação linear (`lerp`)** para o movimento parecer 60 FPS sem consumir banda.
   - **Mesas & Apostas (Baseado em Eventos):** cliente manda intenção (`bet:place`, `blackjack:hit`, `dice:call_bluff`). Servidor valida saldo, calcula RNG e devolve `table:state` sincronizado pra todos na sala.
   - **Eventos Globais (Broadcast):** `vault:round_start` (chama todos ao Salão Central), `player:allin` (banner/câmera), `rescue:open` (janela de 15s do falido) e `emote:play`.
3. **Sincronização de Jogos de Timing e Física:**
   - **Foguete (Crash):** servidor sorteia o multiplicador de explosão antes da decolagem e envia `startedAt`. O cliente anima a subida localmente a 60 FPS; ao clicar "Sair", o servidor valida o timestamp com margem justa de latência (~80ms).
   - **Sinuca de Boteco:** no turno, o jogador envia apenas o **vetor da tacada** (`{ angle, power, spin, calledPocket }`). O servidor roda uma simulação física 2D leve (ex.: círculos 2D determinísticos / *matter-js*), calcula onde cada bola para e transmite os dados da tacada para todos assistirem a mesma jogada sincronizada.
4. **Reconexão à prova de F5:**
   - Ao entrar na sala, o servidor gera um `sessionToken` guardado no `sessionStorage`. Se o jogador atualizar a página ou perder sinal, reconecta automaticamente no mesmo boneco, com mesma banca, dívidas e cadeira (janela de 2 minutos).

### 17.2 Estrutura de Projeto (Monorepo TypeScript)

```
cassino-da-zoeira/
├── shared/          # Tipos compartilhados (RoomState, AvatarConfig, catálogo de jogos/cosméticos)
├── server/          # Node.js + Express + Socket.IO + módulos em server/games/*.ts
└── client/          # Vite + Three.js (cena 3D, avatares low-poly) + HUD em HTML/CSS
```

- **Vantagem do `shared/`:** os tipos de eventos WebSocket, paleta de cores, catálogo de cosméticos e regras básicas ficam num lugar só — evitando bug de dessincronização entre cliente e servidor.
- **Hospedagem:** Render ou Fly.io (Web Service para back/front + Postgres gerenciado). No plano gratuito do Render o servidor "dorme" após inatividade; para jogar com amigos sem espera inicial, usar plano pago básico ou Fly.io.

**Escopo do MVP técnico:** monorepo rodando online com 1 sala privada por código, movimento sincronizado de até 6 bonecos, 1 mesa (Roleta da Sorte Torta), banca + ledger, botão de All-in e Emotes. Depois plugam-se Blackjack, Foguete, Cofre e os demais jogos como módulos em `server/games/`.

---

## 18. Visual dos jogadores

**Estilo:** bonequinhos simples, tipo "figura de palito com volume", low-poly, sem detalhe de rosto realista. A personalidade vem das cores, dos acessórios e dos emotes.

**Estrutura do boneco (modelo base)**
- Corpo: cápsula (tronco) de cor do jogador.
- Cabeça: esfera do mesmo tom, com dois olhos pretos simples e uma boca que muda com a expressão.
- Braços e pernas: cilindros finos, com mãos e pés em esferas pequenas.
- Altura: cerca de 1,6 unidade, para caber bem na mesa e na câmera orbital.
- Tamanho de polígonos: entre 300 e 600 triângulos por boneco, para rodar bem com 6 pessoas na tela.

**Personalização visual (fácil de implementar)**
- **Cor:** 6 cores de base (uma por jogador no início), com variações de tom para cabelo e roupa.
- **Acessórios como malhas separadas:** bigode (duas pequenas formas no rosto), bandana (faixa em volta da cabeça), camisa legging (troca a cor do tronco com estampa simples), óculos (dois aros finos), boné (aba fina), colar de dado (cubo pequeno no pescoço).
- **Pet:** um cubo ou esfera pequena que segue o jogador.

**Animações (mínimo)**
- Idle: respiração (leve variação de altura), 2 quadros.
- Andar: balanço de braços e pernas, 4 quadros.
- Emotes: 4 a 6 poses simples (braços para cima, mão na cabeça, dedo apontando, derrubar a cabeça, dançar curto).
- Derrota: o boneco cai de costas ou encolhe, 1 segundo.
- Vitória: pulo curto e braços para cima.

**Identidade na mesa**
- Nome flutuando em cima de cada boneco, com o título (ex: "Falido(a) Famoso(a)") logo abaixo.
- Cor da cápsula sempre visível, para diferenciar 6 jogadores sem precisar ler o nome.
- Quando está com buff ativo, um pequeno brilho ou ícone aparece do lado.

**Dica de produção:** para o protótipo, o boneco pode ser feito com formas primitivas do Three.js (cápsula, esfera, cubo). Depois, se quiser, dá pra trocar por um modelo exportado de Blender sem mudar a lógica.

---

## 19. Empréstimos entre jogadores

**Objetivo:** dar drama e alianças. Quem quebra pode pedir ajuda a outro jogador, e a negociação vira parte da zoeira.

### 19.1 Empréstimo comum (como pedir e aceitar)

- **Quem pode pedir:** jogador com banca abaixo de 200 🪙.
- **Quem pode emprestar:** qualquer outro jogador da sala, com banca de pelo menos 500 🪙.
- **Valor máximo:** 50% da banca do credor no momento do empréstimo.
- **Prazo:** até o fim da partida ou em 4 rodadas de cofre, o que vier primeiro. O credor escolhe.
- **Juros:** faixa fixa de 10% a 30%, definida pelo credor. O jogo mostra uma sugestão com piada (*"juros de amigo"*, *"juros de cunhado"*).
- **Confirmação:** o contrato aparece para os dois e só vale quando ambos confirmam. Cada movimento vai para o ledger.

### 19.2 Resgate de Falido ("Pacto do Agiota Amigo")

Quando um jogador **zera a banca (0 🪙)**, em vez de apenas renascer sozinho, o Dono da Casa anuncia *"TEM GENTE NO CHÃO! QUEM SALVA?"* e abre um **leilão rápido de 15 segundos** onde qualquer outro jogador (com pelo menos 500 🪙) pode oferecer um resgate de **300 a 500 🪙** escolhendo uma cláusula absurda de resenha:

- **Cláusula "O Triplo ou Nada" (3x):** o falido recebe o resgate agora, mas precisa devolver **o triplo** (ex.: pegou 300 🪙, deve 900 🪙) até o prazo de 4 rodadas de cofre.
- **Cláusula "Sócio Majoritário" (50% pós-recuperação):** o padrinho vira "dono de metade do passe" do falido. Assim que o falido bater a meta de recuperação (**1.000 🪙** de banca) — ou ao final de 4 rodadas de cofre (se estiver acima do valor emprestado) — **metade da banca total dele** vai automaticamente para o bolso do padrinho.

**Por que funciona no game design:**
- **Resenha instantânea:** cria disputa de ofertas (*"Eu te salvo por 50%!"*, *"Não fecha com ele, eu peço o triplo mas te dou 500 agora!"*).
- **Torcida cruzada:** o credor passa a torcer desesperadamente para o falido acertar um multiplicador alto no Foguete ou na Roleta para poder faturar o triplo ou os 50%.
- **Risco real pro agiota:** se o falido quebrar *de novo* antes de se recuperar, o credor assume o prejuízo (e só ganha o direito de aplicar a **Bronca/Cobrança de Calote** no vencimento).
- **Trava anti-tédio:** se ninguém oferecer resgate em 15s ou o falido recusar todas as propostas, entra o **Renascimento automático de 300 🪙** (com débito na Banca Final) na hora, sem travar a partida.

### 19.3 Pagamento, Bronca e Inadimplência (Calote)

O calote nunca deve tirar a vez nem bloquear emotes (o que geraria tédio). Em vez disso, vira **espetáculo de resenha e cobrança pesada no jogo**:

- **Pagamento:** o devedor pode pagar parcial ou total a qualquer momento, pela tela de dívidas.
- **Bronca Pública do Dono da Casa:** se o prazo vencer sem pagamento total, toca uma **sirene de cobrança**, um holofote vermelho acende no devedor e o Dono da Casa dá uma bronca pública no megafone (*"OLHA O CALOTEIRO! PROMETEU QUE PAGAVA NA PRÓXIMA E SUMIU NO BAR!"*). O boneco ganha o título **"Caloteiro(a) Oficial"** e uma **bola de ferro neon / crachá do SPC da Zoeira** até quitar ou terminar a partida.
- **Cobrança Pesada do Credor:** além de ganhar um emote exclusivo de cobrança (*"CADÊ MEU DINHEIRO?"*), o credor escolhe **uma** penalidade ativa:
  1. **Penhora de Lucro:** **40%** de tudo que o caloteiro ganhar nas próximas 3 apostas vai automaticamente para o bolso do credor até quitar a dívida.
  2. **Aposta Dedo-Duro:** nas próximas 2 rodadas, o Dono da Casa narra em voz alta a aposta/carta do caloteiro para a mesa inteira (eliminando o blefe dele).
  3. **Acerto de Contas no Bar:** o credor intima o caloteiro para um duelo imediato de **Sinuca de Boteco** ou **Dado Mentiroso** valendo o dobro da dívida. Se o caloteiro recusar ("arregar"), perde 20% da banca atual direto para o Cofre Central e ganha o selo temporário de *"Arregou"*.
- **Prescrição:** a dívida some no fim da partida, para ninguém carregar rancor entre uma partida e outra.
- **Perdão:** o credor pode perdoar a dívida com um botão, que gera o emote *"tá perdoado, mas não esquece"*.

### 19.4 Limites contra abuso

- Máximo de **2 empréstimos ativos** por jogador (como devedor) e máximo de **1 contrato de Resgate de Falido** ativo por vez.
- Não é possível emprestar para quem já deve ao credor.
- Não é possível emprestar fichas do cofre central.
- **Agiota oficial (Dono da Casa):** conforme Seção 4, empresta 500 🪙 com taxa fixa de 30% e prazo curto (3 rodadas de cofre), sem gerar cobrança de outro jogador. Serve como saída para quem está sem ninguém disposto a emprestar.
- Dono da Casa não pode ser credor de fichas de cofre, só de empréstimo próprio.

### 19.5 Chat e segurança

- **Filtro obrigatório:** bloquear menções a pagamento real, como "pix", "chave", "me paga", "manda o dinheiro" e variações. O objetivo é que o jogo não vire canal de cobrança fora da plataforma.
- **Zoeira só com o personagem:** o título de calote, a bola de ferro e as broncas do Dono da Casa tratam do boneco e da partida, nunca da vida real da pessoa.
- **Sair da dívida ou silenciar:** o botão de perdoar e o de silenciar jogador ficam sempre visíveis na tela de dívidas.
- **Registro:** todo empréstimo fica no histórico da partida, para resolver disputa se alguém achar que foi injusto.

### 19.6 Impacto na economia

- Empréstimos entre jogadores **não criam nem destroem fichas** — apenas transferem saldo da banca do credor para o devedor (e de volta com juros no pagamento ou via Penhora de Lucro).
- Os **sinks reais** que seguram a inflação da partida são a **taxa de 30% do Agiota Oficial**, a compra de **Buffs da Partida** e a **Taxa de Retranca** (que redistribui saldo parado via Cofre).

---

*Versão 0.6. Adicionados personalização completa de olhos/bocas/materiais, catálogo de 20 cosméticos (⭐) e arquitetura detalhada do multiplayer online (salas por link, 3 canais de sincronização, física da sinuca, reconexão e estrutura de monorepo TypeScript).*
