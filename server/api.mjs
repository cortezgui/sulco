import { Router, raw } from 'express';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { nowIso, withAnon, withUser, withAdmin, hitRateLimit, clearRateLimit, ROOT, ConfigError } from './db.mjs';
import {
  setAuthCookie,
  clearAuthCookie,
  readAuthSession,
  requireAuth,
  isDemoDisabled,
  safeNextPath,
  siteUrl,
  getAuthProvider,
  AuthServiceError,
} from './auth.mjs';
import {
  AVATAR_COLORS,
  addActivity,
  getAlbumDetail,
  getAlbumRowById,
  getAlbumRowBySlug,
  getAlbumSummary,
  getAlbumSummaryById,
  getCatalogRows,
  getEntriesForAlbum,
  getEntry,
  getFeedItems,
  getListSummary,
  getUserCard,
  parseJson,
  publicUser,
} from './helpers.mjs';
import { RESERVED_USERNAMES, WEAK_PASSWORDS } from './constants.mjs';
import { validateAvatar, AVATAR_MIME_TYPES, AVATAR_MAX_BYTES } from './storage.mjs';
import { isValidDate, slugify } from '../scripts/catalog-lib.mjs';

const DUPLICATE_ACCOUNT_MESSAGE = 'Não foi possível criar a conta: nome de usuário ou e-mail já está em uso.';

class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = 'ApiError';
    this.isApiError = true;
    this.status = status;
    this.extra = extra;
  }
}

function apiError(status, message, extra = {}) {
  return new ApiError(status, message, extra);
}

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseUuid(value) {
  const text = String(value ?? '');
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text) ? text : null;
}

function validate(schema, data) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw apiError(422, 'Confira os dados enviados.', {
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return parsed.data;
}

function readJsonBody(req) {
  return req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? req.body : {};
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || 'desconhecido';
}

function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

const ratingSchema = z
  .number()
  .min(0.5, 'A nota mínima é 0,5 estrela.')
  .max(5, 'A nota máxima é 5 estrelas.')
  .refine((v) => Number.isInteger(v * 2), 'Use estrelas inteiras ou meias-estrelas.');

const entryCreateSchema = z.object({
  listenedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use uma data no formato AAAA-MM-DD.'),
  rating: ratingSchema.nullable().optional(),
  review: z.string().max(6000, 'A resenha pode ter até 6.000 caracteres.').nullable().optional(),
  listenedAgain: z.boolean().optional(),
});

const entryUpdateSchema = z.object({
  listenedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use uma data no formato AAAA-MM-DD.').optional(),
  rating: ratingSchema.nullable().optional(),
  review: z.string().max(6000, 'A resenha pode ter até 6.000 caracteres.').nullable().optional(),
  listenedAgain: z.boolean().optional(),
});

const listCreateSchema = z.object({
  title: z.string().trim().min(3, 'O título precisa ter ao menos 3 caracteres.').max(80, 'O título pode ter até 80 caracteres.'),
  description: z.string().trim().max(600, 'A descrição pode ter até 600 caracteres.').optional().default(''),
  isRanked: z.boolean().optional().default(false),
  isPublic: z.boolean().optional().default(true),
});

const listUpdateSchema = z.object({
  title: z.string().trim().min(3).max(80).optional(),
  description: z.string().trim().max(600).optional(),
  isRanked: z.boolean().optional(),
  isPublic: z.boolean().optional(),
});

const strongPasswordSchema = z
  .string()
  .min(10, 'A senha precisa ter ao menos 10 caracteres.')
  .max(72)
  .refine((v) => !WEAK_PASSWORDS.has(v.toLowerCase()), 'Escolha uma senha menos previsível.');

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{3,20}$/, 'Use de 3 a 20 caracteres: letras minúsculas, números ou _ (sem espaços).'),
  displayName: z.string().trim().min(2, 'Informe seu nome (mínimo 2 caracteres).').max(40, 'Nome muito longo.'),
  email: z.string().trim().toLowerCase().email('E-mail inválido.'),
  password: strongPasswordSchema,
});

function normalizeForMatch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

async function withViewer(req, fn) {
  if (req.user?.id) return withUser(req.user.id, (client) => fn(client, req.user));
  return withAnon((client) => fn(client, null));
}

async function fetchProfileById(userId, email) {
  const row = await withAnon(async (client) => {
    const { rows } = await client.query('SELECT * FROM public.users WHERE id = $1', [userId]);
    return rows[0] ?? null;
  });
  return row ? publicUser(row, email !== undefined ? { email } : {}) : null;
}

async function ensureProfileRow(userId, email) {
  let row = await withAnon(async (client) => {
    const { rows } = await client.query('SELECT * FROM public.users WHERE id = $1', [userId]);
    return rows[0] ?? null;
  });
  if (row) return row;
  const idStr = String(userId).replace(/-/g, '');
  const base = String(email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  const candidates = [/^[a-z0-9_]{3,20}$/.test(base) ? base : null, `user_${idStr.slice(0, 8)}`].filter(Boolean);
  for (const username of candidates) {
    try {
      const created = await withAdmin(async (client) => {
        const { rows } = await client.query(
          `INSERT INTO public.users (id, username, display_name, bio, avatar_color)
           VALUES ($1, $2, $3, '', 'coral')
           ON CONFLICT (id) DO NOTHING
           RETURNING *`,
          [userId, username, username]
        );
        return rows[0] ?? null;
      });
      if (created) return created;
    } catch (error) {
      if (String(error?.code) === '23505') continue;
      throw error;
    }
  }
  return null;
}

async function emailForUser(userId) {
  const row = await withAdmin(async (client) => {
    const { rows } = await client.query('SELECT email FROM auth.users WHERE id = $1', [userId]);
    return rows[0] ?? null;
  });
  return row?.email ?? null;
}

async function enforceRateLimit(key, limit, windowSeconds, res, message) {
  const result = await hitRateLimit(key, limit, windowSeconds);
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    throw apiError(429, message);
  }
}

async function computeUserStats(client, userId, year = null) {
  const allRowsRes = await client.query(
    'SELECT * FROM public.diary_entries WHERE user_id = $1 ORDER BY listened_on ASC, id ASC',
    [userId]
  );
  const allRows = allRowsRes.rows;
  const years = [...new Set(allRows.map((r) => String(r.listened_on).slice(0, 4)))].sort().reverse();
  const rows = year ? allRows.filter((r) => String(r.listened_on).startsWith(String(year))) : allRows;
  const entries = [];
  for (const row of rows) {
    const album = await getAlbumSummaryById(client, row.album_id, userId);
    if (album) entries.push({ row, album });
  }
  const uniqueAlbumIds = new Set(entries.map((e) => e.album.id));
  const rated = entries.filter((e) => e.row.rating != null);
  const totalDurationMs = entries.reduce((sum, e) => sum + (e.album.totalDurationMs ?? 0), 0);
  const favCountRes = await client.query('SELECT COUNT(*) AS c FROM public.favorites WHERE user_id = $1', [userId]);
  const wantCountRes = await client.query('SELECT COUNT(*) AS c FROM public.want_to_listen WHERE user_id = $1', [userId]);
  const favoritesCount = Number(favCountRes.rows[0]?.c || 0);
  const wantCount = Number(wantCountRes.rows[0]?.c || 0);

  const artistNames = new Set();
  for (const e of entries) for (const a of e.album.mainArtists) artistNames.add(a.name);

  const genreMap = new Map();
  const artistMap = new Map();
  const albumMap = new Map();
  const decadeMap = new Map();
  const ratingDistribution = [];
  for (let score = 0.5; score <= 5; score += 0.5) ratingDistribution.push({ rating: score, count: 0 });

  for (const { row, album } of entries) {
    if (row.rating != null) {
      const bucket = ratingDistribution.find((b) => b.rating === Number(row.rating));
      if (bucket) bucket.count += 1;
    }
    for (const genre of album.genres) {
      const g = genreMap.get(genre.name) ?? { name: genre.name, slug: genre.slug, count: 0, ratings: [] };
      g.count += 1;
      if (row.rating != null) g.ratings.push(row.rating);
      genreMap.set(genre.name, g);
    }
    for (const artist of album.mainArtists) {
      const a = artistMap.get(artist.name) ?? { name: artist.name, slug: artist.slug, count: 0, albums: new Set(), ratings: [] };
      a.count += 1;
      a.albums.add(album.id);
      if (row.rating != null) a.ratings.push(row.rating);
      artistMap.set(artist.name, a);
    }
    const al = albumMap.get(album.id) ?? { album, count: 0, ratings: [] };
    al.count += 1;
    if (row.rating != null) al.ratings.push(row.rating);
    albumMap.set(album.id, al);
    const decade = album.year ? `${Math.floor(album.year / 10) * 10}s` : 'Sem data';
    decadeMap.set(decade, (decadeMap.get(decade) ?? 0) + 1);
  }

  const avg = (arr) => (arr.length ? Math.round((arr.reduce((s, v) => s + v, 0) / arr.length) * 100) / 100 : null);

  const topGenres = [...genreMap.values()]
    .map((g) => ({ name: g.name, slug: g.slug, count: g.count, avgRating: avg(g.ratings) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 8);
  const topArtists = [...artistMap.values()]
    .map((a) => ({ name: a.name, slug: a.slug, count: a.count, albumCount: a.albums.size, avgRating: avg(a.ratings) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, 8);
  const albumStats = [...albumMap.values()].map((a) => ({
    album: a.album,
    count: a.count,
    avgRating: avg(a.ratings),
  }));
  const topAlbums = [...albumStats].sort((a, b) => b.count - a.count || (b.avgRating ?? 0) - (a.avgRating ?? 0)).slice(0, 5);
  const bestRated =
    [...albumStats]
      .filter((a) => a.avgRating != null)
      .sort((a, b) => b.avgRating - a.avgRating || b.count - a.count || a.album.title.localeCompare(b.album.title))[0] ?? null;

  const monthly = [];
  if (year) {
    for (let m = 1; m <= 12; m += 1) {
      const key = `${year}-${String(m).padStart(2, '0')}`;
      const monthEntries = entries.filter((e) => String(e.row.listened_on).startsWith(key));
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' })
        .format(new Date(Date.UTC(Number(year), m - 1, 1)))
        .replace('.', '');
      monthly.push({
        key,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        fullLabel: `${label.charAt(0).toUpperCase() + label.slice(1)} ${year}`,
        count: monthEntries.length,
        avgRating: avg(monthEntries.filter((e) => e.row.rating != null).map((e) => e.row.rating)),
      });
    }
  } else {
    const now = new Date();
    for (let i = 11; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      const monthEntries = entries.filter((e) => String(e.row.listened_on).startsWith(key));
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }).format(d).replace('.', '');
      monthly.push({
        key,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        shortYear: String(d.getUTCFullYear()).slice(2),
        fullLabel: `${label.charAt(0).toUpperCase() + label.slice(1)} ${d.getUTCFullYear()}`,
        count: monthEntries.length,
        avgRating: avg(monthEntries.filter((e) => e.row.rating != null).map((e) => e.row.rating)),
      });
    }
  }

  const decades = [...decadeMap.entries()].map(([decade, count]) => ({ decade, count })).sort((a, b) => a.decade.localeCompare(b.decade));

  const followersRes = await client.query('SELECT COUNT(*) AS c FROM public.follows WHERE following_id = $1', [userId]);
  const followingRes = await client.query('SELECT COUNT(*) AS c FROM public.follows WHERE follower_id = $1', [userId]);
  const followersCount = Number(followersRes.rows[0]?.c || 0);
  const followingCount = Number(followingRes.rows[0]?.c || 0);

  return {
    scope: year ? String(year) : 'all',
    years,
    totals: {
      listens: entries.length,
      uniqueAlbums: uniqueAlbumIds.size,
      uniqueArtists: artistNames.size,
      uniqueGenres: genreMap.size,
      hours: Math.round((totalDurationMs / 3600000) * 10) / 10,
      avgRating: avg(rated.map((e) => e.row.rating)),
      ratingsCount: rated.length,
      reviewsCount: entries.filter((e) => e.row.review && e.row.review.trim()).length,
      favoritesCount,
      wantCount,
      followersCount,
      followingCount,
    },
    monthly,
    ratingDistribution,
    topGenres,
    topArtists,
    topAlbums,
    decades,
    insights: {
      favoriteGenre: topGenres[0] ?? null,
      favoriteArtist: topArtists[0] ?? null,
      favoriteDecade: [...decades].sort((a, b) => b.count - a.count)[0] ?? null,
      mostListenedAlbum: topAlbums[0] ?? null,
      bestRatedAlbum: bestRated,
    },
  };
}

async function getListAlbumsForUser(client, userId, viewerId, { includePrivate = false } = {}) {
  const { rows } = includePrivate
    ? await client.query('SELECT * FROM public.lists WHERE user_id = $1 ORDER BY updated_at DESC', [userId])
    : await client.query('SELECT * FROM public.lists WHERE user_id = $1 AND is_public = true ORDER BY updated_at DESC', [userId]);
  const out = [];
  for (const row of rows) {
    const summary = await getListSummary(client, row, viewerId);
    if (summary) out.push(summary);
  }
  return out;
}

async function renumberList(client, listId) {
  await client.query(
    `WITH ordered AS (
       SELECT id, ROW_NUMBER() OVER (ORDER BY position ASC, id ASC) AS rn
       FROM public.list_items WHERE list_id = $1
     )
     UPDATE public.list_items li SET position = ordered.rn
     FROM ordered WHERE li.id = ordered.id`,
    [listId]
  );
}

async function findListForViewer(client, req, { requireOwner = false } = {}) {
  const id = parseId(req.params.id);
  const row = id ? (await client.query('SELECT * FROM public.lists WHERE id = $1', [id])).rows[0] : null;
  if (!row) throw apiError(404, 'Lista não encontrada.');
  const viewerId = req.user?.id ?? null;
  const isOwner = viewerId != null && String(viewerId) === String(row.user_id);
  if (!row.is_public && !isOwner) throw apiError(404, 'Lista não encontrada.');
  if (requireOwner && !isOwner) throw apiError(403, 'Apenas quem criou a lista pode alterá-la.');
  return row;
}

export function createApiRouter() {
  const api = Router();

  // ───────────────────────────── AUTH ─────────────────────────────
  api.post(
    '/auth/register',
    asyncRoute(async (req, res) => {
      await enforceRateLimit(
        `register:${clientIp(req)}`,
        5,
        3600,
        res,
        'Muitas contas criadas a partir desta rede. Tente novamente mais tarde.'
      );
      const data = validate(registerSchema, readJsonBody(req));
      if (RESERVED_USERNAMES.has(data.username)) throw apiError(422, 'Este nome de usuário está reservado.');
      const exists = await withAdmin(async (client) => {
        const { rows } = await client.query('SELECT 1 FROM public.users WHERE lower(username) = lower($1)', [data.username]);
        return rows.length > 0;
      });
      if (exists) throw apiError(409, DUPLICATE_ACCOUNT_MESSAGE);

      const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
      const provider = getAuthProvider();
      let created;
      try {
        created = await provider.signUp({
          email: data.email,
          password: data.password,
          metadata: { username: data.username, display_name: data.displayName, avatar_color: color },
          emailRedirectTo: `${siteUrl(req)}/api/auth/confirm`,
        });
      } catch (error) {
        if (error instanceof AuthServiceError && error.code === 'duplicate_account') {
          throw apiError(409, DUPLICATE_ACCOUNT_MESSAGE);
        }
        throw error;
      }
      if (created.session) setAuthCookie(res, created.session);
      const userId = created.user?.id;
      let row = userId ? await ensureProfileRow(userId, data.email) : null;
      if (!row) {
        row = {
          id: userId,
          username: data.username,
          display_name: data.displayName,
          bio: '',
          avatar_color: color,
          avatar_path: null,
          created_at: nowIso(),
        };
      }
      res.status(201).json({
        user: publicUser(row, { email: data.email }),
        needsEmailConfirmation: Boolean(created.needsEmailConfirmation),
      });
    })
  );

  api.post(
    '/auth/login',
    asyncRoute(async (req, res) => {
      const schema = z.object({
        login: z.string().trim().min(1, 'Informe seu e-mail ou nome de usuário.'),
        password: z.string().min(1, 'Informe sua senha.'),
      });
      const data = validate(schema, readJsonBody(req));
      const loginKey = `login:${clientIp(req)}:${data.login.toLowerCase()}`;
      await enforceRateLimit(loginKey, 10, 600, res, 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.');

      const lookup = data.login.replace(/^@/, '').trim();
      const found = await withAdmin(async (client) => {
        const { rows } = await client.query(
          `SELECT au.id, au.email FROM auth.users au WHERE lower(au.email) = lower($1)
           UNION
           SELECT au.id, au.email FROM auth.users au JOIN public.users pu ON pu.id = au.id WHERE lower(pu.username) = lower($2)
           LIMIT 1`,
          [data.login, lookup]
        );
        return rows[0] ?? null;
      });
      if (!found?.email) throw apiError(401, 'E-mail/usuário ou senha incorretos.');

      const provider = getAuthProvider();
      let signedIn;
      try {
        signedIn = await provider.signInWithPassword(found.email, data.password);
      } catch (error) {
        if (error instanceof AuthServiceError) {
          if (error.code === 'email_not_confirmed') throw apiError(403, 'Confirme seu e-mail antes de entrar.');
          if (error.status === 429) throw apiError(429, error.message);
          throw apiError(401, 'E-mail/usuário ou senha incorretos.');
        }
        throw error;
      }
      await clearRateLimit(loginKey);
      setAuthCookie(res, signedIn.session);
      const row = await ensureProfileRow(found.id, found.email);
      res.json({ user: publicUser(row, { email: found.email }) });
    })
  );

  api.post(
    '/auth/demo',
    asyncRoute(async (req, res) => {
      if (isDemoDisabled()) throw apiError(404, 'Conta de demonstração indisponível.');
      const found = await withAdmin(async (client) => {
        const { rows } = await client.query(
          `SELECT au.id, au.email FROM auth.users au
           JOIN public.users pu ON pu.id = au.id
           WHERE pu.username = 'marina' LIMIT 1`
        );
        return rows[0] ?? null;
      });
      if (!found?.email) throw apiError(404, 'Conta de demonstração indisponível.');
      const provider = getAuthProvider();
      let signedIn;
      try {
        signedIn = await provider.signInWithPassword(found.email, process.env.SULCO_DEMO_PASSWORD || 'sulco1234');
      } catch (error) {
        if (error instanceof AuthServiceError) throw apiError(404, 'Conta de demonstração indisponível.');
        throw error;
      }
      setAuthCookie(res, signedIn.session);
      const row = await ensureProfileRow(found.id, found.email);
      res.json({ user: publicUser(row, { email: found.email }), demo: true });
    })
  );

  api.post(
    '/auth/logout',
    asyncRoute(async (req, res) => {
      const session = readAuthSession(req);
      if (session?.accessToken) {
        try {
          await getAuthProvider().signOut(session.accessToken, 'local');
        } catch {
          /* logout local continua mesmo se o provedor estiver indisponível */
        }
      }
      clearAuthCookie(res);
      res.json({ ok: true });
    })
  );

  api.post(
    '/auth/logout-all',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        await getAuthProvider().signOut(req.auth.accessToken, 'global');
      } catch (error) {
        if (!(error instanceof AuthServiceError)) throw error;
        throw apiError(error.status || 502, error.message);
      }
      clearAuthCookie(res);
      res.json({ ok: true });
    })
  );

  // Encerra todas as OUTRAS sessões do usuário logado (a atual é mantida).
  api.delete(
    '/me/sessions',
    requireAuth,
    asyncRoute(async (req, res) => {
      try {
        await getAuthProvider().signOut(req.auth.accessToken, 'others');
      } catch (error) {
        if (!(error instanceof AuthServiceError)) throw error;
        throw apiError(error.status || 502, error.message);
      }
      res.json({ ok: true });
    })
  );

  api.get('/auth/me', (req, res) => {
    const amr = Array.isArray(req.auth?.claims?.amr) ? req.auth.claims.amr : [];
    const recovery =
      Boolean(req.auth?.recovery) || amr.some((entry) => entry?.method === 'recovery');
    res.json({ user: req.user, demoEnabled: !isDemoDisabled(), recovery: Boolean(req.user && recovery) });
  });

  api.post(
    '/auth/forgot-password',
    asyncRoute(async (req, res) => {
      const schema = z.object({ email: z.string().trim().toLowerCase().email('E-mail inválido.') });
      const data = validate(schema, readJsonBody(req));
      await enforceRateLimit(
        `forgot:${clientIp(req)}`,
        5,
        3600,
        res,
        'Muitas solicitações de recuperação. Tente novamente mais tarde.'
      );
      const emailLimit = await hitRateLimit(`forgot:email:${data.email}`, 3, 900);
      if (emailLimit.allowed) {
        try {
          await getAuthProvider().sendRecovery(data.email, `${siteUrl(req)}/api/auth/confirm?next=/redefinir-senha`);
        } catch (error) {
          if (!(error instanceof AuthServiceError)) throw error;
        }
      }
      res.json({
        ok: true,
        message: 'Se existir uma conta com esse e-mail, enviaremos um link para redefinir a senha.',
      });
    })
  );

  api.post(
    '/auth/resend-confirmation',
    asyncRoute(async (req, res) => {
      const schema = z.object({ email: z.string().trim().toLowerCase().email('E-mail inválido.') });
      const data = validate(schema, readJsonBody(req));
      await enforceRateLimit(
        `resend:${clientIp(req)}`,
        5,
        3600,
        res,
        'Muitas solicitações. Tente novamente mais tarde.'
      );
      const emailLimit = await hitRateLimit(`resend:email:${data.email}`, 3, 900);
      if (emailLimit.allowed) {
        try {
          await getAuthProvider().resendSignup(data.email, `${siteUrl(req)}/api/auth/confirm`);
        } catch (error) {
          if (!(error instanceof AuthServiceError)) throw error;
        }
      }
      res.json({
        ok: true,
        message: 'Se existir uma conta não confirmada com esse e-mail, reenviaremos a mensagem de confirmação.',
      });
    })
  );

  api.get(
    '/auth/confirm',
    asyncRoute(async (req, res) => {
      const tokenHash = typeof req.query.token_hash === 'string' ? req.query.token_hash : '';
      const type = typeof req.query.type === 'string' ? req.query.type : '';
      const allowedTypes = new Set(['signup', 'email', 'recovery', 'invite', 'email_change', 'magiclink']);
      if (!tokenHash || !allowedTypes.has(type)) {
        return res.redirect('/confirmar-email?erro=link-invalido');
      }
      const fallbackNext = type === 'recovery' ? '/redefinir-senha' : '/';
      const next = safeNextPath(req.query.next, fallbackNext);
      try {
        const result = await getAuthProvider().verifyOtp({ tokenHash, type });
        setAuthCookie(res, result.session, { recovery: type === 'recovery' });
        return res.redirect(type === 'recovery' ? '/redefinir-senha' : next);
      } catch (error) {
        if (error instanceof ConfigError) throw error;
        const target = type === 'recovery' ? '/esqueci-senha?erro=link-invalido' : '/confirmar-email?erro=link-invalido';
        return res.redirect(target);
      }
    })
  );

  api.post(
    '/auth/change-password',
    requireAuth,
    asyncRoute(async (req, res) => {
      const schema = z.object({
        currentPassword: z.string().min(1, 'Informe sua senha atual.'),
        newPassword: strongPasswordSchema,
      });
      const data = validate(schema, readJsonBody(req));
      await enforceRateLimit(
        `change-password:${req.user.id}`,
        10,
        3600,
        res,
        'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.'
      );
      const email = req.auth.email || (await emailForUser(req.user.id));
      if (!email) throw apiError(400, 'Não foi possível confirmar seu e-mail.');
      const provider = getAuthProvider();
      try {
        await provider.signInWithPassword(email, data.currentPassword);
      } catch (error) {
        if (error instanceof AuthServiceError) throw apiError(401, 'Senha atual incorreta.');
        throw error;
      }
      await provider.updatePassword(req.user.id, data.newPassword);
      try {
        await provider.signOut(req.auth.accessToken, 'others');
      } catch {
        /* revogação de outras sessões é best-effort */
      }
      res.json({ ok: true });
    })
  );

  api.post(
    '/auth/reset-password',
    requireAuth,
    asyncRoute(async (req, res) => {
      const schema = z.object({ password: strongPasswordSchema });
      const data = validate(schema, readJsonBody(req));
      const claims = req.auth.claims ?? {};
      const amr = Array.isArray(claims.amr) ? claims.amr : [];
      const isRecovery = Boolean(req.auth.recovery) || amr.some((entry) => entry?.method === 'recovery');
      if (!isRecovery) throw apiError(403, 'Sessão de redefinição inválida. Solicite um novo link.');
      const provider = getAuthProvider();
      await provider.updatePassword(req.user.id, data.password);
      try {
        await provider.signOut(req.auth.accessToken, 'others');
      } catch {
        /* best-effort */
      }
      // Remove a marcação de recuperação do cookie mantendo a sessão atual.
      setAuthCookie(res, {
        access_token: req.auth.accessToken,
        refresh_token: req.auth.refreshToken,
        expires_at: req.auth.expiresAt,
      });
      res.json({ ok: true });
    })
  );

  api.patch(
    '/me',
    requireAuth,
    asyncRoute(async (req, res) => {
      const schema = z.object({
        displayName: z.string().trim().min(2, 'Nome muito curto.').max(40, 'Nome muito longo.').optional(),
        bio: z.string().trim().max(240, 'A bio pode ter até 240 caracteres.').optional(),
        avatarColor: z.enum(AVATAR_COLORS).optional(),
      });
      const data = validate(schema, readJsonBody(req));
      const row = await withUser(req.user.id, async (client) => {
        const { rows } = await client.query(
          `UPDATE public.users
           SET display_name = COALESCE($1, display_name),
               bio = COALESCE($2, bio),
               avatar_color = COALESCE($3, avatar_color),
               updated_at = now()
           WHERE id = $4
           RETURNING *`,
          [data.displayName ?? null, data.bio ?? null, data.avatarColor ?? null, req.user.id]
        );
        return rows[0];
      });
      res.json({ user: publicUser(row, { email: req.user.email }) });
    })
  );

  api.post(
    '/me/avatar',
    requireAuth,
    raw({ type: Object.keys(AVATAR_MIME_TYPES), limit: AVATAR_MAX_BYTES }),
    asyncRoute(async (req, res) => {
      const checked = validateAvatar(req.body, req.headers['content-type']);
      if (!checked.ok) throw apiError(checked.status, checked.error);
      const provider = getAuthProvider();
      const oldPath = await withUser(req.user.id, async (client) => {
        const { rows } = await client.query('SELECT avatar_path FROM public.users WHERE id = $1', [req.user.id]);
        return rows[0]?.avatar_path ?? null;
      });
      const objectPath = `${req.user.id}/avatar-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${checked.ext}`;
      await provider.uploadAvatar(req.auth.accessToken, objectPath, req.body, checked.mime);
      const row = await withUser(req.user.id, async (client) => {
        const { rows } = await client.query(
          'UPDATE public.users SET avatar_path = $1, updated_at = now() WHERE id = $2 RETURNING *',
          [objectPath, req.user.id]
        );
        return rows[0];
      });
      if (oldPath && oldPath !== objectPath) await provider.deleteAvatar(req.auth.accessToken, oldPath);
      res.json({ user: publicUser(row, { email: req.user.email }) });
    })
  );

  api.delete(
    '/me/avatar',
    requireAuth,
    asyncRoute(async (req, res) => {
      const provider = getAuthProvider();
      const oldPath = await withUser(req.user.id, async (client) => {
        const { rows } = await client.query('SELECT avatar_path FROM public.users WHERE id = $1', [req.user.id]);
        return rows[0]?.avatar_path ?? null;
      });
      const row = await withUser(req.user.id, async (client) => {
        const { rows } = await client.query(
          'UPDATE public.users SET avatar_path = NULL, updated_at = now() WHERE id = $1 RETURNING *',
          [req.user.id]
        );
        return rows[0];
      });
      if (oldPath) await provider.deleteAvatar(req.auth.accessToken, oldPath);
      res.json({ user: publicUser(row, { email: req.user.email }) });
    })
  );

  // ───────────────────────────── CATÁLOGO ─────────────────────────────
  api.get(
    '/albums',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const all = await withViewer(req, async (client) => {
        const rows = await getCatalogRows(client);
        const out = [];
        for (const row of rows) out.push(await getAlbumSummary(client, row, viewerId));
        return out;
      });
      const facets = { genres: [], decades: [] };
      const genreCount = new Map();
      const decadeCount = new Map();
      for (const album of all) {
        for (const genre of album.genres) {
          const current = genreCount.get(genre.slug) ?? { slug: genre.slug, name: genre.name, count: 0 };
          current.count += 1;
          genreCount.set(genre.slug, current);
        }
        if (album.year) {
          const decade = `${Math.floor(album.year / 10) * 10}`;
          decadeCount.set(decade, (decadeCount.get(decade) ?? 0) + 1);
        }
      }
      facets.genres = [...genreCount.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      facets.decades = [...decadeCount.entries()]
        .map(([decade, count]) => ({ decade, count }))
        .sort((a, b) => Number(b.decade) - Number(a.decade));

      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const genre = typeof req.query.genre === 'string' ? req.query.genre.trim() : '';
      const decade = typeof req.query.decade === 'string' ? req.query.decade.trim() : '';
      const artist = typeof req.query.artist === 'string' ? req.query.artist.trim() : '';
      const sort = typeof req.query.sort === 'string' ? req.query.sort : 'popular';
      const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      let items = all;
      if (q) {
        const tokens = normalizeForMatch(q).split(/\s+/).filter(Boolean);
        items = items.filter((album) => {
          const haystack = normalizeForMatch(
            [album.title, album.originalTitle, ...album.artists, ...album.featuredArtists, ...album.genres.map((g) => g.name), album.label, album.year]
              .filter(Boolean)
              .join(' ')
          );
          return tokens.every((token) => haystack.includes(token));
        });
      }
      if (genre) items = items.filter((album) => album.genres.some((g) => g.slug === genre));
      if (decade) items = items.filter((album) => album.year && `${Math.floor(album.year / 10) * 10}` === decade);
      if (artist) items = items.filter((album) => album.mainArtists.some((a) => a.slug === artist));

      const popularity = (album) =>
        album.ratingsCount * 3 + album.reviewsCount * 4 + album.favoritesCount * 2 + album.listensCount * 0.2 + (album.editorialPick ? 1 : 0);
      const sorters = {
        popular: (a, b) => popularity(b) - popularity(a) || (b.avgRating ?? 0) - (a.avgRating ?? 0) || a.title.localeCompare(b.title),
        rating: (a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || b.ratingsCount - a.ratingsCount || a.title.localeCompare(b.title),
        recent: (a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '') || a.title.localeCompare(b.title),
        oldest: (a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999') || a.title.localeCompare(b.title),
        title: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
        listens: (a, b) => b.listensCount - a.listensCount || popularity(b) - popularity(a),
      };
      items = [...items].sort(sorters[sort] ?? sorters.popular);
      const total = items.length;
      res.json({ items: items.slice(offset, offset + limit), total, limit, offset, facets });
    })
  );

  api.get(
    '/albums/:slug',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const album = await withViewer(req, async (client) => {
        const row = await getAlbumRowBySlug(client, req.params.slug);
        if (!row) throw apiError(404, 'Álbum não encontrado.');
        return getAlbumDetail(client, row, viewerId);
      });
      res.json({ album });
    })
  );

  api.get(
    '/artists/:slug',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const payload = await withViewer(req, async (client) => {
        const artistRes = await client.query('SELECT * FROM public.artists WHERE slug = $1', [req.params.slug]);
        const artist = artistRes.rows[0];
        if (!artist) throw apiError(404, 'Artista não encontrado.');
        const rows = await getCatalogRows(client);
        const all = [];
        for (const row of rows) all.push(await getAlbumSummary(client, row, viewerId));
        const albums = all.filter(
          (album) =>
            album.mainArtists.some((a) => a.slug === artist.slug) ||
            album.featuredArtists.some((name) => slugify(name) === artist.slug)
        );
        if (albums.length === 0) throw apiError(404, 'Artista ainda não possui álbuns no catálogo.');
        const rated = albums.filter((a) => a.avgRating != null);
        const genreCount = new Map();
        for (const album of albums) for (const g of album.genres) genreCount.set(g.name, (genreCount.get(g.name) ?? 0) + 1);
        const related = new Map();
        for (const album of albums) {
          for (const a of album.mainArtists) {
            if (a.slug === artist.slug) continue;
            const cur = related.get(a.slug) ?? { name: a.name, slug: a.slug, count: 0 };
            cur.count += 1;
            related.set(a.slug, cur);
          }
        }
        const sortedAlbums = [...albums].sort(
          (a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')
        );
        return {
          artist: { id: artist.id, name: artist.name, slug: artist.slug },
          albums: sortedAlbums,
          stats: {
            albumCount: albums.length,
            avgRating: rated.length
              ? Math.round((rated.reduce((s, a) => s + a.avgRating, 0) / rated.length) * 100) / 100
              : null,
            firstYear: albums.reduce((min, a) => (a.year && (!min || a.year < min) ? a.year : min), null),
            genres: [...genreCount.entries()]
              .map(([name, count]) => ({ name, count }))
              .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
          },
          related: [...related.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        };
      });
      res.json(payload);
    })
  );

  api.get(
    '/search',
    asyncRoute(async (req, res) => {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) return res.json({ q, albums: [], artists: [], users: [], lists: [] });
      const viewerId = req.user?.id ?? null;
      const tokens = normalizeForMatch(q).split(/\s+/).filter(Boolean);
      const payload = await withViewer(req, async (client) => {
        const rows = await getCatalogRows(client);
        const all = [];
        for (const row of rows) all.push(await getAlbumSummary(client, row, viewerId));

        const scoredAlbums = all
          .map((album) => {
            const title = normalizeForMatch(album.title);
            const artists = normalizeForMatch(album.artists.join(' '));
            const haystack = `${title} ${artists} ${normalizeForMatch(album.genres.map((g) => g.name).join(' '))} ${album.year ?? ''}`;
            if (!tokens.every((t) => haystack.includes(t))) return null;
            const score =
              (title.startsWith(tokens[0]) ? 30 : title.includes(tokens[0]) ? 18 : 0) +
              (artists.includes(tokens[0]) ? 12 : 0) +
              (album.avgRating ?? 0);
            return { album, score };
          })
          .filter(Boolean)
          .sort((a, b) => b.score - a.score)
          .slice(0, 8)
          .map((x) => x.album);

        const artistRes = await client.query(
          `SELECT ar.id, ar.name, ar.slug, COUNT(aa.album_id) AS album_count
           FROM public.artists ar JOIN public.album_artists aa ON aa.artist_id = ar.id AND aa.role = 'main'
           GROUP BY ar.id`
        );
        const artists = artistRes.rows
          .filter((a) => tokens.every((t) => normalizeForMatch(a.name).includes(t)))
          .map((a) => {
            const albums = all.filter((al) => al.mainArtists.some((m) => m.slug === a.slug));
            return {
              name: a.name,
              slug: a.slug,
              albumCount: albums.length,
              avgRating: albums.length
                ? Math.round((albums.reduce((s, al) => s + (al.avgRating ?? 0), 0) / albums.length) * 100) / 100
                : null,
              coverUrl: albums[0]?.coverUrl ?? null,
            };
          })
          .sort((a, b) => b.albumCount - a.albumCount || a.name.localeCompare(b.name))
          .slice(0, 6);

        const userRes = await client.query('SELECT * FROM public.users ORDER BY created_at ASC, username ASC');
        const users = [];
        for (const u of userRes.rows) {
          if (tokens.every((t) => normalizeForMatch(`${u.username} ${u.display_name}`).includes(t))) {
            users.push(await getUserCard(client, u, viewerId));
            if (users.length >= 6) break;
          }
        }

        const listRes = await client.query('SELECT * FROM public.lists WHERE is_public = true ORDER BY updated_at DESC');
        const listCandidates = [];
        for (const row of listRes.rows) {
          const summary = await getListSummary(client, row, viewerId, { includeItems: false });
          if (!summary) continue;
          const haystack = `${row.title} ${row.description ?? ''} ${summary.owner?.displayName ?? ''} ${summary.owner?.username ?? ''}`;
          if (tokens.every((t) => normalizeForMatch(haystack).includes(t))) listCandidates.push(row);
        }
        const lists = [];
        for (const row of listCandidates.slice(0, 6)) {
          const summary = await getListSummary(client, row, viewerId);
          if (summary) lists.push(summary);
        }

        return { q, albums: scoredAlbums, artists, users, lists };
      });
      res.json(payload);
    })
  );

  api.get(
    '/landing',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const payload = await withViewer(req, async (client) => {
        const rows = await getCatalogRows(client);
        const all = [];
        for (const row of rows) all.push(await getAlbumSummary(client, row, viewerId));
        const picks = [...all].sort(
          (a, b) => Number(b.editorialPick) - Number(a.editorialPick) || b.ratingsCount - a.ratingsCount
        );
        const countsRes = await client.query(
          `SELECT
             (SELECT COUNT(*) FROM public.albums) AS albums,
             (SELECT COUNT(*) FROM public.diary_entries) AS listens,
             (SELECT COUNT(*) FROM public.diary_entries WHERE review IS NOT NULL AND BTRIM(review) <> '') AS reviews,
             (SELECT COUNT(*) FROM public.users) AS members,
             (SELECT COUNT(*) FROM public.lists WHERE is_public = true) AS lists,
             (SELECT COUNT(*) FROM public.diary_entries WHERE rating IS NOT NULL) AS ratings`
        );
        const counts = countsRes.rows[0] ?? {};
        const reviewRes = await client.query(
          `SELECT de.id FROM public.diary_entries de
           WHERE de.review IS NOT NULL AND BTRIM(de.review) <> ''
           ORDER BY ((SELECT COUNT(*) FROM public.entry_likes el WHERE el.entry_id = de.id) * 2
             - (CURRENT_DATE - de.listened_on) * 0.01) DESC
           LIMIT 4`
        );
        const showcaseReviews = [];
        for (const r of reviewRes.rows) {
          const entry = await getEntry(client, r.id, viewerId);
          if (entry) showcaseReviews.push(entry);
        }

        const listRes = await client.query('SELECT * FROM public.lists WHERE is_public = true');
        const popularLists = [];
        for (const row of listRes.rows) {
          const summary = await getListSummary(client, row, viewerId);
          if (summary) popularLists.push(summary);
        }
        popularLists.sort((x, y) => y.likesCount * 3 + y.albumCount - (x.likesCount * 3 + x.albumCount));

        const peopleRes = await client.query('SELECT * FROM public.users ORDER BY created_at ASC, username ASC');
        const people = [];
        for (const u of peopleRes.rows) {
          const card = await getUserCard(client, u, viewerId);
          if (card) people.push(card);
        }
        people.sort((a, b) => b.followersCount - a.followersCount || b.listenCount - a.listenCount);

        const genreMap = new Map();
        for (const a of all) {
          for (const g of a.genres) {
            const current = genreMap.get(g.slug) ?? { ...g, count: 0 };
            current.count += 1;
            genreMap.set(g.slug, current);
          }
        }

        return {
          stats: {
            albums: Number(counts.albums || 0),
            listens: Number(counts.listens || 0),
            reviews: Number(counts.reviews || 0),
            members: Number(counts.members || 0),
            lists: Number(counts.lists || 0),
            ratings: Number(counts.ratings || 0),
          },
          featured: picks.slice(0, 6),
          editorialSpotlight: picks.slice(0, 3),
          showcaseReviews,
          popularLists: popularLists.slice(0, 3),
          people: people.slice(0, 6),
          genres: [...genreMap.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
        };
      });
      res.json(payload);
    })
  );

  api.get(
    '/catalog/transparency',
    asyncRoute(async (_req, res) => {
      let report = null;
      try {
        report = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog-report.json'), 'utf-8'));
      } catch {
        report = null;
      }
      const payload = await withAnon(async (client) => {
        const albumsRes = await client.query('SELECT * FROM public.albums ORDER BY title ASC');
        const albums = albumsRes.rows;
        const fieldMap = {
          release_date: 'release_date',
          cover_url: 'cover_url',
          label: 'label',
          country: 'country',
          spotify_url: 'spotify_url',
          musicbrainz_release_id: 'musicbrainz_release_id',
          deezer_id: 'deezer_id',
          itunes_id: 'itunes_id',
          catalog_number: 'catalog_number',
        };
        const coverage = Object.entries(fieldMap).map(([key, column]) => ({
          field: key,
          present: albums.filter((a) => a[column] != null && a[column] !== '').length,
          missing: albums.filter((a) => a[column] == null || a[column] === '').map((a) => a.slug),
        }));
        const missingRes = await client.query(
          `SELECT a.slug FROM public.albums a
           WHERE COALESCE(a.track_count, 0) <> (SELECT COUNT(*) FROM public.tracks t WHERE t.album_id = a.id)`
        );
        const missingTracklists = missingRes.rows.map((r) => r.slug);
        const genreRes = await client.query(
          `SELECT COUNT(*) AS c FROM public.albums a
           WHERE NOT EXISTS (SELECT 1 FROM public.album_genres ag WHERE ag.album_id = a.id)`
        );
        const genreCoverage = Number(genreRes.rows[0]?.c || 0);
        const trackRes = await client.query('SELECT COUNT(*) AS c FROM public.tracks');
        return {
          generatedAt: report?.generated_at ?? null,
          importVerifiedAt: albums.map((a) => a.verified_at).filter(Boolean).sort().at(-1) ?? null,
          totalAlbums: albums.length,
          totalTracks: Number(trackRes.rows[0]?.c || 0),
          coverage,
          duplicatePairs: report?.duplicates ?? [],
          validationErrors: report?.validation_errors ?? [],
          missingTracklists,
          albumsWithoutGenre: genreCoverage,
          sources: [
            { name: 'Deezer API', url: 'https://developers.deezer.com/api', purpose: 'Capa, tracklist, duração das faixas, gênero e selo da edição digital.' },
            { name: 'Apple iTunes Search / Lookup API', url: 'https://performance-partners.apple.com/search-api', purpose: 'Checagem cruzada de título, artistas, contagem de faixas, gênero e data de lançamento (catálogo US).' },
            { name: 'MusicBrainz Web Service', url: 'https://musicbrainz.org/doc/MusicBrainz_API', purpose: 'Release group, release original, data, país, selo, gêneros/tags e identificadores estáveis.' },
            { name: 'Spotify', url: 'https://open.spotify.com/', purpose: 'Página pública indicada no briefing; usada para análise de produto e conferência pontual via oEmbed. Sem API autenticada, os IDs de álbum não foram preenchidos em massa.' },
          ],
          knownLimitations: [
            'O briefing fornece apenas a página inicial do Spotify. Não havia playlist, coleção ou álbum específico; a curadoria foi definida a partir do catálogo público e de fontes cruzadas, sem alegar análise de uma seleção do Spotify.',
            'Não há credenciais da Spotify Web API no ambiente. Por isso spotify_url/spotify_id ficam nulos quando não foi possível confirmar um link oficial; nenhum ID foi adivinhado.',
            'O MusicBrainz apresentou respostas intermitentes HTTP 503 durante a coleta; cada registro bem-sucedido foi mantido com o ID retornado e os campos não confirmados permanecem nulos.',
            'A API do iTunes foi consultada na loja dos EUA; datas e gêneros podem variar por região.',
            'A tracklist catalogada é a da edição digital da Deezer indicada em cada álbum. Quando a edição corrente difere do lançamento original (faixas bônus ou remaster), isso é registrado em data_quality.',
            'As capas são referenciadas por URL do CDN da Deezer, sem redistribuição de arquivos de áudio. Direitos permanecem de seus titulares.',
            'Usuários, avaliações, resenhas, audições e listas presentes na demonstração são dados sintéticos de seed, não opiniões de pessoas reais nem métricas oficiais.',
          ],
          methodology: [
            '1. Curadoria manual de slugs e correspondência título + artista.',
            '2. Coleta Deezer (faixas, capa, selo da edição) e iTunes (data, gênero, contagem).',
            '3. Coleta MusicBrainz (release group original, release, país, selo, gêneros e tags).',
            '4. Validação de tipos, URLs, datas, ordem e totais das faixas; detecção de duplicatas.',
            '5. Importação transacional para PostgreSQL (Supabase), separada dos dados gerados pelos usuários.',
          ],
          dataFiles: ['data/albums.json', 'data/catalog-report.json', 'docs/RELATORIO_CATALOGO.md'],
        };
      });
      res.json(payload);
    })
  );

  // ───────────────────────────── DIÁRIO E RESENHAS ─────────────────────────────
  api.post(
    '/albums/:id/entries',
    requireAuth,
    asyncRoute(async (req, res) => {
      const albumId = parseId(req.params.id);
      if (!albumId) throw apiError(400, 'ID de álbum inválido.');
      const data = validate(entryCreateSchema, readJsonBody(req));
      if (!isValidDate(data.listenedOn) || data.listenedOn > todayIso()) {
        throw apiError(422, 'A data da audição não pode estar no futuro.');
      }
      const review = data.review?.trim() ? data.review.trim() : null;
      const rating = data.rating ?? null;
      if (rating == null && !review) throw apiError(422, 'Dê uma nota ou escreva uma resenha para registrar a audição.');
      const now = nowIso();
      const entry = await withUser(req.user.id, async (client) => {
        const album = await getAlbumRowById(client, albumId);
        if (!album) throw apiError(404, 'Álbum não encontrado.');
        const inserted = await client.query(
          `INSERT INTO public.diary_entries (user_id, album_id, listened_on, rating, review, listened_again, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          [req.user.id, albumId, data.listenedOn, rating, review, Boolean(data.listenedAgain), now, now]
        );
        const entryId = inserted.rows[0].id;
        await addActivity(client, { userId: req.user.id, type: review ? 'reviewed' : 'logged', albumId, entryId, createdAt: now });
        return getEntry(client, entryId, req.user.id);
      });
      res.status(201).json({ entry });
    })
  );

  api.patch(
    '/entries/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const id = parseId(req.params.id);
      const data = validate(entryUpdateSchema, readJsonBody(req));
      const entry = await withUser(req.user.id, async (client) => {
        const rowRes = await client.query('SELECT * FROM public.diary_entries WHERE id = $1', [id]);
        const row = id ? rowRes.rows[0] : null;
        if (!row) throw apiError(404, 'Registro não encontrado.');
        if (String(row.user_id) !== String(req.user.id)) throw apiError(403, 'Você só pode editar seus próprios registros.');
        const listenedOn = data.listenedOn ?? row.listened_on;
        if (!isValidDate(listenedOn) || listenedOn > todayIso()) throw apiError(422, 'A data da audição não pode estar no futuro.');
        const rating = data.rating !== undefined ? data.rating : row.rating;
        const rawReview = data.review !== undefined ? data.review : row.review;
        const review = rawReview && rawReview.trim() ? rawReview.trim() : null;
        if (rating == null && !review) throw apiError(422, 'Mantenha ao menos uma nota ou uma resenha.');
        const listenedAgain = data.listenedAgain !== undefined ? Boolean(data.listenedAgain) : Boolean(row.listened_again);
        const now = nowIso();
        await client.query(
          `UPDATE public.diary_entries SET listened_on = $1, rating = $2, review = $3, listened_again = $4, updated_at = $5 WHERE id = $6`,
          [listenedOn, rating, review, listenedAgain, now, id]
        );
        const type = review ? 'reviewed' : 'logged';
        await client.query("UPDATE public.activities SET type = $1 WHERE entry_id = $2 AND type IN ('logged', 'reviewed')", [type, id]);
        return getEntry(client, id, req.user.id);
      });
      res.json({ entry });
    })
  );

  api.delete(
    '/entries/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const id = parseId(req.params.id);
      await withUser(req.user.id, async (client) => {
        const row = id ? (await client.query('SELECT * FROM public.diary_entries WHERE id = $1', [id])).rows[0] : null;
        if (!row) throw apiError(404, 'Registro não encontrado.');
        if (String(row.user_id) !== String(req.user.id)) throw apiError(403, 'Você só pode excluir seus próprios registros.');
        await client.query('DELETE FROM public.diary_entries WHERE id = $1', [id]);
      });
      res.json({ ok: true });
    })
  );

  api.post(
    '/entries/:id/like',
    requireAuth,
    asyncRoute(async (req, res) => {
      const id = parseId(req.params.id);
      const result = await withUser(req.user.id, async (client) => {
        const row = id ? (await client.query('SELECT * FROM public.diary_entries WHERE id = $1', [id])).rows[0] : null;
        if (!row) throw apiError(404, 'Registro não encontrado.');
        const existing = await client.query('SELECT 1 FROM public.entry_likes WHERE entry_id = $1 AND user_id = $2', [id, req.user.id]);
        if (existing.rows.length) {
          await client.query('DELETE FROM public.entry_likes WHERE entry_id = $1 AND user_id = $2', [id, req.user.id]);
        } else {
          await client.query('INSERT INTO public.entry_likes (entry_id, user_id, created_at) VALUES ($1, $2, $3)', [
            id,
            req.user.id,
            nowIso(),
          ]);
        }
        const countRes = await client.query('SELECT COUNT(*) AS c FROM public.entry_likes WHERE entry_id = $1', [id]);
        return { liked: existing.rows.length === 0, likeCount: Number(countRes.rows[0]?.c || 0) };
      });
      res.json(result);
    })
  );

  api.get(
    '/me/diary',
    requireAuth,
    asyncRoute(async (req, res) => {
      const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : null;
      const payload = await withUser(req.user.id, async (client) => {
        const rowsRes = await client.query(
          'SELECT id, listened_on FROM public.diary_entries WHERE user_id = $1 ORDER BY listened_on DESC, id DESC',
          [req.user.id]
        );
        const rows = rowsRes.rows;
        const years = [...new Set(rows.map((r) => String(r.listened_on).slice(0, 4)))].sort().reverse();
        const filtered = year ? rows.filter((r) => String(r.listened_on).startsWith(year)) : rows;
        const entries = [];
        for (const r of filtered) {
          const entry = await getEntry(client, r.id, req.user.id);
          if (entry) entries.push(entry);
        }
        const uniqueAlbums = new Map();
        for (const entry of entries) if (entry.album) uniqueAlbums.set(entry.album.id, entry.album);
        const rated = entries.filter((e) => e.rating != null);
        const duration = entries.reduce((sum, e) => sum + (e.album?.totalDurationMs ?? 0), 0);
        const genreCount = new Map();
        const artistCount = new Map();
        for (const entry of entries) {
          for (const g of entry.album?.genres ?? []) genreCount.set(g.name, (genreCount.get(g.name) ?? 0) + 1);
          for (const a of entry.album?.mainArtists ?? []) artistCount.set(a.name, (artistCount.get(a.name) ?? 0) + 1);
        }
        const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
        return {
          entries,
          years,
          summary: {
            listens: entries.length,
            uniqueAlbums: uniqueAlbums.size,
            uniqueArtists: new Set(entries.flatMap((e) => (e.album?.mainArtists ?? []).map((a) => a.name))).size,
            hours: Math.round((duration / 3600000) * 10) / 10,
            avgRating: rated.length ? Math.round((rated.reduce((s, e) => s + e.rating, 0) / rated.length) * 100) / 100 : null,
            reviews: entries.filter((e) => e.review).length,
            topGenre: top(genreCount),
            topArtist: top(artistCount),
          },
        };
      });
      res.json(payload);
    })
  );

  api.get(
    '/me/stats',
    requireAuth,
    asyncRoute(async (req, res) => {
      const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : null;
      const stats = await withUser(req.user.id, (client) => computeUserStats(client, req.user.id, year));
      res.json({ stats });
    })
  );

  api.get(
    '/me/feed',
    requireAuth,
    asyncRoute(async (req, res) => {
      const payload = await withUser(req.user.id, async (client) => {
        const feed = await getFeedItems(client, req.user.id, { limit: 30 });
        const usersRes = await client.query('SELECT * FROM public.users WHERE id <> $1', [req.user.id]);
        const suggestions = [];
        for (const u of usersRes.rows) {
          const card = await getUserCard(client, u, req.user.id);
          if (card && !card.isFollowing) suggestions.push(card);
        }
        suggestions.sort((a, b) => b.followersCount - a.followersCount || b.listenCount - a.listenCount);
        return { ...feed, suggestions: suggestions.slice(0, 4) };
      });
      res.json(payload);
    })
  );

  api.get(
    '/me/recommendations',
    requireAuth,
    asyncRoute(async (req, res) => {
      const payload = await withUser(req.user.id, async (client) => {
        const stats = await computeUserStats(client, req.user.id, null);
        const favGenres = new Set(stats.topGenres.slice(0, 3).map((g) => g.slug));
        const seenRes = await client.query('SELECT album_id FROM public.diary_entries WHERE user_id = $1', [req.user.id]);
        const seen = new Set(seenRes.rows.map((r) => r.album_id));
        const favRes = await client.query('SELECT album_id FROM public.favorites WHERE user_id = $1', [req.user.id]);
        const favIds = new Set(favRes.rows.map((r) => r.album_id));
        const rows = await getCatalogRows(client);
        const candidates = [];
        for (const row of rows) {
          const album = await getAlbumSummary(client, row, req.user.id);
          if (!album || seen.has(album.id) || favIds.has(album.id) || album.userState?.want) continue;
          const score =
            album.genres.filter((g) => favGenres.has(g.slug)).length * 30 +
            (album.avgRating ?? 3) * 6 +
            Math.min(album.ratingsCount, 8) * 1.5 +
            (album.editorialPick ? 4 : 0);
          candidates.push({ album, score });
        }
        candidates.sort((a, b) => b.score - a.score);
        return { items: candidates.slice(0, 4).map((x) => x.album), basedOn: stats.topGenres.slice(0, 3) };
      });
      res.json(payload);
    })
  );

  api.get(
    '/me/library',
    requireAuth,
    asyncRoute(async (req, res) => {
      const payload = await withUser(req.user.id, async (client) => {
        const favRes = await client.query('SELECT album_id FROM public.favorites WHERE user_id = $1 ORDER BY created_at DESC', [
          req.user.id,
        ]);
        const favorites = [];
        for (const r of favRes.rows) {
          const album = await getAlbumSummaryById(client, r.album_id, req.user.id);
          if (album) favorites.push(album);
        }
        const wantRes = await client.query('SELECT album_id FROM public.want_to_listen WHERE user_id = $1 ORDER BY created_at DESC', [
          req.user.id,
        ]);
        const want = [];
        for (const r of wantRes.rows) {
          const album = await getAlbumSummaryById(client, r.album_id, req.user.id);
          if (album) want.push(album);
        }
        const listenedRes = await client.query(
          `SELECT album_id, COUNT(*) AS listens, MAX(listened_on) AS last_listened
           FROM public.diary_entries WHERE user_id = $1 GROUP BY album_id ORDER BY last_listened DESC, MAX(id) DESC`,
          [req.user.id]
        );
        const listened = [];
        for (const r of listenedRes.rows) {
          const album = await getAlbumSummaryById(client, r.album_id, req.user.id);
          if (album) listened.push({ ...album, myListens: Number(r.listens), lastListenedOn: r.last_listened });
        }
        return { favorites, want, listened };
      });
      res.json(payload);
    })
  );

  const toggleAlbumLink = (table) =>
    asyncRoute(async (req, res) => {
      const albumId = parseId(req.params.id);
      const result = await withUser(req.user.id, async (client) => {
        const album = albumId ? await getAlbumRowById(client, albumId) : null;
        if (!album) throw apiError(404, 'Álbum não encontrado.');
        const existing = await client.query(`SELECT 1 FROM public.${table} WHERE user_id = $1 AND album_id = $2`, [
          req.user.id,
          albumId,
        ]);
        if (existing.rows.length) {
          await client.query(`DELETE FROM public.${table} WHERE user_id = $1 AND album_id = $2`, [req.user.id, albumId]);
        } else {
          await client.query(`INSERT INTO public.${table} (user_id, album_id, created_at) VALUES ($1, $2, $3)`, [
            req.user.id,
            albumId,
            nowIso(),
          ]);
        }
        const summary = await getAlbumSummaryById(client, albumId, req.user.id);
        return { active: existing.rows.length === 0, userState: summary?.userState ?? null };
      });
      res.json(result);
    });
  api.post('/albums/:id/favorite', requireAuth, toggleAlbumLink('favorites'));
  api.post('/albums/:id/want', requireAuth, toggleAlbumLink('want_to_listen'));

  // ───────────────────────────── LISTAS ─────────────────────────────
  api.get(
    '/lists',
    asyncRoute(async (req, res) => {
      const filter = typeof req.query.filter === 'string' ? req.query.filter : 'popular';
      const viewerId = req.user?.id ?? null;
      const items = await withViewer(req, async (client) => {
        let rows;
        if (filter === 'mine') {
          if (!req.user) throw apiError(401, 'Faça login para ver suas listas.');
          rows = (
            await client.query('SELECT * FROM public.lists WHERE user_id = $1 ORDER BY updated_at DESC', [req.user.id])
          ).rows;
        } else if (filter === 'liked') {
          if (!req.user) throw apiError(401, 'Faça login para ver as listas curtidas.');
          rows = (
            await client.query(
              `SELECT l.* FROM public.lists l JOIN public.list_likes ll ON ll.list_id = l.id
               WHERE ll.user_id = $1 AND (l.is_public = true OR l.user_id = $1)
               ORDER BY ll.created_at DESC`,
              [req.user.id]
            )
          ).rows;
        } else {
          rows = (await client.query('SELECT * FROM public.lists WHERE is_public = true')).rows;
        }
        const summaries = [];
        for (const row of rows) {
          const summary = await getListSummary(client, row, viewerId);
          if (summary) summaries.push(summary);
        }
        if (filter === 'popular') {
          summaries.sort(
            (a, b) =>
              b.likesCount * 3 + b.albumCount - (a.likesCount * 3 + a.albumCount) || b.updatedAt.localeCompare(a.updatedAt)
          );
        } else {
          summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
        return summaries;
      });
      res.json({ items, filter });
    })
  );

  api.post(
    '/lists',
    requireAuth,
    asyncRoute(async (req, res) => {
      const data = validate(listCreateSchema, readJsonBody(req));
      const now = nowIso();
      const list = await withUser(req.user.id, async (client) => {
        const isPublic = Boolean(data.isPublic);
        const inserted = await client.query(
          `INSERT INTO public.lists (user_id, title, description, is_public, is_ranked, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [req.user.id, data.title, data.description || '', isPublic, Boolean(data.isRanked), now, now]
        );
        const listId = inserted.rows[0].id;
        // Lista privada nunca gera atividade pública.
        if (isPublic) await addActivity(client, { userId: req.user.id, type: 'listed', listId, createdAt: now });
        const row = (await client.query('SELECT * FROM public.lists WHERE id = $1', [listId])).rows[0];
        return getListSummary(client, row, req.user.id);
      });
      res.status(201).json({ list });
    })
  );

  api.get(
    '/lists/:id',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const list = await withViewer(req, async (client) => {
        const row = await findListForViewer(client, req);
        return getListSummary(client, row, viewerId);
      });
      res.json({ list });
    })
  );

  api.patch(
    '/lists/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      const data = validate(listUpdateSchema, readJsonBody(req));
      const list = await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req, { requireOwner: true });
        const nextPublic = data.isPublic !== undefined ? Boolean(data.isPublic) : Boolean(row.is_public);
        const now = nowIso();
        await client.query(
          `UPDATE public.lists
           SET title = $1, description = $2, is_public = $3, is_ranked = $4, updated_at = $5
           WHERE id = $6`,
          [
            data.title ?? row.title,
            data.description ?? row.description ?? '',
            nextPublic,
            data.isRanked !== undefined ? Boolean(data.isRanked) : Boolean(row.is_ranked),
            now,
            row.id,
          ]
        );
        if (!row.is_public && nextPublic) {
          await addActivity(client, { userId: req.user.id, type: 'listed', listId: row.id, createdAt: now });
        } else if (row.is_public && !nextPublic) {
          await client.query("DELETE FROM public.activities WHERE list_id = $1 AND type = 'listed'", [row.id]);
        }
        const updated = (await client.query('SELECT * FROM public.lists WHERE id = $1', [row.id])).rows[0];
        return getListSummary(client, updated, req.user.id);
      });
      res.json({ list });
    })
  );

  api.delete(
    '/lists/:id',
    requireAuth,
    asyncRoute(async (req, res) => {
      await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req, { requireOwner: true });
        await client.query('DELETE FROM public.lists WHERE id = $1', [row.id]);
      });
      res.json({ ok: true });
    })
  );

  api.post(
    '/lists/:id/items',
    requireAuth,
    asyncRoute(async (req, res) => {
      const schema = z.object({ albumId: z.number().int().positive(), note: z.string().trim().max(280).nullable().optional() });
      const data = validate(schema, readJsonBody(req));
      const list = await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req, { requireOwner: true });
        const album = await getAlbumRowById(client, data.albumId);
        if (!album) throw apiError(404, 'Álbum não encontrado.');
        const existing = await client.query('SELECT 1 FROM public.list_items WHERE list_id = $1 AND album_id = $2', [
          row.id,
          data.albumId,
        ]);
        if (existing.rows.length) throw apiError(409, 'Este álbum já está na lista.');
        const maxRes = await client.query('SELECT COALESCE(MAX(position), 0) AS m FROM public.list_items WHERE list_id = $1', [
          row.id,
        ]);
        const nextPosition = Number(maxRes.rows[0]?.m || 0) + 1;
        const now = nowIso();
        await client.query('INSERT INTO public.list_items (list_id, album_id, position, note, added_at) VALUES ($1, $2, $3, $4, $5)', [
          row.id,
          data.albumId,
          nextPosition,
          data.note || null,
          now,
        ]);
        await client.query('UPDATE public.lists SET updated_at = $1 WHERE id = $2', [now, row.id]);
        const updated = (await client.query('SELECT * FROM public.lists WHERE id = $1', [row.id])).rows[0];
        return getListSummary(client, updated, req.user.id);
      });
      res.status(201).json({ list });
    })
  );

  api.delete(
    '/lists/:id/items/:albumId',
    requireAuth,
    asyncRoute(async (req, res) => {
      const albumId = parseId(req.params.albumId);
      if (!albumId) throw apiError(400, 'Álbum inválido.');
      const list = await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req, { requireOwner: true });
        await client.query('DELETE FROM public.list_items WHERE list_id = $1 AND album_id = $2', [row.id, albumId]);
        await renumberList(client, row.id);
        await client.query('UPDATE public.lists SET updated_at = $1 WHERE id = $2', [nowIso(), row.id]);
        const updated = (await client.query('SELECT * FROM public.lists WHERE id = $1', [row.id])).rows[0];
        return getListSummary(client, updated, req.user.id);
      });
      res.json({ list });
    })
  );

  api.patch(
    '/lists/:id/order',
    requireAuth,
    asyncRoute(async (req, res) => {
      const schema = z.object({ albumIds: z.array(z.number().int().positive()) });
      const data = validate(schema, readJsonBody(req));
      const list = await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req, { requireOwner: true });
        const currentRes = await client.query('SELECT album_id FROM public.list_items WHERE list_id = $1', [row.id]);
        const current = currentRes.rows.map((r) => r.album_id).sort((a, b) => a - b);
        const next = [...data.albumIds].sort((a, b) => a - b);
        if (current.length !== next.length || current.some((id, i) => id !== next[i])) {
          throw apiError(422, 'A nova ordem precisa conter exatamente os álbuns já presentes na lista.');
        }
        for (let index = 0; index < data.albumIds.length; index += 1) {
          await client.query('UPDATE public.list_items SET position = $1 WHERE list_id = $2 AND album_id = $3', [
            index + 1,
            row.id,
            data.albumIds[index],
          ]);
        }
        await client.query('UPDATE public.lists SET updated_at = $1 WHERE id = $2', [nowIso(), row.id]);
        const updated = (await client.query('SELECT * FROM public.lists WHERE id = $1', [row.id])).rows[0];
        return getListSummary(client, updated, req.user.id);
      });
      res.json({ list });
    })
  );

  api.post(
    '/lists/:id/like',
    requireAuth,
    asyncRoute(async (req, res) => {
      const result = await withUser(req.user.id, async (client) => {
        const row = await findListForViewer(client, req);
        const existing = await client.query('SELECT 1 FROM public.list_likes WHERE list_id = $1 AND user_id = $2', [
          row.id,
          req.user.id,
        ]);
        if (existing.rows.length) {
          await client.query('DELETE FROM public.list_likes WHERE list_id = $1 AND user_id = $2', [row.id, req.user.id]);
        } else {
          await client.query('INSERT INTO public.list_likes (list_id, user_id, created_at) VALUES ($1, $2, $3)', [
            row.id,
            req.user.id,
            nowIso(),
          ]);
        }
        const countRes = await client.query('SELECT COUNT(*) AS c FROM public.list_likes WHERE list_id = $1', [row.id]);
        return { liked: existing.rows.length === 0, likesCount: Number(countRes.rows[0]?.c || 0) };
      });
      res.json(result);
    })
  );

  // ───────────────────────────── SOCIAL ─────────────────────────────
  api.post(
    '/users/:id/follow',
    requireAuth,
    asyncRoute(async (req, res) => {
      const targetId = parseUuid(req.params.id);
      if (!targetId) throw apiError(404, 'Usuário não encontrado.');
      const result = await withUser(req.user.id, async (client) => {
        const targetRes = await client.query('SELECT * FROM public.users WHERE id = $1', [targetId]);
        if (!targetRes.rows[0]) throw apiError(404, 'Usuário não encontrado.');
        if (targetId === req.user.id) throw apiError(422, 'Você não pode seguir a si mesmo.');
        const existing = await client.query('SELECT 1 FROM public.follows WHERE follower_id = $1 AND following_id = $2', [
          req.user.id,
          targetId,
        ]);
        if (existing.rows.length) {
          await client.query('DELETE FROM public.follows WHERE follower_id = $1 AND following_id = $2', [req.user.id, targetId]);
          await client.query("DELETE FROM public.activities WHERE user_id = $1 AND type = 'followed' AND target_user_id = $2", [
            req.user.id,
            targetId,
          ]);
        } else {
          await client.query('INSERT INTO public.follows (follower_id, following_id, created_at) VALUES ($1, $2, $3)', [
            req.user.id,
            targetId,
            nowIso(),
          ]);
          await addActivity(client, { userId: req.user.id, type: 'followed', targetUserId: targetId });
        }
        const countRes = await client.query('SELECT COUNT(*) AS c FROM public.follows WHERE following_id = $1', [targetId]);
        return { following: existing.rows.length === 0, followersCount: Number(countRes.rows[0]?.c || 0) };
      });
      res.json(result);
    })
  );

  async function userByUsername(client, username) {
    const { rows } = await client.query('SELECT * FROM public.users WHERE lower(username) = lower($1)', [username]);
    return rows[0] ?? null;
  }

  async function relationCards(client, userId, direction, viewerId) {
    const { rows } =
      direction === 'followers'
        ? await client.query(
            `SELECT u.* FROM public.follows f JOIN public.users u ON u.id = f.follower_id
             WHERE f.following_id = $1 ORDER BY f.created_at DESC`,
            [userId]
          )
        : await client.query(
            `SELECT u.* FROM public.follows f JOIN public.users u ON u.id = f.following_id
             WHERE f.follower_id = $1 ORDER BY f.created_at DESC`,
            [userId]
          );
    const cards = [];
    for (const u of rows) {
      const card = await getUserCard(client, u, viewerId);
      if (card) cards.push(card);
    }
    return cards;
  }

  api.get(
    '/users/:username',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const payload = await withViewer(req, async (client) => {
        const row = await userByUsername(client, req.params.username);
        if (!row) throw apiError(404, 'Perfil não encontrado.');
        const card = await getUserCard(client, row, viewerId);
        const favRes = await client.query('SELECT album_id FROM public.favorites WHERE user_id = $1 ORDER BY created_at DESC', [
          row.id,
        ]);
        const favorites = [];
        for (const r of favRes.rows) {
          const album = await getAlbumSummaryById(client, r.album_id, viewerId);
          if (album) favorites.push(album);
        }
        const entryRes = await client.query(
          'SELECT id FROM public.diary_entries WHERE user_id = $1 ORDER BY listened_on DESC, id DESC LIMIT 12',
          [row.id]
        );
        const entries = [];
        for (const r of entryRes.rows) {
          const entry = await getEntry(client, r.id, viewerId);
          if (entry) entries.push(entry);
        }
        const reviewRes = await client.query(
          "SELECT id FROM public.diary_entries WHERE user_id = $1 AND review IS NOT NULL AND BTRIM(review) <> '' ORDER BY listened_on DESC, id DESC LIMIT 6",
          [row.id]
        );
        const reviews = [];
        for (const r of reviewRes.rows) {
          const entry = await getEntry(client, r.id, viewerId);
          if (entry) reviews.push(entry);
        }
        const lists = await getListAlbumsForUser(client, row.id, viewerId, { includePrivate: card.isSelf });
        return {
          profile: card,
          favorites,
          entries,
          reviews,
          lists,
          stats: await computeUserStats(client, row.id, null),
          followers: await relationCards(client, row.id, 'followers', viewerId),
          following: await relationCards(client, row.id, 'following', viewerId),
        };
      });
      res.json(payload);
    })
  );

  api.get(
    '/users/:username/followers',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const users = await withViewer(req, async (client) => {
        const row = await userByUsername(client, req.params.username);
        if (!row) throw apiError(404, 'Perfil não encontrado.');
        return relationCards(client, row.id, 'followers', viewerId);
      });
      res.json({ users });
    })
  );

  api.get(
    '/users/:username/following',
    asyncRoute(async (req, res) => {
      const viewerId = req.user?.id ?? null;
      const users = await withViewer(req, async (client) => {
        const row = await userByUsername(client, req.params.username);
        if (!row) throw apiError(404, 'Perfil não encontrado.');
        return relationCards(client, row.id, 'following', viewerId);
      });
      res.json({ users });
    })
  );

  api.get(
    '/community',
    asyncRoute(async (req, res) => {
      const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
      const viewerId = req.user?.id ?? null;
      const users = await withViewer(req, async (client) => {
        let rows;
        if (filter === 'following') {
          if (!req.user) throw apiError(401, 'Faça login para ver quem você segue.');
          rows = (
            await client.query(
              'SELECT u.* FROM public.follows f JOIN public.users u ON u.id = f.following_id WHERE f.follower_id = $1',
              [req.user.id]
            )
          ).rows;
        } else {
          rows = (await client.query('SELECT * FROM public.users')).rows;
        }
        const cards = [];
        for (const u of rows) {
          const card = await getUserCard(client, u, viewerId);
          if (card) cards.push(card);
        }
        cards.sort(
          (a, b) =>
            b.followersCount - a.followersCount ||
            b.listenCount - a.listenCount ||
            a.displayName.localeCompare(b.displayName)
        );
        return cards;
      });
      res.json({ users, total: users.length, filter });
    })
  );

  return api;
}
