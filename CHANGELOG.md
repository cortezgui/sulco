# Changelog

Todas as mudanças relevantes do projeto Sulco são registradas aqui. O formato segue, de modo simplificado,
[Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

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
