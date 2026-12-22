# Changelog

Todas as mudanças relevantes do projeto Sulco são registradas aqui. O formato segue, de modo simplificado,
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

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

- **Não publicado:** commit local apenas; sem push ao GitHub e sem deploy na Vercel. A produção atual ainda roda a versão anterior em SQLite efêmero.
- **Sem credenciais Supabase no ambiente:** migrations, RLS, Auth/Storage e seed foram validados com PGlite/provedor falso; falta aplicar no projeto Supabase real, configurar SMTP/templates e validar com contas reais seguindo `DEPLOYMENT.md`.
- **SMTP próprio é obrigatório em produção** (o SMTP embutido do Supabase tem limite baixo).
- `seed:social:supabase -- --force` trunca todos os perfis/dados sociais (incluindo usuários reais); usar somente sem usuários reais.
- Planos gratuitos têm limites (Vercel Hobby não comercial; Supabase Free com pausa por inatividade e sem backup automático/PITR); caminhos de upgrade, backup e recuperação em `DEPLOYMENT.md`.
- Nenhum segredo foi lido ou impresso nesta fase; `.env.local` contém apenas `VERCEL_OIDC_TOKEN` até o usuário configurar as chaves.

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
