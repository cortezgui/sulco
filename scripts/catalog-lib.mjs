/**
 * Sulco — biblioteca de validação, deduplicação e mesclagem do catálogo.
 * Funções puras usadas pelos scripts de importação/sincronização e pelos testes.
 */

export const CATALOG_FIELDS = [
  'album_title',
  'original_title',
  'artists',
  'featured_artists',
  'release_date',
  'edition_title',
  'edition_release_date',
  'cover_url',
  'cover_source',
  'genres',
  'genre_sources',
  'track_count',
  'total_duration_ms',
  'tracks',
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
  'sources',
  'verified_at',
  'editorial_note',
  'editorial_pick',
  'data_quality',
];

/** Campos que a sincronização externa nunca deve apagar quando vierem nulos. */
export const NULLABLE_FIELDS = new Set([
  'original_title',
  'release_date',
  'edition_title',
  'edition_release_date',
  'cover_url',
  'cover_source',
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
]);

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Remove sufixos de edição para comparação de duplicatas. */
export function normalizeTitle(value) {
  const withoutEdition = String(value ?? '')
    .replace(/\s*[\(\[][^)\]]*(remaster|deluxe|edition|edicao|expanded|anniversary|mono|stereo|legacy|version|mix)[^)\]]*[\)\]]/gi, ' ')
    .replace(/\s+-\s+(remaster(ed)?|deluxe|expanded|anniversary).*$/gi, ' ');
  return normalizeText(withoutEdition);
}

export function normalizeArtistName(value) {
  return normalizeText(value).replace(/^the /, '');
}

export function slugify(value) {
  return normalizeText(value).replace(/ /g, '-');
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isValidHttpUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    if (!url.hostname.includes('.') || url.hostname === 'localhost') return false;
    return true;
  } catch {
    return false;
  }
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function isNonNegativeInt(value) {
  return Number.isInteger(value) && value >= 0;
}

export function extractSpotifyAlbumId(url) {
  if (typeof url !== 'string') return null;
  const match = url.match(/^https:\/\/open\.spotify\.com\/album\/([A-Za-z0-9]+)(?:\?.*)?$/);
  return match ? match[1] : null;
}

/**
 * Valida um álbum no formato do briefing (+ campos extras do Sulco).
 * Retorna uma lista de erros legíveis; lista vazia significa válido.
 */
export function validateAlbum(album) {
  const errors = [];
  if (!isPlainObject(album)) return ['Álbum deve ser um objeto.'];

  if (!isNonEmptyString(album.slug) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(album.slug)) {
    errors.push('slug ausente ou inválido (use apenas minúsculas, números e hífens).');
  }
  if (!isNonEmptyString(album.album_title)) errors.push('album_title é obrigatório.');

  if (!Array.isArray(album.artists) || album.artists.length === 0) {
    errors.push('artists deve ser uma lista não vazia de artistas principais.');
  } else {
    album.artists.forEach((artist, i) => {
      if (!isNonEmptyString(artist)) errors.push(`artists[${i}] deve ser uma string não vazia.`);
    });
    const unique = new Set(album.artists.map(normalizeArtistName));
    if (unique.size !== album.artists.length) errors.push('artists contém nomes duplicados.');
  }
  if (album.featured_artists != null) {
    if (!Array.isArray(album.featured_artists) || album.featured_artists.some((a) => !isNonEmptyString(a))) {
      errors.push('featured_artists deve ser uma lista de strings.');
    }
  }

  for (const field of ['release_date', 'edition_release_date']) {
    if (album[field] != null && !isValidDate(album[field])) {
      errors.push(`${field} deve estar no formato YYYY-MM-DD ou ser null.`);
    }
  }
  if (isValidDate(album.release_date) && new Date(`${album.release_date}T00:00:00Z`).getTime() > Date.now() + 86400000) {
    errors.push('release_date não pode estar no futuro.');
  }

  if (album.cover_url != null && !isValidHttpUrl(album.cover_url)) errors.push('cover_url inválida.');
  if (!Array.isArray(album.genres) || album.genres.some((g) => !isNonEmptyString(g))) {
    errors.push('genres deve ser uma lista de strings.');
  }

  if (album.track_count != null && (!Number.isInteger(album.track_count) || album.track_count < 1)) {
    errors.push('track_count deve ser um inteiro positivo ou null.');
  }
  if (album.total_duration_ms != null && !isNonNegativeInt(album.total_duration_ms)) {
    errors.push('total_duration_ms deve ser um inteiro não negativo ou null.');
  }
  if (!Array.isArray(album.tracks) || album.tracks.length === 0) {
    errors.push('tracks deve ser uma lista não vazia.');
  } else {
    const seenPositions = new Set();
    let sum = 0;
    let allHaveDuration = true;
    album.tracks.forEach((track, i) => {
      const label = `tracks[${i}]`;
      if (!isPlainObject(track)) {
        errors.push(`${label} deve ser um objeto.`);
        return;
      }
      if (!Number.isInteger(track.position) || track.position < 1) errors.push(`${label}.position inválido.`);
      if (seenPositions.has(track.position)) errors.push(`${label}.position duplicada (${track.position}).`);
      seenPositions.add(track.position);
      if (!isNonEmptyString(track.title)) errors.push(`${label}.title é obrigatório.`);
      if (!Array.isArray(track.artists) || track.artists.some((a) => !isNonEmptyString(a))) {
        errors.push(`${label}.artists deve ser uma lista de strings.`);
      }
      if (track.duration_ms == null) allHaveDuration = false;
      else if (!isNonNegativeInt(track.duration_ms)) errors.push(`${label}.duration_ms inválido.`);
      else sum += track.duration_ms;
    });
    const positions = album.tracks.map((t) => t?.position).sort((a, b) => a - b);
    positions.forEach((position, index) => {
      if (position !== index + 1) errors.push('A ordem das faixas deve ser sequencial começando em 1.');
    });
    if (album.track_count != null && album.track_count !== album.tracks.length) {
      errors.push(`track_count (${album.track_count}) difere do número de faixas (${album.tracks.length}).`);
    }
    if (album.total_duration_ms != null && allHaveDuration && album.total_duration_ms !== sum) {
      errors.push(`total_duration_ms (${album.total_duration_ms}) difere da soma das faixas (${sum}).`);
    }
  }

  if (!Array.isArray(album.sources) || album.sources.length === 0) {
    errors.push('sources deve listar ao menos uma URL de fonte.');
  } else {
    album.sources.forEach((source, i) => {
      if (!isValidHttpUrl(source)) errors.push(`sources[${i}] não é uma URL http(s) válida.`);
    });
  }
  if (!isValidDate(album.verified_at)) errors.push('verified_at deve estar no formato YYYY-MM-DD.');

  if (album.spotify_url != null) {
    const id = extractSpotifyAlbumId(album.spotify_url);
    if (!id) errors.push('spotify_url deve apontar para open.spotify.com/album/{id}.');
    else if (album.spotify_id != null && album.spotify_id !== id) {
      errors.push('spotify_id não corresponde ao ID presente em spotify_url.');
    }
  }
  if (album.spotify_id != null && album.spotify_url == null) {
    errors.push('spotify_id sem spotify_url verificável.');
  }

  for (const [key, value] of Object.entries(album)) {
    if (value != null && ['deezer_url', 'itunes_url', 'musicbrainz_url'].includes(key) && !isValidHttpUrl(value)) {
      errors.push(`${key} inválida.`);
    }
  }
  if (album.album_title && album.artists?.[0]) {
    const year = album.release_date ? album.release_date.slice(0, 4) : 'sem-data';
    if (album.data_quality?.identity_key && album.data_quality.identity_key !== makeIdentityKey(album)) {
      errors.push('data_quality.identity_key não corresponde a título/artista/ano normalizados.');
    }
    void year;
  }
  return errors;
}

export function makeIdentityKey(album) {
  const year = album.release_date ? String(album.release_date).slice(0, 4) : 'sem-data';
  return [normalizeTitle(album.album_title), normalizeArtistName(album.artists?.[0] ?? ''), year].join('|');
}

/**
 * Detecta possíveis duplicatas por identificadores externos e por título/artista/ano.
 * Retorna pares com os motivos encontrados.
 */
export function detectDuplicates(albums) {
  const pairs = [];
  const list = Array.isArray(albums) ? albums : [];
  const idFields = [
    ['deezer_id', 'mesmo deezer_id'],
    ['itunes_id', 'mesmo itunes_id'],
    ['musicbrainz_release_id', 'mesma release do MusicBrainz'],
    ['musicbrainz_release_group_id', 'mesmo release group do MusicBrainz'],
    ['spotify_id', 'mesmo spotify_id'],
  ];

  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      const reasons = [];
      for (const [field, label] of idFields) {
        if (a?.[field] != null && b?.[field] != null && String(a[field]) === String(b[field])) reasons.push(label);
      }
      const titleA = normalizeTitle(a?.album_title);
      const titleB = normalizeTitle(b?.album_title);
      const artistA = normalizeArtistName(a?.artists?.[0]);
      const artistB = normalizeArtistName(b?.artists?.[0]);
      const yearA = a?.release_date ? String(a.release_date).slice(0, 4) : null;
      const yearB = b?.release_date ? String(b.release_date).slice(0, 4) : null;
      if (titleA && titleA === titleB && artistA && artistA === artistB && yearA && yearA === yearB) {
        reasons.push('mesmo título normalizado + artista principal + ano');
      }
      if (reasons.length > 0) {
        pairs.push({ a: a?.slug ?? `#${i}`, b: b?.slug ?? `#${j}`, reasons });
      }
    }
  }
  return pairs;
}

function isBlank(value) {
  return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function sameValue(a, b) {
  if (a === b) return true;
  try {
    // Ordem de chaves em JSONB/objetos não deve contar como alteração.
    return stableStringify(a) === stableStringify(b);
  } catch {
    return false;
  }
}

/**
 * Mescla um registro externo/curatorial em um registro existente.
 * Regra de precedência: campos revisados manualmente (manual_fields) nunca são
 * sobrescritos por padrão; valores nulos recebidos não apagam dados existentes.
 * `overrideManual: true` é a única forma explícita de sobrescrever campos manuais.
 */
export function mergeAlbum(existing, incoming, { overrideManual = false } = {}) {
  const protectedFields = new Set(overrideManual ? [] : existing?.manual_fields ?? []);
  const merged = { ...existing };
  const changes = [];

  for (const field of CATALOG_FIELDS) {
    if (!(field in incoming)) continue;
    if (protectedFields.has(field)) continue;
    const next = incoming[field];

    // Nunca apaga dados confirmados com um valor ausente vindo de fonte externa.
    if (isBlank(next) && !isBlank(existing?.[field])) continue;

    // editorial_pick é booleano: false é um valor válido, não "vazio".
    if (!sameValue(existing?.[field], next)) {
      merged[field] = next;
      changes.push(field);
    }
  }

  const manualFields = new Set(existing?.manual_fields ?? []);
  if (overrideManual) {
    for (const field of incoming.manual_fields ?? []) manualFields.add(field);
  } else {
    for (const field of incoming.manual_fields ?? []) manualFields.add(field);
  }
  merged.manual_fields = [...manualFields].sort();
  if (!sameValue(existing?.manual_fields ?? [], merged.manual_fields)) changes.push('manual_fields');
  return { album: merged, changes };
}

/**
 * Relatório de cobertura: quantos álbuns têm cada campo preenchido,
 * campos ausentes e problemas de validação/duplicatas.
 */
export function buildCatalogReport(albums, { duplicates = [] } = {}) {
  const total = albums.length;
  const coverage = {};
  const missing = {};
  for (const field of CATALOG_FIELDS) {
    if (['tracks', 'artists', 'genres'].includes(field)) continue;
    const present = albums.filter((album) => !isBlank(album[field])).length;
    coverage[field] = present;
    missing[field] = albums.filter((album) => isBlank(album[field])).map((album) => album.slug);
  }
  const validationErrors = albums.flatMap((album) =>
    validateAlbum(album).map((message) => ({ slug: album.slug, message }))
  );
  const genreCounts = {};
  const decadeCounts = {};
  for (const album of albums) {
    for (const genre of album.genres ?? []) genreCounts[genre] = (genreCounts[genre] ?? 0) + 1;
    if (album.release_date) {
      const decade = `${album.release_date.slice(0, 3)}0`;
      decadeCounts[decade] = (decadeCounts[decade] ?? 0) + 1;
    }
  }
  return {
    generated_at: new Date().toISOString(),
    total_albums: total,
    total_tracks: albums.reduce((sum, album) => sum + (album.tracks?.length ?? 0), 0),
    total_duration_ms: albums.reduce((sum, album) => sum + (album.total_duration_ms ?? 0), 0),
    coverage,
    missing,
    genre_counts: Object.fromEntries(Object.entries(genreCounts).sort((a, b) => b[1] - a[1])),
    decade_counts: Object.fromEntries(Object.entries(decadeCounts).sort()),
    duplicates,
    validation_errors: validationErrors,
    editorial_picks: albums.filter((album) => album.editorial_pick).map((album) => album.slug),
    sources_used: [...new Set(albums.flatMap((album) => album.sources ?? []).map((url) => new URL(url).hostname))].sort(),
    albums: albums.map((album) => ({
      slug: album.slug,
      title: album.album_title,
      artists: album.artists,
      release_date: album.release_date,
      tracks: album.track_count,
      genres: album.genres,
      label: album.label ?? null,
      country: album.country ?? null,
      musicbrainz_release_id: album.musicbrainz_release_id ?? null,
      spotify_url: album.spotify_url ?? null,
      sources: album.sources,
      verified_at: album.verified_at,
      data_quality: album.data_quality ?? {},
    })),
  };
}
