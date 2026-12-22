import crypto from 'node:crypto';
import { nowIso } from './db.mjs';

const SESSION_COOKIE = 'sulco_session';
const SESSION_DAYS = 30;

/*
 * Hash de senhas com node:crypto scrypt (algoritmo padrão da plataforma, sem
 * implementação própria de criptografia).
 *
 * Parâmetros atuais (OWASP Password Storage Cheat Sheet — scrypt):
 *   N = 2^17 (131.072), r = 8, p = 1, keylen = 64 bytes, salt aleatório de 16 bytes.
 *   Medido localmente: ~260 ms por hash — aceitável para login/registro.
 *
 * Formatos aceitos na verificação (parametrizados na própria string, para
 * permitir ajustes futuros sem invalidar senhas existentes):
 *   - "scrypt2$N$r$p$salt$hash"  (formato atual, parâmetros explícitos)
 *   - "scrypt$salt$hash"          (legado: N=16384, r=8, p=1 — hashes do seed
 *                                  e contas criadas antes de 2026-12-22)
 *
 * O login faz upgrade transparente: senha verificada em hash legado é
 * regravada no formato atual.
 */
const SCRYPT_N = 1 << 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 160 * 1024 * 1024; // 128·N·r = 128 MiB + folga
const LEGACY_N = 1 << 14; // 16.384 (padrão antigo)
const LEGACY_MAXMEM = 64 * 1024 * 1024;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .scryptSync(String(password), salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM })
    .toString('hex');
  return `scrypt2$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${hash}`;
}

function scryptEquals(password, salt, expectedHex, params) {
  const expected = Buffer.from(expectedHex, 'hex');
  if (expected.length === 0) return false;
  const actual = crypto.scryptSync(String(password), salt, expected.length, params);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

/** Verdadeiro se o hash está no formato legado (passível de upgrade no login). */
export function isLegacyPasswordHash(stored) {
  return /^scrypt\$[^$]+\$[^$]+$/.test(String(stored ?? ''));
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored ?? '').split('$');
    if (parts.length === 3 && parts[0] === 'scrypt') {
      return scryptEquals(password, parts[1], parts[2], { N: LEGACY_N, r: 8, p: 1, maxmem: LEGACY_MAXMEM });
    }
    if (parts.length === 6 && parts[0] === 'scrypt2') {
      const n = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      // Limites defensivos: um hash corrompido/hostil não deve disparar cálculo absurdo.
      if (!Number.isInteger(n) || n < LEGACY_N || n > 1 << 21) return false;
      if (!Number.isInteger(r) || r < 1 || r > 32) return false;
      if (!Number.isInteger(p) || p < 1 || p > 8) return false;
      if (parts[4].length < 16 || parts[5].length < 32) return false;
      const maxmem = Math.max(SCRYPT_MAXMEM, 128 * n * r * 2);
      return scryptEquals(password, parts[4], parts[5], { N: n, r, p, maxmem });
    }
    return false;
  } catch {
    return false;
  }
}

/*
 * Equalização de tempo no login: quando o usuário não existe, executamos a
 * verificação de senha contra um hash fixo para que a resposta não revele a
 * existência da conta pela diferença de tempo (timing).
 */
let timingDummyHash = null;
export function timingEqualizer(password) {
  if (!timingDummyHash) timingDummyHash = hashPassword('sulco-equalizador-de-tempo');
  verifyPassword(password, timingDummyHash);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/** Hash SHA-256 do token de sessão (forma como é guardado no banco). */
export function hashSessionToken(token) {
  return hashToken(token);
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    hashToken(token),
    userId,
    expires.toISOString(),
    nowIso()
  );
  return { token, expiresAt: expires };
}

export function setSessionCookie(res, token, expires) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    expires,
    path: '/',
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

export function destroySession(db, token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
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

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    bio: row.bio || '',
    avatarColor: row.avatar_color || 'coral',
    createdAt: row.created_at,
  };
}

export function attachUser(db) {
  return (req, _res, next) => {
    req.user = null;
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token) return next();
    const session = db
      .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
      .get(hashToken(token));
    if (!session) return next();
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
      return next();
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
    if (user) {
      req.user = publicUser(user);
      req.sessionToken = token;
    }
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Faça login para continuar.' });
  }
  next();
}

export { SESSION_COOKIE };
