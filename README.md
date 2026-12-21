# Sulco — sua vida em discos.

Plataforma web full-stack de catalogação musical dedicada a **álbuns**: descubra discos com dados verificáveis,
registre audições com estrelas e resenhas, monte listas, favorite álbuns, siga outros ouvintes, acompanhe um feed
de amigos e veja suas estatísticas. Inspirada em padrões funcionais de produto do Letterboxd e do Backloggd, mas
com identidade visual própria e foco em música brasileira e internacional em português do Brasil.

> **Estado:** funcional (frontend + API + banco + pipeline de catálogo + testes + documentação).
> Catálogo curado com **40 álbuns**, **506 faixas**, **32,6 h** de música; **12 escolhas editoriais**;
> **27 testes** automatizados; nenhum dado de catálogo inventado.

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
  (visão geral, estatísticas, resenhas, listas, seguidores, seguindo), edição de nome, bio e cor do avatar.
- **Estatísticas** (`/estatisticas`): audições, álbuns únicos, resenhas, média das notas, tempo de música, gêneros e
  artistas mais ouvidos, distribuição por nota/década e histórico anual.
- **Conta** (`/entrar`, `/criar-conta`): cadastro, login, sessão em cookie `HttpOnly`; botão **“Entrar como demonstração”**.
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
| Backend | Node.js ≥ 22.5 · Express 5 · `node:sqlite` (`DatabaseSync`) |
| Autenticação | Sessão em cookie (`sulco_session`, `HttpOnly`, `SameSite=Lax`), hash `scrypt` |
| Dados | `data/albums.json` + snapshots brutos em `data/raw/*.json` (Deezer, iTunes, MusicBrainz) |
| Testes | `node:test` (27 testes: catálogo, importação/atualização, merge/precedência, campos ausentes, seed) |
| Dev | `concurrently` (API + Vite com proxy) |

## Como rodar

Requisitos: **Node.js 22.5 ou superior** (usa `node:sqlite` nativo) e npm.

```bash
npm install            # instala dependências
npm run db:reset       # recria database/sulco.db, importa o catálogo e roda o seed social sintético
npm run dev            # desenvolvimento: API em :8787 + Vite em :5173 (proxy /api -> :8787)
# ou
npm run build && npm start   # produção: build do frontend + Express servindo dist/ e API em http://localhost:8787
```

- Abra **http://localhost:8787** (produção) ou **http://localhost:5173** (dev).
- **Conta demo:** usuário `marina` · senha `sulco1234` (ou clique em “Entrar como demonstração”). Os dados dos
  outros 11 usuários demo também usam a senha `sulco1234`.
- Variáveis opcionais (ver `.env.example`): `PORT` (padrão `8787`), `SULCO_DB_PATH` (padrão `database/sulco.db`),
  `NODE_ENV=production` para cookies `Secure`.

### Scripts npm

| Script | O que faz |
|---|---|
| `npm run dev` | API (watch) + Vite em paralelo |
| `npm run build` / `npm start` | Build de produção e servidor Express com `dist/` + API |
| `npm run db:reset` | Recria o banco a partir de `database/schema.sql`, importa o catálogo e roda o seed social |
| `npm run catalog:build` | Regenera `data/albums.json` a partir de `data/raw/*.json` + curadoria |
| `npm run catalog:validate` | Valida estrutura, regras de negócio, URLs, datas, faixas e duplicatas |
| `npm run catalog:report` | Regenera `data/catalog-report.json` sem tocar no banco (`--report-only`) |
| `npm run catalog:import` | Importa/atualiza o catálogo no SQLite (idempotente; aborta se houver erro/duplicata) |
| `npm run catalog:fetch` | Sincroniza via APIs públicas autorizadas respeitando precedência (`-- --slug=blue --dry-run` para testar) |
| `npm test` | Roda os 27 testes (`node --test tests/*.test.mjs`) |

## Deploy na Vercel (plano gratuito / Hobby)

O Sulco roda no plano gratuito da Vercel: o frontend estático (build do Vite) sai direto da CDN e toda a API
vira **uma função serverless** (`api/index.mjs`) invocada por rewrite.

| Arquivo | Papel |
|---|---|
| `vercel.json` | Build do Vite com saída em `dist/`; `/api/*` reescrito para a função `api/index.mjs`; demais caminhos caem no SPA (`index.html`); `includeFiles` empacota `data/**` e `database/**` dentro da função; `maxDuration: 30s`. |
| `api/index.mjs` | Entrypoint serverless: abre o SQLite em `/tmp` e, a cada **cold start**, reconstrói o banco a partir dos arquivos versionados (`database/schema.sql` + `data/albums.json` + seed social). |
| `server/paths.mjs` | Resolver robusto da raiz do projeto (o bundle serverless perde `import.meta.url` como referência de diretório). |
| `server/app.mjs` | `createApp(db)` compartilhado entre o servidor local (`server/index.mjs`) e a função serverless. |

```bash
npm i -g vercel        # uma vez
vercel login           # autentica no navegador
vercel env add COOKIE_SECURE production   # valor: true (cookie Secure no HTTPS)
vercel deploy --prod
```

- O plano gratuito tem **disco efêmero**: enquanto a função permanece quente, cadastros, listas e audições
  persistem; quando a instância é reciclada, o banco volta ao estado de demonstração (catálogo + 12 perfis
  sintéticos; a conta `marina / sulco1234` sempre funciona). Para persistência real seria necessário um banco
  gerenciado (ex.: Turso/Neon) trocando a camada de dados.
- Limites do plano Hobby: 100 GB-h de execução/mês, funções com até 60 s e 1 GB de memória, SSL grátis em
  `*.vercel.app` — mais que suficiente para demonstração.

## Conta demo e dados

- **Usuários:** 12 perfis sintéticos (a conta demo é `marina`, “Marina Duarte”). Todos com senha `sulco1234`.
- **Dados sociais de demonstração** (gerados por `scripts/seed-social.mjs`): 176 audições (57 resenhas), 70 favoritos,
  53 “quero ouvir”, 12 listas (11 públicas + 1 privada da marina), 58 follows, 438 curtidas em resenhas, 57 curtidas
  em listas. **São sintéticos** e ficam em tabelas separadas do catálogo externo.
- **Catálogo externo:** 40 álbuns reais e verificáveis, 506 faixas, 51 gêneros, 12 escolhas editoriais.
  Tudo importado de fontes públicas registradas em `data/raw/` (consultadas em 2026-12-21) e documentado em
  [`docs/RELATORIO_CATALOGO.md`](docs/RELATORIO_CATALOGO.md).

## Estrutura de pastas

```
api/
  index.mjs                # função serverless da Vercel (cold start reconstrói /tmp/sulco.db)
database/
  schema.sql               # tabelas do catálogo externo + tabelas de usuários/interações
  sulco.db                 # banco SQLite local (gerado; não versionado)
data/
  albums.json              # catálogo final pronto para importação (40 álbuns)
  catalog-report.json      # relatório de cobertura, ausentes, conflitos e duplicatas
  raw/                     # snapshots brutos Deezer/iTunes/MusicBrainz (data de consulta 2026-12-21)
scripts/
  catalog-curation.mjs     # curadoria por slug: títulos, artistas, gêneros/fontes, notas, overrides, conflitos
  build-catalog.mjs        # monta albums.json a partir de raw + curadoria
  catalog-lib.mjs          # validação, identidade, duplicatas, merge com precedência, relatório
  validate-catalog.mjs     # validação independente do catálogo
  import-catalog.mjs       # importação/atualização idempotente + relatório (--report-only)
  fetch-catalog.mjs        # sincronização autorizada com precedência e proteção de campos manuais
  reset-db.mjs             # reset do banco + import + seed social
  seed-social.mjs          # dados sociais sintéticos (12 usuários)
server/
  app.mjs                  # createApp(db) compartilhado entre local e serverless
  index.mjs                # servidor local: createApp + listen (estáticos de dist/, fallback SPA)
  api.mjs                  # rotas /api/*
  auth.mjs                 # sessão, scrypt, cookies
  helpers.mjs              # consultas, agregações, mapeamento de álbuns
  db.mjs                   # abertura do SQLite e migrações leves
src/
  pages/                   # 17 páginas (Landing, Explore, Album, Diary, Lists, ListDetail, Feed, ...)
  components/              # Layout, AlbumCard, Stars, LogModal, ListFormModal, SaveToListModal, StatsView...
  context/                 # AuthContext, ToastContext
  lib/                     # api.ts, types.ts, format.ts, usePageTitle.ts
  styles/                  # CSS modular por área (base, layout, components, pages, stats, social...)
tests/
  catalog.test.mjs         # validação, duplicatas, precedência, relatório
  import.test.mjs          # importação, atualização, ausentes, proteção de manuais, seed
  fixtures.mjs
docs/
  RELATORIO_CATALOGO.md    # relatório completo do catálogo (fontes, conflitos, lacunas, sincronização)
  ANALISE_REFERENCIAS.md   # análise das referências e identidade original
```

## Modelo de dados (resumo)

- **Catálogo externo:** `albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks`.
  `albums` guarda IDs/URLs externos, `release_date` + `edition_release_date`, `spotify_url_status`,
  `manual_fields_json`, `genre_sources_json` e `data_quality_json` (identidade, regra e precisão de data, conflitos, lacunas).
- **Usuários e interações:** `users`, `sessions`, `diary_entries`, `favorites`, `want_to_listen`, `lists`,
  `list_items`, `list_likes`, `follows`, `entry_likes`, `activities`.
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
npm test                  # 27 testes (catálogo, importação, atualização, campos ausentes, precedência, seed)
npm run catalog:validate  # validação extra do arquivo final
```

- `tests/catalog.test.mjs` — validação de campos/tipos/URLs/datas, ordem e duração das faixas, coerência
  `spotify_url` × `spotify_id`, duplicatas por ID externo e por título/artista/ano, `mergeAlbum` (campos manuais
  protegidos, `overrideManual`, nulos não apagam confirmados), relatório.
- `tests/import.test.mjs` — importação completa na ordem, idempotência, rejeição atômica de catálogo inválido/duplicado,
  atualização preenchendo lacunas sem apagar dados confirmados, manutenção de campos revisados manualmente,
  troca de tracklist preservando dados de usuários, álbum removido do catálogo marcado como `stale`, seed e limpeza.

## Documentação

- [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) — contexto vivo do projeto: fontes, método, decisões, limitações, bugs e próximas tarefas.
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
