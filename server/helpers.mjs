import { nowIso } from './db.mjs';
import { AVATAR_COLORS } from './constants.mjs';
import { avatarPublicUrl } from './storage.mjs';

export { AVATAR_COLORS };

export function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function publicUser(row, options = {}) {
  if (!row) return null;
  const user = {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio || '',
    avatarColor: row.avatar_color || 'coral',
    avatarUrl: avatarPublicUrl(row.avatar_path),
    createdAt: row.created_at,
  };
  if (options.email !== undefined) user.email = options.email;
  return user;
}

export function userLite(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarColor: row.avatar_color || 'coral',
    avatarUrl: avatarPublicUrl(row.avatar_path),
  };
}

export async function getAlbumArtists(client, albumId) {
  const { rows } = await client.query(
    `SELECT ar.id, ar.name, ar.slug, aa.role, aa.position
     FROM public.album_artists aa JOIN public.artists ar ON ar.id = aa.artist_id
     WHERE aa.album_id = $1 ORDER BY aa.role DESC, aa.position ASC, ar.name ASC`,
    [albumId]
  );
  return {
    main: rows.filter((r) => r.role === 'main').map(({ id, name, slug }) => ({ id, name, slug })),
    featured: rows.filter((r) => r.role === 'featured').map(({ id, name, slug }) => ({ id, name, slug })),
  };
}

export async function getAlbumGenres(client, albumId) {
  const { rows } = await client.query(
    `SELECT g.id, g.name, g.slug FROM public.album_genres ag JOIN public.genres g ON g.id = ag.genre_id
     WHERE ag.album_id = $1 ORDER BY ag.position ASC, g.name ASC`,
    [albumId]
  );
  return rows.map(({ id, name, slug }) => ({ id, name, slug }));
}

export async function getRatingAggregate(client, albumId) {
  const winners = await client.query(
    `WITH ranked AS (
       SELECT rating, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY listened_on DESC, id DESC) AS rn
       FROM public.diary_entries WHERE album_id = $1 AND rating IS NOT NULL
     )
     SELECT COUNT(*) AS ratings_count, ROUND(AVG(rating)::numeric, 2) AS avg_rating FROM ranked WHERE rn = 1`,
    [albumId]
  );
  const extras = await client.query(
    `SELECT
       (SELECT COUNT(*) FROM public.diary_entries WHERE album_id = $1) AS listens_count,
       (SELECT COUNT(*) FROM public.diary_entries WHERE album_id = $1 AND review IS NOT NULL AND BTRIM(review) <> '') AS reviews_count,
       (SELECT COUNT(*) FROM public.favorites WHERE album_id = $1) AS favorites_count`,
    [albumId]
  );
  const w = winners.rows[0] ?? {};
  const e = extras.rows[0] ?? {};
  return {
    avgRating: w.avg_rating == null ? null : Number(w.avg_rating),
    ratingsCount: Number(w.ratings_count || 0),
    reviewsCount: Number(e.reviews_count || 0),
    listensCount: Number(e.listens_count || 0),
    favoritesCount: Number(e.favorites_count || 0),
  };
}

export async function getUserAlbumState(client, userId, albumId) {
  if (!userId) return null;
  const favorite = await client.query('SELECT 1 FROM public.favorites WHERE user_id = $1 AND album_id = $2', [userId, albumId]);
  const want = await client.query('SELECT 1 FROM public.want_to_listen WHERE user_id = $1 AND album_id = $2', [userId, albumId]);
  const counts = await client.query(
    'SELECT COUNT(*) AS listens_count, MIN(listened_on) AS first_listened_on FROM public.diary_entries WHERE user_id = $1 AND album_id = $2',
    [userId, albumId]
  );
  const latest = await client.query(
    'SELECT id, rating, listened_on, review FROM public.diary_entries WHERE user_id = $1 AND album_id = $2 ORDER BY listened_on DESC, id DESC LIMIT 1',
    [userId, albumId]
  );
  const c = counts.rows[0] ?? {};
  const latestRow = latest.rows[0] ?? null;
  return {
    favorite: favorite.rows.length > 0,
    want: want.rows.length > 0,
    listensCount: Number(c.listens_count || 0),
    firstListenedOn: c.first_listened_on ?? null,
    myRating: latestRow?.rating ?? null,
    lastListenedOn: latestRow?.listened_on ?? null,
    lastEntryId: latestRow?.id ?? null,
  };
}

export async function getAlbumSummary(client, row, userId = null) {
  if (!row) return null;
  const { main, featured } = await getAlbumArtists(client, row.id);
  const genres = await getAlbumGenres(client, row.id);
  const aggregate = await getRatingAggregate(client, row.id);
  const userState = await getUserAlbumState(client, userId, row.id);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    originalTitle: row.original_title,
    artists: main.map((a) => a.name),
    mainArtists: main,
    featuredArtists: featured.map((a) => a.name),
    releaseDate: row.release_date,
    year: row.release_date ? Number(String(row.release_date).slice(0, 4)) : null,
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
    userState,
  };
}

export async function getAlbumRowBySlug(client, slug) {
  const { rows } = await client.query('SELECT * FROM public.albums WHERE slug = $1', [slug]);
  return rows[0] ?? null;
}

export async function getAlbumRowById(client, id) {
  const { rows } = await client.query('SELECT * FROM public.albums WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function getAlbumSummaryBySlug(client, slug, userId = null) {
  return getAlbumSummary(client, await getAlbumRowBySlug(client, slug), userId);
}

export async function getAlbumSummaryById(client, id, userId = null) {
  return getAlbumSummary(client, await getAlbumRowById(client, id), userId);
}

export async function getAlbumDetail(client, row, userId = null) {
  const summary = await getAlbumSummary(client, row, userId);
  const tracksRes = await client.query(
    `SELECT position, disc_number, title, duration_ms, artists_json, id
     FROM public.tracks WHERE album_id = $1 ORDER BY disc_number ASC, position ASC`,
    [row.id]
  );
  const tracks = tracksRes.rows.map((t) => ({
    id: t.id,
    position: t.position,
    discNumber: t.disc_number,
    title: t.title,
    durationMs: t.duration_ms,
    artists: parseJson(t.artists_json, []),
  }));

  const reviews = await getEntriesForAlbum(client, row.id, userId, { onlyReviews: true, limit: 40 });
  const ratingDistribution = [];
  for (let score = 0.5; score <= 5; score += 0.5) ratingDistribution.push({ rating: score, count: 0 });
  const latestRatings = await client.query(
    `WITH ranked AS (
       SELECT rating, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY listened_on DESC, id DESC) AS rn
       FROM public.diary_entries WHERE album_id = $1 AND rating IS NOT NULL
     ) SELECT rating FROM ranked WHERE rn = 1`,
    [row.id]
  );
  for (const { rating } of latestRatings.rows) {
    const bucket = ratingDistribution.find((b) => b.rating === Number(rating));
    if (bucket) bucket.count += 1;
  }

  const similarRes = await client.query(
    `SELECT a.*, COUNT(ag.genre_id) AS shared
     FROM public.albums a
     JOIN public.album_genres ag ON ag.album_id = a.id
     WHERE a.id <> $1 AND ag.genre_id IN (SELECT genre_id FROM public.album_genres WHERE album_id = $1)
     GROUP BY a.id
     ORDER BY shared DESC,
       ABS(COALESCE(EXTRACT(YEAR FROM a.release_date), 2000) - COALESCE(EXTRACT(YEAR FROM $2::date), 2000)) ASC
     LIMIT 4`,
    [row.id, row.release_date ?? null]
  );
  const similar = [];
  for (const r of similarRes.rows) similar.push(await getAlbumSummary(client, r, userId));

  const latestEntryRow = userId
    ? (
        await client.query(
          'SELECT id FROM public.diary_entries WHERE user_id = $1 AND album_id = $2 ORDER BY listened_on DESC, id DESC LIMIT 1',
          [userId, row.id]
        )
      ).rows[0] ?? null
    : null;

  return {
    ...summary,
    tracks,
    ratingDistribution,
    reviews,
    similar,
    latestEntry: latestEntryRow ? await getEntry(client, latestEntryRow.id, userId) : null,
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

export async function entryRowToBase(client, row) {
  const userRes = await client.query(
    'SELECT id, username, display_name, avatar_color, avatar_path FROM public.users WHERE id = $1',
    [row.user_id]
  );
  const user = userRes.rows[0] ?? null;
  return {
    id: row.id,
    listenedOn: row.listened_on,
    rating: row.rating,
    review: row.review,
    listenedAgain: Boolean(row.listened_again),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    user: userLite(user),
  };
}

export async function getEntry(client, entryId, viewerId = null) {
  const rowRes = await client.query('SELECT * FROM public.diary_entries WHERE id = $1', [entryId]);
  const row = rowRes.rows[0];
  if (!row) return null;
  const base = await entryRowToBase(client, row);
  const album = await getAlbumSummaryById(client, row.album_id, viewerId);
  const likeCountRes = await client.query('SELECT COUNT(*) AS c FROM public.entry_likes WHERE entry_id = $1', [entryId]);
  const likedByMeRes = viewerId
    ? await client.query('SELECT 1 FROM public.entry_likes WHERE entry_id = $1 AND user_id = $2', [entryId, viewerId])
    : { rows: [] };
  return {
    ...base,
    album,
    likeCount: Number(likeCountRes.rows[0]?.c || 0),
    likedByMe: likedByMeRes.rows.length > 0,
  };
}

export async function getEntriesForAlbum(client, albumId, viewerId = null, { onlyReviews = true, limit = 40 } = {}) {
  const reviewClause = onlyReviews ? "AND review IS NOT NULL AND BTRIM(review) <> ''" : '';
  const rowsRes = await client.query(
    `SELECT * FROM public.diary_entries
     WHERE album_id = $1 ${reviewClause}
     ORDER BY listened_on DESC, id DESC LIMIT $2`,
    [albumId, limit]
  );
  const result = [];
  for (const row of rowsRes.rows) {
    const base = await entryRowToBase(client, row);
    const likeCountRes = await client.query('SELECT COUNT(*) AS c FROM public.entry_likes WHERE entry_id = $1', [row.id]);
    const likedByMeRes = viewerId
      ? await client.query('SELECT 1 FROM public.entry_likes WHERE entry_id = $1 AND user_id = $2', [row.id, viewerId])
      : { rows: [] };
    result.push({
      ...base,
      likeCount: Number(likeCountRes.rows[0]?.c || 0),
      likedByMe: likedByMeRes.rows.length > 0,
    });
  }
  return result;
}

export async function addActivity(
  client,
  { userId, type, albumId = null, entryId = null, listId = null, targetUserId = null, createdAt = null }
) {
  await client.query(
    `INSERT INTO public.activities (user_id, type, album_id, entry_id, list_id, target_user_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7::timestamptz, now()))`,
    [userId, type, albumId, entryId, listId, targetUserId, createdAt ?? nowIso()]
  );
}

export async function getListSummary(client, row, viewerId = null, { includeItems = true } = {}) {
  if (!row) return null;
  // Listas privadas nunca são serializadas para quem não é o dono.
  if (!row.is_public && (viewerId == null || String(viewerId) !== String(row.user_id))) return null;
  const ownerRes = await client.query(
    'SELECT id, username, display_name, avatar_color, avatar_path FROM public.users WHERE id = $1',
    [row.user_id]
  );
  const ownerRow = ownerRes.rows[0] ?? null;
  const itemRes = await client.query(
    `SELECT li.album_id, li.position, li.note, li.added_at
     FROM public.list_items li WHERE li.list_id = $1 ORDER BY li.position ASC, li.id ASC`,
    [row.id]
  );
  const itemRows = itemRes.rows;
  const likesCountRes = await client.query('SELECT COUNT(*) AS c FROM public.list_likes WHERE list_id = $1', [row.id]);
  const likedByMeRes = viewerId
    ? await client.query('SELECT 1 FROM public.list_likes WHERE list_id = $1 AND user_id = $2', [row.id, viewerId])
    : { rows: [] };

  const coverIds = itemRows.slice(0, 4).map((item) => item.album_id);
  const coverMap = new Map();
  if (coverIds.length) {
    const placeholders = coverIds.map((_, i) => `$${i + 1}`).join(',');
    const coverRes = await client.query(`SELECT id, cover_url FROM public.albums WHERE id IN (${placeholders})`, coverIds);
    for (const r of coverRes.rows) coverMap.set(r.id, r.cover_url);
  }

  const items = [];
  if (includeItems) {
    for (const item of itemRows) {
      const album = await getAlbumSummaryById(client, item.album_id, viewerId);
      if (album) items.push({ ...album, note: item.note, position: item.position, addedAt: item.added_at });
    }
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    isPublic: Boolean(row.is_public),
    isRanked: Boolean(row.is_ranked),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    albumCount: itemRows.length,
    covers: coverIds.map((id) => coverMap.get(id) ?? null),
    likesCount: Number(likesCountRes.rows[0]?.c || 0),
    likedByMe: likedByMeRes.rows.length > 0,
    isOwner: viewerId != null && String(viewerId) === String(row.user_id),
    owner: userLite(ownerRow),
    items,
  };
}

export async function getUserCard(client, userRow, viewerId = null) {
  if (!userRow) return null;
  const countsRes = await client.query(
    `SELECT
       (SELECT COUNT(DISTINCT album_id) FROM public.diary_entries WHERE user_id = $1) AS album_count,
       (SELECT COUNT(*) FROM public.diary_entries WHERE user_id = $1) AS listen_count,
       (SELECT COUNT(*) FROM public.diary_entries WHERE user_id = $1 AND review IS NOT NULL AND BTRIM(review) <> '') AS review_count,
       (SELECT COUNT(*) FROM public.favorites WHERE user_id = $1) AS favorite_count,
       (SELECT COUNT(*) FROM public.follows WHERE following_id = $1) AS followers_count,
       (SELECT COUNT(*) FROM public.follows WHERE follower_id = $1) AS following_count,
       (SELECT COUNT(*) FROM public.lists WHERE user_id = $1 AND is_public = true) AS public_lists_count`,
    [userRow.id]
  );
  const counts = countsRes.rows[0] ?? {};
  const favRes = await client.query(
    `SELECT a.cover_url, a.slug FROM public.favorites f JOIN public.albums a ON a.id = f.album_id
     WHERE f.user_id = $1 ORDER BY f.created_at DESC LIMIT 3`,
    [userRow.id]
  );
  const avgRes = await client.query(
    'SELECT ROUND(AVG(rating)::numeric, 2) AS avg FROM public.diary_entries WHERE user_id = $1 AND rating IS NOT NULL',
    [userRow.id]
  );
  const isFollowingRes = viewerId
    ? await client.query('SELECT 1 FROM public.follows WHERE follower_id = $1 AND following_id = $2', [viewerId, userRow.id])
    : { rows: [] };
  const isSelf = viewerId != null && String(viewerId) === String(userRow.id);
  return {
    id: userRow.id,
    username: userRow.username,
    displayName: userRow.display_name,
    bio: userRow.bio || '',
    avatarColor: userRow.avatar_color || 'coral',
    avatarUrl: avatarPublicUrl(userRow.avatar_path),
    createdAt: userRow.created_at,
    albumCount: Number(counts.album_count || 0),
    listenCount: Number(counts.listen_count || 0),
    reviewCount: Number(counts.review_count || 0),
    favoriteCount: Number(counts.favorite_count || 0),
    followersCount: Number(counts.followers_count || 0),
    followingCount: Number(counts.following_count || 0),
    publicListsCount: Number(counts.public_lists_count || 0),
    avgRating: avgRes.rows[0]?.avg == null ? null : Number(avgRes.rows[0].avg),
    favoriteCovers: favRes.rows.map((r) => ({ coverUrl: r.cover_url, slug: r.slug })),
    isFollowing: isFollowingRes.rows.length > 0,
    isSelf,
  };
}

export async function getFeedItems(client, viewerId, { limit = 30 } = {}) {
  let scope = 'global';
  let userIds = [];
  if (viewerId) {
    const followedRes = await client.query('SELECT following_id FROM public.follows WHERE follower_id = $1', [viewerId]);
    const followed = followedRes.rows.map((r) => r.following_id);
    if (followed.length > 0) {
      scope = 'following';
      userIds = [viewerId, ...followed];
    }
  }
  let rows;
  if (scope === 'following') {
    const placeholders = userIds.map((_, i) => `$${i + 1}`).join(',');
    const res = await client.query(
      `SELECT * FROM public.activities WHERE user_id IN (${placeholders}) ORDER BY created_at DESC, id DESC LIMIT $${userIds.length + 1}`,
      [...userIds, limit]
    );
    rows = res.rows;
  } else {
    const res = await client.query('SELECT * FROM public.activities ORDER BY created_at DESC, id DESC LIMIT $1', [limit]);
    rows = res.rows;
  }

  const items = [];
  for (const row of rows) {
    const actorRes = await client.query(
      'SELECT id, username, display_name, avatar_color, avatar_path FROM public.users WHERE id = $1',
      [row.user_id]
    );
    const actorRow = actorRes.rows[0];
    if (!actorRow) continue;
    const actor = userLite(actorRow);
    const album = row.album_id ? await getAlbumSummaryById(client, row.album_id, viewerId) : null;
    const entry = row.entry_id ? await getEntry(client, row.entry_id, viewerId) : null;
    let list = null;
    if (row.list_id) {
      const listRes = await client.query('SELECT * FROM public.lists WHERE id = $1', [row.list_id]);
      const listRow = listRes.rows[0];
      if (!listRow) continue;
      // Atividade de lista privada só aparece para o próprio dono.
      if (!listRow.is_public && (viewerId == null || String(listRow.user_id) !== String(viewerId))) continue;
      list = await getListSummary(client, listRow, viewerId, { includeItems: false });
      if (!list) continue;
    }
    let targetUser = null;
    if (row.target_user_id) {
      const targetRes = await client.query(
        'SELECT id, username, display_name, avatar_color, avatar_path FROM public.users WHERE id = $1',
        [row.target_user_id]
      );
      targetUser = userLite(targetRes.rows[0] ?? null);
    }
    items.push({ id: row.id, type: row.type, createdAt: row.created_at, actor, album, entry, list, targetUser });
  }
  return { scope, items };
}

export async function getCatalogRows(client) {
  const { rows } = await client.query(
    "SELECT * FROM public.albums ORDER BY COALESCE(release_date, '9999-12-31'::date) DESC, id ASC"
  );
  return rows;
}
