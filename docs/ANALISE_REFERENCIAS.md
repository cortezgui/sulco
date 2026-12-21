# Análise das referências e identidade original

**Data:** 2026-12-21
**Referências do briefing:** `https://open.spotify.com/` · `https://backloggd.com/` · `https://letterboxd.com/`

> Esta análise foi feita **antes** da implementação e serviu de base para o catálogo e para o produto.
> Nenhum layout, marca, texto, ícone proprietário ou base de dados das referências foi copiado.
> O que se aproveitou foram **padrões funcionais** de produto; a identidade visual, o nome, os textos e
> a arquitetura de dados são originais do Sulco.

---

## 1. O que cada referência foi usada para

| Referência | Papel no briefing | O que foi extraído (padrão funcional) | O que **não** foi feito |
|---|---|---|---|
| **Spotify** (`open.spotify.com`) | Referência de conteúdo musical e metadados | Apenas a constatação de que o link fornecido é a **página inicial**, não uma playlist/álbum/coleção. Metadados musicais foram obtidos de APIs públicas autorizadas (Deezer, iTunes, MusicBrainz). | Não presumir seleção; não inferir IDs/URLs; não raspar o site; não contornar autenticação ou limites; não redistribuir áudio. |
| **Backloggd** (`backloggd.com`) | Catalogação, diário, avaliações, listas e perfis sociais | Separação entre catálogo e biblioteca pessoal; estados de um item na estante (“joguei / quero jogar” → no Sulco “Já ouvi / Quero ouvir / Favorito”); página individual do item como hub de registro; diário datado por usuário; listas curadas com ordenação; perfil com abas (visão geral, resenhas, listas, seguidores, seguindo); atividade social agregada. | Não copiar paleta, tipografia, grade, cards, textos ou marca. |
| **Letterboxd** (`letterboxd.com`) | Avaliações, resenhas, diário, listas, descoberta e atividade social | Nota em estrelas (meias estrelas, 0,5–5) como cidadão de primeira classe; diário cronológico com possibilidade de rever o mesmo item; resenha ≠ nota (pode haver nota sem texto e texto curto); “gostei/favorito” independente da nota; feed de quem você segue; descoberta por popularidade, nota, década e gênero; escolhas editoriais (“picks”); listas públicas com curtidas e listas privadas; estatísticas do ano. | Não copiar o “verde/azul/laranja” característico, o vocabulário, o layout de três colunas, o sistema de “patrons” ou qualquer ativo da marca. |

## 2. Padrões funcionais adotados no Sulco

| Padrão extraído | Como aparece no Sulco | Onde no código |
|---|---|---|
| **Item do catálogo tem página própria que concentra tudo** | `/album/:slug`: capa em destaque, nota da comunidade, nota/sua audição, faixas na ordem, links de verificação, acordeão de fontes/conflitos/lacunas | `src/pages/AlbumPage.tsx` |
| **Diário é a espinha dorsal do registro** | Registrar audição com data, nota (0,5–5), resenha e “reouvindo”; editar e excluir; diário filtrável por ano | `src/pages/DiaryPage.tsx`, `src/components/LogModal.tsx`, `server/api.mjs` |
| **Resenha é opcional e separada da nota** | Uma audição pode ter só nota ou nota + texto; resenhas podem ser curtidas e aparecem no feed e no perfil | `diary_entries`, `entry_likes`, `src/components/EntryCard.tsx` |
| **Favoritos como camada afetiva, não como nota** | Coração “Favoritar” independente da nota; biblioteca com “Já ouvi / Favoritos / Quero ouvir” | `/favoritos`, `/biblioteca`, `favorites`, `want_to_listen` |
| **Listas curadas, ranqueadas ou não** | Criar/editar/excluir lista, adicionar álbuns, reordenar, remover, pública/privada, curtir lista | `/listas`, `/listas/:id`, `lists`, `list_items`, `list_likes` |
| **Descoberta com filtros facetados** | Busca textual + gênero + década + ordenação (populares, melhor avaliados, mais ouvidos, recentes, antigos, A–Z), tudo refletido na URL | `src/pages/ExplorePage.tsx`, `/api/albums` |
| **Escolhas editoriais** | 12 álbuns marcados `editorial_pick` com selo “Curadoria” nos cards e destaque na home | `data/albums.json`, `editorial_pick` |
| **Feed de quem se segue** | `/feed` com atividades de audições/resenhas/listas/favoritos de quem você segue, sugestões de perfis e escopo “toda a comunidade” | `src/pages/FeedPage.tsx`, `activities`, `follows` |
| **Perfil em abas** | `/u/:username` com visão geral, estatísticas, resenhas, listas, seguidores e seguindo; bio e cor de avatar editáveis | `src/pages/ProfilePage.tsx` |
| **Estatísticas pessoais** | `/estatisticas` e aba no perfil: audições, álbuns únicos, resenhas, média, tempo de música, gêneros e artistas mais ouvidos, distribuição por nota/década, histórico por ano | `src/components/StatsView.tsx`, `/api/me/stats` |
| **Comunidade** | `/comunidade`: pessoas para seguir com busca por nome/@ e filtro de ordenação | `src/pages/CommunityPage.tsx` |
| **Privacidade explícita** | Lista privada não aparece na comunidade nem no perfil público (só para o dono) | `server/api.mjs` (`is_public`) |
| **Transparência de dados** | Página própria `/catalogo-fontes` com cobertura, conflitos, lacunas, limitações e relatório | `src/pages/TransparencyPage.tsx` |

## 3. Identidade original do Sulco

- **Nome e tagline:** “Sulco.” — *“Sua vida em discos.”* / *“Cada álbum deixa um sulco.”*
  O sulco do vinil é o motivo gráfico: círculos concêntricos, textura de gravação, capa em “vinil” com giro suave.
- **Posicionamento:** diário musical + catálogo verificável + comunidade, em português do Brasil, com curadoria que valoriza a música brasileira (16 dos 40 álbuns) ao lado de clássicos internacionais.
- **Paleta:** fundo escuro quente (`#12110f` / espresso), creme (`#f3ead8`), coral/vermelho (`#ff5a36`), lime ácido (`#d7ff3f`), azul e lilás como acentos. Nada de verde/azul/laranja de referência.
- **Tipografia:** `Bricolage Grotesque Variable` (display), `Instrument Serif` itálico (acentos editoriais), `DM Sans Variable` (corpo), `DM Mono` (rótulos, metadados, números). Fontes auto-hospedadas via `@fontsource` (sem chamadas a CDNs de fontes).
- **Voz editorial:** direta, calorosa, em pt-BR, sem gírias de “gamer” e sem jargão de catálogo; notas editoriais são textos originais de 1–2 frases escritos para o Sulco.
- **Composição:** editorial e assimétrica — capas grandes emoldurando o conteúdo, blocos com cantos arredondados, rótulos em caixa alta monoespaçada, numeração de faixas e datas em mono.
- **Componentes próprios:** `Logo`, `Cover` (com fallback visual), `AlbumCard`, `Stars` (meias estrelas), `EntryCard`, `ListCard`, `UserCard`, `StatsView`, `LogModal`, `ListFormModal`, `SaveToListModal`.

## 4. Limitação registrada — Spotify

O link entregue no briefing é `https://open.spotify.com/` — a **página inicial** do Spotify. O próprio PDF adverte que
não se trata de link de playlist/álbum/coleção e pede que se registre a limitação e se solicite um link direto
antes de afirmar que uma seleção foi analisada.

- **O que foi feito:** nenhuma seleção Spotify foi presumida; nenhum ID/URL de álbum foi inventado; os campos
  `spotify_url` e `spotify_id` ficaram `null` com `spotify_url_status: "nao_verificado"` nos 40 álbuns; a UI
  mostra “Buscar no Spotify” (busca pública por título + artista) e explica a limitação na página do álbum e em `/catalogo-fontes`.
- **O que não foi feito:** scraping, uso de endpoints internos não documentados, tentativa de contornar
  autenticação/limites ou uso de credenciais inexistentes.
- **O que falta do usuário:** para uma seleção precisa baseada em Spotify, enviar um **link direto** de playlist
  pública, álbum, artista ou perfil. Para sincronização automatizada com a Web API oficial, são necessárias
  credenciais (Client ID/Secret) configuradas no ambiente. O catálogo atual não depende do Spotify e já está
  pronto para receber esses campos quando houver uma fonte autorizada (ver `scripts/fetch-catalog.mjs` e o
  campo `spotify_url_status`).
