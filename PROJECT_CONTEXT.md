# PROJECT_CONTEXT — Sulco

> Documento de contexto vivo. **Leia este arquivo antes de continuar o projeto** (nova sessão, troca de modelo ou
> de agente) e confirme o estado real do código e dos dados antes de fazer alterações.

## Estado atual

- **Data do registro:** 2026-12-21
- **Produto:** Sulco — plataforma web full-stack de catalogação e avaliação de álbuns (“Sua vida em discos.”), em pt-BR.
- **Status:** completo e funcional. Frontend (17 páginas), API Express, SQLite, pipeline de catálogo,
  testes (27/27), documentação e relatório do catálogo.
- **Verificação:** `npx tsc --noEmit` ok · `npm run build` ok · `npm test` 27/27 · `npm run catalog:validate` 0 erros/0 duplicatas ·
  `npm run catalog:report` ok · `npm run db:reset` ok · `npm start` em `http://localhost:8787` · fluxos principais testados no browser (mobile 442 px e desktop 1440 px).
- **Repositório:** o diretório **não é um repositório git** (nenhum commit). `.gitignore` já existe para quando for inicializado.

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
6. Validação (`scripts/validate-catalog.mjs`, `catalog:validate`), relatório (`catalog:report` → `data/catalog-report.json`), importação idempotente (`scripts/import-catalog.mjs`) e seed social sintético (`scripts/seed-social.mjs`).
7. Sincronização futura via `scripts/fetch-catalog.mjs` (APIs públicas autorizadas, precedência e proteção de campos manuais).

## Quantidade de álbuns realmente identificados

- **40 álbuns** (24 internacionais + 16 brasileiros), **506 faixas**, **32,6 h** (`117 193 000 ms`), **51 gêneros** (123 atribuições, 2–4 por álbum), **12 escolhas editoriais**.
- **Décadas:** 1950 (1) · 1960 (5) · 1970 (12) · 1980 (4) · 1990 (6) · 2000 (4) · 2010 (4) · 2020 (4).
- **IDs:** Deezer 40/40 · MusicBrainz release 40/40 · iTunes 32/40.
- **Precisão de `release_date`:** `day` 28 · `month` 7 · `year` 5.
- **`catalog_number`:** 33/40 · **`spotify_url`/`spotify_id`:** 0/40 (não verificados) · **`original_title`:** nulo em 40/40 (não se aplica; fonte única de título).
- **Validação:** 0 erros · 0 duplicatas.

Lista completa, tabela de datas e conflitos: `docs/RELATORIO_CATALOGO.md` e `data/albums.json`.

## Arquivos gerados / entregáveis

| Arquivo | Conteúdo |
|---|---|
| `data/albums.json` | Catálogo final pronto para importação (40 álbuns, todos os campos do briefing + `edition_*`, `genre_sources`, `manual_fields`, `data_quality`, IDs/URLs externas). |
| `data/catalog-report.json` | Relatório legível por máquina: cobertura, ausentes, conflitos, duplicatas, gêneros, décadas, fontes usadas, limitações conhecidas. |
| `data/raw/deezer-itunes-2026-12-21.json` | Snapshot bruto Deezer + iTunes. |
| `data/raw/musicbrainz-2026-12-21.json` | Snapshot bruto MusicBrainz (release groups + releases oficiais). |
| `database/schema.sql`, `database/sulco.db` | Esquema e banco SQLite local (gerado por `npm run db:reset`; não versionado). |
| `docs/RELATORIO_CATALOGO.md` | Relatório do catálogo (inventário, ausentes, conflitos, regras, sincronização, testes). |
| `docs/ANALISE_REFERENCIAS.md` | Análise das referências e identidade original. |
| `README.md`, `PROJECT_CONTEXT.md`, `CHANGELOG.md` | Documentação de uso, contexto e registro datado. |

## Decisões tomadas

- **Marca e identidade:** “Sulco” — editorial/vinil moderno, fundo espresso `#12110f`, creme, coral `#ff5a36`, lime `#d7ff3f`; fontes Bricolage Grotesque, Instrument Serif, DM Sans, DM Mono (auto-hospedadas).
- **Stack:** Vite 7 + React 19 + TS, React Router 7, TanStack Query 5, `lucide-react`, `zod`; Express 5 + `node:sqlite`; sessão em cookie `HttpOnly` (`sulco_session`, `scrypt`); `node:test`.
- **Banco:** catálogo externo (`albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks`) separado de usuários/interações (`users`, `sessions`, `diary_entries`, `favorites`, `want_to_listen`, `lists`, `list_items`, `list_likes`, `follows`, `entry_likes`, `activities`). Nota média = audição avaliada mais recente de cada usuário.
- **Precedência:** curadoria/revisão manual (`manual_fields`) > MusicBrainz (release canônico) > Deezer/iTunes. Nulos recebidos nunca sobrescrevem confirmados; `mergeAlbum` só altera campo manual com `overrideManual` explícito. Sincronização valida antes de gravar e protege a tracklist de forma atômica (`tracks` + `track_count` + `total_duration_ms`).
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
- **Dados sociais:** seed sintético documentado (12 usuários, `marina`/`sulco1234` é a demo; 176 audições/57 resenhas, 70 favoritos, 53 “quero ouvir”, 12 listas, 58 follows, 438 curtidas em resenhas, 57 em listas). `seedSocial(db, {force})`; `clearSocialData` preserva o catálogo.
- **Frontend:** 17 páginas; landing com “Entrar como demonstração”; modais acessíveis; toasts; estados vazios; layout responsivo (barra lateral ≥ 1024 px, navegação inferior em telas menores); `usePageTitle`; fallback visual de capa.

## Limitações

- **Spotify:** link do briefing é só a home; sem credenciais da Web API. `spotify_url`/`spotify_id` nulos em 40/40. Para analisar uma seleção Spotify real é preciso **link direto** de playlist/álbum/artista/perfil (e, para automação, credenciais oficiais).
- **iTunes ausente** em 8 álbuns (`dark-side-of-the-moon`, `tim-maia-1973`, `tropicalia`, `homogenic`, `madvillainy`, `blonde`, `fetch-the-bolt-cutters`, `brat`).
- **`catalog_number` nulo** em 7 (`fruto-proibido`, `to-pimp-a-butterfly`, `blonde`, `el-mal-querer`, `amarelo`, `de-primeira`, `brat`).
- **`original_title` nulo** em 40 (não se aplica; não duplicar `album_title`).
- **Datas parciais** (7 mês, 5 ano) usam dia 01 apenas como preenchimento; a precisão real está em `data_quality`.
- **Edição digital ≠ original:** tracklist/capa/duração/rótulo da edição vigente da Deezer; diferenças explicadas em `edition_note` e `conflicts` (ex.: Getz/Gilberto 10 vs 8; Clube da Esquina 21 vs 15; To Pimp a Butterfly 16 vs 17; AmarElo 12 vs 11; A Love Supreme 4 vs 3; Songs in the Key of Life 21 vs 17).
- **Capas via CDN Deezer** (`cover_xl`), sem redistribuição de áudio; URLs podem mudar.
- **Dados sociais são sintéticos** (não representam pessoas reais).
- **Sincronização depende de APIs de terceiros** (limites de taxa/indisponibilidade); por design não há agendador embutido no servidor web.
- **`record_type` fixado em “Album”**; faceta Soundtrack de *Purple Rain* registrada em conflitos.

## Bugs encontrados e corrigidos

| Data | Bug | Correção |
|---|---|---|
| 2026-12-21 | `server/helpers.mjs` (`getCatalogRows`) usava `COALESCE(release_date, "9999-99-99")`; o SQLite do Node 22 trata aspas duplas como identificador → `no such column: "9999-99-99"` na API. | Trocado para aspas simples `'9999-99-99'`. |
| 2026-12-21 | Teste manual de UI em tela estreita: o botão “Adicionar álbum” em `/listas/:id` ficava atrás da navegação inferior fixa na posição inicial de scroll; toque acionava “Explorar”. Não é bug de código (comportamento de barra fixa): o botão é alcançável rolando a página; `main` já tem `padding-bottom: 100px`. | Nenhuma alteração; observar em testes futuros de UX (ex.: reduzir altura do herói no mobile). |
| 2026-12-21 | Overflow horizontal de 26 px na landing em telas estreitas (442 px): os anéis decorativos `.hero__rings` (503 px, `position: absolute`) ultrapassavam a viewport; `body` tinha `overflow-x: hidden`, mas o `scrollWidth` do documento ainda crescia. | Adicionado `overflow-x: clip` ao `html` em `src/styles/base.css`; `scrollWidth` passou a igualar a largura da viewport em todas as rotas testadas. |
| 2026-12-21 | Console 404 em `/api/lists/13` após excluir uma lista: o React Query ainda refaz a consulta da lista apagada antes do redirecionamento para `/listas`. | Esperado (recurso deixou de existir); sem ação. |

## Deploy na Vercel (2026-12-21)

- **Alvo:** plano gratuito (Hobby) — frontend estático pela CDN + **uma** função serverless para toda a API (`api/index.mjs`), invocada por rewrite (`vercel.json`).
- **Camada de dados no serverless:** SQLite em `/tmp/sulco.db`; a cada **cold start** o banco é reconstruído com `database/schema.sql` + `data/albums.json` (via `importCatalog`) + seed social (`seedSocial`). Enquanto a instância está quente, dados de usuários persistem; ao ser reciclada, volta ao estado demo. `marina / sulco1234` sempre funciona.
- **Arquivos-chave:** `vercel.json` (build/output/rewrites/`includeFiles: {data/**,database/**}`/`maxDuration 30`), `api/index.mjs` (entry), `server/paths.mjs` (resolver de raiz robusto — o bundle invalida `import.meta.url`), `server/app.mjs` (`createApp` compartilhado), `server/db.mjs` (raiz via resolver + `/tmp` no Vercel), `scripts/import-catalog.mjs` (raiz via resolver).
- **Verificação local:** simulação de cold start com banco novo em diretório temporário e cwd fora do projeto — catálogo 40, seed 12 usuários, login marina, diário/feed/busca/transparência ok; `npm test` 27/27; `tsc --noEmit`; `npm run build`; `npm start` (SPA + assets + API) ok.
- **Limitação:** plano Hobby tem disco efêmero; para persistência real, trocar a camada de dados por banco gerenciado (Turso/Neon) — mudança futura, fora do escopo atual.

## Próximas tarefas

1. **Spotify:** obter link direto de playlist/álbum/coleção do usuário (ou credenciais da Web API) para preencher `spotify_url`/`spotify_id` com verificação e mudar `spotify_url_status`; enquanto isso, manter a limitação visível.
2. **Catálogo:** ampliar a curadoria (novos slugs em `scripts/catalog-curation.mjs` + coleta via `fetch-catalog`/snapshots), preencher `catalog_number` e iTunes dos casos ausentes com fontes oficiais de gravadoras.
3. **Sincronização agendada:** rodar `npm run catalog:fetch` em CI/cron periódico, revisar `data/catalog-report.json` e então `catalog:import`.
4. **UX mobile:** revisar posicionamento de ações no topo de `/listas/:id` em telas estreitas (evitar sobreposição inicial com a barra inferior).
5. **Social (evolução):** notificações, comentários em listas, exportação do diário; manter sempre a separação catálogo × usuários.
6. **Repositório:** inicializar git e versionar (o `.gitignore` já cobre `node_modules`, `dist`, `database/*.db`, `.env`).

## Como reproduzir / validar rapidamente

```bash
npm install
npm run db:reset
npm run catalog:validate
npm run catalog:report
npm test
npm run build && npm start     # http://localhost:8787  (demo: marina / sulco1234)
# opcional: node scripts/fetch-catalog.mjs --slug=blue --dry-run
```
