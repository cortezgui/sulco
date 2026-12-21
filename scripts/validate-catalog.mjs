#!/usr/bin/env node
/**
 * Validação completa do catálogo curado (data/albums.json).
 *
 * Além das regras de validateAlbum (tipos, datas, URLs, ordem das faixas,
 * totais, coerência Spotify), confere regras do Sulco: campos manuais,
 * fontes de gênero, cobertura da curadoria, status do Spotify, HTTPS e
 * consistência entre arquivos.
 *
 * Uso: node scripts/validate-catalog.mjs [--file=data/albums.json] [--quiet]
 * Saída: código 0 se válido; 1 se houver qualquer erro.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CATALOG_FIELDS,
  detectDuplicates,
  isValidDate,
  validateAlbum,
} from './catalog-lib.mjs';
import { CURATION, SLUG_ORDER } from './catalog-curation.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const fileArg = args.find((arg) => arg.startsWith('--file='));
const catalogPath = fileArg ? path.resolve(process.cwd(), fileArg.slice('--file='.length)) : path.join(ROOT, 'data', 'albums.json');
const quiet = args.includes('--quiet');

const GENRE_SOURCES = new Set(['deezer', 'itunes', 'musicbrainz', 'curadoria']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SPOTIFY_STATUSES = new Set(['nao_verificado', 'verificado']);

function checkExtra(album, today) {
  const errors = [];
  const add = (message) => errors.push(message);

  for (const field of CATALOG_FIELDS) {
    if (!(field in album)) add(`campo obrigatório ausente: ${field}`);
  }

  // Curadoria/editorial.
  if (typeof album.editorial_note !== 'string' || album.editorial_note.trim().length < 20) {
    add('editorial_note ausente ou curta demais (mínimo 20 caracteres).');
  }
  if (typeof album.editorial_pick !== 'boolean') add('editorial_pick deve ser booleano.');
  if (!Array.isArray(album.manual_fields)) add('manual_fields deve ser uma lista.');
  else {
    for (const field of album.manual_fields) {
      if (!CATALOG_FIELDS.includes(field)) add(`manual_fields contém campo desconhecido: ${field}`);
    }
    for (const required of ['release_date', 'genres', 'editorial_note', 'editorial_pick']) {
      if (!album.manual_fields.includes(required)) add(`manual_fields deveria incluir "${required}" (campo curado).`);
    }
  }

  // Gêneros e fontes.
  if (!album.genre_sources || typeof album.genre_sources !== 'object' || Array.isArray(album.genre_sources)) {
    add('genre_sources deve ser um objeto.');
  } else {
    const keys = Object.keys(album.genre_sources);
    if (JSON.stringify(keys) !== JSON.stringify(album.genres ?? [])) {
      add('genre_sources deve ter exatamente as mesmas chaves (e ordem) de genres.');
    }
    for (const [genre, sources] of Object.entries(album.genre_sources)) {
      if (!Array.isArray(sources) || sources.length === 0) add(`genre_sources["${genre}"] deve listar ao menos uma fonte.`);
      else {
        for (const source of sources) {
          if (!GENRE_SOURCES.has(source)) add(`genre_sources["${genre}"] tem fonte inválida: ${source}`);
        }
      }
    }
  }
  if (new Set(album.genres ?? []).size !== (album.genres ?? []).length) add('genres contém itens repetidos.');

  // Spotify: nunca inventar URL/ID.
  if (!SPOTIFY_STATUSES.has(album.spotify_url_status)) add(`spotify_url_status inválido: ${album.spotify_url_status}`);
  if (album.spotify_url_status === 'nao_verificado') {
    if (album.spotify_url !== null || album.spotify_id !== null) {
      add('spotify_url_status "nao_verificado" exige spotify_url e spotify_id nulos.');
    }
  }
  if (album.spotify_url_status === 'verificado' && !album.spotify_url) {
    add('spotify_url_status "verificado" exige spotify_url preenchido.');
  }

  // Fontes e URLs.
  for (const key of ['deezer_url', 'itunes_url', 'musicbrainz_url', 'cover_url']) {
    const value = album[key];
    if (value != null && !/^https:\/\//.test(value)) add(`${key} deveria usar HTTPS.`);
  }
  for (const [index, url] of (album.sources ?? []).entries()) {
    if (!/^https:\/\//.test(url)) add(`sources[${index}] deveria usar HTTPS: ${url}`);
  }
  const hosts = new Set((album.sources ?? []).map((url) => new URL(url).hostname));
  for (const host of ['api.deezer.com', 'musicbrainz.org']) {
    if (!hosts.has(host)) add(`sources deveria citar ${host}.`);
  }
  if (album.itunes_id && !hosts.has('itunes.apple.com')) add('álbum com itunes_id deveria citar itunes.apple.com em sources.');

  // Identificadores.
  if (album.deezer_id != null && !/^\d+$/.test(String(album.deezer_id))) add('deezer_id deveria ser numérico.');
  if (album.itunes_id != null && !/^\d+$/.test(String(album.itunes_id))) add('itunes_id deveria ser numérico.');
  if (album.musicbrainz_release_id != null && !UUID_RE.test(album.musicbrainz_release_id)) add('musicbrainz_release_id não é UUID.');
  if (album.musicbrainz_release_group_id != null && !UUID_RE.test(album.musicbrainz_release_group_id)) {
    add('musicbrainz_release_group_id não é UUID.');
  }
  if (album.musicbrainz_url !== `https://musicbrainz.org/release/${album.musicbrainz_release_id}`) {
    add('musicbrainz_url não corresponde a musicbrainz_release_id.');
  }

  // Datas.
  if (isValidDate(album.release_date) && album.release_date > today) add(`release_date futura: ${album.release_date}`);
  if (isValidDate(album.verified_at) && album.verified_at > today) add(`verified_at futura: ${album.verified_at}`);
  if (album.release_date && album.edition_release_date && album.release_date > album.edition_release_date && album.edition_release_date.slice(0, 4) !== album.release_date.slice(0, 4)) {
    // Não é erro: reedição pode ser anterior à data original adotada (ex.: Deezer com data de catálogo). Só registra se muito estranho.
    const gapYears = Number(album.release_date.slice(0, 4)) - Number(album.edition_release_date.slice(0, 4));
    if (gapYears > 1) add(`edition_release_date (${album.edition_release_date}) é mais de um ano anterior à release_date (${album.release_date}).`);
  }
  const dq = album.data_quality ?? {};
  if (!['day', 'month', 'year'].includes(dq.release_date_precision)) add('data_quality.release_date_precision ausente ou inválido.');
  if (typeof dq.edition_note !== 'string' || dq.edition_note.trim().length < 10) add('data_quality.edition_note ausente.');
  if (!Array.isArray(dq.conflicts)) add('data_quality.conflicts deve ser uma lista.');
  else {
    for (const conflict of dq.conflicts) {
      if (!conflict || typeof conflict.field !== 'string' || !Array.isArray(conflict.values) || typeof conflict.resolution !== 'string') {
        add('data_quality.conflicts contém item fora do formato {field, values[], resolution}.');
      }
    }
  }
  if (!Array.isArray(dq.missing_fields)) add('data_quality.missing_fields deve ser uma lista.');
  else {
    const missingNames = new Set();
    for (const item of dq.missing_fields) {
      if (!item || typeof item.field !== 'string' || typeof item.reason !== 'string' || item.reason.trim().length < 8) {
        add('data_quality.missing_fields contém item fora do formato {field, reason}.');
      } else missingNames.add(item.field);
    }
    if (album.spotify_url == null && !missingNames.has('spotify_url')) add('spotify_url nulo deveria constar em data_quality.missing_fields.');
    if (album.itunes_id == null && !missingNames.has('itunes_id')) add('itunes_id nulo deveria constar em data_quality.missing_fields.');
    if (album.catalog_number == null && !missingNames.has('catalog_number')) {
      add('catalog_number nulo deveria constar em data_quality.missing_fields.');
    }
  }

  return errors;
}

function main() {
  if (!fs.existsSync(catalogPath)) {
    console.error(`Arquivo não encontrado: ${catalogPath}`);
    process.exit(1);
  }
  let catalog;
  try {
    catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf-8'));
  } catch (error) {
    console.error(`JSON inválido em ${catalogPath}: ${error.message}`);
    process.exit(1);
  }
  if (!Array.isArray(catalog)) {
    console.error('O catálogo deve ser um array JSON de álbuns.');
    process.exit(1);
  }

  const today = new Date().toISOString().slice(0, 10);
  const issues = [];
  const slugs = catalog.map((album) => album?.slug);
  if (new Set(slugs).size !== slugs.length) issues.push({ slug: '(catálogo)', message: 'slugs repetidos.' });

  // Cobertura da curadoria: todo slug do catálogo tem curadoria e vice-versa.
  for (const slug of SLUG_ORDER) if (!slugs.includes(slug)) issues.push({ slug, message: 'slug da curadoria ausente no catálogo.' });
  for (const slug of slugs) if (!SLUG_ORDER.includes(slug)) issues.push({ slug, message: 'slug do catálogo sem curadoria correspondente.' });
  for (const slug of Object.keys(CURATION)) if (!SLUG_ORDER.includes(slug)) issues.push({ slug, message: 'curadoria fora de SLUG_ORDER.' });

  for (const album of catalog) {
    for (const message of validateAlbum(album)) issues.push({ slug: album?.slug ?? '(sem slug)', message });
    for (const message of checkExtra(album, today)) issues.push({ slug: album?.slug ?? '(sem slug)', message });
  }
  for (const duplicate of detectDuplicates(catalog)) {
    issues.push({ slug: `${duplicate.a} ↔ ${duplicate.b}`, message: `possível duplicata: ${duplicate.reasons.join('; ')}` });
  }

  const totalTracks = catalog.reduce((sum, album) => sum + (album.tracks?.length ?? 0), 0);
  const totalMs = catalog.reduce((sum, album) => sum + (album.total_duration_ms ?? 0), 0);
  const picks = catalog.filter((album) => album.editorial_pick).length;
  const precision = catalog.reduce((acc, album) => {
    const key = album.data_quality?.release_date_precision ?? 'desconhecida';
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  if (issues.length > 0) {
    console.error(`✗ Catálogo inválido: ${issues.length} problema(s) encontrado(s) em ${catalog.length} álbum(ns).`);
    for (const issue of issues) console.error(`  ✗ ${issue.slug}: ${issue.message}`);
    process.exit(1);
  }

  if (!quiet) {
    console.log(`✔ Catálogo válido: ${path.relative(ROOT, catalogPath)}`);
    console.log(`  Álbuns: ${catalog.length} · Faixas: ${totalTracks} · Duração total: ${(totalMs / 3600000).toFixed(1)} h · Escolhas editoriais: ${picks}`);
    console.log(`  Precisão das datas originais: ${Object.entries(precision).map(([k, v]) => `${k}=${v}`).join(', ')}`);
    console.log('  Erros: 0 · Duplicatas: 0');
  }
}

main();
