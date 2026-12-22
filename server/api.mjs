import { Router } from 'express';
import { z } from 'zod';
import fs from 'node:fs';
import path from 'node:path';
import { nowIso, transaction, ROOT } from './db.mjs';
import {
  hashPassword,
  verifyPassword,
  isLegacyPasswordHash,
  timingEqualizer,
  hashSessionToken,
  createSession,
  setSessionCookie,
  clearSessionCookie,
  destroySession,
  requireAuth,
  publicUser,
} from './auth.mjs';
import {
  AVATAR_COLORS,
  addActivity,
  getAlbumDetail,
  getAlbumRowById,
  getAlbumRowBySlug,
  getAlbumSummary,
  getAlbumSummaryById,
  getAlbumSummaryBySlug,
  getCatalogRows,
  getEntriesForAlbum,
  getEntry,
  getFeedItems,
  getListSummary,
  getUserCard,
  parseJson,
} from './helpers.mjs';
import { isValidDate, slugify } from '../scripts/catalog-lib.mjs';

const RESERVED_USERNAMES = new Set(['admin', 'sulco', 'api', 'login', 'entrar', 'criar-conta', 'u', 'me', 'dados']);

/*
 * Limitação de tentativas em memória (por processo). Suficiente para uma
 * instância/lambda; em ambientes com múltiplas réplicas o limite vale por
 * réplica (limitação registrada em BUGS_AND_SECURITY.md — SEC-004).
 */
const LOGIN_WINDOW_MS = 10 * 60 * 1000; // 10 minutos
const LOGIN_MAX_FAILURES = 10;
const REGISTER_WINDOW_MS = 60 * 60 * 1000; // 1 hora
const REGISTER_MAX_PER_IP = 5;
const RATE_MAP_MAX_KEYS = 10_000;

const loginFailures = new Map(); // chave -> { count, firstAt }
const registerHits = new Map(); // chave -> { count, firstAt }

function pruneRateMap(map, windowMs, now = Date.now()) {
  for (const [key, entry] of map) {
    if (now - entry.firstAt > windowMs) map.delete(key);
  }
  if (map.size > RATE_MAP_MAX_KEYS) map.clear();
}

function rateKey(req, suffix) {
  return `${req.ip ?? 'ip-desconhecido'}|${suffix}`;
}

function loginLimitState(req, login) {
  pruneRateMap(loginFailures, LOGIN_WINDOW_MS);
  const key = rateKey(req, String(login).trim().toLowerCase());
  const entry = loginFailures.get(key);
  if (entry && entry.count >= LOGIN_MAX_FAILURES) {
    const retryAfterMs = LOGIN_WINDOW_MS - (Date.now() - entry.firstAt);
    return { key, blocked: true, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }
  return { key, blocked: false, retryAfterSeconds: 0 };
}

function recordLoginFailure(key) {
  const entry = loginFailures.get(key);
  if (!entry) loginFailures.set(key, { count: 1, firstAt: Date.now() });
  else entry.count += 1;
}

function clearLoginFailures(key) {
  loginFailures.delete(key);
}

function limitRegister(req) {
  pruneRateMap(registerHits, REGISTER_WINDOW_MS);
  const key = rateKey(req, 'register');
  const entry = registerHits.get(key);
  if (entry && entry.count >= REGISTER_MAX_PER_IP) return true;
  registerHits.set(key, { count: (entry?.count ?? 0) + 1, firstAt: entry?.firstAt ?? Date.now() });
  return false;
}

// Senhas triviais bloqueadas no cadastro (comparação em caixa baixa).
const WEAK_PASSWORDS = new Set([
  'sulco1234',
  'password',
  'password1',
  'password12',
  'password123',
  '1234567890',
  '123456789',
  '12345678',
  'qwerty123',
  'qwerty1234',
  'qwertyuiop',
  'senha123',
  'senha1234',
  'senha12345',
  'secreta123',
  'admin1234',
  'admin12345',
  'letmein123',
  'iloveyou1',
  'abcd123456',
  'trocar123',
  'sulco12345',
]);

// Mensagem única para duplicidade de username OU e-mail: não permite
// descobrir quais e-mails possuem cadastro (anti-enumeração).
const DUPLICATE_ACCOUNT_MESSAGE = 'Não foi possível criar a conta: nome de usuário ou e-mail já está em uso.';

function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function fail(res, status, error, extra = {}) {
  return res.status(status).json({ error, ...extra });
}

function validate(schema, data, res) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    fail(res, 422, 'Confira os dados enviados.', {
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
    return null;
  }
  return parsed.data;
}

function readJsonBody(req) {
  return req.body && typeof req.body === 'object' ? req.body : {};
}

function clientUser(row) {
  return publicUser(row);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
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

function normalizeForMatch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function computeUserStats(db, userId, year = null) {
  const allRows = db
    .prepare('SELECT * FROM diary_entries WHERE user_id = ? ORDER BY listened_on ASC, id ASC')
    .all(userId);
  const years = [...new Set(allRows.map((r) => r.listened_on.slice(0, 4)))].sort().reverse();
  const rows = year ? allRows.filter((r) => r.listened_on.startsWith(String(year))) : allRows;
  const entries = rows.map((row) => ({ row, album: getAlbumSummaryById(db, row.album_id, userId) })).filter((e) => e.album);
  const uniqueAlbumIds = new Set(entries.map((e) => e.album.id));
  const rated = entries.filter((e) => e.row.rating != null);
  const totalDurationMs = entries.reduce((sum, e) => sum + (e.album.totalDurationMs ?? 0), 0);
  const favoritesCount = Number(db.prepare('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?').get(userId).c || 0);
  const wantCount = Number(db.prepare('SELECT COUNT(*) AS c FROM want_to_listen WHERE user_id = ?').get(userId).c || 0);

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
  const bestRated = [...albumStats]
    .filter((a) => a.avgRating != null)
    .sort((a, b) => b.avgRating - a.avgRating || b.count - a.count || a.album.title.localeCompare(b.album.title))[0] ?? null;

  // Série mensal: 12 meses do ano selecionado ou os 12 meses mais recentes.
  const monthly = [];
  if (year) {
    for (let m = 1; m <= 12; m += 1) {
      const key = `${year}-${String(m).padStart(2, '0')}`;
      const monthEntries = entries.filter((e) => e.row.listened_on.startsWith(key));
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(year), m - 1, 1))).replace('.', '');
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
      const monthEntries = entries.filter((e) => e.row.listened_on.startsWith(key));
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

  const decades = [...decadeMap.entries()]
    .map(([decade, count]) => ({ decade, count }))
    .sort((a, b) => a.decade.localeCompare(b.decade));

  const followersCount = Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE following_id = ?').get(userId).c || 0);
  const followingCount = Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').get(userId).c || 0);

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

function getListAlbumsForUser(db, userId, viewerId, { includePrivate = false } = {}) {
  const rows = includePrivate
    ? db.prepare('SELECT * FROM lists WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
    : db.prepare('SELECT * FROM lists WHERE user_id = ? AND is_public = 1 ORDER BY updated_at DESC').all(userId);
  return rows.map((row) => getListSummary(db, row, viewerId));
}

function renumberList(db, listId) {
  const items = db.prepare('SELECT id FROM list_items WHERE list_id = ? ORDER BY position ASC, id ASC').all(listId);
  items.forEach((item, index) => {
    db.prepare('UPDATE list_items SET position = ? WHERE id = ?').run(index + 1, item.id);
  });
}

export function createApiRouter(db) {
  const api = Router();

  // ───────────────────────────── AUTH ─────────────────────────────
  api.post('/auth/register', (req, res) => {
    if (limitRegister(req)) {
      res.setHeader('Retry-After', '3600');
      return fail(res, 429, 'Muitas contas criadas a partir desta rede. Tente novamente mais tarde.');
    }
    const schema = z.object({
      username: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9_]{3,20}$/, 'Use de 3 a 20 caracteres: letras minúsculas, números ou _ (sem espaços).'),
      displayName: z.string().trim().min(2, 'Informe seu nome (mínimo 2 caracteres).').max(40, 'Nome muito longo.'),
      email: z.string().trim().toLowerCase().email('E-mail inválido.'),
      password: z
        .string()
        .min(10, 'A senha precisa ter ao menos 10 caracteres.')
        .max(72)
        .refine((v) => !WEAK_PASSWORDS.has(v.toLowerCase()), 'Escolha uma senha menos previsível.'),
    });
    const data = validate(schema, readJsonBody(req), res);
    if (!data) return;
    if (RESERVED_USERNAMES.has(data.username)) return fail(res, 422, 'Este nome de usuário está reservado.');
    const existing = db
      .prepare('SELECT id, username, email FROM users WHERE username = ? OR email = ?')
      .get(data.username, data.email);
    if (existing) {
      return fail(res, 409, DUPLICATE_ACCOUNT_MESSAGE);
    }
    const colors = AVATAR_COLORS;
    const color = colors[Math.floor(Math.random() * colors.length)];
    let userId;
    try {
      const result = db
        .prepare('INSERT INTO users (username, email, display_name, password_hash, bio, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(data.username, data.email, data.displayName, hashPassword(data.password), '', color, nowIso());
      userId = Number(result.lastInsertRowid);
    } catch (error) {
      // Corrida concorrente no UNIQUE: mesma mensagem genérica, nunca um 500.
      const isUniqueViolation =
        String(error?.code ?? '').includes('SQLITE_CONSTRAINT') || String(error?.message ?? '').includes('UNIQUE');
      if (isUniqueViolation) return fail(res, 409, DUPLICATE_ACCOUNT_MESSAGE);
      throw error;
    }
    const session = createSession(db, userId);
    setSessionCookie(res, session.token, session.expiresAt);
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    res.status(201).json({ user: clientUser(row) });
  });

  api.post('/auth/login', (req, res) => {
    const schema = z.object({
      login: z.string().trim().min(1, 'Informe seu e-mail ou nome de usuário.'),
      password: z.string().min(1, 'Informe sua senha.'),
    });
    const data = validate(schema, readJsonBody(req), res);
    if (!data) return;
    const limit = loginLimitState(req, data.login);
    if (limit.blocked) {
      res.setHeader('Retry-After', String(limit.retryAfterSeconds));
      return fail(res, 429, 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.');
    }
    const row = db
      .prepare('SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)')
      .get(data.login, data.login.replace(/^@/, ''));
    if (!row) {
      // Equalização de tempo: mesmo trabalho de hash quando a conta não existe,
      // para não revelar a existência de cadastro pela demora da resposta.
      timingEqualizer(data.password);
      recordLoginFailure(limit.key);
      return fail(res, 401, 'E-mail/usuário ou senha incorretos.');
    }
    if (!verifyPassword(data.password, row.password_hash)) {
      recordLoginFailure(limit.key);
      return fail(res, 401, 'E-mail/usuário ou senha incorretos.');
    }
    // Upgrade transparente: hashes legados (scrypt N=16384) viram o formato atual.
    if (isLegacyPasswordHash(row.password_hash)) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(data.password), row.id);
    }
    clearLoginFailures(limit.key);
    const session = createSession(db, row.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ user: clientUser(row) });
  });

  api.post('/auth/demo', (_req, res) => {
    if (process.env.SULCO_DISABLE_DEMO === 'true') {
      return fail(res, 404, 'Conta de demonstração indisponível.');
    }
    const row = db.prepare("SELECT * FROM users WHERE username = 'marina'").get();
    if (!row) return fail(res, 404, 'Conta de demonstração indisponível. Rode npm run db:reset.');
    const session = createSession(db, row.id);
    setSessionCookie(res, session.token, session.expiresAt);
    res.json({ user: clientUser(row), demo: true });
  });

  api.post('/auth/logout', (req, res) => {
    destroySession(db, req.sessionToken);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Encerra todas as OUTRAS sessões do usuário logado (a atual é mantida).
  api.delete('/me/sessions', requireAuth, (req, res) => {
    const result = db
      .prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?')
      .run(req.user.id, hashSessionToken(req.sessionToken));
    res.json({ revoked: Number(result.changes ?? 0) });
  });

  api.get('/auth/me', (req, res) => {
    res.json({ user: req.user });
  });

  api.patch('/me', requireAuth, (req, res) => {
    const schema = z.object({
      displayName: z.string().trim().min(2, 'Nome muito curto.').max(40, 'Nome muito longo.').optional(),
      bio: z.string().trim().max(240, 'A bio pode ter até 240 caracteres.').optional(),
      avatarColor: z.enum(AVATAR_COLORS).optional(),
    });
    const data = validate(schema, readJsonBody(req), res);
    if (!data) return;
    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    db.prepare('UPDATE users SET display_name = ?, bio = ?, avatar_color = ? WHERE id = ?').run(
      data.displayName ?? current.display_name,
      data.bio ?? current.bio ?? '',
      data.avatarColor ?? current.avatar_color,
      req.user.id
    );
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: clientUser(row) });
  });

  // ───────────────────────────── CATÁLOGO ─────────────────────────────
  api.get('/albums', (req, res) => {
    const all = getCatalogRows(db).map((row) => getAlbumSummary(db, row, req.user?.id ?? null));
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
    facets.decades = [...decadeCount.entries()].map(([decade, count]) => ({ decade, count })).sort((a, b) => Number(b.decade) - Number(a.decade));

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

    const popularity = (album) => album.ratingsCount * 3 + album.reviewsCount * 4 + album.favoritesCount * 2 + album.listensCount * 0.2 + (album.editorialPick ? 1 : 0);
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
  });

  api.get('/albums/:slug', (req, res) => {
    const row = getAlbumRowBySlug(db, req.params.slug);
    if (!row) return fail(res, 404, 'Álbum não encontrado.');
    res.json({ album: getAlbumDetail(db, row, req.user?.id ?? null) });
  });

  api.get('/artists/:slug', (req, res) => {
    const artist = db.prepare('SELECT * FROM artists WHERE slug = ?').get(req.params.slug);
    if (!artist) return fail(res, 404, 'Artista não encontrado.');
    const all = getCatalogRows(db).map((row) => getAlbumSummary(db, row, req.user?.id ?? null));
    const albums = all.filter(
      (album) => album.mainArtists.some((a) => a.slug === artist.slug) || album.featuredArtists.some((name) => slugify(name) === artist.slug)
    );
    if (albums.length === 0) return fail(res, 404, 'Artista ainda não possui álbuns no catálogo.');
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
    const sortedAlbums = [...albums].sort((a, b) => (b.avgRating ?? -1) - (a.avgRating ?? -1) || (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
    res.json({
      artist: { id: artist.id, name: artist.name, slug: artist.slug },
      albums: sortedAlbums,
      stats: {
        albumCount: albums.length,
        avgRating: rated.length ? Math.round((rated.reduce((s, a) => s + a.avgRating, 0) / rated.length) * 100) / 100 : null,
        firstYear: albums.reduce((min, a) => (a.year && (!min || a.year < min) ? a.year : min), null),
        genres: [...genreCount.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
      },
      related: [...related.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    });
  });

  api.get('/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) return res.json({ q, albums: [], artists: [], users: [], lists: [] });
    const tokens = normalizeForMatch(q).split(/\s+/).filter(Boolean);
    const all = getCatalogRows(db).map((row) => getAlbumSummary(db, row, req.user?.id ?? null));
    const scoredAlbums = all
      .map((album) => {
        const title = normalizeForMatch(album.title);
        const artists = normalizeForMatch(album.artists.join(' '));
        const haystack = `${title} ${artists} ${normalizeForMatch(album.genres.map((g) => g.name).join(' '))} ${album.year ?? ''}`;
        if (!tokens.every((t) => haystack.includes(t))) return null;
        const score = (title.startsWith(tokens[0]) ? 30 : title.includes(tokens[0]) ? 18 : 0) + (artists.includes(tokens[0]) ? 12 : 0) + (album.avgRating ?? 0);
        return { album, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.album);

    const artistRows = db
      .prepare(
        `SELECT ar.id, ar.name, ar.slug, COUNT(aa.album_id) AS album_count
         FROM artists ar JOIN album_artists aa ON aa.artist_id = ar.id AND aa.role = 'main'
         GROUP BY ar.id`
      )
      .all();
    const artists = artistRows
      .filter((a) => tokens.every((t) => normalizeForMatch(a.name).includes(t)))
      .map((a) => {
        const albums = all.filter((al) => al.mainArtists.some((m) => m.slug === a.slug));
        return {
          name: a.name,
          slug: a.slug,
          albumCount: albums.length,
          avgRating: albums.length ? Math.round((albums.reduce((s, al) => s + (al.avgRating ?? 0), 0) / albums.length) * 100) / 100 : null,
          coverUrl: albums[0]?.coverUrl ?? null,
        };
      })
      .sort((a, b) => b.albumCount - a.albumCount || a.name.localeCompare(b.name))
      .slice(0, 6);

    const userRows = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
    const users = userRows
      .filter((u) => tokens.every((t) => normalizeForMatch(`${u.username} ${u.display_name}`).includes(t)))
      .slice(0, 6)
      .map((u) => getUserCard(db, u, req.user?.id ?? null));

    const listRows = db.prepare('SELECT * FROM lists WHERE is_public = 1 ORDER BY updated_at DESC').all();
    const lists = listRows
      .map((row) => ({ row, summary: getListSummary(db, row, req.user?.id ?? null, { includeItems: false }) }))
      .filter(({ row, summary }) =>
        tokens.every((t) => normalizeForMatch(`${row.title} ${row.description ?? ''} ${summary.owner?.displayName ?? ''} ${summary.owner?.username ?? ''}`).includes(t))
      )
      .slice(0, 6)
      .map(({ row }) => getListSummary(db, row, req.user?.id ?? null));

    res.json({ q, albums: scoredAlbums, artists, users, lists });
  });

  api.get('/landing', (req, res) => {
    const viewerId = req.user?.id ?? null;
    const all = getCatalogRows(db)
      .map((row) => getAlbumSummary(db, row, viewerId))
      .sort((a, b) => b.ratingsCount * 3 + b.reviewsCount * 4 + b.favoritesCount * 2 - (a.ratingsCount * 3 + a.reviewsCount * 4 + a.favoritesCount * 2));
    const picks = [...all].sort((a, b) => Number(b.editorialPick) - Number(a.editorialPick) || b.ratingsCount - a.ratingsCount);
    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM albums) AS albums,
          (SELECT COUNT(*) FROM diary_entries) AS listens,
          (SELECT COUNT(*) FROM diary_entries WHERE review IS NOT NULL AND TRIM(review) <> '') AS reviews,
          (SELECT COUNT(*) FROM users) AS members,
          (SELECT COUNT(*) FROM lists WHERE is_public = 1) AS lists,
          (SELECT COUNT(*) FROM diary_entries WHERE rating IS NOT NULL) AS ratings`
      )
      .get();
    const reviewRows = db
      .prepare(
        `SELECT id FROM diary_entries WHERE review IS NOT NULL AND TRIM(review) <> ''
         ORDER BY (SELECT COUNT(*) FROM entry_likes el WHERE el.entry_id = diary_entries.id) * 2 + (julianday('now') - julianday(listened_on)) * -0.01 DESC
         LIMIT 4`
      )
      .all();
    const showcaseReviews = reviewRows.map((r) => getEntry(db, r.id, viewerId)).filter(Boolean);

    const listRows = db.prepare('SELECT * FROM lists WHERE is_public = 1').all();
    const popularLists = listRows
      .map((row) => getListSummary(db, row, viewerId))
      .sort((a, b) => b.likesCount * 3 + b.albumCount - (a.likesCount * 3 + a.albumCount))
      .slice(0, 3);

    const people = db
      .prepare('SELECT * FROM users ORDER BY id ASC')
      .all()
      .map((u) => getUserCard(db, u, viewerId))
      .sort((a, b) => b.followersCount - a.followersCount || b.listenCount - a.listenCount)
      .slice(0, 6);

    res.json({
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
      popularLists,
      people,
      genres: (() => {
        const map = new Map();
        for (const a of all) for (const g of a.genres) map.set(g.slug, { ...g, count: (map.get(g.slug)?.count ?? 0) + 1 });
        return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
      })(),
    });
  });

  api.get('/catalog/transparency', (_req, res) => {
    let report = null;
    try {
      report = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'catalog-report.json'), 'utf-8'));
    } catch {
      report = null;
    }
    const albums = db.prepare('SELECT * FROM albums ORDER BY title ASC').all();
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
    const missingTracklists = albums.filter((a) => Number(a.track_count) !== db.prepare('SELECT COUNT(*) AS c FROM tracks WHERE album_id = ?').get(a.id).c).map((a) => a.slug);
    const genreCoverage = albums.filter((a) => db.prepare('SELECT COUNT(*) AS c FROM album_genres WHERE album_id = ?').get(a.id).c === 0).length;
    res.json({
      generatedAt: report?.generated_at ?? null,
      importVerifiedAt: albums.map((a) => a.verified_at).filter(Boolean).sort().at(-1) ?? null,
      totalAlbums: albums.length,
      totalTracks: Number(db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c || 0),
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
        '5. Importação transacional para SQLite, separada dos dados gerados pelos usuários.',
      ],
      dataFiles: ['data/albums.json', 'data/catalog-report.json', 'docs/RELATORIO_CATALOGO.md'],
    });
  });

  // ───────────────────────────── DIÁRIO E RESENHAS ─────────────────────────────
  api.post('/albums/:id/entries', requireAuth, (req, res) => {
    const albumId = parseId(req.params.id);
    if (!albumId) return fail(res, 400, 'ID de álbum inválido.');
    const album = getAlbumRowById(db, albumId);
    if (!album) return fail(res, 404, 'Álbum não encontrado.');
    const data = validate(entryCreateSchema, readJsonBody(req), res);
    if (!data) return;
    if (!isValidDate(data.listenedOn) || data.listenedOn > todayIso()) {
      return fail(res, 422, 'A data da audição não pode estar no futuro.');
    }
    const review = data.review?.trim() ? data.review.trim() : null;
    const rating = data.rating ?? null;
    if (rating == null && !review) {
      return fail(res, 422, 'Dê uma nota ou escreva uma resenha para registrar a audição.');
    }
    const now = nowIso();
    const result = transaction(db, () => {
      const inserted = db
        .prepare(
          'INSERT INTO diary_entries (user_id, album_id, listened_on, rating, review, listened_again, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(req.user.id, albumId, data.listenedOn, rating, review, data.listenedAgain ? 1 : 0, now, now);
      const entryId = Number(inserted.lastInsertRowid);
      addActivity(db, { userId: req.user.id, type: 'reviewed', albumId, entryId, createdAt: now });
      return entryId;
    });
    res.status(201).json({ entry: getEntry(db, result, req.user.id) });
  });

  api.patch('/entries/:id', requireAuth, (req, res) => {
    const id = parseId(req.params.id);
    const row = id ? db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(id) : null;
    if (!row) return fail(res, 404, 'Registro não encontrado.');
    if (row.user_id !== req.user.id) return fail(res, 403, 'Você só pode editar seus próprios registros.');
    const data = validate(entryUpdateSchema, readJsonBody(req), res);
    if (!data) return;
    const listenedOn = data.listenedOn ?? row.listened_on;
    if (!isValidDate(listenedOn) || listenedOn > todayIso()) return fail(res, 422, 'A data da audição não pode estar no futuro.');
    const rating = data.rating !== undefined ? data.rating : row.rating;
    const rawReview = data.review !== undefined ? data.review : row.review;
    const review = rawReview && rawReview.trim() ? rawReview.trim() : null;
    if (rating == null && !review) return fail(res, 422, 'Mantenha ao menos uma nota ou uma resenha.');
    const listenedAgain = data.listenedAgain !== undefined ? (data.listenedAgain ? 1 : 0) : row.listened_again;
    const now = nowIso();
    transaction(db, () => {
      db.prepare('UPDATE diary_entries SET listened_on = ?, rating = ?, review = ?, listened_again = ?, updated_at = ? WHERE id = ?').run(
        listenedOn,
        rating,
        review,
        listenedAgain,
        now,
        id
      );
      const type = review ? 'reviewed' : 'logged';
      db.prepare("UPDATE activities SET type = ? WHERE entry_id = ? AND type IN ('logged', 'reviewed')").run(type, id);
    });
    res.json({ entry: getEntry(db, id, req.user.id) });
  });

  api.delete('/entries/:id', requireAuth, (req, res) => {
    const id = parseId(req.params.id);
    const row = id ? db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(id) : null;
    if (!row) return fail(res, 404, 'Registro não encontrado.');
    if (row.user_id !== req.user.id) return fail(res, 403, 'Você só pode excluir seus próprios registros.');
    db.prepare('DELETE FROM diary_entries WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  api.post('/entries/:id/like', requireAuth, (req, res) => {
    const id = parseId(req.params.id);
    const row = id ? db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(id) : null;
    if (!row) return fail(res, 404, 'Registro não encontrado.');
    const existing = db.prepare('SELECT 1 FROM entry_likes WHERE entry_id = ? AND user_id = ?').get(id, req.user.id);
    if (existing) db.prepare('DELETE FROM entry_likes WHERE entry_id = ? AND user_id = ?').run(id, req.user.id);
    else db.prepare('INSERT INTO entry_likes (entry_id, user_id, created_at) VALUES (?, ?, ?)').run(id, req.user.id, nowIso());
    const likeCount = Number(db.prepare('SELECT COUNT(*) AS c FROM entry_likes WHERE entry_id = ?').get(id).c || 0);
    res.json({ liked: !existing, likeCount });
  });

  api.get('/me/diary', requireAuth, (req, res) => {
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : null;
    const rows = db.prepare('SELECT id, listened_on FROM diary_entries WHERE user_id = ? ORDER BY listened_on DESC, id DESC').all(req.user.id);
    const years = [...new Set(rows.map((r) => r.listened_on.slice(0, 4)))].sort().reverse();
    const filtered = year ? rows.filter((r) => r.listened_on.startsWith(year)) : rows;
    const entries = filtered.map((r) => getEntry(db, r.id, req.user.id)).filter(Boolean);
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
    res.json({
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
    });
  });

  api.get('/me/stats', requireAuth, (req, res) => {
    const year = typeof req.query.year === 'string' && /^\d{4}$/.test(req.query.year) ? req.query.year : null;
    res.json({ stats: computeUserStats(db, req.user.id, year) });
  });

  api.get('/me/feed', requireAuth, (req, res) => {
    const feed = getFeedItems(db, req.user.id, { limit: 30 });
    const allUsers = db.prepare('SELECT * FROM users WHERE id <> ?').all(req.user.id);
    const suggestions = allUsers
      .map((u) => getUserCard(db, u, req.user.id))
      .filter((u) => !u.isFollowing)
      .sort((a, b) => b.followersCount - a.followersCount || b.listenCount - a.listenCount)
      .slice(0, 4);
    res.json({ ...feed, suggestions });
  });

  api.get('/me/recommendations', requireAuth, (req, res) => {
    const stats = computeUserStats(db, req.user.id, null);
    const favGenres = new Set(stats.topGenres.slice(0, 3).map((g) => g.slug));
    const seen = new Set(db.prepare('SELECT album_id FROM diary_entries WHERE user_id = ?').all(req.user.id).map((r) => r.album_id));
    const favIds = new Set(db.prepare('SELECT album_id FROM favorites WHERE user_id = ?').all(req.user.id).map((r) => r.album_id));
    const candidates = getCatalogRows(db)
      .map((row) => getAlbumSummary(db, row, req.user.id))
      .filter((album) => !seen.has(album.id) && !favIds.has(album.id) && !album.userState?.want)
      .map((album) => ({
        album,
        score:
          album.genres.filter((g) => favGenres.has(g.slug)).length * 30 +
          (album.avgRating ?? 3) * 6 +
          Math.min(album.ratingsCount, 8) * 1.5 +
          (album.editorialPick ? 4 : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
      .map((x) => x.album);
    res.json({ items: candidates, basedOn: stats.topGenres.slice(0, 3) });
  });

  api.get('/me/library', requireAuth, (req, res) => {
    const favRows = db
      .prepare('SELECT album_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user.id)
      .map((r) => getAlbumSummaryById(db, r.album_id, req.user.id))
      .filter(Boolean);
    const wantRows = db
      .prepare('SELECT album_id FROM want_to_listen WHERE user_id = ? ORDER BY created_at DESC')
      .all(req.user.id)
      .map((r) => getAlbumSummaryById(db, r.album_id, req.user.id))
      .filter(Boolean);
    const listenedRows = db
      .prepare(
        `SELECT album_id, COUNT(*) AS listens, MAX(listened_on) AS last_listened
         FROM diary_entries WHERE user_id = ? GROUP BY album_id ORDER BY last_listened DESC, MAX(id) DESC`
      )
      .all(req.user.id)
      .map((r) => {
        const album = getAlbumSummaryById(db, r.album_id, req.user.id);
        return album ? { ...album, myListens: Number(r.listens), lastListenedOn: r.last_listened } : null;
      })
      .filter(Boolean);
    res.json({ favorites: favRows, want: wantRows, listened: listenedRows });
  });

  const toggleAlbumLink = (table) => (req, res) => {
    const albumId = parseId(req.params.id);
    const album = albumId ? getAlbumRowById(db, albumId) : null;
    if (!album) return fail(res, 404, 'Álbum não encontrado.');
    const existing = db.prepare(`SELECT 1 FROM ${table} WHERE user_id = ? AND album_id = ?`).get(req.user.id, albumId);
    if (existing) db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND album_id = ?`).run(req.user.id, albumId);
    else db.prepare(`INSERT INTO ${table} (user_id, album_id, created_at) VALUES (?, ?, ?)`).run(req.user.id, albumId, nowIso());
    res.json({ active: !existing, userState: getAlbumSummaryById(db, albumId, req.user.id).userState });
  };
  api.post('/albums/:id/favorite', requireAuth, toggleAlbumLink('favorites'));
  api.post('/albums/:id/want', requireAuth, toggleAlbumLink('want_to_listen'));

  // ───────────────────────────── LISTAS ─────────────────────────────
  api.get('/lists', (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'popular';
    let rows;
    if (filter === 'mine') {
      if (!req.user) return fail(res, 401, 'Faça login para ver suas listas.');
      rows = db.prepare('SELECT * FROM lists WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id);
    } else if (filter === 'liked') {
      if (!req.user) return fail(res, 401, 'Faça login para ver as listas curtidas.');
      rows = db
        .prepare('SELECT l.* FROM lists l JOIN list_likes ll ON ll.list_id = l.id WHERE ll.user_id = ? AND (l.is_public = 1 OR l.user_id = ?) ORDER BY ll.created_at DESC')
        .all(req.user.id, req.user.id);
    } else {
      rows = db.prepare('SELECT * FROM lists WHERE is_public = 1').all();
    }
    const items = rows.map((row) => getListSummary(db, row, req.user?.id ?? null));
    if (filter === 'popular') items.sort((a, b) => b.likesCount * 3 + b.albumCount - (a.likesCount * 3 + a.albumCount) || b.updatedAt.localeCompare(a.updatedAt));
    else items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ items, filter });
  });

  api.post('/lists', requireAuth, (req, res) => {
    const data = validate(listCreateSchema, readJsonBody(req), res);
    if (!data) return;
    const now = nowIso();
    const id = transaction(db, () => {
      const result = db
        .prepare('INSERT INTO lists (user_id, title, description, is_public, is_ranked, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(req.user.id, data.title, data.description || '', data.isPublic ? 1 : 0, data.isRanked ? 1 : 0, now, now);
      const listId = Number(result.lastInsertRowid);
      addActivity(db, { userId: req.user.id, type: 'listed', listId, createdAt: now });
      return listId;
    });
    const row = db.prepare('SELECT * FROM lists WHERE id = ?').get(id);
    res.status(201).json({ list: getListSummary(db, row, req.user.id) });
  });

  function findListForViewer(req, res, { requireOwner = false } = {}) {
    const id = parseId(req.params.id);
    const row = id ? db.prepare('SELECT * FROM lists WHERE id = ?').get(id) : null;
    if (!row) {
      fail(res, 404, 'Lista não encontrada.');
      return null;
    }
    const viewerId = req.user?.id ?? null;
    const isOwner = viewerId === row.user_id;
    if (!row.is_public && !isOwner) {
      fail(res, 404, 'Lista não encontrada.');
      return null;
    }
    if (requireOwner && !isOwner) {
      fail(res, 403, 'Apenas quem criou a lista pode alterá-la.');
      return null;
    }
    return row;
  }

  api.get('/lists/:id', (req, res) => {
    const row = findListForViewer(req, res);
    if (!row) return;
    res.json({ list: getListSummary(db, row, req.user?.id ?? null) });
  });

  api.patch('/lists/:id', requireAuth, (req, res) => {
    const row = findListForViewer(req, res, { requireOwner: true });
    if (!row) return;
    const data = validate(listUpdateSchema, readJsonBody(req), res);
    if (!data) return;
    db.prepare('UPDATE lists SET title = ?, description = ?, is_public = ?, is_ranked = ?, updated_at = ? WHERE id = ?').run(
      data.title ?? row.title,
      data.description ?? row.description ?? '',
      data.isPublic !== undefined ? (data.isPublic ? 1 : 0) : row.is_public,
      data.isRanked !== undefined ? (data.isRanked ? 1 : 0) : row.is_ranked,
      nowIso(),
      row.id
    );
    res.json({ list: getListSummary(db, db.prepare('SELECT * FROM lists WHERE id = ?').get(row.id), req.user.id) });
  });

  api.delete('/lists/:id', requireAuth, (req, res) => {
    const row = findListForViewer(req, res, { requireOwner: true });
    if (!row) return;
    db.prepare('DELETE FROM lists WHERE id = ?').run(row.id);
    res.json({ ok: true });
  });

  api.post('/lists/:id/items', requireAuth, (req, res) => {
    const row = findListForViewer(req, res, { requireOwner: true });
    if (!row) return;
    const schema = z.object({ albumId: z.number().int().positive(), note: z.string().trim().max(280).nullable().optional() });
    const data = validate(schema, readJsonBody(req), res);
    if (!data) return;
    const album = getAlbumRowById(db, data.albumId);
    if (!album) return fail(res, 404, 'Álbum não encontrado.');
    const existing = db.prepare('SELECT 1 FROM list_items WHERE list_id = ? AND album_id = ?').get(row.id, data.albumId);
    if (existing) return fail(res, 409, 'Este álbum já está na lista.');
    const max = db.prepare('SELECT COALESCE(MAX(position), 0) AS m FROM list_items WHERE list_id = ?').get(row.id).m;
    transaction(db, () => {
      db.prepare('INSERT INTO list_items (list_id, album_id, position, note, added_at) VALUES (?, ?, ?, ?, ?)').run(
        row.id,
        data.albumId,
        Number(max) + 1,
        data.note || null,
        nowIso()
      );
      db.prepare('UPDATE lists SET updated_at = ? WHERE id = ?').run(nowIso(), row.id);
    });
    res.status(201).json({ list: getListSummary(db, db.prepare('SELECT * FROM lists WHERE id = ?').get(row.id), req.user.id) });
  });

  api.delete('/lists/:id/items/:albumId', requireAuth, (req, res) => {
    const row = findListForViewer(req, res, { requireOwner: true });
    if (!row) return;
    const albumId = parseId(req.params.albumId);
    if (!albumId) return fail(res, 400, 'Álbum inválido.');
    transaction(db, () => {
      db.prepare('DELETE FROM list_items WHERE list_id = ? AND album_id = ?').run(row.id, albumId);
      renumberList(db, row.id);
      db.prepare('UPDATE lists SET updated_at = ? WHERE id = ?').run(nowIso(), row.id);
    });
    res.json({ list: getListSummary(db, db.prepare('SELECT * FROM lists WHERE id = ?').get(row.id), req.user.id) });
  });

  api.patch('/lists/:id/order', requireAuth, (req, res) => {
    const row = findListForViewer(req, res, { requireOwner: true });
    if (!row) return;
    const schema = z.object({ albumIds: z.array(z.number().int().positive()) });
    const data = validate(schema, readJsonBody(req), res);
    if (!data) return;
    const current = db.prepare('SELECT album_id FROM list_items WHERE list_id = ?').all(row.id).map((r) => r.album_id).sort((a, b) => a - b);
    const next = [...data.albumIds].sort((a, b) => a - b);
    if (current.length !== next.length || current.some((id, i) => id !== next[i])) {
      return fail(res, 422, 'A nova ordem precisa conter exatamente os álbuns já presentes na lista.');
    }
    transaction(db, () => {
      data.albumIds.forEach((albumId, index) => {
        db.prepare('UPDATE list_items SET position = ? WHERE list_id = ? AND album_id = ?').run(index + 1, row.id, albumId);
      });
      db.prepare('UPDATE lists SET updated_at = ? WHERE id = ?').run(nowIso(), row.id);
    });
    res.json({ list: getListSummary(db, db.prepare('SELECT * FROM lists WHERE id = ?').get(row.id), req.user.id) });
  });

  api.post('/lists/:id/like', requireAuth, (req, res) => {
    const row = findListForViewer(req, res);
    if (!row) return;
    const existing = db.prepare('SELECT 1 FROM list_likes WHERE list_id = ? AND user_id = ?').get(row.id, req.user.id);
    if (existing) db.prepare('DELETE FROM list_likes WHERE list_id = ? AND user_id = ?').run(row.id, req.user.id);
    else db.prepare('INSERT INTO list_likes (list_id, user_id, created_at) VALUES (?, ?, ?)').run(row.id, req.user.id, nowIso());
    const likesCount = Number(db.prepare('SELECT COUNT(*) AS c FROM list_likes WHERE list_id = ?').get(row.id).c || 0);
    res.json({ liked: !existing, likesCount });
  });

  // ───────────────────────────── SOCIAL ─────────────────────────────
  api.post('/users/:id/follow', requireAuth, (req, res) => {
    const targetId = parseId(req.params.id);
    const target = targetId ? db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) : null;
    if (!target) return fail(res, 404, 'Usuário não encontrado.');
    if (target.id === req.user.id) return fail(res, 422, 'Você não pode seguir a si mesmo.');
    const existing = db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(req.user.id, target.id);
    transaction(db, () => {
      if (existing) {
        db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(req.user.id, target.id);
        db.prepare("DELETE FROM activities WHERE user_id = ? AND type = 'followed' AND target_user_id = ?").run(req.user.id, target.id);
      } else {
        db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(req.user.id, target.id, nowIso());
        addActivity(db, { userId: req.user.id, type: 'followed', targetUserId: target.id });
      }
    });
    const followersCount = Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE following_id = ?').get(target.id).c || 0);
    res.json({ following: !existing, followersCount });
  });

  function userByUsername(username) {
    return db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(username);
  }

  function relationCards(userId, direction, viewerId) {
    const rows =
      direction === 'followers'
        ? db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.follower_id WHERE f.following_id = ? ORDER BY f.created_at DESC').all(userId)
        : db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ? ORDER BY f.created_at DESC').all(userId);
    return rows.map((u) => getUserCard(db, u, viewerId));
  }

  api.get('/users/:username', (req, res) => {
    const row = userByUsername(req.params.username);
    if (!row) return fail(res, 404, 'Perfil não encontrado.');
    const viewerId = req.user?.id ?? null;
    const card = getUserCard(db, row, viewerId);
    const favorites = db
      .prepare('SELECT album_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC')
      .all(row.id)
      .map((r) => getAlbumSummaryById(db, r.album_id, viewerId))
      .filter(Boolean);
    const entryRows = db.prepare('SELECT id FROM diary_entries WHERE user_id = ? ORDER BY listened_on DESC, id DESC LIMIT 12').all(row.id);
    const entries = entryRows.map((r) => getEntry(db, r.id, viewerId)).filter(Boolean);
    const reviewRows = db
      .prepare("SELECT id FROM diary_entries WHERE user_id = ? AND review IS NOT NULL AND TRIM(review) <> '' ORDER BY listened_on DESC, id DESC LIMIT 6")
      .all(row.id);
    const reviews = reviewRows.map((r) => getEntry(db, r.id, viewerId)).filter(Boolean);
    const lists = getListAlbumsForUser(db, row.id, viewerId, { includePrivate: card.isSelf });
    res.json({
      profile: card,
      favorites,
      entries,
      reviews,
      lists,
      stats: computeUserStats(db, row.id, null),
      followers: relationCards(row.id, 'followers', viewerId),
      following: relationCards(row.id, 'following', viewerId),
    });
  });

  api.get('/users/:username/followers', (req, res) => {
    const row = userByUsername(req.params.username);
    if (!row) return fail(res, 404, 'Perfil não encontrado.');
    res.json({ users: relationCards(row.id, 'followers', req.user?.id ?? null) });
  });

  api.get('/users/:username/following', (req, res) => {
    const row = userByUsername(req.params.username);
    if (!row) return fail(res, 404, 'Perfil não encontrado.');
    res.json({ users: relationCards(row.id, 'following', req.user?.id ?? null) });
  });

  api.get('/community', (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const viewerId = req.user?.id ?? null;
    let rows;
    if (filter === 'following') {
      if (!req.user) return fail(res, 401, 'Faça login para ver quem você segue.');
      rows = db.prepare('SELECT u.* FROM follows f JOIN users u ON u.id = f.following_id WHERE f.follower_id = ?').all(req.user.id);
    } else {
      rows = db.prepare('SELECT * FROM users').all();
    }
    const users = rows
      .map((u) => getUserCard(db, u, viewerId))
      .sort((a, b) => b.followersCount - a.followersCount || b.listenCount - a.listenCount || a.displayName.localeCompare(b.displayName));
    res.json({ users, total: users.length, filter });
  });

  return api;
}
