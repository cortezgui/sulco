# Sulco — sua vida em discos.

Plataforma web full-stack de catalogação musical dedicada a **álbuns**: descubra discos com dados verificáveis,
registre audições com estrelas e resenhas, monte listas, favorite álbuns, siga outros ouvintes, acompanhe um feed
de amigos e veja suas estatísticas. Inspirada em padrões funcionais de produto do Letterboxd e do Backloggd, mas
com identidade visual própria e foco em música brasileira e internacional em português do Brasil.

> **Estado:** funcional em produção (frontend + API BFF + PostgreSQL/Supabase com RLS + pipeline de catálogo +
> testes + documentação). Catálogo curado com **40 álbuns**, **506 faixas**, **32,6 h** de música; **12 escolhas
> editoriais**; **52 testes** automatizados; nenhum dado de catálogo inventado. Produção:
> `https://sulco-three.vercel.app` (Vercel + Supabase; guia completo em [`DEPLOYMENT.md`](DEPLOYMENT.md)).

## Funcionalidades

- **Descoberta** (`/explorar`, `/buscar`): busca por título, artista, gênero ou selo; filtros por gênero e década;
  ordenação por popularidade, nota, audições, lançamento (recente/antigo) e título; facetas refletidas na URL.
- **Álbum** (`/album/:slug`): capa em destaque, nota média e distribuição, faixas na ordem da edição catalogada
  com duração, links de verificação (Deezer, Apple Music, MusicBrainz, buscar no Spotify), registro de audição,
  favoritar, “quero ouvir”, salvar em lista, resenhas públicas e acordeão **“Fontes consultadas, conflitos e lacunas”**.
- **Diário** (`/diario`): registrar audição (data, nota 0,5–5, resenha opcional, flag “reouvindo”), editar, excluir,
  filtrar por ano, estatísticas resumidas.
- **Resenhas**: texto + nota por audição; curtir/descurtir resenhas de outros usuários.
- **Listas** (`/listas`, `/listas/:id`): criar, editar (título, descrição, ranqueada, pública/privada), excluir,
  adicionar/remover álbuns, reordenar, curtir listas públicas.
- **Biblioteca** (`/biblioteca`): “Já ouvi”, “Favoritos” e “Quero ouvir”.
- **Feed** (`/feed`): atividades e resenhas de quem você segue, com alternância para “toda a comunidade” e sugestões.
- **Comunidade e perfis** (`/comunidade`, `/u/:username`): buscar e seguir/deixar de seguir ouvintes; perfil com abas
  (visão geral, estatísticas, resenhas, listas, seguidores, seguindo), edição de nome, bio, cor do avatar, upload/remoção
  de foto de perfil (JPEG/PNG/WebP até 2 MB) e modal “Conta e segurança”.
- **Estatísticas** (`/estatisticas`): audições, álbuns únicos, resenhas, média das notas, tempo de música, gêneros e
  artistas mais ouvidos, distribuição por nota/década e histórico anual.
- **Conta** (`/entrar`, `/criar-conta`, `/confirmar-email`, `/esqueci-senha`, `/redefinir-senha`): cadastro com
  confirmação de e-mail, login por usuário ou e-mail, sessão em cookie `HttpOnly` (BFF), recuperação/alteração de
  senha, encerrar outras sessões/sair de todas, e botão **“Entrar como demonstração”** quando a demo está habilitada.
- **Transparência do catálogo** (`/catalogo-fontes`): cobertura campo a campo, fontes, data de consulta, conflitos,
  lacunas, limitações e link para o JSON da API (`/api/catalog/transparency`).
- **Landing** (`/`): apresentação, números reais do banco, destaques editoriais, resenhas e listas recentes.

## Capturas de referência (execução local)

- Landing, álbum, explorar e transparência foram verificados visualmente em **1440 px** (desktop, com barra lateral)
  e em **442 px** (mobile, com navegação inferior).
- Fluxos testados no browser: login demo, registrar/editar/excluir audição, favoritar, “quero ouvir”, criar/editar/
  adicionar/reordenar/remover/excluir lista, curtir resenha, seguir/deixar de seguir, busca, filtros, cadastro,
  edição de perfil, estatísticas e páginas de transparência — sem erros de console (exceto o 404 esperado ao abrir
  uma lista já excluída).

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | Vite 7 · React 19 · TypeScript 5.9 · React Router 7 · TanStack Query 5 · `lucide-react` · `zod` |
| Estilo | CSS próprio com variáveis e camadas (`src/styles.css` + `src/styles/*.css`) · fontes via `@fontsource` |
| Backend | Node.js 22.x · Express 5 · `pg` · `@supabase/supabase-js` (somente servidor, arquitetura BFF) |
| Autenticação | Supabase Auth (confirmação de e-mail, recuperação/alteração de senha, logout de sessões) + cookie de sessão `sulco_auth` (`HttpOnly`, `Secure`, `SameSite=Lax`) gerido pelo backend |
| Banco e Storage | PostgreSQL do Supabase com **RLS em todas as tabelas públicas** · Storage público `avatars` (2 MB, JPEG/PNG/WebP, pasta por usuário) |
| Dados | `data/albums.json` + snapshots brutos em `data/raw/*.json` (Deezer, iTunes, MusicBrainz) |
| Deploy | Vercel Hobby (estáticos + função serverless `api/index.mjs`) + Supabase Free |
| Testes | `node:test` (52 testes: RLS/storage/rate limit/API/avatar/seed em PGlite + parsers PostgreSQL + catálogo/importação legados) |
| Dev | `concurrently` (API + Vite com proxy) |

## Como rodar

Requisitos: **Node.js 22.x** e npm. A API usa **Supabase** (Auth, PostgreSQL e Storage): crie o projeto e
configure `.env.local` seguindo o passo a passo de [`DEPLOYMENT.md`](DEPLOYMENT.md) (nunca commite segredos).
Em resumo:

```bash
npm install
# configurar .env.local (veja .env.example) e aplicar as migrations em supabase/migrations/ no Supabase
npm run catalog:import:supabase # importa os 40 álbuns no PostgreSQL (idempotente)
npm run seed:social:supabase    # opcional em dev/preview: 12 personas sintéticas (senha demo: sulco1234)
npm run dev                     # desenvolvimento: API em :8787 + Vite em :5173 (proxy /api -> :8787)
# ou
npm run build && npm start      # produção local: build do frontend + Express servindo dist/ e API em :8787
```

- Abra **http://localhost:8787** (produção local) ou **http://localhost:5173** (dev).
- **Conta demo (apenas dev/preview com seed):** usuário `marina` · senha `sulco1234` (ou botão “Entrar como
  demonstração”). Em produção a demo fica desligada automaticamente; use uma conta real criada em `/criar-conta`.
- O pipeline SQLite legado continua disponível para scripts/testes locais de catálogo/seed (`npm run db:reset`,
  `npm run catalog:import`); ele **não** é usado pelo runtime da API.
- Variáveis: veja `.env.example` e a tabela por ambiente em [`DEPLOYMENT.md`](DEPLOYMENT.md).

### Scripts npm

| Script | O que faz |
|---|---|
| `npm run dev` | API (watch) + Vite em paralelo |
| `npm run build` / `npm start` | Build de produção e servidor Express com `dist/` + API |
| `npm run catalog:import:supabase` | Importa/atualiza o catálogo no PostgreSQL do Supabase (idempotente) |
| `npm run catalog:report:supabase` | Regenera `data/catalog-report.json` sem tocar no banco |
| `npm run seed:social:supabase` | Seed social sintético no Supabase (`--force`, `--allow-production`) |
| `npm run db:reset` | (Legado SQLite) recria `database/sulco.db`, importa o catálogo e roda o seed social |
| `npm run catalog:build` | Regenera `data/albums.json` a partir de `data/raw/*.json` + curadoria |
| `npm run catalog:validate` | Valida estrutura, regras de negócio, URLs, datas, faixas e duplicatas |
| `npm run catalog:report` | (Legado SQLite) regenera `data/catalog-report.json` sem tocar no banco |
| `npm run catalog:import` | (Legado SQLite) importa/atualiza o catálogo no SQLite (idempotente) |
| `npm run catalog:fetch` | Sincroniza via APIs públicas autorizadas respeitando precedência (`-- --slug=blue --dry-run` para testar) |
| `npm test` | Roda os 52 testes (`node --test tests/*.test.mjs`) |

## Deploy na Vercel + Supabase (planos gratuitos)

O Sulco roda com **Vercel Hobby** (frontend estático do Vite na CDN + uma função serverless `api/index.mjs` para
`/api/*`) e **Supabase Free** (Auth, PostgreSQL com RLS e Storage para avatares). O guia completo — criar o
projeto Supabase, aplicar `supabase/migrations/`, configurar Auth/URLs/templates de e-mail/SMTP, bucket `avatars`,
variáveis por ambiente, deploy, limites dos planos gratuitos, backup/recuperação, upgrade para planos pagos e
solução de problemas — está em [`DEPLOYMENT.md`](DEPLOYMENT.md).

| Arquivo | Papel |
|---|---|
| `DEPLOYMENT.md` | Passo a passo operacional de provisionamento e publicação. |
| `vercel.json` | Build Vite → `dist/`; `/api/*` → função `api/index.mjs`; fallback SPA; headers de segurança/CSP; cache imutável de assets; `includeFiles` em glob único (`"{data/albums.json,data/catalog-report.json,database/schema.sql}"`); `maxDuration: 30s`. |
| `api/index.mjs` | Entrypoint serverless: apenas API (Supabase Auth/PostgreSQL/Storage), sem SQLite/seed em cold start. |
| `supabase/migrations/` | Schema PostgreSQL, RLS, policies, bucket/policies de Storage e rate limiting. |
| `server/supabase.mjs`, `server/auth.mjs` | BFF de autenticação/Storage com cookie `HttpOnly` e refresh no servidor. |
| `server/app.mjs` | `createApp()` compartilhado entre servidor local e função serverless, com CSP/headers/CSRF. |

**Em produção (`https://sulco-three.vercel.app`, verificada em 2026-12-23):** projeto Vercel `sulco` com as
variáveis do Supabase real (`uruqmdpdavpmyxpqycbl`, pooler `aws-2-us-east-1.pooler.supabase.com:6543`), catálogo de
40 álbuns e seed social de 12 personas sintéticas; login por cookie `HttpOnly; Secure; SameSite=Lax`, listas privadas
inacessíveis a anônimos, avatar no Storage e logout com revogação do refresh token validados ao vivo. Deploy automático
por Git ativo (`cortezgui/sulco`, branch `main`). **Pendência:** configurar/validar o SMTP próprio no Supabase — o
cadastro real está retornando 502 porque o GoTrue falha com `Error sending confirmation email`; confirmação,
recuperação e redefinição de senha já foram validadas com tokens da Admin API.

```bash
# resumo (detalhes e ordem exata em DEPLOYMENT.md)
npm run catalog:import:supabase   # com .env.local apontando para o Supabase
vercel env add SUPABASE_URL --environment production --sensitive --yes   # e as demais (prefira o painel)
vercel --prod --yes
```

- Em produção a demo é desligada automaticamente e os dados persistem no PostgreSQL do Supabase.
- Limites dos planos gratuitos (Vercel Hobby não comercial; Supabase Free com cota de banco/storage, possível
  pausa por inatividade e sem backups automáticos) e rotinas de backup/upgrade estão detalhados em `DEPLOYMENT.md`.

## Conta demo e dados

- **Usuários do seed (opcional, sintéticos):** 12 perfis (a conta demo é `marina`, “Marina Duarte”; a persona `lua`
  usa username `lua`). Em dev/preview com o seed Supabase, a senha é `SULCO_DEMO_PASSWORD` (padrão `sulco1234`).
  Em produção a demo fica desligada e o seed, quando usado com `--allow-production`, gera senhas aleatórias.
- **Dados sociais de demonstração** (gerados por `scripts/seed-social.mjs` / `scripts/seed-supabase.mjs`): 176 audições
  (57 resenhas), 70 favoritos, 53 “quero ouvir”, 12 listas (11 públicas + 1 privada da marina), 53 follows,
  399 curtidas em resenhas, 57 curtidas em listas. **São sintéticos** e ficam em tabelas separadas do catálogo externo.
- **Catálogo externo:** 40 álbuns reais e verificáveis, 506 faixas, 51 gêneros, 12 escolhas editoriais.
  Tudo importado de fontes públicas registradas em `data/raw/` (consultadas em 2026-12-21) e documentado em
  [`docs/RELATORIO_CATALOGO.md`](docs/RELATORIO_CATALOGO.md).

## Estrutura de pastas

```
api/
  index.mjs                # função serverless da Vercel (somente API: Supabase Auth/PostgreSQL/Storage)
supabase/
  migrations/              # schema PostgreSQL, RLS, policies, Storage e rate limiting (idempotentes)
database/
  schema.sql               # (legado) tabelas do SQLite usado apenas por scripts/testes locais de catálogo/seed
  sulco.db                 # banco SQLite legado (gerado; não versionado)
data/
  albums.json              # catálogo final pronto para importação (40 álbuns)
  catalog-report.json      # relatório de cobertura, ausentes, conflitos e duplicatas
  raw/                     # snapshots brutos Deezer/iTunes/MusicBrainz (data de consulta 2026-12-21)
scripts/
  catalog-curation.mjs     # curadoria por slug: títulos, artistas, gêneros/fontes, notas, overrides, conflitos
  build-catalog.mjs        # monta albums.json a partir de raw + curadoria
  catalog-lib.mjs          # validação, identidade, duplicatas, merge com precedência, relatório
  validate-catalog.mjs     # validação independente do catálogo
  import-catalog-pg.mjs    # importação/atualização idempotente no PostgreSQL do Supabase
  seed-supabase.mjs        # seed social sintético no Supabase (Admin API + PostgreSQL)
  import-catalog.mjs       # (legado SQLite) importação/atualização idempotente + relatório
  fetch-catalog.mjs        # sincronização autorizada com precedência e proteção de campos manuais
  reset-db.mjs             # (legado) reset do banco SQLite + import + seed social
  seed-social.mjs          # dados sociais sintéticos (12 personas)
server/
  app.mjs                  # createApp() compartilhado entre local e serverless (CSP/headers/CSRF)
  index.mjs                # servidor local: createApp + listen (estáticos de dist/, fallback SPA)
  api.mjs                  # rotas /api/* (async/PostgreSQL/Supabase)
  auth.mjs                 # cookie BFF sulco_auth, refresh, recovery, demo, perfil
  supabase.mjs             # provedor Supabase Auth/Storage
  storage.mjs              # validação de avatar (magic bytes/tamanho/MIME) e URL pública
  helpers.mjs              # consultas async, agregações, privacidade de listas, mapeamento de álbuns
  db.mjs                   # pool pg, parsers, withAnon/withUser/withAdmin, rate limiting
  env.mjs                  # carrega .env.local/.env sem imprimir valores
  constants.mjs            # cores, usernames reservados, blocklist de senhas
  legacy-password.mjs      # utilitários de senha do SQLite legado
  sqlite-db.mjs            # SQLite legado (scripts/testes de catálogo/seed)
src/
  pages/                   # 20 páginas (inclui ConfirmEmail, ForgotPassword, ResetPassword)
  components/              # Layout, AlbumCard, Stars, LogModal, ListFormModal, SaveToListModal, Avatar...
  context/                 # AuthContext, ToastContext
  lib/                     # api.ts, types.ts, format.ts, usePageTitle.ts
  styles/                  # CSS modular por área (base, layout, components, pages, stats, social...)
tests/
  pglite-server.mjs        # harness PGlite (WASM) + provedor Supabase falso
  rls.test.mjs             # RLS, trigger de perfil, Storage, rate limiting
  security.test.mjs        # API/BFF, CSRF/CSP, avatar, recuperação, listas privadas
  import-pg.test.mjs       # importação PostgreSQL (catálogo real de 40 álbuns + idempotência)
  seed-pg.test.mjs         # seed Supabase (12 personas, idempotência, produção)
  catalog.test.mjs         # validação, duplicatas, precedência, relatório
  import.test.mjs          # importação legada SQLite, proteção de manuais, seed
  fixtures.mjs
docs/
  RELATORIO_CATALOGO.md    # relatório completo do catálogo (fontes, conflitos, lacunas, sincronização)
  ANALISE_REFERENCIAS.md   # análise das referências e identidade original
DEPLOYMENT.md              # guia de deploy Vercel + Supabase (Auth, RLS, Storage, SMTP, backups, limites)
```

## Modelo de dados (resumo)

- **Catálogo externo:** `albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks`.
  `albums` guarda IDs/URLs externos, `release_date` + `edition_release_date`, `spotify_url_status`,
  `manual_fields_json`, `genre_sources_json` e `data_quality_json` (identidade, regra e precisão de data, conflitos, lacunas).
- **Usuários e interações (PostgreSQL/Supabase):** `users` (uuid ligado a `auth.users`, sem e-mail/senha),
  `diary_entries`, `favorites`, `want_to_listen`, `lists`, `list_items`, `list_likes`, `follows`, `entry_likes`,
  `activities`, mais `meta` e `private.rate_limits`. O schema SQLite legado em `database/schema.sql` mantém `sessions`
  e é usado apenas por scripts/testes locais.
- **RLS e privacidade:** RLS habilitada em todas as tabelas públicas; cada usuário só altera os próprios dados;
  listas privadas, itens e atividades associadas são visíveis apenas ao dono (no banco e na aplicação). A API
  executa consultas de usuário em transações com `SET LOCAL ROLE authenticated` + claims JWT.
- **Separação:** avaliações, resenhas, diário, favoritos, listas e seguidores vivem **somente** nas tabelas de
  usuários; nunca são gravados nos campos do catálogo. A nota média de um álbum é derivada da audição avaliada mais
  recente de cada usuário.
- **Precedência na sincronização:** curadoria/revisão manual (em `manual_fields`) > release canônico do MusicBrainz >
  Deezer/iTunes. Nulos recebidos nunca apagam valores confirmados; `release_date` da Deezer nunca vira data original.

## Limitações e transparência

- **Spotify:** o briefing trouxe apenas `https://open.spotify.com/` (página inicial), não um link de playlist/álbum,
  e não há credenciais da Web API no ambiente. Por isso `spotify_url`/`spotify_id` são `null`
  (`spotify_url_status: "nao_verificado"`) nos 40 álbuns; a UI mostra “Buscar no Spotify” e explica o motivo.
  Para uma seleção baseada em Spotify, é necessário **um link direto de playlist, álbum, artista ou perfil**.
- **iTunes ausente** em 8 álbuns; **`catalog_number` nulo** em 7; **`original_title` nulo** em todos (as fontes usam o
  mesmo título; não foi duplicado). Todas as razões estão em `data_quality.missing_fields` e em `/catalogo-fontes`.
- **Datas parciais:** 7 álbuns têm precisão de mês e 5 de ano; o dia 01 é usado apenas para manter `YYYY-MM-DD` e a
  precisão real fica em `data_quality.release_date_precision` (`day`/`month`/`year`). A UI exibe só o que é conhecido.
- **Edição digital ≠ lançamento original:** tracklist, capa e duração vêm da edição digital da Deezer
  (`edition_release_date`), enquanto `release_date` é a data original resolvida (explicada em `edition_note`).
- **Capas:** URLs do CDN da Deezer (`cover_xl`), com fallback visual; nenhum áudio é armazenado ou redistribuído.
- O relatório completo, com todos os conflitos e regras, está em [`docs/RELATORIO_CATALOGO.md`](docs/RELATORIO_CATALOGO.md).

## Testes

```bash
npm test                  # 52 testes (PGlite/RLS/API/seed/importação/parsers + catálogo legado)
npm run catalog:validate  # validação extra do arquivo final
```

- `tests/rls.test.mjs` — RLS em listas/itens/atividades/diário/favoritos/follows/atividades, escrita cruzada,
  anônimo somente leitura, trigger de perfil/username imutável, bucket `avatars` e policies de Storage,
  rate limiting atômico no schema `private` (PGlite/WASM).
- `tests/security.test.mjs` — API/BFF com provedor falso: listas privadas fora do feed e 404 no acesso direto,
  cadastro/senha forte/confirmação sem enumeração, login/cookie/logout/demo desligável, rate limit compartilhado
  entre instâncias, headers/CSP/CSRF, recuperação e redefinição de senha, avatar (magic bytes/tamanho/remoção),
  diário/favoritos/listas/follows/escrita cruzada.
- `tests/import-pg.test.mjs` — importação PostgreSQL com fixtures e **catálogo real de 40 álbuns** + idempotência.
- `tests/seed-pg.test.mjs` — seed social de 12 personas, idempotência/`--force`, recusa de produção sem
  `--allow-production`, desabilitação do login demo e exigência de catálogo importado.
- `tests/db-parsers.test.mjs` — regressão dos parsers `timestamptz` (offset `+00`) e `timestamp` do `pg`.
- `tests/catalog.test.mjs` — validação de campos/tipos/URLs/datas, ordem e duração das faixas, coerência
  `spotify_url` × `spotify_id`, duplicatas por ID externo e por título/artista/ano, `mergeAlbum` (campos manuais
  protegidos, `overrideManual`, nulos não apagam confirmados), relatório.
- `tests/import.test.mjs` — importação legada SQLite: idempotência, rejeição atômica de catálogo inválido/duplicado,
  atualização preenchendo lacunas sem apagar dados confirmados, proteção de campos manuais e seed/limpeza.

## Documentação

- [`DEPLOYMENT.md`](DEPLOYMENT.md) — deploy Vercel + Supabase: provisionamento, migrations/RLS, Auth/templates/SMTP, Storage, variáveis por ambiente, limites dos planos gratuitos, backup/recuperação e upgrade pago.
- [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — contexto vivo do projeto: fontes, método, decisões, limitações, bugs e próximas tarefas.
- [`BUGS_AND_SECURITY.md`](BUGS_AND_SECURITY.md) — registro de bugs e vulnerabilidades (com soluções e testes).
- [`CHANGELOG.md`](CHANGELOG.md) — registro datado de entregas.
- [`docs/RELATORIO_CATALOGO.md`](docs/RELATORIO_CATALOGO.md) — relatório do catálogo (inventário, ausentes, conflitos, regras, sincronização, testes).
- [`docs/ANALISE_REFERENCIAS.md`](docs/ANALISE_REFERENCIAS.md) — análise das referências e identidade original.

## Próximos passos sugeridos

1. Receber um link direto de playlist/álbum do Spotify (ou credenciais da Web API) para preencher `spotify_url`/`spotify_id`
   com verificação e atualizar `spotify_url_status`.
2. Ampliar a curadoria do catálogo (novos álbuns via `scripts/catalog-curation.mjs` + coleta em `data/raw/`) e
   preencher `catalog_number`/iTunes dos 7–8 casos ausentes com fontes oficiais de gravadoras.
3. Agendar `npm run catalog:fetch` (cron/CI) com revisão do `catalog-report.json` antes de importar.
4. Evoluir recursos sociais (notificações, comentários em listas, exportação do diário) mantendo a separação catálogo × usuários.
