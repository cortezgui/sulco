import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDb, createPglitePool, uninstallTestEnvironment } from './pglite-server.mjs';
import { setPoolForTests } from '../server/db.mjs';
import { importCatalogPg } from '../scripts/import-catalog-pg.mjs';
import { seedSupabase } from '../scripts/seed-supabase.mjs';
import { makeAlbum, makeSecondAlbum } from './fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function wrapDb(db) {
  return {
    async query(sql, params) {
      const result = await db.query(sql, params);
      if (!result?.rows) return result;
      const rows = result.rows.map((row) => {
        const out = {};
        for (const field of result.fields ?? []) {
          let value = row[field.name];
          if (field.dataTypeID === 1082 && value instanceof Date) value = value.toISOString().slice(0, 10);
          else if (field.dataTypeID === 1700 && typeof value === 'string') value = Number.parseFloat(value);
          out[field.name] = value;
        }
        return out;
      });
      return { ...result, rows };
    },
  };
}

function createFakeAdmin(db) {
  const users = new Map();
  return {
    auth: {
      admin: {
        async listUsers() {
          return { data: { users: [...users.values()] }, error: null };
        },
        async createUser({ email, password, user_metadata, email_confirm }) {
          assert.equal(email_confirm, true);
          const id = crypto.randomUUID();
          await db.query('INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ($1, $2, $3::jsonb)', [
            id,
            email,
            JSON.stringify(user_metadata),
          ]);
          const user = { id, email, password, user_metadata };
          users.set(email.toLowerCase(), user);
          return { data: { user }, error: null };
        },
        async updateUserById(id, attrs) {
          for (const user of users.values()) {
            if (user.id === id) Object.assign(user, attrs);
          }
          return { data: { user: { id } }, error: null };
        },
      },
    },
  };
}

test('seedSupabase cria 12 personas, dados sociais e é idempotente/forçável', async () => {
  const db = await createTestDb();
  try {
    const client = wrapDb(db);
    await importCatalogPg(client, { catalog: [makeAlbum(), makeSecondAlbum()] });
    setPoolForTests(createPglitePool(db));

    const logs = [];
    const admin = createFakeAdmin(db);
    const result = await seedSupabase({ adminClient: admin, log: (m) => logs.push(m) });
    assert.equal(result.skipped, false);
    assert.equal(result.stats.users, 12);
    assert.equal(result.loginEnabled, true);
    assert.ok(result.missingSlugs.length > 0, 'catálogo fixture não tem todos os slugs do seed');

    const userCount = await db.query('SELECT COUNT(*)::int AS c FROM public.users');
    assert.equal(userCount.rows[0].c, 12);
    const marina = await db.query("SELECT * FROM public.users WHERE username = 'marina'");
    assert.equal(marina.rows.length, 1);
    assert.equal(marina.rows[0].display_name, 'Marina Duarte');
    const entries = await db.query('SELECT COUNT(*)::int AS c FROM public.diary_entries');
    assert.ok(entries.rows[0].c >= 2);
    const orphanActivities = await db.query(
      `SELECT COUNT(*)::int AS c FROM public.activities a
       LEFT JOIN public.users u ON u.id = a.user_id WHERE u.id IS NULL`
    );
    assert.equal(orphanActivities.rows[0].c, 0);
    const privateListActivities = await db.query(
      `SELECT COUNT(*)::int AS c FROM public.activities a
       JOIN public.lists l ON l.id = a.list_id
       WHERE a.type = 'listed' AND l.is_public = false`
    );
    assert.equal(privateListActivities.rows[0].c, 0);
    const selfFollows = await db.query('SELECT COUNT(*)::int AS c FROM public.follows WHERE follower_id = following_id');
    assert.equal(selfFollows.rows[0].c, 0);
    const meta = await db.query("SELECT value FROM public.meta WHERE key = 'demo_account'");
    assert.equal(meta.rows[0].value, 'marina');

    // Rodar novamente sem --force não duplica dados.
    const second = await seedSupabase({ adminClient: admin });
    assert.equal(second.skipped, true);

    // --force recria dados sociais sem duplicar.
    const beforeEntries = entries.rows[0].c;
    const forced = await seedSupabase({ adminClient: admin, force: true });
    assert.equal(forced.skipped, false);
    const after = await db.query('SELECT COUNT(*)::int AS c FROM public.diary_entries');
    assert.equal(after.rows[0].c, beforeEntries);
    const usersAfter = await db.query('SELECT COUNT(*)::int AS c FROM public.users');
    assert.equal(usersAfter.rows[0].c, 12);
    assert.ok(logs.some((l) => l.includes('Seed social concluído')));
  } finally {
    setPoolForTests(null);
    uninstallTestEnvironment();
    await db.close();
  }
});

test('seedSupabase recusa produção sem --allow-production e desabilita login demo em produção', async () => {
  const db = await createTestDb();
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercelEnv = process.env.VERCEL_ENV;
  try {
    const client = wrapDb(db);
    await importCatalogPg(client, { catalog: [makeAlbum(), makeSecondAlbum()] });
    setPoolForTests(createPglitePool(db));
    const admin = createFakeAdmin(db);

    process.env.NODE_ENV = 'production';
    delete process.env.VERCEL_ENV;
    await assert.rejects(() => seedSupabase({ adminClient: admin }), /produção/i);

    const result = await seedSupabase({ adminClient: admin, allowProduction: true });
    assert.equal(result.skipped, false);
    assert.equal(result.loginEnabled, false);
    const meta = await db.query("SELECT value FROM public.meta WHERE key = 'demo_account'");
    assert.equal(meta.rows[0].value, 'disabled');
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousVercelEnv;
    setPoolForTests(null);
    uninstallTestEnvironment();
    await db.close();
  }
});

test('seedSupabase exige catálogo importado', async () => {
  const db = await createTestDb();
  try {
    setPoolForTests(createPglitePool(db));
    const admin = createFakeAdmin(db);
    await assert.rejects(() => seedSupabase({ adminClient: admin }), /Catálogo vazio/);
  } finally {
    setPoolForTests(null);
    uninstallTestEnvironment();
    await db.close();
  }
});

// Mantém o caminho do arquivo usado apenas para documentar que o teste roda na raiz.
void ROOT;
void fs;
