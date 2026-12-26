# Guia Rápido — Configurar o Supabase para Salas de Bingo

Passo a passo para criar o projeto no Supabase, aplicar o schema SQL e conectar na aplicação local.

> **Importante (segurança):** use **apenas** a chave pública **`anon` / `publishable`** no frontend. **Nunca** cole a chave `service_role` / `secret` no arquivo `assets/supabase-config.js`.

---

## Passo 1 — Criar o projeto no Supabase

1. Acesse [https://supabase.com/dashboard](https://supabase.com/dashboard) e faça login.
2. Clique em **New project**.
3. Selecione sua **Organization** (ou crie uma gratuita).
4. Preencha:
   - **Name:** ex. `bingo-75-salas`
   - **Database Password:** gere uma senha forte e guarde (não precisa colar no app).
   - **Region:** escolha a mais próxima (ex.: `South America (São Paulo) — sa-east-1`).
5. Clique em **Create new project** e aguarde 1–2 minutos até o status ficar **Active / Ready**.

---

## Passo 2 — Executar o SQL (tabelas, RLS e RPCs)

1. No menu lateral esquerdo do projeto, clique em **SQL Editor**.
2. Clique em **New query**.
3. Copie **todo** o bloco SQL da **Seção 4** de [PLANO-SALAS.md](PLANO-SALAS.md).
4. Cole no editor e clique em **Run** (ou `Cmd+Enter` / `Ctrl+Enter`).
5. Confirme a mensagem **Success. No rows returned**.

### Conferência rápida (opcional)
- Em **Table Editor** (menu lateral), troque o schema de `public` para **`bingo`** — devem aparecer duas tabelas:
  - `bingo.rooms` (com ícone de cadeado / RLS ativado)
  - `bingo.cards` (com ícone de cadeado / RLS ativado)
- Em **Database → Functions**, devem aparecer no schema `public`: `create_room`, `get_room_public`, `register_card`, `get_room_cards`, `lock_room`, `finish_room` (e `normalize_seed`, `hash_token` no schema `bingo`).

---

## Passo 3 — Pegar a URL e a chave pública (`anon`)

1. No menu lateral esquerdo, clique em **Project Settings** (ícone de engrenagem, lá embaixo).
2. Abra a aba **Data API** (ou **API** / **API Keys**, dependendo da versão do painel).
3. Copie dois valores:
   - **Project URL** — formato parecido com:
     ```text
     https://abcdefghijklmno.supabase.co
     ```
   - **Chave pública (`anon public` ou `publishable`)** — **não** use a `service_role` / `secret`.

---

## Passo 4 — Colar no projeto

Abra [assets/supabase-config.js](assets/supabase-config.js) e preencha os dois campos:

```js
export const SUPABASE_CONFIG = {
  url: 'https://SEU-PROJETO.supabase.co',
  anonKey: 'SUA_CHAVE_ANON_OU_PUBLISHABLE',
};
```

> Não precisa barra `/` no final da URL (o `rooms-api.js` remove automaticamente se houver).

---

## Passo 5 — Teste rápido de fumaça (opcional)

Com o servidor local rodando (`python3 -m http.server 8000`) ou via Node, dá para validar que as RPCs respondem corretamente antes mesmo de finalizar a UI:

```bash
node --input-type=module -e "
import { createRoom, getRoomPublic, registerCard, getRoomCards, lockRoom, finishRoom } from './assets/rooms-api.js';

const r = await createRoom('linha');
console.log('createRoom:', r);
if (!r.ok) process.exit(1);

console.log('getRoomPublic:', await getRoomPublic(r.code));
console.log('registerCard 1:', await registerCard(r.code, 'Maria'));
console.log('registerCard dup:', await registerCard(r.code, '  maria  '));
console.log('getRoomCards unauth:', await getRoomCards(r.code, 'token-errado'));
console.log('getRoomCards ok:', await getRoomCards(r.code, r.host_token));
console.log('lockRoom:', await lockRoom(r.code, r.host_token));
console.log('registerCard closed:', await registerCard(r.code, 'Joao'));
console.log('finishRoom:', await finishRoom(r.code, r.host_token, [1, 16, 31], 'linha'));
"
```

Saída esperada:
- `createRoom`: `ok: true`, `code` de 6 caracteres, `host_token`
- `registerCard dup`: `ok: false, error: 'SEED_DUPLICADO'`
- `getRoomCards unauth`: `ok: false, error: 'NAO_AUTORIZADO'`
- `getRoomCards ok`: `count: 1, seeds: ['MARIA']`
- `registerCard closed`: `ok: false, error: 'SALA_FECHADA'`
- `finishRoom`: `ok: true, status: 'encerrada'`

*(Depois do teste, você pode apagar essa sala de teste pelo **Table Editor → schema `bingo` → rooms** se quiser.)*

---

## Problemas comuns

- **`NAO_CONFIGURADO`**: `url` ou `anonKey` ainda estão vazios em `assets/supabase-config.js`.
- **`ERRO_REDE`**: sem internet, URL digitada errada ou bloqueador/firewall.
- **`Could not find the function ...`**: o SQL da Seção 4 de `PLANO-SALAS.md` não foi executado inteiro (ou deu erro antes do fim).
- **Erro `permission denied`**: faltam os `grant execute ... to anon;` do final do script SQL.
