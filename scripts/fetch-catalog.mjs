#!/usr/bin/env node
/**
 * Sincronização autorizada do catálogo Sulco com fontes públicas:
 *   - Deezer API (álbum + faixas: edição digital, capa, UPC, selo)
 *   - Apple iTunes Search/Lookup API (data da edição, URL)
 *   - MusicBrainz Web Service (release group + releases oficiais; 1 req/s)
 *
 * Não faz scraping de Spotify nem de nenhuma outra fonte; não usa credenciais.
 * O que a sincronização atualiza: tracklist da edição digital, duração,
 * capa, edition_release_date, selo/país/código de catálogo/barcode do release
 * canônico, IDs/URLs verificáveis, sources e verified_at.
 *
 * O que ela NUNCA sobrescreve sem --override-manual (campos em manual_fields):
 * título de exibição, artistas, gêneros, release_date original, nota editorial,
 * curadoria de selo etc. Além disso, valores nulos/ausentes recebidos não apagam
 * dados confirmados (regra de mergeAlbum).
 *
 * Uso:
 *   node scripts/fetch-catalog.mjs                      # sincroniza todos os álbuns
 *   node scripts/fetch-catalog.mjs --slug=blue,brat     # apenas alguns slugs
 *   node scripts/fetch-catalog.mjs --dry-run            # não grava data/albums.json
 *   node scripts/fetch-catalog.mjs --slug=blue --override-manual
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeAlbum, validateAlbum } from './catalog-lib.mjs';
import { clean, normalizeTrackTitle, releaseTrackCount, selectCanonicalRelease } from './build-catalog.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const USER_AGENT = 'SulcoCatalog/1.0 ( local-dev )';
const MB_MIN_INTERVAL_MS = 1100;
const REQUEST_TIMEOUT_MS = 25000;

const nfc = (value) => String(value ?? '').normalize('NFC');

let lastMusicBrainzRequest = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, { musicbrainz = false, retries = 4 } = {}) {
  let lastError = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      if (musicbrainz) {
        const wait = lastMusicBrainzRequest + MB_MIN_INTERVAL_MS - Date.now();
        if (wait > 0) await sleep(wait);
        lastMusicBrainzRequest = Date.now();
      }
      const response = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (response.status === 404) throw Object.assign(new Error(`HTTP 404 em ${url}`), { fatal: true });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} em ${url}`);
        error.retryable = response.status === 429 || response.status >= 500;
        throw error;
      }
      const data = await response.json();
      if (data && typeof data === 'object' && data.error && !Array.isArray(data.data)) {
        const error = new Error(`Erro da API em ${url}: ${JSON.stringify(data.error)}`);
        error.retryable = Number(data.error.code) === 4; // cota da Deezer
        throw error;
      }
      return data;
    } catch (error) {
      lastError = error;
      if (error.fatal || attempt === retries || error.retryable === false) break;
      // Backoff crescente; o MusicBrainz às vezes devolve 503 passageiro.
      await sleep(1200 * attempt);
    }
  }
  throw lastError ?? new Error(`Falha ao buscar ${url}`);
}

/** Converte as releases retornadas pela API do MusicBrainz no formato usado por selectCanonicalRelease. */
function normalizeMbReleases(payload) {
  return (payload.releases ?? []).map((release) => ({
    id: release.id,
    title: release.title,
    status: release.status ?? null,
    date: release.date ?? null,
    country: release.country ?? null,
    disambiguation: release.disambiguation ?? '',
    barcode: release.barcode ?? null,
    'label-info': (release['label-info'] ?? []).map((info) => ({
      'catalog-number': info['catalog-number'] ?? null,
      label: info.label?.name ?? null,
    })),
    media: (release.media ?? []).map((media) => ({
      format: media.format ?? null,
      'track-count': media['track-count'] ?? media.tracks?.length ?? 0,
    })),
  }));
}

async function buildIncoming(existing, { overrideManual, today }) {
  const deezerId = existing.deezer_id;
  const rgId = existing.musicbrainz_release_group_id;
  const itunesId = existing.itunes_id;
  const warnings = [];

  // 1. Deezer: edição digital corrente (álbum + faixas).
  const dzAlbum = await fetchJson(`https://api.deezer.com/album/${deezerId}`);
  const dzTracksPayload = await fetchJson(`https://api.deezer.com/album/${deezerId}/tracks?limit=300`);
  const dzTracks = Array.isArray(dzTracksPayload.data) ? dzTracksPayload.data : [];
  if (dzTracks.length === 0) throw new Error('Deezer não retornou faixas para o álbum.');

  const newTracks = dzTracks.map((track, index) => {
    const { title } = normalizeTrackTitle(existing.slug, track.title);
    return {
      position: index + 1,
      title,
      duration_ms: Math.round(Number(track.duration) * 1000),
      artists: [nfc(track.artist?.name ?? dzAlbum.artist?.name ?? '').trim()].filter(Boolean),
    };
  });
  const newTotalMs = newTracks.reduce((sum, track) => sum + track.duration_ms, 0);

  // 2. iTunes (lookup do mesmo ID; se sumir, mantém os dados atuais).
  let itunesUrl = existing.itunes_url ?? null;
  if (itunesId) {
    try {
      const lookup = await fetchJson(`https://itunes.apple.com/lookup?id=${itunesId}&country=us&entity=song`);
      const hit = (lookup.results ?? []).find((item) => String(item.collectionId ?? item.trackId ?? '') === String(itunesId));
      if (hit?.collectionViewUrl) itunesUrl = nfc(hit.collectionViewUrl).replace(/\?.*$/, '');
    } catch (error) {
      warnings.push(`iTunes indisponível para o ID ${itunesId} (${error.message}); URL atual mantida.`);
    }
  }

  // 3. MusicBrainz: release group + releases oficiais.
  const rgUrl = `https://musicbrainz.org/ws/2/release-group/${rgId}?inc=genres+tags+artist-credits+url-rels&fmt=json`;
  const relUrl = `https://musicbrainz.org/ws/2/release?release-group=${rgId}&inc=labels+media+recordings+artist-credits&limit=100&fmt=json`;
  const rg = await fetchJson(rgUrl, { musicbrainz: true });
  const relPayload = await fetchJson(relUrl, { musicbrainz: true });
  const releases = normalizeMbReleases(relPayload);
  const canonical = selectCanonicalRelease(releases, existing.release_date, existing.track_count);
  if (!canonical) {
    throw new Error(`Nenhum release oficial do MusicBrainz com ${existing.track_count} faixas para ${existing.slug}.`);
  }

  // 4. Tracklist: se "tracks" é campo manual e a Deezer mudou, não mexe no trio
  //    tracks/track_count/total_duration_ms (evita estado inconsistente).
  const manualFields = new Set(existing.manual_fields ?? []);
  const tracksAreManual = manualFields.has('tracks') && !overrideManual;
  const tracksDiffer = JSON.stringify(existing.tracks) !== JSON.stringify(newTracks);
  const includeTracks = !(tracksAreManual && tracksDiffer);
  if (!includeTracks) {
    warnings.push(
      `A tracklist da Deezer mudou (${existing.tracks.length} → ${newTracks.length} faixas), mas "tracks" é campo manual; tracklist, track_count e total_duration_ms foram preservados.`
    );
  }

  const deezerUrl = `https://www.deezer.com/album/${deezerId}`;
  const musicbrainzUrl = `https://musicbrainz.org/release/${canonical.release.id}`;
  const sources = [
    `https://api.deezer.com/album/${deezerId}`,
    `https://api.deezer.com/album/${deezerId}/tracks`,
    deezerUrl,
  ];
  if (itunesId && itunesUrl) {
    sources.push(`https://itunes.apple.com/lookup?id=${itunesId}&country=us&entity=song`, itunesUrl);
  }
  sources.push(rgUrl, `https://musicbrainz.org/release-group/${rgId}`, musicbrainzUrl);

  const incoming = {
    edition_release_date: clean(dzAlbum.release_date) ?? existing.edition_release_date ?? null,
    cover_url: dzAlbum.cover_xl ?? existing.cover_url ?? null,
    cover_source: dzAlbum.cover_xl ? 'Deezer' : existing.cover_source ?? null,
    label: canonical.label ?? clean(dzAlbum.label),
    country: canonical.country,
    catalog_number: canonical.catalogNumber,
    barcode: clean(dzAlbum.upc) ?? clean(canonical.release.barcode),
    deezer_id: deezerId,
    deezer_url: deezerUrl,
    itunes_id: itunesId ?? null,
    itunes_url: itunesUrl,
    musicbrainz_release_id: canonical.release.id,
    musicbrainz_release_group_id: rgId,
    musicbrainz_url: musicbrainzUrl,
    sources,
    verified_at: today,
  };
  if (includeTracks) {
    incoming.tracks = newTracks;
    incoming.track_count = newTracks.length;
    incoming.total_duration_ms = newTotalMs;
  }

  // 5. Merge com precedência: manuais protegidos, nulos não apagam confirmados.
  let { album, changes } = mergeAlbum(existing, incoming, { overrideManual });
  if (includeTracks) {
    const sum = (album.tracks ?? []).reduce((acc, t) => acc + (t.duration_ms ?? 0), 0);
    if (album.track_count !== (album.tracks ?? []).length || album.total_duration_ms !== sum) {
      // Segurança extra: nunca gravar track_count/total divergentes de tracks.
      delete incoming.tracks;
      delete incoming.track_count;
      delete incoming.total_duration_ms;
      ({ album, changes } = mergeAlbum(existing, incoming, { overrideManual }));
      warnings.push('Tracklist preservada para manter track_count e total_duration_ms coerentes com tracks.');
    }
  }
  return { album, changes, warnings };
}

function parseArgs(argv) {
  const args = { dryRun: false, overrideManual: false, quiet: false };
  for (const raw of argv) {
    if (raw === '--dry-run') args.dryRun = true;
    else if (raw === '--override-manual') args.overrideManual = true;
    else if (raw === '--quiet') args.quiet = true;
    else if (raw.startsWith('--slug=')) args.slugs = raw.slice('--slug='.length).split(',').map((s) => s.trim()).filter(Boolean);
    else if (raw.startsWith('--file=')) args.file = raw.slice('--file='.length);
    else if (raw.startsWith('--out=')) args.out = raw.slice('--out='.length);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const catalogPath = args.file ? path.resolve(process.cwd(), args.file) : path.join(ROOT, 'data', 'albums.json');
  const outPath = args.out ? path.resolve(process.cwd(), args.out) : catalogPath;
  const log = (...parts) => {
    if (!args.quiet) console.log(...parts);
  };
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
  const today = new Date().toISOString().slice(0, 10);

  let targets = catalog;
  if (args.slugs?.length) {
    const known = new Set(catalog.map((album) => album.slug));
    const unknown = args.slugs.filter((slug) => !known.has(slug));
    if (unknown.length) {
      console.error(`Slug(s) desconhecido(s): ${unknown.join(', ')}`);
      process.exit(1);
    }
    targets = catalog.filter((album) => args.slugs.includes(album.slug));
  }

  log(`Sincronizando ${targets.length} álbum(ns) com Deezer, iTunes e MusicBrainz (1 req/s no MusicBrainz)…`);
  const nextCatalog = [...catalog];
  const updated = [];
  const unchanged = [];
  const failures = [];

  for (const [index, existing] of targets.entries()) {
    const label = `[${index + 1}/${targets.length}] ${existing.slug}`;
    try {
      const { album: merged, changes, warnings } = await buildIncoming(existing, { overrideManual: args.overrideManual, today });
      for (const warning of warnings) log(`  ! ${label}: ${warning}`);
      if (changes.length > 0) {
        const errors = validateAlbum(merged);
        if (errors.length > 0) {
          failures.push({ slug: existing.slug, message: `resultado inválido: ${errors.join(' | ')}` });
          log(`  ✗ ${label}: resultado inválido, alterações descartadas (${errors[0]})`);
          continue;
        }
        nextCatalog[nextCatalog.findIndex((album) => album.slug === existing.slug)] = merged;
        updated.push({ slug: existing.slug, changes });
        log(`  ↻ ${label}: ${changes.join(', ')}`);
      } else {
        unchanged.push(existing.slug);
        log(`  = ${label}: sem alterações`);
      }
    } catch (error) {
      failures.push({ slug: existing.slug, message: error.message });
      log(`  ✗ ${label}: ${error.message}`);
    }
  }

  if (!args.dryRun && updated.length > 0) {
    fs.writeFileSync(outPath, JSON.stringify(nextCatalog, null, 2) + '\n', 'utf-8');
    log(`Catálogo atualizado: ${path.relative(ROOT, outPath)}`);
  } else if (args.dryRun) {
    log('Modo --dry-run: nenhum arquivo foi gravado.');
  } else {
    log('Nenhuma alteração a gravar.');
  }

  log(`Resumo: ${updated.length} atualizado(s) · ${unchanged.length} sem alteração · ${failures.length} falha(s)`);
  if (failures.length > 0) {
    for (const failure of failures) console.error(`  ✗ ${failure.slug}: ${failure.message}`);
    process.exitCode = 1;
  }
  if (updated.length > 0 && !args.dryRun) {
    log('Próximos passos: "npm run catalog:validate", "npm run catalog:report" e "npm run catalog:import".');
  }
}

main().catch((error) => {
  console.error('Falha inesperada na sincronização:', error);
  process.exit(1);
});
