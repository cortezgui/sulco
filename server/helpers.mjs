import { nowIso } from './db.mjs';
import { publicUser } from './auth.mjs';

export const AVATAR_COLORS = ['coral', 'lime', 'lilac', 'sky', 'rose', 'mint', 'amber', 'sand'];

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function getAlbumArtists(db, albumId) {
  const rows = db
    .prepare(
      `SELECT ar.id, ar.name, ar.slug, aa.role, aa.position
       FROM album_artists aa JOIN artists ar ON ar.id = aa.artist_id
       WHERE aa.album_id = ? ORDER BY aa.role DESC, aa.position ASC, ar.name ASC`
    )
    .all(albumId);
  return {
    main: rows.filter((r) => r.role === 'main').map(({ id, name, slug }) => ({ id, name, slug })),
    featured: rows.filter((r) => r.role === 'featured').map(({ id, name, slug }) => ({ id, name, slug })),
  };
}

export function getAlbumGenres(db, albumId) {
  return db
    .prepare(
      `SELECT g.id, g.name, g.slug FROM album_genres ag JOIN genres g ON g.id = ag.genre_id
       WHERE ag.album_id = ? ORDER BY ag.position ASC, g.name ASC`
    )
    .all(albumId)
    .map(({ id, name, slug }) => ({ id, name, slug }));
}

export function getRatingAggregate(db, albumId) {
  const winners = db
    .prepare(
      `WITH ranked AS (
         SELECT rating, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY listened_on DESC, id DESC) AS rn
         FROM diary_entries WHERE album_id = ? AND rating IS NOT NULL
       )
       SELECT COUNT(*) AS ratings_count, ROUND(AVG(rating), 2) AS avg_rating FROM ranked WHERE rn = 1`
    )
    .get(albumId);
  const extras = db
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM diary_entries WHERE album_id = ?) AS listens_count,
         (SELECT COUNT(*) FROM diary_entries WHERE album_id = ? AND review IS NOT NULL AND TRIM(review) <> '') AS reviews_count,
         (SELECT COUNT(*) FROM favorites WHERE album_id = ?) AS favorites_count`
    )
    .get(albumId, albumId, albumId);
  return {
    avgRating: winners.avg_rating == null ? null : Number(winners.avg_rating),
    ratingsCount: Number(winners.ratings_count || 0),
    reviewsCount: Number(extras.reviews_count || 0),
    listensCount: Number(extras.listens_count || 0),
    favoritesCount: Number(extras.favorites_count || 0),
  };
}

export function getUserAlbumState(db, userId, albumId) {
  if (!userId) return null;
  const favorite = Boolean(db.prepare('SELECT 1 FROM favorites WHERE user_id = ? AND album_id = ?').get(userId, albumId));
  const want = Boolean(db.prepare('SELECT 1 FROM want_to_listen WHERE user_id = ? AND album_id = ?').get(userId, albumId));
  const counts = db
    .prepare('SELECT COUNT(*) AS listens_count, MIN(listened_on) AS first_listened_on FROM diary_entries WHERE user_id = ? AND album_id = ?')
    .get(userId, albumId);
  const latest = db
    .prepare('SELECT id, rating, listened_on, review FROM diary_entries WHERE user_id = ? AND album_id = ? ORDER BY listened_on DESC, id DESC LIMIT 1')
    .get(userId, albumId);
  return {
    favorite,
    want,
    listensCount: Number(counts.listens_count || 0),
    firstListenedOn: counts.first_listened_on ?? null,
    myRating: latest?.rating ?? null,
    lastListenedOn: latest?.listened_on ?? null,
    lastEntryId: latest?.id ?? null,
  };
}

export function getAlbumSummary(db, row, userId = null) {
  if (!row) return null;
  const { main, featured } = getAlbumArtists(db, row.id);
  const genres = getAlbumGenres(db, row.id);
  const aggregate = getRatingAggregate(db, row.id);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    originalTitle: row.original_title,
    artists: main.map((a) => a.name),
    mainArtists: main,
    featuredArtists: featured.map((a) => a.name),
    releaseDate: row.release_date,
    year: row.release_date ? Number(row.release_date.slice(0, 4)) : null,
    coverUrl: row.cover_url,
    coverSource: row.cover_source,
    genres,
    trackCount: row.track_count,
    totalDurationMs: row.total_duration_ms,
    label: row.label,
    country: row.country,
    editorialNote: row.editorial_note,
    editorialPick: Boolean(row.editorial_pick),
    verifiedAt: row.verified_at,
    ...aggregate,
    userState: getUserAlbumState(db, userId, row.id),
  };
}

export function getAlbumRowBySlug(db, slug) {
  return db.prepare('SELECT * FROM albums WHERE slug = ?').get(slug);
}

export function getAlbumRowById(db, id) {
  return db.prepare('SELECT * FROM albums WHERE id = ?').get(id);
}

export function getAlbumSummaryBySlug(db, slug, userId = null) {
  return getAlbumSummary(db, getAlbumRowBySlug(db, slug), userId);
}

export function getAlbumSummaryById(db, id, userId = null) {
  return getAlbumSummary(db, getAlbumRowById(db, id), userId);
}

export function getAlbumDetail(db, row, userId = null) {
  const summary = getAlbumSummary(db, row, userId);
  const tracks = db
    .prepare(
      `SELECT position, disc_number, title, duration_ms, artists_json, id
       FROM tracks WHERE album_id = ? ORDER BY disc_number ASC, position ASC`
    )
    .all(row.id)
    .map((t) => ({
      id: t.id,
      position: t.position,
      discNumber: t.disc_number,
      title: t.title,
      durationMs: t.duration_ms,
      artists: parseJson(t.artists_json, []),
    }));

  const reviews = getEntriesForAlbum(db, row.id, userId, { onlyReviews: true, limit: 40 });
  const ratingDistribution = [];
  for (let score = 0.5; score <= 5; score += 0.5) ratingDistribution.push({ rating: score, count: 0 });
  const latestRatings = db
    .prepare(
      `WITH ranked AS (
         SELECT rating, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY listened_on DESC, id DESC) AS rn
         FROM diary_entries WHERE album_id = ? AND rating IS NOT NULL
       ) SELECT rating FROM ranked WHERE rn = 1`
    )
    .all(row.id);
  for (const { rating } of latestRatings) {
    const bucket = ratingDistribution.find((b) => b.rating === Number(rating));
    if (bucket) bucket.count += 1;
  }

  const similarRows = db
    .prepare(
      `SELECT a.*, COUNT(ag.genre_id) AS shared
       FROM albums a
       JOIN album_genres ag ON ag.album_id = a.id
       WHERE a.id <> ? AND ag.genre_id IN (SELECT genre_id FROM album_genres WHERE album_id = ?)
       GROUP BY a.id
       ORDER BY shared DESC, ABS(COALESCE(CAST(substr(a.release_date, 1, 4) AS INTEGER), 2000) - COALESCE(CAST(substr(?, 1, 4) AS INTEGER), 2000)) ASC
       LIMIT 4`
    )
    .all(row.id, row.id, row.release_date ?? '2000-01-01');

  const latestEntryRow = userId
    ? db
        .prepare('SELECT id FROM diary_entries WHERE user_id = ? AND album_id = ? ORDER BY listened_on DESC, id DESC LIMIT 1')
        .get(userId, row.id)
    : null;

  return {
    ...summary,
    tracks,
    ratingDistribution,
    reviews,
    similar: similarRows.map((r) => getAlbumSummary(db, r, userId)),
    latestEntry: latestEntryRow ? getEntry(db, latestEntryRow.id, userId) : null,
    details: {
      editionTitle: row.edition_title,
      editionReleaseDate: row.edition_release_date,
      recordType: row.record_type,
      catalogNumber: row.catalog_number,
      barcode: row.barcode,
      featuredArtists: summary.featuredArtists,
      externalIds: {
        deezer: row.deezer_id,
        itunes: row.itunes_id,
        musicbrainz: row.musicbrainz_release_id,
        spotify: row.spotify_id,
      },
      links: {
        deezer: row.deezer_url,
        itunes: row.itunes_url,
        musicbrainz: row.musicbrainz_url,
        spotify: row.spotify_url,
        spotifySearch: `https://open.spotify.com/search/${encodeURIComponent(`${row.title} ${summary.artists[0] ?? ''}`.trim())}`,
      },
      spotifyUrlStatus: row.spotify_url_status,
      sources: parseJson(row.sources_json, []),
      dataQuality: parseJson(row.data_quality_json, {}),
    },
  };
}

export function entryRowToBase(db, row) {
  const user = db.prepare('SELECT id, username, display_name, avatar_color FROM users WHERE id = ?').get(row.user_id);
  return {
    id: row.id,
    listenedOn: row.listened_on,
    rating: row.rating,
    review: row.review,
    listenedAgain: Boolean(row.listened_again),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    user: user
      ? { id: user.id, username: user.username, displayName: user.display_name, avatarColor: user.avatar_color }
      : null,
  };
}

export function getEntry(db, entryId, viewerId = null) {
  const row = db.prepare('SELECT * FROM diary_entries WHERE id = ?').get(entryId);
  if (!row) return null;
  const base = entryRowToBase(db, row);
  const album = getAlbumSummaryById(db, row.album_id, viewerId);
  const likeCount = Number(db.prepare('SELECT COUNT(*) AS c FROM entry_likes WHERE entry_id = ?').get(entryId).c || 0);
  const likedByMe = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM entry_likes WHERE entry_id = ? AND user_id = ?').get(entryId, viewerId))
    : false;
  return { ...base, album, likeCount, likedByMe };
}

export function getEntriesForAlbum(db, albumId, viewerId = null, { onlyReviews = true, limit = 40 } = {}) {
  const reviewClause = onlyReviews ? "AND review IS NOT NULL AND TRIM(review) <> ''" : '';
  const rows = db
    .prepare(
      `SELECT * FROM diary_entries
       WHERE album_id = ? ${reviewClause}
       ORDER BY listened_on DESC, id DESC LIMIT ?`
    )
    .all(albumId, limit);
  return rows.map((row) => {
    const base = entryRowToBase(db, row);
    const likeCount = Number(db.prepare('SELECT COUNT(*) AS c FROM entry_likes WHERE entry_id = ?').get(row.id).c || 0);
    const likedByMe = viewerId
      ? Boolean(db.prepare('SELECT 1 FROM entry_likes WHERE entry_id = ? AND user_id = ?').get(row.id, viewerId))
      : false;
    return { ...base, likeCount, likedByMe };
  });
}

export function addActivity(db, { userId, type, albumId = null, entryId = null, listId = null, targetUserId = null, createdAt = null }) {
  db.prepare(
    `INSERT INTO activities (user_id, type, album_id, entry_id, list_id, target_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(userId, type, albumId, entryId, listId, targetUserId, createdAt ?? nowIso());
}

export function getListSummary(db, row, viewerId = null, { includeItems = true } = {}) {
  if (!row) return null;
  // Listas privadas nunca são serializadas para quem não é o dono.
  if (!row.is_public && (viewerId == null || viewerId !== row.user_id)) return null;
  const ownerRow = db.prepare('SELECT id, username, display_name, avatar_color FROM users WHERE id = ?').get(row.user_id);
  const itemRows = db
    .prepare(
      `SELECT li.album_id, li.position, li.note, li.added_at
       FROM list_items li WHERE li.list_id = ? ORDER BY li.position ASC, li.id ASC`
    )
    .all(row.id);
  const likesCount = Number(db.prepare('SELECT COUNT(*) AS c FROM list_likes WHERE list_id = ?').get(row.id).c || 0);
  const likedByMe = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM list_likes WHERE list_id = ? AND user_id = ?').get(row.id, viewerId))
    : false;
  const items = includeItems
    ? itemRows
        .map((item) => {
          const album = getAlbumSummaryById(db, item.album_id, viewerId);
          return album ? { ...album, note: item.note, position: item.position, addedAt: item.added_at } : null;
        })
        .filter(Boolean)
    : [];
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    isPublic: Boolean(row.is_public),
    isRanked: Boolean(row.is_ranked),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    albumCount: itemRows.length,
    covers: itemRows.slice(0, 4).map((item) => {
      const album = db.prepare('SELECT cover_url FROM albums WHERE id = ?').get(item.album_id);
      return album?.cover_url ?? null;
    }),
    likesCount,
    likedByMe,
    isOwner: viewerId != null && viewerId === row.user_id,
    owner: ownerRow
      ? { id: ownerRow.id, username: ownerRow.username, displayName: ownerRow.display_name, avatarColor: ownerRow.avatar_color }
      : null,
    items,
  };
}

export function getUserCard(db, userRow, viewerId = null) {
  if (!userRow) return null;
  const counts = db
    .prepare(
      `SELECT
         (SELECT COUNT(DISTINCT album_id) FROM diary_entries WHERE user_id = ?) AS album_count,
         (SELECT COUNT(*) FROM diary_entries WHERE user_id = ?) AS listen_count,
         (SELECT COUNT(*) FROM diary_entries WHERE user_id = ? AND review IS NOT NULL AND TRIM(review) <> '') AS review_count,
         (SELECT COUNT(*) FROM favorites WHERE user_id = ?) AS favorite_count,
         (SELECT COUNT(*) FROM follows WHERE following_id = ?) AS followers_count,
         (SELECT COUNT(*) FROM follows WHERE follower_id = ?) AS following_count,
         (SELECT COUNT(*) FROM lists WHERE user_id = ? AND is_public = 1) AS public_lists_count`
    )
    .get(userRow.id, userRow.id, userRow.id, userRow.id, userRow.id, userRow.id, userRow.id);
  const favRows = db
    .prepare(
      `SELECT a.cover_url, a.slug FROM favorites f JOIN albums a ON a.id = f.album_id
       WHERE f.user_id = ? ORDER BY f.created_at DESC LIMIT 3`
    )
    .all(userRow.id);
  const avg = db.prepare('SELECT ROUND(AVG(rating), 2) AS avg FROM diary_entries WHERE user_id = ? AND rating IS NOT NULL').get(userRow.id);
  const isFollowing = viewerId
    ? Boolean(db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(viewerId, userRow.id))
    : false;
  const isSelf = viewerId != null && viewerId === userRow.id;
  return {
    id: userRow.id,
    username: userRow.username,
    displayName: userRow.display_name,
    bio: userRow.bio || '',
    avatarColor: userRow.avatar_color || 'coral',
    createdAt: userRow.created_at,
    albumCount: Number(counts.album_count || 0),
    listenCount: Number(counts.listen_count || 0),
    reviewCount: Number(counts.review_count || 0),
    favoriteCount: Number(counts.favorite_count || 0),
    followersCount: Number(counts.followers_count || 0),
    followingCount: Number(counts.following_count || 0),
    publicListsCount: Number(counts.public_lists_count || 0),
    avgRating: avg?.avg == null ? null : Number(avg.avg),
    favoriteCovers: favRows.map((r) => ({ coverUrl: r.cover_url, slug: r.slug })),
    isFollowing,
    isSelf,
  };
}

export function getFeedItems(db, viewerId, { limit = 30 } = {}) {
  let scope = 'global';
  let userIds = [];
  if (viewerId) {
    const followed = db.prepare('SELECT following_id FROM follows WHERE follower_id = ?').all(viewerId).map((r) => r.following_id);
    if (followed.length > 0) {
      scope = 'following';
      userIds = [viewerId, ...followed];
    }
  }
  let rows;
  if (scope === 'following') {
    const placeholders = userIds.map(() => '?').join(',');
    rows = db
      .prepare(`SELECT * FROM activities WHERE user_id IN (${placeholders}) ORDER BY created_at DESC, id DESC LIMIT ?`)
      .all(...userIds, limit);
  } else {
    rows = db.prepare('SELECT * FROM activities ORDER BY created_at DESC, id DESC LIMIT ?').all(limit);
  }

  const items = rows
    .map((row) => {
      const actorRow = db.prepare('SELECT id, username, display_name, avatar_color FROM users WHERE id = ?').get(row.user_id);
      if (!actorRow) return null;
      const actor = { id: actorRow.id, username: actorRow.username, displayName: actorRow.display_name, avatarColor: actorRow.avatar_color };
      const album = row.album_id ? getAlbumSummaryById(db, row.album_id, viewerId) : null;
      const entry = row.entry_id ? getEntry(db, row.entry_id, viewerId) : null;
      let list = null;
      if (row.list_id) {
        const listRow = db.prepare('SELECT * FROM lists WHERE id = ?').get(row.list_id);
        if (!listRow) return null;
        // Atividade de lista privada só aparece para o próprio dono.
        if (!listRow.is_public && (viewerId == null || listRow.user_id !== viewerId)) return null;
        list = getListSummary(db, listRow, viewerId, { includeItems: false });
        if (!list) return null;
      }
      let targetUser = null;
      if (row.target_user_id) {
        const targetRow = db.prepare('SELECT id, username, display_name, avatar_color FROM users WHERE id = ?').get(row.target_user_id);
        if (targetRow) targetUser = { id: targetRow.id, username: targetRow.username, displayName: targetRow.display_name, avatarColor: targetRow.avatar_color };
      }
      return { id: row.id, type: row.type, createdAt: row.created_at, actor, album, entry, list, targetUser };
    })
    .filter(Boolean);

  return { scope, items };
}

export function getCatalogRows(db) {
  return db.prepare("SELECT * FROM albums ORDER BY COALESCE(release_date, '9999-99-99') DESC, id ASC").all();
}

export { parseJson, publicUser };
