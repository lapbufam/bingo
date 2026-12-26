# Roadmap de Implementação — Salas de Bingo

Guia incremental baseado em [PLANO-SALAS.md](PLANO-SALAS.md).

**Regra de execução:** ao final de cada etapa, apresentar o que foi feito, como verificar e aguardar revisão/autorização explícita do usuário antes de iniciar a próxima etapa.

---

## Etapa 1 — Regras puras em `assets/bingo-rules.js`
**Escopo:** lógica determinística de normalização de seed, seed por sala e cálculo de proximidade (sem DOM, sem rede).

- [x] Adicionar `normalizeSeed(raw)` (`.trim().replace(/\s+/g, ' ').toUpperCase()`).
- [x] Adicionar `getRoomCardSeed(roomCode, seedRaw)` → `${normalizeSeed(roomCode)}:${normalizeSeed(seedRaw)}`.
- [x] Adicionar `getCardDistance(card, drawnSet, mode = 'linha')`:
  - `linha`: menor quantidade não marcada entre 5 linhas, 5 colunas e 2 diagonais.
  - `cheia`: total não marcado na cartela (`LIVRE` já conta como marcada).
- [x] Adicionar `getProximityCounts(cards, drawnSet, mode = 'linha')` → `{ byOne, byTwo, winners }`.
- [x] Garantir zero quebra nas funções existentes (`hashSeed`, `generateCardFromSeed`, `checkCardWin`).

**Critério de aceite:** testes rápidos via `node -e` cobrindo case-insensitivity, espaços extras, colisão entre salas distintas, distância mínima em linha/coluna/diagonal (incluindo empate entre direções contando 1 vez), `cheia` e `winners`.

---

## Etapa 2 — Backend Supabase (SQL + configuração)
**Escopo:** preparar o banco de dados com segurança via RLS + RPCs e isolar a config de conexão no frontend.

- [x] Usuário cria projeto no Supabase e executa o SQL da Seção 4 de [PLANO-SALAS.md](PLANO-SALAS.md).
- [x] Criar `assets/supabase-config.js` (config com `url` e `anonKey` vazios por padrão para evitar 404/erros no modo offline).
- [x] Criar `assets/rooms-api.js` com wrapper `fetch` puro pros 6 RPCs:
  - `createRoom(winMode)`
  - `getRoomPublic(code)`
  - `registerCard(code, seedRaw)`
  - `getRoomCards(code, hostToken)`
  - `lockRoom(code, hostToken)`
  - `finishRoom(code, hostToken, drawnBalls, winMode)`
- [x] Degradação limpa quando Supabase não está configurado ou offline (`{ ok: false, error: 'NAO_CONFIGURADO' | 'ERRO_REDE' }`).

**Critério de aceite:** chamadas de fumaça nos RPCs (ou validação com mock se projeto ainda não criado) confirmando criação de sala, `SEED_DUPLICADO`, `NAO_AUTORIZADO` e `SALA_FECHADA`.

---

## Etapa 3 — Persistência de sala em `assets/storage.js`
**Escopo:** sobreviver a reload do navegador do host durante o lobby ou sorteio.

- [x] Definir chave dedicada (ex.: `bingo75_room_v1`) sem alterar o formato de `bingo75_cards_v1`.
- [x] Salvar/carregar/limpar: `{ code, hostToken, status, winMode, seeds, revealedMode }`.
- [x] Validar/sanitizar dados carregados do `localStorage`.

**Critério de aceite:** modo offline segue carregando igual; estado da sala persiste e limpa corretamente no `localStorage`.

---

## Etapa 4 — Entrada de jogador em `cartela.html` e `assets/cartela.js`
**Escopo:** permitir que o jogador entre numa sala pelo celular sem quebrar o uso offline atual.

- [x] Suportar `?sala=CODE` na URL e campo opcional para digitar código/PIN da sala.
- [x] No modo sala: validar com `getRoomPublic`, permitir nome/seed próprio ou seed aleatório, registrar via `registerCard` e exibir mensagens claras (`SALA_NAO_ENCONTRADA`, `SALA_FECHADA`, `SEED_DUPLICADO`, `SEED_INVALIDO`).
- [x] Gerar cartela usando `getRoomCardSeed(code, seedNorm)`.
- [x] No modo livre (sem sala): manter comportamento offline atual intacto.
- [x] Recompilar Tailwind (`npm run build:css`) se houver classes novas.

**Critério de aceite:** abrir `cartela.html` sem sala funciona offline; abrir `cartela.html?sala=CODE` valida sala, registra seed normalizado em maiúsculas, impede duplicata e renderiza cartela consistente com a mesma seed gerada pelo host.

---

## Etapa 5 — Fluxo do host e HUD de proximidade em `index.html` e `assets/main.js`
**Escopo:** criar/gerenciar sala, acompanhar lobby, exibir proximidade agregada e encerrar partida com escrita única.

- [x] Botão/modal **"Salas"**: criar sala (usando `win_mode` atual), exibir código/PIN em destaque, link copiável (`cartela.html?sala=CODE`), contador de cartelas com **polling a cada 4s** enquanto `aberta` + botão **"Atualizar"**.
- [x] Botão **"Iniciar sorteio"**: fetch final das seeds → gerar cartelas em memória (com `getRoomCardSeed`) → chamar `lockRoom` → encerrar polling.
- [x] **HUD de proximidade** (visível somente com sala em andamento): contadores agregados **`Faltam 2` | `Falta 1` | `Bateu (0)`**, recalculados localmente a cada bola sorteada / mudança de `win_mode`.
- [x] **Modo escondido de cartelas**: toggle discreto **"Revelar cartelas"** com **confirmação dupla** antes de mostrar qualquer seed/cartela individual.
- [x] Botão **"Encerrar partida"**: chama `finishRoom` (1 único write com `drawn_balls` e `win_mode`) e limpa estado ativo após confirmação.
- [x] Recompilar Tailwind (`npm run build:css`) se houver classes novas.

**Critério de aceite:** criar sala → entrar por 2 celulares → contador atualiza → travar sala e parar polling → sortear bolas atualiza `Faltam 2`/`Falta 1`/`Bateu` sem expor cartelas → revelar exige 2 confirmações → encerrar grava `drawn_balls` no banco.

---

## Etapa 6 — Verificação fim a fim e documentação
**Escopo:** garantir qualidade, zero regressão e instruções de uso atualizadas.

- [x] Teste E2E contra Supabase real na sala `5599BH` (1 controlador via subagente `Gemini Hydrogen (Low)` + 4 jogadores em paralelo via `Promise.all` após timeout de permissão concorrente nos 4 subagentes de jogador): criação, `NAO_AUTORIZADO`, `SEED_DUPLICADO` (case-insensitive + espaços), trava `lockRoom`, `SALA_FECHADA`, igualdade exata de grids host/jogador, proximidade `linha` (`byTwo: 1` → `byOne: 1` → `winners: 1`), `cheia` e encerramento único `finishRoom`.
- [x] Confirmar modo offline (`index.html` + `projetor.html` + `cartela.html`) sem internet/sem Supabase (`OFFLINE_OK`).
- [x] Atualizar `README.md` com seção curta sobre Salas e setup opcional do Supabase.

**Critério de aceite:** checklist completo aprovado pelo usuário.
