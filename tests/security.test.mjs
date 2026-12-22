import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.mjs';
import { getFeedItems, getListSummary } from '../server/helpers.mjs';
import { createSession, hashPassword } from '../server/auth.mjs';
import { createApp } from '../server/app.mjs';

function buildDb() {
  const db = openDb(':memory:');
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO albums (slug, title, created_at, updated_at) VALUES ('test-album', 'Test Album', ?, ?)"
  ).run(now, now);
  const insertUser = db.prepare(
    'INSERT INTO users (username, email, display_name, password_hash, bio, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const ownerId = Number(insertUser.run('owner', 'owner@example.com', 'Owner', hashPassword('senha-forte-123'), '', 'coral', now).lastInsertRowid);
  const otherId = Number(insertUser.run('other', 'other@example.com', 'Other', hashPassword('senha-forte-456'), '', 'sky', now).lastInsertRowid);
  const listRes = db
    .prepare(
      'INSERT INTO lists (user_id, title, description, is_public, is_ranked, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(ownerId, 'Lista secreta', 'privada', 0, 0, now, now);
  const listId = Number(listRes.lastInsertRowid);
  db.prepare('INSERT INTO list_items (list_id, album_id, position, added_at) VALUES (?, 1, 1, ?)').run(listId, now);
  db.prepare(
    "INSERT INTO activities (user_id, type, list_id, created_at) VALUES (?, 'listed', ?, ?)"
  ).run(ownerId, listId, now);
  const publicRes = db
    .prepare(
      'INSERT INTO lists (user_id, title, description, is_public, is_ranked, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(ownerId, 'Lista pública', 'aberta', 1, 0, now, now);
  const publicId = Number(publicRes.lastInsertRowid);
  db.prepare(
    "INSERT INTO activities (user_id, type, list_id, created_at) VALUES (?, 'listed', ?, ?)"
  ).run(ownerId, publicId, now);
  return { db, ownerId, otherId, listId, publicId };
}

test('getListSummary nunca expõe lista privada para quem não é o dono', () => {
  const { db, ownerId, otherId, listId } = buildDb();
  try {
    const row = db.prepare('SELECT * FROM lists WHERE id = ?').get(listId);
    assert.equal(getListSummary(db, row, otherId), null);
    assert.equal(getListSummary(db, row, null), null);
    const mine = getListSummary(db, row, ownerId);
    assert.equal(mine.title, 'Lista secreta');
    assert.equal(mine.isPublic, false);
  } finally {
    db.close();
  }
});

test('getFeedItems omite atividades de listas privadas para terceiros', () => {
  const { db, ownerId, otherId } = buildDb();
  try {
    const forOther = getFeedItems(db, otherId, { limit: 30 });
    assert.equal(forOther.items.length, 1);
    assert.equal(forOther.items[0].list.title, 'Lista pública');
    assert.ok(forOther.items.every((item) => item.list?.isPublic));

    const forOwner = getFeedItems(db, ownerId, { limit: 30 });
    assert.equal(forOwner.items.length, 2);
    assert.ok(forOwner.items.some((item) => item.list?.title === 'Lista secreta'));
  } finally {
    db.close();
  }
});

async function withServer(db, fn) {
  const app = createApp(db, { distDir: null });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('API: cadastro exige senha forte (mín. 10) e não enumera e-mail/usuário', async () => {
  const db = openDb(':memory:');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO albums (slug, title, created_at, updated_at) VALUES ('a', 'A', ?, ?)").run(now, now);
  try {
    await withServer(db, async (base) => {
      const weak = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'novo', displayName: 'Novo', email: 'novo@example.com', password: 'sulco1234' }),
      });
      assert.equal(weak.status, 422);

      const strong = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'novo', displayName: 'Novo', email: 'novo@example.com', password: 'uma-senha-bem-longa' }),
      });
      assert.equal(strong.status, 201);
      assert.match(strong.headers.get('content-type') ?? '', /application\/json/);

      const dupEmail = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'outro', displayName: 'Outro', email: 'novo@example.com', password: 'outra-senha-bem-longa' }),
      });
      const dupUser = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'novo', displayName: 'Outro', email: 'outro@example.com', password: 'outra-senha-bem-longa' }),
      });
      assert.equal(dupEmail.status, 409);
      assert.equal(dupUser.status, 409);
      assert.equal((await dupEmail.json()).error, (await dupUser.json()).error);
    });
  } finally {
    db.close();
  }
});

test('API: headers de segurança, bloqueio de Origin cross-site e demo desligável', async () => {
  const db = openDb(':memory:');
  const now = new Date().toISOString();
  db.prepare("INSERT INTO albums (slug, title, created_at, updated_at) VALUES ('a', 'A', ?, ?)").run(now, now);
  process.env.SULCO_DISABLE_DEMO = 'true';
  try {
    await withServer(db, async (base) => {
      const health = await fetch(`${base}/api/health`);
      assert.equal(health.status, 200);
      assert.match(health.headers.get('content-security-policy') ?? '', /default-src 'self'/);
      assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(health.headers.get('x-frame-options'), 'DENY');
      assert.match(health.headers.get('strict-transport-security') ?? '', /max-age=/);

      const crossSite = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
        body: JSON.stringify({ login: 'x', password: 'y' }),
      });
      assert.equal(crossSite.status, 403);

      const demo = await fetch(`${base}/api/auth/demo`, { method: 'POST' });
      assert.equal(demo.status, 404);
    });
  } finally {
    delete process.env.SULCO_DISABLE_DEMO;
    db.close();
  }
});

test('API: feed não vaza lista privada de outro usuário', async () => {
  const { db, ownerId, otherId } = buildDb();
  try {
    await withServer(db, async (base) => {
      const session = createSession(db, otherId);
      const res = await fetch(`${base}/api/me/feed`, { headers: { Cookie: `sulco_session=${session.token}` } });
      assert.equal(res.status, 200);
      const payload = await res.json();
      assert.ok(payload.items.every((item) => item.list?.isPublic !== false));
      assert.ok(!payload.items.some((item) => item.list?.title === 'Lista secreta'));

      const ownerSession = createSession(db, ownerId);
      const ownerRes = await fetch(`${base}/api/me/feed`, { headers: { Cookie: `sulco_session=${ownerSession.token}` } });
      const ownerPayload = await ownerRes.json();
      assert.ok(ownerPayload.items.some((item) => item.list?.title === 'Lista secreta'));

      // Lista privada direta continua 404 para terceiros.
      const privateId = db.prepare("SELECT id FROM lists WHERE title = 'Lista secreta'").get().id;
      const direct = await fetch(`${base}/api/lists/${privateId}`, { headers: { Cookie: `sulco_session=${session.token}` } });
      assert.equal(direct.status, 404);
    });
  } finally {
    db.close();
  }
});
