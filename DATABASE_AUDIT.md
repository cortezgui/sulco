# DATABASE_AUDIT — Auditoria de infraestrutura do Sulco

- **Data:** 2026-12-22
- **Escopo:** auditoria **somente leitura** do repositório local (`C:\Users\guigui\Documents\music-platform`), incluindo `package.json`/dependências instaladas, arquivos de configuração, nomes de variáveis de ambiente, camada de banco, autenticação, rotas/API, migrações e integrações externas. Foi feito apenas um `GET` de verificação na produção (`https://sulco-three.vercel.app`) para comparar cabeçalhos HTTP.
- **Garantias:** nenhum arquivo de código, configuração ou banco foi modificado; nenhuma migração foi executada; nenhum valor de token, senha ou chave secreta é revelado neste relatório (variáveis de ambiente são citadas apenas pelo **nome**).
- **Observação importante sobre o estado do código:** o diretório de trabalho possui alterações **não commitadas** em `server/auth.mjs`, `server/api.mjs`, `server/app.mjs`, `.gitignore` e `data/catalog-report.json` (ciclo de correções de segurança iniciado e interrompido). A **produção na Vercel ainda executa o commit `3060673`**, sem essas alterações. Este relatório descreve os dois estados quando eles divergem.

---

## 1. Banco de dados identificado

**Banco identificado: SQLite, acessado diretamente pelo módulo nativo `node:sqlite` (`DatabaseSync`) do Node.js.**

| Item | Resultado |
|---|---|
| SQLite | **Sim** — `server/db.mjs` (`openDb`, `migrate`, `transaction`) e `database/schema.sql` |
| Supabase | Não |
| Firebase | Não |
| PostgreSQL | Não |
| MySQL | Não |
| MongoDB | Não |
| Prisma | Não |
| Drizzle | Não |
| Outro banco/serviço gerenciado | Não |
| ORM / query builder | **Nenhum** — SQL parametrizado escrito à mão |
| Driver externo de banco | **Nenhum** — usa o módulo embutido `node:sqlite` (não aparece no `package.json`) |

**Evidências:**

- `package.json` tem apenas dependências de frontend/validação/servidor web: `react`, `react-dom`, `react-router-dom`, `@tanstack/react-query`, `lucide-react`, `zod`, `@fontsource*`, `express`; dev: `vite`, `@vitejs/plugin-react`, `typescript`, `concurrently`, `@types/*`. Não há `pg`, `mysql2`, `mongodb`, `@supabase/*`, `firebase*`, `prisma`, `drizzle-orm`, `@libsql/client`, `better-sqlite3`, `bcrypt`/`argon2` etc.
- Varredura dos 131 pacotes de topo em `node_modules` e busca no código-fonte (`server/`, `src/`, `scripts/`, `api/`, `database/`) não encontraram Supabase, Firebase, PostgreSQL, MySQL, MongoDB, Prisma, Drizzle, Clerk, Auth0, NextAuth, JWT, bcrypt ou argon2.
- `server/db.mjs` importa `DatabaseSync` de `node:sqlite`, ativa `PRAGMA foreign_keys = ON` e `PRAGMA journal_mode = WAL` (fora de `:memory:`) e executa `database/schema.sql` a cada abertura (`migrate`).
- **Migrações:** não há ferramenta de migração (Prisma Migrate, Drizzle Kit, Knex etc.). O “migrate” é `db.exec(schema)` com `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS` em `database/schema.sql`. Não há versionamento de esquema nem colunas adicionadas via `ALTER TABLE`; mudanças de esquema hoje dependem de recriar o banco.
- **`package.json`:** `"engines": { "node": "22.x" }`; execução local observada em Node.js v24.22.0 (compatível com `node:sqlite`).
- **Arquivos de configuração do projeto:** `package.json`, `package-lock.json`, `vite.config.ts` (proxy `/api` → `http://localhost:8787`, `sourcemap: false`), `vercel.json` (build/output/rewrites/função serverless), `tsconfig.json`, `index.html`, `.gitignore`, `.env.example`. Não há configuração de ORM, de migração ou de outro banco.

---

## 2. Serviço de autenticação utilizado

**Autenticação própria (self-hosted), implementada em Express + `node:crypto`, com sessão em cookie.** Não há provedor externo de identidade.

- **Arquivos:** `server/auth.mjs` (hash de senha, criação/validação de sessão, cookie, middlewares `attachUser`/`requireAuth`) e `server/api.mjs` (rotas `/api/auth/*`).
- **Hash de senha:** `crypto.scryptSync` com salt aleatório de 16 bytes por usuário (hex), chave de 64 bytes, comparação em tempo constante (`crypto.timingSafeEqual`).
  - **Em produção (commit `3060673`):** formato `scrypt$salt$hash`, parâmetros padrão `N=16384, r=8, p=1`.
  - **No working tree local (não commitado):** formato `scrypt2$N$r$p$salt$hash` com `N=2^17 (131072), r=8, p=1`, `keylen=64`, `maxmem=160 MiB`; verificação de hashes legados e upgrade transparente para o novo formato no login bem-sucedido; equalizador de tempo (`timingEqualizer`) para usuário inexistente. **Nada disso está em produção ainda.**
- **Sessão:** token opaco aleatório de 32 bytes (`randomBytes(32).toString('base64url')`); no banco fica apenas o SHA-256 do token (`sessions.token_hash`), `user_id`, `expires_at` e `created_at`; validade de **30 dias**, verificada a cada requisição (`attachUser`), com remoção da sessão expirada.
- **Cookie:** `sulco_session`, com `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` somente quando `COOKIE_SECURE === 'true'` (definido na Vercel em produção/preview; localmente em HTTP não é `Secure`), expiração junto com a sessão. Não há uso de `localStorage`/`sessionStorage` para tokens.
- **Rotas de autenticação existentes:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `POST /api/auth/logout`, `GET /api/auth/me`. No working tree local há também `DELETE /api/me/sessions` (revoga as outras sessões do usuário; sem UI ainda).
- **Login social / e-mail / MFA:** inexistentes. **Não há** verificação de e-mail, recuperação/redefinição de senha, alteração de senha logado, 2FA ou login com provedores externos.
- **Conta demo:** `POST /api/auth/demo` autentica automaticamente como o usuário seed `marina` sem credenciais. A senha demo `sulco1234` é pública (documentada em `scripts/seed-social.mjs`, `src/pages/LoginPage.tsx` e docs) e é a mesma para todos os 12 usuários sintéticos do seed. No working tree local, o endpoint pode ser desligado com `SULCO_DISABLE_DEMO=true`; na Vercel essa variável não está configurada (recurso ativo).
- **Validação:** `zod` no servidor para cadastro, login, perfil, entradas e listas; erros de login retornam mensagem genérica (`E-mail/usuário ou senha incorretos.`). No working tree local: senha mínima passou de 8 para 10 caracteres + blocklist de senhas triviais (incluindo `sulco1234`) e mensagem única para duplicidade de usuário/e-mail — porém o frontend (`RegisterPage.tsx`) ainda valida e exibe “mín. 8 caracteres”, divergência que precisa ser corrigida antes do deploy.

---

## 3. Onde os dados são armazenados

### Camada física

| Ambiente | Localização | Observação |
|---|---|---|
| Local | `database/sulco.db` (SQLite) + arquivos WAL/SHM (`sulco.db-wal`, `sulco.db-shm`) | Ignorado pelo git (`database/*.db`, `database/*.db-*`, `database/*.sqlite`). Tamanho observado: ~512 KB. |
| Vercel (produção) | `/tmp/sulco.db` | **Efêmero e por instância.** A cada cold start, `api/index.mjs` executa `ensureData`: aplica `database/schema.sql`, importa `data/albums.json` e roda `seedSocial` (12 usuários sintéticos, incluindo `marina / sulco1234`). Ao reciclar a função, dados de usuários criados/modificados voltam ao estado demo; instâncias concorrentes podem ter bancos diferentes. |
| Catálogo versionado | `data/albums.json` | 40 álbuns / 506 faixas; origem dos dados de catálogo. `data/catalog-report.json` é o relatório gerado. |

Contagem verificada no `database/sulco.db` local (somente leitura, estado limpo de demonstração): `albums` 40, `tracks` 506, `artists` 48, `genres` 51, `users` 12, `diary_entries` 176, `lists` 12, `list_items` 78, `favorites` 70, `want_to_listen` 53, `follows` 58, `entry_likes` 438, `list_likes` 57, `activities` 245, `sessions` 0.

### Onde cada tipo de dado fica (tabelas em `database/schema.sql`)

| Dado | Tabela / campo | Conteúdo |
|---|---|---|
| **Contas de usuários** | `users` | `id`, `username` (`UNIQUE COLLATE NOCASE`), `email` (`UNIQUE COLLATE NOCASE`), `display_name`, `password_hash`, `bio`, `avatar_color`, `created_at` |
| **Senhas e credenciais** | `users.password_hash` | Apenas hash `scrypt` com salt por usuário (nunca senha em texto puro). **Credenciais de sessão:** tabela `sessions` (`token_hash` = SHA-256 do token, `user_id`, `expires_at`, `created_at`); o token bruto fica somente no cookie `HttpOnly` do navegador. A senha demo está hardcoded em `scripts/seed-social.mjs` e exibida na UI de login (por design de demonstração). |
| **Perfis** | `users` | `username`, `display_name`, `bio`, `avatar_color`, `created_at`; projeções públicas (`getUserCard` em `server/helpers.mjs`) omitem e-mail; o próprio e-mail aparece em `/api/auth/me`. |
| **Avaliações (notas) e diário** | `diary_entries` | `user_id`, `album_id`, `listened_on`, `rating` (REAL), `review` (texto da resenha), `listened_again`, `created_at`, `updated_at`; índice por usuário/data e por álbum/data. |
| **Resenhas** | `diary_entries.review` | Mesmo registro da audição; curtidas em resenhas em `entry_likes` (`entry_id`, `user_id`). |
| **Listas musicais** | `lists`, `list_items`, `list_likes` | `lists`: `user_id`, `title`, `description`, `is_public`, `is_ranked`, timestamps. `list_items`: `list_id`, `album_id`, `position`, `note`, `UNIQUE (list_id, album_id)`. `list_likes`: PK composta (`list_id`, `user_id`). |
| **Seguidores** | `follows` | `follower_id`, `following_id`, `created_at`, PK composta e `CHECK (follower_id <> following_id)`. |
| **Favoritos / quero ouvir** | `favorites`, `want_to_listen` | PK composta (`user_id`, `album_id`) + `created_at`. |
| **Feed / atividades** | `activities` | `user_id`, `type` (`logged`/`reviewed`/`listed`/`followed`), referências a álbum/entrada/lista/usuário-alvo, `created_at`. |
| **Catálogo externo** | `albums`, `artists`, `album_artists`, `genres`, `album_genres`, `tracks` | Separado dos dados do usuário; importado de `data/albums.json`. |
| **Metadados** | `meta` | Pares chave/valor (ex.: data de importação do catálogo). |

### Configuração e segredos (somente nomes)

- **`.env`:** não existe na raiz.
- **`.env.local`:** existe, está no `.gitignore`; contém apenas a variável `VERCEL_OIDC_TOKEN` (token OIDC local gerado para a CLI da Vercel; valor não lido/revelado neste relatório).
- **`.env.example`:** `PORT`, `NODE_ENV` (e `SULCO_DB_PATH` comentado).
- **Variáveis lidas pelo código:** `PORT`, `SULCO_DB_PATH`, `SULCO_ROOT`, `SULCO_ALLOWED_ORIGINS`, `SULCO_DISABLE_DEMO`, `COOKIE_SECURE`, `VERCEL`. Nenhuma credencial de banco, e-mail, pagamento ou API externa é usada em runtime.
- **Segredos no repositório:** varredura nos arquivos versionados não encontrou tokens/credenciais hardcoded (`ghp_`, `vcp_`, chaves privadas etc.). Observação: `.gitignore` tem linhas duplicadas (`.vercel` e `.env*` acrescentados pela CLI além das regras manuais) — apenas higiene.

---

## 4. Como o frontend se comunica com o backend

- **Stack do frontend:** SPA em React 19 + TypeScript + Vite 7, roteamento com React Router 7, cache de dados com TanStack Query 5, build em `dist/`. Sem SDK de backend (sem Supabase/Firebase/Axios).
- **Cliente HTTP:** `src/lib/api.ts` usa `fetch('/api' + path)` com `credentials: 'same-origin'`, `Content-Type: application/json` quando há corpo e cookies enviados automaticamente pelo navegador. Erros da API são padronizados em JSON `{ error, details? }` e viram `ApiError` no frontend.
- **Desenvolvimento local:** Vite em `5173` faz proxy de `/api` para `http://localhost:8787` (`vite.config.ts`, `changeOrigin: true`). Em produção local (`npm start`), o Express serve `dist/` e a API na mesma origem.
- **Produção (Vercel):** `dist/` é servido pela CDN da Vercel; `vercel.json` reescreve `/api/(.*)` para a função serverless `api/index.mjs` e `/(.*)` para `/index.html` (fallback de SPA). A função exporta `createApp(db, { distDir: null })` — o mesmo app Express, apenas API.
- **Grupos de rotas da API** (`server/api.mjs`, prefixo `/api`):
  - Autenticação: `POST /auth/register`, `/auth/login`, `/auth/demo`, `/auth/logout`; `GET /auth/me`; (working tree) `DELETE /me/sessions`.
  - Catálogo público: `GET /albums`, `GET /albums/:slug`, `GET /artists/:slug`, `GET /search`, `GET /landing`, `GET /catalog/transparency`.
  - Diário/entradas: `POST /albums/:id/entries`, `PATCH /entries/:id`, `DELETE /entries/:id`, `POST /entries/:id/like`, `GET /me/diary`, `GET /me/stats`, `GET /me/feed`, `GET /me/recommendations`, `GET /me/library`, `PATCH /me`.
  - Biblioteca: `POST /albums/:id/favorite`, `POST /albums/:id/want`.
  - Listas: `GET /lists`, `POST /lists`, `GET /lists/:id`, `PATCH /lists/:id`, `DELETE /lists/:id`, `POST /lists/:id/items`, `DELETE /lists/:id/items/:albumId`, `PATCH /lists/:id/order`, `POST /lists/:id/like`.
  - Social: `POST /users/:id/follow`, `GET /users/:username`, `GET /users/:username/followers`, `GET /users/:username/following`, `GET /community`.
- **Persistência:** todas as gravações são feitas no SQLite via `db.prepare(...).run(...)` com parâmetros vinculados (`?`), validação com `zod` e verificação de propriedade nas rotas autenticadas (entradas e listas de outro usuário retornam 403/404; listas privadas de terceiros não aparecem em perfil/listagem pública). Não há upload de arquivos nem chamadas de escrita do backend para serviços externos.

---

## 5. Como funciona o sistema de login

1. **Cadastro (`POST /api/auth/register`):** recebe `username`, `displayName`, `email`, `password`; valida com `zod` (username `^[a-z0-9_]{3,20}$`, nome 2–40, e-mail válido, senha 8–72 em produção / 10–72 + blocklist no working tree); verifica username/e-mail únicos; gera hash `scrypt` com salt aleatório; insere em `users`; cria sessão; define o cookie `sulco_session`; responde `201 { user }` (sem devolver hash).
2. **Login (`POST /api/auth/login`):** recebe `login` (e-mail ou username, sem diferenciar maiúsculas) e `password`; busca `users` por `lower(email)` ou `lower(username)`; verifica a senha com `scrypt` + comparação em tempo constante; se válido, cria token aleatório de 32 bytes, grava apenas `SHA-256(token)` em `sessions` com expiração de 30 dias, envia o cookie `HttpOnly`/`SameSite=Lax`/`Secure` (em produção) e `200 { user }`. Falha retorna `401` com mensagem genérica.
3. **Sessão persistida:** a cada requisição, `parseCookies` lê o cookie, `attachUser` procura `sessions` pelo hash do token, rejeita/apaga sessão expirada e carrega `req.user`. Rotas protegidas usam `requireAuth` (401 `Faça login para continuar.`).
4. **Logout (`POST /api/auth/logout`):** apaga a linha da sessão e limpa o cookie. No working tree, `DELETE /api/me/sessions` apaga todas as outras sessões do usuário mantendo a atual (sem botão na interface ainda).
5. **Demo (`POST /api/auth/demo`):** sem senha, procura `marina` e cria sessão igual ao login; o botão “Entrar como demonstração” na página de login consome esse endpoint.
6. **Proteções presentes:** hash com salt (nunca senha em texto puro), cookie `HttpOnly` + `SameSite=Lax` + `Secure` na Vercel, token de sessão só em hash no banco, expiração de 30 dias, mensagem de erro genérica no login, validação de entrada com `zod`, consultas parametrizadas, checagem de propriedade em entradas/listas. **No working tree (ainda não commitado/publicado):** rate limiting em memória (login: 10 falhas/10 min por IP+login; cadastro: 5/hora por IP), equalização de tempo para usuário inexistente, upgrade de parâmetros `scrypt`, mensagem única para duplicidade, `Origin` check em métodos mutantes (CSRF), CSP/Permissions-Policy/HSTS no Express e endpoint para revogar outras sessões. **Ainda ausentes mesmo no working tree:** mudança de senha, recuperação de senha, verificação de e-mail, MFA, registro de eventos de segurança e proteção CSRF baseada em token.

---

## 6. Quais serviços estão conectados à Vercel

| Serviço / vínculo | Situação |
|---|---|
| **Projeto Vercel** | Projeto `sulco` (plano **Hobby**), linkado localmente em `.vercel/project.json` (apenas nome do projeto; IDs omitidos). Produção: `https://sulco-three.vercel.app`. Último deploy conhecido: commit `3060673` (as alterações locais de segurança ainda não foram commitadas nem publicadas). |
| **Hospedagem do frontend** | Build `npm run build` → `dist/`, servido pela CDN da Vercel. Rewrite de SPA `/(.*) → /index.html`. |
| **Função serverless** | `api/index.mjs` (Node `22.x` via `engines`, `maxDuration: 30`, `includeFiles: {data/**, database/**}`), recebendo `/api/(.*)` por rewrite. O banco SQLite vive em `/tmp/sulco.db` e é reconstruído no cold start. |
| **Variáveis de ambiente na Vercel** | `COOKIE_SECURE=true` em produção/preview (conforme registro do deploy); `VERCEL` é automática. Não há credenciais de banco, e-mail, pagamento ou APIs externas configuradas. |
| **Repositório Git** | `origin` aponta para `https://github.com/cortezgui/sulco.git` (branch `main`). O deploy registrado foi feito via CLI da Vercel; não há evidência nos arquivos locais de integração Git automática (auto-deploy a cada push) — verificar no painel da Vercel. |
| **Banco gerenciado / storage** | Nenhum (sem Supabase, Neon, Turso, Vercel KV/Postgres, Blob). O SQLite está dentro da própria função em `/tmp`. |
| **APIs externas em runtime** | Nenhuma chamada de saída do servidor. O navegador carrega capas de álbum da CDN da Deezer (`https://cdn-images.dzcdn.net`). Links de Spotify/MusicBrainz/Deezer/iTunes na UI são apenas links externos. |
| **Serviços de catálogo (offline/pipeline)** | Scripts em `scripts/` (`fetch-catalog.mjs`, `build-catalog.mjs`) consultam APIs públicas **Deezer**, **iTunes Search/Lookup** e **MusicBrainz** apenas para gerar/atualizar `data/albums.json` e snapshots; não rodam no servidor web nem na Vercel. **Spotify:** sem credenciais e sem links de álbum (`spotify_url`/`spotify_id` nulos; status `nao_verificado`). |
| **E-mail, analytics, monitoramento, pagamentos, auth externo** | Nenhum. |
| **Token local da Vercel** | `.env.local` contém `VERCEL_OIDC_TOKEN` (ignorado pelo git) para a CLI; nenhum token está no repositório remoto. |

Cabeçalhos observados em `GET https://sulco-three.vercel.app` (2026-12-22): `/api/health` → 200 com `Strict-Transport-Security` (Vercel), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Cache-Control: no-store`; **sem `Content-Security-Policy`**. A página estática `/` retorna 200 com HSTS e `Cache-Control`, **sem CSP/X-Frame-Options/X-Content-Type-Options/Referrer-Policy** entre os cabeçalhos inspecionados. Isso confirma que a produção ainda está no commit antigo e que `server/app.mjs` não define cabeçalhos para os estáticos servidos pela CDN.

---

## 7. Possíveis problemas de segurança

> Severidade é uma avaliação técnica de risco; “produção” = commit `3060673`; “working tree” = alterações locais não commitadas. Nada foi alterado nesta auditoria.

### Alta prioridade / impacto

1. **Vazamento de listas privadas no feed (produção e working tree — ainda não corrigido).**
   `getFeedItems` em `server/helpers.mjs` monta o cartão de lista via `getListSummary` sem verificar `is_public`. A atividade `listed` é criada para listas privadas, então o título (e itens/contagem, conforme o summary) de uma lista privada pode aparecer no feed de seguidores e no feed global. Confirmado empiricamente em instância isolada com banco temporário: lista `is_public=0` apareceu em `/api/me/feed` de outra conta. **Gravidade: ALTA (privacidade).**
2. **Ausência de rate limiting em produção.** Login e cadastro não têm limite de tentativas; força bruta de senha e criação automatizada de contas são viáveis. O working tree adicionou limite **em memória** (por processo/lambda, não distribuído) que ainda não foi testado, commitado nem publicado. **Gravidade: ALTA.**
3. **Enumeração de contas e diferença de tempo no login (produção).**
   `POST /api/auth/register` retorna mensagens distintas para username em uso vs. e-mail em uso (`Este nome de usuário já está em uso.` / `Este e-mail já está cadastrado.`), permitindo descobrir e-mails cadastrados. No login, usuário inexistente não executa hash (retorna mais rápido que senha errada de usuário existente), criando canal de timing. O working tree corrige ambos (mensagem única + `timingEqualizer`), sem deploy. **Gravidade: MÉDIA/ALTA.**
4. **Política de senha fraca em produção.** Mínimo de 8 caracteres sem blocklist; `sulco1234` é aceita no cadastro (confirmado em sonda com payload válido antes das alterações locais) e é a senha pública de todos os 12 usuários sintéticos. Working tree passou a exigir 10 caracteres + blocklist, mas o frontend continua dizendo/validando 8 (divergência). **Gravidade: MÉDIA/ALTA.**
5. **Conta demo compartilhada e endpoint sem credenciais.** `POST /api/auth/demo` autentica como `marina` sem senha; `marina` e todos os seed users usam a senha pública `sulco1234`. Para um site real, qualquer visitante entra como a mesma conta e pode alterar seus dados (em produção o `/tmp` é recriado no cold start, mas enquanto quente as alterações são compartilhadas). O working tree permite desligar via `SULCO_DISABLE_DEMO=true`, mas a variável não está configurada na Vercel. **Gravidade: MÉDIA (alto para uso real).**
6. **Parâmetros de hash abaixo da recomendação OWASP em produção.** `scrypt` com `N=16384, r=8, p=1` (padrão antigo) é mais fraco que `N=2^17` (recomendado e implementado no working tree). Hashes existentes são legados e precisam de upgrade no login. **Gravidade: MÉDIA.**

### Média / defesa em profundidade

7. **Cabeçalhos de segurança incompletos — especialmente nos estáticos da Vercel.** A produção não envia `Content-Security-Policy` nem `Permissions-Policy`; a página estática `/` também não recebe `X-Frame-Options`, `X-Content-Type-Options` ou `Referrer-Policy` (o Express os define na API, mas a CDN não usa o Express para `dist/`). No working tree o Express passou a enviar CSP/HSTS/Permissions-Policy, mas isso **não cobre os arquivos estáticos na Vercel** — seria necessário configurar `headers` no `vercel.json` (não feito). **Gravidade: MÉDIA.**
8. **Sem proteção CSRF além de `SameSite=Lax` em produção.** O working tree adicionou verificação de `Origin` em métodos mutantes, mas ela aceita requisições **sem** cabeçalho `Origin` (curl/scripts) e ainda não foi testada/publicada; `SameSite=Lax` já bloqueia POST cross-site na maioria dos navegadores modernos. **Gravidade: MÉDIA (defesa em profundidade).**
9. **Ausência de recursos de conta essenciais:** alteração de senha, “esqueci minha senha” (token único, hash, expiração), verificação de e-mail, logout de todos os dispositivos com UI, MFA/2FA, histórico de sessões. O working tree adiciona apenas `DELETE /api/me/sessions` sem interface. **Gravidade: MÉDIA.**
10. **Sem registro/auditoria de eventos de segurança.** Não há log estruturado de falhas de login, bloqueios, tentativas de acesso indevido ou mudanças de sessão/senha (sem vazar segredos). Erros internos só vão para `console.error` genérico. **Gravidade: MÉDIA.**
11. **Variável `currentViewerId` compartilhada entre requisições (produção).** Em `server/api.mjs` (commit `3060673`) o identificador do visualizador era armazenado em variável de módulo usada por `relationCards`; em concorrência poderia vazar estado de follow de outro usuário. O working tree já removeu a variável e passa `viewerId` explicitamente (mudança não commitada/testada). **Gravidade: BAIXA/MÉDIA.**
12. **Sessão longa (30 dias) sem rotação/renovação explícita.** O token é novo a cada login, mas não há rotação periódica nem invalidação automática em troca de senha (não existe troca de senha). Logout revoga só a sessão atual (em produção). **Gravidade: BAIXA/MÉDIA.**
13. **Cookie `Secure` dependente de ambiente.** `COOKIE_SECURE=true` está configurado na Vercel, mas se um deploy for feito sem essa variável o cookie viaja sem `Secure` (mitigado por HTTPS/HSTS da Vercel). **Gravidade: BAIXA.**

### Riscos de infraestrutura / dados

14. **Persistência efêmera e inconsistente na Vercel.** SQLite em `/tmp`: perda total dos dados de usuários no cold start/reciclagem da função, bancos divergentes entre instâncias concorrentes, sem backup/restauração. Inadequado para usuários reais. **Gravidade: ALTA para produção real (aceitável apenas para demo).**
15. **PII e dados pessoais sem governança.** E-mails e perfis ficam em texto no SQLite local (não criptografado em repouso), sem política de retenção, exportação ou exclusão de conta, termos/privacidade ou conformidade LGPD. O arquivo local está ignorado pelo git. **Gravidade: MÉDIA (jurídico/privacidade).**
16. **Seed com senha pública repetida.** Todos os usuários sintéticos compartilham `sulco1234`; em produção eles existem em `/tmp` e podem ser acessados via login normal. Por serem dados sintéticos o impacto é limitado, mas não devem existir em um ambiente real. **Gravidade: BAIXA/MÉDIA.**
17. **Dependência de limites do plano Hobby e execução serverless.** `maxDuration: 30s`; cold start importa 40 álbuns + seed; scrypt `N=2^17` (~260 ms e ~128 MiB por hash medidos localmente) consome mais CPU/memória dentro da função — validar limites de memória/tempo da Vercel antes de publicar. **Gravidade: operacional.**

### Itens verificados sem achado relevante

- **SQL injection:** consultas usam prepared statements com `?`; partes dinâmicas limitadas a placeholders gerados e listas fixas. Sondas anteriores (`login`, `search`, `sort`) não afetaram o banco.
- **Exposição de e-mail em rotas públicas:** `getUserCard` não inclui e-mail; verificado anteriormente em perfil, busca e comunidade. `/auth/me` devolve o e-mail apenas do próprio usuário autenticado.
- **XSS no frontend:** não há `dangerouslySetInnerHTML`, `innerHTML`, `eval` ou injeção de HTML; React escapa o conteúdo; nenhum token em `localStorage`/`sessionStorage`.
- **Segredos no repositório:** nenhum token/chave hardcoded nos arquivos versionados; `.env.local` está ignorado.
- **Observação de processo:** o registro `BUGS_AND_SECURITY.md` ainda não contém todos os achados acima (estava em andamento no ciclo interrompido).

---

## 8. Se a infraestrutura atual permite manter o site online gratuitamente

**Sim, para manter o site online como demonstração/portfólio — e isso já está acontecendo.** A arquitetura atual (Vercel Hobby, CDN estática + uma função serverless, SQLite reconstruído em `/tmp` a partir de arquivos versionados) não exige servidor próprio nem banco pago. O `GET` de verificação confirmou a produção respondendo 200 em `https://sulco-three.vercel.app`.

Ressalvas:

- **Dados de usuários não persistem** na Vercel Hobby com SQLite em `/tmp`: qualquer cold start/reciclagem restaura o estado demo; instâncias diferentes podem divergir. Isso é aceitável para demo, **não** para usuários reais.
- **Limites e termos do plano Hobby:** há cotas gratuitas de banda, invocações e tempo de execução; o plano Hobby é destinado a projetos pessoais/não comerciais (confirmar os termos vigentes da Vercel antes de uso comercial). O `maxDuration` configurado é 30 s.
- **Custo zero futuro:** para dados reais, bancos gerenciados têm camadas gratuitas (ex.: Neon/Supabase/Turso), mas com limites próprios; provedores de e-mail transacional também têm cotas gratuitas iniciais. Ou seja, é possível começar sem custo, mas a arquitetura precisará de um serviço externo persistente.
- **Domínio:** o subdomínio `*.vercel.app` é gratuito; domínio próprio é opcional e pago.

---

## 9. O que seria necessário para preparar o site para usuários reais

### Banco de dados e persistência
1. Migrar de SQLite em `/tmp` para um **banco gerenciado persistente** (PostgreSQL gerenciado, ex.: Neon/Supabase, ou Turso/libSQL) com backups/point-in-time recovery e pooling/HTTP driver compatível com serverless.
2. Introduzir **migrações versionadas** (ou ferramenta como Drizzle/Prisma, se desejado) e remover a reconstrução do banco a cada cold start; manter o catálogo em seeds/importações controladas.
3. Definir política de retenção, backup e descarte de dados; criptografia em repouso/trânsito e conformidade LGPD (aviso de privacidade, termos de uso, exportação/exclusão de conta).

### Autenticação e segurança
4. Revisar, testar e **publicar as correções já iniciadas no working tree**, corrigindo antes: vazamento de listas privadas no feed, divergência de política de senha no frontend (8 vs 10), `vercel.json` sem cabeçalhos de segurança para estáticos e ausência de testes de regressão para as novas proteções.
5. **Rate limiting distribuído** (ex.: Upstash Redis/Vercel KV) para login, cadastro, recuperação de senha e endpoints sensíveis; CAPTCHA/anti-bot no cadastro se houver abuso.
6. Implementar **recuperação de senha** (token aleatório de uso único, armazenado só como hash, expiração curta, resposta genérica sem enumeração) e **verificação de e-mail** com provedor transacional (Resend, Brevo, SES etc. — nenhum configurado hoje); **alteração de senha** logado (exigindo senha atual, invalidando outras sessões) e UI para “sair de todos os dispositivos”.
7. Remover/desativar a conta demo e o endpoint `/api/auth/demo` em produção (ou isolá-los em um ambiente de demonstração separado), eliminar a senha pública compartilhada e não semear usuários com credenciais conhecidas.
8. Considerar MFA/2FA (TOTP), política de sessão (rotação/expiração mais curta), cookies `Secure`/`HttpOnly`/`SameSite=Strict` onde aplicável, CSP e demais cabeçalhos configurados **na Vercel** (`vercel.json` `headers`), monitoramento de erros e trilha de auditoria de eventos de segurança sem dados sensíveis.
9. Revisar/ajustar o custo do `scrypt` (`N=2^17`) dentro dos limites de CPU/memória da função serverless e validar o hash legado/upgrade. Alternativa: Argon2id de biblioteca consolidada, se compatível com o runtime da Vercel.

### Produto, operação e conformidade
10. CI/CD com `npm test`, `tsc --noEmit`, `npm run build`, `npm run catalog:validate` e auditoria de dependências; testes de regressão de segurança; ambientes preview/staging separados da produção.
11. Monitoramento de disponibilidade/erros (ex.: Sentry/uptime robot), alertas e backups testados; política de resposta a incidentes.
12. Páginas legais (Termos de Uso, Política de Privacidade, cookies/LGPD), canal de contato/encarregado de dados, moderação/reportação de conteúdo e limites de uso.
13. Revisar a oferta/plano da Vercel (Hobby x Pro) conforme uso comercial e volume; configurar domínio próprio e registrar as variáveis de ambiente e segredos no painel (nunca no repositório).
14. Antes de abrir ao público: rodar revisão de código independente e teste de intrusão autorizado em ambiente controlado, e confirmar que os tokens de GitHub/Vercel usados no deploy não foram expostos (nenhum está no repositório; se houver dúvida, rotacioná-los).

---

### Resumo executivo

- **Stack real:** React/Vite no frontend, Express no backend, **SQLite via `node:sqlite`** (sem ORM/banco externo) e **autenticação própria** com `scrypt` + sessão em cookie `HttpOnly`.
- **Local:** dados em `database/sulco.db` (ignorado pelo git).
- **Produção Vercel:** projeto `sulco` (Hobby), CDN estática + função `api/index.mjs`, SQLite efêmero em `/tmp` reconstruído a cada cold start — ótimo para demo gratuita, **insuficiente para dados reais**.
- **Sem** Supabase, Firebase, PostgreSQL, MySQL, MongoDB, Prisma ou Drizzle.
- **Riscos principais hoje:** vazamento de lista privada no feed, falta de rate limiting, enumeração de contas, senha demo pública/compartilhada, hash abaixo do recomendado, ausência de recuperação/verificação de e-mail/auditoria e persistência efêmera. Parte das correções já está no working tree local, **não commitada, não testada e não publicada**.
- **Recomendação:** tratar a produção atual como demonstração; antes de usuários reais, concluir e publicar o ciclo de correções com testes, migrar para banco persistente, adicionar e-mail/recuperação de senha, rate limiting distribuído, cabeçalhos na Vercel e governança de privacidade.
