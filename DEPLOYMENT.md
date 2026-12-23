# DEPLOYMENT — Sulco em produção (Vercel + Supabase)

Guia passo a passo para colocar o Sulco no ar com **Vercel Hobby** (frontend + função
serverless da API) e **Supabase Free** (Auth, PostgreSQL e Storage), atendendo usuários
reais. Nenhum valor real de chave, token ou senha aparece neste documento; use os
placeholders indicados e guarde os segredos apenas no `.env.local`, na Vercel e em um
gerenciador de senhas.

> **Regra de ouro:** `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL` e qualquer segredo
> **nunca** devem ter prefixo `VITE_`, ir para o repositório ou ser colados em chats/issues.
> O navegador só conversa com `/api/*` na mesma origem.

## 0. Status verificado da integração (2026-12-23)

- **Produção:** `https://sulco-three.vercel.app` (projeto Vercel `sulco`, org `cortez20`), publicada via
  `vercel --prod` com build Vite + função serverless `api/index.mjs`.
- **Supabase real:** projeto ref `uruqmdpdavpmyxpqycbl`, PostgreSQL pelo pooler transacional
  `aws-2-us-east-1.pooler.supabase.com:6543` (usuário `postgres.uruqmdpdavpmyxpqycbl`), Auth e Storage ativos.
  As duas migrations foram aplicadas; RLS ativa nas tabelas públicas e em `storage.objects`; bucket público
  `avatars` (2 MB, JPEG/PNG/WebP, 4 policies). Catálogo com 40 álbuns e 506 faixas; seed social com 12 personas
  sintéticas, 176 audições (57 resenhas), 70 favoritos, 53 “quero ouvir”, 12 listas (11 públicas + 1 privada),
  53 follows, 399 curtidas em resenhas e 57 em listas. Em produção as contas do seed têm senhas aleatórias
  (demo desligada; `POST /api/auth/demo` → 404).
- **Variáveis na Vercel (Production e Preview):** `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY` (sensitive), `SUPABASE_DB_URL` (sensitive), `SUPABASE_DB_SSL_STRICT=false`,
  `SUPABASE_DB_POOL_MAX=3`, `COOKIE_SECURE=true`. Somente em Production: `SULCO_SITE_URL` e
  `SULCO_ALLOWED_ORIGINS` iguais a `https://sulco-three.vercel.app`, e `SULCO_DISABLE_DEMO=true`.
- **Verificado ao vivo:** `/api/health` 200; `/api/auth/me` → `{user:null,demoEnabled:false,recovery:false}`;
  `/api/auth/demo` 404; `/api/albums` com `total: 40`; `/api/landing` com os números do seed; login por usuário
  com cookie `HttpOnly; Secure; SameSite=Lax`; `PATCH /api/me`; criação de lista privada e de audição/resenha;
  anônimo recebe 404 na lista privada; upload de avatar no Storage (200 e URL pública acessível), MIME inválido
  rejeitado (400) e remoção limpa o bucket; logout limpa o cookie e revoga o refresh token no Supabase
  (grant_type=refresh_token retorna 400). Usuário temporário e avatar foram removidos ao final.
- **Validação de Auth em produção (2026-12-23, continuação):** com token gerado pela Admin API do Supabase,
  `GET /api/auth/confirm?token_hash=...&type=signup` redirecionou para `/` com cookie `HttpOnly; Secure; SameSite=Lax`
  e perfil visível; `type=recovery` redirecionou para `/redefinir-senha` com `recovery:true` em `/api/auth/me`;
  `POST /api/auth/reset-password` respondeu 200, removeu a flag de recuperação, a senha antiga passou a retornar 401
  e o login com a nova retornou 200. `POST /api/auth/forgot-password` e `POST /api/auth/resend-confirmation`
  responderam 200 com mensagem genérica (sem enumeração). Usuário temporário removido; contagens restauradas.
- **Pendência bloqueante (2026-12-23):** o cadastro real via `POST /api/auth/register` retorna 502 porque o Supabase
  Auth falha ao enviar o e-mail de confirmação. A chamada direta ao GoTrue retornou
  `500 unexpected_failure "Error sending confirmation email"` (`error_id` registrado no log do teste) e nenhum
  usuário foi criado. É preciso configurar/validar o **SMTP próprio** no painel do Supabase (host, porta, usuário,
  senha, remetente verificado e toggle de SMTP customizado) e repetir o cadastro com um e-mail real. Sem SMTP não foi
  possível verificar a entrega/templates das mensagens; confirmar também Site URL/Redirect URLs e templates com
  `token_hash` para `/api/auth/confirm` (§3.4).
- **Deploy automático por Git:** repositório `cortezgui/sulco` conectado ao projeto Vercel (`Production Branch: main`);
  push para `main` em 2026-12-23 disparou deploy automático de produção (READY). Alterações de variáveis de ambiente
  na Vercel ainda exigem novo deploy (push ou `vercel --prod --yes`).

## 1. Arquitetura

```
Navegador
   │  HTTPS, cookies HttpOnly (sulco_auth) — sem SDK/chaves Supabase no browser
   ▼
Vercel (CDN) ── estáticos do Vite (dist/)
   │
   └─ /api/* (rewrite) ──► Função serverless Node 22 (api/index.mjs → server/app.mjs)
                              │  BFF: Express 5, zod, rate limiting, CSRF/Origin, CSP
                              ├─ Supabase Auth (GoTrue) ......... login, cadastro, e-mail, refresh
                              ├─ PostgreSQL (Supabase) ......... via pg + pooler Supavisor :6543
                              │    cada request roda em transação com SET LOCAL ROLE
                              │    anon/authenticated + request.jwt.claims → RLS de verdade
                              └─ Supabase Storage ............... bucket público `avatars` (≤ 2 MB)
```

- **Frontend:** continua chamando `/api/*` same-origin (`src/lib/api.ts`). Não existe
  `@supabase/supabase-js` no bundle do browser nem token em `localStorage`.
- **Sessão (BFF):** o Express guarda `access_token` e `refresh_token` em um cookie
  `HttpOnly; Secure; SameSite=Lax` chamado `sulco_auth` (valor base64url JSON `{at,rt,exp}`
  e flag `rc:1` em sessão de recuperação de senha; validade de 30 dias). Tokens expirados
  são renovados no servidor via `POST /auth/v1/token?grant_type=refresh_token`.
- **Banco:** pool `pg` pequeno (`SUPABASE_DB_POOL_MAX`, padrão 3) apontando para a string
  do **pooler de transação** (porta 6543). `withAnon` / `withUser` abrem transação e fazem
  `SET LOCAL ROLE anon|authenticated` + claims JWT; a conexão admin (dona das tabelas) só é
  usada para lookup de login, rate limiting, recuperação de perfil e scripts.
- **Autenticação:** Supabase Auth (GoTrue) para cadastro, login, confirmação de e-mail,
  recuperação/alteração de senha e logout global/outras sessões. O perfil público vive em
  `public.users` (sem e-mail/senha, `id uuid` = `auth.users.id`), criado por trigger a
  partir de `raw_user_meta_data` (`username`, `display_name`, `avatar_color`).
- **Storage:** apenas avatares de perfil no bucket público `avatars` (limite 2 MB,
  JPEG/PNG/WebP, validação de magic bytes no servidor e policies por pasta
  `${auth.uid()}/...`). Capas de álbuns continuam vindo da CDN da Deezer e **não** são
  copiadas para o Storage.
- **Rate limiting:** contador atômico em `private.rate_limits` via
  `private.hit_rate_limit(key, limite, janela)` — funciona entre instâncias serverless
  (login, cadastro, recuperação, reenvio, troca de senha e avatar).

## 2. Pré-requisitos

- Contas gratuitas em [vercel.com](https://vercel.com) e [supabase.com](https://supabase.com).
- Repositório no GitHub (ou deploy via Vercel CLI) — o deploy na Vercel a partir do Git é
  o recomendado.
- **SMTP próprio** (Resend, Brevo, SendGrid, Mailgun etc.) com domínio/remetente verificado
  para envio de e-mails de confirmação e recuperação. O SMTP embutido do Supabase tem
  limite muito baixo e só entrega para e-mails da equipe do projeto; não serve para produção.
- Node.js 22.x local para rodar migrações/scripts e testes (`npm install`).
- Opcional: Vercel CLI (`npm i -g vercel`) e Supabase CLI (não obrigatórios — as migrações
  podem ser aplicadas pelo SQL Editor do painel).

## 3. Criar e configurar o projeto no Supabase

### 3.1. Criar o projeto

1. No painel do Supabase, crie um novo projeto (região mais próxima dos usuários; ex.:
   `sa-east-1` São Paulo).
2. Defina uma senha forte para o banco e guarde-a no gerenciador de senhas.
3. Aguarde o provisionamento e anote o **Project ref** (aparece na URL do painel).

### 3.2. Aplicar as migrações SQL

Os arquivos em `supabase/migrations/` são **idempotentes** (podem ser reaplicados) e devem
ser executados nesta ordem:

1. `supabase/migrations/20261222000100_schema.sql`
   - cria o schema `private` (rate limiting), tabelas de metadados e catálogo
     (`albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks`);
   - cria `public.users` (uuid ligado a `auth.users`), `diary_entries`, `favorites`,
     `want_to_listen`, `lists`, `list_items`, `list_likes`, `follows`, `entry_likes`,
     `activities`, índices de leitura/paginação;
   - cria a trigger `on_auth_user_created` → `public.handle_new_user()`;
   - cria `private.rate_limits`, `private.hit_rate_limit()` e `private.cleanup_rate_limits()`.
2. `supabase/migrations/20261222000200_rls_storage.sql`
   - revoga privilégios amplos de `anon`/`authenticated` e concede apenas o mínimo;
   - liga **Row Level Security em todas as tabelas públicas** e define policies
     (catálogo leitura pública; perfis/diário/favoritos/seguidores leitura pública e
     escrita só do dono; listas privadas, itens e atividades de listas privadas visíveis
     apenas para o dono; rate limiting inacessível a `anon`/`authenticated`);
   - cria/atualiza o bucket público `avatars` com limite de 2 MB e MIME `image/jpeg`,
     `image/png`, `image/webp`, e cria policies de leitura pública e escrita/exclusão
     apenas na pasta do próprio usuário. A RLS de `storage.objects` **já vem habilitada
     por padrão** no Supabase; a migração não executa `ALTER TABLE` nesse schema porque
     o Supabase bloqueia alterações em `storage` (erro `must be owner of table objects`,
     SQLSTATE 42501) — criar/substituir policies continua permitido.

**Como aplicar (opção A — painel, mais simples):**

1. Abra **SQL Editor → New query**.
2. Cole todo o conteúdo de `20261222000100_schema.sql` e clique em **Run**.
3. Repita com `20261222000200_rls_storage.sql`.
4. Confira em **Table Editor** que as tabelas aparecem e em **Storage** que o bucket
   `avatars` existe (público, limite 2 MB, tipos permitidos).

**Como aplicar (opção B — Supabase CLI):**

```bash
supabase login
supabase link --project-ref <PROJECT_REF>
supabase db push
```

> Se o SQL Editor reclamar de permissão em `storage.objects`, execute a segunda migração
> conectado como `postgres` no SQL Editor (o papel padrão do painel já é owner). As
> policies de Storage também podem ser conferidas em **Storage → Policies**.

### 3.3. Obter as chaves e a string do banco

Em **Project Settings → API** (nomes podem variar levemente no painel):

- **Project URL** → `SUPABASE_URL` (ex.: `https://<PROJECT_REF>.supabase.co`)
- **anon / publishable key** → `SUPABASE_ANON_KEY` (usada só no backend)
- **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` (secreta; só backend/scripts)
- Em **Project Settings → Database → Connection string → Connection pooling** (modo
  Transaction, porta **6543**), copie a URI:

```text
postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-<N>-<REGION>.pooler.supabase.com:6543/postgres
```

No projeto real (`uruqmdpdavpmyxpqycbl`), a URI copiada do painel usa
`aws-2-us-east-1.pooler.supabase.com:6543` e usuário `postgres.uruqmdpdavpmyxpqycbl` — copie exatamente a
**Connection string → Connection pooling** exibida no painel. Hosts `aws-0`/`aws-1` ou usuário sem o sufixo
correto falham com `tenant/user not found`. → `SUPABASE_DB_URL`. Se a senha do banco tiver caracteres especiais
(`@`, `:`, `/`, `#`, `%`, `?`), faça URL-encode. Para `pg_dump`/restauração prefira a conexão direta ou de
sessão (porta 5432) — veja a seção de backup.

> **Nunca** use a `service_role` no frontend, em variáveis `VITE_*` ou em repositório.
> Se uma chave for exposta, rotacione-a imediatamente em **Project Settings → API**.

### 3.4. Configurar Auth (URLs, templates e SMTP)

Em **Authentication → URL Configuration**:

- **Site URL:** `https://<DOMINIO>` (o mesmo valor de `SULCO_SITE_URL` em produção; em
  desenvolvimento, `http://localhost:5173`).
- **Redirect URLs (allow list):** adicione
  - `https://<DOMINIO>/api/auth/confirm`
  - `https://<DOMINIO>/api/auth/confirm?next=*` (ou `https://<DOMINIO>/**`)
  - Em desenvolvimento: `http://localhost:5173/**` e `http://localhost:8787/**`
  - Se usar Preview da Vercel com o mesmo projeto: `https://*-<TIME>.vercel.app/**`
    (preferível usar um projeto Supabase separado para Preview; veja §7).

O fluxo do Sulco valida o token **no servidor** em `GET /api/auth/confirm` com
`verifyOtp({ token_hash, type })` e grava o cookie de sessão. Por isso os templates de
e-mail precisam apontar para esse endpoint com `token_hash` (o template padrão com
`{{ .ConfirmationURL }}` redireciona com `#access_token` no fragmento, que o BFF não lê).

Em **Authentication → Email Templates**:

**Confirm signup** (assunto sugerido: `Confirme seu e-mail no Sulco`):

```html
<h2>Bem-vindo ao Sulco</h2>
<p>Clique no link abaixo para confirmar seu e-mail e ativar sua conta:</p>
<p>
  <a href="{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/">
    Confirmar e-mail
  </a>
</p>
<p>Se você não criou esta conta, ignore este e-mail.</p>
```

**Reset password** (assunto sugerido: `Redefina sua senha no Sulco`):

```html
<h2>Redefinir senha</h2>
<p>Recebemos um pedido para redefinir a senha da sua conta no Sulco.</p>
<p>
  <a href="{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha">
    Redefinir senha
  </a>
</p>
<p>O link é de uso único e expira rapidamente. Se você não pediu, ignore este e-mail.</p>
```

- `{{ .SiteURL }}` é a **Site URL** configurada acima; mantenha-a igual a `SULCO_SITE_URL`
  (ou substitua por `https://<DOMINIO>` fixo). Ao trocar de domínio, atualize os dois.
- O parâmetro `next` é validado no backend (`safeNextPath`) e só aceita caminhos internos.
- O backend chama `resetPasswordForEmail` com `redirectTo=https://<DOMINIO>/api/auth/confirm?next=/redefinir-senha`
  e `signUp`/`resend` com `emailRedirectTo=https://<DOMINIO>/api/auth/confirm`; por isso
  essas URLs precisam estar na allow list de Redirect URLs.

Em **Authentication → Providers → Email**:

- Email provider **habilitado** e **Confirm email** ligado (obrigatório para o fluxo de
  cadastro com confirmação).
- **Minimum password length:** `10` (o backend também valida 10–72 e uma blocklist; ajustar
  aqui é defesa em profundidade).
- Ative proteção contra senhas vazadas (leaked password protection), se disponível no plano.

Em **Authentication → Rate Limits:** mantenha os limites padrão ou reforce (o Sulco já
aplica rate limiting próprio no PostgreSQL para login, cadastro, recuperação, reenvio e
troca de senha).

**Configuração de SMTP (obrigatória para produção):**

Em **Project Settings → Auth → SMTP Settings** (ou **Authentication → SMTP** conforme o
painel), ative **Enable Custom SMTP** e informe host, porta (587/465), usuário, senha,
remetente (`Sulco <nao-responda@<DOMINIO>>`) e nome do remetente. Configure SPF/DKIM/DMARC
do domínio no provedor de e-mail. Sem SMTP próprio, os e-mails de confirmação/recuperação
não chegam aos usuários reais.

### 3.5. Storage

A migração `20261222000200_rls_storage.sql` já cria o bucket `avatars` e as policies.
Em **Storage** confira:

- Bucket `avatars`: **Public** ligado, limite **2 MB**, MIME permitidos `image/jpeg`,
  `image/png`, `image/webp`.
- RLS em `storage.objects`: já vem **habilitada por padrão** no Supabase (a migração não
  executa `ALTER TABLE`, apenas cria as policies). Confira em **Storage → Policies** ou com
  `select relrowsecurity from pg_class where oid = 'storage.objects'::regclass;` (deve
  retornar `true`). Leitura pública; insert/update/delete apenas quando
  `(storage.foldername(name))[1] = auth.uid()::text` (o servidor envia para
  `<user_id>/avatar-<timestamp>-<random>.<ext>`).
- O servidor valida tamanho, MIME declarado e **magic bytes** antes de enviar
  (`server/storage.mjs`), e remove o avatar anterior ao trocar/remover a foto.
- **Não** suba capas de álbum para o Storage: elas continuam na CDN da Deezer
  (`cdn-images.dzcdn.net`), economizando cota e egress.

### 3.6. Endurecer a conta do projeto

- Ative 2FA na conta Supabase e na Vercel.
- Não compartilhe o `service_role` nem a senha do banco por chat/e-mail.
- Mantenha o projeto Supabase ativo (no Free ele pode ser pausado após dias sem atividade).

## 4. Ambiente local e carga inicial de dados

### 4.1. `.env.local`

Copie `.env.example` para `.env.local` (já ignorado pelo `.gitignore`) e preencha:

```dotenv
# Servidor local
PORT=8787
NODE_ENV=development
COOKIE_SECURE=false
SULCO_SITE_URL=http://localhost:5173
SULCO_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173

# Supabase (valores reais apenas no seu .env.local / painel)
SUPABASE_URL=https://<PROJECT_REF>.supabase.co
SUPABASE_ANON_KEY=<ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
SUPABASE_DB_URL=postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@aws-<N>-<REGION>.pooler.supabase.com:6543/postgres
SUPABASE_DB_SSL_STRICT=false
SUPABASE_DB_POOL_MAX=3
```

No projeto real, `SUPABASE_DB_URL` usa `aws-2-us-east-1.pooler.supabase.com:6543` e
`postgres.uruqmdpdavpmyxpqycbl` (copie a URI exata de Connection pooling no painel).

- No PowerShell 5.1, edite o arquivo em um editor (não use `echo`/histórico para colar
  segredos). `server/env.mjs` carrega `.env.local`/`.env` automaticamente em Node local e
  **nunca imprime valores**.
- Confirme que o arquivo está ignorado: `git check-ignore -v .env.local`.
- Remova qualquer arquivo de senha solto no diretório do projeto (ex.: `senha supabase.txt`):
  mova o conteúdo para o gerenciador de senhas/`.env.local` e apague o arquivo. Ele não deve
  ser versionado nem citado em commits/logs.

### 4.2. Importar o catálogo (obrigatório)

```bash
npm install
npm run catalog:import:supabase
```

- Importa `data/albums.json` (40 álbuns, 506 faixas) de forma idempotente, reaproveitando
  validação/deduplicação/mescla de `scripts/catalog-lib.mjs`; nunca sobrescreve campos
  manuais sem `--override-manual`.
- Saída esperada na primeira execução: `Inseridos: 40 · Atualizados: 0 · Sem alteração: 0`.
  Rodar de novo deve mostrar `Inseridos: 0 · Atualizados: 0 · Sem alteração: 40`.
- Para regenerar apenas o relatório local: `npm run catalog:report:supabase`.
- O script usa `SUPABASE_DB_URL` do `.env.local` e a conexão admin (ignora RLS de
  propósito). Rode-o apenas da sua máquina/CI confiável.

### 4.3. Seed social (opcional)

O Sulco nasce sem usuários reais; as 12 personas de `scripts/seed-social.mjs` são
**dados sintéticos** de demonstração. Escolha conscientemente:

```bash
# Em dev/preview (demo habilitada): contas sintéticas usam SULCO_DEMO_PASSWORD ou sulco1234.
npm run seed:social:supabase

# Recria dados sociais (mantém catálogo) — NUNCA use depois de ter usuários reais!
npm run seed:social:supabase -- --force

# Em produção o script recusa rodar sem --allow-production; com demo desabilitada,
# as contas sintéticas recebem senhas aleatórias (sem login) e servem só como conteúdo de amostra.
npm run seed:social:supabase -- --allow-production
```

- O seed cria as contas via **Admin API** (`<username>@sulco.demo`, `email_confirm: true`,
  metadados) e insere diário, resenhas, favoritos, “quero ouvir”, listas, follows,
  curtidas, atividades e `public.meta` em uma transação.
- `--force` executa `TRUNCATE` de **todos os perfis e dados sociais** (incluindo
  `public.users`, diário, listas, follows, curtidas e atividades), preservando catálogo e
  contas `auth.users`. Com usuários reais no banco, isso apaga os perfis deles — não use.
- Em produção a conta demo e o botão “Entrar como demonstração” ficam **desligados
  automaticamente** (`isDemoDisabled()` retorna verdadeiro para `NODE_ENV=production` ou
  `VERCEL_ENV=production`). O `/api/auth/me` informa `demoEnabled: false` e o frontend
  esconde o bloco demo.
- Se não quiser dados sintéticos em produção, pule o seed: o site funciona só com o
  catálogo e os usuários reais que se cadastrarem.

## 5. Deploy na Vercel

### 5.1. Como o projeto está configurado

`vercel.json` já define:

- `framework: "vite"`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`;
- **rewrites:** `/api/(.*)` → `/api` (função `api/index.mjs`), demais rotas → `/index.html`
  (SPA);
- **headers em todas as rotas:** `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`,
  `Strict-Transport-Security: max-age=31536000; includeSubDomains` e
  **Content-Security-Policy**:
  `default-src 'self'; img-src 'self' https://cdn-images.dzcdn.net https://*.supabase.co data:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; media-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`.
  - `img-src` libera a CDN Deezer (capas) e `https://*.supabase.co` (avatares públicos do
    Storage). `connect-src 'self'` garante que o browser só fala com o próprio domínio.
  - `style-src` permite `'unsafe-inline'` por causa de estilos inline do React; não há
    scripts inline. Se adicionar analytics/fontes externas, ajuste a CSP aqui **e** em
    `server/app.mjs` (`securityHeaders`).
- **cache imutável** (`Cache-Control: public, max-age=31536000, immutable`) para
  `/assets/(.*)`;
- **função** `api/index.mjs`: `includeFiles` em um único padrão glob
  `"{data/albums.json,data/catalog-report.json,database/schema.sql}"` e `maxDuration: 30`. O schema atual da
  Vercel (CLI 69.7) exige string em `includeFiles`; um array faz o deploy falhar com
  `functions['api/index.mjs'].includeFiles should be string`;
- o Express (`server/app.mjs`) também envia os mesmos headers de segurança e
  `Cache-Control: no-store` em `/api/*`, além de `sameOriginGuard` anti-CSRF em mutações
  (Origin do mesmo host ou de `SULCO_ALLOWED_ORIGINS`).

`package.json` fixa `engines.node: "22.x"` e a função usa apenas o pool `pg`/Supabase —
**não há SQLite, seed ou reconstrução de banco em cold start**.

### 5.2. Variáveis de ambiente por ambiente

Configure em **Vercel → Project → Settings → Environment Variables** (ou `vercel env add`).
Nunca use prefixo `VITE_` em segredos.

| Variável | Local (`.env.local`) | Preview | Production | Observações |
|---|---|---|---|---|
| `SUPABASE_URL` | `https://<PROJECT_REF>.supabase.co` | URL do projeto de preview (ou o mesmo, com cuidado) | URL do projeto de produção | Obrigatória |
| `SUPABASE_ANON_KEY` | `<ANON_KEY>` | chave do projeto de preview | chave do projeto de produção | Usada só no backend |
| `SUPABASE_SERVICE_ROLE_KEY` | `<SERVICE_ROLE_KEY>` | chave do projeto de preview | chave do projeto de produção | **Secreta**; marque como sensitive na Vercel |
| `SUPABASE_DB_URL` | URI do pooler `:6543` (`aws-2-us-east-1...` no projeto real) | URI do pooler de preview | URI do pooler de produção | **Secreta**; pooler de transação, usuário `postgres.<PROJECT_REF>` |
| `SUPABASE_DB_SSL_STRICT` | `false` | `false` (ou `true` se suportado) | `false` (ou `true` após validar CA) | TLS do `pg` |
| `SUPABASE_DB_POOL_MAX` | `3` | `3` | `3` | Baixo no Free |
| `NODE_ENV` | `development` | `production` | `production` | Em produção desliga cookies inseguros e a demo |
| `COOKIE_SECURE` | `false` | `true` | `true` | Em Vercel HTTPS o padrão já é `true` |
| `SULCO_SITE_URL` | `http://localhost:5173` | `https://<preview-domain>` | `https://<DOMINIO>` | Links de e-mail/redirect; igual à Site URL do Supabase |
| `SULCO_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | origem do preview (se necessário) | `https://<DOMINIO>` (e domínio `.vercel.app` se usar ambos) | Só origens extras além do mesmo host |
| `SULCO_DISABLE_DEMO` | opcional (`true` desliga) | recomendado `true` | `true` (redundante: produção já desliga) | Bloqueia `/api/auth/demo` e botão |
| `SULCO_DEMO_PASSWORD` | opcional (padrão `sulco1234`) | opcional (se rodar seed demo) | não definir | Só para seed/demo em dev/preview |

- **Preview:** o ideal é um **segundo projeto Supabase Free** (2 projetos no Free) para não
  misturar dados de preview e produção. Se usar o mesmo projeto, saiba que previews
  escrevem no banco de produção e que a demo fica ligada em `VERCEL_ENV=preview` a menos
  que `SULCO_DISABLE_DEMO=true`. Ajuste `SULCO_SITE_URL` e Redirect URLs para o domínio de
  preview (wildcard `https://*-<TIME>.vercel.app/**`).
- **CLI:** `vercel env add NOME --environment production --sensitive --yes` (valor por stdin) ou
  `vercel env add NOME production` (interativo); para valores sensíveis prefira o painel da Vercel. Nunca cole
  segredos em comandos com histórico compartilhado. No projeto real `sulco`, as variáveis da tabela já estão
  cadastradas em Production/Preview; após alterar qualquer uma, é necessário novo deploy (`vercel --prod --yes`).

### 5.3. Publicar

**Opção A — Git (recomendado):**

1. Faça commit das alterações e envie ao GitHub (somente quando estiver pronto para publicar).
2. Na Vercel, importe o repositório (ou conecte o projeto existente ao repo).
3. O `vercel.json` cuida do build; em **Node.js Version** use 22.x.
4. Cadastre as variáveis de ambiente de Production (e Preview, se usar) **antes** do
   primeiro deploy de produção.
5. Faça o deploy (`git push` na branch de produção ou **Redeploy** no painel).

**Opção B — Vercel CLI:**

```bash
vercel whoami          # confirme a conta correta
vercel link            # vincule a pasta ao projeto
vercel env add SUPABASE_URL --environment production --no-sensitive --yes
# ... repita para as demais variáveis (ou configure no painel); use --sensitive para segredos
vercel --prod --yes
```

O domínio padrão será `https://<PROJECT>.vercel.app`; anote-o e use-o como `<DOMINIO>`
em `SULCO_SITE_URL`, Site URL/Redirect URLs e templates no Supabase. Depois de atualizar
as variáveis na Vercel, é necessário **Redeploy** para valerem.

Para domínio próprio: adicione o domínio na Vercel, configure DNS conforme instruído e
repita a atualização de `<DOMINIO>` em `SULCO_SITE_URL`, `SULCO_ALLOWED_ORIGINS`, Site URL
e Redirect URLs do Supabase (e nos templates, se tiver fixado a URL).

## 6. Verificação pós-deploy

Checklist mínimo (faça com uma conta real de teste, de preferência em janela anônima):

1. **Saúde e headers**
   - `GET https://<DOMINIO>/api/health` → `200 {"ok":true,"service":"sulco"}`.
   - `curl -I https://<DOMINIO>` (ou DevTools → Network) mostra `Content-Security-Policy`,
     `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
     `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; `/assets/*` com
     `Cache-Control: immutable`.
2. **Catálogo**
   - `/explorar` lista 40 álbuns; `/catalogo-fontes` carrega o relatório;
     `GET /api/albums?limit=1` retorna `total: 40`.
3. **Auth real**
   - `/criar-conta`: cadastrar e-mail novo → mensagem de confirmação → e-mail chega pelo
     seu SMTP → clique no link cai em `/api/auth/confirm` → sessão iniciada e redireciona
     para `/`.
   - `/entrar`: login por usuário e por e-mail; logout local; “Sair de todas as sessões”
     no modal de conta; alteração de senha com senha atual; “Encerrar outras sessões”.
   - `/esqueci-senha`: mensagem genérica; e-mail chega; link abre `/redefinir-senha`;
     nova senha forte salva e login funciona com a nova; link usado/expirado mostra a tela
     de link inválido.
   - Em produção, `/api/auth/me` deve retornar `"demoEnabled": false` e
     `POST /api/auth/demo` deve retornar 404; o botão demo não aparece em `/` nem `/entrar`.
   - Cookie `sulco_auth` com `HttpOnly`, `Secure` e `SameSite=Lax` no HTTPS.
4. **Perfil e avatar**
   - Editar nome/bio/cor; enviar avatar JPEG/PNG/WebP < 2 MB (aparece no topo/perfil);
     trocar avatar remove o arquivo antigo do bucket; tentar arquivo > 2 MB ou tipo
     inválido retorna erro amigável; remover avatar volta às iniciais.
5. **Dados e RLS**
   - Registrar audição/resenha, favoritar, “quero ouvir”, criar lista pública e lista
     privada, adicionar álbum, reordenar, seguir alguém, curtir resenha/lista.
   - Com outra conta (ou anônimo): a lista privada **não** aparece em `/listas` nem no feed
     e `GET /api/lists/<id>` retorna 404; a pública aparece.
   - `npm test` localmente continua passando (inclui RLS em PGlite, Storage, rate limit,
     CSRF/CSP, avatar, seed, importação).
6. **Logs e limites**
   - Vercel → Functions → `api` sem erros 500/503 recorrentes; Supabase → Logs (API/Auth/
     Postgres/Storage) sem erros de permissão nem picos de conexão.
   - Teste em mobile (~375–430 px) e desktop.

Se algo falhar, veja §10 (solução de problemas). Para testar localmente contra o Supabase
real:

```bash
npm run dev          # API :8787 + Vite :5173 (proxy /api)
# ou
npm run build && npm start   # http://localhost:8787 (Express serve dist/ + API)
```

## 7. Limites dos planos gratuitos e otimizações

Os limites mudam com o tempo; confirme os valores atuais em
[vercel.com/pricing](https://vercel.com/pricing) e
[supabase.com/pricing](https://supabase.com/pricing). Resumo prático:

### Vercel Hobby (gratuito)

- Destinado a projetos **pessoais/não comerciais** (fair use). Para uso comercial/monetizado
  ou equipe, é necessário o plano Pro.
- Inclui, tipicamente: **100 GB** de Fast Data Transfer/mês, **1 milhão** de Edge Requests/mês,
  **100 GB-horas** de execução de funções/mês, 1 build concorrente, funções de até 60 s
  (aqui `maxDuration: 30`), 1 GB de memória por função, deploys diários limitados e SSL
  grátis em `*.vercel.app`.
- **Implicações:** o frontend é estático na CDN (barato); a API é uma única função que
  atende todo o tráfego. Cold start é rápido (sem SQLite/seed), mas cada request consome
  tempo de função — otimizações: pool pequeno, cache de claims de token em memória,
  capas na CDN Deezer (não gastam banda da Vercel/Supabase), assets com cache imutável.

### Supabase Free (gratuito)

- **Banco:** ~500 MB de PostgreSQL; suficiente para o catálogo (40 álbuns, 506 faixas) e
  milhares de usuários/interações (os dados sociais do seed ocupam poucos MB).
- **Storage:** ~1 GB e pouca banda de egress; com avatares limitados a 2 MB, cabem
  centenas de fotos (e o servidor remove a anterior a cada troca). Capas de álbum **não**
  entram no Storage (ficam na Deezer).
- **Auth:** dezenas de milhares de usuários ativos mensais (MAU) no Free; e-mails com
  SMTP próprio (o SMTP embutido é só para testes/equipe). Confira os limites de rate
  limits do GoTrue.
- **Conexões:** limite de conexões do Postgres é compartilhado; use o **pooler de
  transação (6543)** com `SUPABASE_DB_POOL_MAX=3` para não esgotar conexões com instâncias
  serverless concorrentes.
- **Projeto pausado por inatividade:** projetos Free podem ser pausados após ~7 dias sem
  atividade; reative no painel (ou faça upgrade para Pro para evitar pausa).
- **Backups automáticos/PITR:** não fazem parte do Free (ver §8).
- **Edge Functions/Realtime:** não usados pelo Sulco.

### Otimizações já aplicadas

- Índices PostgreSQL em todas as consultas quentes (`diary_entries` por usuário/álbum/data,
  `activities` por data/usuário/lista, `lists` públicas, `favorites`, `want`, `follows`,
  `entry_likes`, `list_likes`).
- Paginação/limites na API (`/api/albums` limita 24 por padrão e no máximo 60; feed/diário
  com `limit`/`offset`).
- Cache em memória de claims de access token (hash SHA-256, até 60 s) evita chamadas ao
  GoTrue a cada request.
- Rate limiting compartilhado no Postgres (`private.rate_limits`) em vez de memória por
  instância; limpeza periódica recomendada (§7.1).
- Upload de avatar com limite de 2 MB, validação de magic bytes, remoção do arquivo
  anterior e `cacheControl` longo no bucket (URLs com nome único por upload).

### 7.1. Limpeza de rate limits (opcional, recomendado)

`private.rate_limits` cresce conforme chaves de IP/login. Agende a limpeza diária pelo
**Database → Extensions** habilitando `pg_cron` e rodando uma vez no SQL Editor:

```sql
select cron.schedule(
  'sulco-rate-limit-cleanup',
  '15 4 * * *',
  $$select private.cleanup_rate_limits();$$
);
```

Alternativamente, rode `select private.cleanup_rate_limits();` manualmente de tempos em tempos.

## 8. Backup e recuperação

### O que precisa de backup

| Item | Onde vive | Backup no Free | Observação |
|---|---|---|---|
| Catálogo + dados de usuários (perfis, diário, listas, follows, atividades, meta) | PostgreSQL `public` | Manual (§8.1) | Reimportável a partir de `data/albums.json` para o catálogo |
| Rate limits | PostgreSQL `private.rate_limits` | Não necessário | Efêmero; pode ser recriado |
| Contas e senhas (hash) | Supabase Auth (`auth.users`) | Manual via Admin API/export ou backup pago | Senhas não são exportáveis; em recuperação total os usuários podem redefinir senha |
| Avatares | Supabase Storage `avatars` | Manual (§8.2) | São pequenos e re-enviáveis; opcional |
| Código, catálogo curado, relatório | Git (`data/albums.json`, `data/catalog-report.json`) | Versionado | Fonte da verdade do catálogo |

### 8.1. Backup manual do PostgreSQL (Free)

Use a conexão **direta** ou de **sessão** (porta 5432; a de transação 6543 não é adequada
para `pg_dump`). Com o cliente PostgreSQL (`pg_dump`/`psql`) instalado:

```bash
# Estrutura + dados de public e private (inclui perfis e dados sociais)
pg_dump "postgresql://postgres:<DB_PASSWORD>@db.<PROJECT_REF>.supabase.co:5432/postgres" \
  --schema=public --schema=private --no-owner --no-privileges \
  -f sulco-backup-$(date +%Y%m%d).sql
```

- Guarde o arquivo **criptografado/fora do repositório**; nunca commite dumps (contêm
  dados pessoais).
- No Windows, use o PostgreSQL client instalado ou o Supabase CLI (`supabase db dump
  --db-url ...`); o dump acima também pode ser gerado por um container oficial do
  PostgreSQL se você não tiver o cliente local.
- **Não** faça dump/restore manual do schema `auth` por SQL — o GoTrue gerencia essas
  tabelas e um restore parcial pode corromper sessões. Em plano pago, os backups diários
  do Supabase cobrem Auth + banco. No Free, mantenha uma exportação periódica da lista de
  usuários da Auth via Admin API (e-mails, ids, metadados) apenas para contingência; se
  precisar recriar contas, os usuários podem usar “Esqueci minha senha” após recadastro
  assistido.
- **Antes de operações destrutivas** (`seed:social:supabase -- --force`, mudanças de
  schema), faça um dump novo.

### 8.2. Backup e restauração dos avatares

- **Backup:** use o Supabase CLI (`supabase storage cp -r ss:///avatars ./backup-avatars`
  com as credenciais do projeto) ou um script pontual via Storage API/`service_role`
  listando os objetos do bucket `avatars` e baixando-os. Guarde fora do repositório.
- **Restauração:** recrie o bucket `avatars` pelas migrações (já configuram limite e MIME)
  e reenvie os arquivos mantendo o caminho `<user_id>/<arquivo>`; o campo
  `public.users.avatar_path` guarda o caminho relativo de cada avatar.

### 8.3. Recuperação de desastre (passo a passo)

1. Crie um novo projeto Supabase (ou use o mesmo, se o incidente foi só de dados).
2. Aplique as duas migrações de `supabase/migrations/` (SQL Editor ou CLI).
3. Restaure o dump no banco novo:

   ```bash
   psql "postgresql://postgres.<PROJECT_REF>:<DB_PASSWORD>@<HOST>:5432/postgres" \
     -f sulco-backup-YYYYMMDD.sql
   ```

   Se o dump foi feito só com dados (`--data-only`), aplique as migrações antes; se tinha
   estrutura, revise conflitos de trigger/policies (as migrações são idempotentes e podem
   ser reaplicadas depois).
4. Reaplique as migrações `20261222000100_schema.sql` e `20261222000200_rls_storage.sql`
   para garantir grants, policies, bucket e trigger no lugar (idempotentes).
5. Reimporte o catálogo se necessário: `npm run catalog:import:supabase` (idempotente).
6. Restaure os avatares (§8.2) e confira `public.users.avatar_path`.
7. Atualize `.env.local`/Vercel com a nova `SUPABASE_URL`, chaves e `SUPABASE_DB_URL`;
   atualize Site URL/Redirect URLs/templates no novo projeto; redeploy.
8. Valide com o checklist do §6 e rode `npm test` localmente.
9. Para exclusão acidental de dados no Free sem backup: o catálogo é reconstruível; dados
   sociais de usuários só voltam de dump. Por isso, estabeleça rotina (ex.: dump semanal
   manual ou upgrade para Pro com backups diários/PITR).

**Objetivos sugeridos:** RPO de 24 h (ou 7 dias no Pro) e RTO de 1–2 h; teste uma
restauração completa em um projeto de staging ao menos uma vez antes de abrir para muitos
usuários.

## 9. Migração para planos pagos

### Vercel Pro

- Necessário para uso comercial/equipe, limites maiores de banda/funções, mais builds
  concorrentes, suporte e recursos de observabilidade.
- **Nenhuma mudança de código é necessária** para subir de plano: os mesmos `vercel.json`,
  função e variáveis continuam valendo. Após o upgrade, monitore uso e, se necessário,
  aumente `maxDuration`/memória no `vercel.json` (limites do Pro são maiores).
- Configure domínio próprio (já suportado no Hobby, mas inclua `SULCO_SITE_URL`,
  `SULCO_ALLOWED_ORIGINS` e as URLs do Supabase) e alertas de gastos.

### Supabase Pro (e add-ons)

- O Pro remove a pausa por inatividade, amplia banco/storage/egress/conexões e inclui
  **backups diários** (com opção de PITR como add-on). Habilite backups/PITR logo após o
  upgrade e teste uma restauração.
- Aumente o compute se necessário (monitore CPU/IO/conexões em **Reports → Database**).
  Com mais conexões disponíveis, ainda use o pooler de transação no serverless; pode
  subir `SUPABASE_DB_POOL_MAX` gradualmente (ex.: 5–10) conforme concorrência.
- Ative `SUPABASE_DB_SSL_STRICT=true` após validar o certificado no ambiente (se o pooler
  exigir CA específica, configure `ssl` no pool em `server/db.mjs`).
- Considere **SMTP transacional pago** e domínio próprio no remetente para melhorar
  entregabilidade; monitore bounces/reclamações.
- Opcional: **custom domain** do Supabase (add-on) para usar `api.<DOMINIO>` no lugar de
  `*.supabase.co` — se fizer isso, adicione o novo domínio em `img-src` da CSP
  (`vercel.json` e `server/app.mjs`) e em `SUPABASE_URL`.
- Ative log drains/alertas, 2FA obrigatório na organização e revisão periódica de chaves
  (rotacione `service_role`/senha do banco se houver suspeita).

### Roteiro de upgrade sem downtime

1. Faça backup manual extra antes das mudanças.
2. Upgrade Vercel → Supabase (ou na ordem que preferir; independentes).
3. No Supabase, habilite backups/PITR e confirme que o projeto não será mais pausado.
4. Ajuste variáveis (se necessário), faça um redeploy de produção e rode o checklist §6.
5. Atualize DNS/domínio e templates de e-mail, se houver troca de domínio.
6. Monitore uma semana de logs/uso e revise limites.

## 10. Solução de problemas

| Sintoma | Causa provável | Ação |
|---|---|---|
| `503 Serviço temporariamente indisponível` em `/api/*` | Variável Supabase ausente ou banco inacessível | Confira as envs na Vercel (Production **e** Preview) e faça Redeploy; veja logs da função. |
| `password authentication failed` / `ECONNREFUSED` no banco | Senha não codificada na URI, pooler errado ou projeto pausado | URL-encode da senha; use porta 6543 e usuário `postgres.<PROJECT_REF>`; reative o projeto no painel. |
| Cadastro retorna 409 com e-mail novo | E-mail já existe na Auth ou username já usado | A mensagem é genérica de propósito (anti-enumeração); tente outro username/e-mail ou recupere a conta. |
| Login retorna “Confirme seu e-mail antes de entrar” | Confirmação de e-mail pendente | Reenvie em `/confirmar-email`; verifique SMTP e templates. |
| E-mail de confirmação/recuperação não chega | SMTP embutido bloqueado/limitado ou template errado | Configure SMTP próprio (§3.4); verifique spam/SPF/DKIM; confirme Site URL e Redirect URLs. |
| Link de e-mail cai em `localhost` ou na página do Supabase | Site URL/Redirect URLs/templates desatualizados | Ajuste Site URL e Redirect URLs no Supabase e os templates para `{{ .SiteURL }}/api/auth/confirm?...`; confira `SULCO_SITE_URL`. |
| Link de confirmação/recuperação mostra “link inválido” | Token expirado/usado ou `type` divergente | Solicite novo link; confirme `type=email` no template de cadastro e `type=recovery` no de senha. |
| `/redefinir-senha` mostra link inválido mesmo logado | Sessão normal (sem `rc`/`amr recovery`) | É o comportamento esperado: solicite um novo link em `/esqueci-senha`. |
| `invalid_username` em seed/trigger | Username fora de `^[a-z0-9_]{3,20}$` | Corrija o username (o seed usa `lua`, 3 letras). |
| `permission denied for table ...` | Migração de RLS/grants não aplicada ou ordem errada | Reaplique as duas migrações na ordem; confirme RLS e policies. |
| `must be owner of table objects` (SQLSTATE 42501) ao rodar a 2ª migração | Supabase bloqueia `ALTER TABLE` no schema `storage`; a RLS de `storage.objects` já está ligada por padrão | Use a versão atual de `20261222000200_rls_storage.sql` (sem `alter table storage.objects enable row level security`) e reaplique; as policies são criadas normalmente. Se copiou uma versão antiga, remova essa linha. |
| Upload de avatar retorna 403 | Policies de Storage/bucket ausentes ou pasta ≠ id do usuário | Reaplique `20261222000200_rls_storage.sql`; confira bucket `avatars` e RLS em `storage.objects`. |
| Upload 413/415 | Arquivo > 2 MB ou tipo inválido (inclusive magic bytes) | Use JPEG/PNG/WebP até 2 MB; o frontend e o backend validam. |
| Muitas conexões no Postgres | Pool alto × muitas instâncias ou uso de conexão direta | Use pooler 6543, `SUPABASE_DB_POOL_MAX=3`, monitore no Supabase. |
| Muitos 429 no login/cadastro | Rate limiting por IP/login (esperado) | Aguarde a janela (10 tentativas/10 min no login; 5 cadastros/hora por IP); limpe `private.rate_limits` se necessário em teste. |
| Demo aparece em Preview | `VERCEL_ENV=preview` não desliga a demo automaticamente | Defina `SULCO_DISABLE_DEMO=true` no Preview. |
| `.env.local` não carregado em script | Rodando fora da raiz ou variável já definida no ambiente | Rode via `npm run ...` na raiz; `server/env.mjs` não sobrescreve variáveis já presentes e não roda quando `VERCEL` está definido. |
| CSP bloqueia nova imagem/script | Recurso externo não listado | Ajuste a CSP em `vercel.json` **e** `server/app.mjs`; evite `unsafe-inline` em scripts. |
| Deploy falha com `functions['api/index.mjs'].includeFiles should be string` | `includeFiles` em array no `vercel.json` | Use um único glob string: `"{data/albums.json,data/catalog-report.json,database/schema.sql}"`. |
| `tenant/user not found` ou `password authentication failed` no banco | Host/usuário do pooler incorretos (ex.: `aws-0` em vez de `aws-2`) ou senha sem URL-encode | Copie a URI exata de Connection pooling no painel: `aws-2-us-east-1.pooler.supabase.com:6543`, usuário `postgres.<PROJECT_REF>`. |
| `RangeError: Invalid time value` ao ler `verified_at` / reimportar catálogo | Parser `timestamptz` não aceitava offset `+00` devolvido pelo PostgreSQL | Corrigido em `server/db.mjs` (normaliza `+00` → `+00:00`); regressão em `tests/db-parsers.test.mjs`. |
| `npm start` falha com erro de sintaxe em `server/index.mjs` | Importava `ROOT` inexistente de `paths.mjs` | Corrigido para `import './paths.mjs';` (apenas garante o carregamento do ambiente). |
| Latência alta em `/api/albums`, `/api/landing`, `/api/users/:username` | Consultas N+1 (uma ida ao banco por álbum/lista/usuário) multiplicadas pela latência do pooler | `server/helpers.mjs` e `server/api.mjs` passaram a usar consultas em lote (`getAlbumSummaries`, `getListSummaries`, `getEntriesByIds`, `getUserCards`); `/api/albums` local caiu de ~23,7 s para ~0,9–1,5 s e em produção responde em ~0,2–0,4 s. |

## 11. Checklist de segurança antes de abrir para usuários reais

- [ ] `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_DB_URL` somente no servidor/Vercel (sem `VITE_`), marcadas como sensitive.
- [ ] `.env.local` ignorado pelo Git; nenhum arquivo de senha/token no diretório do repositório.
- [ ] As duas migrações aplicadas; RLS habilitada em todas as tabelas públicas e em `storage.objects`; bucket `avatars` público com 2 MB/MIME restritos e policies por pasta.
- [ ] Site URL, Redirect URLs e templates de e-mail com `token_hash` configurados; SMTP próprio ativo e testado.
- [ ] Em produção: `/api/auth/me` retorna `demoEnabled: false`; `POST /api/auth/demo` retorna 404; sem seed demo com senha conhecida.
- [ ] Headers de segurança (CSP/HSTS/nosniff/frame/referrer/permissions) presentes no HTML e na API; Assets com cache imutável.
- [ ] Confirmação de e-mail obrigatória; senha mínima 10; recuperação/alteração de senha e “sair de todas as sessões” testadas.
- [ ] Listas privadas invisíveis para terceiros/anônimos no feed, busca, perfil e acesso direto.
- [ ] `npm test` passando (RLS, Storage, rate limiting compartilhado, CSRF/CSP, avatar, seed, importação) e `npx tsc --noEmit`/`npm run build` ok.
- [ ] Backup manual inicial do banco e rotina definida; 2FA nas contas Vercel/Supabase; chaves guardadas em gerenciador de senhas.
- [ ] Monitoramento básico: logs da função na Vercel, logs do Supabase, uso de banco/storage/egress.

## 12. Referência rápida de comandos

```bash
# Desenvolvimento local (contra o Supabase do .env.local)
npm install
npm run catalog:import:supabase     # importa catálogo (idempotente)
npm run seed:social:supabase        # opcional: seed sintético (dev/preview)
npm run dev                         # API :8787 + Vite :5173
npm run build && npm start          # build + servidor local em :8787
npm test                            # testes (node:test + PGlite/fake provider)
npx tsc --noEmit                    # checagem de tipos

# Relatório local do catálogo (sem banco)
npm run catalog:report:supabase

# Vercel (se usar CLI)
vercel env add <NOME> --environment production --sensitive --yes  # valor por stdin/painel
vercel --prod --yes
```

Documentos relacionados: [`README.md`](README.md), [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md),
[`BUGS_AND_SECURITY.md`](BUGS_AND_SECURITY.md), [`CHANGELOG.md`](CHANGELOG.md) e
[`docs/RELATORIO_CATALOGO.md`](docs/RELATORIO_CATALOGO.md).
