import crypto from 'node:crypto';

/*
 * Utilitários de senha do backend SQLite legado (scripts locais e testes de
 * importação). O runtime de produção usa exclusivamente o Supabase Auth
 * (bcrypt/GoTrue); nada aqui é chamado pelas rotas da API.
 */
const SCRYPT_N = 1 << 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 160 * 1024 * 1024;
const LEGACY_N = 1 << 14;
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
