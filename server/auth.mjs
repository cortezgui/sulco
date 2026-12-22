import { getSupabaseProvider, AuthServiceError } from './supabase.mjs';
import { withAdmin, withUser, ConfigError } from './db.mjs';
import { publicUser as buildPublicUser } from './helpers.mjs';
import { AVATAR_COLORS } from './constants.mjs';

export const AUTH_COOKIE = 'sulco_auth';
const AUTH_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 dias

let providerOverride = null;

/** Injeção de provedor falso em testes (sem rede/Supabase real). */
export function setAuthProviderForTests(provider) {
  providerOverride = provider;
}

export function getAuthProvider() {
  return providerOverride ?? getSupabaseProvider();
}

export function isDemoDisabled() {
  if (process.env.SULCO_DISABLE_DEMO === 'true') return true;
  if (process.env.NODE_ENV === 'production') return true;
  if (process.env.VERCEL_ENV === 'production') return true;
  return false;
}

function cookieSecure() {
  if (process.env.COOKIE_SECURE === 'true') return true;
  if (process.env.COOKIE_SECURE === 'false') return false;
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL) || process.env.VERCEL_ENV === 'production';
}

function encodeSession(session, options = {}) {
  const expiresAt = Number(session.expires_at) || Math.floor(Date.now() / 1000) + (Number(session.expires_in) || 3600);
  const payload = {
    at: session.access_token,
    rt: session.refresh_token,
    exp: expiresAt,
  };
  if (options.recovery) payload.rc = 1;
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function decodeSession(value) {
  if (!value) return null;
  try {
    const parsed = JSON.parse(Buffer.from(String(value), 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.at !== 'string' || typeof parsed.rt !== 'string') return null;
    return {
      accessToken: parsed.at,
      refreshToken: parsed.rt,
      expiresAt: Number(parsed.exp) || 0,
      recovery: parsed.rc === 1,
    };
  } catch {
    return null;
  }
}

/** Grava a sessão do Supabase em cookie HttpOnly/Secure/SameSite=Lax. */
export function setAuthCookie(res, session, options = {}) {
  res.cookie(AUTH_COOKIE, encodeSession(session, options), {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(),
    path: '/',
    maxAge: AUTH_COOKIE_MAX_AGE * 1000,
  });
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cookieSecure(),
    path: '/',
  });
}

export function readAuthSession(req) {
  return decodeSession(req.cookies?.[AUTH_COOKIE]);
}

export function parseCookies(req, _res, next) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  req.cookies = cookies;
  next();
}

export function publicUser(row, options = {}) {
  return buildPublicUser(row, options);
}

function sanitizeUsername(claims) {
  const meta = claims?.user_metadata ?? {};
  const candidate = String(meta.username || '').trim().toLowerCase();
  if (/^[a-z0-9_]{3,20}$/.test(candidate)) return candidate;
  const id = String(claims?.sub || '').replace(/-/g, '');
  return `user_${id.slice(0, 8) || 'sulco'}`;
}

function sanitizeDisplayName(claims, fallback) {
  const meta = claims?.user_metadata ?? {};
  const name = String(meta.display_name || '').trim().slice(0, 40);
  return name.length >= 2 ? name : fallback;
}

function sanitizeColor(claims) {
  const color = String(claims?.user_metadata?.avatar_color || '');
  return AVATAR_COLORS.includes(color) ? color : 'coral';
}

/**
 * Carrega o perfil público do usuário autenticado. Se o trigger do Supabase
 * ainda não tiver criado a linha (ex.: conta antiga), cria o perfil mínimo a
 * partir dos metadados confiáveis do token.
 */
async function loadProfile(userId, claims) {
  const row = await withUser(userId, async (client) => {
    const { rows } = await client.query('select * from public.users where id = $1', [userId]);
    return rows[0] ?? null;
  });
  if (row) return row;

  const baseUsername = sanitizeUsername(claims);
  const displayName = sanitizeDisplayName(claims, baseUsername);
  const color = sanitizeColor(claims);
  const candidates = [baseUsername, `user_${String(userId).replace(/-/g, '').slice(0, 12)}`];
  for (const username of candidates) {
    if (!/^[a-z0-9_]{3,20}$/.test(username)) continue;
    try {
      const created = await withAdmin(async (client) => {
        const { rows } = await client.query(
          `insert into public.users (id, username, display_name, bio, avatar_color)
           values ($1, $2, $3, '', $4)
           on conflict (id) do nothing
           returning *`,
          [userId, username, displayName, color]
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

/**
 * Middleware que valida o cookie de sessão no Supabase, renova o token quando
 * necessário e carrega `req.user` (perfil público) e `req.auth` (tokens/claims).
 */
export function attachUser() {
  return async (req, res, next) => {
    req.user = null;
    req.auth = null;
    const cookieSession = readAuthSession(req);
    if (!cookieSession) return next();

    const provider = getAuthProvider();
    let accessToken = cookieSession.accessToken;
    let refreshToken = cookieSession.refreshToken;
    let expiresAt = cookieSession.expiresAt;
    let recovery = cookieSession.recovery;
    let claims = null;

    try {
      claims = await provider.verifyAccessToken(accessToken);
    } catch (error) {
      if (!(error instanceof AuthServiceError)) {
        if (error instanceof ConfigError) return next(error);
        return next(error);
      }
      if (!refreshToken) {
        clearAuthCookie(res);
        return next();
      }
      try {
        const refreshed = await provider.refreshSession(refreshToken);
        if (!refreshed?.session) {
          if (refreshed?.invalid) clearAuthCookie(res);
          return next();
        }
        setAuthCookie(res, refreshed.session, { recovery });
        accessToken = refreshed.session.access_token;
        refreshToken = refreshed.session.refresh_token;
        expiresAt = Number(refreshed.session.expires_at) || Math.floor(Date.now() / 1000) + (Number(refreshed.session.expires_in) || 3600);
        claims = await provider.verifyAccessToken(accessToken);
      } catch (refreshError) {
        if (refreshError instanceof ConfigError) return next(refreshError);
        clearAuthCookie(res);
        return next();
      }
    }

    if (!claims?.sub) {
      clearAuthCookie(res);
      return next();
    }

    req.auth = {
      accessToken,
      refreshToken,
      expiresAt,
      recovery,
      claims,
      userId: String(claims.sub),
      email: typeof claims.email === 'string' ? claims.email : null,
    };

    try {
      const row = await loadProfile(String(claims.sub), claims);
      if (row) {
        req.user = publicUser(row, { email: req.auth.email });
      } else {
        req.auth = null;
      }
    } catch (error) {
      if (error instanceof ConfigError) return next(error);
      console.error('[Sulco] Falha ao carregar perfil:', error?.message ?? error);
      req.auth = null;
    }
    return next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user || !req.auth) {
    return res.status(401).json({ error: 'Faça login para continuar.' });
  }
  return next();
}

/**
 * Garante que `next` seja um caminho interno seguro (evita open redirect).
 */
export function safeNextPath(next, fallback = '/') {
  const value = Array.isArray(next) ? next[0] : next;
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return fallback;
  if (/[\u0000-\u001f]/.test(trimmed)) return fallback;
  return trimmed;
}

/** Origem canônica do site para links de e-mail/redirect. */
export function siteUrl(req) {
  const configured = String(process.env.SULCO_SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return `${req.protocol}://${req.get('host')}`;
}

export { AuthServiceError };
