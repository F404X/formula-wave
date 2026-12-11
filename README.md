# Formula Wave

Corrida contra o relógio em 3D low poly pixelado (Three.js + Vite, tudo procedural). PC e celular.

## Rodar / publicar

```
npm install
npm run dev        # desenvolvimento
npm run dev:mobile # HTTPS na rede local, para testar no celular (inclinação e áudio exigem HTTPS)
npm run build      # gera dist/ (estático)
```

Cloudflare Pages: comando de build `npm run build`, pasta de saída `dist`.

No celular, abra `https://<ip-do-pc>:<porta>` e aceite o aviso de certificado (é autoassinado, só para desenvolvimento).

## Modos de jogo

No menu escolha primeiro o modo e depois a pista/mapa dentro dele (`src/modes.js`):

- **Pistas curtas / Pistas normais**: contra o relógio. A divisão é automática pelo comprimento real da spline (< 2,9 km = curta).
- **Estrada infinita**: Floresta Serena e Cidade Noturna, sem cronômetro (`src/endless.js`).
- **Drift**: o objetivo são derrapagens perfeitas (`src/drift.js`, `src/driftPhysics.js`). Cada drift é avaliado ao terminar por
  ângulo × velocidade (pontos por segundo), duração, suavidade (ângulo estável), linha (tempo dentro das zonas de clipping, as faixas
  neon rosa/ciano por fora das curvas), combo (drifts encadeados em até 2 s; trocar de lado conta em dobro, até x5) e penalidades
  (encostar no muro corta pela metade, batida forte ou rodar perde o drift e zera o combo). A pontuação sai do carro, sobe e some no ar.
  Sessão à escolha: 60/120/180 s, livre (encerre pela pausa) ou até atingir 10/25/50 mil pontos (recorde = menor tempo).
  Recordes por pista + sessão no `localStorage`. Todos os carros recebem um perfil de drift por cima dos seus stats (menos aderência
  traseira, mais esterço, sobre-esterço controlado no acelerador, contra-esterço assistido e anti-rodada suave); o modo corrida não muda.
  5 pistas de drift: Hanami Tōge (japonesa, cerejeiras, pétalas caindo, torii, lanternas, pagodes), Docas Neon (contêineres e guindastes),
  Estacionamento Neon (skidpad com outdoors neon), Serpentina Alpina (cotovelos em escada) e Refinaria do Deserto.
- **Cidade aberta**: mundo aberto procedural (`src/openCity.js`), sem cronômetro. Cidade com semente (Neo Vice fixa, ou uma aleatória a cada
  escolha) de ~1 km²: avenidas e ruas em grade irregular, cruzamentos em T e em X, dois bulevares diagonais que se bifurcam em Y,
  rotatórias, praças com fonte, parques (grama freia), prédios de alturas variadas (mais altos no centro) com janelas neon procedurais,
  calçadas, faixas de pedestre, postes e palmeiras. Tudo instanciado (poucos draw calls), colisão com prédios, ilhas, fontes, árvores e postes,
  minimapa da cidade. `?seed=N` fixa a semente da cidade aleatória.

## Controles

- PC: setas/WASD, Espaço = freio de mão, R = reiniciar volta, Esc = pausa. Gamepad: RT/A acelera, LT/B freia, X freio de mão, Y reinicia, Start pausa.
- Celular (paisagem): ◀ ▶ à esquerda, ▼ freio e ▲ acelerador à direita. Opções: inclinar para esterçar (pede permissão no iOS; só funciona em HTTPS; o centro é calibrado no início de cada volta), inverter inclinação, tela cheia.
- Qualidade: Baixo, Médio, Alto e Ultra (menos pixelado). A resolução ainda baixa sozinha se o fps cair (`?fixedres` na URL desliga isso, útil para screenshots).
- Ultra (`src/post.js`): render em alvo HDR com tone mapping, sombras suaves do sol que seguem o carro, reflexos do céu (PMREM) na pintura/vidros dos carros, bloom leve (só desktop) e neblina um pouco mais próxima. Opções → Antisserrilhado (só habilitado no Ultra): MSAA 4x + reescala suave (bilinear) com resolução interna 1,3x (`RENDER.AA_BOOST`), em vez dos pixels grandes. Baixo/Médio/Alto mantêm o visual e o desempenho de antes.
- Carros no Ultra (`buildCarModelUltra` em `src/carModel.js`): mesma geometria/proporções/cores de `cars.js`, mas com peças chanfradas e normais suaves, pintura PBR com verniz (MeshPhysicalMaterial), vidros e cromados reflexivos, faróis/lanternas com detalhe, rodas com pneu arredondado, aro, raios, disco de freio e pinça (giram com a velocidade), escapamentos, e nos fórmulas asas multi-elemento, difusor, retrovisores e suspensão. Trocar a qualidade reconstrói o modelo.
- Seletores com ícones e imagens (`src/ui.js`, SVG inline, sem arquivos externos): modos de jogo, cartões de pista com miniatura desenhada a partir da spline (ou ilustração para mapas infinitos/cidade), horário do dia, qualidade, idioma (bandeiras), direção, tema/tamanho dos botões, rastros e faixa de carros com prévia 3D renderizada na hora. Cada ícone tem legenda pequena e `title`/`aria-label`.
- Direção no celular: botões ◀ ▶ ou joystick analógico (Opções → Direção).
- Horário: amanhecer, manhã, tarde, entardecer, noite (faróis acendem sozinhos), hora real do aparelho e vaporwave (`src/timeOfDay.js`).
- Painel: velocímetro e conta-giros com ponteiro, marcha no centro (`src/gauges.js`).

## Ajustes e extensão

- Todas as constantes (física, câmera, pista, render, partículas, áudio): `src/config.js`.
- Pistas: 15 pistas de corrida (inspiradas em circuitos de F1, originais e sprints curtos) + 5 de drift (`drift: true`, olhar fixo de entardecer/vaporwave via `tod`). Cenário genérico em `src/scenery.js` (opções por pista em `def.scenery`), decoração própria de cada pista em `src/trackDecor.js`. Para criar uma, adicione um objeto em `src/tracks.js` (pontos de controle da spline). Valide com `npm run trackcheck` (comprimento, raio mínimo, seções próximas demais, gera SVG; pistas de drift usam a janela de 1,2-3,6 km).
- Carros: `src/cars.js` (stats, motor, câmbio, cores, proporções do modelo). 8 fórmulas e 16 esportivos de rua, todos fictícios (inspirados em arquétipos de vários países e épocas: hot hatch 5 cilindros, roadster V8 clássico, cupê japonês biturbo, boxer-6 traseiro, muscle cars V8 big-block e com compressor, superesportivos V6 híbrido, V8 central e V10, hipercarro V12, entre outros). Cada carro tem perfil de motor próprio em `ENGINES` (cilindros, ordem de ignição, escapamento, turbo com válvula de alívio/flutter, compressor com assobio) e câmbio em `GEARBOXES`; `npm run enginecheck` valida todos.
- Som do motor: `src/engineSynth.js`, síntese procedural sem samples. Cada cilindro dispara um pulso de pressão no ângulo certo do virabrequim (ciclo de 720°), que passa por coletores por bancada, escapamento modelado como guia de onda (atraso pelo comprimento do tubo e reflexão) e abafador. Perfis com parâmetros reais (cilindros, ordem de ignição, marcha lenta, corte de giro, comprimento dos tubos). Roda num AudioWorklet. `src/drivetrain.js` calcula a rotação pelo câmbio (relações por marcha, diferencial, raio da roda, trocas automáticas, embreagem na largada, limitador). `npm run enginecheck` confere que o tom de cada motor bate com a frequência de ignição e grava WAVs se passar uma pasta. O assobio do turbo, o flutter/blow-off e o assobio do compressor ficam bem abaixo da nota do motor (assobio filtrado por passa-baixa, flutter mais suave).

## Ferramentas de desenvolvimento

- `?debug` na URL: overlay (fps, escala, draw calls, partículas, checkpoints), `T` liga o piloto automático, `+`/`-` acelera o tempo.
  `?debug&auto` liga o piloto; `?debug&bench` mede 2 voltas de cada carro (resultado em `window.__bench`).
  O piloto automático fica num chunk separado que só carrega com `?debug`.
- `npm run sim`: simulação headless (Node) das voltas de todos os carros com o piloto automático.
- `npm run e2e`: testes Playwright (usa o Edge instalado; `PW_CHANNEL=chrome` para Chrome). Requer `npm run build && npm run preview` rodando. Screenshots em `shots/`.
