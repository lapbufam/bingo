# Plano de Arquitetura — Salas de Bingo

Plano consolidado para adicionar **Salas de Bingo online** ao Bingo 75 Bolas 3D mantendo o modo offline atual intacto.

## 1. Objetivo e Contexto

Hoje a aplicação é 100% estática (`localStorage` + `BroadcastChannel`). O progresso fica preso ao navegador do host e `cartela.html` roda isolada no celular do jogador.

A nova funcionalidade permite:
- Criar uma sala online com código/PIN público.
- Jogadores entrarem pelo celular (link/QR/PIN) e gerarem sua cartela vinculada à sala antes do sorteio.
- Após o lobby travar, o host rodar o sorteio localmente com **zero latência de rede**.
- O host visualizar **apenas contadores agregados** de proximidade (`Faltam 2`, `Falta 1`, `Bateu`), sem revelar quais são as cartelas (detalhe individual fica atrás de ação escondida com confirmação dupla).
- Ao final, salvar o resumo da partida na nuvem em **uma única escrita**.

## 2. Decisões de Arquitetura

| # | Tema | Decisão |
| --- | --- | --- |
| 1 | Conectividade | Internet (frontend estático + backend cloud leve), sem PC do host como servidor. |
| 2 | Escopo da nuvem | Salas + cartelas no lobby + **1 write final** ao encerrar a partida. Durante o sorteio, bolas ficam em memória e `localStorage`. |
| 3 | Criação da cartela | Seed determinística (texto/nome do jogador ou aleatória), normalizada com `.trim().toUpperCase()` (colapsando espaços múltiplos) antes de `hashSeed` (FNV-1a → Mulberry32). |
| 4 | Escopo e unicidade | Seed efetivo = `${roomCode}:${seedNorm}` com constraint `UNIQUE(room_id, seed_norm)`. Sem colisão na sala e cartela nova por sala. |
| 5 | Acesso (MVP sem login) | Código/PIN público da sala para jogadores entrarem (`cartela.html?sala=CODE`) + `host_token` secreto salvo no `localStorage` do host (armazenado como hash SHA-256 no banco). |
| 6 | Proximidade e privacidade | Modo `linha`: `min(faltando)` nas 12 direções (5 linhas, 5 colunas, 2 diagonais) — cada cartela conta 1 vez no menor valor. Modo `cheia`: total não marcado (0–24, `LIVRE` já conta). HUD mostra só `Faltam 2`, `Falta 1`, `Bateu (0)`. Lista individual fica escondida com confirmação dupla. |
| 7 | Lobby | Polling leve (3–5s) + botão "Atualizar" enquanto `status = 'aberta'`. Ao clicar "Iniciar sorteio", faz fetch final, trava a sala (`em_andamento`) e **encerra o polling**. |
| 8 | Backend | **Supabase** (Postgres + funções RPC `SECURITY DEFINER` via `fetch` REST puro, sem bundler/SDK). |
| 9 | Convivência | Modo **opcional** ao lado do fluxo atual. Uso offline (`localStorage` + `BroadcastChannel`) segue inalterado. |

## 3. Fluxo de Dados

```mermaid
sequenceDiagram
  participant H as Host (index.html)
  participant DB as Supabase (RPC REST)
  participant P as Jogador (cartela.html)

  H->>DB: create_room(win_mode)
  DB-->>H: { room_id, code, host_token }
  Note over H: Salva host_token no localStorage<br/>Exibe código/PIN e link/QR

  loop Enquanto sala = 'aberta' (3-5s)
    H->>DB: get_room_cards(code, host_token)
    DB-->>H: count + seeds
  end

  P->>DB: get_room_public(code)
  DB-->>P: { code, status: 'aberta', win_mode }
  P->>DB: register_card(code, seed_raw)
  DB-->>P: { ok, seed_norm }
  Note over P: Gera cartela local com "${code}:${seed_norm}"

  H->>DB: get_room_cards(code, host_token) (fetch final)
  H->>DB: lock_room(code, host_token)
  Note over H: Para polling. Calcula distância e<br/>proximidade 100% local a cada bola.

  H->>DB: finish_room(code, host_token, drawn_balls, win_mode)
  Note over H: 1 única escrita no fim da partida.
```

## 4. Schema e RPCs (Supabase / Postgres)

> RLS bloqueia acesso direto às tabelas pelo papel `anon`. Toda operação passa pelas RPCs `SECURITY DEFINER`, garantindo que jogadores não consigam listar cartelas alheias nem alterar o status da sala.

```sql
create extension if not exists pgcrypto;
create schema if not exists bingo;

-- Tabela de salas (isolada no schema bingo)
create table if not exists bingo.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  host_token_hash text not null,
  win_mode text not null default 'linha' check (win_mode in ('linha', 'cheia')),
  status text not null default 'aberta' check (status in ('aberta', 'em_andamento', 'encerrada')),
  drawn_balls integer[] default null,
  created_at timestamptz not null default now(),
  locked_at timestamptz default null,
  finished_at timestamptz default null
);

-- Tabela de cartelas vinculadas à sala
create table if not exists bingo.cards (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references bingo.rooms(id) on delete cascade,
  seed_norm text not null check (char_length(seed_norm) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (room_id, seed_norm)
);

-- Bloqueia leitura/escrita direta via PostgREST
alter table bingo.rooms enable row level security;
alter table bingo.cards enable row level security;

-- Helper: normalização de seed no banco (espelho de bingo-rules.js)
create or replace function bingo.normalize_seed(p_raw text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(trim(coalesce(p_raw, '')), '\s+', ' ', 'g'));
$$;

-- Helper: hash do host_token
create or replace function bingo.hash_token(p_token text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

-- 1. Criar sala (RPC em public -> zero config extra de Exposed Schemas)
create or replace function public.create_room(p_win_mode text default 'linha')
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_token text;
  v_room_id uuid;
  v_bytes bytea;
  v_i int;
begin
  if p_win_mode not in ('linha', 'cheia') then
    raise exception 'win_mode inválido';
  end if;

  loop
    v_bytes := gen_random_bytes(6);
    v_code := '';
    for v_i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, v_i) % length(v_alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from bingo.rooms where code = v_code);
  end loop;

  v_token := encode(gen_random_bytes(24), 'hex');

  insert into bingo.rooms (code, host_token_hash, win_mode)
  values (v_code, bingo.hash_token(v_token), p_win_mode)
  returning id into v_room_id;

  return jsonb_build_object(
    'room_id', v_room_id,
    'code', v_code,
    'host_token', v_token,
    'win_mode', p_win_mode,
    'status', 'aberta'
  );
end;
$$;

-- 2. Validar sala (público para jogadores)
create or replace function public.get_room_public(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_room bingo.rooms%rowtype;
begin
  select * into v_room
  from bingo.rooms
  where code = upper(trim(coalesce(p_code, '')));

  if not found then
    return jsonb_build_object('ok', false, 'error', 'SALA_NAO_ENCONTRADA');
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', v_room.code,
    'status', v_room.status,
    'win_mode', v_room.win_mode
  );
end;
$$;

-- 3. Registrar cartela (jogador)
create or replace function public.register_card(p_code text, p_seed_raw text)
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_room bingo.rooms%rowtype;
  v_seed_norm text;
begin
  select * into v_room
  from bingo.rooms
  where code = upper(trim(coalesce(p_code, '')));

  if not found then
    return jsonb_build_object('ok', false, 'error', 'SALA_NAO_ENCONTRADA');
  end if;

  if v_room.status <> 'aberta' then
    return jsonb_build_object('ok', false, 'error', 'SALA_FECHADA');
  end if;

  v_seed_norm := bingo.normalize_seed(p_seed_raw);
  if char_length(v_seed_norm) < 1 or char_length(v_seed_norm) > 40 then
    return jsonb_build_object('ok', false, 'error', 'SEED_INVALIDO');
  end if;

  begin
    insert into bingo.cards (room_id, seed_norm)
    values (v_room.id, v_seed_norm);
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'error', 'SEED_DUPLICADO');
  end;

  return jsonb_build_object(
    'ok', true,
    'code', v_room.code,
    'seed_norm', v_seed_norm
  );
end;
$$;

-- 4. Listar cartelas da sala (somente host)
create or replace function public.get_room_cards(p_code text, p_host_token text)
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_room bingo.rooms%rowtype;
  v_seeds jsonb;
begin
  select * into v_room
  from bingo.rooms
  where code = upper(trim(coalesce(p_code, '')))
    and host_token_hash = bingo.hash_token(p_host_token);

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NAO_AUTORIZADO');
  end if;

  select coalesce(jsonb_agg(c.seed_norm order by c.created_at), '[]'::jsonb)
  into v_seeds
  from bingo.cards c
  where c.room_id = v_room.id;

  return jsonb_build_object(
    'ok', true,
    'code', v_room.code,
    'status', v_room.status,
    'win_mode', v_room.win_mode,
    'count', jsonb_array_length(v_seeds),
    'seeds', v_seeds
  );
end;
$$;

-- 5. Travar sala ao iniciar sorteio (somente host)
create or replace function public.lock_room(p_code text, p_host_token text)
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_room bingo.rooms%rowtype;
begin
  update bingo.rooms
  set status = 'em_andamento', locked_at = now()
  where code = upper(trim(coalesce(p_code, '')))
    and host_token_hash = bingo.hash_token(p_host_token)
    and status = 'aberta'
  returning * into v_room;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NAO_AUTORIZADO_OU_INVALIDO');
  end if;

  return jsonb_build_object('ok', true, 'status', v_room.status);
end;
$$;

-- 6. Encerrar partida com escrita única das bolas sorteadas (somente host)
create or replace function public.finish_room(
  p_code text,
  p_host_token text,
  p_drawn_balls integer[],
  p_win_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = bingo, public, extensions
as $$
declare
  v_room bingo.rooms%rowtype;
begin
  update bingo.rooms
  set status = 'encerrada',
      drawn_balls = coalesce(p_drawn_balls, '{}'::integer[]),
      win_mode = case when p_win_mode in ('linha', 'cheia') then p_win_mode else win_mode end,
      finished_at = now()
  where code = upper(trim(coalesce(p_code, '')))
    and host_token_hash = bingo.hash_token(p_host_token)
    and status in ('aberta', 'em_andamento')
  returning * into v_room;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'NAO_AUTORIZADO_OU_INVALIDO');
  end if;

  return jsonb_build_object('ok', true, 'status', v_room.status);
end;
$$;

-- Permissões de execução para anon (tabelas continuam bloqueadas por RLS)
grant execute on function public.create_room(text) to anon;
grant execute on function public.get_room_public(text) to anon;
grant execute on function public.register_card(text, text) to anon;
grant execute on function public.get_room_cards(text, text) to anon;
grant execute on function public.lock_room(text, text) to anon;
grant execute on function public.finish_room(text, text, integer[], text) to anon;
```

## 5. Mudanças Previstas no Frontend

- **`assets/bingo-rules.js`** (regras puras, sem DOM):
  - `normalizeSeed(raw)` → `.trim().replace(/\s+/g, ' ').toUpperCase()`.
  - `getRoomCardSeed(roomCode, seedRaw)` → `${normalizeSeed(roomCode)}:${normalizeSeed(seedRaw)}`.
  - `getCardDistance(card, drawnSet, mode = 'linha')`:
    - `linha`: menor quantidade de células não marcadas entre as 5 linhas, 5 colunas e 2 diagonais.
    - `cheia`: total de células não marcadas na cartela (`LIVRE` já conta como marcada).
  - `getProximityCounts(cards, drawnSet, mode = 'linha')` → `{ byOne, byTwo, winners }` (ou `{ two, one, zero }`).
- **`assets/rooms-api.js`** (novo):
  - Wrapper fino usando `fetch` contra `/rest/v1/rpc/<fn>` com `apikey` e `Authorization: Bearer <anonKey>`.
  - Config isolada (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) com degradação limpa caso não configurado.
- **`cartela.html` e `assets/cartela.js`**:
  - Suportar parâmetro `?sala=CODE` na URL e campo para digitar o código/PIN da sala (modo sala opcional).
  - Validar sala com `get_room_public`, registrar cartela com `register_card` e exibir erro amigável para `SEED_DUPLICADO`, `SALA_FECHADA` e `SALA_NAO_ENCONTRADA`.
  - Gerar a cartela usando `getRoomCardSeed(code, seedNorm)` quando vinculada a uma sala.
  - Manter o uso offline por seed livre quando não houver sala informada.
- **`index.html` e `assets/main.js`**:
  - Modal/fluxo **"Salas"**: criar sala, exibir código/PIN e link (`cartela.html?sala=CODE`), contador de cartelas com polling (3–5s) + botão Atualizar.
  - Botão **"Iniciar sorteio"**: fetch final de seeds → gera as cartelas em memória → chama `lock_room` → encerra polling.
  - HUD de proximidade (visível apenas em partida com sala ativa): `Faltam 2`, `Falta 1`, `Bateu (0)`.
  - Toggle escondido **"Revelar cartelas"** com confirmação dupla para não vazar spoilers enquanto o host joga.
  - Botão **"Encerrar partida"**: executa o `finish_room` único com `drawn_balls` e `win_mode`.
- **`assets/storage.js`**:
  - Persistir metadados da sala ativa (`code`, `hostToken`, `status`, `seeds`) no `localStorage` para sobreviver a reload durante o sorteio.

## 6. Trade-offs do MVP e Evoluções Futuras

- **Troca de navegador no meio do sorteio:** como o write das bolas é só no final (`finish_room`), trocar de navegador *antes* de encerrar perde as bolas já sorteadas (elas seguem salvas no `localStorage` do navegador original). Evolução simples: adicionar `save_room_progress` assíncrono (fire-and-forget) a cada bola sorteada.
- **Recuperação de host sem login:** `host_token` fica no `localStorage` do navegador que criou a sala. Evolução futura: PIN de host separado ou login opcional.
- **QR Code local:** pode ser adicionado depois com lib leve local em `vendor/` para manter o projeto sem CDN.

## 7. Ordem Sugerida de Implementação

1. Criar projeto no Supabase, rodar o SQL acima e anotar `SUPABASE_URL` e `anon key`.
2. Adicionar `normalizeSeed`, `getRoomCardSeed`, `getCardDistance` e `getProximityCounts` em `assets/bingo-rules.js`.
3. Criar `assets/rooms-api.js` e persistência de sala em `assets/storage.js`.
4. Atualizar `cartela.html` / `assets/cartela.js` para entrada por sala (`?sala=CODE` + PIN).
5. Atualizar `index.html` / `assets/main.js` com modal de Salas, polling do lobby, HUD de proximidade, modo escondido e encerramento com write único.
6. Testar fluxo completo em dois dispositivos + verificar que modo offline segue intacto.
