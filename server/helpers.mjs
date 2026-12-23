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

/*
 * As consultas abaixo foram desenhadas para o PostgreSQL remoto (Supabase):
 * cada lote busca todos os dados necessários numa única ida ao banco (LATERAL /
 * jsonb_agg) em vez de disparar N+1 consultas por item. Isso reduz a latência
 * de ~150 ms por round-trip sem aumentar o consumo de conexões do pooler.
 */

const ALBUM_SUMMARY_SQL = `
  SELECT
    a.*,
    COALESCE(art.main_artists, '[]'::jsonb) AS main_artists_json,
    COALESCE(art.featured_artists, '[]'::jsonb) AS featured_artists_json,
    COALESCE(gen.genres, '[]'::jsonb) AS genres_json,
    COALESCE(agg.ratings_count, 0)::int AS agg_ratings_count,
    agg.avg_rating AS agg_avg_rating,
    COALESCE(agg.listens_count, 0)::int AS agg_listens_count,
    COALESCE(agg.reviews_count, 0)::int AS agg_reviews_count,
    COALESCE(agg.favorites_count, 0)::int AS agg_favorites_count,
    EXISTS (
      SELECT 1 FROM public.favorites fav
      WHERE fav.user_id = $2::uuid AND fav.album_id = a.id
    ) AS is_favorite,
    EXISTS (
      SELECT 1 FROM public.want_to_listen w
      WHERE w.user_id = $2::uuid AND w.album_id = a.id
    ) AS is_want,
    COALESCE(us.listens_count, 0)::int AS my_listens_count,
    us.first_listened_on AS my_first_listened_on,
    ul.my_rating,
    ul.last_listened_on,
    ul.last_entry_id
  FROM public.albums a
  LEFT JOIN LATERAL (
    SELECT
      jsonb_agg(
        jsonb_build_object('id', ar.id, 'name', ar.name, 'slug', ar.slug)
        ORDER BY aa.position ASC, ar.name ASC
      ) FILTER (WHERE aa.role = 'main') AS main_artists,
      jsonb_agg(
        jsonb_build_object('id', ar.id, 'name', ar.name, 'slug', ar.slug)
        ORDER BY aa.position ASC, ar.name ASC
      ) FILTER (WHERE aa.role = 'featured') AS featured_artists
    FROM public.album_artists aa
    JOIN public.artists ar ON ar.id = aa.artist_id
    WHERE aa.album_id = a.id
  ) art ON true
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(
      jsonb_build_object('id', g.id, 'name', g.name, 'slug', g.slug)
      ORDER BY ag.position ASC, g.name ASC
    ) AS genres
    FROM public.album_genres ag
    JOIN public.genres g ON g.id = ag.genre_id
    WHERE ag.album_id = a.id
  ) gen ON true
  LEFT JOIN LATERAL (
    WITH ranked AS (
      SELECT rating, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY listened_on DESC, id DESC) AS rn
      FROM public.diary_entries
      WHERE album_id = a.id AND rating IS NOT NULL
    )
    SELECT
      (SELECT COUNT(*)::int FROM ranked WHERE rn = 1) AS ratings_count,
      (SELECT ROUND(AVG(rating)::numeric, 2) FROM ranked WHERE rn = 1) AS avg_rating,
      (SELECT COUNT(*)::int FROM public.diary_entries WHERE album_id = a.id) AS listens_count,
      (SELECT (COUNT(*) FILTER (WHERE review IS NOT NULL AND BTRIM(review) <> ''))::int
         FROM public.diary_entries WHERE album_id = a.id) AS reviews_count,
      (SELECT COUNT(*)::int FROM public.favorites WHERE album_id = a.id) AS favorites_count
  ) agg ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS listens_count, MIN(listened_on) AS first_listened_on
    FROM public.diary_entries
    WHERE user_id = $2::uuid AND album_id = a.id
  ) us ON true
  LEFT JOIN LATERAL (
    SELECT rating AS my_rating, listened_on AS last_listened_on, id AS last_entry_id
    FROM public.diary_entries
    WHERE user_id = $2::uuid AND album_id = a.id
    ORDER BY listened_on DESC, id DESC
    LIMIT 1
  ) ul ON true
  WHERE a.id = ANY($1::bigint[])
`;

function albumRowToSummary(row, userId) {
  const mainArtists = parseJson(row.main_artists_json, []);
  const featuredArtists = parseJson(row.featured_artists_json, []);
  const genres = parseJson(row.genres_json, []);
  const hasViewer = userId != null && userId !== '';
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    originalTitle: row.original_title,
    artists: mainArtists.map((a) => a.name),
    mainArtists,
    featuredArtists: featuredArtists.map((a) => a.name),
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
    avgRating: row.agg_avg_rating == null ? null : Number(row.agg_avg_rating),
    ratingsCount: Number(row.agg_ratings_count || 0),
    reviewsCount: Number(row.agg_reviews_count || 0),
    listensCount: Number(row.agg_listens_count || 0),
    favoritesCount: Number(row.agg_favorites_count || 0),
    userState: hasViewer
      ? {
          favorite: Boolean(row.is_favorite),
          want: Boolean(row.is_want),
          listensCount: Number(row.my_listens_count || 0),
          firstListenedOn: row.my_first_listened_on ?? null,
          myRating: row.my_rating ?? null,
          lastListenedOn: row.last_listened_on ?? null,
          lastEntryId: row.last_entry_id ?? null,
        }
      : null,
  };
}

async function fetchAlbumSummaryMap(client, ids, userId = null) {
  const map = new Map();
  const unique = [...new Set(ids.map(Number).filter(Number.isFinite))];
  if (!unique.length) return map;
  const { rows } = await client.query(ALBUM_SUMMARY_SQL, [unique, userId ?? null]);
  for (const row of rows) map.set(String(row.id), albumRowToSummary(row, userId));
  return map;
}

/** Resumos de vários álbuns em 1 consulta (mantém a ordem das linhas recebidas). */
export async function getAlbumSummaries(client, rows, userId = null) {
  const list = (rows ?? []).filter(Boolean);
  if (!list.length) return [];
  const map = await fetchAlbumSummaryMap(client, list.map((r) => r.id), userId);
  return list.map((r) => map.get(String(r.id))).filter(Boolean);
}

/** Resumos de álbuns por ID em 1 consulta (mantém a ordem dos IDs recebidos). */
export async function getAlbumSummariesByIds(client, ids, userId = null) {
  const list = (ids ?? []).map(Number).filter(Number.isFinite);
  if (!list.length) return [];
  const map = await fetchAlbumSummaryMap(client, list, userId);
  return list.map((id) => map.get(String(id))).filter(Boolean);
}

export async function getAlbumRowBySlug(client, slug) {
  const { rows } = await client.query('SELECT * FROM public.albums WHERE slug = $1', [slug]);
  return rows[0] ?? null;
}

export async function getAlbumRowById(client, id) {
  const { rows } = await client.query('SELECT * FROM public.albums WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function getAlbumSummary(client, row, userId = null) {
  if (!row) return null;
  return (await getAlbumSummaries(client, [row], userId))[0] ?? null;
}

export async function getAlbumSummaryBySlug(client, slug, userId = null) {
  const row = await getAlbumRowBySlug(client, slug);
  return row ? getAlbumSummary(client, row, userId) : null;
}

export async function getAlbumSummaryById(client, id, userId = null) {
  return (await getAlbumSummariesByIds(client, [id], userId))[0] ?? null;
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
  const similar = await getAlbumSummaries(client, similarRes.rows, userId);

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

const ENTRY_META_SELECT = `
  SELECT
    de.*,
    u.username AS user_username,
    u.display_name AS user_display_name,
    u.avatar_color AS user_avatar_color,
    u.avatar_path AS user_avatar_path,
    COALESCE(lc.like_count, 0)::int AS like_count,
    EXISTS (
      SELECT 1 FROM public.entry_likes el
      WHERE el.entry_id = de.id AND el.user_id = $2::uuid
    ) AS liked_by_me
  FROM public.diary_entries de
  LEFT JOIN public.users u ON u.id = de.user_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS like_count
    FROM public.entry_likes el WHERE el.entry_id = de.id
  ) lc ON true
`;

function entryMetaRowToBase(row) {
  const user = row.user_username
    ? {
        id: row.user_id,
        username: row.user_username,
        display_name: row.user_display_name,
        avatar_color: row.user_avatar_color,
        avatar_path: row.user_avatar_path,
      }
    : null;
  return {
    id: row.id,
    listenedOn: row.listened_on,
    rating: row.rating,
    review: row.review,
    listenedAgain: Boolean(row.listened_again),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    user: userLite(user),
    likeCount: Number(row.like_count || 0),
    likedByMe: Boolean(row.liked_by_me),
  };
}

export async function getEntriesForAlbum(client, albumId, viewerId = null, { onlyReviews = true, limit = 40 } = {}) {
  const reviewClause = onlyReviews ? "AND de.review IS NOT NULL AND BTRIM(de.review) <> ''" : '';
  const { rows } = await client.query(
    `${ENTRY_META_SELECT}
     WHERE de.album_id = $1 ${reviewClause}
     ORDER BY de.listened_on DESC, de.id DESC
     LIMIT $3`,
    [albumId, viewerId ?? null, limit]
  );
  return rows.map(entryMetaRowToBase);
}

/** Vários registros do diário + curtidas + álbum, em 2 consultas no total. */
export async function getEntriesByIds(client, entryIds, viewerId = null) {
  const requested = (entryIds ?? []).filter((id) => id != null);
  const result = new Map();
  if (!requested.length) return result;
  const uniqueIds = [...new Set(requested.map(Number).filter(Number.isFinite))];
  const rowsRes = await client.query(`${ENTRY_META_SELECT} WHERE de.id = ANY($1::bigint[])`, [uniqueIds, viewerId ?? null]);
  const rowMap = new Map(rowsRes.rows.map((row) => [String(row.id), row]));
  const orderedRows = [...new Set(requested.map((id) => String(id)))].map((id) => rowMap.get(id)).filter(Boolean);
  if (!orderedRows.length) return result;
  const albumIds = [...new Set(orderedRows.map((r) => r.album_id))];
  const albumMap = await fetchAlbumSummaryMap(client, albumIds, viewerId);
  for (const row of orderedRows) {
    const base = entryMetaRowToBase(row);
    result.set(String(row.id), { ...base, album: albumMap.get(String(row.album_id)) ?? null });
  }
  return result;
}

export async function getEntry(client, entryId, viewerId = null) {
  const map = await getEntriesByIds(client, [entryId], viewerId);
  return map.get(String(entryId)) ?? null;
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

const LIST_SUMMARY_SQL = `
  SELECT
    l.*,
    u.username AS owner_username,
    u.display_name AS owner_display_name,
    u.avatar_color AS owner_avatar_color,
    u.avatar_path AS owner_avatar_path,
    COALESCE(ll.likes_count, 0)::int AS list_likes_count,
    EXISTS (
      SELECT 1 FROM public.list_likes x
      WHERE x.list_id = l.id AND x.user_id = $2::uuid
    ) AS liked_by_me
  FROM public.lists l
  LEFT JOIN public.users u ON u.id = l.user_id
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS likes_count
    FROM public.list_likes ll WHERE ll.list_id = l.id
  ) ll ON true
  WHERE l.id = ANY($1::bigint[])
`;

/** Resumos de várias listas com itens, em no máximo 3 consultas no total. */
export async function getListSummaries(client, rows, viewerId = null, { includeItems = true } = {}) {
  const visible = (rows ?? []).filter(
    (row) =>
      row &&
      (Boolean(row.is_public) || (viewerId != null && String(viewerId) === String(row.user_id)))
  );
  if (!visible.length) return [];
  const listIds = [...new Set(visible.map((r) => r.id).map(Number).filter(Number.isFinite))];
  const listsRes = await client.query(LIST_SUMMARY_SQL, [listIds, viewerId ?? null]);
  const listMap = new Map(listsRes.rows.map((r) => [String(r.id), r]));
  const order = visible.map((r) => listMap.get(String(r.id))).filter(Boolean);
  if (!order.length) return [];

  const itemsRes = await client.query(
    `SELECT li.list_id, li.album_id, li.position, li.note, li.added_at, a.cover_url
     FROM public.list_items li
     LEFT JOIN public.albums a ON a.id = li.album_id
     WHERE li.list_id = ANY($1::bigint[])
     ORDER BY li.list_id ASC, li.position ASC, li.id ASC`,
    [listIds]
  );
  const itemsByList = new Map();
  for (const item of itemsRes.rows) {
    const key = String(item.list_id);
    if (!itemsByList.has(key)) itemsByList.set(key, []);
    itemsByList.get(key).push(item);
  }

  let albumMap = new Map();
  if (includeItems) {
    const albumIds = [...new Set(itemsRes.rows.map((i) => i.album_id).filter((id) => id != null))];
    albumMap = await fetchAlbumSummaryMap(client, albumIds, viewerId);
  }

  return order.map((row) => {
    const itemRows = itemsByList.get(String(row.id)) ?? [];
    const coverIds = itemRows.slice(0, 4).map((item) => String(item.album_id));
    const coverMap = new Map(itemRows.map((item) => [String(item.album_id), item.cover_url ?? null]));
    const items = [];
    if (includeItems) {
      for (const item of itemRows) {
        const album = albumMap.get(String(item.album_id));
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
      likesCount: Number(row.list_likes_count || 0),
      likedByMe: Boolean(row.liked_by_me),
      isOwner: viewerId != null && String(viewerId) === String(row.user_id),
      owner: userLite({
        id: row.user_id,
        username: row.owner_username,
        display_name: row.owner_display_name,
        avatar_color: row.owner_avatar_color,
        avatar_path: row.owner_avatar_path,
      }),
      items,
    };
  });
}

export async function getListSummary(client, row, viewerId = null, options = {}) {
  const list = await getListSummaries(client, row ? [row] : [], viewerId, options);
  return list[0] ?? null;
}

const USER_CARDS_SQL = `
  SELECT
    u.*,
    (SELECT COUNT(DISTINCT album_id)::int FROM public.diary_entries WHERE user_id = u.id) AS card_album_count,
    (SELECT COUNT(*)::int FROM public.diary_entries WHERE user_id = u.id) AS card_listen_count,
    (SELECT (COUNT(*) FILTER (WHERE review IS NOT NULL AND BTRIM(review) <> ''))::int
       FROM public.diary_entries WHERE user_id = u.id) AS card_review_count,
    (SELECT COUNT(*)::int FROM public.favorites WHERE user_id = u.id) AS card_favorite_count,
    (SELECT COUNT(*)::int FROM public.follows WHERE following_id = u.id) AS card_followers_count,
    (SELECT COUNT(*)::int FROM public.follows WHERE follower_id = u.id) AS card_following_count,
    (SELECT COUNT(*)::int FROM public.lists WHERE user_id = u.id AND is_public = true) AS card_public_lists_count,
    (SELECT ROUND(AVG(rating)::numeric, 2)
       FROM public.diary_entries WHERE user_id = u.id AND rating IS NOT NULL) AS card_avg_rating,
    EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = $2::uuid AND f.following_id = u.id
    ) AS card_is_following,
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('coverUrl', fc.cover_url, 'slug', fc.slug)
        ORDER BY fc.created_at DESC, fc.album_id DESC
      )
      FROM (
        SELECT f2.created_at, f2.album_id, a.cover_url, a.slug
        FROM public.favorites f2
        JOIN public.albums a ON a.id = f2.album_id
        WHERE f2.user_id = u.id
        ORDER BY f2.created_at DESC, f2.album_id DESC
        LIMIT 3
      ) fc
    ), '[]'::jsonb) AS card_favorite_covers
  FROM public.users u
  WHERE u.id = ANY($1::uuid[])
`;

function cardRowToCard(row, viewerId) {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    bio: row.bio || '',
    avatarColor: row.avatar_color || 'coral',
    avatarUrl: avatarPublicUrl(row.avatar_path),
    createdAt: row.created_at,
    albumCount: Number(row.card_album_count || 0),
    listenCount: Number(row.card_listen_count || 0),
    reviewCount: Number(row.card_review_count || 0),
    favoriteCount: Number(row.card_favorite_count || 0),
    followersCount: Number(row.card_followers_count || 0),
    followingCount: Number(row.card_following_count || 0),
    publicListsCount: Number(row.card_public_lists_count || 0),
    avgRating: row.card_avg_rating == null ? null : Number(row.card_avg_rating),
    favoriteCovers: parseJson(row.card_favorite_covers, []),
    isFollowing: Boolean(row.card_is_following),
    isSelf: viewerId != null && String(viewerId) === String(row.id),
  };
}

/** Cards de vários usuários em 1 consulta. */
export async function getUserCards(client, userRows, viewerId = null) {
  const rows = (userRows ?? []).filter(Boolean);
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => String(r.id)))];
  const { rows: found } = await client.query(USER_CARDS_SQL, [ids, viewerId ?? null]);
  const map = new Map(found.map((row) => [String(row.id), cardRowToCard(row, viewerId)]));
  return rows.map((row) => map.get(String(row.id))).filter(Boolean);
}

export async function getUserCard(client, userRow, viewerId = null) {
  if (!userRow) return null;
  return (await getUserCards(client, [userRow], viewerId))[0] ?? null;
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
  if (!rows.length) return { scope, items: [] };

  const actorIds = [...new Set(rows.flatMap((r) => [r.user_id, r.target_user_id]).filter(Boolean).map(String))];
  const usersRes = await client.query(
    'SELECT id, username, display_name, avatar_color, avatar_path FROM public.users WHERE id = ANY($1::uuid[])',
    [actorIds]
  );
  const userMap = new Map(usersRes.rows.map((u) => [String(u.id), u]));

  const albumIds = [...new Set(rows.map((r) => r.album_id).filter((id) => id != null))];
  const albumMap = await fetchAlbumSummaryMap(client, albumIds, viewerId);

  const entryIds = [...new Set(rows.map((r) => r.entry_id).filter((id) => id != null))];
  const entryMap = await getEntriesByIds(client, entryIds, viewerId);

  const listIds = [...new Set(rows.map((r) => r.list_id).filter((id) => id != null))];
  let listSummaryMap = new Map();
  if (listIds.length) {
    const listRowsRes = await client.query('SELECT * FROM public.lists WHERE id = ANY($1::bigint[])', [listIds]);
    const summaries = await getListSummaries(client, listRowsRes.rows, viewerId, { includeItems: false });
    listSummaryMap = new Map(summaries.map((s) => [String(s.id), s]));
  }

  const items = [];
  for (const row of rows) {
    const actorRow = userMap.get(String(row.user_id));
    if (!actorRow) continue;
    const actor = userLite(actorRow);
    const album = row.album_id != null ? albumMap.get(String(row.album_id)) ?? null : null;
    const entry = row.entry_id != null ? entryMap.get(String(row.entry_id)) ?? null : null;
    let list = null;
    if (row.list_id != null) {
      list = listSummaryMap.get(String(row.list_id)) ?? null;
      // Atividade de lista privada só aparece para o próprio dono.
      if (!list) continue;
    }
    let targetUser = null;
    if (row.target_user_id != null) {
      targetUser = userLite(userMap.get(String(row.target_user_id)) ?? null);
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
