import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { AuthServiceError } from '../server/supabase.mjs';
import { setPoolForTests } from '../server/db.mjs';
import { setAuthProviderForTests } from '../server/auth.mjs';
import { createApp } from '../server/app.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = [
  'supabase/migrations/20261222000100_schema.sql',
  'supabase/migrations/20261222000200_rls_storage.sql',
];

/**
 * Bootstrap mínimo que imita o que o Supabase já fornece (schemas auth/storage,
 * auth.uid(), papéis anon/authenticated) para validar migrations, RLS e rotas
 * da API em um PostgreSQL real (PGlite/WASM) sem depender do projeto remoto.
 */
export async function createTestDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;

    create schema auth;
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb
    );
    create function auth.uid() returns uuid language sql stable as $$
      select coalesce(
        nullif(current_setting('request.jwt.claim.sub', true), ''),
        nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
      )::uuid
    $$;

    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text not null,
      public boolean not null default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text references storage.buckets (id),
      name text,
      owner uuid
    );
    create function storage.foldername(name text) returns text[] language sql immutable as $$
      select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
    $$;

    -- No Supabase a RLS de storage.objects já vem habilitada por padrão (e não pode
    -- ser alterada pelo usuário); reproduzimos esse estado no bootstrap de teste.
    alter table storage.objects enable row level security;

    grant usage on schema public to anon, authenticated;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema storage to anon, authenticated;
    grant select, insert, update, delete on storage.objects to anon, authenticated;
    grant select on storage.buckets to anon, authenticated;
  `);
  for (const file of MIGRATIONS) {
    await db.exec(fs.readFileSync(path.join(ROOT, file), 'utf-8'));
  }
  return db;
}

/** Converte tipos do PGlite para os mesmos formatos dos parsers do `pg`. */
function convertResult(result) {
  if (!result?.rows || !result.fields?.length) return result;
  const rows = result.rows.map((row) => {
    const out = {};
    for (const field of result.fields) {
      let value = row[field.name];
      if (value instanceof Date) {
        value = field.dataTypeID === 1082 ? value.toISOString().slice(0, 10) : value.toISOString();
      } else if (field.dataTypeID === 1700 && typeof value === 'string') {
        value = Number.parseFloat(value);
      }
      out[field.name] = value;
    }
    return out;
  });
  return { ...result, rows };
}

/**
 * Adapter no formato de `pg.Pool` sobre uma única conexão PGlite, com fila
 * para evitar transações concorrentes intercaladas no mesmo banco de teste.
 */
export function createPglitePool(db) {
  let queue = Promise.resolve();
  return {
    async connect() {
      let releaseLock;
      const current = new Promise((resolve) => {
        releaseLock = resolve;
      });
      const previous = queue;
      queue = queue.then(() => current);
      await previous;
      let released = false;
      return {
        async query(sql, params) {
          const result = await db.query(sql, params);
          return convertResult(result);
        },
        release() {
          if (!released) {
            released = true;
            releaseLock();
          }
        },
      };
    },
    async end() {},
  };
}

export function createFakeProvider(db, options = {}) {
  const state = {
    requireEmailConfirmation: options.requireEmailConfirmation ?? true,
    users: new Map(), // email -> { id, email, password, confirmed, metadata }
    tokens: new Map(), // accessToken -> { userId, email, refreshToken, expiresAt }
    refreshTokens: new Map(), // refreshToken -> userId
    otp: new Map(), // tokenHash -> { email, type }
    uploads: new Map(), // objectPath -> { buffer, mime, userId }
    calls: { recovery: [], resend: [], signOut: [] },
    lastSignupToken: null,
    lastRecoveryToken: null,
  };

  function userById(id) {
    for (const user of state.users.values()) if (user.id === id) return user;
    return null;
  }

  function issueSession(user) {
    const accessToken = crypto.randomBytes(16).toString('base64url');
    const refreshToken = crypto.randomBytes(16).toString('base64url');
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    state.tokens.set(accessToken, { userId: user.id, email: user.email, refreshToken, expiresAt });
    state.refreshTokens.set(refreshToken, user.id);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: expiresAt,
      expires_in: 3600,
      user: { id: user.id, email: user.email, user_metadata: user.metadata },
    };
  }

  async function seedUser({ username, displayName, email, password = 'senha-super-forte-1', color = 'coral', bio = '' }) {
    const id = crypto.randomUUID();
    const metadata = { username, display_name: displayName, avatar_color: color };
    await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)', [
      id,
      email.toLowerCase(),
      JSON.stringify(metadata),
    ]);
    if (bio) await db.query('update public.users set bio = $1 where id = $2', [bio, id]);
    const user = { id, email: email.toLowerCase(), password, confirmed: true, metadata };
    state.users.set(user.email, user);
    return user;
  }

  const provider = {
    mode: 'fake',
    state,
    seedUser,
    issueSession,
    async signUp({ email, password, metadata }) {
      const normalized = email.toLowerCase();
      if (state.users.has(normalized)) {
        throw new AuthServiceError('duplicate_account', 409, 'duplicate_account');
      }
      const id = crypto.randomUUID();
      await db.query('insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3::jsonb)', [
        id,
        normalized,
        JSON.stringify(metadata ?? {}),
      ]);
      const confirmed = !state.requireEmailConfirmation;
      const user = { id, email: normalized, password, confirmed, metadata: metadata ?? {} };
      state.users.set(normalized, user);
      if (!confirmed) {
        const token = crypto.randomBytes(12).toString('base64url');
        state.otp.set(token, { email: normalized, type: 'signup' });
        state.lastSignupToken = token;
        return { session: null, user: { id, email: normalized, identities: [{ id }] }, needsEmailConfirmation: true };
      }
      return { session: issueSession(user), user: { id, email: normalized, identities: [{ id }] }, needsEmailConfirmation: false };
    },
    async signInWithPassword(email, password) {
      const user = state.users.get(String(email).toLowerCase());
      if (!user || user.password !== password) {
        throw new AuthServiceError('E-mail/usuário ou senha incorretos.', 401, 'invalid_credentials');
      }
      if (!user.confirmed) {
        throw new AuthServiceError('Confirme seu e-mail antes de entrar.', 403, 'email_not_confirmed');
      }
      return { session: issueSession(user), user: { id: user.id, email: user.email } };
    },
    async verifyOtp({ tokenHash, type }) {
      const entry = state.otp.get(tokenHash);
      if (!entry || entry.type !== type) {
        throw new AuthServiceError('Link inválido ou expirado.', 400, 'invalid_link');
      }
      const user = state.users.get(entry.email);
      if (!user) throw new AuthServiceError('Link inválido ou expirado.', 400, 'invalid_link');
      state.otp.delete(tokenHash);
      user.confirmed = true;
      return { session: issueSession(user), user: { id: user.id, email: user.email } };
    },
    async refreshSession(refreshToken) {
      const userId = state.refreshTokens.get(refreshToken);
      if (!userId) return { session: null, invalid: true };
      const user = userById(userId);
      if (!user) return { session: null, invalid: true };
      return { session: issueSession(user), invalid: false };
    },
    async verifyAccessToken(accessToken) {
      const entry = state.tokens.get(accessToken);
      if (!entry || entry.expiresAt * 1000 <= Date.now()) {
        throw new AuthServiceError('Sessão inválida.', 401, 'invalid_token');
      }
      const user = userById(entry.userId);
      return {
        sub: entry.userId,
        email: entry.email,
        role: 'authenticated',
        aud: 'authenticated',
        exp: entry.expiresAt,
        user_metadata: user?.metadata ?? {},
      };
    },
    async signOut(accessToken, scope = 'local') {
      const entry = state.tokens.get(accessToken);
      state.calls.signOut.push({ scope });
      if (!entry) return { ok: true };
      const remove = (token) => {
        const info = state.tokens.get(token);
        if (!info) return;
        state.tokens.delete(token);
        state.refreshTokens.delete(info.refreshToken);
      };
      if (scope === 'local') {
        remove(accessToken);
      } else if (scope === 'others') {
        for (const token of [...state.tokens.keys()]) {
          if (token !== accessToken && state.tokens.get(token)?.userId === entry.userId) remove(token);
        }
      } else {
        for (const token of [...state.tokens.keys()]) {
          if (state.tokens.get(token)?.userId === entry.userId) remove(token);
        }
      }
      return { ok: true };
    },
    async updatePassword(userId, password) {
      const user = userById(userId);
      if (!user) throw new AuthServiceError('Usuário não encontrado.', 404, 'not_found');
      user.password = password;
      return { ok: true };
    },
    async sendRecovery(email, redirectTo) {
      const normalized = String(email).toLowerCase();
      state.calls.recovery.push({ email: normalized, redirectTo });
      const user = state.users.get(normalized);
      if (user) {
        const token = crypto.randomBytes(12).toString('base64url');
        state.otp.set(token, { email: normalized, type: 'recovery' });
        state.lastRecoveryToken = token;
      }
      return { ok: true };
    },
    async resendSignup(email, emailRedirectTo) {
      state.calls.resend.push({ email: String(email).toLowerCase(), emailRedirectTo });
      return { ok: true };
    },
    async uploadAvatar(accessToken, objectPath, buffer, mime) {
      const entry = state.tokens.get(accessToken);
      if (!entry) throw new AuthServiceError('Sessão inválida.', 401, 'invalid_token');
      if (!objectPath.startsWith(`${entry.userId}/`)) {
        throw new AuthServiceError('Caminho não autorizado.', 403, 'forbidden');
      }
      state.uploads.set(objectPath, { buffer: Buffer.from(buffer), mime, userId: entry.userId });
      return { ok: true };
    },
    async deleteAvatar(_accessToken, objectPath) {
      state.uploads.delete(objectPath);
      return { ok: true };
    },
  };
  return provider;
}

export function installTestEnvironment({ db, provider }) {
  setPoolForTests(createPglitePool(db));
  setAuthProviderForTests(provider);
}

export function uninstallTestEnvironment() {
  setPoolForTests(null);
  setAuthProviderForTests(null);
}

export async function startServer() {
  const app = createApp({ distDir: null });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export function cookieFromResponse(res, name = 'sulco_auth') {
  const raw =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  for (const header of raw) {
    const first = header.split(';')[0];
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
}

export async function jsonRequest(base, pathname, { method = 'GET', body, cookie, headers = {}, rawBody, contentType } = {}) {
  const finalHeaders = { ...headers };
  if (cookie) finalHeaders.Cookie = cookie;
  let payload;
  if (rawBody !== undefined) {
    payload = rawBody;
    if (contentType) finalHeaders['Content-Type'] = contentType;
  } else if (body !== undefined) {
    payload = JSON.stringify(body);
    finalHeaders['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${base}${pathname}`, { method, headers: finalHeaders, body: payload, redirect: 'manual' });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, status: res.status, json, cookie: cookieFromResponse(res), text };
}

export async function clearRateLimits(db) {
  await db.exec('delete from private.rate_limits');
}
