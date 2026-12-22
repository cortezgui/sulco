import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTestDb } from './pglite-server.mjs';
import { importCatalogPg } from '../scripts/import-catalog-pg.mjs';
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

test('importCatalogPg importa álbum, artistas, gêneros e faixas na ordem correta', async () => {
  const db = await createTestDb();
  try {
    const client = wrapDb(db);
    const result = await importCatalogPg(client, { catalog: [makeAlbum(), makeSecondAlbum()] });
    assert.equal(result.ok, true);
    assert.equal(result.inserted, 2);

    const albumRes = await db.query("SELECT * FROM public.albums WHERE slug = 'kind-of-blue'");
    const album = albumRes.rows[0];
    assert.equal(album.title, 'Kind of Blue');
    assert.equal(album.track_count, 2);

    const tracks = await db.query('SELECT position, title, artists_json FROM public.tracks WHERE album_id = $1 ORDER BY position', [album.id]);
    assert.deepEqual(tracks.rows.map((t) => t.position), [1, 2]);
    assert.deepEqual(tracks.rows.map((t) => t.title), ['So What', 'Freddie Freeloader']);
    assert.deepEqual(tracks.rows[0].artists_json, ['Miles Davis']);

    const artists = await db.query(
      `SELECT ar.name, aa.role, aa.position FROM public.album_artists aa
       JOIN public.artists ar ON ar.id = aa.artist_id
       WHERE aa.album_id = $1 ORDER BY aa.position`,
      [album.id]
    );
    assert.deepEqual(artists.rows.map((a) => [a.name, a.role, a.position]), [['Miles Davis', 'main', 0]]);

    const genres = await db.query(
      `SELECT g.name, ag.position FROM public.album_genres ag
       JOIN public.genres g ON g.id = ag.genre_id WHERE ag.album_id = $1 ORDER BY ag.position`,
      [album.id]
    );
    assert.deepEqual(genres.rows.map((g) => g.name), ['Jazz']);

    const meta = await db.query('SELECT key, value FROM public.meta');
    const map = new Map(meta.rows.map((r) => [r.key, r.value]));
    assert.equal(map.get('catalog_album_count'), '2');
    assert.ok(map.get('catalog_imported_at'));
  } finally {
    await db.close();
  }
});

test('importCatalogPg é idempotente na segunda execução', async () => {
  const db = await createTestDb();
  try {
    const client = wrapDb(db);
    await importCatalogPg(client, { catalog: [makeAlbum(), makeSecondAlbum()] });
    const second = await importCatalogPg(client, { catalog: [makeAlbum(), makeSecondAlbum()] });
    assert.equal(second.ok, true);
    assert.equal(second.inserted, 0);
    assert.equal(second.updated, 0);
    assert.equal(second.unchanged, 2);
    const albums = await db.query('SELECT COUNT(*)::int AS c FROM public.albums');
    assert.equal(albums.rows[0].c, 2);
    const tracks = await db.query('SELECT COUNT(*)::int AS c FROM public.tracks');
    assert.equal(tracks.rows[0].c, 3);
  } finally {
    await db.close();
  }
});

test('importCatalogPg rejeita catálogo inválido/duplicado sem gravar nada', async () => {
  const db = await createTestDb();
  try {
    const client = wrapDb(db);
    const duplicate = makeAlbum({
      slug: 'kind-of-blue-outro',
      album_title: 'Outro nome',
      artists: ['Outro'],
      release_date: '2000-01-01',
      deezer_id: '1441464',
      data_quality: {},
    });
    const result = await importCatalogPg(client, { catalog: [makeAlbum(), duplicate] });
    assert.equal(result.ok, false);
    assert.ok(result.duplicates.length >= 1);
    const albums = await db.query('SELECT COUNT(*)::int AS c FROM public.albums');
    assert.equal(albums.rows[0].c, 0);
  } finally {
    await db.close();
  }
});

test('importCatalogPg importa o catálogo real data/albums.json sem erros e é idempotente', async () => {
  const db = await createTestDb();
  try {
    const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'albums.json'), 'utf-8'));
    const client = wrapDb(db);
    const first = await importCatalogPg(client, { catalog });
    assert.equal(first.ok, true, JSON.stringify({ errors: first.errors?.slice(0, 2), duplicates: first.duplicates?.slice(0, 2) }));
    assert.equal(first.inserted, catalog.length);
    const second = await importCatalogPg(client, { catalog });
    assert.equal(second.inserted, 0);
    assert.equal(second.updated, 0);
    assert.equal(second.unchanged, catalog.length);
  } finally {
    await db.close();
  }
});
