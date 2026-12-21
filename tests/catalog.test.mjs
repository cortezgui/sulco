import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCatalogReport,
  detectDuplicates,
  extractSpotifyAlbumId,
  makeIdentityKey,
  mergeAlbum,
  normalizeTitle,
  validateAlbum,
} from '../scripts/catalog-lib.mjs';

import { makeAlbum } from './fixtures.mjs';

test('extractSpotifyAlbumId aceita apenas URLs de álbum do Spotify', () => {
  assert.equal(extractSpotifyAlbumId('https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3'), '1DFixLWuPkv3KT3TnV35m3');
  assert.equal(extractSpotifyAlbumId('https://open.spotify.com/album/abc?si=xyz'), 'abc');
  assert.equal(extractSpotifyAlbumId('https://open.spotify.com/playlist/abc'), null);
  assert.equal(extractSpotifyAlbumId('https://open.spotify.com/'), null);
  assert.equal(extractSpotifyAlbumId('http://open.spotify.com/album/abc'), null);
  assert.equal(extractSpotifyAlbumId('javascript:alert(1)'), null);
  assert.equal(extractSpotifyAlbumId(null), null);
});

test('validateAlbum aceita um álbum completo e válido', () => {
  assert.deepEqual(validateAlbum(makeAlbum()), []);
});

test('validateAlbum rejeita campos ausentes, datas e URLs inválidas', () => {
  const errors = validateAlbum(
    makeAlbum({
      slug: 'Slug Inválido',
      album_title: '   ',
      artists: [],
      release_date: '1959-02-30',
      cover_url: 'ftp://exemplo.com/capa.jpg',
      verified_at: '21/12/2026',
      sources: ['não-é-url'],
    })
  );
  const joined = errors.join('\n');
  assert.match(joined, /slug/);
  assert.match(joined, /album_title/);
  assert.match(joined, /artists/);
  assert.match(joined, /release_date/);
  assert.match(joined, /cover_url/);
  assert.match(joined, /verified_at/);
  assert.match(joined, /sources/);
});

test('validateAlbum rejeita datas futuras e artistas duplicados', () => {
  const futureYear = new Date().getUTCFullYear() + 2;
  const errors = validateAlbum(makeAlbum({ release_date: `${futureYear}-01-01`, artists: ['Miles Davis', 'miles davis'] }));
  assert.ok(errors.some((e) => e.includes('futuro')));
  assert.ok(errors.some((e) => e.includes('duplicados')));
});

test('validateAlbum valida ordem, posições, contagem e duração das faixas', () => {
  const album = makeAlbum({
    tracks: [
      { position: 2, title: 'Segunda', duration_ms: 1000, artists: ['A'] },
      { position: 2, title: 'Repetida', duration_ms: 1000, artists: ['A'] },
      { position: 4, title: '', duration_ms: -5, artists: ['A'] },
    ],
    track_count: 5,
    total_duration_ms: 999999,
  });
  const joined = validateAlbum(album).join('\n');
  assert.match(joined, /position duplicada/);
  assert.match(joined, /ordem das faixas/);
  assert.match(joined, /title é obrigatório/);
  assert.match(joined, /duration_ms inválido/);
  assert.match(joined, /track_count \(5\) difere/);
});

test('validateAlbum rejeita total_duration_ms divergente da soma das faixas', () => {
  const errors = validateAlbum(makeAlbum({ total_duration_ms: 123 }));
  assert.ok(errors.some((e) => e.includes('total_duration_ms')));
});

test('validateAlbum exige coerência entre spotify_url e spotify_id', () => {
  const withUrlOnly = makeAlbum({ spotify_url: 'https://open.spotify.com/album/abc123', spotify_id: null });
  assert.deepEqual(validateAlbum(withUrlOnly), []);
  const withIdOnly = makeAlbum({ spotify_url: null, spotify_id: 'abc123' });
  assert.ok(validateAlbum(withIdOnly).some((e) => e.includes('spotify_id sem spotify_url')));
  const mismatched = makeAlbum({ spotify_url: 'https://open.spotify.com/album/abc123', spotify_id: 'outro' });
  assert.ok(validateAlbum(mismatched).some((e) => e.includes('não corresponde')));
  const wrongHost = makeAlbum({ spotify_url: 'https://example.com/album/abc123', spotify_id: null });
  assert.ok(validateAlbum(wrongHost).some((e) => e.includes('open.spotify.com/album')));
});

test('validateAlbum rejeita campos com tipos errados', () => {
  const errors = validateAlbum(
    makeAlbum({
      genres: ['Jazz', 42],
      track_count: 2.5,
      total_duration_ms: -1,
      featured_artists: ['Ok', null],
      data_quality: { identity_key: 'chave-errada' },
    })
  );
  const joined = errors.join('\n');
  assert.match(joined, /genres/);
  assert.match(joined, /track_count/);
  assert.match(joined, /total_duration_ms/);
  assert.match(joined, /featured_artists/);
  assert.match(joined, /identity_key/);
});

test('normalizeTitle remove sufixos de edição para comparação', () => {
  assert.equal(normalizeTitle('Abbey Road (Remastered 2009)'), 'abbey road');
  assert.equal(normalizeTitle('Kind of Blue - Deluxe Edition'), 'kind of blue');
  assert.equal(normalizeTitle('AmarElo'), 'amarelo');
});

test('detectDuplicates identifica mesmo ID externo e mesmo título/artista/ano', () => {
  const a = makeAlbum({ slug: 'a' });
  const sameDeezer = makeAlbum({ slug: 'b', deezer_id: '1441464', album_title: 'Outro', artists: ['Outro'], release_date: '2001-01-01', data_quality: {} });
  const sameIdentity = makeAlbum({
    slug: 'c',
    deezer_id: '999',
    itunes_id: '999',
    musicbrainz_release_id: 'outra',
    musicbrainz_release_group_id: 'outra',
    album_title: 'Kind of Blue (Remastered)',
    artists: ['Miles Davis'],
    release_date: '1959-05-01',
    data_quality: {},
  });
  const unrelated = makeAlbum({
    slug: 'd',
    deezer_id: '123',
    itunes_id: '456',
    musicbrainz_release_id: 'outra-2',
    musicbrainz_release_group_id: 'outra-2',
    album_title: 'Blue',
    artists: ['Joni Mitchell'],
    release_date: '1971-06-22',
    data_quality: {},
  });
  const pairs = detectDuplicates([a, sameDeezer, sameIdentity, unrelated]);
  assert.ok(pairs.some((p) => p.a === 'a' && p.b === 'b' && p.reasons.includes('mesmo deezer_id')));
  assert.ok(pairs.some((p) => p.a === 'a' && p.b === 'c' && p.reasons.some((r) => r.includes('título normalizado'))));
  assert.ok(!pairs.some((p) => p.a === 'd' || p.b === 'd'));
});

test('detectDuplicates não acusa álbuns homônimos de artistas diferentes', () => {
  const pairs = detectDuplicates([
    makeAlbum({ slug: 'cartola-1976', album_title: 'Cartola', artists: ['Cartola'], deezer_id: '1', itunes_id: '1', musicbrainz_release_id: 'm1', musicbrainz_release_group_id: 'g1' }),
    makeAlbum({ slug: 'cartola-1974', album_title: 'Cartola', artists: ['Cartola'], release_date: '1974-01-01', deezer_id: '2', itunes_id: '2', musicbrainz_release_id: 'm2', musicbrainz_release_group_id: 'g2' }),
  ]);
  assert.equal(pairs.length, 0);
});

test('mergeAlbum nunca sobrescreve campos manuais por padrão', () => {
  const existing = makeAlbum({ editorial_note: 'Nota escrita pela curadoria.', editorial_pick: true, manual_fields: ['editorial_note', 'editorial_pick', 'genres'] });
  const incoming = makeAlbum({ editorial_note: 'Texto de outra fonte', editorial_pick: false, genres: ['Pop'], label: 'Outro selo' });
  const { album, changes } = mergeAlbum(existing, incoming);
  assert.equal(album.editorial_note, 'Nota escrita pela curadoria.');
  assert.equal(album.editorial_pick, true);
  assert.deepEqual(album.genres, existing.genres);
  assert.equal(album.label, 'Outro selo');
  assert.deepEqual(changes.sort(), ['label']);
  assert.deepEqual(album.manual_fields, ['editorial_note', 'editorial_pick', 'genres']);
});

test('mergeAlbum só sobrescreve campo manual com overrideManual explícito', () => {
  const existing = makeAlbum({ editorial_note: 'Nota manual', manual_fields: ['editorial_note'] });
  const incoming = makeAlbum({ editorial_note: 'Nova nota revisada' });
  const { album, changes } = mergeAlbum(existing, incoming, { overrideManual: true });
  assert.equal(album.editorial_note, 'Nova nota revisada');
  assert.ok(changes.includes('editorial_note'));
});

test('mergeAlbum não apaga dados confirmados com valores nulos, vazios ou ausentes', () => {
  const existing = makeAlbum({ label: 'Columbia', country: 'US', original_title: 'Kind of Blue', genres: ['Jazz'] });
  const incoming = {
    slug: 'kind-of-blue',
    label: null,
    country: '',
    original_title: undefined,
    genres: [],
    editorial_note: null,
    spotify_url: null,
    spotify_id: null,
    sources: existing.sources,
    verified_at: existing.verified_at,
  };
  const { album, changes } = mergeAlbum(existing, incoming);
  assert.equal(album.label, 'Columbia');
  assert.equal(album.country, 'US');
  assert.equal(album.original_title, 'Kind of Blue');
  assert.deepEqual(album.genres, ['Jazz']);
  assert.deepEqual(changes, []);
});

test('mergeAlbum preenche campos nulos existentes e registra mudanças reais', () => {
  const existing = makeAlbum({ label: null, country: null, catalog_number: null });
  const incoming = makeAlbum({ label: 'Columbia', country: 'US', catalog_number: 'CS 8163' });
  const { album, changes } = mergeAlbum(existing, incoming);
  assert.equal(album.label, 'Columbia');
  assert.equal(album.country, 'US');
  assert.equal(album.catalog_number, 'CS 8163');
  assert.deepEqual(changes.sort(), ['catalog_number', 'country', 'label']);
});

test('mergeAlbum trata editorial_pick=false como valor real, não como vazio', () => {
  const existing = makeAlbum({ editorial_pick: true, manual_fields: [] });
  const incoming = makeAlbum({ editorial_pick: false, manual_fields: [] });
  const { album, changes } = mergeAlbum(existing, incoming);
  assert.equal(album.editorial_pick, false);
  assert.ok(changes.includes('editorial_pick'));
});

test('buildCatalogReport resume cobertura, lacunas, gêneros e erros', () => {
  const a = makeAlbum();
  const b = makeAlbum({
    slug: 'sem-spotify',
    album_title: 'Blue',
    artists: ['Joni Mitchell'],
    release_date: '1971-06-22',
    genres: ['Folk'],
    label: null,
    country: null,
    deezer_id: '254297',
    itunes_id: '1492263092',
    musicbrainz_release_id: 'outra',
    musicbrainz_release_group_id: 'outra',
    track_count: 1,
    total_duration_ms: 1000,
    tracks: [{ position: 1, title: 'All I Want', duration_ms: 1000, artists: ['Joni Mitchell'] }],
    data_quality: {},
  });
  const report = buildCatalogReport([a, b]);
  assert.equal(report.total_albums, 2);
  assert.equal(report.total_tracks, 3);
  assert.equal(report.coverage.label, 1);
  assert.deepEqual(report.missing.label, ['sem-spotify']);
  assert.deepEqual(report.missing.spotify_url.sort(), ['kind-of-blue', 'sem-spotify']);
  assert.deepEqual(report.genre_counts, { Jazz: 1, Folk: 1 });
  assert.deepEqual(report.decade_counts, { '1950': 1, '1970': 1 });
  assert.deepEqual(report.validation_errors, []);
  assert.equal(report.sources_used.includes('cdn-images.dzcdn.net'), false);
});
