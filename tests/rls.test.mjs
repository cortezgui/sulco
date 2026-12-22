import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = [
  'supabase/migrations/20261222000100_schema.sql',
  'supabase/migrations/20261222000200_rls_storage.sql',
];

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';

/**
 * Bootstrap mínimo que imita o que o Supabase já fornece (schemas auth/storage,
 * auth.uid(), papéis anon/authenticated) para validar migrations e RLS em um
 * PostgreSQL real (PGlite/WASM) sem depender do projeto remoto.
 */
async function createTestDb() {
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

async function asRole(db, role, userId, fn) {
  await db.exec('begin');
  try {
    const claims = userId
      ? { sub: userId, role: 'authenticated', aud: 'authenticated' }
      : { role: 'anon' };
    await db.query(
      "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)",
      [JSON.stringify(claims), userId ?? '']
    );
    await db.exec(`set local role ${role}`);
    return await fn();
  } finally {
    await db.exec('rollback');
  }
}

async function seedFixture(db) {
  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data) values
      ('${USER_A}', 'a@example.com', '{"username":"alice","display_name":"Alice"}'),
      ('${USER_B}', 'b@example.com', '{"username":"bob","display_name":"Bob"}');
    insert into public.albums (id, slug, title) values
      (1, 'album-1', 'Album 1'),
      (2, 'album-2', 'Album 2');
    insert into public.lists (id, user_id, title, description, is_public) values
      (1, '${USER_B}', 'Lista privada do Bob', 'segredo', false),
      (2, '${USER_B}', 'Lista pública do Bob', 'aberta', true);
    insert into public.list_items (list_id, album_id, position) values (1, 1, 1), (2, 2, 1);
    insert into public.activities (user_id, type, list_id) values
      ('${USER_B}', 'listed', 1),
      ('${USER_B}', 'listed', 2);
    insert into public.diary_entries (id, user_id, album_id, listened_on, rating) values
      (1, '${USER_B}', 1, '2026-01-10', 4.5);
    select setval(pg_get_serial_sequence('public.albums', 'id'), (select max(id) from public.albums));
    select setval(pg_get_serial_sequence('public.lists', 'id'), (select max(id) from public.lists));
    select setval(pg_get_serial_sequence('public.list_items', 'id'), (select max(id) from public.list_items));
    select setval(pg_get_serial_sequence('public.activities', 'id'), (select max(id) from public.activities));
    select setval(pg_get_serial_sequence('public.diary_entries', 'id'), (select max(id) from public.diary_entries));
  `);
}

test('migrations: RLS ativa em todas as tabelas públicas e trigger cria perfil', async () => {
  const db = await createTestDb();
  try {
    const { rows } = await db.query(`
      select tablename from pg_tables
      where schemaname = 'public' and rowsecurity = false
      order by tablename
    `);
    // Nenhuma tabela pública sem RLS (a lista deve ser vazia).
    assert.deepEqual(rows.map((r) => r.tablename), []);

    await seedFixture(db);
    const profiles = await db.query('select id, username, display_name, bio, avatar_color from public.users order by username');
    assert.equal(profiles.rows.length, 2);
    assert.equal(profiles.rows[0].username, 'alice');
    assert.equal(profiles.rows[0].bio, '');

    await assert.rejects(
      db.exec(
        `insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x@example.com', '{"username":"x"}')`
      )
    );
  } finally {
    await db.close();
  }
});

test('RLS: perfil só pode ser alterado pelo próprio dono e username é imutável', async () => {
  const db = await createTestDb();
  try {
    await seedFixture(db);
    const result = await asRole(db, 'authenticated', USER_A, async () => {
      const other = await db.query("update public.users set display_name = 'Hackeado' where id = $1 returning id", [USER_B]);
      const own = await db.query("update public.users set display_name = 'Alice Nova' where id = $1 returning id", [USER_A]);
      return { other: other.rows.length, own: own.rows.length };
    });
    assert.equal(result.other, 0);
    assert.equal(result.own, 1);

    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.exec("update public.users set username = 'hacked' where id = '11111111-1111-4111-8111-111111111111'")
      )
    );
    // A tentativa de username foi revertida junto com a transação de teste.
    const { rows } = await db.query('select username from public.users where id = $1', [USER_A]);
    assert.equal(rows[0].username, 'alice');
  } finally {
    await db.close();
  }
});

test('RLS: listas privadas e itens não aparecem para terceiros nem para anônimos', async () => {
  const db = await createTestDb();
  try {
    await seedFixture(db);
    const forA = await asRole(db, 'authenticated', USER_A, async () => {
      const lists = await db.query('select id, title from public.lists order by id');
      const items = await db.query('select list_id, album_id from public.list_items order by list_id');
      const activities = await db.query('select id, list_id from public.activities order by id');
      return { lists: lists.rows, items: items.rows, activities: activities.rows };
    });
    assert.deepEqual(forA.lists.map((l) => l.id), [1 + 1].map(Number).concat([]).length ? [2] : []);
    assert.deepEqual(forA.items.map((i) => i.list_id), [2]);
    assert.deepEqual(forA.activities.map((a) => a.list_id), [2]);

    const forAnon = await asRole(db, 'anon', null, async () => {
      const lists = await db.query('select id from public.lists order by id');
      const items = await db.query('select list_id from public.list_items');
      const activities = await db.query('select list_id from public.activities');
      return { lists: lists.rows.map((r) => r.id), items: items.rows.map((r) => r.list_id), activities: activities.rows.map((r) => r.list_id) };
    });
    assert.deepEqual(forAnon.lists, [2]);
    assert.deepEqual(forAnon.items, [2]);
    assert.deepEqual(forAnon.activities, [2]);

    const forOwner = await asRole(db, 'authenticated', USER_B, async () => {
      const lists = await db.query('select id from public.lists order by id');
      const items = await db.query('select list_id from public.list_items order by list_id');
      return { lists: lists.rows.map((r) => r.id), items: items.rows.map((r) => r.list_id) };
    });
    assert.deepEqual(forOwner.lists, [1, 2]);
    assert.deepEqual(forOwner.items, [1, 2]);
  } finally {
    await db.close();
  }
});

test('RLS: escrita cruzada é bloqueada em listas, itens, diário, favoritos, follows e atividades', async () => {
  const db = await createTestDb();
  try {
    await seedFixture(db);
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.lists (user_id, title) values ($1, 'Lista forjada')", [USER_B])
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.list_items (list_id, album_id, position) values (1, 2, 2)")
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.diary_entries (user_id, album_id, listened_on, rating) values ($1, 1, '2026-02-01', 3)", [USER_B])
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.favorites (user_id, album_id) values ($1, 1)", [USER_B])
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.follows (follower_id, following_id) values ($1, $2)", [USER_B, USER_A])
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into public.activities (user_id, type, list_id) values ($1, 'listed', 2)", [USER_B])
      )
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query(`insert into public.activities (user_id, type, list_id) values ($1, 'listed', 1)`, [USER_A])
      )
    );

    // Escrita do próprio usuário continua funcionando.
    const own = await asRole(db, 'authenticated', USER_A, async () => {
      const list = await db.query("insert into public.lists (user_id, title) values ($1, 'Minha lista') returning id", [USER_A]);
      const entry = await db.query(
        "insert into public.diary_entries (user_id, album_id, listened_on, rating, review) values ($1, 1, '2026-02-01', 4, 'boa') returning id",
        [USER_A]
      );
      const like = await db.query('insert into public.list_likes (list_id, user_id) values (2, $1) returning list_id', [USER_A]);
      return { listId: list.rows[0].id, entryId: entry.rows[0].id, liked: like.rows.length };
    });
    assert.ok(Number(own.listId) > 0);
    assert.ok(Number(own.entryId) > 0);
    assert.equal(own.liked, 1);

    // Outro usuário não pode editar/excluir dados de B (0 linhas afetadas).
    const tamper = await asRole(db, 'authenticated', USER_A, async () => {
      const entry = await db.query("update public.diary_entries set review = 'alterado' where id = 1 returning id");
      const entryDel = await db.query('delete from public.diary_entries where id = 1 returning id');
      const list = await db.query("update public.lists set title = 'alterada' where id = 2 returning id");
      const listDel = await db.query('delete from public.lists where id = 2 returning id');
      const itemDel = await db.query('delete from public.list_items where list_id = 2 returning id');
      return [entry, entryDel, list, listDel, itemDel].map((r) => r.rows.length);
    });
    assert.deepEqual(tamper, [0, 0, 0, 0, 0]);
  } finally {
    await db.close();
  }
});

test('RLS: anônimo só lê; não escreve nada', async () => {
  const db = await createTestDb();
  try {
    await seedFixture(db);
    await assert.rejects(
      asRole(db, 'anon', null, () =>
        db.query("insert into public.lists (user_id, title) values ($1, 'Anon list')", [USER_A])
      )
    );
    await assert.rejects(
      asRole(db, 'anon', null, () =>
        db.query("insert into public.diary_entries (user_id, album_id, listened_on, rating) values ($1, 1, '2026-03-01', 3)", [USER_A])
      )
    );
    await assert.rejects(
      asRole(db, 'anon', null, () => db.query('select * from public.meta'))
    );
    await assert.rejects(
      asRole(db, 'anon', null, () => db.query('select * from private.rate_limits'))
    );
  } finally {
    await db.close();
  }
});

test('Storage: bucket avatars com limite de 2 MB e políticas por pasta do usuário', async () => {
  const db = await createTestDb();
  try {
    await seedFixture(db);

    // Dono grava na própria pasta.
    const ownObj = await asRole(db, 'authenticated', USER_B, () =>
      db.query("insert into storage.objects (bucket_id, name) values ('avatars', $1) returning id", [`${USER_B}/a.png`])
    );
    assert.equal(ownObj.rows.length, 1);

    // Objeto persistido pelo serviço (fora da transação de teste) para testar remoção.
    await db.query("insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${USER_B}/a.png`]);

    // Não pode gravar na pasta de outro usuário.
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${USER_B}/hack.png`])
      )
    );
    // Nem em outro bucket.
    await db.exec("insert into storage.buckets (id, name, public) values ('outro', 'outro', false) on conflict do nothing");
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () =>
        db.query("insert into storage.objects (bucket_id, name) values ('outro', $1)", [`${USER_A}/x.png`])
      )
    );

    // Não pode apagar/alterar objeto de outro; pode apagar o próprio.
    const crossDelete = await asRole(db, 'authenticated', USER_A, () =>
      db.query('delete from storage.objects where bucket_id = $1 and name = $2 returning id', ['avatars', `${USER_B}/a.png`])
    );
    assert.equal(crossDelete.rows.length, 0);
    const ownDelete = await asRole(db, 'authenticated', USER_B, () =>
      db.query('delete from storage.objects where bucket_id = $1 and name = $2 returning id', ['avatars', `${USER_B}/a.png`])
    );
    assert.equal(ownDelete.rows.length, 1);

    // Leitura é pública (bucket público).
    const publicRead = await asRole(db, 'anon', null, () =>
      db.query("select id from storage.objects where bucket_id = 'avatars'")
    );
    // A transação de teste é revertida, então o objeto segue existindo para leitura pública.
    assert.equal(publicRead.rows.length, 1);
  } finally {
    await db.close();
  }
});

test('Storage: bucket público avatars tem limite e MIME types restritos', async () => {
  const db = await createTestDb();
  try {
    const bucket = await db.query("select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'");
    assert.equal(bucket.rows.length, 1);
    assert.equal(bucket.rows[0].public, true);
    assert.equal(Number(bucket.rows[0].file_size_limit), 2097152);
    assert.deepEqual(bucket.rows[0].allowed_mime_types, ['image/jpeg', 'image/png', 'image/webp']);
  } finally {
    await db.close();
  }
});

test('Rate limiting atômico no PostgreSQL e isolado em schema private', async () => {
  const db = await createTestDb();
  try {
    const first = await db.query("select * from private.hit_rate_limit('login:1.2.3.4:alice', 2, 600)");
    const second = await db.query("select * from private.hit_rate_limit('login:1.2.3.4:alice', 2, 600)");
    const third = await db.query("select * from private.hit_rate_limit('login:1.2.3.4:alice', 2, 600)");
    assert.equal(first.rows[0].allowed, true);
    assert.equal(second.rows[0].allowed, true);
    assert.equal(third.rows[0].allowed, false);
    assert.ok(third.rows[0].retry_after_seconds > 0);

    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () => db.query("select * from private.hit_rate_limit('x', 1, 60)"))
    );
    await assert.rejects(
      asRole(db, 'authenticated', USER_A, () => db.query('select * from private.rate_limits'))
    );
  } finally {
    await db.close();
  }
});
