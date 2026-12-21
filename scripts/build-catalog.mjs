#!/usr/bin/env node
/**
 * Monta o catálogo curado do Sulco (data/albums.json) a partir dos snapshots
 * brutos versionados em data/raw/ e da curadoria em scripts/catalog-curation.mjs.
 *
 * Regras aplicadas (ver docs/RELATORIO_CATALOGO.md):
 *  - release_date original: data completa do release group no MusicBrainz quando
 *    corroborada por release oficial ou iTunes; senão a data mais antiga
 *    corroborada; para datas parciais (ano/mês) usa-se a data mais precisa do
 *    iTunes compatível com o release group, com precision registrada em data_quality.
 *  - A release_date da Deezer é data de edição/reedição e vai para
 *    edition_release_date (nunca é usada como data original).
 *  - Release canônico: entre releases Official com a mesma contagem de faixas da
 *    Deezer, o mais próximo da release_date (desempate por data e id). Dele vêm
 *    selo, país, código de catálogo e musicbrainz_release_id; overrides curados
 *    (ex.: AmarElo) têm precedência e entram em manual_fields.
 *  - Campos revisados manualmente são listados em manual_fields e nunca são
 *    sobrescritos por sincronização externa sem --override-manual.
 *  - Spotify: nenhum ID/URL é inventado; campos ficam nulos com status
 *    "nao_verificado".
 *
 * Uso: node scripts/build-catalog.mjs [--out=data/albums.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_FIELDS,
  detectDuplicates,
  makeIdentityKey,
  validateAlbum,
} from './catalog-lib.mjs';
import { CURATION, SLUG_ORDER } from './catalog-curation.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const RAW_DIR = path.join(ROOT, 'data', 'raw');
const DEEZER_RAW = path.join(RAW_DIR, 'deezer-itunes-2026-12-21.json');
const MB_RAW = path.join(RAW_DIR, 'musicbrainz-2026-12-21.json');
const VERIFIED_AT = '2026-12-21';
const COLLECTED_AT = '2026-12-21';

/** Correções pontuais de título de faixa (grafia/acentuação) sobre o snapshot da Deezer. */
export const TRACK_TITLE_FIXES = {
  construcao: { Cordao: 'Cordão' },
};

/** Sufixos de remasterização no fim do título de faixa, removidos apenas na exibição. */
export const TRACK_EDITION_SUFFIX =
  /\s*[\(\[]\s*(?:Remastered(?:\s+\d{4})?|\d{4}\s+Remaster(?:ed)?(?:\s+\d{4})?)\s*[\)\]]\s*$/i;

/** Título de faixa normalizado (NFC, sem sufixo de remaster, com correções pontuais). */
export function normalizeTrackTitle(slug, rawTitle) {
  const original = nfc(rawTitle).trim();
  let title = original.replace(TRACK_EDITION_SUFFIX, '').trim();
  const fix = TRACK_TITLE_FIXES[slug]?.[title];
  if (fix) title = fix;
  return { title, changed: title !== original };
}

/** Marcadores que fazem o título bruto da Deezer virar edition_title. */
const EDITION_MARKER = /(remaster|deluxe|edition|edição|expanded|anniversary|bonus|mono|stereo)/i;

const nfc = (value) => String(value ?? '').normalize('NFC');
export const clean = (value) => {
  if (value == null) return null;
  const text = nfc(value).trim();
  if (text.length === 0 || text === '-' || /^\[?none\]?$/i.test(text)) return null;
  return text;
};

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------

/** Converte data total ou parcial (YYYY, YYYY-MM, YYYY-MM-DD) em ms UTC. */
function parsePartialDate(value, endOfPeriod = false) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : endOfPeriod ? 12 : 1;
  let day;
  if (match[3]) day = Number(match[3]);
  else if (!match[2]) day = endOfPeriod ? 31 : 1;
  else day = endOfPeriod ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 1;
  const ms = Date.UTC(year, month - 1, day);
  return Number.isNaN(ms) ? null : ms;
}

function daysBetween(a, b) {
  const ma = parsePartialDate(a);
  const mb = parsePartialDate(b);
  if (ma == null || mb == null) return Number.MAX_SAFE_INTEGER;
  return Math.abs(Math.round((ma - mb) / 86400000));
}

function resolveReleaseDate({ rgFirst, itunesDate, officialReleaseDates, earliestCorroboratedDate }) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(rgFirst)) {
    const corroborated = officialReleaseDates.has(rgFirst) || itunesDate === rgFirst;
    if (corroborated) return { date: rgFirst, precision: 'day', rule: 'rg-full-corroborated' };
    // Data completa do release group sem nenhuma release oficial que a confirme:
    // usa a data mais antiga corroborada (release oficial com a mesma tracklist e/ou iTunes).
    if (earliestCorroboratedDate) return { date: earliestCorroboratedDate, precision: 'day', rule: 'rg-full-not-corroborated' };
    return { date: rgFirst, precision: 'day', rule: 'rg-full-not-corroborated' };
  }
  if (/^\d{4}-\d{2}$/.test(rgFirst)) {
    if (itunesDate && itunesDate.startsWith(`${rgFirst}-`)) {
      return { date: itunesDate, precision: 'month', rule: 'rg-month+itunes' };
    }
    return { date: `${rgFirst}-01`, precision: 'month', rule: 'rg-month' };
  }
  if (/^\d{4}$/.test(rgFirst)) {
    if (itunesDate && itunesDate.startsWith(`${rgFirst}-`) && itunesDate.slice(5) !== '01-01') {
      return {
        date: itunesDate,
        precision: itunesDate.endsWith('-01') ? 'month' : 'day',
        rule: 'rg-year+itunes',
      };
    }
    return { date: `${rgFirst}-01-01`, precision: 'year', rule: 'rg-year' };
  }
  if (itunesDate) return { date: itunesDate, precision: 'day', rule: 'itunes-only' };
  return { date: null, precision: null, rule: 'none' };
}

function releaseDateResolution(rule, { date, precision, rgFirst, itunesDate }) {
  switch (rule) {
    case 'rg-full-corroborated':
      return `Data original do release group no MusicBrainz (${date}), corroborada por release oficial e/ou iTunes. Datas de reedição da Deezer ficam apenas em edition_release_date.`;
    case 'rg-full-not-corroborated':
      return `O release group indica ${rgFirst}, mas nenhuma release oficial confirma essa data; a data mais antiga corroborada por release oficial com a mesma tracklist e/ou iTunes é ${date}. Adotada ${date} (precision: day).`;
    case 'rg-month+itunes':
      return `MusicBrainz e iTunes concordam no mês (${rgFirst}); data preenchida como ${date} com precision: month (dia 01 é aproximação).`;
    case 'rg-month':
      return `MusicBrainz indica apenas mês/ano (${rgFirst}); data preenchida como ${date} com precision: month (dia 01 é aproximação).`;
    case 'rg-year+itunes':
      return `MusicBrainz indica só o ano (${rgFirst}); adotada a data mais precisa do iTunes (${itunesDate}) com precision: ${precision}.`;
    case 'rg-year':
      return `Apenas o ano (${rgFirst}) é confirmado pelas fontes; data preenchida como ${date} com precision: year (dia e mês são aproximação).`;
    default:
      return `Data adotada: ${date}.`;
  }
}

// ---------------------------------------------------------------------------
// MusicBrainz: release canônico
// ---------------------------------------------------------------------------

export function releaseTrackCount(release) {
  return (release.media ?? []).reduce((sum, media) => {
    const count = Number(media['track-count']);
    return sum + (Number.isFinite(count) ? count : media.tracks?.length ?? 0);
  }, 0);
}

function pickLabelInfo(release) {
  for (const info of release['label-info'] ?? []) {
    const label = clean(info.label);
    if (label) return { label, catalogNumber: clean(info['catalog-number']) };
  }
  return { label: null, catalogNumber: null };
}

export function selectCanonicalRelease(releases, releaseDate, trackCount) {
  const byDateThenId = (a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')) || String(a.id).localeCompare(String(b.id));
  const candidates = releases
    .filter((release) => release.status === 'Official' && releaseTrackCount(release) === trackCount)
    .map((release) => ({
      release,
      diff: releaseDate ? daysBetween(release.date ?? '', releaseDate) : Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => a.diff - b.diff || String(a.release.date ?? '9999').localeCompare(String(b.release.date ?? '9999')) || String(a.release.id).localeCompare(String(b.release.id)));

  if (candidates.length === 0) return null;
  const canonical = candidates[0].release;

  let { label, catalogNumber } = pickLabelInfo(canonical);
  if (!label) {
    const withLabel = [...releases].sort(byDateThenId).find((release) => pickLabelInfo(release).label);
    if (withLabel) ({ label, catalogNumber } = pickLabelInfo(withLabel));
  }
  let country = clean(canonical.country);
  if (!country) {
    const withCountry = [...releases].sort(byDateThenId).find((release) => clean(release.country));
    if (withCountry) country = clean(withCountry.country);
  }
  return {
    release: canonical,
    label,
    country,
    catalogNumber,
    candidateCount: candidates.length,
  };
}

// ---------------------------------------------------------------------------
// Montagem de um álbum
// ---------------------------------------------------------------------------

function buildAlbum(slug, raw, mbGroup, curation) {
  const dz = raw.albums[slug];
  const dzAlbum = dz.album;
  const deezerId = String(dz.deezer_id ?? dzAlbum.id);
  const itunesId = raw.itunes[String(dz.itunes_id)] ? String(dz.itunes_id) : null;
  const itunes = itunesId ? raw.itunes[itunesId] : null;
  const itunesDate = itunes?.releaseDate ? String(itunes.releaseDate).slice(0, 10) : null;
  const itunesUrl = itunes
    ? nfc(itunes.collectionViewUrl ?? '').replace(/\?.*$/, '') || `https://music.apple.com/us/album/${itunesId}`
    : null;

  const rg = mbGroup.rg_lookup ?? {};
  const releases = mbGroup.releases ?? [];
  const rgId = mbGroup.rg_id ?? rg.id;
  const rgFirst = clean(rg['first-release-date']) ?? '';
  const officialReleaseDates = new Set(releases.filter((r) => r.status === 'Official' && clean(r.date)).map((r) => r.date));

  // 1. Faixas (tracklist da edição digital da Deezer).
  let tracksChanged = false;
  const tracks = dz.tracks.map((track, index) => {
    const { title, changed } = normalizeTrackTitle(slug, track.title);
    if (changed) tracksChanged = true;
    return {
      position: index + 1,
      title,
      duration_ms: Math.round(Number(track.duration) * 1000),
      artists: [nfc(track.artist?.name ?? dzAlbum.artist?.name ?? '').trim()].filter(Boolean),
    };
  });
  if (tracks.length !== Number(dzAlbum.nb_tracks)) {
    throw new Error(`${slug}: nb_tracks (${dzAlbum.nb_tracks}) difere das faixas recebidas (${tracks.length}).`);
  }
  const totalDurationMs = tracks.reduce((sum, track) => sum + track.duration_ms, 0);

  // 2. Data original (depende da tracklist para achar a release oficial mais antiga compatível).
  const earliestOfficialDate = releases
    .filter((r) => r.status === 'Official' && /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '') && releaseTrackCount(r) === tracks.length)
    .map((r) => r.date)
    .sort()[0];
  const earliestCorroboratedDate = [earliestOfficialDate, itunesDate].filter(Boolean).sort()[0] ?? null;
  const resolved = resolveReleaseDate({ rgFirst, itunesDate, officialReleaseDates, earliestCorroboratedDate });
  const releaseDate = resolved.date;
  const releaseDateRule = resolved.rule;

  // 3. Release canônico e metadados bibliográficos.
  const canonical = selectCanonicalRelease(releases, releaseDate, tracks.length);
  if (!canonical) throw new Error(`${slug}: nenhum release oficial do MusicBrainz com ${tracks.length} faixas.`);
  const overrides = curation.overrides ?? {};
  const label = overrides.label ?? canonical.label ?? clean(dzAlbum.label);
  const country = overrides.country ?? canonical.country ?? null;
  const catalogNumber = 'catalog_number' in overrides ? overrides.catalog_number : canonical.catalogNumber ?? null;
  const upc = clean(dzAlbum.upc);
  const releaseBarcode = clean(canonical.release.barcode);
  const barcode = 'barcode' in overrides ? overrides.barcode : upc ?? releaseBarcode ?? null;

  // 4. Título de exibição x título da edição.
  const rawTitle = nfc(dzAlbum.title).trim();
  const albumTitle = nfc(curation.title).trim();
  const editionTitle = EDITION_MARKER.test(rawTitle) ? rawTitle : null;

  // 5. Gêneros e fontes.
  const genres = Object.keys(curation.genres);
  const genreSources = Object.fromEntries(Object.entries(curation.genres).map(([genre, sources]) => [genre, [...sources]]));

  // 6. Artistas.
  const deezerMainArtists = (dz.contributors ?? [])
    .filter((c) => String(c.role).toLowerCase() === 'main')
    .map((c) => nfc(c.name).trim());
  const deezerArtists = deezerMainArtists.length > 0 ? deezerMainArtists : [nfc(dzAlbum.artist?.name ?? '').trim()];
  const artists = curation.artists.map((name) => nfc(name).trim());
  const featuredArtists = (curation.featured ?? []).map((name) => nfc(name).trim());

  // 7. Fontes e URLs.
  const deezerUrl = `https://www.deezer.com/album/${deezerId}`;
  const musicbrainzReleaseId = canonical.release.id;
  const musicbrainzUrl = `https://musicbrainz.org/release/${musicbrainzReleaseId}`;
  const sources = [
    `https://api.deezer.com/album/${deezerId}`,
    `https://api.deezer.com/album/${deezerId}/tracks`,
    deezerUrl,
  ];
  if (itunesId && itunesUrl) {
    sources.push(`https://itunes.apple.com/lookup?id=${itunesId}&country=us&entity=song`, itunesUrl);
  }
  sources.push(
    `https://musicbrainz.org/ws/2/release-group/${rgId}?inc=genres+tags+artist-credits+url-rels&fmt=json`,
    `https://musicbrainz.org/release-group/${rgId}`,
    musicbrainzUrl
  );

  // 8. Campos manuais: tudo que a curadoria decidiu ou corrigiu.
  const manual = new Set(['release_date', 'genres', 'editorial_note', 'editorial_pick', ...(curation.manual ?? [])]);
  if (albumTitle !== rawTitle) manual.add('album_title');
  if (JSON.stringify(artists) !== JSON.stringify(deezerArtists.map((a) => nfc(a).trim()))) manual.add('artists');
  if (featuredArtists.length > 0) manual.add('featured_artists');
  if (tracksChanged) manual.add('tracks');
  for (const key of Object.keys(overrides)) manual.add(key);

  // 9. Conflitos e lacunas.
  const conflicts = [];
  const dzDate = clean(dzAlbum.release_date);
  const dateDiverges = dzDate !== releaseDate || (itunesDate && itunesDate !== releaseDate) || (rgFirst || null) !== releaseDate;
  if (dateDiverges) {
    const values = [{ source: 'deezer', value: dzDate }];
    if (itunesDate) values.push({ source: 'itunes', value: itunesDate });
    values.push({ source: 'musicbrainz', value: rgFirst || null });
    conflicts.push({
      field: 'release_date',
      values,
      resolution:
        curation.releaseDateResolution ??
        releaseDateResolution(releaseDateRule, { date: releaseDate, precision: resolved.precision, rgFirst, itunesDate }),
    });
  }
  conflicts.push(...(curation.conflicts ?? []));

  const missingFields = [
    {
      field: 'spotify_url',
      reason:
        'Não verificado: não há credenciais da Spotify Web API no ambiente nem link de álbum na página fornecida (https://open.spotify.com/); nenhum ID foi inferido.',
    },
    {
      field: 'spotify_id',
      reason: 'Não verificado: depende de um spotify_url confirmado; mantido nulo em vez de adivinhar.',
    },
  ];
  if (!itunesId) {
    missingFields.push({
      field: 'itunes_id',
      reason: 'Sem correspondência confirmada na iTunes Search API (loja US) em 2026-12-21; itunes_url também fica nulo.',
    });
  }
  if (catalogNumber == null) {
    missingFields.push({
      field: 'catalog_number',
      reason:
        curation.catalogMissingReason ??
        'Não informado no release canônico do MusicBrainz e sem outra fonte verificável; mantido nulo.',
    });
  }
  missingFields.push({
    field: 'original_title',
    reason: 'Não aplicável: todas as fontes consultadas usam o mesmo título; mantido nulo por não haver título original distinto.',
  });

  const editorialNote = nfc(curation.note).trim();

  const album = {
    slug,
    album_title: albumTitle,
    original_title: null,
    artists,
    featured_artists: featuredArtists,
    release_date: releaseDate,
    edition_title: editionTitle,
    edition_release_date: dzDate,
    cover_url: dzAlbum.cover_xl ?? null,
    cover_source: 'Deezer',
    genres,
    genre_sources: genreSources,
    track_count: tracks.length,
    total_duration_ms: totalDurationMs,
    tracks,
    record_type: 'Album',
    label,
    country,
    catalog_number: catalogNumber,
    barcode,
    spotify_url: null,
    spotify_id: null,
    spotify_url_status: 'nao_verificado',
    deezer_id: deezerId,
    deezer_url: deezerUrl,
    itunes_id: itunesId,
    itunes_url: itunesUrl,
    musicbrainz_release_id: musicbrainzReleaseId,
    musicbrainz_release_group_id: rgId,
    musicbrainz_url: musicbrainzUrl,
    sources,
    verified_at: VERIFIED_AT,
    editorial_note: editorialNote,
    editorial_pick: Boolean(curation.pick),
    manual_fields: [...manual].sort(),
    data_quality: {
      identity_key: null,
      release_date_rule: releaseDateRule,
      release_date_precision: resolved.precision,
      edition_note: nfc(curation.editionNote).trim(),
      conflicts,
      missing_fields: missingFields,
    },
  };
  album.data_quality.identity_key = makeIdentityKey(album);

  // Sanidade: todas as chaves de CATALOG_FIELDS presentes.
  for (const field of CATALOG_FIELDS) {
    if (!(field in album)) throw new Error(`${slug}: campo do catálogo ausente: ${field}`);
  }
  return album;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  const outArg = process.argv.find((arg) => arg.startsWith('--out='));
  const outPath = outArg ? path.resolve(process.cwd(), outArg.slice('--out='.length)) : path.join(ROOT, 'data', 'albums.json');

  const raw = JSON.parse(fs.readFileSync(DEEZER_RAW, 'utf-8'));
  const mb = JSON.parse(fs.readFileSync(MB_RAW, 'utf-8'));
  const rawSlugs = Object.keys(raw.albums);
  const mbSlugs = Object.keys(mb.groups);
  const curationSlugs = Object.keys(CURATION);

  const problems = [];
  if (new Set(SLUG_ORDER).size !== SLUG_ORDER.length) problems.push('SLUG_ORDER contém slugs repetidos.');
  for (const slug of rawSlugs) if (!SLUG_ORDER.includes(slug)) problems.push(`Slug bruto sem posição em SLUG_ORDER: ${slug}`);
  for (const slug of SLUG_ORDER) {
    if (!rawSlugs.includes(slug)) problems.push(`Slug de SLUG_ORDER ausente no snapshot Deezer/iTunes: ${slug}`);
    if (!mbSlugs.includes(slug)) problems.push(`Slug de SLUG_ORDER ausente no snapshot MusicBrainz: ${slug}`);
    if (!curationSlugs.includes(slug)) problems.push(`Slug sem curadoria: ${slug}`);
  }
  for (const slug of curationSlugs) if (!SLUG_ORDER.includes(slug)) problems.push(`Curadoria com slug fora de SLUG_ORDER: ${slug}`);
  if (problems.length > 0) {
    for (const p of problems) console.error(`  ✗ ${p}`);
    process.exit(1);
  }

  const albums = SLUG_ORDER.map((slug) => buildAlbum(slug, raw, mb.groups[slug], CURATION[slug]));

  // Validação e duplicatas.
  const errors = albums.flatMap((album) => validateAlbum(album).map((message) => ({ slug: album.slug, message })));
  const duplicates = detectDuplicates(albums);
  if (errors.length > 0 || duplicates.length > 0) {
    for (const e of errors) console.error(`  ✗ ${e.slug}: ${e.message}`);
    for (const d of duplicates) console.error(`  ✗ duplicata: ${d.a} ↔ ${d.b} (${d.reasons.join('; ')})`);
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(albums, null, 2) + '\n', 'utf-8');

  const totalTracks = albums.reduce((sum, album) => sum + album.track_count, 0);
  const picks = albums.filter((album) => album.editorial_pick).length;
  console.log(`Catálogo gerado: ${path.relative(ROOT, outPath)}`);
  console.log(`  Álbuns: ${albums.length} · Faixas: ${totalTracks} · Escolhas editoriais: ${picks}`);
  console.log(`  Coleta: ${COLLECTED_AT} · Verificação: ${VERIFIED_AT}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
