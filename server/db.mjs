import pg from 'pg';
import { loadEnv } from './env.mjs';
import { ROOT } from './paths.mjs';

loadEnv();

export { ROOT };

/*
 * Tipos do PostgreSQL -> formatos que a API sempre devolveu (SQLite/TEXT):
 *   int8 (COUNT/ids) -> number
 *   numeric          -> number
 *   date             -> 'YYYY-MM-DD' (evita fuso local do parser padrão)
 *   timestamptz      -> ISO 8601 UTC
 */
pg.types.setTypeParser(20, (value) => Number.parseInt(value, 10));
pg.types.setTypeParser(1700, (value) => Number.parseFloat(value));
pg.types.setTypeParser(1082, (value) => value);
pg.types.setTypeParser(1114, (value) => new Date(`${String(value).replace(' ', 'T')}Z`).toISOString());
pg.types.setTypeParser(1184, (value) => {
  // PostgreSQL devolve "2026-12-21 00:00:00+00"; após trocar o espaço por "T"
  // o V8 rejeita offset "+00" sem minutos. Normaliza para "+00:00".
  const text = String(value).trim().replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00');
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date(String(value).trim());
    if (!Number.isNaN(fallback.getTime())) return fallback.toISOString();
    throw new RangeError(`Timestamp inválido recebido do PostgreSQL: ${value}`);
  }
  return date.toISOString();
});

export function nowIso() {
  return new Date().toISOString();
}

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
    this.status = 503;
  }
}

let pool = null;
let injectedPool = null;

/** Injeção de pool em testes (ex.: PGlite) — nunca usada em produção. */
export function setPoolForTests(poolLike) {
  injectedPool = poolLike;
  if (!poolLike && pool) {
    const old = pool;
    pool = null;
    return old.end?.();
  }
  return undefined;
}

export function isDatabaseConfigured() {
  return Boolean(injectedPool || process.env.SUPABASE_DB_URL);
}

function buildPool() {
  const raw = process.env.SUPABASE_DB_URL;
  if (!raw) {
    throw new ConfigError('Banco de dados não configurado (SUPABASE_DB_URL ausente).');
  }
  let connectionString = raw;
  let isLocal = false;
  try {
    const url = new URL(raw);
    isLocal = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
    // SSL é definido explicitamente abaixo; evita ambiguidade entre versões do pg.
    url.searchParams.delete('sslmode');
    url.searchParams.delete('ssl');
    connectionString = url.toString();
  } catch {
    /* string fora do formato URL: usa como veio */
  }
  const p = new pg.Pool({
    connectionString,
    max: Number(process.env.SUPABASE_DB_POOL_MAX) || 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
    allowExitOnIdle: true,
    ...(isLocal
      ? {}
      : {
          ssl:
            process.env.SUPABASE_DB_SSL_STRICT === 'true'
              ? { rejectUnauthorized: true }
              : { rejectUnauthorized: false },
        }),
  });
  p.on('error', (error) => {
    console.error('[Sulco] Erro no pool PostgreSQL:', error?.message ?? error);
  });
  return p;
}

function getPool() {
  if (injectedPool) return injectedPool;
  if (!pool) pool = buildPool();
  return pool;
}

async function runTransaction(setup, fn) {
  const p = getPool();
  const client = await p.connect();
  try {
    await client.query('begin');
    if (setup) await setup(client);
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (error) {
    try {
      await client.query('rollback');
    } catch {
      /* conexão já encerrada */
    }
    throw error;
  } finally {
    try {
      client.release?.();
    } catch {
      /* noop */
    }
  }
}

function applyClaims(client, claims) {
  const sub = claims.sub ? String(claims.sub) : '';
  return client.query(
    "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
    [JSON.stringify(claims), sub]
  );
}

/**
 * Executa `fn(client)` em transação com papel `anon` e claims anônimos.
 * Toda query passa por RLS como um visitante não autenticado.
 */
export function withAnon(fn) {
  return runTransaction(async (client) => {
    await applyClaims(client, { role: 'anon' });
    await client.query('set local role anon');
  }, fn);
}

/**
 * Executa `fn(client)` em transação com papel `authenticated` e claims do
 * usuário (sub = auth.uid()). Toda query passa por RLS como o próprio usuário
 * — mesmo o backend não tem privilégio de bypass dentro desta transação.
 */
export function withUser(userId, fn) {
  if (!userId) return withAnon(fn);
  return runTransaction(async (client) => {
    const claims = { sub: String(userId), role: 'authenticated', aud: 'authenticated' };
    await applyClaims(client, claims);
    await client.query('set local role authenticated');
  }, fn);
}

/**
 * Conexão administrativa (dona das tabelas): ignora RLS de propósito.
 * Uso restrito a autenticação (lookup de e-mail), rate limiting e scripts
 * administrativos. Rotas de dados de usuário usam withUser/withAnon.
 */
export function withAdmin(fn) {
  return runTransaction(null, fn);
}

export async function pingDatabase() {
  return withAnon(async (client) => {
    const { rows } = await client.query('select 1 as ok');
    return rows[0]?.ok === 1;
  });
}

export async function closePool() {
  if (injectedPool) return;
  if (pool) {
    const current = pool;
    pool = null;
    await current.end();
  }
}

/** Incrementa o contador atômico de rate limiting e informa se está liberado. */
export async function hitRateLimit(key, limit, windowSeconds) {
  return withAdmin(async (client) => {
    const { rows } = await client.query('select allowed, retry_after_seconds from private.hit_rate_limit($1, $2, $3)', [
      String(key),
      Number(limit),
      Number(windowSeconds),
    ]);
    return { allowed: Boolean(rows[0]?.allowed), retryAfterSeconds: Number(rows[0]?.retry_after_seconds ?? 1) };
  });
}

export async function clearRateLimit(key) {
  try {
    await withAdmin((client) => client.query('delete from private.rate_limits where key = $1', [String(key)]));
  } catch {
    /* limpeza best-effort */
  }
}

export function slugify(value) {
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-');
}
