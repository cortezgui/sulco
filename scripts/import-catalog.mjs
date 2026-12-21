#!/usr/bin/env node
/**
 * Importa o catálogo curado (data/albums.json) para o SQLite do Sulco.
 *
 * - Valida tipos, datas, URLs, ordem das faixas e totais.
 * - Detecta duplicatas por identificadores externos e por título/artista/ano.
 * - Nunca sobrescreve campos revisados manualmente (manual_fields) sem --override-manual.
 * - Valores nulos/ausentes de uma fonte nunca apagam dados já confirmados.
 * - Registra fonte e data de verificação; separa catálogo de dados de usuários.
 *
 * Uso:
 *   node scripts/import-catalog.mjs                 # valida, gera relatório e importa
 *   node scripts/import-catalog.mjs --report-only   # apenas valida e gera relatório
 *   node scripts/import-catalog.mjs --file=outro.json --db=test.db
 *   node scripts/import-catalog.mjs --override-manual
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import {
  buildCatalogReport,
  detectDuplicates,
  mergeAlbum,
  validateAlbum,
  slugify,
} from './catalog-lib.mjs';

// Raiz robusta (funciona localmente e no bundle serverless da Vercel).
import { ROOT } from '../server/paths.mjs';

function parseArgs(argv) {
  const args = { reportOnly: false, overrideManual: false, quiet: false };
  for (const raw of argv) {
    if (raw === '--report-only') args.reportOnly = true;
    else if (raw === '--override-manual') args.overrideManual = true;
    else if (raw === '--quiet') args.quiet = true;
    else if (raw.startsWith('--file=')) args.file = raw.slice('--file='.length);
    else if (raw.startsWith('--db=')) args.db = raw.slice('--db='.length);
    else if (raw.startsWith('--report=')) args.report = raw.slice('--report='.length);
    else if (raw.startsWith('--out=')) args.report = raw.slice('--out='.length);
  }
  return args;
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

/** Converte uma linha do banco no formato de álbum do catálogo (para mergeAlbum). */
function rowToCatalogRecord(db, row) {
  const artists = db
    .prepare(
      `SELECT ar.name, aa.role FROM album_artists aa JOIN artists ar ON ar.id = aa.artist_id
       WHERE aa.album_id = ? ORDER BY aa.position ASC, ar.name ASC`
    )
    .all(row.id);
  const genreRows = db
    .prepare(
      `SELECT g.name FROM album_genres ag JOIN genres g ON g.id = ag.genre_id
       WHERE ag.album_id = ? ORDER BY ag.position ASC, g.name ASC`
    )
    .all(row.id);
  const trackRows = db
    .prepare('SELECT position, title, duration_ms, artists_json FROM tracks WHERE album_id = ? ORDER BY disc_number ASC, position ASC')
    .all(row.id);
  return {
    slug: row.slug,
    album_title: row.title,
    original_title: row.original_title,
    artists: artists.filter((a) => a.role === 'main').map((a) => a.name),
    featured_artists: artists.filter((a) => a.role === 'featured').map((a) => a.name),
    release_date: row.release_date,
    edition_title: row.edition_title,
    edition_release_date: row.edition_release_date,
    cover_url: row.cover_url,
    cover_source: row.cover_source,
    genres: genreRows.map((g) => g.name),
    genre_sources: parseJson(row.genre_sources_json, {}),
    track_count: row.track_count,
    total_duration_ms: row.total_duration_ms,
    tracks: trackRows.map((t) => ({
      position: t.position,
      title: t.title,
      duration_ms: t.duration_ms,
      artists: parseJson(t.artists_json, []),
    })),
    record_type: row.record_type,
    label: row.label,
    country: row.country,
    catalog_number: row.catalog_number,
    barcode: row.barcode,
    spotify_url: row.spotify_url,
    spotify_id: row.spotify_id,
    spotify_url_status: row.spotify_url_status,
    deezer_id: row.deezer_id,
    deezer_url: row.deezer_url,
    itunes_id: row.itunes_id,
    itunes_url: row.itunes_url,
    musicbrainz_release_id: row.musicbrainz_release_id,
    musicbrainz_release_group_id: row.musicbrainz_release_group_id,
    musicbrainz_url: row.musicbrainz_url,
    sources: parseJson(row.sources_json, []),
    verified_at: row.verified_at,
    editorial_note: row.editorial_note,
    editorial_pick: Boolean(row.editorial_pick),
    manual_fields: parseJson(row.manual_fields_json, []),
    data_quality: parseJson(row.data_quality_json, {}),
  };
}

function ensureGenre(db, name) {
  const slug = slugify(name);
  const existing = db.prepare('SELECT id FROM genres WHERE slug = ? OR name = ?').get(slug, name);
  if (existing) return existing.id;
  const result = db.prepare('INSERT INTO genres (slug, name) VALUES (?, ?)').run(slug, name);
  return Number(result.lastInsertRowid);
}

function ensureArtist(db, name) {
  const base = slugify(name);
  let slug = base;
  let suffix = 2;
  for (;;) {
    const existing = db.prepare('SELECT id, name FROM artists WHERE slug = ?').get(slug);
    if (!existing) {
      const result = db.prepare('INSERT INTO artists (slug, name) VALUES (?, ?)').run(slug, name);
      return Number(result.lastInsertRowid);
    }
    if (existing.name === name) return existing.id;
    // Colisão de slug entre artistas diferentes: cria slug alternativo estável.
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

function writeAlbum(db, album, now) {
  const existingRow = db.prepare('SELECT * FROM albums WHERE slug = ?').get(album.slug);
  const fields = {
    title: album.album_title,
    original_title: album.original_title ?? null,
    release_date: album.release_date ?? null,
    edition_title: album.edition_title ?? null,
    edition_release_date: album.edition_release_date ?? null,
    cover_url: album.cover_url ?? null,
    cover_source: album.cover_source ?? null,
    track_count: album.track_count ?? null,
    total_duration_ms: album.total_duration_ms ?? null,
    record_type: album.record_type ?? null,
    label: album.label ?? null,
    country: album.country ?? null,
    catalog_number: album.catalog_number ?? null,
    barcode: album.barcode ?? null,
    spotify_url: album.spotify_url ?? null,
    spotify_id: album.spotify_id ?? null,
    spotify_url_status: album.spotify_url_status ?? null,
    deezer_id: album.deezer_id != null ? String(album.deezer_id) : null,
    deezer_url: album.deezer_url ?? null,
    itunes_id: album.itunes_id != null ? String(album.itunes_id) : null,
    itunes_url: album.itunes_url ?? null,
    musicbrainz_release_id: album.musicbrainz_release_id ?? null,
    musicbrainz_release_group_id: album.musicbrainz_release_group_id ?? null,
    musicbrainz_url: album.musicbrainz_url ?? null,
    sources_json: JSON.stringify(album.sources ?? []),
    verified_at: album.verified_at ?? null,
    editorial_note: album.editorial_note ?? null,
    editorial_pick: album.editorial_pick ? 1 : 0,
    manual_fields_json: JSON.stringify(album.manual_fields ?? []),
    genre_sources_json: JSON.stringify(album.genre_sources ?? {}),
    data_quality_json: JSON.stringify(album.data_quality ?? {}),
  };

  let albumId;
  if (existingRow) {
    albumId = existingRow.id;
    db.prepare(
      `UPDATE albums SET
         title = ?, original_title = ?, release_date = ?, edition_title = ?, edition_release_date = ?,
         cover_url = ?, cover_source = ?, track_count = ?, total_duration_ms = ?, record_type = ?,
         label = ?, country = ?, catalog_number = ?, barcode = ?, spotify_url = ?, spotify_id = ?,
         spotify_url_status = ?, deezer_id = ?, deezer_url = ?, itunes_id = ?, itunes_url = ?,
         musicbrainz_release_id = ?, musicbrainz_release_group_id = ?, musicbrainz_url = ?,
         sources_json = ?, verified_at = ?, editorial_note = ?, editorial_pick = ?,
         manual_fields_json = ?, genre_sources_json = ?, data_quality_json = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      fields.title,
      fields.original_title,
      fields.release_date,
      fields.edition_title,
      fields.edition_release_date,
      fields.cover_url,
      fields.cover_source,
      fields.track_count,
      fields.total_duration_ms,
      fields.record_type,
      fields.label,
      fields.country,
      fields.catalog_number,
      fields.barcode,
      fields.spotify_url,
      fields.spotify_id,
      fields.spotify_url_status,
      fields.deezer_id,
      fields.deezer_url,
      fields.itunes_id,
      fields.itunes_url,
      fields.musicbrainz_release_id,
      fields.musicbrainz_release_group_id,
      fields.musicbrainz_url,
      fields.sources_json,
      fields.verified_at,
      fields.editorial_note,
      fields.editorial_pick,
      fields.manual_fields_json,
      fields.genre_sources_json,
      fields.data_quality_json,
      now,
      albumId
    );
  } else {
    const result = db
      .prepare(
        `INSERT INTO albums (
           slug, title, original_title, release_date, edition_title, edition_release_date,
           cover_url, cover_source, track_count, total_duration_ms, record_type,
           label, country, catalog_number, barcode, spotify_url, spotify_id, spotify_url_status,
           deezer_id, deezer_url, itunes_id, itunes_url, musicbrainz_release_id,
           musicbrainz_release_group_id, musicbrainz_url, sources_json, verified_at,
           editorial_note, editorial_pick, manual_fields_json, genre_sources_json, data_quality_json,
           created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        album.slug,
        fields.title,
        fields.original_title,
        fields.release_date,
        fields.edition_title,
        fields.edition_release_date,
        fields.cover_url,
        fields.cover_source,
        fields.track_count,
        fields.total_duration_ms,
        fields.record_type,
        fields.label,
        fields.country,
        fields.catalog_number,
        fields.barcode,
        fields.spotify_url,
        fields.spotify_id,
        fields.spotify_url_status,
        fields.deezer_id,
        fields.deezer_url,
        fields.itunes_id,
        fields.itunes_url,
        fields.musicbrainz_release_id,
        fields.musicbrainz_release_group_id,
        fields.musicbrainz_url,
        fields.sources_json,
        fields.verified_at,
        fields.editorial_note,
        fields.editorial_pick,
        fields.manual_fields_json,
        fields.genre_sources_json,
        fields.data_quality_json,
        now,
        now
      );
    albumId = Number(result.lastInsertRowid);
  }

  // Artistas principais e convidados.
  db.prepare('DELETE FROM album_artists WHERE album_id = ?').run(albumId);
  const insertArtistLink = db.prepare('INSERT OR IGNORE INTO album_artists (album_id, artist_id, role, position) VALUES (?, ?, ?, ?)');
  (album.artists ?? []).forEach((name, index) => insertArtistLink.run(albumId, ensureArtist(db, name), 'main', index));
  (album.featured_artists ?? []).forEach((name, index) => insertArtistLink.run(albumId, ensureArtist(db, name), 'featured', index));

  // Gêneros (ordem do catálogo preservada).
  db.prepare('DELETE FROM album_genres WHERE album_id = ?').run(albumId);
  const insertGenreLink = db.prepare('INSERT OR IGNORE INTO album_genres (album_id, genre_id, position) VALUES (?, ?, ?)');
  (album.genres ?? []).forEach((name, index) => insertGenreLink.run(albumId, ensureGenre(db, name), index));

  // Faixas: substituição completa para garantir ordem e durações fiéis ao catálogo.
  db.prepare('DELETE FROM tracks WHERE album_id = ?').run(albumId);
  const insertTrack = db.prepare(
    'INSERT INTO tracks (album_id, position, disc_number, title, duration_ms, artists_json) VALUES (?, ?, 1, ?, ?, ?)'
  );
  for (const track of album.tracks ?? []) {
    insertTrack.run(albumId, track.position, track.title, track.duration_ms ?? null, JSON.stringify(track.artists ?? []));
  }
  return albumId;
}

export function importCatalog({ db, catalog, overrideManual = false, reportPath = null }) {
  const duplicates = detectDuplicates(catalog);
  const validationErrors = catalog.flatMap((album) => validateAlbum(album).map((message) => ({ slug: album.slug, message })));
  const report = buildCatalogReport(catalog, { duplicates });

  if (reportPath) {
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf-8');
  }

  if (validationErrors.length > 0 || duplicates.length > 0) {
    return { ok: false, report, inserted: 0, updated: 0, unchanged: 0, errors: validationErrors, duplicates, stale: [] };
  }

  const now = new Date().toISOString();
  const stats = { inserted: 0, updated: 0, unchanged: 0 };
  const catalogSlugs = new Set(catalog.map((a) => a.slug));

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const incoming of catalog) {
      const existingRow = db.prepare('SELECT * FROM albums WHERE slug = ?').get(incoming.slug);
      if (!existingRow) {
        writeAlbum(db, incoming, now);
        stats.inserted += 1;
        continue;
      }
      const existing = rowToCatalogRecord(db, existingRow);
      const { album: merged, changes } = mergeAlbum(existing, incoming, { overrideManual });
      if (changes.length === 0) {
        stats.unchanged += 1;
        continue;
      }
      writeAlbum(db, merged, now);
      stats.updated += 1;
    }
    db.prepare(
      "INSERT INTO meta (key, value) VALUES ('catalog_imported_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(now);
    const lastVerified = catalog.map((a) => a.verified_at).filter(Boolean).sort().at(-1) ?? null;
    if (lastVerified) {
      db.prepare(
        "INSERT INTO meta (key, value) VALUES ('catalog_verified_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      ).run(lastVerified);
    }
    db.prepare(
      "INSERT INTO meta (key, value) VALUES ('catalog_album_count', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(String(catalog.length));
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const stale = db
    .prepare('SELECT slug FROM albums')
    .all()
    .map((r) => r.slug)
    .filter((slug) => !catalogSlugs.has(slug));

  return { ok: true, report, ...stats, stale, errors: [], duplicates: [] };
}

export function openCatalogDb(dbPath) {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  const schemaPath = path.join(ROOT, 'database', 'schema.sql');
  db.exec(fs.readFileSync(schemaPath, 'utf-8'));
  return db;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const catalogPath = args.file ? path.resolve(process.cwd(), args.file) : path.join(ROOT, 'data', 'albums.json');
  const reportPath = args.report ? path.resolve(process.cwd(), args.report) : path.join(ROOT, 'data', 'catalog-report.json');
  const dbPath = args.db ? path.resolve(process.cwd(), args.db) : process.env.SULCO_DB_PATH || path.join(ROOT, 'database', 'sulco.db');
  const log = (...parts) => {
    if (!args.quiet) console.log(...parts);
  };

  if (!fs.existsSync(catalogPath)) {
    console.error(`Arquivo de catálogo não encontrado: ${catalogPath}`);
    process.exit(1);
  }
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
  if (!Array.isArray(catalog)) {
    console.error('O catálogo deve ser um array JSON de álbuns.');
    process.exit(1);
  }

  if (args.reportOnly) {
    const duplicates = detectDuplicates(catalog);
    const errors = catalog.flatMap((album) => validateAlbum(album).map((message) => ({ slug: album.slug, message })));
    const report = buildCatalogReport(catalog, { duplicates });
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf-8');
    log(`Relatório gravado em ${path.relative(ROOT, reportPath)}`);
    log(`Álbuns: ${report.total_albums} · Faixas: ${report.total_tracks}`);
    log(`Erros de validação: ${errors.length} · Duplicatas: ${duplicates.length}`);
    if (errors.length) {
      for (const e of errors) console.error(`  ✗ ${e.slug}: ${e.message}`);
      process.exit(1);
    }
    if (duplicates.length) {
      for (const d of duplicates) console.error(`  ✗ duplicata: ${d.a} ↔ ${d.b} (${d.reasons.join('; ')})`);
      process.exit(1);
    }
    return;
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = openCatalogDb(dbPath);
  try {
    const result = importCatalog({ db, catalog, overrideManual: args.overrideManual, reportPath });
    if (!result.ok) {
      console.error('Importação abortada: corrija os erros abaixo e tente novamente.');
      for (const e of result.errors) console.error(`  ✗ ${e.slug}: ${e.message}`);
      for (const d of result.duplicates) console.error(`  ✗ duplicata: ${d.a} ↔ ${d.b} (${d.reasons.join('; ')})`);
      process.exitCode = 1;
      return;
    }
    log(`Catálogo importado para ${path.relative(ROOT, dbPath)}`);
    log(`  Inseridos: ${result.inserted} · Atualizados: ${result.updated} · Sem alteração: ${result.unchanged}`);
    if (result.stale.length) log(`  Aviso: álbuns no banco fora do catálogo (mantidos): ${result.stale.join(', ')}`);
  } finally {
    db.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
