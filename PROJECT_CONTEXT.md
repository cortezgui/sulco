# PROJECT_CONTEXT — Sulco

> Documento de contexto vivo. **Leia este arquivo antes de continuar o projeto** (nova sessão, troca de modelo ou
> de agente) e confirme o estado real do código e dos dados antes de fazer alterações.

## Estado atual

- **Data do registro:** 2026-12-23
- **Produto:** Sulco — plataforma web full-stack de catalogação e avaliação de álbuns (“Sua vida em discos.”), em pt-BR.
- **Status:** Fases 1 e 2 concluídas e **integradas em produção** (Vercel + Supabase real). Frontend (20 páginas),
  API Express BFF, PostgreSQL/Supabase com RLS, Auth, Storage, pipeline de catálogo, 52 testes automatizados e
  documentação de deploy.
- **Verificação em produção (2026-12-23):** `https://sulco-three.vercel.app` (projeto Vercel `sulco`, org
  `cortez20`) publicado via `vercel --prod`; Supabase real ref `uruqmdpdavpmyxpqycbl`, pooler transacional
  `aws-2-us-east-1.pooler.supabase.com:6543` (usuário `postgres.uruqmdpdavpmyxpqycbl`); migrations aplicadas e
  RLS/Storage ativos; catálogo com 40 álbuns/506 faixas; seed social com 12 personas sintéticas (senhas aleatórias
  em produção; demo desligada). Validado ao vivo: `/api/health`, `/api/auth/me`
  (`{user:null,demoEnabled:false,recovery:false}`), `/api/auth/demo` 404, `/api/albums` total 40, `/api/landing`,
  login por usuário com cookie `HttpOnly; Secure; SameSite=Lax`, perfil, lista privada (404 para anônimo),
  audição/resenha, upload/remoção de avatar no Storage e logout com revogação do refresh token.
- **Verificação local (2026-12-23):** `npx tsc --noEmit` ok · `npm run build` ok · `npm test` **52/52**
  (inclui `tests/db-parsers.test.mjs`; `rls` 8, `security` 8, `import` 10, `import-pg` 4, `seed-pg` 3,
  `catalog` demais) · `npm run catalog:validate` 0 erros/0 duplicatas ·
  `node scripts/import-catalog-pg.mjs --report-only` ok.
- **Repositório:** git em `main`; `origin/main` sincronizado (push em 2026-12-23); commits `bffb6e2` (parsers/
  import/consultas em lote), `f42c397` (`vercel.json`) e documentação enviados. O projeto Vercel `sulco` está
  conectado ao repositório GitHub `cortezgui/sulco` (`Production Branch: main`) e o push disparou deploy automático de
  produção (READY).
- **Segredos:** `.env.local` contém as chaves do projeto Supabase real (não versionado; nenhum valor foi lido ou
  impresso) e as variáveis equivalentes foram cadastradas na Vercel (Production/Preview), com
  `SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_DB_URL` marcadas como sensitive. O arquivo `senha supabase.txt` não
  existe mais no diretório do projeto.

## Arquitetura de produção (Vercel Hobby + Supabase Free)

```
Browser → Vercel CDN (dist/ estático) + função serverless api/index.mjs (/api/*)
             │  Express 5 BFF: cookie HttpOnly sulco_auth, CSRF/Origin, CSP/headers, zod, rate limit
             ├─ Supabase Auth (GoTrue) — cadastro/login/confirmação/recuperação/refresh/logout
             ├─ PostgreSQL Supabase — pg Pool (pooler transacional 6543, max 3)
             │    withAnon/withUser: transação + SET LOCAL ROLE anon|authenticated + request.jwt.claims → RLS
             └─ Supabase Storage — bucket público `avatars` (2 MB, JPEG/PNG/WebP, pasta do usuário)
```

- **Sem SDK Supabase no browser** e sem tokens em `localStorage`; o frontend chama apenas `/api/*` same-origin.
- **Cookie de sessão:** `sulco_auth` (`HttpOnly; Secure; SameSite=Lax`, 30 dias), valor base64url JSON
  `{ at, rt, exp }` (+ `rc: 1` em sessão de recuperação). Refresh no servidor via
  `POST /auth/v1/token?grant_type=refresh_token`; `attachUser()` valida claims (`getClaims`, cache por hash até
  60 s), renova se preciso e carrega/cria o perfil público.
- **Banco:** `pg` + parsers (`int8`→Number, `numeric`→Number, `date`→`YYYY-MM-DD`, `timestamptz`→ISO).
  Conexão admin/owner (`withAdmin`) restrita a lookup de login, rate limiting, self-heal de perfil e scripts.
- **Auth:** Supabase Auth com confirmação de e-mail obrigatória; templates de e-mail apontam para
  `GET /api/auth/confirm?token_hash=...&type=email|recovery&next=...` (verifyOtp no servidor + cookie; `next`
  validado como caminho interno). Recuperação usa `next=/redefinir-senha`; troca de senha exige senha atual;
  “sair de todas as sessões” (`signOut global`) e “encerrar outras sessões” (`signOut others`).
- **Perfil:** `public.users` (`id uuid` = `auth.users.id`, sem e-mail/senha) criado por trigger
  `public.handle_new_user()` a partir de `raw_user_meta_data` (`username`, `display_name`, `avatar_color`);
  username único case-insensitive (`^[a-z0-9_]{3,20}$`).
- **RLS:** habilitada em todas as tabelas públicas e em `storage.objects` (esta última já vem habilitada por padrão no Supabase; a migração só cria policies, pois o Supabase bloqueia `ALTER TABLE` no schema `storage` desde 2025). `anon`/`authenticated` só têm grants
  mínimos. Listas privadas, itens e atividades de listas privadas ficam restritos ao dono no banco e também no
  filtro da aplicação. `public.meta` e schema `private` não são acessíveis por `anon`/`authenticated`.
- **Storage:** somente avatares; upload binário via `express.raw` (limite 2 MB, corpo binário sem base64), validação
  de MIME declarado + magic bytes, path `${auth.uid()}/avatar-<timestamp>-<random>.<ext>`, remoção do avatar
  anterior. Capas de álbum continuam na CDN Deezer (não duplicadas no Storage).
- **Rate limiting:** atômico no PostgreSQL (`private.rate_limits` + `private.hit_rate_limit`) compartilhado entre
  instâncias serverless; login 10/10 min por IP+login, cadastro 5/h por IP, recuperação/reenvio 5/h por IP e
  3/15 min por e-mail, troca de senha 10/h por usuário. Limpeza via `private.cleanup_rate_limits()` (pg_cron
  opcional documentado).
- **Demo:** desligada automaticamente em produção (`NODE_ENV=production` ou `VERCEL_ENV=production`) e por
  `SULCO_DISABLE_DEMO=true`; `/api/auth/me` informa `demoEnabled` e `recovery`; seed social em produção exige
  `--allow-production` e gera senhas aleatórias quando a demo está desligada.
- **Segurança HTTP:** CSP com `img-src` para `cdn-images.dzcdn.net` e `https://*.supabase.co`, `connect-src 'self'`,
  HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; headers em `vercel.json`
  (estáticos) e `server/app.mjs` (API); `sameOriginGuard` anti-CSRF; assets imutáveis em `/assets/*`.
- **Vercel:** `vercel.json` (Vite → `dist/`, rewrites `/api/*` → `/api`, fallback SPA, `includeFiles` em glob
  único `"{data/albums.json,data/catalog-report.json,database/schema.sql}"`, `maxDuration: 30`), `api/index.mjs`
  (sem SQLite/seed em cold start), Node `22.x`.

Passo a passo completo de provisionamento, templates de e-mail, variáveis por ambiente, limites dos planos
gratuitos, backup/recuperação e upgrade para planos pagos: [`DEPLOYMENT.md`](DEPLOYMENT.md).

## Fontes consultadas (todas em 2026-12-21, UTC)

| Fonte | Uso | Cobertura | Snapshot |
|---|---|---|---|
| **Deezer API** (`api.deezer.com`) | Edição digital: título, artistas/contribuintes, capa (`cover_xl`), selo, UPC, data da edição, faixas na ordem (posição, disco, duração, artista), previews de gênero | 40/40 | `data/raw/deezer-itunes-2026-12-21.json` |
| **Apple iTunes Search/Lookup API** (`itunes.apple.com`, loja US) | Data original mais precisa, contagem de faixas, gênero, URL | 32/40 | `data/raw/deezer-itunes-2026-12-21.json` |
| **MusicBrainz Web Service** (`musicbrainz.org/ws/2`, 1 req/s, User-Agent próprio) | Release group (data, tipo, gêneros/tags, artistas) e releases oficiais (data, país, selo, código de catálogo, código de barras, tracklist) | 40/40 | `data/raw/musicbrainz-2026-12-21.json` |
| **Backloggd** / **Letterboxd** | Padrões funcionais de produto e experiência; nenhum layout/marca/texto copiado | — | `docs/ANALISE_REFERENCIAS.md` |
| **Spotify** (`https://open.spotify.com/`) | Apenas a página inicial fornecida no briefing; **nenhuma seleção/playlist foi presumida** | 0/40 links | limitação registrada |

Não foi feito scraping de Spotify nem tentativa de contornar autenticação, paywall ou limites. Nenhum álbum, ID ou URL foi inventado.

## Método de coleta

1. Leitura integral do briefing em PDF (3 páginas) e análise das referências → `docs/ANALISE_REFERENCIAS.md`.
2. Definição da seleção editorial: 24 álbuns internacionais canônicos + 16 brasileiros (1959–2024), sem depender de playlist do Spotify.
3. Resolução de cada álbum para `deezer_id`, `itunes_id` (quando inequívoco) e release group do MusicBrainz (`rg_id`).
4. Coleta e versionamento dos snapshots brutos em `data/raw/*.json` com data de consulta.
5. Curadoria em `scripts/catalog-curation.mjs` (títulos de exibição, artistas, gêneros + fontes, notas editoriais, escolhas, overrides, conflitos, regra de data por álbum) e montagem por `scripts/build-catalog.mjs` → `data/albums.json`.
6. Validação (`scripts/validate-catalog.mjs`, `catalog:validate`), relatório (`catalog:report` → `data/catalog-report.json`), importação idempotente (`scripts/import-catalog.mjs` no SQLite legado; `scripts/import-catalog-pg.mjs` no PostgreSQL do Supabase) e seed social sintético (`scripts/seed-social.mjs` no SQLite legado; `scripts/seed-supabase.mjs` no Supabase).
7. Sincronização futura via `scripts/fetch-catalog.mjs` (APIs públicas autorizadas, precedência e proteção de campos manuais).

## Quantidade de álbuns realmente identificados

- **40 álbuns** (24 internacionais + 16 brasileiros), **506 faixas**, **32,6 h** (`117 193 000 ms`), **51 gêneros** (123 atribuições, 2–4 por álbum), **12 escolhas editoriais**.
- **Décadas:** 1950 (1) · 1960 (5) · 1970 (12) · 1980 (4) · 1990 (6) · 2000 (4) · 2010 (4) · 2020 (4).
- **IDs:** Deezer 40/40 · MusicBrainz release 40/40 · iTunes 32/40.
- **Precisão de `release_date`:** `day` 28 · `month` 7 · `year` 5.
- **`catalog_number`:** 33/40 · **`spotify_url`/`spotify_id`:** 0/40 (não verificados) · **`original_title`:** nulo em 40/40 (não se aplica; fonte única de título).
- **Validação:** 0 erros · 0 duplicatas.

Lista completa, tabela de datas e conflitos: `docs/RELATORIO_CATALOGO.md` e `data/albums.json`.

## Arquivos principais

| Arquivo / pasta | Conteúdo |
|---|---|
| `supabase/migrations/20261222000100_schema.sql` | Schema PostgreSQL completo: `private`, `meta`, catálogo, usuários uuid, diário/favoritos/listas/follows/curtidas/atividades, índices, trigger de perfil, rate limiting. Idempotente. |
| `supabase/migrations/20261222000200_rls_storage.sql` | Grants mínimos, RLS e policies em todas as tabelas públicas, policies/bucket `avatars` no Storage (a RLS de `storage.objects` já vem habilitada pelo Supabase; sem `ALTER TABLE` no schema `storage`). Idempotente. |
| `server/supabase.mjs` | Provedor Supabase Auth/Storage (`signUp`, `signInWithPassword`, `verifyOtp`, refresh, `getClaims` com cache, logout local/others/global, updatePassword, reset/resend, upload/delete avatar). |
| `server/auth.mjs` | Cookie BFF `sulco_auth`, `attachUser()` com refresh e self-heal de perfil, `requireAuth`, `isDemoDisabled`, `safeNextPath`, `siteUrl`. |
| `server/db.mjs` | Pool `pg`, parsers, `withAnon`/`withUser`/`withAdmin`, rate limiting no Postgres, helpers. |
| `server/storage.mjs` | Bucket/MIME/limite, magic bytes, URL pública de avatar. |
| `server/api.mjs` | Todas as rotas `/api/*` async/PostgreSQL: auth (cadastro/login/demo/logout/logout-all/me/forgot/resend/confirm/reset-password/change-password/sessions), perfil/avatar, catálogo, diário, listas, feed, comunidade, estatísticas. |
| `server/helpers.mjs` | Consultas e agregações async; privacidade de listas no feed/`getListSummary`; `avatarUrl`. |
| `server/app.mjs`, `server/index.mjs`, `api/index.mjs` | App Express com CSP/headers/CSRF/erros, servidor local e entrypoint serverless. |
| `server/env.mjs`, `server/constants.mjs`, `server/legacy-password.mjs`, `server/sqlite-db.mjs` | Carregador de `.env.local` sem imprimir valores, constantes, utilitários do SQLite legado. |
| `scripts/import-catalog-pg.mjs` | Importador PostgreSQL do catálogo, idempotente, com validação/merge de `catalog-lib.mjs` (`--report-only`, `--override-manual`). Testado com PGlite (fixtures + 40 álbuns reais). |
| `scripts/seed-supabase.mjs` | Seed social das 12 personas via Admin API + transação PostgreSQL; `--force`, `--allow-production`; senhas aleatórias quando demo desligada. |
| `scripts/import-catalog.mjs`, `reset-db.mjs`, `seed-social.mjs` | Pipeline SQLite legado preservado para scripts/testes de catálogo/seed local. |
| `tests/pglite-server.mjs`, `tests/rls.test.mjs`, `tests/security.test.mjs`, `tests/import-pg.test.mjs`, `tests/seed-pg.test.mjs`, `tests/db-parsers.test.mjs` | Harness PGlite + provedor falso e testes de RLS, Storage, rate limit, API/BFF, importação PostgreSQL, seed Supabase e regressão dos parsers `timestamptz`/`timestamp`. |
| `tests/catalog.test.mjs`, `tests/import.test.mjs`, `tests/fixtures.mjs` | Testes do pipeline de catálogo/importação SQLite legado. |
| `src/pages/ConfirmEmailPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx` | Novas páginas dos fluxos de confirmação e recuperação de e-mail/senha. |
| `src/components/Avatar.tsx`, `src/context/AuthContext.tsx`, `src/pages/ProfilePage.tsx`, `RegisterPage`, `LoginPage`, `LandingPage` | Avatar com imagem do Storage, `AuthMe` (`demoEnabled`, `recovery`), upload/remoção de avatar, conta e segurança. |
| `.env.example` | Todas as variáveis (sem valores reais): servidor local, Supabase, SMTP não fica no app (é configurado no painel). |
| `vercel.json` | Build Vite, headers/CSP, cache de assets, rewrites API/SPA, `includeFiles`, `maxDuration`. |
| `DEPLOYMENT.md` | Guia de provisionamento Vercel + Supabase, Auth/templates/SMTP, Storage/RLS, variáveis, deploy, limites Free, backup/recuperação e upgrade pago. |
| `data/albums.json` | Catálogo final pronto para importação (40 álbuns, todos os campos do briefing + `edition_*`, `genre_sources`, `manual_fields`, `data_quality`, IDs/URLs externas). |
| `data/catalog-report.json` | Relatório legível por máquina: cobertura, ausentes, conflitos, duplicatas, gêneros, décadas, fontes usadas, limitações conhecidas. |
| `data/raw/*.json` | Snapshots brutos Deezer/iTunes/MusicBrainz (consulta em 2026-12-21). |
| `database/schema.sql`, `database/sulco.db` | Esquema e banco SQLite legado (usado só por scripts/testes locais de catálogo/seed; `sulco.db` não versionado). |
| `docs/RELATORIO_CATALOGO.md`, `docs/ANALISE_REFERENCIAS.md` | Relatório do catálogo e análise das referências/identidade. |
| `README.md`, `PROJECT_CONTEXT.md`, `BUGS_AND_SECURITY.md`, `CHANGELOG.md`, `DEPLOYMENT.md` | Documentação de uso, contexto, problemas/segurança, registro e deploy. |

## Decisões tomadas

- **Marca e identidade:** “Sulco” — editorial/vinil moderno, fundo espresso `#12110f`, creme, coral `#ff5a36`, lime `#d7ff3f`; fontes Bricolage Grotesque, Instrument Serif, DM Sans, DM Mono (auto-hospedadas).
- **Stack atual:** Vite 7 + React 19 + TS, React Router 7, TanStack Query 5, `lucide-react`, `zod`; Express 5 + `pg` + `@supabase/supabase-js` (somente backend); Supabase Auth/PostgreSQL/Storage; `node:test` + PGlite para testes de banco/RLS. `node:sqlite` permanece apenas em scripts/testes legados.
- **BFF:** frontend same-origin `/api/*`, cookie `HttpOnly; Secure; SameSite=Lax` `sulco_auth`, sem SDK Supabase no browser; tokens/refresh nunca saem do servidor; CSP restritiva.
- **Banco:** catálogo externo (`albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks`) separado de usuários/interações (`users`, `diary_entries`, `favorites`, `want_to_listen`, `lists`, `list_items`, `list_likes`, `follows`, `entry_likes`, `activities`). Nota média = audição avaliada mais recente de cada usuário. RLS real via `SET LOCAL ROLE` + claims por transação.
- **Precedência:** curadoria/revisão manual (`manual_fields`) > MusicBrainz (release canônico) > Deezer/iTunes. Nulos recebidos nunca sobrescrevem confirmados; `mergeAlbum` só altera campo manual com `overrideManual` explícito. Sincronização valida antes de gravar e protege a tracklist de forma atômica (`tracks` + `track_count` + `total_duration_ms`). Comparação JSONB estável por ordenação de chaves (`sortJsonKeys`/`stableStringify`).
- **Data original (`release_date`):**
  - RG com `YYYY-MM-DD` corroborado (release oficial na mesma data ou iTunes) → data do RG, `day`.
  - RG completo não corroborado → data corroborada mais antiga (`hounds-of-love`: 1985-09-16, release EMI IT; regra `rg-full-not-corroborated`).
  - RG `YYYY-MM` → iTunes no mesmo mês com dia > 01 (senão `YYYY-MM-01`), `month`; exceção `os-mutantes` 1968-06-01.
  - RG `YYYY` → iTunes se dia/mês > 01-01 (`acabou-chorare`, `afrociberdelia`, `sobrevivendo-no-inferno`, `ventura`, `transa`, `month`/`day`), senão `YYYY-01-01`, `year`.
  - `edition_release_date` da Deezer **nunca** é usada como data original.
  - Regra e precisão gravadas por álbum em `data_quality.release_date_rule` / `release_date_precision`.
- **Release canônico MusicBrainz:** entre releases `Official` com nº de faixas igual ao da Deezer, menor diferença em dias até a `release_date`, depois `date` e `id`. Dele vêm selo, país, `catalog_number`, `musicbrainz_release_id`; fallbacks para selo/país em outros releases do RG; `barcode` = UPC Deezer com fallback do canônico.
- **Override curado:** `amarelo` → selo “Laboratório Fantasma”, país `BR` (release `558a4093`), `musicbrainz_release_id` canônico `da879515` (12 faixas, Stern’s Music), `catalog_number: null`.
- **Curadoria de conteúdo:** 40 títulos de exibição normalizados (NFC), artistas principais ajustados onde as fontes divergem (`featured_artists` só em Getz/Gilberto: Antônio Carlos Jobim), 51 gêneros com `genre_sources`, 40 notas editoriais originais, 12 `editorial_pick`, `edition_title` só em `abbey-road`.
- **Faixas:** NFC em tudo; sufixos de remaster removidos na exibição (`Abbey Road`, `Rumours`, `Tropicália`), “Cordao”→“Cordão” em `Construção`, marcadores genuínos mantidos; posições 1..n achatando discos; `duration_ms = round(duration*1000)`; `tracks` em `manual_fields` onde títulos mudaram (4 álbuns).
- **Campos Spotify:** `null` + `spotify_url_status: "nao_verificado"`; UI mostra “Buscar no Spotify” e explica a limitação.
- **Dados sociais (seed Supabase real):** 12 personas sintéticas (Marina, Rafa, Bia, Theo, **Lua** — username `lua` para cumprir mínimo de 3 caracteres, Caio, Nina, Pedro, Duda, Malu, Gustavo, Yasmin); 176 audições/57 resenhas, 70 favoritos, 53 “quero ouvir”, 12 listas (78 itens; 11 públicas + 1 privada), 53 follows, 399 curtidas em resenhas, 57 em listas. Seed SQLite legado (`scripts/seed-social.mjs`); seed Supabase (`scripts/seed-supabase.mjs`, contas `<username>@sulco.demo` via Admin API, com senhas aleatórias quando a demo está desligada). `--force` trunca dados sociais mantendo catálogo — **não usar com usuários reais**.
- **Auth em produção:** confirmação de e-mail obrigatória via Supabase Auth + SMTP próprio; templates com `token_hash` para `/api/auth/confirm`; senha mínima 10 e máxima 72 (bcrypt) com blocklist; recuperação/alteração de senha; logout global e encerramento de outras sessões; demo desligada automaticamente em produção e oculta no frontend. Em 2026-12-23, confirmação/redefinição/recuperação foram validadas em produção com tokens da Admin API; o envio real de e-mail está bloqueado até o SMTP próprio ser configurado/validado (`Error sending confirmation email` no GoTrue).
- **Avatares:** bucket público `avatars`, limite 2 MB, JPEG/PNG/WebP, validação de magic bytes no servidor, upload binário direto, remoção do anterior; campos `avatar_path`/`avatar_color`; fallback de iniciais com cor.
- **Capas de álbum:** continuam na CDN Deezer (`cover_xl`), sem cópia no Storage (economia de cota/egress e direitos).
- **Frontend:** 20 páginas (17 originais + `ConfirmEmailPage`, `ForgotPasswordPage`, `ResetPasswordPage`); landing com “Entrar como demonstração” apenas quando `demoEnabled`; modais acessíveis; toasts; estados vazios; layout responsivo; `usePageTitle`; fallback visual de capa; modal “Conta e segurança” no perfil.

## Limitações

- **Supabase real testado e operacional (2026-12-23):** projeto `uruqmdpdavpmyxpqycbl` com migrations aplicadas, RLS ativa em todas as tabelas públicas e em `storage.objects`, bucket `avatars` público (2 MB, JPEG/PNG/WebP, 4 policies), catálogo importado (40 álbuns), seed social carregado e Auth Admin/Storage API funcionando. Validados localmente e em produção: login/logout, escrita autenticada com RLS, lista privada invisível para anônimos, avatar no Storage, parser de `timestamptz`.
- **Pendência de Auth/SMTP em produção (2026-12-23):** o cadastro real (`POST /api/auth/register`) falha com 502
  porque o Supabase Auth retorna `Error sending confirmation email` ao tentar enviar o e-mail de confirmação (a
  chamada direta ao GoTrue retorna 500 `unexpected_failure`; nenhum usuário é criado). É necessário configurar um
  **SMTP próprio funcional** no painel do Supabase e repetir o cadastro; os endpoints `forgot-password` e
  `resend-confirmation` respondem 200 genérico. Os fluxos de confirmação (`signup`), recuperação (`recovery`),
  redefinição de senha e login com a nova senha foram validados em produção usando tokens gerados pela Admin API
  (`/api/auth/confirm` + `/api/auth/reset-password`), sem depender da entrega do e-mail.
- **SMTP:** configurar/confirmar provedor próprio no Supabase (host, porta, usuário, senha, remetente verificado e
  toggle de SMTP customizado); o SMTP embutido tem limite baixo e não entrega para destinatários fora do projeto.
  As URLs/templates de e-mail também precisam usar `token_hash` apontando para `/api/auth/confirm` (Site URL
  `https://sulco-three.vercel.app`; Redirect URLs `https://sulco-three.vercel.app/**`, `http://localhost:5173/**`,
  `http://localhost:8787/**`).
- **Deploy automático por Git:** conectado — repositório `cortezgui/sulco`, `Production Branch: main`; push em
  `main` dispara deploy automático de produção (validado em 2026-12-23). Alterações de variáveis de ambiente na Vercel
  ainda exigem novo deploy/push.
- **Logout:** limpa o cookie e revoga o refresh token no Supabase; o access token JWT stateless já emitido continua válido até expirar se for reenviado manualmente. A URL pública de um avatar removido pode continuar em cache na CDN por um período, embora o objeto já tenha sido apagado do bucket.
- **Planos gratuitos:** Vercel Hobby é para projetos pessoais/não comerciais; Supabase Free pode pausar após ~7 dias sem atividade, não inclui backups automáticos/PITR e tem ~500 MB de banco/~1 GB de Storage. Detalhes e upgrade em `DEPLOYMENT.md`.
- **`seed-supabase --force`:** apaga todos os perfis e dados sociais (`TRUNCATE ... public.users CASCADE`), inclusive de usuários reais; usar somente em ambiente sem usuários reais.
- **Spotify:** link do briefing é só a home; sem credenciais da Web API. `spotify_url`/`spotify_id` nulos em 40/40. Para analisar uma seleção Spotify real é preciso **link direto** de playlist/álbum/artista/perfil (e, para automação, credenciais oficiais).
- **iTunes ausente** em 8 álbuns (`dark-side-of-the-moon`, `tim-maia-1973`, `tropicalia`, `homogenic`, `madvillainy`, `blonde`, `fetch-the-bolt-cutters`, `brat`).
- **`catalog_number` nulo** em 7 (`fruto-proibido`, `to-pimp-a-butterfly`, `blonde`, `el-mal-querer`, `amarelo`, `de-primeira`, `brat`).
- **`original_title` nulo** em 40 (não se aplica; não duplicar `album_title`).
- **Datas parciais** (7 mês, 5 ano) usam dia 01 apenas como preenchimento; a precisão real está em `data_quality`.
- **Edição digital ≠ original:** tracklist/capa/duração/rótulo da edição vigente da Deezer; diferenças explicadas em `edition_note` e `conflicts` (ex.: Getz/Gilberto 10 vs 8; Clube da Esquina 21 vs 15; To Pimp a Butterfly 16 vs 17; AmarElo 12 vs 11; A Love Supreme 4 vs 3; Songs in the Key of Life 21 vs 17).
- **Capas via CDN Deezer** (`cover_xl`), sem redistribuição de áudio; URLs podem mudar.
- **Dados sociais são sintéticos** (não representam pessoas reais); em produção sem seed, o site começa só com catálogo + contas reais.
- **Sincronização depende de APIs de terceiros** (limites de taxa/indisponibilidade); por design não há agendador embutido no servidor web.
- **`record_type` fixado em “Album”**; faceta Soundtrack de *Purple Rain* registrada em conflitos.
- **PostgreSQL legado/scripts SQLite:** `scripts/import-catalog.mjs`, `reset-db.mjs`, `seed-social.mjs` e `database/schema.sql` permanecem para testes/pipeline local de catálogo; não são usados no runtime da API.

## Bugs encontrados e corrigidos

| Data | Bug | Correção |
|---|---|---|
| 2026-12-21 | `server/helpers.mjs` (`getCatalogRows`) usava `COALESCE(release_date, "9999-99-99")`; o SQLite do Node 22 trata aspas duplas como identificador → `no such column: "9999-99-99"` na API. | Trocado para aspas simples `'9999-99-99'`. |
| 2026-12-21 | Teste manual de UI em tela estreita: o botão “Adicionar álbum” em `/listas/:id` ficava atrás da navegação inferior fixa na posição inicial de scroll; toque acionava “Explorar”. Não é bug de código (comportamento de barra fixa): o botão é alcançável rolando a página; `main` já tem `padding-bottom: 100px`. | Nenhuma alteração; observar em testes futuros de UX (ex.: reduzir altura do herói no mobile). |
| 2026-12-21 | Overflow horizontal de 26 px na landing em telas estreitas (442 px): os anéis decorativos `.hero__rings` (503 px, `position: absolute`) ultrapassavam a viewport; `body` tinha `overflow-x: hidden`, mas o `scrollWidth` do documento ainda crescia. | Adicionado `overflow-x: clip` ao `html` em `src/styles/base.css`; `scrollWidth` passou a igualar a largura da viewport em todas as rotas testadas. |
| 2026-12-21 | Console 404 em `/api/lists/13` após excluir uma lista: o React Query ainda refaz a consulta da lista apagada antes do redirecionamento para `/listas`. | Esperado (recurso deixou de existir); sem ação. |
| 2026-12-22 | Seed social usava username `lu` (2 caracteres), rejeitado pelo check `^[a-z0-9_]{3,20}$` / trigger `handle_new_user` (`invalid_username`). | Username trocado para `lua` em `scripts/seed-social.mjs` (mantém as 12 personas). |
| 2026-12-22 | Importador PostgreSQL usava placeholders errados no `INSERT` de `public.albums` e comparação JSONB instável na ordem das chaves (falso “updated” a cada execução). | Corrigidos placeholders `$2..$34` e normalização `sortJsonKeys`/`stableStringify` em `scripts/import-catalog-pg.mjs` / `catalog-lib.mjs`; importação real 40/40 + idempotência testadas. |
| 2026-12-22 | `getFeedItems`/`getListSummary` deixavam listas privadas vazarem no feed/resumos (SEC-005). | Filtro explícito na aplicação + RLS de `lists`, `list_items` e `activities`; atividades de listas privadas não são criadas/removidas ao privatizar. |
| 2026-12-22 | `/api/auth/demo` e botão demo ficavam disponíveis em produção (SEC-006). | Demo desligada automaticamente em produção (`NODE_ENV`/`VERCEL_ENV`) e por `SULCO_DISABLE_DEMO`; frontend lê `demoEnabled`; seed gera senhas aleatórias quando demo desligada. |
| 2026-12-22 | Rate limit em memória não valia entre instâncias serverless (SEC-004). | Contador atômico em `private.rate_limits` via `private.hit_rate_limit`; teste com duas instâncias. |
| 2026-12-22 | `/redefinir-senha` mostrava formulário para sessão normal sem flag de recuperação (SEC-011). | `/api/auth/me` informa `recovery`; frontend exibe tela de link inválido fora de sessão recovery; backend continua exigindo `rc`/`amr recovery`. |
| 2026-12-22 | Cabeçalhos de segurança ausentes nos estáticos da Vercel (SEC-007). | Headers/CSP adicionados em `vercel.json` e `server/app.mjs`; cache imutável para assets. |
| 2026-12-22 | 2ª migração falhava no SQL Editor do Supabase com `must be owner of table objects` (SQLSTATE 42501) em `alter table storage.objects enable row level security`. | Removido o `ALTER TABLE` (o Supabase já habilita RLS em `storage.objects` por padrão e bloqueia alterações no schema `storage`); policies continuam sendo criadas. O bootstrap do PGlite passou a habilitar RLS em `storage.objects` para reproduzir o Supabase nos testes. |

## Deploy na Vercel + Supabase (operacional desde 2026-12-23)

- **Guia completo:** [`DEPLOYMENT.md`](DEPLOYMENT.md).
- **Status da produção:** `https://sulco-three.vercel.app` rodando o código BFF + PostgreSQL/Auth/Storage do
  Supabase real (`uruqmdpdavpmyxpqycbl`), com 40 álbuns importados e seed social de 12 personas sintéticas.
  A versão SQLite efêmera anterior (`3060673`) foi substituída.
- **Variáveis na Vercel:** Production/Preview com `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
  `SUPABASE_SERVICE_ROLE_KEY` (sensitive), `SUPABASE_DB_URL` (sensitive), `SUPABASE_DB_SSL_STRICT=false`,
  `SUPABASE_DB_POOL_MAX=3`, `COOKIE_SECURE=true`; Production também com `SULCO_SITE_URL` e
  `SULCO_ALLOWED_ORIGINS` = `https://sulco-three.vercel.app`, e `SULCO_DISABLE_DEMO=true`. Nenhuma variável com
  prefixo `VITE_`.
- **Verificação:** `/api/auth/me` → `{user:null,demoEnabled:false,recovery:false}`; `/api/auth/demo` → 404;
  `/api/albums` total 40; `/api/landing` com números do seed; login/cookie Secure/listas privadas/avatar/logout
  testados em produção com conta temporária removida ao final; `npm test` 52/52.
- **Pendências:** Site URL/Redirect URLs/templates/SMTP no painel Supabase; conectar o repositório Git à Vercel;
  backup manual periódico e rotina de limpeza de `private.rate_limits`.

## Próximas tarefas

1. **Provisionar Supabase real e publicar:** seguir `DEPLOYMENT.md`; aplicar migrations, configurar Auth/SMTP/
  templates/Storage, importar catálogo, definir variáveis na Vercel, deploy e validar o checklist pós-deploy com
  contas reais (cadastro/confirmação/login/recuperação/avatar/listas privadas/RLS).
2. **Rotina de dados:** configurar `pg_cron` para `private.cleanup_rate_limits()`, dump manual periódico no Free
  (ou upgrade Pro com backups/PITR) e alertas de uso.
3. **Spotify:** obter link direto de playlist/álbum/coleção do usuário (ou credenciais da Web API) para preencher
  `spotify_url`/`spotify_id` com verificação e mudar `spotify_url_status`; enquanto isso, manter a limitação visível.
4. **Catálogo:** ampliar a curadoria (novos slugs em `scripts/catalog-curation.mjs` + coleta via `fetch-catalog`/
  snapshots), preencher `catalog_number` e iTunes dos casos ausentes com fontes oficiais de gravadoras.
5. **Sincronização agendada:** rodar `npm run catalog:fetch` em CI/cron periódico, revisar
  `data/catalog-report.json` e então `npm run catalog:import:supabase` (ou `catalog:import` no legado SQLite).
6. **UX mobile:** revisar posicionamento de ações no topo de `/listas/:id` em telas estreitas; validar visualmente
  os novos fluxos de confirmação/recuperação de e-mail em mobile e desktop.
7. **Social (evolução):** notificações, comentários em listas, exportação do diário; manter sempre a separação
  catálogo × usuários e RLS como regra de banco.

## Como reproduzir / validar rapidamente

```bash
npm install
npm test                           # 52 testes (PGlite/RLS/API/seed/importação/parsers + catálogo legado)
npx tsc --noEmit
npm run build
npm run catalog:validate
npm run catalog:report:supabase    # relatório local, sem banco

# Com .env.local do Supabase configurado:
npm run catalog:import:supabase    # catálogo no PostgreSQL (idempotente)
npm run seed:social:supabase       # opcional (dev/preview): 12 personas sintéticas
npm run dev                        # API :8787 + Vite :5173
# ou: npm run build && npm start   # http://localhost:8787

# Legado SQLite (scripts/testes de catálogo/seed, não é runtime da API):
npm run db:reset
```
