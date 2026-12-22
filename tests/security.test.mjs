import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createTestDb,
  createFakeProvider,
  installTestEnvironment,
  uninstallTestEnvironment,
  startServer,
  jsonRequest,
  clearRateLimits,
} from './pglite-server.mjs';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

async function withApp(fn, options = {}) {
  const db = await createTestDb();
  const provider = createFakeProvider(db, options);
  installTestEnvironment({ db, provider });
  const server = await startServer();
  try {
    await fn({ db, provider, base: server.base });
  } finally {
    await server.close();
    uninstallTestEnvironment();
    await db.close();
  }
}

async function login(base, loginValue, password) {
  const result = await jsonRequest(base, '/api/auth/login', {
    method: 'POST',
    body: { login: loginValue, password },
  });
  assert.equal(result.status, 200, `login falhou: ${result.text}`);
  assert.ok(result.cookie, 'cookie de sessão esperado');
  return result.cookie;
}

test('API: listas privadas não vazam no feed nem em acesso direto', async () => {
  await withApp(async ({ db, provider, base }) => {
    const owner = await provider.seedUser({ username: 'owner', displayName: 'Owner', email: 'owner@example.com', password: 'senha-forte-owner-1' });
    const other = await provider.seedUser({ username: 'other', displayName: 'Other', email: 'other@example.com', password: 'senha-forte-other-1' });
    const album = await db.query("insert into public.albums (slug, title, release_date) values ('album-a', 'Album A', '2020-01-01') returning id");
    const albumId = album.rows[0].id;
    const privateList = await db.query(
      "insert into public.lists (user_id, title, description, is_public) values ($1, 'Lista secreta', 'privada', false) returning id",
      [owner.id]
    );
    const privateId = privateList.rows[0].id;
    await db.query('insert into public.list_items (list_id, album_id, position) values ($1, $2, 1)', [privateId, albumId]);
    await db.query("insert into public.activities (user_id, type, list_id) values ($1, 'listed', $2)", [owner.id, privateId]);
    const publicList = await db.query(
      "insert into public.lists (user_id, title, description, is_public) values ($1, 'Lista pública', 'aberta', true) returning id",
      [owner.id]
    );
    const publicId = publicList.rows[0].id;
    await db.query('insert into public.list_items (list_id, album_id, position) values ($1, $2, 1)', [publicId, albumId]);
    await db.query("insert into public.activities (user_id, type, list_id) values ($1, 'listed', $2)", [owner.id, publicId]);

    const otherCookie = await login(base, 'other', 'senha-forte-other-1');
    const feed = await jsonRequest(base, '/api/me/feed', { cookie: otherCookie });
    assert.equal(feed.status, 200);
    assert.equal(feed.json.scope, 'global');
    assert.ok(feed.json.items.every((item) => item.list?.isPublic !== false));
    assert.ok(!feed.json.items.some((item) => item.list?.title === 'Lista secreta'));
    assert.ok(feed.json.items.some((item) => item.list?.title === 'Lista pública'));

    const direct = await jsonRequest(base, `/api/lists/${privateId}`, { cookie: otherCookie });
    assert.equal(direct.status, 404);

    const ownerCookie = await login(base, 'owner', 'senha-forte-owner-1');
    const ownerFeed = await jsonRequest(base, '/api/me/feed', { cookie: ownerCookie });
    assert.ok(ownerFeed.json.items.some((item) => item.list?.title === 'Lista secreta'));
    const ownerDirect = await jsonRequest(base, `/api/lists/${privateId}`, { cookie: ownerCookie });
    assert.equal(ownerDirect.status, 200);
    assert.equal(ownerDirect.json.list.isPublic, false);
  });
});

test('API: cadastro exige senha forte, confirma e-mail e não enumera conta', async () => {
  await withApp(async ({ provider, base }) => {
    const weak = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'novo', displayName: 'Novo', email: 'novo@example.com', password: 'sulco1234' },
    });
    assert.equal(weak.status, 422);

    const strong = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'novo', displayName: 'Novo', email: 'novo@example.com', password: 'uma-senha-bem-longa' },
    });
    assert.equal(strong.status, 201, strong.text);
    assert.equal(strong.json.needsEmailConfirmation, true);
    assert.equal(strong.cookie, null);
    assert.equal(strong.json.user.username, 'novo');
    assert.equal(typeof strong.json.user.id, 'string');

    const confirm = await jsonRequest(
      base,
      `/api/auth/confirm?token_hash=${encodeURIComponent(provider.state.lastSignupToken)}&type=signup&next=/`,
      { redirect: 'manual' }
    );
    assert.equal(confirm.status, 302);
    assert.equal(confirm.res.headers.get('location'), '/');
    assert.ok(confirm.cookie);
    const me = await jsonRequest(base, '/api/auth/me', { cookie: confirm.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.username, 'novo');
    assert.equal(me.json.user.email, 'novo@example.com');
    assert.equal(me.json.demoEnabled, true);

    const dupEmail = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'outro', displayName: 'Outro', email: 'novo@example.com', password: 'outra-senha-bem-longa' },
    });
    const dupUser = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'novo', displayName: 'Outro', email: 'outro@example.com', password: 'outra-senha-bem-longa' },
    });
    assert.equal(dupEmail.status, 409);
    assert.equal(dupUser.status, 409);
    assert.equal(dupEmail.json.error, dupUser.json.error);

    const reserved = await jsonRequest(base, '/api/auth/register', {
      method: 'POST',
      body: { username: 'admin', displayName: 'Admin', email: 'admin@example.com', password: 'outra-senha-bem-longa' },
    });
    assert.equal(reserved.status, 422);

    const invalidLink = await jsonRequest(base, '/api/auth/confirm?token_hash=nao-existe&type=signup', { redirect: 'manual' });
    assert.equal(invalidLink.status, 302);
    assert.match(invalidLink.res.headers.get('location') ?? '', /^\/confirmar-email\?erro=link-invalido/);
  });
});

test('API: login por usuário/e-mail, cookie seguro, logout e demo desligável', async () => {
  await withApp(async ({ provider, base }) => {
    await provider.seedUser({ username: 'alice', displayName: 'Alice', email: 'alice@example.com', password: 'senha-forte-alice-1' });

    const loginRes = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { login: '@alice', password: 'senha-forte-alice-1' },
    });
    assert.equal(loginRes.status, 200, loginRes.text);
    const rawCookie = loginRes.res.headers.getSetCookie().find((c) => c.startsWith('sulco_auth='));
    assert.match(rawCookie, /HttpOnly/i);
    assert.match(rawCookie, /SameSite=Lax/i);
    const cookie = loginRes.cookie;

    const me = await jsonRequest(base, '/api/auth/me', { cookie });
    assert.equal(me.json.user.username, 'alice');
    assert.equal(me.json.user.email, 'alice@example.com');

    const wrong = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { login: 'alice@example.com', password: 'senha-errada-qualquer' },
    });
    assert.equal(wrong.status, 401);

    const prev = process.env.SULCO_DISABLE_DEMO;
    process.env.SULCO_DISABLE_DEMO = 'true';
    try {
      const demo = await jsonRequest(base, '/api/auth/demo', { method: 'POST' });
      assert.equal(demo.status, 404);
      const meDisabled = await jsonRequest(base, '/api/auth/me', { cookie });
      assert.equal(meDisabled.json.demoEnabled, false);
    } finally {
      if (prev === undefined) delete process.env.SULCO_DISABLE_DEMO;
      else process.env.SULCO_DISABLE_DEMO = prev;
    }

    const logout = await jsonRequest(base, '/api/auth/logout', { method: 'POST', cookie });
    assert.equal(logout.status, 200);
    const afterLogout = await jsonRequest(base, '/api/auth/me', { cookie });
    assert.equal(afterLogout.status, 200);
    assert.equal(afterLogout.json.user, null);
  });
});

test('API: rate limiting de login é compartilhado entre instâncias', async () => {
  await withApp(async ({ db, provider, base }) => {
    await provider.seedUser({ username: 'alvo', displayName: 'Alvo', email: 'alvo@example.com', password: 'senha-forte-alvo-1' });
    const second = await startServer();
    try {
      for (let i = 0; i < 10; i += 1) {
        const attempt = await jsonRequest(base, '/api/auth/login', {
          method: 'POST',
          body: { login: 'inexistente', password: 'qualquer-senha' },
        });
        assert.equal(attempt.status, 401);
      }
      const blocked = await jsonRequest(second.base, '/api/auth/login', {
        method: 'POST',
        body: { login: 'inexistente', password: 'qualquer-senha' },
      });
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.res.headers.get('retry-after')) > 0);
      const rows = await db.query('select key, count from private.rate_limits');
      assert.ok(rows.rows.some((r) => r.key.startsWith('login:') && r.key.endsWith(':inexistente')));

      // Limpar o contador permite tentar novamente.
      await clearRateLimits(db);
      const retry = await jsonRequest(second.base, '/api/auth/login', {
        method: 'POST',
        body: { login: 'inexistente', password: 'qualquer-senha' },
      });
      assert.equal(retry.status, 401);
    } finally {
      await second.close();
    }
  });
});

test('API: headers de segurança, CSP para avatares Supabase e bloqueio de Origin cross-site', async () => {
  await withApp(async ({ base }) => {
    const health = await jsonRequest(base, '/api/health');
    assert.equal(health.status, 200);
    const csp = health.res.headers.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /img-src[^;]*https:\/\/\*\.supabase\.co/);
    assert.equal(health.res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.res.headers.get('x-frame-options'), 'DENY');
    assert.match(health.res.headers.get('strict-transport-security') ?? '', /max-age=/);

    const crossSite = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
      body: { login: 'x', password: 'y' },
    });
    assert.equal(crossSite.status, 403);
  });
});

test('API: recuperação de senha, redefinição com sessão recovery e troca de senha', async () => {
  await withApp(async ({ provider, base }) => {
    await provider.seedUser({ username: 'carol', displayName: 'Carol', email: 'carol@example.com', password: 'senha-antiga-forte-1' });

    const unknown = await jsonRequest(base, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'ninguem@example.com' },
    });
    assert.equal(unknown.status, 200);
    assert.match(unknown.json.message, /Se existir uma conta/i);

    const forgot = await jsonRequest(base, '/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'carol@example.com' },
    });
    assert.equal(forgot.status, 200);
    assert.ok(provider.state.lastRecoveryToken);
    assert.equal(provider.state.calls.recovery.at(-1).email, 'carol@example.com');

    const confirm = await jsonRequest(
      base,
      `/api/auth/confirm?token_hash=${encodeURIComponent(provider.state.lastRecoveryToken)}&type=recovery&next=/redefinir-senha`,
      { redirect: 'manual' }
    );
    assert.equal(confirm.status, 302);
    assert.equal(confirm.res.headers.get('location'), '/redefinir-senha');
    assert.ok(confirm.cookie);
    const recoveryMe = await jsonRequest(base, '/api/auth/me', { cookie: confirm.cookie });
    assert.equal(recoveryMe.json.recovery, true);

    const weakReset = await jsonRequest(base, '/api/auth/reset-password', {
      method: 'POST',
      cookie: confirm.cookie,
      body: { password: 'sulco1234' },
    });
    assert.equal(weakReset.status, 422);

    const reset = await jsonRequest(base, '/api/auth/reset-password', {
      method: 'POST',
      cookie: confirm.cookie,
      body: { password: 'senha-nova-super-forte-2' },
    });
    assert.equal(reset.status, 200, reset.text);
    if (reset.cookie) {
      const payload = JSON.parse(Buffer.from(reset.cookie.split('=')[1], 'base64url').toString('utf8'));
      assert.equal(payload.rc, undefined);
    }

    // Login normal não pode usar /auth/reset-password sem sessão de recuperação.
    const normalCookie = await login(base, 'carol', 'senha-nova-super-forte-2');
    const normalMe = await jsonRequest(base, '/api/auth/me', { cookie: normalCookie });
    assert.equal(normalMe.json.recovery, false);
    const forbidden = await jsonRequest(base, '/api/auth/reset-password', {
      method: 'POST',
      cookie: normalCookie,
      body: { password: 'outra-senha-super-forte-3' },
    });
    assert.equal(forbidden.status, 403);

    const wrongCurrent = await jsonRequest(base, '/api/auth/change-password', {
      method: 'POST',
      cookie: normalCookie,
      body: { currentPassword: 'senha-errada-12345', newPassword: 'outra-senha-super-forte-3' },
    });
    assert.equal(wrongCurrent.status, 401);

    const changed = await jsonRequest(base, '/api/auth/change-password', {
      method: 'POST',
      cookie: normalCookie,
      body: { currentPassword: 'senha-nova-super-forte-2', newPassword: 'outra-senha-super-forte-3' },
    });
    assert.equal(changed.status, 200, changed.text);

    const oldLogin = await jsonRequest(base, '/api/auth/login', {
      method: 'POST',
      body: { login: 'carol', password: 'senha-nova-super-forte-2' },
    });
    assert.equal(oldLogin.status, 401);
    await login(base, 'carol', 'outra-senha-super-forte-3');
  });
});

test('API: avatar valida tipo magic bytes/tamanho, envia ao Storage e remove o anterior', async () => {
  await withApp(async ({ provider, base }) => {
    const dave = await provider.seedUser({ username: 'dave', displayName: 'Dave', email: 'dave@example.com', password: 'senha-forte-dave-1' });
    const prevUrl = process.env.SUPABASE_URL;
    process.env.SUPABASE_URL = 'https://test.supabase.co';
    try {
      const cookie = await login(base, 'dave', 'senha-forte-dave-1');

      const unauth = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        rawBody: PNG_BYTES,
        contentType: 'image/png',
      });
      assert.equal(unauth.status, 401);

      const first = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        cookie,
        rawBody: PNG_BYTES,
        contentType: 'image/png',
      });
      assert.equal(first.status, 200, first.text);
      assert.match(first.json.user.avatarUrl, new RegExp(`^https://test\\.supabase\\.co/storage/v1/object/public/avatars/${dave.id}/avatar-.*\\.png$`));
      assert.equal(provider.state.uploads.size, 1);
      const firstPath = [...provider.state.uploads.keys()][0];

      const secondBytes = Buffer.concat([PNG_BYTES, Buffer.alloc(32)]);
      const second = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        cookie,
        rawBody: secondBytes,
        contentType: 'image/png',
      });
      assert.equal(second.status, 200, second.text);
      assert.equal(provider.state.uploads.size, 1);
      assert.ok(!provider.state.uploads.has(firstPath));
      assert.ok(second.json.user.avatarUrl);

      const fakeImage = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        cookie,
        rawBody: Buffer.from('nao sou uma imagem de verdade'),
        contentType: 'image/png',
      });
      assert.equal(fakeImage.status, 415);

      const wrongMime = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        cookie,
        rawBody: Buffer.from('texto qualquer'),
        contentType: 'text/plain',
      });
      assert.equal(wrongMime.status, 400);

      const tooBig = await jsonRequest(base, '/api/me/avatar', {
        method: 'POST',
        cookie,
        rawBody: Buffer.concat([PNG_BYTES, Buffer.alloc(2 * 1024 * 1024 + 10)]),
        contentType: 'image/png',
      });
      assert.equal(tooBig.status, 413);

      const removed = await jsonRequest(base, '/api/me/avatar', { method: 'DELETE', cookie });
      assert.equal(removed.status, 200);
      assert.equal(removed.json.user.avatarUrl, null);
      assert.equal(provider.state.uploads.size, 0);
    } finally {
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
    }
  });
});

test('API: diário, favoritos, listas, seguidores e escrita cruzada respeitam RLS', async () => {
  await withApp(async ({ db, provider, base }) => {
    const erin = await provider.seedUser({ username: 'erin', displayName: 'Erin', email: 'erin@example.com', password: 'senha-forte-erin-1' });
    await provider.seedUser({ username: 'frank', displayName: 'Frank', email: 'frank@example.com', password: 'senha-forte-frank-1' });
    const albumRes = await db.query("insert into public.albums (slug, title, release_date) values ('album-b', 'Album B', '2021-05-01') returning id");
    const albumId = albumRes.rows[0].id;
    const erinCookie = await login(base, 'erin', 'senha-forte-erin-1');
    const frankCookie = await login(base, 'frank', 'senha-forte-frank-1');

    const entryRes = await jsonRequest(base, `/api/albums/${albumId}/entries`, {
      method: 'POST',
      cookie: erinCookie,
      body: { listenedOn: '2026-01-15', rating: 4.5, review: 'Um disco excelente para testar.' },
    });
    assert.equal(entryRes.status, 201, entryRes.text);
    const entryId = entryRes.json.entry.id;
    assert.equal(entryRes.json.entry.user.id, erin.id);

    const fav = await jsonRequest(base, `/api/albums/${albumId}/favorite`, { method: 'POST', cookie: erinCookie });
    assert.equal(fav.status, 200);
    assert.equal(fav.json.active, true);

    const privateRes = await jsonRequest(base, '/api/lists', {
      method: 'POST',
      cookie: erinCookie,
      body: { title: 'Minha lista privada', isPublic: false },
    });
    assert.equal(privateRes.status, 201, privateRes.text);
    const privateId = privateRes.json.list.id;
    const addItem = await jsonRequest(base, `/api/lists/${privateId}/items`, {
      method: 'POST',
      cookie: erinCookie,
      body: { albumId },
    });
    assert.equal(addItem.status, 201, addItem.text);
    assert.equal(addItem.json.list.items.length, 1);

    const publicRes = await jsonRequest(base, '/api/lists', {
      method: 'POST',
      cookie: erinCookie,
      body: { title: 'Lista aberta da Erin', isPublic: true },
    });
    const publicId = publicRes.json.list.id;

    const follow = await jsonRequest(base, `/api/users/${erin.id}/follow`, { method: 'POST', cookie: frankCookie });
    assert.equal(follow.status, 200);
    assert.equal(follow.json.following, true);

    const likeEntry = await jsonRequest(base, `/api/entries/${entryId}/like`, { method: 'POST', cookie: frankCookie });
    assert.equal(likeEntry.status, 200);
    assert.equal(likeEntry.json.liked, true);
    assert.equal(likeEntry.json.likeCount, 1);

    const likeList = await jsonRequest(base, `/api/lists/${publicId}/like`, { method: 'POST', cookie: frankCookie });
    assert.equal(likeList.json.liked, true);
    assert.equal(likeList.json.likesCount, 1);
    const likePrivate = await jsonRequest(base, `/api/lists/${privateId}/like`, { method: 'POST', cookie: frankCookie });
    assert.equal(likePrivate.status, 404);

    const directPrivate = await jsonRequest(base, `/api/lists/${privateId}`, { cookie: frankCookie });
    assert.equal(directPrivate.status, 404);

    const popular = await jsonRequest(base, '/api/lists?filter=popular', { cookie: frankCookie });
    assert.ok(!popular.json.items.some((item) => item.id === privateId));
    assert.ok(popular.json.items.some((item) => item.id === publicId));

    const mine = await jsonRequest(base, '/api/lists?filter=mine', { cookie: erinCookie });
    assert.equal(mine.json.items.length, 2);

    const editOtherEntry = await jsonRequest(base, `/api/entries/${entryId}`, {
      method: 'PATCH',
      cookie: frankCookie,
      body: { review: 'tentativa de alteração' },
    });
    assert.equal(editOtherEntry.status, 403);

    const editOtherList = await jsonRequest(base, `/api/lists/${publicId}`, {
      method: 'PATCH',
      cookie: frankCookie,
      body: { title: 'Lista sequestrada' },
    });
    assert.equal(editOtherList.status, 403);

    const frankFeed = await jsonRequest(base, '/api/me/feed', { cookie: frankCookie });
    assert.equal(frankFeed.json.scope, 'following');
    assert.ok(!frankFeed.json.items.some((item) => item.list?.title === 'Minha lista privada'));
    assert.ok(frankFeed.json.items.some((item) => item.entry?.id === entryId));
    assert.ok(frankFeed.json.suggestions.some((u) => u.username === 'erin') === false);

    const erinProfile = await jsonRequest(base, '/api/users/erin', { cookie: frankCookie });
    assert.equal(erinProfile.status, 200, erinProfile.text);
    assert.equal(erinProfile.json.profile.id, erin.id);
    assert.equal(erinProfile.json.profile.isFollowing, true);
    assert.equal(erinProfile.json.followers.length, 1);
    assert.equal(erinProfile.json.stats.totals.listens, 1);

    const frankProfile = await jsonRequest(base, '/api/users/frank', { cookie: frankCookie });
    assert.equal(frankProfile.json.profile.isSelf, true);
  });
});
