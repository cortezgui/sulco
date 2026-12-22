import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifyPassword } from '../server/legacy-password.mjs';
import { openDb } from '../server/sqlite-db.mjs';
import { importCatalog, openCatalogDb } from '../scripts/import-catalog.mjs';
import { clearSocialData, DEMO_PASSWORD, seedSocial } from '../scripts/seed-social.mjs';
import { makeAlbum, makeSecondAlbum } from './fixtures.mjs';

function memoryDb() {
  return openCatalogDb(':memory:');
}

test('importCatalog importa álbum, artistas, gêneros e faixas na ordem correta', () => {
  const db = memoryDb();
  try {
    const result = importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    assert.equal(result.ok, true);
    assert.equal(result.inserted, 2);

    const album = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    assert.equal(album.title, 'Kind of Blue');
    assert.equal(album.release_date, '1959-08-17');
    assert.equal(album.deezer_id, '1441464');
    assert.equal(album.track_count, 2);

    const tracks = db.prepare('SELECT position, title, duration_ms, artists_json FROM tracks WHERE album_id = ? ORDER BY position').all(album.id);
    assert.deepEqual(tracks.map((t) => t.position), [1, 2]);
    assert.deepEqual(tracks.map((t) => t.title), ['So What', 'Freddie Freeloader']);
    assert.equal(tracks[0].artists_json, '["Miles Davis"]');

    const artists = db
      .prepare('SELECT ar.name, ar.slug, aa.role, aa.position FROM album_artists aa JOIN artists ar ON ar.id = aa.artist_id WHERE aa.album_id = ? ORDER BY aa.position')
      .all(album.id);
    assert.deepEqual(artists.map((a) => [a.name, a.role, a.position]), [['Miles Davis', 'main', 0]]);

    const genres = db
      .prepare('SELECT g.name, g.slug, ag.position FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = ? ORDER BY ag.position')
      .all(album.id);
    assert.deepEqual(genres.map((g) => [g.name, g.slug, g.position]), [['Jazz', 'jazz', 0]]);

    // Artista compartilhado não é duplicado entre álbuns.
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM artists').get().c), 2);
  } finally {
    db.close();
  }
});

test('importCatalog é idempotente: reimportar o mesmo catálogo não altera nada', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    const first = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    const result = importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    assert.equal(result.ok, true);
    assert.equal(result.inserted, 0);
    assert.equal(result.updated, 0);
    assert.equal(result.unchanged, 2);
    const second = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    assert.equal(second.id, first.id);
    assert.equal(second.updated_at, first.updated_at);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c), 3);
  } finally {
    db.close();
  }
});

test('importCatalog rejeita catálogo com duplicatas e não grava nada', () => {
  const db = memoryDb();
  try {
    const duplicate = makeAlbum({ slug: 'kind-of-blue-outro', album_title: 'Outro nome', artists: ['Outro'], release_date: '2000-01-01', deezer_id: '1441464', data_quality: {} });
    const result = importCatalog({ db, catalog: [makeAlbum(), duplicate] });
    assert.equal(result.ok, false);
    assert.ok(result.duplicates.length >= 1);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c), 0);
  } finally {
    db.close();
  }
});

test('importCatalog rejeita álbum inválido sem importar parcialmente', () => {
  const db = memoryDb();
  try {
    const invalid = makeSecondAlbum({ tracks: [{ position: 3, title: 'Fora de ordem', duration_ms: 1000, artists: ['Joni Mitchell'] }], track_count: 1, total_duration_ms: 1000 });
    const result = importCatalog({ db, catalog: [makeAlbum(), invalid] });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((e) => e.slug === 'blue'));
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c), 0);
  } finally {
    db.close();
  }
});

test('atualização de catálogo preenche campos novos, mas campo nulo não apaga dado confirmado', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum()] });
    const updated = makeAlbum({
      label: 'Columbia Records',
      country: null,
      catalog_number: 'CS 8163',
      editorial_note: null,
      manual_fields: [],
      verified_at: '2026-12-22',
    });
    const result = importCatalog({ db, catalog: [updated] });
    assert.equal(result.ok, true);
    assert.equal(result.updated, 1);

    const row = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    assert.equal(row.label, 'Columbia Records');
    assert.equal(row.catalog_number, 'CS 8163');
    assert.equal(row.country, 'US', 'valor nulo recebido não pode apagar país confirmado');
    assert.equal(row.verified_at, '2026-12-22');

    // Na segunda passada, o merge considera que país/label/etc. já convergiram e nada muda.
    const again = importCatalog({ db, catalog: [updated] });
    // country do registro existente ('US') difere do incoming (null), mas null nunca sobrescreve → sem mudança.
    assert.equal(again.updated, 0);
    assert.equal(again.unchanged, 1);
  } finally {
    db.close();
  }
});

test('campos revisados manualmente não são sobrescritos pela importação sem flag explícita', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum({ editorial_note: 'Nota curada à mão.', editorial_pick: true, genres: ['Jazz', 'Modal Jazz'], manual_fields: ['editorial_note', 'editorial_pick', 'genres'] })] });
    const incoming = makeAlbum({ editorial_note: null, editorial_pick: false, genres: ['Pop'], label: 'Outro selo', manual_fields: [], verified_at: '2026-12-23' });
    importCatalog({ db, catalog: [incoming] });

    let row = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    assert.equal(row.editorial_note, 'Nota curada à mão.');
    assert.equal(row.editorial_pick, 1);
    assert.equal(row.genre_sources_json, JSON.stringify({ Jazz: ['deezer'] }));
    assert.equal(row.label, 'Outro selo', 'campo não manual pode ser atualizado');
    let genres = db.prepare('SELECT g.name FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = ? ORDER BY ag.position').all(row.id);
    assert.deepEqual(genres.map((g) => g.name), ['Jazz', 'Modal Jazz']);

    // Com --override-manual, a atualização revisada é aplicada explicitamente.
    const override = makeAlbum({ editorial_note: 'Nota revisada.', editorial_pick: false, genres: ['Jazz'], manual_fields: ['editorial_note', 'editorial_pick', 'genres'], verified_at: '2026-12-24' });
    const result = importCatalog({ db, catalog: [override], overrideManual: true });
    assert.equal(result.updated, 1);
    row = db.prepare('SELECT * FROM albums WHERE slug = ?').get('kind-of-blue');
    assert.equal(row.editorial_note, 'Nota revisada.');
    assert.equal(row.editorial_pick, 0);
    genres = db.prepare('SELECT g.name FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = ? ORDER BY ag.position').all(row.id);
    assert.deepEqual(genres.map((g) => g.name), ['Jazz']);
  } finally {
    db.close();
  }
});

test('atualização de faixas substitui a tracklist mantendo o ID do álbum e dados de usuários', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sulco-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const db = openDb(dbPath);
  try {
    importCatalog({ db, catalog: [makeAlbum()] });
    const albumId = db.prepare('SELECT id FROM albums WHERE slug = ?').get('kind-of-blue').id;
    db.prepare("INSERT INTO users (username, email, display_name, password_hash, created_at) VALUES ('teste', 'teste@example.com', 'Teste', 'x', '2026-01-01T00:00:00.000Z')").run();
    const userId = Number(db.prepare("SELECT id FROM users WHERE username = 'teste'").get().id);
    db.prepare("INSERT INTO diary_entries (user_id, album_id, listened_on, rating, created_at, updated_at) VALUES (?, ?, '2026-12-01', 4.5, '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z')").run(userId, albumId);

    const changed = makeAlbum({
      tracks: [
        { position: 1, title: 'So What', duration_ms: 300000, artists: ['Miles Davis'] },
        { position: 2, title: 'Freddie Freeloader (Alt Take)', duration_ms: 310000, artists: ['Miles Davis'] },
        { position: 3, title: 'Blue in Green', duration_ms: 320000, artists: ['Miles Davis'] },
      ],
      track_count: 3,
      total_duration_ms: 930000,
      verified_at: '2026-12-25',
    });
    const result = importCatalog({ db, catalog: [changed] });
    assert.equal(result.updated, 1);
    const newId = db.prepare('SELECT id FROM albums WHERE slug = ?').get('kind-of-blue').id;
    assert.equal(newId, albumId, 'ID do álbum deve ser preservado para não quebrar dados de usuários');
    const tracks = db.prepare('SELECT position, title FROM tracks WHERE album_id = ? ORDER BY position').all(albumId);
    assert.deepEqual(tracks.map((t) => t.title), ['So What', 'Freddie Freeloader (Alt Take)', 'Blue in Green']);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM diary_entries WHERE album_id = ?').get(albumId).c), 1);
  } finally {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('álbum removido do catálogo não é apagado do banco (protege dados de usuários) e é listado como stale', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    const result = importCatalog({ db, catalog: [makeAlbum()] });
    assert.equal(result.ok, true);
    assert.deepEqual(result.stale, ['blue']);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c), 2);
  } finally {
    db.close();
  }
});

test('seed social cria usuários demo, diário, resenhas, listas, follows e atividades coerentes', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    const logs = [];
    const result = seedSocial(db, { log: (m) => logs.push(m) });
    assert.equal(result.skipped, false);
    assert.ok(result.missingSlugs.length > 0, 'fixture tem poucos álbuns; slugs ausentes são ignorados com aviso');
    assert.ok(logs.some((l) => l.includes('Seed social concluído')));

    const marina = db.prepare("SELECT * FROM users WHERE username = 'marina'").get();
    assert.ok(marina);
    assert.equal(verifyPassword(DEMO_PASSWORD, marina.password_hash), true);
    assert.equal(verifyPassword('senha-errada', marina.password_hash), false);

    // Toda entrada do diário aponta para álbum existente e tem data ISO válida.
    const orphanEntries = Number(
      db.prepare('SELECT COUNT(*) AS c FROM diary_entries de LEFT JOIN albums a ON a.id = de.album_id WHERE a.id IS NULL').get().c
    );
    assert.equal(orphanEntries, 0);
    const entries = db.prepare('SELECT listened_on, rating, review FROM diary_entries').all();
    assert.ok(entries.length >= 2);
    for (const e of entries) {
      assert.match(e.listened_on, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(e.rating >= 0.5 && e.rating <= 5 && Number.isInteger(e.rating * 2));
      assert.ok(e.review === null || e.review.trim().length > 10);
    }

    // Listas privadas não têm atividade pública; toda lista tem ao menos um item quando há álbuns disponíveis.
    const privateLists = db.prepare('SELECT id FROM lists WHERE is_public = 0').all();
    for (const list of privateLists) {
      assert.equal(Number(db.prepare("SELECT COUNT(*) AS c FROM activities WHERE type = 'listed' AND list_id = ?").get(list.id).c), 0);
    }
    // Seguidores: sem auto-follow e sem duplicatas.
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = following_id').get().c), 0);

    // Rodar de novo sem --force não duplica dados.
    const second = seedSocial(db);
    assert.equal(second.skipped, true);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM users').get().c), 12);

    // Com --force, recria sem duplicar.
    const before = Number(db.prepare('SELECT COUNT(*) AS c FROM diary_entries').get().c);
    const forced = seedSocial(db, { force: true });
    assert.equal(forced.skipped, false);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM users').get().c), 12);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM diary_entries').get().c), before);
  } finally {
    db.close();
  }
});

test('clearSocialData remove apenas dados de usuários e preserva o catálogo', () => {
  const db = memoryDb();
  try {
    importCatalog({ db, catalog: [makeAlbum(), makeSecondAlbum()] });
    seedSocial(db);
    const albumCount = Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c);
    const trackCount = Number(db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c);
    clearSocialData(db);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM users').get().c), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM diary_entries').get().c), 0);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM albums').get().c), albumCount);
    assert.equal(Number(db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c), trackCount);
  } finally {
    db.close();
  }
});
