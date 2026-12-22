#!/usr/bin/env node
/**
 * Seed social de demonstração do Sulco no PostgreSQL + Supabase Auth.
 *
 * Cria as MESMAS 12 personas sintéticas de scripts/seed-social.mjs (Marina,
 * Rafa, Bia etc.), suas audições, resenhas, favoritos, listas, follows e
 * curtidas. Os usuários são criados via Admin API do Supabase Auth
 * (email_confirm: true, metadados username/display_name/avatar_color) e o
 * trigger `on_auth_user_created` gera o perfil em public.users.
 *
 * DADOS SINTÉTICOS: não são opiniões de pessoas reais nem métricas oficiais.
 *
 * Segurança:
 * - Em produção (NODE_ENV=production ou VERCEL_ENV=production) o script se
 *   recusa a rodar sem --allow-production.
 * - Quando a demo está desabilitada (produção ou SULCO_DISABLE_DEMO=true), as
 *   contas sintéticas recebem senhas aleatórias e NÃO podem ser usadas para
 *   login; apenas o conteúdo público fica disponível como amostra.
 * - No desenvolvimento/preview (demo habilitada), todas usam a senha
 *   SULCO_DEMO_PASSWORD (padrão local: sulco1234).
 *
 * Uso:
 *   node scripts/seed-supabase.mjs                 # só popula se não houver perfis
 *   node scripts/seed-supabase.mjs --force         # recria dados sociais (mantém catálogo)
 *   node scripts/seed-supabase.mjs --allow-production
 *
 * Requer SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e SUPABASE_DB_URL (.env.local).
 */
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { withAdmin, closePool, nowIso, ConfigError } from '../server/db.mjs';
import { loadEnv } from '../server/env.mjs';
import { AVATAR_COLORS } from '../server/constants.mjs';
import {
  DEMO_PASSWORD,
  SEED_USERS,
  SEED_FOLLOWS,
  SEED_LISTS,
  SEED_LIST_LIKES,
  mulberry32,
  dateDaysAgo,
  timestampDaysAgo,
} from './seed-social.mjs';

loadEnv();

function isProductionEnv() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

function demoLoginEnabled() {
  if (isProductionEnv()) return false;
  if (process.env.SULCO_DISABLE_DEMO === 'true') return false;
  return true;
}

function requireConfig() {
  const missing = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_DB_URL'].filter((key) => !process.env[key]);
  if (missing.length) {
    throw new ConfigError(`Variáveis ausentes: ${missing.join(', ')}. Configure .env.local (veja .env.example).`);
  }
}

async function listAuthUsersByEmail(admin) {
  const map = new Map();
  let page = 1;
  const perPage = 1000;
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Falha ao listar usuários do Auth: ${error.message}`);
    const users = data?.users ?? [];
    for (const user of users) {
      if (user.email) map.set(user.email.toLowerCase(), user);
    }
    if (users.length < perPage) break;
    page += 1;
  }
  return map;
}

async function ensureAuthUser(admin, existingByEmail, { email, password, metadata }) {
  const existing = existingByEmail.get(email);
  if (existing) {
    const { data, error } = await admin.auth.admin.updateUserById(existing.id, {
      password,
      email_confirm: true,
      user_metadata: metadata,
    });
    if (error || !data?.user) throw new Error(`Falha ao atualizar usuário ${metadata.username}: ${error?.message ?? 'sem resposta'}`);
    return data.user;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (error || !data?.user) throw new Error(`Falha ao criar usuário ${metadata.username}: ${error?.message ?? 'sem resposta'}`);
  return data.user;
}

/** Limpa apenas dados gerados por usuários (mantém catálogo e contas auth.users). */
async function clearSocialDataPg(client) {
  await client.query(`
    TRUNCATE TABLE
      public.entry_likes,
      public.list_likes,
      public.activities,
      public.list_items,
      public.lists,
      public.favorites,
      public.want_to_listen,
      public.follows,
      public.diary_entries,
      public.users
    RESTART IDENTITY CASCADE
  `);
}

export async function seedSupabase({ force = false, allowProduction = false, log = () => {}, adminClient = null } = {}) {
  if (!adminClient) requireConfig();
  if (isProductionEnv() && !allowProduction) {
    throw new Error('Ambiente de produção detectado. Rode com --allow-production se realmente quiser carregar os dados sintéticos.');
  }

  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const admin =
    adminClient ??
    createClient(url, String(process.env.SUPABASE_SERVICE_ROLE_KEY).trim(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

  const precheck = await withAdmin(async (client) => {
    const albums = await client.query('SELECT slug, id FROM public.albums');
    const users = await client.query('SELECT COUNT(*) AS c FROM public.users');
    return { albumBySlug: new Map(albums.rows.map((r) => [r.slug, r.id])), userCount: Number(users.rows[0]?.c || 0) };
  });

  if (precheck.albumBySlug.size === 0) {
    throw new Error('Catálogo vazio: rode "npm run catalog:import:supabase" antes do seed social.');
  }
  if (precheck.userCount > 0 && !force) {
    log('Seed social ignorado: já existem perfis no banco (use --force para recriar).');
    return { skipped: true };
  }

  // 1) Contas no Supabase Auth (fora da transação SQL; rede).
  const existingByEmail = await listAuthUsersByEmail(admin);
  const canLogin = demoLoginEnabled();
  const sharedPassword = process.env.SULCO_DEMO_PASSWORD || DEMO_PASSWORD;
  log(
    canLogin
      ? 'Demo habilitada: contas sintéticas usarão a senha demo configurada (padrão local: sulco1234).'
      : 'Demo desabilitada neste ambiente: contas sintéticas receberão senhas aleatórias (sem acesso por login).'
  );

  const authUsers = [];
  for (let index = 0; index < SEED_USERS.length; index += 1) {
    const user = SEED_USERS[index];
    const color = user.color ?? AVATAR_COLORS[index % AVATAR_COLORS.length];
    const password = canLogin ? sharedPassword : crypto.randomBytes(24).toString('base64url');
    const created = await ensureAuthUser(admin, existingByEmail, {
      email: `${user.username}@sulco.demo`,
      password,
      metadata: { username: user.username, display_name: user.name, avatar_color: color },
    });
    authUsers.push({ seed: user, authId: created.id, color });
  }

  // 2) Dados sociais no PostgreSQL (uma transação).
  const stats = { users: 0, entries: 0, reviews: 0, favorites: 0, want: 0, lists: 0, listItems: 0, follows: 0, entryLikes: 0, listLikes: 0 };
  const missingSlugs = new Set();

  const summary = await withAdmin(async (client) => {
    if (force) {
      log('Aviso (--force): todos os perfis e dados sociais existentes serão apagados antes do seed.');
      await clearSocialDataPg(client);
    }

    // Garante perfis (trigger) e aplica bio/cor exatas do seed.
    const userIds = new Map();
    for (const { seed, authId, color } of authUsers) {
      const createdAt = timestampDaysAgo(520 - SEED_USERS.indexOf(seed) * 24, 10, SEED_USERS.indexOf(seed) * 3);
      const upserted = await client.query(
        `INSERT INTO public.users (id, username, display_name, bio, avatar_color, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         ON CONFLICT (id) DO UPDATE SET
           username = EXCLUDED.username,
           display_name = EXCLUDED.display_name,
           bio = EXCLUDED.bio,
           avatar_color = EXCLUDED.avatar_color,
           updated_at = EXCLUDED.updated_at
         RETURNING id`,
        [authId, seed.username, seed.name, seed.bio, color, createdAt]
      );
      userIds.set(seed.username, upserted.rows[0].id);
      stats.users += 1;
    }

    const albumBySlug = precheck.albumBySlug;
    const entryIds = [];

    // Diário e resenhas.
    for (let userIndex = 0; userIndex < SEED_USERS.length; userIndex += 1) {
      const user = SEED_USERS[userIndex];
      const userId = userIds.get(user.username);
      for (let entryIndex = 0; entryIndex < user.entries.length; entryIndex += 1) {
        const [slug, daysAgo, rating, review = null, relisten = 0] = user.entries[entryIndex];
        const albumId = albumBySlug.get(slug);
        if (!albumId) {
          missingSlugs.add(slug);
          continue;
        }
        const hour = 19 + (userIndex % 5);
        const createdAt = timestampDaysAgo(daysAgo, hour, (entryIndex * 7 + userIndex * 3) % 60);
        const inserted = await client.query(
          `INSERT INTO public.diary_entries (user_id, album_id, listened_on, rating, review, listened_again, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
          [userId, albumId, dateDaysAgo(daysAgo), rating == null ? null : Number(rating), review, Boolean(relisten), createdAt]
        );
        const entryId = inserted.rows[0].id;
        await client.query(
          `INSERT INTO public.activities (user_id, type, album_id, entry_id, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [userId, review ? 'reviewed' : 'logged', albumId, entryId, createdAt]
        );
        entryIds.push({ id: entryId, userId, username: user.username, hasReview: Boolean(review) });
        stats.entries += 1;
        if (review) stats.reviews += 1;
      }
    }

    // Favoritos e "quero ouvir".
    for (let userIndex = 0; userIndex < SEED_USERS.length; userIndex += 1) {
      const user = SEED_USERS[userIndex];
      const userId = userIds.get(user.username);
      for (let index = 0; index < (user.favorites ?? []).length; index += 1) {
        const albumId = albumBySlug.get(user.favorites[index]);
        if (!albumId) {
          missingSlugs.add(user.favorites[index]);
          continue;
        }
        await client.query(
          `INSERT INTO public.favorites (user_id, album_id, created_at) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [userId, albumId, timestampDaysAgo(60 + index * 17 + userIndex * 2, 15, index * 5)]
        );
        stats.favorites += 1;
      }
      for (let index = 0; index < (user.want ?? []).length; index += 1) {
        const albumId = albumBySlug.get(user.want[index]);
        if (!albumId) {
          missingSlugs.add(user.want[index]);
          continue;
        }
        await client.query(
          `INSERT INTO public.want_to_listen (user_id, album_id, created_at) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [userId, albumId, timestampDaysAgo(5 + index * 9 + userIndex, 12, index * 4)]
        );
        stats.want += 1;
      }
    }

    // Seguidores e atividades de follow.
    const followEntries = Object.entries(SEED_FOLLOWS);
    for (let fIndex = 0; fIndex < followEntries.length; fIndex += 1) {
      const [follower, following] = followEntries[fIndex];
      const followerId = userIds.get(follower);
      for (let tIndex = 0; tIndex < following.length; tIndex += 1) {
        const targetId = userIds.get(following[tIndex]);
        if (!followerId || !targetId) continue;
        const createdAt = timestampDaysAgo(18 + ((fIndex * 13 + tIndex * 29) % 190), 11, (fIndex * 5 + tIndex * 7) % 60);
        await client.query(
          `INSERT INTO public.follows (follower_id, following_id, created_at) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [followerId, targetId, createdAt]
        );
        await client.query(
          `INSERT INTO public.activities (user_id, type, target_user_id, created_at) VALUES ($1, 'followed', $2, $3)`,
          [followerId, targetId, createdAt]
        );
        stats.follows += 1;
      }
    }

    // Listas, itens, atividades e curtidas em listas.
    for (let listIndex = 0; listIndex < SEED_LISTS.length; listIndex += 1) {
      const list = SEED_LISTS[listIndex];
      const ownerId = userIds.get(list.owner);
      const createdAt = timestampDaysAgo(list.daysAgo, 14, listIndex * 3);
      const updatedAt = timestampDaysAgo(Math.max(list.daysAgo - 1, 1), 16, listIndex * 5);
      const inserted = await client.query(
        `INSERT INTO public.lists (user_id, title, description, is_public, is_ranked, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [ownerId, list.title, list.description ?? '', Boolean(list.isPublic), Boolean(list.isRanked), createdAt, updatedAt]
      );
      const listId = inserted.rows[0].id;
      stats.lists += 1;

      for (let index = 0; index < list.slugs.length; index += 1) {
        const albumId = albumBySlug.get(list.slugs[index]);
        if (!albumId) {
          missingSlugs.add(list.slugs[index]);
          continue;
        }
        await client.query(
          `INSERT INTO public.list_items (list_id, album_id, position, note, added_at) VALUES ($1, $2, $3, $4, $5)`,
          [listId, albumId, index + 1, list.notes?.[index] ?? null, createdAt]
        );
        stats.listItems += 1;
      }
      if (list.isPublic) {
        await client.query(
          `INSERT INTO public.activities (user_id, type, list_id, created_at) VALUES ($1, 'listed', $2, $3)`,
          [ownerId, listId, createdAt]
        );
      }
      const likes = SEED_LIST_LIKES[list.title] ?? [];
      for (let index = 0; index < likes.length; index += 1) {
        const likerId = userIds.get(likes[index]);
        if (!likerId || likerId === ownerId) continue;
        await client.query(
          `INSERT INTO public.list_likes (list_id, user_id, created_at) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [listId, likerId, timestampDaysAgo(Math.max(list.daysAgo - 2 - index, 1), 18, index * 6)]
        );
        stats.listLikes += 1;
      }
    }

    // Curtidas em entradas: seguidores do autor + fallback em resenhas.
    const rng = mulberry32(20261221);
    const followerMap = new Map(Object.entries(SEED_FOLLOWS).map(([follower, following]) => [follower, new Set(following)]));
    for (const entry of entryIds) {
      const candidates = SEED_USERS.map((u) => u.username).filter((username) => {
        if (username === entry.username) return false;
        const isFollower = followerMap.get(username)?.has(entry.username) ?? false;
        const r = rng();
        return entry.hasReview ? isFollower && r < 0.85 : isFollower && r < 0.3;
      });
      if (entry.hasReview && candidates.length === 0) {
        candidates.push(entry.username === 'marina' ? 'rafa' : 'marina');
      }
      for (let index = 0; index < candidates.length; index += 1) {
        const likerId = userIds.get(candidates[index]);
        if (!likerId) continue;
        const created = new Date(Date.parse(timestampDaysAgo(1, 12, 0)) - index * 3600000);
        await client.query(
          `INSERT INTO public.entry_likes (entry_id, user_id, created_at) VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING`,
          [entry.id, likerId, created.toISOString()]
        );
        stats.entryLikes += 1;
      }
    }

    // Metadados do seed.
    const setMeta = (key, value) =>
      client.query(
        'INSERT INTO public.meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        [key, value]
      );
    await setMeta('social_seeded_at', nowIso());
    await setMeta(
      'social_seed_note',
      'Dados sociais sintéticos de demonstração (usuários, audições, resenhas, listas e curtidas). Não representam pessoas reais.'
    );
    await setMeta('demo_account', canLogin ? 'marina' : 'disabled');

    return { userIds: [...userIds.keys()] };
  });

  if (missingSlugs.size) log(`Aviso: slugs do seed ausentes no catálogo (ignorados): ${[...missingSlugs].sort().join(', ')}`);
  log(
    `Seed social concluído: ${stats.users} usuários · ${stats.entries} audições (${stats.reviews} resenhas) · ${stats.favorites} favoritos · ${stats.want} "quero ouvir" · ${stats.lists} listas (${stats.listItems} itens) · ${stats.follows} follows · ${stats.entryLikes} curtidas em resenhas · ${stats.listLikes} curtidas em listas.`
  );
  return { skipped: false, stats, missingSlugs: [...missingSlugs], loginEnabled: canLogin, authUsers: authUsers.map((u) => u.authId), ...summary };
}

async function main() {
  const force = process.argv.includes('--force');
  const allowProduction = process.argv.includes('--allow-production');
  try {
    const result = await seedSupabase({ force, allowProduction, log: (msg) => console.log(msg) });
    if (!result.skipped && result.loginEnabled) console.log('Conta demo: marina / senha definida em SULCO_DEMO_PASSWORD (padrão local: sulco1234).');
  } catch (error) {
    if (error instanceof ConfigError) console.error(error.message);
    else console.error('Falha no seed social:', error?.message ?? error);
    process.exitCode = 1;
  } finally {
    await closePool().catch(() => {});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
