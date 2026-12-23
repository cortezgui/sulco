# BUGS_AND_SECURITY — Registro de bugs, vulnerabilidades e problemas

> **Sistema permanente de registro de problemas do Sulco.**
> Todo problema identificado por qualquer agente da equipe (QA, Security, Auth, Backend/DB, Frontend, Code
> Reviewer) deve ser registrado aqui **imediatamente**, no formato abaixo.
>
> **REGRA:** nunca apague um problema do histórico. Ao resolver, mude o estado para `CORRIGIDO` (ou
> `NÃO REPRODUZIDO` quando aplicável) e preencha "Solução aplicada" e "Testes realizados".

## Convenções

- **Prefixos de ID:** `FUN-###` (bugs funcionais) · `SEC-###` (vulnerabilidades de segurança) · `UI-###`
  (interface) · `PERF-###` (desempenho) · `DB-###` (banco de dados).
- **Estados:** `PENDENTE` · `EM INVESTIGAÇÃO` · `EM CORREÇÃO` · `CORRIGIDO` · `AGUARDANDO TESTE` ·
  `REABERTO` · `NÃO REPRODUZIDO`.
- **Prioridade:** P0 (bloqueador) · P1 (alta) · P2 (média) · P3 (baixa).
- **Gravidade:** CRÍTICA · ALTA · MÉDIA · BAIXA.

## Índice

| ID | Título | Categoria | Prioridade | Gravidade | Estado |
|----|-------|-----------|------------|-----------|--------|
| FUN-001 | Erro SQL no catálogo com aspas duplas em `COALESCE` | Bugs funcionais | P1 | ALTA | CORRIGIDO |
| UI-001 | Overflow horizontal na landing em telas estreitas | Problemas de interface | P3 | BAIXA | CORRIGIDO |
| SEC-001 | Hash de senha com parâmetros scrypt fracos | Vulnerabilidades de segurança | P1 | ALTA | CORRIGIDO |
| SEC-002 | Enumeração de e-mail/usuário no cadastro | Vulnerabilidades de segurança | P1 | MÉDIA | CORRIGIDO |
| SEC-003 | Política de senha fraca aceitava senha demo | Vulnerabilidades de segurança | P1 | ALTA | CORRIGIDO |
| SEC-004 | Ausência de rate limiting em login e cadastro | Vulnerabilidades de segurança | P1 | ALTA | CORRIGIDO |
| SEC-005 | Listas privadas vazavam no feed e em resumos | Vulnerabilidades de segurança | P0 | CRÍTICA | CORRIGIDO |
| SEC-006 | Login demo exposto em produção | Vulnerabilidades de segurança | P1 | ALTA | CORRIGIDO |
| SEC-007 | Cabeçalhos de segurança ausentes no frontend Vercel | Vulnerabilidades de segurança | P2 | MÉDIA | CORRIGIDO |
| SEC-008 | Mutações sem validação de Origin (CSRF) | Vulnerabilidades de segurança | P2 | MÉDIA | CORRIGIDO |
| SEC-009 | Variável global `currentViewerId` compartilhada entre requisições | Vulnerabilidades de segurança | P1 | ALTA | CORRIGIDO |
| SEC-010 | Frontend exigia senha mínima 8, backend 10 | Vulnerabilidades de segurança | P3 | BAIXA | CORRIGIDO |
| SEC-011 | Tela de redefinição aceitava sessão comum sem flag de recuperação | Vulnerabilidades de segurança | P3 | BAIXA | CORRIGIDO |
| FUN-002 | `npm start` quebrava por import inválido em `server/index.mjs` | Bugs funcionais | P1 | ALTA | CORRIGIDO |
| FUN-003 | `includeFiles` em array quebrava o deploy na Vercel | Bugs funcionais | P1 | ALTA | CORRIGIDO |
| FUN-004 | Cadastro retorna 502 por falha de envio de e-mail de confirmação (SMTP Supabase) | Bugs funcionais | P1 | ALTA | PENDENTE |
| PERF-001 | Consultas N+1 deixavam a API lenta sobre o pooler do Supabase | Problemas de desempenho | P2 | MÉDIA | CORRIGIDO |
| DB-001 | Parser de `timestamptz` rejeitava offset `+00` do PostgreSQL | Problemas de banco de dados | P1 | ALTA | CORRIGIDO |

---

## Bugs funcionais

### FUN-001 — Erro SQL no catálogo com aspas duplas em `COALESCE`

- **Data de identificação:** 2026-12-21
- **Categoria:** Bugs funcionais · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `server/helpers.mjs` usava `COALESCE(release_date, "9999-99-99")`. O `node:sqlite` do Node 22+
  interpreta aspas duplas como identificador de coluna, provocando `no such column: "9999-99-99"` e quebrando
  todos os endpoints que listam o catálogo.
- **Localização:** `server/helpers.mjs` (função `getCatalogRows`).
- **Arquivos afetados:** `server/helpers.mjs`
- **Como reproduzir:** iniciar o servidor com um banco vazio/sem o hotfix e chamar `GET /api/albums`.
- **Impacto:** API de catálogo indisponível (500) na primeira execução com o Node 22+.
- **Solução aplicada:** aspas trocadas por literais com aspas simples (`'9999-99-99'`).
- **Testes realizados:** smoke test da API (todos os endpoints de catálogo 200) e `npm test` 27/27.
- **Estado atual:** CORRIGIDO

### FUN-002 — `npm start` quebrava por import inválido em `server/index.mjs`

- **Data de identificação:** 2026-12-23
- **Categoria:** Bugs funcionais · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `server/index.mjs` importava `{ ROOT: _ROOT }` de `./paths.mjs`, mas `paths.mjs` não exporta `ROOT`.
  O servidor local (`npm start`) falhava com `SyntaxError` antes de subir a API.
- **Localização:** `server/index.mjs`
- **Impacto:** impossibilidade de rodar a API localmente para testes e desenvolvimento.
- **Solução aplicada:** import inválido removido e substituído por `import './paths.mjs';` (apenas garante o
  carregamento do ambiente).
- **Testes realizados:** `npm start` sobe o servidor na porta 8787; smoke local de `/api/health`, catálogo, landing,
  listas, perfis, buscas, comunidade e transparência; suíte atual `npm test` 52/52.
- **Estado atual:** CORRIGIDO

### FUN-003 — `includeFiles` em array quebrava o deploy na Vercel

- **Data de identificação:** 2026-12-23
- **Categoria:** Bugs funcionais · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `vercel.json` declarava `functions["api/index.mjs"].includeFiles` como array; o schema da Vercel
  (CLI 69.7) exige uma string glob e o deploy falhava com
  `functions['api/index.mjs'].includeFiles should be string`.
- **Localização:** `vercel.json`
- **Impacto:** deploy de produção bloqueado.
- **Solução aplicada:** `includeFiles` alterado para o único glob
  `"{data/albums.json,data/catalog-report.json,database/schema.sql}"`.
- **Testes realizados:** `vercel --prod --yes` concluído; produção `https://sulco-three.vercel.app` validada ao vivo
  (frontend, `/api/health`, `/api/albums`, `/api/landing`, login/logout, Storage).
- **Estado atual:** CORRIGIDO

### FUN-004 — Cadastro retorna 502 por falha de envio de e-mail de confirmação (SMTP Supabase)

- **Data de identificação:** 2026-12-23
- **Categoria:** Bugs funcionais · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `POST /api/auth/register` em produção retorna `502 {"error":"Não foi possível criar a conta agora.","code":"auth_error"}`.
  A chamada direta ao endpoint de cadastro do GoTrue (`/auth/v1/signup`) retorna
  `500 {"code":500,"error_code":"unexpected_failure","msg":"Error sending confirmation email"}`; nenhum registro é
  criado em `auth.users` nem em `public.users`.
- **Localização:** configuração de SMTP/Auth no painel do Supabase (GoTrue); rota `server/api.mjs` (`/auth/register`) apenas propaga o erro como 502.
- **Como reproduzir:** `POST https://sulco-three.vercel.app/api/auth/register` com e-mail válido e senha forte; ou `POST /auth/v1/signup` diretamente com a anon key.
- **Impacto:** impossibilita cadastro real de novos usuários e, consequentemente, entrega real dos e-mails de confirmação e recuperação de senha.
- **Solução aplicada:** pendente — configurar/validar o SMTP próprio no painel do Supabase (host, porta, usuário, senha, remetente verificado, toggle de SMTP customizado) e confirmar os templates com `token_hash` para `/api/auth/confirm`. Não há token de gerenciamento do Supabase no ambiente para alterar/verificar o painel.
- **Testes realizados:** cadastro real em produção (502; direto no GoTrue 500 `unexpected_failure`); os demais fluxos foram validados em produção com tokens da Admin API (`/api/auth/confirm` `signup` e `recovery`, `/api/auth/reset-password`, login com senha nova e rejeição da antiga, logout), e `forgot-password`/`resend-confirmation` respondem 200 genérico. Usuário temporário removido e contagens restauradas.
- **Estado atual:** PENDENTE (aguardando configuração de SMTP no painel do Supabase)

---

## Vulnerabilidades de segurança

*(registro iniciado em 2026-12-22; verificados os itens abaixo sem problemas)*

**Verificação SEC-R01 — Página "Catálogo e fontes" (`/catalogo-fontes`)**
Data: 2026-12-22. Análise do endpoint `GET /api/catalog/transparency` (`server/api.mjs:575-635`), do
`data/catalog-report.json` e de `src/pages/TransparencyPage.tsx`. **Resultado: SEGURO — mantida.** O endpoint
expõe apenas: estatísticas do catálogo público (cobertura, duplicatas, erros de validação), fontes oficiais com
URLs públicas de documentação (Deezer/iTunes/MusicBrainz/Spotify), limitações declaradas, metodologia e
caminhos **relativos** de arquivos já versionados no repositório. Não há e-mails, tokens, senhas, caminhos
absolutos do servidor, chaves ou qualquer dado pessoal de usuário. Os únicos slugs listados são os dos álbuns
do catálogo, que são públicos por design.

### SEC-001 — Hash de senha com parâmetros scrypt fracos

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `hashPassword` usava `scrypt` com parâmetros padrão (`N=16384`, `r=8`, `p=1`), abaixo da recomendação OWASP, e o formato não registrava os parâmetros usados.
- **Localização:** `server/auth.mjs`
- **Arquivos afetados:** `server/auth.mjs`
- **Impacto:** maior viabilidade de ataque offline caso o hash fosse exposto.
- **Solução aplicada:** formato `scrypt2$N$r$p$salt$hash` com `N=2^17`, `r=8`, `p=1`, `keylen=64` e limites defensivos na verificação; hashes legados continuam aceitos e são promovidos no login. Na migração para Supabase Auth (PostgreSQL), a verificação de senha passa a ser responsabilidade do GoTrue (bcrypt) e o scrypt sai do runtime.
- **Testes realizados:** `npm test` (32/32) e smoke de login com hash legado.
- **Estado atual:** CORRIGIDO

### SEC-002 — Enumeração de e-mail/usuário no cadastro

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** MÉDIA
- **Descrição:** o cadastro retornava mensagens distintas para nome de usuário duplicado e e-mail duplicado, permitindo descobrir se um e-mail possuía conta. O login também retornava mais rápido para contas inexistentes.
- **Localização:** `server/api.mjs` (`POST /api/auth/register`, `POST /api/auth/login`)
- **Impacto:** enumeração de contas cadastradas.
- **Solução aplicada:** mensagem única de duplicidade (`DUPLICATE_ACCOUNT_MESSAGE`), tratamento de corrida UNIQUE com a mesma resposta e equalização de tempo no login (`timingEqualizer`). Na fase Supabase, a confirmação de e-mail obrigatória e respostas genéricas de recuperação/reenvio mantêm a proteção.
- **Testes realizados:** `tests/security.test.mjs` (mensagens idênticas para e-mail e usuário duplicados).
- **Estado atual:** CORRIGIDO

### SEC-003 — Política de senha fraca aceitava senha demo

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** o cadastro aceitava senhas de 8 caracteres, incluindo `sulco1234` (senha da conta demo pública).
- **Localização:** `server/api.mjs` (schema de cadastro), `src/pages/RegisterPage.tsx`
- **Impacto:** contas de usuários reais com senhas triviais.
- **Solução aplicada:** mínimo de 10 caracteres, limite de 72 (compatível com bcrypt do Supabase Auth) e blocklist de senhas comuns incluindo `sulco1234`; validação e dica do frontend alinhadas para 10 caracteres.
- **Testes realizados:** `tests/security.test.mjs` (senha `sulco1234` rejeitada com 422).
- **Estado atual:** CORRIGIDO

### SEC-004 — Ausência de rate limiting em login e cadastro

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** não havia limite de tentativas de login nem de criação de contas.
- **Localização:** `server/api.mjs`
- **Impacto:** força bruta de senhas e criação abusiva de contas.
- **Solução aplicada:** limite em memória por IP+login (10 falhas/10 min) e por IP no cadastro (5/hora) na Fase 1. Na Fase 2, o limitador em memória (que era por réplica no serverless) foi substituído por contador **atômico no PostgreSQL** (`private.rate_limits` + `private.hit_rate_limit(key, limite, janela)` com `security definer` e schema `private` inacessível a `anon`/`authenticated`); o cookie/sessão também usa `trust proxy` na Vercel para identificar o IP do cliente. Limites aplicados: login 10/10 min por IP+login (limpo em sucesso), cadastro 5/h por IP, recuperação 5/h por IP + 3/15 min por e-mail, reenvio 5/h por IP + 3/15 min por e-mail, troca de senha 10/h por usuário. O Supabase Auth mantém seus próprios limites como segunda camada.
- **Testes realizados:** `tests/rls.test.mjs` (atomicidade/isolamento do schema `private`) e `tests/security.test.mjs` (duas instâncias do servidor compartilham o limite de login; 11ª tentativa retorna 429 com `Retry-After`; limpeza permite nova tentativa). `npm test` 52/52.
- **Estado atual:** CORRIGIDO

### SEC-005 — Listas privadas vazavam no feed e em resumos

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P0 · **Gravidade:** CRÍTICA
- **Descrição:** `getFeedItems` serializava o resumo de qualquer lista referenciada em `activities`, inclusive listas privadas de outros usuários; `getListSummary` não verificava a visibilidade ao ser chamado internamente, permitindo que nome, descrição, capas e contagem de álbuns de uma lista privada aparecessem no feed global/de seguidores.
- **Localização:** `server/helpers.mjs` (`getFeedItems`, `getListSummary`)
- **Impacto:** vazamento de dados marcados como privados.
- **Solução aplicada:** (1) na Fase 1, `getFeedItems` passou a descartar atividades cujo `list_id` aponte para lista inexistente ou privada de outro usuário e `getListSummary` retorna `null` para lista privada quando o visualizador não é o dono; (2) na migração para Supabase/PostgreSQL, RLS em `public.lists` (`is_public or user_id = auth.uid()`), em `public.list_items` (via `exists` na lista visível) e em `public.activities` (atividade de lista privada visível só ao dono) repete a regra no banco (defesa em profundidade); (3) atividades de lista privada não são mais criadas, e ao tornar uma lista privada a atividade `listed` correspondente é removida; (4) o seed social só gera atividade para listas públicas e o teste de RLS garante que terceiros/anônimos não leem listas/itens/atividades privadas.
- **Testes realizados:** `tests/security.test.mjs` (feed de terceiro omite a lista privada, feed do dono exibe; `GET /api/lists/:id` privada retorna 404 para terceiro; `getListSummary` nulo para não dono) e `tests/rls.test.mjs` (RLS de listas, itens e atividades com PGlite); `npm test` 52/52.
- **Estado atual:** CORRIGIDO

### SEC-006 — Login demo exposto em produção

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `POST /api/auth/demo` abria sessão como `marina` em qualquer ambiente, e o frontend exibia botão e credenciais da demo em produção.
- **Localização:** `server/api.mjs`, `src/pages/LoginPage.tsx`
- **Impacto:** qualquer visitante podia assumir a conta demo em produção; com RLS, a demo continuaria compartilhando uma única conta pública.
- **Solução aplicada:** na Fase 1, flag `SULCO_DISABLE_DEMO=true` bloqueou `POST /api/auth/demo` com 404; na Fase 2 (Supabase), `isDemoDisabled()` também desliga a demo automaticamente quando `NODE_ENV=production` ou `VERCEL_ENV=production`, o frontend oculta o bloco demo quando `/api/auth/me` retorna `demoEnabled: false`, o seed social em produção exige `--allow-production` e, com a demo desligada, cria as contas sintéticas com **senhas aleatórias** (sem possibilidade de login) em vez de `sulco1234`. A senha demo em dev/preview pode ser definida por `SULCO_DEMO_PASSWORD`.
- **Testes realizados:** `tests/security.test.mjs` (com flag ativa, `POST /api/auth/demo` retorna 404; `/api/auth/me` reflete `demoEnabled`) e `tests/seed-pg.test.mjs` (seed recusa produção sem `--allow-production`; em produção desabilita login demo e grava `demo_account=disabled`). `npm test` 52/52.
- **Estado atual:** CORRIGIDO (produção desliga automaticamente; `SULCO_DISABLE_DEMO=true` é recomendado também em Preview)

### SEC-007 — Cabeçalhos de segurança ausentes no frontend Vercel

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P2 · **Gravidade:** MÉDIA
- **Descrição:** a produção na Vercel (`/` estático) respondia apenas com HSTS parcial e cache; sem CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` ou `Permissions-Policy`.
- **Localização:** `vercel.json`, `server/app.mjs`
- **Impacto:** ausência de defesa em profundidade contra XSS, clickjacking e sniffing no frontend.
- **Solução aplicada:** cabeçalhos adicionados ao Express (`server/app.mjs`) e publicados também para os estáticos em `vercel.json`: `Content-Security-Policy` (com `img-src` liberando a CDN Deezer e `https://*.supabase.co` para avatares; `connect-src 'self'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` e `Strict-Transport-Security`; assets com cache imutável. A autenticação migrou para BFF: cookie `sulco_auth` `HttpOnly; Secure; SameSite=Lax` sem SDK Supabase nem tokens no browser; `sameOriginGuard` continua validando `Origin` em mutações. Em produção o cookie é `Secure` por padrão (`NODE_ENV=production`/Vercel) e a sessão é renovada no servidor com refresh token.
- **Testes realizados:** `tests/security.test.mjs` valida CSP (incluindo `*.supabase.co`), HSTS, `nosniff`, `X-Frame-Options` e bloqueio de `Origin` cross-site; header de produção verificado no checklist pós-deploy (`DEPLOYMENT.md` §6).
- **Estado atual:** CORRIGIDO

### SEC-008 — Mutações sem validação de Origin (CSRF)

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P2 · **Gravidade:** MÉDIA
- **Descrição:** cookie `SameSite=Lax` era a única proteção contra CSRF em `POST/PATCH/DELETE`.
- **Localização:** `server/app.mjs`
- **Impacto:** navegadores antigos ou cenários de mesma origem podem forjar mutações.
- **Solução aplicada:** `sameOriginGuard` em `/api` rejeita mutações com `Origin` diferente do host (ou fora de `SULCO_ALLOWED_ORIGINS`) com 403.
- **Testes realizados:** `tests/security.test.mjs` (Origin `https://evil.example` em login retorna 403).
- **Estado atual:** CORRIGIDO

### SEC-009 — Variável global `currentViewerId` compartilhada entre requisições

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** `relationCards` lia `currentViewerId`, variável de módulo definida por requisição em `GET /users/:username`. Em concorrência (duas requisições simultâneas de usuários diferentes), um usuário podia receber `isFollowing` calculado com o visualizador de outra requisição.
- **Localização:** `server/api.mjs` (`relationCards`)
- **Impacto:** vazamento de estado de relacionamento entre sessões concorrentes.
- **Solução aplicada:** `viewerId` passado explicitamente como parâmetro; variável global removida. Na versão PostgreSQL, o visualizador vem de `auth.uid()` via RLS/claims por transação.
- **Testes realizados:** `npm test` 32/32; revisão de código.
- **Estado atual:** CORRIGIDO

### SEC-010 — Frontend exigia senha mínima 8, backend 10

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P3 · **Gravidade:** BAIXA
- **Descrição:** `RegisterPage` validava e anunciava mínimo de 8 caracteres enquanto o backend já exigia 10.
- **Localização:** `src/pages/RegisterPage.tsx`
- **Impacto:** mensagem de erro divergente e UX confusa.
- **Solução aplicada:** validação e dica atualizadas para 10 caracteres.
- **Testes realizados:** `npm run build` e revisão de código.
- **Estado atual:** CORRIGIDO

### SEC-011 — Tela de redefinição aceitava sessão comum sem flag de recuperação

- **Data de identificação:** 2026-12-22
- **Categoria:** Vulnerabilidades de segurança · **Prioridade:** P3 · **Gravidade:** BAIXA
- **Descrição:** ao migrar para o Supabase Auth, `/redefinir-senha` exibia o formulário para qualquer usuário logado; apenas o backend (`POST /api/auth/reset-password`) verificava a marcação de recuperação (`rc=1` no cookie ou `amr` com `method=recovery`) e retornava 403. O usuário via um formulário que não podia concluir.
- **Localização:** `server/api.mjs` (`GET /api/auth/me`, `POST /api/auth/reset-password`), `src/context/AuthContext.tsx`, `src/pages/ResetPasswordPage.tsx`
- **Impacto:** UX confusa e tentativa desnecessária de mutação; sem bypass de autorização (o backend já bloqueava).
- **Solução aplicada:** `GET /api/auth/me` passou a informar `recovery` (sessão de recuperação via `rc`/`amr`); o `AuthContext` expõe o campo e `ResetPasswordPage` mostra a tela de link inválido quando não há sessão de recuperação (inclusive para usuário logado em sessão comum). O backend continua validando a flag em `/auth/reset-password`.
- **Testes realizados:** `tests/security.test.mjs` valida `recovery: true` na sessão de recuperação e `recovery: false` após login normal; `npx tsc --noEmit` e `npm run build` ok; `npm test` 52/52.
- **Estado atual:** CORRIGIDO

---

## Problemas de interface

### UI-001 — Overflow horizontal na landing em telas estreitas

- **Data de identificação:** 2026-12-21
- **Categoria:** Problemas de interface · **Prioridade:** P3 · **Gravidade:** BAIXA
- **Descrição:** os anéis decorativos `.hero__rings` (503 px, absolutos) ultrapassavam a viewport em ~442 px,
  ampliando o `scrollWidth` do documento (~26 px de overflow horizontal).
- **Localização:** `src/styles/pages.css` (`.hero__rings`) / `src/styles/base.css`.
- **Arquivos afetados:** `src/styles/base.css`
- **Como reproduzir:** largura de janela ≈442 px na home; `document.documentElement.scrollWidth` > viewport.
- **Impacto:** rolagem horizontal espúria no mobile.
- **Solução aplicada:** `overflow-x: clip` em `html`.
- **Testes realizados:** verificação de `scrollWidth` em 6 rotas no viewport estreito (todas iguais à viewport).
- **Estado atual:** CORRIGIDO

---

## Problemas de desempenho

### PERF-001 — Consultas N+1 deixavam a API lenta sobre o pooler do Supabase

- **Data de identificação:** 2026-12-23
- **Categoria:** Problemas de desempenho · **Prioridade:** P2 · **Gravidade:** MÉDIA
- **Descrição:** endpoints de catálogo, landing, listas e perfis executavam uma consulta por álbum/lista/usuário
  para montar notas, faixas, contagens e cartões. Com o RTT do pooler do Supabase (`aws-2-us-east-1:6543`), cada
  consulta adicional multiplicava a latência.
- **Localização:** `server/helpers.mjs`, `server/api.mjs`
- **Impacto:** `/api/albums` chegava a ~23,7 s em ambiente local; risco de timeout na função serverless
  (`maxDuration: 30`) e de cold start lento para usuários reais.
- **Solução aplicada:** consultas agrupadas em lote com `LATERAL`/`jsonb_agg` e funções dedicadas
  (`getAlbumSummaries`, `getAlbumSummariesByIds`, `getEntriesByIds`, `getListSummaries`, `getUserCards`).
- **Testes realizados:** medição local após otimização: `/api/albums` caiu para ~0,86–1,47 s, `/api/landing` ~2,3 s e
  `/api/users/marina` ~4,0 s (RTT até o pooler); em produção `/api/albums` ~0,39 s e `/api/landing` ~0,23 s. Smoke
  local e produção (albums, detalhe, artista, landing, listas, perfil, busca, comunidade, transparência) e
  `npm test` 52/52.
- **Estado atual:** CORRIGIDO

---

## Problemas de banco de dados

### DB-001 — Parser de `timestamptz` rejeitava offset `+00` do PostgreSQL

- **Data de identificação:** 2026-12-23
- **Categoria:** Problemas de banco de dados · **Prioridade:** P1 · **Gravidade:** ALTA
- **Descrição:** o PostgreSQL retorna `timestamptz` (OID 1184) com offset `+00` (sem `:00`); o parser padrão do `pg`
  não normaliza esse formato antes de `new Date()`, causando `RangeError: Invalid time value` ao ler colunas como
  `verified_at` e ao reimportar o catálogo.
- **Localização:** `server/db.mjs`
- **Impacto:** falha na importação idempotente do catálogo e em consultas que leem timestamps com timezone.
- **Solução aplicada:** parser customizado do OID 1184 registrado no `pg` normaliza `+00` para `+00:00` (e
  variantes de offset) antes de converter para `Date`.
- **Testes realizados:** `tests/db-parsers.test.mjs` cobre `timestamptz`/`timestamp` com offsets; reimportação do
  catálogo no Supabase real: `Inseridos: 0 · Atualizados: 0 · Sem alteração: 40`; `npm test` 52/52.
- **Estado atual:** CORRIGIDO

---

## Observações (não são bugs)

- **OBS-001 (2026-12-21):** console 404 em `/api/lists/13` após excluir uma lista — React Query refaz a consulta
  do recurso apagado antes do redirecionamento. Comportamento esperado de rede; sem ação.
