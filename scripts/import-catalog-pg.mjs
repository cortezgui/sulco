#!/usr/bin/env node
/**
 * Importa o catálogo curado (data/albums.json) para o PostgreSQL do Supabase.
 *
 * Reaproveita a mesma validação, deduplicação e mesclagem do importador SQLite
 * (scripts/catalog-lib.mjs). Nunca sobrescreve campos revisados manualmente
 * (manual_fields) sem --override-manual. Valores nulos/ausentes de uma fonte
 * nunca apagam dados já confirmados. Idempotente.
 *
 * Uso:
 *   node scripts/import-catalog-pg.mjs                    # valida, gera relatório e importa
 *   node scripts/import-catalog-pg.mjs --report-only      # apenas valida e gera relatório
 *   node scripts/import-catalog-pg.mjs --override-manual
 *   node scripts/import-catalog-pg.mjs --file=outro.json
 *
 * Requer SUPABASE_DB_URL (PostgreSQL do Supabase) em .env.local ou no ambiente.
 * NUNCA coloque a URL do banco no frontend: use apenas localmente/CI/scripts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCatalogReport,
  detectDuplicates,
  mergeAlbum,
  validateAlbum,
  slugify,
} from './catalog-lib.mjs';
import { ROOT } from '../server/paths.mjs';
import { withAdmin, closePool, ConfigError } from '../server/db.mjs';

function parseArgs(argv) {
  const args = { reportOnly: false, overrideManual: false, quiet: false };
  for (const raw of argv) {
    if (raw === '--report-only') args.reportOnly = true;
    else if (raw === '--override-manual') args.overrideManual = true;
    else if (raw === '--quiet') args.quiet = true;
    else if (raw.startsWith('--file=')) args.file = raw.slice('--file='.length);
    else if (raw.startsWith('--report=')) args.report = raw.slice('--report='.length);
    else if (raw.startsWith('--out=')) args.report = raw.slice('--out='.length);
  }
  return args;
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'object') return sortJsonKeys(value);
  try {
    return sortJsonKeys(JSON.parse(value));
  } catch {
    return fallback;
  }
}

/** JSONB do PostgreSQL reordena chaves; normaliza para comparação estável no merge. */
function sortJsonKeys(value) {
  if (Array.isArray(value)) return value.map(sortJsonKeys);
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = sortJsonKeys(value[key]);
    return out;
  }
  return value;
}

function toDateString(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
}

/** Converte uma linha de public.albums no formato de álbum do catálogo. */
async function rowToCatalogRecord(client, row) {
  const artistsRes = await client.query(
    `SELECT ar.name, aa.role FROM public.album_artists aa
     JOIN public.artists ar ON ar.id = aa.artist_id
     WHERE aa.album_id = $1 ORDER BY aa.position ASC, ar.name ASC`,
    [row.id]
  );
  const genresRes = await client.query(
    `SELECT g.name FROM public.album_genres ag
     JOIN public.genres g ON g.id = ag.genre_id
     WHERE ag.album_id = $1 ORDER BY ag.position ASC, g.name ASC`,
    [row.id]
  );
  const tracksRes = await client.query(
    'SELECT position, title, duration_ms, artists_json FROM public.tracks WHERE album_id = $1 ORDER BY disc_number ASC, position ASC',
    [row.id]
  );
  const artists = artistsRes.rows;
  return {
    slug: row.slug,
    album_title: row.title,
    original_title: row.original_title,
    artists: artists.filter((a) => a.role === 'main').map((a) => a.name),
    featured_artists: artists.filter((a) => a.role === 'featured').map((a) => a.name),
    release_date: toDateString(row.release_date),
    edition_title: row.edition_title,
    edition_release_date: toDateString(row.edition_release_date),
    cover_url: row.cover_url,
    cover_source: row.cover_source,
    genres: genresRes.rows.map((g) => g.name),
    genre_sources: parseJson(row.genre_sources_json, {}),
    track_count: row.track_count,
    total_duration_ms: row.total_duration_ms,
    tracks: tracksRes.rows.map((t) => ({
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
    verified_at: toDateString(row.verified_at),
    editorial_note: row.editorial_note,
    editorial_pick: Boolean(row.editorial_pick),
    manual_fields: parseJson(row.manual_fields_json, []),
    data_quality: parseJson(row.data_quality_json, {}),
  };
}

async function ensureGenrePg(client, name) {
  const slug = slugify(name);
  const existing = await client.query('SELECT id FROM public.genres WHERE slug = $1 OR name = $2 LIMIT 1', [slug, name]);
  if (existing.rows[0]) return existing.rows[0].id;
  await client.query('INSERT INTO public.genres (slug, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [slug, name]);
  const created = await client.query('SELECT id FROM public.genres WHERE slug = $1 OR name = $2 LIMIT 1', [slug, name]);
  if (!created.rows[0]) throw new Error(`Não foi possível registrar o gênero "${name}".`);
  return created.rows[0].id;
}

async function ensureArtistPg(client, name) {
  const base = slugify(name) || 'artista';
  let slug = base;
  let suffix = 2;
  for (;;) {
    const existing = await client.query('SELECT id, name FROM public.artists WHERE slug = $1', [slug]);
    if (!existing.rows[0]) {
      await client.query('INSERT INTO public.artists (slug, name) VALUES ($1, $2) ON CONFLICT DO NOTHING', [slug, name]);
      const created = await client.query('SELECT id, name FROM public.artists WHERE slug = $1', [slug]);
      if (created.rows[0]?.name === name) return created.rows[0].id;
      slug = `${base}-${suffix}`;
      suffix += 1;
      continue;
    }
    if (existing.rows[0].name === name) return existing.rows[0].id;
    slug = `${base}-${suffix}`;
    suffix += 1;
  }
}

const ALBUM_COLUMNS = [
  'title',
  'original_title',
  'release_date',
  'edition_title',
  'edition_release_date',
  'cover_url',
  'cover_source',
  'track_count',
  'total_duration_ms',
  'record_type',
  'label',
  'country',
  'catalog_number',
  'barcode',
  'spotify_url',
  'spotify_id',
  'spotify_url_status',
  'deezer_id',
  'deezer_url',
  'itunes_id',
  'itunes_url',
  'musicbrainz_release_id',
  'musicbrainz_release_group_id',
  'musicbrainz_url',
  'sources_json',
  'verified_at',
  'editorial_note',
  'editorial_pick',
  'manual_fields_json',
  'genre_sources_json',
  'data_quality_json',
];

function albumColumns(album) {
  return {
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
    editorial_pick: Boolean(album.editorial_pick),
    manual_fields_json: JSON.stringify(album.manual_fields ?? []),
    genre_sources_json: JSON.stringify(album.genre_sources ?? {}),
    data_quality_json: JSON.stringify(album.data_quality ?? {}),
  };
}

async function writeAlbumPg(client, album, now, existingId) {
  const fields = albumColumns(album);
  const values = ALBUM_COLUMNS.map((column) => fields[column]);
  let albumId = existingId;

  if (albumId) {
    const assignments = ALBUM_COLUMNS.map((column, index) => `${column} = $${index + 1}`).join(', ');
    await client.query(
      `UPDATE public.albums SET ${assignments}, updated_at = $${ALBUM_COLUMNS.length + 1} WHERE id = $${ALBUM_COLUMNS.length + 2}`,
      [...values, now, albumId]
    );
  } else {
    const placeholders = ALBUM_COLUMNS.map((_, index) => `$${index + 2}`).join(', ');
    const inserted = await client.query(
      `INSERT INTO public.albums (slug, ${ALBUM_COLUMNS.join(', ')}, created_at, updated_at)
       VALUES ($1, ${placeholders}, $${ALBUM_COLUMNS.length + 2}, $${ALBUM_COLUMNS.length + 3})
       RETURNING id`,
      [album.slug, ...values, now, now]
    );
    albumId = inserted.rows[0].id;
  }

  // Artistas principais e convidados.
  await client.query('DELETE FROM public.album_artists WHERE album_id = $1', [albumId]);
  const mainArtists = album.artists ?? [];
  for (let index = 0; index < mainArtists.length; index += 1) {
    const artistId = await ensureArtistPg(client, mainArtists[index]);
    await client.query(
      `INSERT INTO public.album_artists (album_id, artist_id, role, position)
       VALUES ($1, $2, 'main', $3) ON CONFLICT DO NOTHING`,
      [albumId, artistId, index]
    );
  }
  const featured = album.featured_artists ?? [];
  for (let index = 0; index < featured.length; index += 1) {
    const artistId = await ensureArtistPg(client, featured[index]);
    await client.query(
      `INSERT INTO public.album_artists (album_id, artist_id, role, position)
       VALUES ($1, $2, 'featured', $3) ON CONFLICT DO NOTHING`,
      [albumId, artistId, index]
    );
  }

  // Gêneros (ordem do catálogo preservada).
  await client.query('DELETE FROM public.album_genres WHERE album_id = $1', [albumId]);
  const genres = album.genres ?? [];
  for (let index = 0; index < genres.length; index += 1) {
    const genreId = await ensureGenrePg(client, genres[index]);
    await client.query(
      `INSERT INTO public.album_genres (album_id, genre_id, position)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [albumId, genreId, index]
    );
  }

  // Faixas: substituição completa para garantir ordem e durações fiéis ao catálogo.
  await client.query('DELETE FROM public.tracks WHERE album_id = $1', [albumId]);
  for (const track of album.tracks ?? []) {
    await client.query(
      `INSERT INTO public.tracks (album_id, position, disc_number, title, duration_ms, artists_json)
       VALUES ($1, $2, 1, $3, $4, $5::jsonb)`,
      [albumId, track.position, track.title, track.duration_ms ?? null, JSON.stringify(track.artists ?? [])]
    );
  }
  return albumId;
}

/**
 * Importa o catálogo dentro de uma transação já aberta/gerenciada pelo chamador?
 * Não: esta função abre e encerra a própria transação em `client`.
 *
 * @param {{ query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> }} client
 */
export async function importCatalogPg(client, { catalog, overrideManual = false, reportPath = null, manageTransaction = true }) {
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

  if (manageTransaction) await client.query('BEGIN');
  try {
    for (const incoming of catalog) {
      const existingRes = await client.query('SELECT * FROM public.albums WHERE slug = $1', [incoming.slug]);
      const existingRow = existingRes.rows[0] ?? null;
      if (!existingRow) {
        await writeAlbumPg(client, incoming, now, null);
        stats.inserted += 1;
        continue;
      }
      const existing = await rowToCatalogRecord(client, existingRow);
      const { album: merged, changes } = mergeAlbum(existing, incoming, { overrideManual });
      if (changes.length === 0) {
        stats.unchanged += 1;
        continue;
      }
      await writeAlbumPg(client, merged, now, existingRow.id);
      stats.updated += 1;
    }

    const setMeta = (key, value) =>
      client.query(
        'INSERT INTO public.meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        [key, value]
      );
    await setMeta('catalog_imported_at', now);
    const lastVerified = catalog.map((a) => a.verified_at).filter(Boolean).sort().at(-1) ?? null;
    if (lastVerified) await setMeta('catalog_verified_at', lastVerified);
    await setMeta('catalog_album_count', String(catalog.length));

    if (manageTransaction) await client.query('COMMIT');
  } catch (error) {
    if (manageTransaction) {
      try {
        await client.query('ROLLBACK');
      } catch {
        /* conexão já encerrada */
      }
    }
    throw error;
  }

  const allSlugsRes = await client.query('SELECT slug FROM public.albums');
  const stale = allSlugsRes.rows.map((r) => r.slug).filter((slug) => !catalogSlugs.has(slug));

  return { ok: true, report, ...stats, stale, errors: [], duplicates: [] };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const catalogPath = args.file ? path.resolve(process.cwd(), args.file) : path.join(ROOT, 'data', 'albums.json');
  const reportPath = args.report ? path.resolve(process.cwd(), args.report) : path.join(ROOT, 'data', 'catalog-report.json');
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

  if (!process.env.SUPABASE_DB_URL) {
    console.error('SUPABASE_DB_URL ausente. Configure .env.local (veja .env.example e DEPLOYMENT.md).');
    process.exit(1);
  }

  try {
    const result = await withAdmin((client) =>
      importCatalogPg(client, { catalog, overrideManual: args.overrideManual, reportPath, manageTransaction: false })
    );
    if (!result.ok) {
      console.error('Importação abortada: corrija os erros abaixo e tente novamente.');
      for (const e of result.errors) console.error(`  ✗ ${e.slug}: ${e.message}`);
      for (const d of result.duplicates) console.error(`  ✗ duplicata: ${d.a} ↔ ${d.b} (${d.reasons.join('; ')})`);
      process.exitCode = 1;
      return;
    }
    log('Catálogo importado para o PostgreSQL do Supabase.');
    log(`  Inseridos: ${result.inserted} · Atualizados: ${result.updated} · Sem alteração: ${result.unchanged}`);
    if (result.stale.length) log(`  Aviso: álbuns no banco fora do catálogo (mantidos): ${result.stale.join(', ')}`);
  } catch (error) {
    if (error instanceof ConfigError) console.error(error.message);
    else console.error('Falha ao importar catálogo:', error?.message ?? error);
    process.exitCode = 1;
  } finally {
    await closePool().catch(() => {});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
