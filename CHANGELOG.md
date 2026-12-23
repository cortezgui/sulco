# Changelog

Todas as mudanças relevantes do projeto Sulco são registradas aqui. O formato segue, de modo simplificado,
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [2026-12-23] — Push, deploy automático e validação dos fluxos de Auth

### Adicionado

- **Push e auto-deploy:** commits locais enviados ao `origin/main` (`569750b` e seguintes). O projeto Vercel `sulco` já estava conectado ao GitHub `cortezgui/sulco` (`Production Branch: main`); o push disparou deployment automático de produção (`READY`). `vercel git connect` confirmou a conexão existente.
- **Validação de Auth em produção (com tokens reais da Admin API):** `GET /api/auth/confirm?token_hash=...&type=signup` → 302 `/` com cookie `HttpOnly; Secure; SameSite=Lax` e perfil criado; login por username/senha → 200; logout limpa o cookie; `type=recovery` → 302 `/redefinir-senha`, `/api/auth/me` com `recovery:true`; `POST /api/auth/reset-password` → 200, flag removida, senha antiga rejeitada (401) e login com a nova aceito (200); `forgot-password` e `resend-confirmation` → 200 com mensagem genérica. Usuário temporário removido; contagens restauradas (12 perfis/12 auth users/176 audições/12 listas).

### Identificado / pendente

- **`FUN-004` — cadastro real bloqueado por falha de SMTP no Supabase:** `POST /api/auth/register` retorna `502 auth_error`; chamada direta ao GoTrue retorna `500 unexpected_failure "Error sending confirmation email"` e nenhum usuário é criado. É necessário configurar/validar o SMTP próprio no painel do Supabase e repetir o cadastro com e-mail real para validar também a entrega e os templates com `token_hash`. Detalhes em `BUGS_AND_SECURITY.md` e `DEPLOYMENT.md` §0.

## [2026-12-23] — Supabase real + Vercel integrados em produção

### Adicionado

- **Projeto Supabase real:** `uruqmdpdavpmyxpqycbl` com as duas migrations aplicadas (schema `private`, tabelas públicas com RLS, bucket público `avatars` com 4 policies, trigger de perfil e rate limiting). Conexão validada pelo pooler transacional `aws-2-us-east-1.pooler.supabase.com:6543` com usuário `postgres.uruqmdpdavpmyxpqycbl` (os hosts `aws-0`/`aws-1` e o usuário sem o sufixo do ref falham com `tenant/user not found`).
- **Catálogo e seed no Supabase real:** importação idempotente dos 40 álbuns (506 faixas) e seed social em modo de produção (`--allow-production`): 12 personas sintéticas com senhas aleatórias, 176 audições (57 resenhas), 70 favoritos, 53 “quero ouvir”, 12 listas (78 itens; 11 públicas + 1 privada), 53 follows, 399 curtidas em resenhas e 57 em listas. `POST /api/auth/demo` retorna 404 (demo desligada).
- **Variáveis na Vercel:** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (sensitive), `SUPABASE_DB_URL` (sensitive), `SUPABASE_DB_SSL_STRICT`, `SUPABASE_DB_POOL_MAX` em Production/Preview; `SULCO_SITE_URL`, `SULCO_ALLOWED_ORIGINS` e `SULCO_DISABLE_DEMO=true` em Production; `COOKIE_SECURE=true` em Production/Preview.
- **Deploy de produção:** `https://sulco-three.vercel.app` publicado via `vercel --prod` com o código BFF + Supabase.
- **Testes:** `tests/db-parsers.test.mjs` cobrindo parsers `timestamptz` (offset `+00`) e `timestamp`; suíte com **52/52** testes.
- **E2E real (local e produção):** login por usuário, cookie `HttpOnly; Secure; SameSite=Lax`, `/api/auth/me`, `PATCH /api/me`, criação de lista privada e item, audição/resenha, upload/remoção de avatar no Storage, MIME inválido rejeitado, 404 anônimo em lista privada, logout limpando o cookie e revogando o refresh token (400 no Supabase). Usuários temporários e objetos removidos; seed intacto (12 perfis, 176 audições, 57 resenhas, 12 listas).

### Corrigido

- `server/db.mjs`: parser de `timestamptz` (OID 1184) agora normaliza offset `+00` para `+00:00` antes de `new Date()`, evitando `RangeError: Invalid time value` ao reler `verified_at` e ao reimportar o catálogo.
- `server/index.mjs`: removido import inválido `{ ROOT: _ROOT }` de `paths.mjs` (causava erro de sintaxe em `npm start`); substituído por `import './paths.mjs';`.
- `server/helpers.mjs` + `server/api.mjs`: consultas aos álbuns, listas, usuários e diário foram agrupadas em lote (`getAlbumSummaries`, `getAlbumSummariesByIds`, `getListSummaries`, `getEntriesByIds`, `getUserCards`), eliminando consultas N+1; `/api/albums` local caiu de ~23,7 s para ~0,9–1,5 s e em produção responde em ~0,2–0,4 s.
- `vercel.json`: `includeFiles` passou de array para um único glob string (`"{data/albums.json,data/catalog-report.json,database/schema.sql}"`), exigido pelo schema da Vercel (CLI 69.7); antes o deploy falhava com `functions['api/index.mjs'].includeFiles should be string`.

### Pendências e limitações

- **Painel do Supabase / SMTP:** SMTP próprio ainda não funcional em 2026-12-23 (ver `FUN-004` e seção acima); configurar/validar antes de liberar cadastros reais. Confirmar também Site URL/Redirect URLs (`https://sulco-three.vercel.app/**`, `http://localhost:5173/**`, `http://localhost:8787/**`) e templates com `token_hash`.
- **Deploy automático por Git:** pendência resolvida em 2026-12-23 — repositório conectado e auto-deploy validado (ver seção acima).
- **Logout e JWT:** o logout limpa o cookie e revoga o refresh token, mas o access token JWT já emitido continua válido até expirar se for reenviado manualmente (comportamento stateless do Supabase Auth).
- **Cache de CDN:** a URL pública de um avatar removido pode continuar retornando 200 por algum tempo devido ao cache da CDN; o objeto já foi removido do bucket.

## [2026-12-22] — Migração para Vercel + Supabase (Auth, PostgreSQL, RLS e Storage)

### Adicionado

- **Banco PostgreSQL/Supabase:** migrações idempotentes `supabase/migrations/20261222000100_schema.sql` (schema `private`, `meta`, catálogo, `public.users` uuid ligado a `auth.users`, diário, favoritos, “quero ouvir”, listas, itens, curtidas, follows, atividades, índices, trigger `on_auth_user_created`/`handle_new_user()`, tabela/funções de rate limiting) e `20261222000200_rls_storage.sql` (grants mínimos, RLS e policies em todas as tabelas públicas, RLS/policies/bucket público `avatars` com limite 2 MB e MIME JPEG/PNG/WebP restritos à pasta do usuário).
- **Backend BFF:** `server/db.mjs` reescrito com `pg` (parsers, pool via pooler Supavisor 6543, `withAnon`/`withUser`/`withAdmin`, `SET LOCAL ROLE` + claims JWT por transação para RLS real, `hitRateLimit`/`clearRateLimit` no PostgreSQL); `server/supabase.mjs` (Auth/Storage: signup, login, verifyOtp, refresh, getClaims com cache, logout local/others/global, senha, recuperação/reenvio, upload/remoção de avatar); `server/auth.mjs` (cookie BFF `sulco_auth` HttpOnly/Secure/SameSite=Lax com refresh no servidor, recovery flag, self-heal de perfil, demo desligável); `server/storage.mjs` (validação de avatar por magic bytes/tamanho/MIME); `server/env.mjs`, `server/constants.mjs`, `server/legacy-password.mjs`, `server/sqlite-db.mjs`.
- **Rotas de conta:** cadastro com confirmação de e-mail, login por usuário/e-mail, confirmação via `GET /api/auth/confirm` (token_hash), recuperação (`forgot-password`/`reset-password`), reenvio de confirmação, alteração de senha, encerrar outras sessões (`DELETE /me/sessions`), sair de todas as sessões (`POST /auth/logout-all`), upload/remoção de avatar (`POST`/`DELETE /me/avatar`).
- **Frontend:** páginas `ConfirmEmailPage`, `ForgotPasswordPage`, `ResetPasswordPage` e rotas; `Avatar` com suporte a imagem do Storage; `ProfilePage` com upload/remoção de avatar e modal “Conta e segurança”; `RegisterPage` com fluxo de confirmação/reenvio; `LoginPage`/`LandingPage` leem `demoEnabled`; `AuthContext` expõe `demoEnabled` e `recovery`.
- **Scripts:** `scripts/import-catalog-pg.mjs` (importador idempotente do catálogo no PostgreSQL, reaproveitando validação/merge do pipeline legado; `--report-only`, `--override-manual`); `scripts/seed-supabase.mjs` (12 personas sintéticas via Admin API + dados sociais no PostgreSQL; `--force`, `--allow-production`; senhas aleatórias quando demo desligada); scripts npm `catalog:import:supabase`, `catalog:report:supabase`, `seed:social:supabase`.
- **Testes (50 no total):** harness `tests/pglite-server.mjs` (PGlite WASM + provedor falso), `tests/rls.test.mjs` (8 testes de RLS/trigger/Storage/rate limit), `tests/security.test.mjs` reescrito (8 testes de API/BFF/CSRF/CSP/avatar/recuperação), `tests/import-pg.test.mjs` (4 testes de importação PostgreSQL, incluindo catálogo real de 40 álbuns e idempotência), `tests/seed-pg.test.mjs` (3 testes do seed Supabase).
- **Configs e documentação:** `.env.example` com todas as variáveis (sem valores reais), `vercel.json` com CSP/headers de segurança, cache imutável de assets, rewrites e `includeFiles`; `DEPLOYMENT.md` (arquitetura Vercel+Supabase, Auth/Storage/SQL/RLS, templates de e-mail, variáveis por ambiente, deploy, limites Free, backup/recuperação, upgrade pago, troubleshooting).

### Alterado

- **Runtime da API migrado de SQLite para PostgreSQL + Supabase Auth/Storage:** `server/api.mjs`, `server/helpers.mjs`, `server/app.mjs`, `server/index.mjs` e `api/index.mjs` são assíncronos, usam o pool `pg`/Supabase e não abrem SQLite, não rodam seed nem reconstroem banco em cold start. SQLite (`node:sqlite`) permanece apenas em scripts/testes legados de catálogo/seed.
- **Segurança HTTP:** headers de segurança nos estáticos da Vercel (`vercel.json`) e no Express; CSP com `img-src` para `cdn-images.dzcdn.net` e `https://*.supabase.co`, `connect-src 'self'`; cookie de sessão `sulco_auth` em BFF (sem SDK Supabase no browser nem tokens em `localStorage`); `sameOriginGuard` mantido para mutações; `trust proxy` na Vercel para IP real no rate limiting.
- **Rate limiting:** substituído o contador em memória por contador atômico no PostgreSQL (`private.rate_limits`/`private.hit_rate_limit`), compartilhado entre instâncias serverless.
- **Demo:** desligada automaticamente em produção (`NODE_ENV=production`/`VERCEL_ENV=production`) e por `SULCO_DISABLE_DEMO=true`; `/api/auth/me` informa `demoEnabled` e `recovery`; seed social em produção exige `--allow-production` e não cria contas com senha conhecida quando a demo está desligada.
- **Listas privadas:** feed, resumos, itens e atividades de listas privadas restritos ao dono também no banco via RLS; atividades de lista privada não são criadas e são removidas ao privatizar a lista; seed só cria atividade para listas públicas.
- **Seeds/scripts legados:** `scripts/seed-social.mjs` exporta dados/helpers reaproveitados pelo seed Supabase; username `lu` alterado para `lua` (mínimo de 3 caracteres); `scripts/catalog-lib.mjs` ganhou `stableStringify` para comparação estável de JSONB; `tests/import.test.mjs` atualizado para os módulos legados.
- **Perfil:** username deixou de ser editável diretamente; alterações de perfil usam apenas `display_name`, `bio`, `avatar_color`, `avatar_path` (grants de coluna + RLS).

### Corrigido

- `scripts/import-catalog-pg.mjs`: placeholders do `INSERT` em `public.albums` (`$2..$34`) e comparação de JSONB sensível à ordem das chaves (falso “updated” em reexecuções).
- `tests/security.test.mjs` e `server/api.mjs`: erros de autenticação/permissão e fluxos de recuperação ajustados ao provedor Supabase.
- `ResetPasswordPage`: sessão logada comum não vê mais o formulário de redefinição (backend já bloqueava com 403); `/api/auth/me` informa `recovery` para a UI.
- `vercel.json`: `includeFiles` inclui explicitamente `data/albums.json`, `data/catalog-report.json` e `database/schema.sql`.
- `supabase/migrations/20261222000200_rls_storage.sql`: removido `alter table storage.objects enable row level security` — o Supabase bloqueia `ALTER TABLE` no schema `storage` (SQLSTATE 42501 `must be owner of table objects`) e já mantém RLS habilitada em `storage.objects` por padrão; as policies de Storage continuam sendo criadas. O bootstrap do PGlite (`tests/pglite-server.mjs`, `tests/rls.test.mjs`) passou a habilitar RLS em `storage.objects` para reproduzir o Supabase.
- Correções de segurança da Fase 1 (commit `de021d8` local): backup SQLite, SEC-005 em SQLite, senha mínima 10 com blocklist, `.gitignore` e registro em `BUGS_AND_SECURITY.md`.

### Observações e limitações desta entrega

- **Não publicado (naquele momento; superado em 2026-12-23):** commit local apenas; sem push ao GitHub e sem deploy na Vercel. A produção naquele momento ainda rodava a versão anterior em SQLite efêmero; a integração real com Supabase e o deploy ocorreram em 2026-12-23 (seção acima).
- **Integração real (superada em 2026-12-23):** quando desta entrega, migrations, RLS, Auth/Storage e seed haviam sido validados apenas com PGlite/provedor falso; em 2026-12-23 foram aplicados no projeto Supabase real e validados em produção (seção acima). SMTP/templates e URLs de Auth seguem como pendência manual no painel.
- **SMTP próprio é obrigatório em produção** (o SMTP embutido do Supabase tem limite baixo).
- `seed:social:supabase -- --force` trunca todos os perfis/dados sociais (incluindo usuários reais); usar somente sem usuários reais.
- Planos gratuitos têm limites (Vercel Hobby não comercial; Supabase Free com pausa por inatividade e sem backup automático/PITR); caminhos de upgrade, backup e recuperação em `DEPLOYMENT.md`.
- Nenhum segredo foi lido ou impresso nesta fase; naquele momento `.env.local` continha apenas `VERCEL_OIDC_TOKEN` (as chaves do Supabase foram configuradas depois, em 2026-12-23).

## [2026-12-21] — Deploy na Vercel (plano gratuito / Hobby)

### Adicionado
- Suporte a deploy serverless gratuito na Vercel: `vercel.json` (build Vite, saída `dist/`, rewrite `/api/*` → função, fallback SPA, `includeFiles` de `data/**` e `database/**`, `maxDuration` 30 s) e `api/index.mjs` (entrypoint que reconstrói o SQLite em `/tmp` a cada cold start a partir dos arquivos versionados: schema + catálogo + seed social).
- `server/paths.mjs`: resolver robusto da raiz do projeto (procura `data/albums.json` + `database/schema.sql` a partir do cwd e da localização do bundle), necessário porque o empacotamento serverless invalida `import.meta.url` como referência de diretório.
- `server/app.mjs`: `createApp(db, { distDir })` extraído do servidor local e reutilizado pela função serverless (`distDir: null` = modo somente API).
- `engines.node` fixado em `22.x` (runtime da Vercel com `node:sqlite` nativo e sem flag) e `.vercel/` adicionado ao `.gitignore`.
- Seção “Deploy na Vercel” no README com limitações do plano gratuito.

### Observações
- Testado localmente por simulação de cold start (banco novo em diretório temporário, cwd fora do projeto): importação de 40 álbuns, seed de 12 usuários, login demo, diário, feed, busca e transparência respondendo; `npm test` 27/27, `tsc --noEmit` e `npm run build` ok; servidor local (`npm start`) verificado após o refactor.
- Limitação registrada: no plano gratuito o disco é efêmero — dados criados por usuários persistem só enquanto a função está quente; a conta demo `marina / sulco1234` sempre funciona porque o banco é reconstruído a cada cold start.

## [2026-12-21] — Entrega inicial completa

### Adicionado — Análise e catálogo
- Leitura integral do briefing em PDF e análise das referências (Spotify, Backloggd, Letterboxd) com identidade original “Sulco” (`docs/ANALISE_REFERENCIAS.md`).
- Snapshots brutos versionados de fontes públicas autorizadas, coletados em 2026-12-21: Deezer + iTunes (`data/raw/deezer-itunes-2026-12-21.json`) e MusicBrainz (`data/raw/musicbrainz-2026-12-21.json`).
- Pipeline de catálogo: `scripts/catalog-curation.mjs`, `scripts/build-catalog.mjs`, `scripts/catalog-lib.mjs`, `scripts/validate-catalog.mjs`, `scripts/import-catalog.mjs`, `scripts/fetch-catalog.mjs`, `scripts/reset-db.mjs`.
- `data/albums.json`: **40 álbuns** (24 internacionais + 16 brasileiros), **506 faixas** na ordem, **32,6 h**, **51 gêneros** com fonte por gênero, **12 escolhas editoriais**; 0 erros de validação, 0 duplicatas.
- `data/catalog-report.json`: cobertura por campo, listas de ausentes, conflitos, duplicatas, décadas, fontes e limitações conhecidas.
- Regras documentadas de precedência (curadoria/manual > MusicBrainz > Deezer/iTunes), de data original (`data_quality.release_date_rule` / `release_date_precision`) e de seleção do release canônico do MusicBrainz; trilha de auditoria por álbum (`manual_fields`, `data_quality.conflicts`, `data_quality.missing_fields`).
- Sincronização via APIs públicas autorizadas com rate limit, validação antes de gravar, proteção de campos manuais e tracklist atômica (`--slug`, `--dry-run`, `--override-manual`).

### Adicionado — Aplicação
- Banco SQLite (`database/schema.sql`, `node:sqlite`) com catálogo externo separado de usuários/interações e seed social sintético (12 usuários; conta demo `marina` / `sulco1234`; 176 audições, 57 resenhas, 70 favoritos, 53 “quero ouvir”, 12 listas, 58 follows, 438 curtidas em resenhas, 57 em listas).
- API Express 5 (`server/`): autenticação por sessão em cookie `HttpOnly` com `scrypt`; rotas de landing, catálogo/transparência, álbuns, artistas, busca, listas, comunidade, perfis, feed, diário, estatísticas, biblioteca, favoritos, recomendações e edição de perfil.
- Frontend React 19 + Vite 7 + TypeScript + React Router 7 + TanStack Query 5, com 17 páginas: Landing, Explorar, Busca, Álbum, Artista, Listas, Detalhe da lista, Comunidade, Perfil, Feed, Diário, Estatísticas, Biblioteca, Favoritos, Transparência do catálogo, Entrar, Criar conta (e 404).
- Identidade visual própria: tema escuro quente, coral/lime, fontes Bricolage Grotesque/Instrument Serif/DM Sans/DM Mono auto-hospedadas, motivos de sulco de vinil, capas grandes, layout editorial responsivo (barra lateral no desktop, navegação inferior no mobile).
- Modal de registrar/editar audição (meias estrelas, data, resenha, “reouvindo”), exclusão com confirmação, toasts, estados vazios e fallback visual de capas.
- Modais de criar/editar lista, salvar em lista, adicionar álbum, reordenar, editar perfil e excluir lista.
- Página `/catalogo-fontes` com cobertura campo a campo, conflitos, lacunas, limitações e relatório legível por máquina (`/api/catalog/transparency`).
- Formulário de busca no topo, filtros facetados em `/explorar` refletidos na URL e busca global em `/busca`.

### Adicionado — Testes e documentação
- 27 testes (`node:test`): validação, duplicatas, precedência/merge, importação, atualização, campos ausentes, tracklist × dados de usuários, seed e limpeza.
- `docs/RELATORIO_CATALOGO.md`, `docs/ANALISE_REFERENCIAS.md`, `README.md`, `PROJECT_CONTEXT.md` e este `CHANGELOG.md`.
- Scripts npm: `dev`, `dev:api`, `dev:web`, `build`, `start`, `db:reset`, `catalog:build`, `catalog:validate`, `catalog:import`, `catalog:report`, `catalog:fetch`, `test`.

### Corrigido
- `server/helpers.mjs`: `COALESCE(release_date, "9999-99-99")` trocado por aspas simples (`'9999-99-99'`), pois o SQLite do Node 22 interpreta aspas duplas como identificador e a consulta falhava com `no such column: "9999-99-99"`.
- `src/styles/base.css`: adicionado `overflow-x: clip` ao `html` para conter os anéis decorativos da landing (`.hero__rings`) que causavam overflow horizontal de 26 px em telas estreitas.

### Limitações conhecidas
- Spotify: o briefing trouxe apenas `https://open.spotify.com/` (página inicial) e não há credenciais da Web API; `spotify_url`/`spotify_id` permanecem `null` com `spotify_url_status: "nao_verificado"` nos 40 álbuns. Nenhum ID/URL foi inferido e não houve scraping. É necessário um link direto de playlist/álbum/artista/perfil para uma seleção baseada em Spotify.
- iTunes ausente em 8 álbuns; `catalog_number` nulo em 7; `original_title` nulo em 40 (não se aplica).
- Datas parciais: 7 álbuns com precisão de mês e 5 de ano (dia 01 apenas como preenchimento; precisão real em `data_quality`).
- Edição digital da Deezer pode diferir do lançamento original (tracklist/reedição); divergências registradas em `edition_note` e `conflicts`.
- Dados sociais do seed são sintéticos; capas via CDN Deezer, sem redistribuição de áudio.
