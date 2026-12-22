import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { ConfigError } from './db.mjs';
import { AVATAR_BUCKET } from './storage.mjs';

export class AuthServiceError extends Error {
  constructor(message, status = 400, code = undefined) {
    super(message);
    this.name = 'AuthServiceError';
    this.status = status;
    this.code = code;
  }
}

let anonCache = null;
let adminCache = null;
let cachedConfigKey = '';

function readConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = String(process.env.SUPABASE_ANON_KEY || '').trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceKey };
}

export function isSupabaseAuthConfigured() {
  const { url, anonKey, serviceKey } = readConfig();
  return Boolean(url && anonKey && serviceKey);
}

function requireAuthConfig() {
  const { url, anonKey, serviceKey } = readConfig();
  if (!url || !anonKey || !serviceKey) {
    throw new ConfigError('Supabase Auth não configurado (defina SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY).');
  }
  return { url, anonKey, serviceKey };
}

function baseOptions() {
  return {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };
}

function getAnonClient() {
  const { url, anonKey, serviceKey } = requireAuthConfig();
  const key = `${url}|${anonKey}|${serviceKey}`;
  if (!anonCache || cachedConfigKey !== key) {
    anonCache = createClient(url, anonKey, baseOptions());
    adminCache = null;
    cachedConfigKey = key;
  }
  return anonCache;
}

function getAdminClient() {
  const { url, serviceKey } = requireAuthConfig();
  getAnonClient();
  if (!adminCache) {
    adminCache = createClient(url, serviceKey, baseOptions());
  }
  return adminCache;
}

function getUserClient(accessToken) {
  const { url, anonKey } = requireAuthConfig();
  return createClient(url, anonKey, {
    ...baseOptions(),
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

const claimsCache = new Map();

function cacheKey(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function isDuplicateEmailError(error) {
  const text = `${error?.code ?? ''} ${error?.message ?? ''} ${error?.msg ?? ''}`.toLowerCase();
  return (
    text.includes('already registered') ||
    text.includes('already been registered') ||
    text.includes('user_already_exists') ||
    text.includes('email_exists') ||
    text.includes('duplicate key')
  );
}

function mapAuthError(error, fallback = 'Não foi possível concluir a operação.') {
  const code = String(error?.code ?? '');
  const message = String(error?.message ?? '');
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message)) {
    return new AuthServiceError('Confirme seu e-mail antes de entrar.', 403, 'email_not_confirmed');
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return new AuthServiceError('E-mail/usuário ou senha incorretos.', 401, 'invalid_credentials');
  }
  if (code === 'weak_password' || /password should be at least|password is too weak/i.test(message)) {
    return new AuthServiceError('Escolha uma senha mais forte (mínimo de 10 caracteres).', 422, 'weak_password');
  }
  if (code === 'over_request_rate_limit' || /rate limit/i.test(message)) {
    return new AuthServiceError('Muitas tentativas no serviço de autenticação. Aguarde alguns minutos.', 429, 'rate_limited');
  }
  return new AuthServiceError(fallback, 502, code || 'auth_error');
}

/**
 * Implementação real do provedor de autenticação/armazenamento via Supabase.
 * O navegador nunca recebe estas chaves: tudo passa pelo backend (BFF).
 */
export function createSupabaseProvider() {
  return {
    mode: 'supabase',

    async signUp({ email, password, metadata, emailRedirectTo }) {
      const client = getAnonClient();
      const { data, error } = await client.auth.signUp({
        email,
        password,
        options: {
          data: metadata,
          ...(emailRedirectTo ? { emailRedirectTo } : {}),
        },
      });
      if (error) {
        if (isDuplicateEmailError(error)) {
          throw new AuthServiceError('duplicate_account', 409, 'duplicate_account');
        }
        throw mapAuthError(error, 'Não foi possível criar a conta agora.');
      }
      if (!data?.user) {
        throw new AuthServiceError('Não foi possível criar a conta agora.', 502, 'signup_failed');
      }
      const identities = Array.isArray(data.user.identities) ? data.user.identities : null;
      if (identities && identities.length === 0) {
        throw new AuthServiceError('duplicate_account', 409, 'duplicate_account');
      }
      return {
        session: data.session ?? null,
        user: data.user,
        needsEmailConfirmation: !data.session,
      };
    },

    async signInWithPassword(email, password) {
      const client = getAnonClient();
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error || !data?.session || !data?.user) throw mapAuthError(error);
      return { session: data.session, user: data.user };
    },

    async verifyOtp({ tokenHash, type }) {
      const client = getAnonClient();
      const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type });
      if (error || !data?.session || !data?.user) {
        throw new AuthServiceError('Link inválido ou expirado.', 400, 'invalid_link');
      }
      return { session: data.session, user: data.user };
    },

    async refreshSession(refreshToken) {
      const { url, anonKey } = requireAuthConfig();
      let response;
      try {
        response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
          method: 'POST',
          headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refresh_token: refreshToken }),
          signal: AbortSignal.timeout(10_000),
        });
      } catch {
        return { session: null, invalid: false, networkError: true };
      }
      if (!response.ok) {
        return { session: null, invalid: response.status === 400 || response.status === 401 || response.status === 422 };
      }
      try {
        const data = await response.json();
        if (!data?.access_token || !data?.refresh_token) return { session: null, invalid: true };
        return {
          session: {
            access_token: data.access_token,
            refresh_token: data.refresh_token,
            expires_in: data.expires_in,
            expires_at: data.expires_at,
            user: data.user,
          },
          invalid: false,
        };
      } catch {
        return { session: null, invalid: false, networkError: true };
      }
    },

    async verifyAccessToken(accessToken) {
      if (!accessToken) throw new AuthServiceError('Sessão inválida.', 401, 'invalid_token');
      const key = cacheKey(accessToken);
      const now = Date.now();
      const cached = claimsCache.get(key);
      if (cached && cached.expiresAt > now) return cached.claims;
      const client = getAnonClient();
      const { data, error } = await client.auth.getClaims(accessToken);
      const claims = data?.claims;
      if (error || !claims?.sub) throw new AuthServiceError('Sessão inválida.', 401, 'invalid_token');
      const expMs = Number(claims.exp) * 1000;
      const expiresAt = Math.min(Number.isFinite(expMs) ? expMs : now + 30_000, now + 60_000);
      if (claimsCache.size > 500) claimsCache.clear();
      claimsCache.set(key, { claims, expiresAt });
      return claims;
    },

    async signOut(accessToken, scope = 'local') {
      if (!accessToken) return { ok: true };
      const admin = getAdminClient();
      const { error } = await admin.auth.admin.signOut(accessToken, scope);
      if (error) throw new AuthServiceError('Não foi possível encerrar a sessão no serviço de autenticação.', 502, 'signout_failed');
      return { ok: true };
    },

    async updatePassword(userId, password) {
      const admin = getAdminClient();
      const { error } = await admin.auth.admin.updateUserById(userId, { password });
      if (error) throw mapAuthError(error, 'Não foi possível atualizar a senha agora.');
      return { ok: true };
    },

    async sendRecovery(email, redirectTo) {
      const client = getAnonClient();
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo,
      });
      if (error && error.status === 429) throw mapAuthError(error);
      return { ok: true };
    },

    async resendSignup(email, emailRedirectTo) {
      const client = getAnonClient();
      const { error } = await client.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo },
      });
      if (error && error.status === 429) throw mapAuthError(error);
      return { ok: true };
    },

    async uploadAvatar(accessToken, objectPath, buffer, mime) {
      const client = getUserClient(accessToken);
      const { error } = await client.storage.from(AVATAR_BUCKET).upload(objectPath, buffer, {
        contentType: mime,
        cacheControl: '31536000',
        upsert: false,
      });
      if (error) {
        throw new AuthServiceError('Não foi possível enviar a imagem agora. Tente novamente.', 502, 'avatar_upload_failed');
      }
      return { ok: true };
    },

    async deleteAvatar(accessToken, objectPath) {
      if (!objectPath) return { ok: true };
      try {
        const client = getUserClient(accessToken);
        await client.storage.from(AVATAR_BUCKET).remove([objectPath]);
      } catch {
        /* remoção best-effort */
      }
      return { ok: true };
    },
  };
}

let supabaseProvider = null;

export function getSupabaseProvider() {
  if (!supabaseProvider) supabaseProvider = createSupabaseProvider();
  return supabaseProvider;
}

export function resetSupabaseClientsForTests() {
  anonCache = null;
  adminCache = null;
  cachedConfigKey = '';
  claimsCache.clear();
  supabaseProvider = null;
}
