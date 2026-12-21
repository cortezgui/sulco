# Relatório do catálogo — Sulco

**Data da coleta e verificação:** 2026-12-21 (UTC)
**Arquivo gerado:** `data/albums.json` (40 álbuns, 506 faixas, 32,6 h de música)
**Relatório legível por máquina:** `data/catalog-report.json` (gerado por `npm run catalog:report`)
**Snapshots brutos versionados:** `data/raw/deezer-itunes-2026-12-21.json` e `data/raw/musicbrainz-2026-12-21.json`
**Construtor:** `scripts/build-catalog.mjs` + `scripts/catalog-curation.mjs` (regenera `data/albums.json` a partir dos snapshots)
**Validador:** `scripts/validate-catalog.mjs` · **Importador:** `scripts/import-catalog.mjs` · **Sincronização:** `scripts/fetch-catalog.mjs`

> Este relatório acompanha o briefing de referência em PDF. Ele registra o que foi efetivamente
> identificado em fontes públicas, o que ficou ausente, os conflitos encontrados e a regra aplicada
> para resolvê-los. Nenhum álbum, ID ou URL foi inventado.

---

## 1. Resumo executivo

| Indicador | Valor |
|---|---|
| Álbuns identificados e catalogados | **40** (24 internacionais + 16 brasileiros) |
| Faixas na ordem da edição catalogada | **506** (mín. 4 em *A Love Supreme*; máx. 23 em *Afrociberdelia*) |
| Duração somada das faixas | **32,6 h** (`117 193 000 ms`) |
| Gêneros distintos | **51** (123 atribuições, 2–4 por álbum, todas com fonte por gênero) |
| Décadas representadas | 1950 (1) · 1960 (5) · 1970 (12) · 1980 (4) · 1990 (6) · 2000 (4) · 2010 (4) · 2020 (4) |
| Escolhas editoriais (`editorial_pick`) | **12** |
| Erros de validação | **0** |
| Duplicatas detectadas | **0** |
| IDs Deezer / iTunes / MusicBrainz (release) | 40 / 32 / 40 |
| Links Spotify verificados | **0 de 40** (ver §5 — limitação de escopo) |
| `release_date` com precisão de dia / mês / ano | 28 / 7 / 5 |

**Arquivos de dados gerados**

- `data/albums.json` — catálogo final pronto para importação (array de 40 álbuns, todos os campos de `CATALOG_FIELDS`, `manual_fields` e `data_quality`).
- `data/catalog-report.json` — cobertura campo a campo, listas de ausentes, contagem de gêneros/décadas, duplicatas, erros, fontes usadas.
- `data/raw/deezer-itunes-2026-12-21.json` — snapshot bruto da Deezer API (álbum, capa, contribuintes, faixas) e da iTunes Search/Lookup API (32 álbuns).
- `data/raw/musicbrainz-2026-12-21.json` — snapshot bruto do MusicBrainz (release group + até 100 releases oficiais por álbum, com selo, país, código de catálogo, código de barras e tracklist).

---

## 2. Referências e fontes consultadas

| Referência | O que foi usado | Acesso em | Situação |
|---|---|---|---|
| **Spotify** (`https://open.spotify.com/`) | Apenas a página inicial indicada no briefing | 2026-12-21 | **Limitação registrada.** O link é a home do Spotify, não uma playlist/álbum/coleção. Não há credenciais da Spotify Web API no ambiente. Não foi feito scraping nem tentativa de contornar autenticação. Nenhum ID/URL de álbum foi inferido. |
| **Deezer API** (`api.deezer.com`) | Edição digital corrente: título, artistas/contribuintes, capa (`cover_xl`), selo, UPC, data da edição, tracklist na ordem (posição, disco, duração, artista da faixa), previews de gênero | 2026-12-21 | Público, sem chave. 40/40 álbuns. |
| **Apple iTunes Search/Lookup API** (`itunes.apple.com`) | Data original mais precisa disponível, contagem de faixas, gênero primário, país da loja US, URL | 2026-12-21 | Público. 32/40 álbuns (8 sem correspondência confirmada — ver §4). |
| **MusicBrainz Web Service** (`musicbrainz.org/ws/2`) | Release group (data original, tipo primário/secundário, gêneros, tags, artistas, relações de URL) e releases oficiais (data, país, selo, código de catálogo, código de barras, mídia/tracklist) | 2026-12-21 | Público, User-Agent próprio, 1 requisição/s. 40/40 álbuns. |
| **Backloggd** (`https://backloggd.com/`) e **Letterboxd** (`https://letterboxd.com/`) | Padrões funcionais de produto (diário, nota, resenha, listas, favoritos, seguir, feed, estatísticas); nenhum layout, marca ou texto foi copiado | 2026-12-21 | Detalhamento em `docs/ANALISE_REFERENCIAS.md`. |
| **Fontes oficiais de artistas/gravadoras** | Não usadas como fonte primária nesta rodada | — | Ficam como complemento para campos que continuam nulos (ex.: `catalog_number`). |

**Método de coleta** (ver `data/raw/*.json` → `collected_at`, `sources`, `notes`):

1. Definição da seleção editorial (24 álbuns internacionais canônicos + 16 álbuns brasileiros, de 1959 a 2024), sem depender de playlist do Spotify.
2. Resolução de cada álbum para um `deezer_id` (e `itunes_id` quando havia correspondência inequívoca na loja US) e para um *release group* do MusicBrainz (`rg_id`).
3. Coleta dos snapshots brutos (Deezer, iTunes, MusicBrainz) e persistência em `data/raw/` com data de coleta.
4. Aplicação das regras de precedência e de curadoria por `scripts/build-catalog.mjs`, que valida e grava `data/albums.json`.
5. Validação independente (`npm run catalog:validate`), relatório (`npm run catalog:report`) e importação para SQLite (`npm run catalog:import`).

---

## 3. Inventário dos álbuns identificados

Cada linha corresponde a um registro concreto e verificável: `deezer_id`, `itunes_id` (quando existente), `musicbrainz_release_id` e `musicbrainz_release_group_id` estão em `data/albums.json`, e as URLs de consulta usadas estão em `sources` de cada álbum. "Edição digital" é a edição da Deezer de onde vêm capa e tracklist; a data original é a resolvida pela regra do §6.

| # | Álbum | Artistas principais | Data original (precisão) | Selo · País · Código | Faixas | Edição digital (Deezer) |
|---|-------|---------------------|--------------------------|----------------------|--------|--------------------------|
| 1 | **Kind of Blue** (`kind-of-blue`) | Miles Davis | 1959-08-17 (day) | Columbia · US · CL 1355 | 5 | 2021-05-01 |
| 2 | **A Love Supreme** (`a-love-supreme`) | John Coltrane | 1965-01-01 (month) | impulse! · US · 314 589 596-2 | 4 | 2016-05-06 |
| 3 | **Getz/Gilberto** (`getz-gilberto`) | Stan Getz, João Gilberto | 1964-03-01 (month) | Verve · XE · 521 414-2 | 10 | 2016-10-14 |
| 4 | **Os Mutantes** (`os-mutantes`) | Os Mutantes | 1968-06-01 (month) | Polydor · BR · LPNG 44.018 | 11 | 1992-04-22 |
| 5 | **Tropicália Ou Panis Et Circensis** (`tropicalia`) | Caetano Veloso, Gilberto Gil, Gal Costa, Os Mutantes, Nara Leão | 1968-07-01 (month) | Philips · BR · R 765.040 L | 12 | 1968-01-01 |
| 6 | **Abbey Road** (`abbey-road`) | The Beatles | 1969-09-26 (day) | Apple Records · GB · PCS 7088 | 17 | 2015-12-24 · "Abbey Road (Remastered 2009)" |
| 7 | **Blue** (`blue`) | Joni Mitchell | 1971-06-22 (day) | Reprise Records · US · MS 2038 | 10 | 1975-06-30 |
| 8 | **Construção** (`construcao`) | Chico Buarque | 1971-01-01 (year) | Philips · BR · 6349 017 | 10 | 1971-01-01 |
| 9 | **Clube da Esquina** (`clube-da-esquina`) | Milton Nascimento, Lô Borges | 1972-03-01 (month) | Odeon · BR · MOAB 6005/6 | 21 | 2019-07-26 |
| 10 | **Acabou Chorare** (`acabou-chorare`) | Novos Baianos | 1972-02-10 (day) | Som Livre · BR · SSIG-6004 | 10 | 2010-08-10 |
| 11 | **Transa** (`transa`) | Caetano Veloso | 1972-06-01 (month) | Philips · BR · 6349 026 | 7 | 2006-03-07 |
| 12 | **The Dark Side of the Moon** (`dark-side-of-the-moon`) | Pink Floyd | 1973-03-24 (day) | Harvest · GB · SHVL 804 | 10 | 1973-03-02 |
| 13 | **Tim Maia 1973** (`tim-maia-1973`) | Tim Maia | 1973-01-01 (year) | Polydor · BR · 2451041 | 12 | 2018-09-28 |
| 14 | **A Tábua de Esmeralda** (`tabua-de-esmeralda`) | Jorge Ben Jor | 1974-01-01 (year) | Philips · BR · 6349 083 | 12 | 2006-03-07 |
| 15 | **Fruto Proibido** (`fruto-proibido`) | Rita Lee, Tutti Frutti | 1975-01-01 (year) | Som Livre · BR · — | 9 | 2006-01-06 |
| 16 | **Cartola (1976)** (`cartola-1976`) | Cartola | 1976-01-01 (year) | Discos Marcus Pereira · BR · MPL 9325 | 12 | 2016-08-12 |
| 17 | **Songs in the Key of Life** (`songs-in-the-key-of-life`) | Stevie Wonder | 1976-09-28 (day) | Tamla · US · T13-340C2 | 21 | 2026-11-06 |
| 18 | **Rumours** (`rumours`) | Fleetwood Mac | 1977-02-04 (day) | Warner Bros. Records · US · BSK 3010 | 11 | 1977-02-04 |
| 19 | **Thriller** (`thriller`) | Michael Jackson | 1982-11-30 (day) | Epic · GB · EPC 85930 | 9 | 1983-08-01 |
| 20 | **Purple Rain** (`purple-rain`) | Prince, The Revolution | 1984-06-25 (day) | Warner Bros. Records · US · 1-25110 | 9 | 2005-05-18 |
| 21 | **Hounds of Love** (`hounds-of-love`) | Kate Bush | 1985-09-16 (day) | EMI · IT · 54 2403841 | 12 | 2011-05-16 |
| 22 | **Dois** (`dois`) | Legião Urbana | 1986-07-01 (month) | EMI · BR · 31C 064 422961 | 12 | 2007-09-01 |
| 23 | **Homogenic** (`homogenic`) | Björk | 1997-09-20 (day) | One Little Indian Records · GB · TPLP71 | 10 | 1997-09-22 |
| 24 | **OK Computer** (`ok-computer`) | Radiohead | 1997-05-21 (day) | EMI · JP · TOCP-50201 | 12 | 1997-06-17 |
| 25 | **The Miseducation of Lauryn Hill** (`miseducation`) | Lauryn Hill | 1998-08-19 (day) | Ruffhouse Records · US · CK 69035 | 16 | 2006-03-25 |
| 26 | **Bocanada** (`bocanada`) | Gustavo Cerati | 1999-06-28 (day) | Ariola · AR · 74321688432 | 15 | 1999-06-01 |
| 27 | **Afrociberdelia** (`afrociberdelia`) | Chico Science, Nação Zumbi | 1996-05-15 (day) | Chaos Recordings · BR · 479255 2 | 23 | 1996-05-15 |
| 28 | **Sobrevivendo no Inferno** (`sobrevivendo-no-inferno`) | Racionais MC's | 1997-12-20 (day) | Cosa Nostra · BR · RA 001 | 12 | 2017-01-27 |
| 29 | **Discovery** (`discovery`) | Daft Punk | 2001-02-26 (day) | Parlophone · AU · 8100172 | 14 | 2001-03-07 |
| 30 | **Ventura** (`ventura`) | Los Hermanos | 2003-05-07 (day) | BMG Brasil Ltda. · BR · 82876522272 | 15 | 2003-07-16 |
| 31 | **Madvillainy** (`madvillainy`) | Madvillain | 2004-03-19 (day) | Stones Throw Records · US · STH2065 | 22 | 2004-03-24 |
| 32 | **Back to Black** (`back-to-black`) | Amy Winehouse | 2006-10-30 (day) | Universal Records · GB · 171 304 1 | 11 | 2006-10-30 |
| 33 | **To Pimp a Butterfly** (`to-pimp-a-butterfly`) | Kendrick Lamar | 2015-03-15 (day) | Aftermath Entertainment · XW · — | 16 | 2015-03-16 |
| 34 | **Blonde** (`blonde`) | Frank Ocean | 2016-08-20 (day) | Boys Don’t Cry · XW · — | 17 | 2016-08-20 |
| 35 | **El Mal Querer** (`el-mal-querer`) | ROSALÍA | 2018-11-02 (day) | Sony Music · XW · — | 11 | 2018-11-02 |
| 36 | **AmarElo** (`amarelo`) | Emicida | 2019-10-30 (day) | Laboratório Fantasma · BR · — | 12 | 2019-10-30 |
| 37 | **Fetch the Bolt Cutters** (`fetch-the-bolt-cutters`) | Fiona Apple | 2020-04-17 (day) | Epic · XW · G010004354185M | 13 | 2020-04-17 |
| 38 | **De Primeira** (`de-primeira`) | Marina Sena | 2021-08-19 (day) | A Quadrilha · XW · — | 10 | 2021-08-19 |
| 39 | **Renaissance** (`renaissance`) | Beyoncé | 2022-07-29 (day) | Columbia · US · 19658747571 | 16 | 2022-07-29 |
| 40 | **Brat** (`brat`) | Charli xcx | 2024-06-07 (day) | Atlantic · US · — | 15 | 2024-06-07 |

> A ordem acima é a ordem editorial do catálogo (internacionais e brasileiros entrelaçados), não uma ordenação cronológica estrita. `XW` é o código MusicBrainz para "internacional / sem país único"; `XE` é "Europa".

**Escolhas editoriais (`editorial_pick: true`):** Kind of Blue, Getz/Gilberto, Tropicália Ou Panis Et Circensis, Blue, Construção, Clube da Esquina, A Tábua de Esmeralda, Cartola (1976), Sobrevivendo no Inferno, Madvillainy, Blonde, De Primeira.

**Capa e mídia:** `cover_url` usa `cover_xl` do CDN da Deezer (`cdn-images.dzcdn.net`), com `cover_source: "Deezer"`. Nenhum arquivo de áudio é armazenado ou redistribuído; não há download de faixas nem de previews.

---

## 4. Campos ausentes e cobertura

Cobertura por campo em `data/albums.json` (calculada em `data/catalog-report.json`):

| Campo | Cobertura | Observação |
|---|---|---|
| `album_title`, `artists`, `release_date`, `cover_url`, `cover_source`, `genres`, `genre_sources`, `track_count`, `total_duration_ms`, `record_type`, `label`, `country`, `barcode`, `deezer_id`, `deezer_url`, `musicbrainz_release_id`, `musicbrainz_release_group_id`, `musicbrainz_url`, `sources`, `verified_at`, `edition_release_date`, `editorial_note`, `editorial_pick`, `data_quality` | 40/40 | Completos |
| `itunes_id`, `itunes_url` | 32/40 | Ausentes em 8 álbuns (§ abaixo) |
| `catalog_number` | 33/40 | Nulo em 7 álbuns |
| `spotify_url`, `spotify_id` | 0/40 | **Não verificados** em todos; `spotify_url_status: "nao_verificado"` |
| `original_title` | 0/40 | Não aplicável: todas as fontes consultadas usam o mesmo título; mantido `null` em vez de duplicar `album_title` |
| `featured_artists` | 1/40 | Apenas *Getz/Gilberto* tem participação destacada confirmada (Antônio Carlos Jobim) |
| `edition_title` | 1/40 | Apenas *Abbey Road* — "Abbey Road (Remastered 2009)", título bruto da Deezer |

**Lista de ausentes (registrada também em `data_quality.missing_fields` de cada álbum, com a razão):**

- **`spotify_url` e `spotify_id` — 40 álbuns.** O briefing trouxe apenas `https://open.spotify.com/` (página inicial), não um link de álbum/playlist/coleção; não há credenciais da Spotify Web API no ambiente. Pela regra do briefing, nenhum ID foi inferido. A interface do álbum mostra um link *"Buscar no Spotify"* (busca pública por título + artista) em vez de um link direto não verificado.
- **`itunes_id` / `itunes_url` — 8 álbuns:** `dark-side-of-the-moon`, `tim-maia-1973`, `tropicalia`, `homogenic`, `madvillainy`, `blonde`, `fetch-the-bolt-cutters`, `brat`. A iTunes Search API (loja US) não retornou correspondência inequívoca em 2026-12-21. *Tropicália Ou Panis Et Circensis* também não tem iTunes; sua identificação usa Deezer + MusicBrainz (release `dee8bfce…`).
- **`catalog_number` — 7 álbuns:** `fruto-proibido` (Som Livre), `to-pimp-a-butterfly` (Aftermath), `blonde` (Boys Don’t Cry), `el-mal-querer` (Sony Music), `amarelo` (Laboratório Fantasma), `de-primeira` (A Quadrilha), `brat` (Atlantic). O release canônico do MusicBrainz não informa código de catálogo e não havia outra fonte verificável.
- **`original_title` — 40 álbuns:** não aplicável (ver acima).
- **`edition_title` — 39 álbuns:** nulo quando o título bruto da Deezer não carrega marcador de edição; a edição digital continua descrita em `data_quality.edition_note` e datada em `edition_release_date`.

---

## 5. Limitações

1. **Spotify — seleção não analisada.** O link fornecido é a página inicial do Spotify. Não há como afirmar que existe uma seleção/playlist específica por trás dele. Para analisar uma coleção real do Spotify, é necessário **um link direto de playlist, álbum, artista ou perfil público** e, para uso automatizado, credenciais da Web API. A análise do catálogo não depende do Spotify: os dados vêm de Deezer, iTunes e MusicBrainz, e os campos Spotify ficam `null` até haver verificação autorizada.
2. **Catálogo é uma curadoria, não o universo inteiro.** 40 álbuns selecionados editorialmente (24 internacionais + 16 brasileiros). A ausência de um artista/álbum não significa ausência na fonte.
3. **Edições digitais ≠ lançamentos originais.** Tracklist, capa e duração vêm da edição digital disponível na Deezer (que às vezes é remasterizada, comemorativa ou com bônus). O campo `release_date` é a data original; `edition_release_date` e `edition_title` descrevem a edição da Deezer; `data_quality.edition_note` explica a diferença. Exemplos: *Abbey Road* (remaster 2009, 17 faixas), *Songs in the Key of Life* (21 faixas, inclui EP bônus), *Getz/Gilberto* (Verve Master Edition, 10 faixas), *Clube da Esquina* (21 faixas na Deezer; iTunes lista 15), *A Love Supreme* (4 faixas; LP original tinha 3).
4. **Precisão de datas.** 7 álbuns têm data original só no mês e 5 só no ano. Para manter o tipo `YYYY-MM-DD` do briefing, o dia (e o mês, quando só há ano) é preenchido com `01` e a precisão real fica em `data_quality.release_date_precision` (`day`/`month`/`year`) e em `release_date_rule`. Isso está documentado álbum a álbum e na linha do tempo da UI (que exibe só ano/mês quando a precisão é menor).
5. **Divergências entre fontes** de data, contagem de faixas, créditos de artista, selo, país, código de barras e tipo de registro estão em `data_quality.conflicts` (com valores por fonte e resolução). Nenhuma foi "escondida".
6. **`edition_release_date` da Deezer** é a data da edição digital e nunca é usada como data original. Em alguns casos ela é anterior à data original adotada (ex.: *Dark Side of the Moon* 1973-03-02 vs 1973-03-24) ou é uma reedição recente (ex.: *Songs in the Key of Life* 2026-11-06); isso é apenas a data da edição da Deezer.
7. **Capa por CDN de terceiros.** As URLs de capa apontam para o CDN da Deezer e podem mudar/expirar; a UI tem fallback visual quando a imagem não carrega. Não há redistribuição de arte nem de áudio.
8. **Dados de usuários são sintéticos no seed.** Os 12 usuários demo, 176 audições, 57 resenhas, 70 favoritos, 53 "quero ouvir", 12 listas, 58 follows, 438 curtidas em resenhas e 57 curtidas em listas são **dados de demonstração** gerados por `scripts/seed-social.mjs`; não representam pessoas reais. O catálogo externo e os dados gerados por usuários ficam em tabelas separadas no SQLite.
9. **`record_type` fixado em "Album".** *Purple Rain* é também trilha sonora (Soundtrack no iTunes e tipo secundário no MusicBrainz); a faceta está registrada em `data_quality.conflicts` em vez de virar outro tipo.
10. **A sincronização depende de APIs de terceiros.** Limites de taxa (Deezer, iTunes) e disponibilidade do MusicBrainz podem causar falhas parciais; `scripts/fetch-catalog.mjs` registra falhas por slug e não grava resultado inválido.

---

## 6. Decisões, regras de precedência e conflitos

### 6.1 Precedência de campos

| Campo | Precedência | Proteção |
|---|---|---|
| `release_date` (data original), `genres`, `genre_sources`, `editorial_note`, `editorial_pick` | Curadoria (sempre em `manual_fields`) | Nunca sobrescritos por sincronização |
| `album_title`, `artists`, `featured_artists`, `tracks` (quando corrigidos) | Curadoria quando o valor difere da Deezer/necessita correção; listados em `manual_fields` | Nunca sobrescritos sem `--override-manual` |
| `label`, `country`, `catalog_number`, `barcode`, release canônico (`musicbrainz_release_id`) | **Curadoria/override > release canônico do MusicBrainz > Deezer/iTunes** | Overrides (ex.: `amarelo`) em `manual_fields` |
| Tracklist, duração, capa, `edition_release_date` | Deezer (edição digital vigente) | Se `tracks` é manual e a Deezer mudou a lista, a tracklist é preservada por inteiro |
| `spotify_url`, `spotify_id` | Nunca derivados por adivinhação; ficam `null` com `spotify_url_status: "nao_verificado"` | — |

Regra de merge (`mergeAlbum` em `scripts/catalog-lib.mjs`): campo em `manual_fields` só é alterado com `overrideManual` explícito; valores `null`, vazios ou ausentes recebidos **nunca apagam** dado confirmado (só preenchem campo que estava nulo). Tudo isso é coberto por testes (`tests/catalog.test.mjs`, `tests/import.test.mjs`).

### 6.2 Regra da data original (`release_date`)

1. **Release group do MusicBrainz com data completa (`YYYY-MM-DD`)** e corroborada por release oficial na mesma data **ou** pelo iTunes → usa a data do release group (`precision: day`).
2. **Data completa não corroborada** → usa a data mais antiga corroborada por release oficial de mesma tracklist/iTunes. Único caso: `hounds-of-love` (o release group diz 1985-07-30, mas só há releases oficiais Promotion nessa data; os releases oficiais de 12 faixas e o iTunes apontam **1985-09-16**). Conflito registrado.
3. **Data do release group só com mês (`YYYY-MM`)** → se o iTunes tem data completa no mesmo mês, usa a do iTunes (ano-mês-dia; `precision: month` porque o dia não é confirmado por fonte independente); caso contrário usa `YYYY-MM-01` (`precision: month`). `os-mutantes`: iTunes 1968-01-01 é início de ano impreciso e foi descartado; adotado 1968-06-01.
4. **Data do release group só com ano (`YYYY`)** → se o iTunes tem data mais precisa dentro daquele ano, usa a do iTunes (`precision: month` se dia = 01; `precision: day` caso contrário); senão `YYYY-01-01` (`precision: year`).
5. A `release_date` da Deezer **nunca** é usada como data original — é a data da edição digital e vai para `edition_release_date`.

Tabela completa das 32 divergências de data (8 álbuns têm as três fontes concordando ou não têm conflito de data):

| Álbum | Deezer (edição) | iTunes | MusicBrainz (release group) | Data adotada | Regra |
|-------|-----------------|--------|-----------------------------|--------------|-------|
| `kind-of-blue` | 2021-05-01 | 1959-08-17 | 1959-08-17 | **1959-08-17** | rg-full-corroborated |
| `a-love-supreme` | 2016-05-06 | 1965-01-01 | 1965-01 | **1965-01-01** | rg-month+itunes |
| `getz-gilberto` | 2016-10-14 | 1964-03-01 | 1964-03 | **1964-03-01** | rg-month+itunes |
| `os-mutantes` | 1992-04-22 | 1968-01-01 | 1968-06 | **1968-06-01** | rg-month |
| `tropicalia` | 1968-01-01 | — | 1968-07 | **1968-07-01** | rg-month |
| `abbey-road` | 2015-12-24 | 1969-09-26 | 1969-09-26 | **1969-09-26** | rg-full-corroborated |
| `blue` | 1975-06-30 | 1971-06-22 | 1971-06-22 | **1971-06-22** | rg-full-corroborated |
| `construcao` | 1971-01-01 | 1971-01-01 | 1971 | **1971-01-01** | rg-year |
| `clube-da-esquina` | 2019-07-26 | 1972-03-01 | 1972 | **1972-03-01** | rg-year+itunes |
| `acabou-chorare` | 2010-08-10 | 1972-02-10 | 1972 | **1972-02-10** | rg-year+itunes |
| `transa` | 2006-03-07 | 1972-06-01 | 1972 | **1972-06-01** | rg-year+itunes |
| `dark-side-of-the-moon` | 1973-03-02 | — | 1973-03-24 | **1973-03-24** | rg-full-corroborated |
| `tim-maia-1973` | 2018-09-28 | — | 1973 | **1973-01-01** | rg-year |
| `tabua-de-esmeralda` | 2006-03-07 | 1974-01-01 | 1974 | **1974-01-01** | rg-year |
| `fruto-proibido` | 2006-01-06 | 1975-01-01 | 1975 | **1975-01-01** | rg-year |
| `cartola-1976` | 2016-08-12 | 1976-01-01 | 1976 | **1976-01-01** | rg-year |
| `songs-in-the-key-of-life` | 2026-11-06 | 1976-09-28 | 1976-09-28 | **1976-09-28** | rg-full-corroborated |
| `thriller` | 1983-08-01 | 1982-11-29 | 1982-11-30 | **1982-11-30** | rg-full-corroborated |
| `purple-rain` | 2005-05-18 | 1984-06-25 | 1984-06-25 | **1984-06-25** | rg-full-corroborated |
| `hounds-of-love` | 2011-05-16 | 1985-09-16 | 1985-07-30 | **1985-09-16** | rg-full-not-corroborated |
| `dois` | 2007-09-01 | 1986-07-01 | 1986-07 | **1986-07-01** | rg-month+itunes |
| `homogenic` | 1997-09-22 | — | 1997-09-20 | **1997-09-20** | rg-full-corroborated |
| `ok-computer` | 1997-06-17 | 1997-05-21 | 1997-05-21 | **1997-05-21** | rg-full-corroborated |
| `miseducation` | 2006-03-25 | 1998-08-19 | 1998-08-19 | **1998-08-19** | rg-full-corroborated |
| `bocanada` | 1999-06-01 | 1999-06-28 | 1999-06-28 | **1999-06-28** | rg-full-corroborated |
| `afrociberdelia` | 1996-05-15 | 1996-05-15 | 1996 | **1996-05-15** | rg-year+itunes |
| `sobrevivendo-no-inferno` | 2017-01-27 | 1997-12-20 | 1997 | **1997-12-20** | rg-year+itunes |
| `discovery` | 2001-03-07 | 2001-03-12 | 2001-02-26 | **2001-02-26** | rg-full-corroborated |
| `ventura` | 2003-07-16 | 2003-05-07 | 2003 | **2003-05-07** | rg-year+itunes |
| `madvillainy` | 2004-03-24 | — | 2004-03-19 | **2004-03-19** | rg-full-corroborated |
| `back-to-black` | 2006-10-30 | 2006-10-27 | 2006-10-30 | **2006-10-30** | rg-full-corroborated |
| `to-pimp-a-butterfly` | 2015-03-16 | 2015-03-15 | 2015-03-15 | **2015-03-15** | rg-full-corroborated |

Sem divergência de data (as fontes disponíveis coincidem com a data adotada): `rumours` (1977-02-04), `blonde` (2016-08-20), `el-mal-querer` (2018-11-02), `amarelo` (2019-10-30), `fetch-the-bolt-cutters` (2020-04-17), `de-primeira` (2021-08-19), `renaissance` (2022-07-29), `brat` (2024-06-07).

Contagem por regra: `rg-full-corroborated` 23 · `rg-year+itunes` 6 · `rg-year` 5 · `rg-month+itunes` 3 · `rg-month` 2 · `rg-full-not-corroborated` 1.

### 6.3 Regra do release canônico do MusicBrainz (selo, país, código de catálogo, código de barras, `musicbrainz_release_id`)

1. Candidatos: releases com `status = Official` e número de faixas **igual ao da tracklist catalogada** (a da Deezer).
2. Ordenação: menor diferença absoluta em dias até a `release_date` resolvida (datas parciais interpretadas no início do período: `YYYY` → `YYYY-01-01`, `YYYY-MM` → `YYYY-MM-01`), depois `date` como texto, depois `id`. O primeiro é o **release canônico**.
3. `label` e `catalog_number`: primeiro `label-info` não vazio do release canônico; se não houver, o release mais antigo do grupo com selo. `country`: país do canônico; se vazio, o release oficial mais antigo com país.
4. `barcode`: UPC da Deezer quando presente; senão o código de barras do release canônico.
5. `musicbrainz_release_id` / `musicbrainz_url` apontam para o release canônico; `musicbrainz_release_group_id` é o release group.
6. **Override curado** tem precedência e entra em `manual_fields`: `amarelo` → `label: "Laboratório Fantasma"`, `country: "BR"` (o release canônico de 12 faixas, `da879515`, traz "Stern's Music" e não informa país; o release `558a4093`, de mesmo título "AmarElo" e mesma data, traz Laboratório Fantasma e BR).

Consequências notáveis (todas visíveis em `data_quality.edition_note`/`conflicts`):
- `ok-computer`: release canônico é a prensagem japonesa de 1997 (EMI, JP, TOCP-50201); Deezer/iTunes trazem XL Recordings.
- `discovery`: release canônico é a edição australiana de 2001 (Parlophone, AU, 8100172), na data original 2001-02-26.
- `abbey-road` e `os-mutantes`: selo do lançamento original (Apple Records 1969; Polydor 1968), não o da reedição digital.
- `hounds-of-love`: release canônico italiano de 1985 (EMI, IT, 54 2403841), data 1985-09-16.
- `fruto-proibido`: release de 1975 (Som Livre) sem código de catálogo → `catalog_number` nulo.
- `tropicalia`: release canônico é o LP brasileiro de 1968 (Philips, R 765.040 L), `dee8bfce…`; o release `78268469…` não tem status Official e não foi usado para o canônico.

### 6.4 Conflitos de campos (além da data)

| Álbum | Campo | Valores divergentes (fonte: valor) | Resolução adotada |
|-------|-------|-----------------------------------|-------------------|
| `a-love-supreme` | `track_count` | deezer: 4 · itunes: 4 · musicbrainz: 3 (LP original de 1965) | Mantida a tracklist da edição digital da Deezer (4 faixas, com "Psalm" como faixa própria); o LP original trazia 3 faixas. |
| `getz-gilberto` | `artists` | deezer: Stan Getz; João Gilberto · itunes: Stan Getz & João Gilberto · musicbrainz: Stan Getz / João Gilberto featuring Antônio Carlos Jobim | Stan Getz e João Gilberto como artistas principais; Antônio Carlos Jobim como convidado (`featured_artists`), conforme o crédito do MusicBrainz. |
| `getz-gilberto` | `track_count` | deezer: 10 · itunes: 8 · musicbrainz: 8 (LP de 1964) / 10 (CD de 1997) | Mantida a tracklist da Deezer (Verve Master Edition, 10 faixas, com duas versões alternativas); o LP original e o iTunes têm 8 faixas. |
| `os-mutantes` | `label` | deezer: Universal Music Ltda. · itunes: Universal Music Ltda (copyright) · musicbrainz: Polydor (LP original de 1968) | Adotado o selo do release original de 1968 (Polydor); a Deezer traz o selo da reedição digital. |
| `tropicalia` | `artists` | deezer: Caetano Veloso; Gilberto Gil; Gal Costa; Os Mutantes; Nara Leão · musicbrainz: Various Artists | Mantidos os cinco artistas principais listados pela Deezer, em vez de "Various Artists"; o crédito individual de cada faixa é preservado em `tracks[].artists`. |
| `abbey-road` | `label` | deezer: EMI Catalogue · itunes: Calderstone Productions / Universal (copyright) · musicbrainz: Apple Records (release original de 1969) | Adotado o selo do release original de 1969 no MusicBrainz (Apple Records). |
| `clube-da-esquina` | `artists` | deezer: Milton Nascimento; Lô Borges · itunes: Milton Nascimento · musicbrainz: Milton Nascimento & Lô Borges | Adotados Milton Nascimento e Lô Borges como artistas principais, como no MusicBrainz e na Deezer. |
| `clube-da-esquina` | `track_count` | deezer: 21 · itunes: 15 · musicbrainz: 21 (release de 1972) | Mantida a tracklist da Deezer (21 faixas, edição digital de 2019), coerente com o release de 1972 no MusicBrainz. |
| `tabua-de-esmeralda` | `artists` | deezer: Jorge Ben Jor · itunes: Jorge Ben Jor · musicbrainz: Jorge Ben | Adotado "Jorge Ben Jor" (Deezer e iTunes); o MusicBrainz credita "Jorge Ben" (nome da época). |
| `fruto-proibido` | `artists` | deezer: Rita Lee · itunes: Rita Lee & Tutti Frutti · musicbrainz: Rita Lee & Tutti Frutti | Adotados "Rita Lee" e "Tutti Frutti" como artistas principais. |
| `songs-in-the-key-of-life` | `track_count` | deezer: 21 · itunes: 21 · musicbrainz: 17 (LP original de 1976) / 21 (edições com EP) | Mantida a tracklist da Deezer (21 faixas, inclui as 4 do EP bônus); o LP original de 1976 tinha 17 faixas. |
| `purple-rain` | `artists` | deezer: Prince · itunes: Prince & The Revolution · musicbrainz: Prince and The Revolution | Adotados "Prince" e "The Revolution" (crédito do iTunes e do MusicBrainz, padronizado). |
| `purple-rain` | `record_type` | deezer: album · itunes: Soundtrack · musicbrainz: Album (primário) + Soundtrack (secundário) | Mantido `record_type: "Album"` (tipo primário no MusicBrainz e na Deezer); a faceta de trilha sonora fica registrada. |
| `ok-computer` | `label` | deezer: XL Recordings · itunes: XL Recordings Ltd (copyright) · musicbrainz: EMI (prensagem japonesa de 1997, TOCP-50201) | Adotado o release canônico do MusicBrainz (EMI, JP; código TOCP-50201). |
| `miseducation` | `artists` | deezer: Ms. Lauryn Hill · itunes: Lauryn Hill · musicbrainz: Lauryn Hill | Adotado "Lauryn Hill". |
| `afrociberdelia` | `artists` | deezer: Chico Science; Nação Zumbi · itunes: Chico Science & Nação Zumbi · musicbrainz: Chico Science & Nação Zumbi | Adotados "Chico Science" e "Nação Zumbi" como artistas principais. |
| `discovery` | `label` | deezer: Daft Life Ltd./ADA France · itunes: Daft Life Limited (copyright) · musicbrainz: Parlophone (release australiano de 2001) | Adotado o release canônico do MusicBrainz (Parlophone, AU, 8100172). |
| `madvillainy` | `artists` | deezer: Madvillain; Madlib; MF DOOM (todos como principais) · musicbrainz: Madvillain | Adotado "Madvillain" como artista principal, conforme MusicBrainz e a capa do álbum. |
| `madvillainy` | `barcode` | deezer: 659457206536 · musicbrainz: 659457206529 | Adotado o UPC da Deezer; divergência registrada. |
| `to-pimp-a-butterfly` | `track_count` | deezer: 16 · itunes: 17 · musicbrainz: 16 (release canônico de 2015-03-15) | Mantida a tracklist da Deezer (16 faixas), coerente com o release canônico. |
| `amarelo` | `track_count` | deezer: 12 · itunes: 11 · musicbrainz: 12 (`da879515`) / 11 (`558a4093`) | Mantida a tracklist da Deezer (12 faixas). |
| `amarelo` | `label` | deezer: Sony Music Entertainment · itunes: Laboratório Fantasma (copyright) · musicbrainz: Stern's Music (`da879515`) / Laboratório Fantasma (`558a4093`) | Selo curado "Laboratório Fantasma" (coerente com o copyright do iTunes e o release `558a4093`). |
| `amarelo` | `country` | musicbrainz: sem país no release canônico (`da879515`); BR no release `558a4093` | Adotado BR a partir do release `558a4093`. |

Total de conflitos por campo: `release_date` 32 · `artists` 9 · `track_count` 6 · `label` 5 · `record_type` 1 · `barcode` 1 · `country` 1. Todos estão em `data_quality.conflicts` do respectivo álbum.

### 6.5 Títulos de exibição, artistas e gêneros (curadoria)

- **Títulos de exibição** (`album_title`) normalizados em NFC e padronizados: caixa alta de *RENAISSANCE*/*BRAT* → "Renaissance"/"Brat"; *Amarelo* → "AmarElo" (como Deezer e iTunes); aspas removidas de *"Os Mutantes"*; *A Tabua De Esmeralda* → "A Tábua de Esmeralda"; *Cartola (1976)* e *Tim Maia 1973* mantêm o ano no título para diferenciar discos homônimos; *Tropicália Ou Panis Et Circensis* com acentuação. `manual_fields` inclui `album_title` nos 12 álbuns em que o título curado difere do título bruto da Deezer.
- **Artistas principais** (`artists`) corrigidos onde as fontes divergem: *Purple Rain* → Prince, The Revolution; *Miseducation* → Lauryn Hill; *Madvillainy* → Madvillain; *Getz/Gilberto* → Stan Getz, João Gilberto (+ `featured_artists: [Antônio Carlos Jobim]`); *Clube da Esquina* → Milton Nascimento, Lô Borges; *Fruto Proibido* → Rita Lee, Tutti Frutti; *Afrociberdelia* → Chico Science, Nação Zumbi; *Tropicália* → os cinco artistas do disco (Caetano Veloso, Gilberto Gil, Gal Costa, Os Mutantes, Nara Leão); *A Tábua de Esmeralda* → Jorge Ben Jor; *Os Mutantes* → Os Mutantes. Em `manual_fields.artists` entram os 4 casos em que o valor curado difere dos contribuintes principais da Deezer (fruto-proibido, purple-rain, miseducation, madvillainy); nos demais a Deezer já trazia o mesmo conjunto.
- **Gêneros**: 51 gêneros únicos, 123 atribuições (2–4 por álbum), com `genre_sources` indicando, para cada gênero, quais fontes o sustentam (`deezer`, `itunes`, `musicbrainz`, `curadoria`). Nomes traduzidos ou normalizados para português usam `curadoria` na lista de fontes (ex.: "Rock Progressivo", "Eletrônico", "Rap Nacional", "Manguebeat", "Tropicália"). Nenhum gênero foi atribuído sem fonte declarada. `Afrociberdelia` e `Ventura` não têm gêneros na Deezer — os gêneros vêm de iTunes/MusicBrainz/curadoria, e a UI não inventa nada.
- **Notas editoriais**: 40 textos originais em português, escritos para o Sulco, 1–2 frases cada; 12 marcados como `editorial_pick`.
- **Capa**: `cover_url` = `cover_xl` da Deezer; `cover_source: "Deezer"`.

### 6.6 Limpeza de títulos de faixa e normalização

- **NFC em todas as strings.** Vários títulos de *Sobrevivendo no Inferno* vinham em NFD na Deezer; foram normalizados para NFC sem mudança de grafia.
- **Sufixos de remaster removidos apenas na exibição** (registrados em `data_quality.edition_note`: *Abbey Road* — "(Remastered 2009)" em 17 faixas; *Rumours* — "(2004 Remaster)" em 11 faixas; *Tropicália* — "(Remastered)" em 12 faixas).
- **Grafia corrigida:** "Cordao" → "Cordão" em *Construção*.
- **Marcadores genuínos preservados:** "(feat. …)", "(with Paul McCartney)", "(Special Single Mix)", "(Mark Bell's Version)", "(Howie's Version)", "(Instrumental)", "(versão alternativa)", "(Atomic Version)", "(Ragga Mix)", "(Trip Hop)", "(Sample: …)", etc.
- **Ordem das faixas**: posições sequenciais 1..n na ordem da Deezer (achatando discos: *Songs in the Key of Life* tem 2 discos 10+11 → posições 1..21). `track_count` = quantidade de faixas; `total_duration_ms` = soma de `duration_ms` (ms a partir de `duration` em segundos da Deezer); `tracks[].position` conferido pelo validador e pelos testes.
- **`tracks` em `manual_fields`** nos 4 álbuns em que os títulos foram alterados na exibição: abbey-road, rumours, tropicalia, construcao.

---

## 7. Duplicatas

`detectDuplicates` (`scripts/catalog-lib.mjs`, executado no build, na validação e na importação) compara todos os pares por:

1. **Identificadores externos iguais:** `deezer_id`, `itunes_id`, `musicbrainz_release_id`, `musicbrainz_release_group_id`.
2. **Combinação normalizada título + artista principal + ano** (`normalizeTitle` remove acentos/caixa, pontuação e sufixos de edição como "Remastered", "Deluxe", "Edição", etc.) — a mesma `identity_key` (`título|artista|ano`).
3. Também é verificado `spotify_id` quando presente.

**Resultado:** 0 duplicatas entre os 40 álbuns (e 0 erros de validação). Os testes de `detectDuplicates` cobrem: mesmo ID externo; mesmo título/artista/ano com títulos normalizados diferentes; e o falso positivo de álbuns homônimos de artistas diferentes (não acusados). A importação rejeita o catálogo inteiro se houver duplicata ou erro, sem gravar parcialmente. A importação é idempotente: reimportar o mesmo catálogo resulta em 0 inseridos / 0 atualizados / 40 sem alteração.

Casos homônimos no catálogo, deliberadamente **não** tratados como duplicata: *Os Mutantes* (álbum × artista), *Cartola (1976)* × *Cartola* (artista), *Tim Maia 1973*; *A Love Supreme* etc. não têm homônimos.

---

## 8. Estratégia de atualização e sincronização (sem scraping não autorizado)

**Script:** `scripts/fetch-catalog.mjs` (`npm run catalog:fetch`). **Somente APIs públicas autorizadas**, com identificadores estáveis já verificados:

| Fonte | Endpoint | Uso na sincronização |
|---|---|---|
| Deezer API | `GET /album/{deezer_id}` e `GET /album/{deezer_id}/tracks?limit=300` | Edição digital corrente: faixas, durações, artistas das faixas, título, capa, selo, UPC, data da edição |
| iTunes Lookup API | `GET /lookup?id={itunes_id}&country=us&entity=song` | Confirmação da URL da edição; falha registrada como aviso sem apagar URL existente |
| MusicBrainz WS/2 | `release-group/{rg_id}?inc=…`, `release?release-group={rg_id}&inc=labels+media+recordings+artist-credits&limit=100` | Reavaliação do release canônico (mesma regra do §6.3) → selo, país, código de catálogo, código de barras, `musicbrainz_release_id` |

**Garantias:**

- **User-Agent próprio** (`SulcoCatalog/1.0 ( local-dev )`) e **1 requisição por segundo** no MusicBrainz; backoff crescente em 429/5xx; timeout de 25 s.
- **Zero scraping** de Spotify ou de qualquer site; nenhuma tentativa de burlar autenticação, paywall ou limite. Campos Spotify continuam `null` até existir ID/URL fornecido por fonte autorizada (ou API oficial com credenciais).
- **Precedência e proteção de campos manuais:** o resultado é combinado por `mergeAlbum(existing, incoming, { overrideManual })`. Campos em `manual_fields` (`release_date`, `genres`, `editorial_note`, `editorial_pick`, `album_title`, `artists`, `tracks` corrigidos, overrides de selo/país) **não são sobrescritos** por padrão; só com `--override-manual` explícito. Nulos/ausentes recebidos não apagam valores confirmados; só preenchem lacunas.
- **Tracklist é atômica:** se `tracks` é campo manual e a Deezer mudou a lista, o script preserva `tracks` + `track_count` + `total_duration_ms` em conjunto e emite aviso — nunca deixa contagem divergente do conteúdo.
- **Validação antes de gravar:** cada álbum resultante passa por `validateAlbum`; se inválido, as alterações daquele slug são descartadas e a falha é reportada. O arquivo só é gravado se houver mudanças e não estiver em `--dry-run`.
- **Relatório e importação em seguida:** após sincronizar, `npm run catalog:validate`, `npm run catalog:report` e `npm run catalog:import` (o `--report-only` gera `data/catalog-report.json` sem tocar no banco).
- **Histórico de proveniência:** `verified_at` recebe a data da sincronização; `sources` é mantido/atualizado; `data_quality` continua sendo a trilha de auditoria (conflitos e lacunas).
- **Operação pontual:** `node scripts/fetch-catalog.mjs --slug=blue,brat --dry-run` para testar sem gravar. A execução completa faz 40 × (2 Deezer + 1 iTunes opcional + 2 MusicBrainz) requisições, respeitando os limites das APIs.

**Verificação executada nesta rodada:** `node scripts/fetch-catalog.mjs --slug=blue --dry-run` → *"blue: sem alterações"* (0 atualizados, 0 falhas, 0 sem alteração → 1 sem alteração), confirmando que o snapshot e a sincronização ao vivo concordam para o álbum testado.

**Agendamento sugerido (operação real):** execução mensal ou semanal fora do processo web (cron/Task Scheduler/CI agendado), sempre em cópia de trabalho, com `npm run catalog:validate && npm run catalog:report && npm run catalog:import` em seguida e revisão humana do `catalog-report.json` antes do deploy. Não há agendador embutido no app (evita chaves e execução de rede no servidor web).

---

## 9. Validação e testes

- **`npm run catalog:validate`** → `✔ Catálogo válido: data\albums.json · 40 álbuns · 506 faixas · 32.6 h · 12 escolhas editoriais · precisão: day=28, month=7, year=5 · Erros: 0 · Duplicatas: 0`.
- **`npm run catalog:report`** → regenera `data/catalog-report.json`.
- **`npm test`** → **27 testes, 27 aprovados** (`node --test tests/*.test.mjs`):
  - `tests/catalog.test.mjs` (17): extração/validação de URL e ID Spotify; `validateAlbum` (álbum válido; campos ausentes/datas/URLs inválidas; datas futuras e artistas repetidos; ordem/posições/contagem/duração das faixas; `total_duration_ms` divergente; coerência `spotify_url` × `spotify_id`; tipos errados); `normalizeTitle`; `detectDuplicates` (ID externo; título/artista/ano; homônimos de artistas diferentes); `mergeAlbum` (não sobrescreve campos manuais por padrão; só com `overrideManual`; nulos não apagam confirmados; preenche lacunas e registra mudanças; `editorial_pick=false` é valor real); `buildCatalogReport`.
  - `tests/import.test.mjs` (10): importação de álbum/artistas/gêneros/faixas na ordem; idempotência; rejeição de catálogo com duplicatas sem gravar nada; rejeição de álbum inválido sem importação parcial; **atualização** preenche campo novo mas nulo não apaga confirmado; **campos revisados manualmente não são sobrescritos** pela importação; atualização de tracklist substitui faixas mantendo ID do álbum e dados de usuários; álbum removido do catálogo não é apagado (fica `stale`) para proteger dados de usuários; seed social coerente; `clearSocialData` preserva o catálogo.
- **Importação real**: `node scripts/import-catalog.mjs` → 40 inseridos na primeira execução; reexecução → 0 inseridos, 0 atualizados, 40 sem alteração.
- **Validação de faixas do briefing:** ordem 1..n sem lacunas; `duration_ms` inteiro ≥ 0; `track_count` = `tracks.length`; `total_duration_ms` = soma; URLs `https://`; datas `YYYY-MM-DD` reais e não futuras; IDs numéricos/UUIDs; `sources` com `api.deezer.com` e `musicbrainz.org`; `spotify_url_status` coerente.

---

## 10. Como reproduzir

```bash
npm install
npm run catalog:build      # data/raw/* + curadoria -> data/albums.json
npm run catalog:validate   # valida estrutura, regras e duplicatas
npm run catalog:report     # gera data/catalog-report.json
npm run db:reset           # recria database/sulco.db, importa catálogo e roda seed social
npm test                   # 27 testes de catálogo, importação, atualização, ausentes e seed
npm run build && npm start # build de produção + servidor em http://localhost:8787
```

- **Conta demo:** `marina` / `sulco1234` (também acessível pelo botão *"Entrar como demonstração"*).
- **Página de transparência no app:** `/catalogo-fontes` — mostra cobertura, fontes, conflitos, lacunas, limitações conhecidas e o relatório gerado.
