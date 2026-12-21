-- Sulco — esquema relacional
-- Catálogo externo (albums, tracks, artists, genres) é separado dos dados gerados por usuários.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ─────────────────────────────────────────────────────────────
-- CATÁLOGO EXTERNO (importado de data/albums.json)
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  original_title TEXT,
  release_date TEXT,
  edition_title TEXT,
  edition_release_date TEXT,
  cover_url TEXT,
  cover_source TEXT,
  track_count INTEGER,
  total_duration_ms INTEGER,
  record_type TEXT,
  label TEXT,
  country TEXT,
  catalog_number TEXT,
  barcode TEXT,
  spotify_url TEXT,
  spotify_id TEXT,
  spotify_url_status TEXT,
  deezer_id TEXT,
  deezer_url TEXT,
  itunes_id TEXT,
  itunes_url TEXT,
  musicbrainz_release_id TEXT,
  musicbrainz_release_group_id TEXT,
  musicbrainz_url TEXT,
  sources_json TEXT NOT NULL DEFAULT '[]',
  genre_sources_json TEXT NOT NULL DEFAULT '{}',
  verified_at TEXT,
  editorial_note TEXT,
  editorial_pick INTEGER NOT NULL DEFAULT 0,
  manual_fields_json TEXT NOT NULL DEFAULT '[]',
  data_quality_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_albums_deezer ON albums(deezer_id) WHERE deezer_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_albums_musicbrainz ON albums(musicbrainz_release_id) WHERE musicbrainz_release_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_albums_spotify ON albums(spotify_id) WHERE spotify_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS artists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  musicbrainz_artist_id TEXT
);

CREATE TABLE IF NOT EXISTS album_artists (
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  artist_id INTEGER NOT NULL REFERENCES artists(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('main', 'featured')),
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (album_id, artist_id, role)
);

CREATE TABLE IF NOT EXISTS genres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS album_genres (
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (album_id, genre_id)
);

CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  disc_number INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  duration_ms INTEGER,
  artists_json TEXT NOT NULL DEFAULT '[]',
  UNIQUE (album_id, disc_number, position)
);

CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album_id, disc_number, position);

-- ─────────────────────────────────────────────────────────────
-- USUÁRIOS E SESSÕES
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  bio TEXT,
  avatar_color TEXT NOT NULL DEFAULT 'coral',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- ─────────────────────────────────────────────────────────────
-- DADOS DO USUÁRIO — diário, resenhas, favoritos, listas, relações
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS diary_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  listened_on TEXT NOT NULL,
  rating REAL,
  review TEXT,
  listened_again INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_entries_user_date ON diary_entries(user_id, listened_on DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_entries_album ON diary_entries(album_id, listened_on DESC, id DESC);

CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, album_id)
);

CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS want_to_listen (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, album_id)
);

CREATE INDEX IF NOT EXISTS idx_want_user ON want_to_listen(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  is_public INTEGER NOT NULL DEFAULT 1,
  is_ranked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lists_user ON lists(user_id);

CREATE TABLE IF NOT EXISTS list_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  note TEXT,
  added_at TEXT NOT NULL,
  UNIQUE (list_id, album_id)
);

CREATE INDEX IF NOT EXISTS idx_list_items_list ON list_items(list_id, position);

CREATE TABLE IF NOT EXISTS list_likes (
  list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (list_id, user_id)
);

CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  following_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);

CREATE TABLE IF NOT EXISTS entry_likes (
  entry_id INTEGER NOT NULL REFERENCES diary_entries(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (entry_id, user_id)
);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('logged', 'reviewed', 'listed', 'followed')),
  album_id INTEGER REFERENCES albums(id) ON DELETE CASCADE,
  entry_id INTEGER REFERENCES diary_entries(id) ON DELETE CASCADE,
  list_id INTEGER REFERENCES lists(id) ON DELETE CASCADE,
  target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_activities_created ON activities(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id, created_at DESC);
