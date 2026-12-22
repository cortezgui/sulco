export type AvatarColor = 'coral' | 'lime' | 'lilac' | 'sky' | 'rose' | 'mint' | 'amber' | 'sand';

export interface User {
  id: string;
  username: string;
  displayName: string;
  email?: string;
  bio: string;
  avatarColor: AvatarColor;
  avatarUrl?: string | null;
  createdAt: string;
}

export interface UserLite {
  id: string;
  username: string;
  displayName: string;
  avatarColor: AvatarColor;
  avatarUrl?: string | null;
}

export interface ArtistRef {
  id: number;
  name: string;
  slug: string;
}

export interface GenreRef {
  id: number;
  name: string;
  slug: string;
}

export interface UserAlbumState {
  favorite: boolean;
  want: boolean;
  listensCount: number;
  firstListenedOn: string | null;
  myRating: number | null;
  lastListenedOn: string | null;
  lastEntryId: number | null;
}

export interface AlbumSummary {
  id: number;
  slug: string;
  title: string;
  originalTitle: string | null;
  artists: string[];
  mainArtists: ArtistRef[];
  featuredArtists: string[];
  releaseDate: string | null;
  year: number | null;
  coverUrl: string | null;
  coverSource: string | null;
  genres: GenreRef[];
  trackCount: number | null;
  totalDurationMs: number | null;
  label: string | null;
  country: string | null;
  editorialNote: string | null;
  editorialPick: boolean;
  verifiedAt: string | null;
  avgRating: number | null;
  ratingsCount: number;
  reviewsCount: number;
  listensCount: number;
  favoritesCount: number;
  userState: UserAlbumState | null;
}

export interface Track {
  id: number;
  position: number;
  discNumber: number;
  title: string;
  durationMs: number | null;
  artists: string[];
}

export interface Entry {
  id: number;
  listenedOn: string;
  rating: number | null;
  review: string | null;
  listenedAgain: boolean;
  createdAt: string;
  updatedAt: string;
  user: UserLite | null;
  album?: AlbumSummary;
  likeCount: number;
  likedByMe: boolean;
}

export interface AlbumDetail extends AlbumSummary {
  tracks: Track[];
  ratingDistribution: { rating: number; count: number }[];
  reviews: Entry[];
  similar: AlbumSummary[];
  latestEntry: Entry | null;
  details: {
    editionTitle: string | null;
    editionReleaseDate: string | null;
    recordType: string | null;
    catalogNumber: string | null;
    barcode: string | null;
    featuredArtists: string[];
    externalIds: { deezer: string | null; itunes: string | null; musicbrainz: string | null; spotify: string | null };
    links: { deezer: string | null; itunes: string | null; musicbrainz: string | null; spotify: string | null; spotifySearch: string };
    spotifyUrlStatus: string | null;
    sources: string[];
    dataQuality: {
      identity_key?: string;
      edition_note?: string;
      conflicts?: { field: string; values: { source: string; value: string | null }[]; resolution: string }[];
      missing_fields?: { field: string; reason: string }[];
      [key: string]: unknown;
    };
  };
}

export interface AlbumListItem extends AlbumSummary {
  note?: string | null;
  position?: number;
  addedAt?: string;
  myListens?: number;
  lastListenedOn?: string;
}

export interface ListSummary {
  id: number;
  title: string;
  description: string;
  isPublic: boolean;
  isRanked: boolean;
  createdAt: string;
  updatedAt: string;
  albumCount: number;
  covers: (string | null)[];
  likesCount: number;
  likedByMe: boolean;
  isOwner: boolean;
  owner: UserLite | null;
  items: AlbumListItem[];
}

export interface UserCard extends UserLite {
  bio: string;
  createdAt: string;
  albumCount: number;
  listenCount: number;
  reviewCount: number;
  favoriteCount: number;
  followersCount: number;
  followingCount: number;
  publicListsCount: number;
  avgRating: number | null;
  favoriteCovers: { coverUrl: string | null; slug: string }[];
  isFollowing: boolean;
  isSelf: boolean;
}

export interface FeedItem {
  id: number;
  type: 'logged' | 'reviewed' | 'listed' | 'followed';
  createdAt: string;
  actor: UserLite;
  album: AlbumSummary | null;
  entry: Entry | null;
  list: ListSummary | null;
  targetUser: UserLite | null;
}

export interface FeedResponse {
  scope: 'following' | 'global';
  items: FeedItem[];
  suggestions?: UserCard[];
}

export interface Stats {
  scope: string;
  years: string[];
  totals: {
    listens: number;
    uniqueAlbums: number;
    uniqueArtists: number;
    uniqueGenres: number;
    hours: number;
    avgRating: number | null;
    ratingsCount: number;
    reviewsCount: number;
    favoritesCount: number;
    wantCount: number;
    followersCount: number;
    followingCount: number;
  };
  monthly: { key: string; label: string; shortYear?: string; fullLabel: string; count: number; avgRating: number | null }[];
  ratingDistribution: { rating: number; count: number }[];
  topGenres: { name: string; slug: string; count: number; avgRating: number | null }[];
  topArtists: { name: string; slug: string; count: number; albumCount: number; avgRating: number | null }[];
  topAlbums: { album: AlbumSummary; count: number; avgRating: number | null }[];
  decades: { decade: string; count: number }[];
  insights: {
    favoriteGenre: { name: string; slug: string; count: number } | null;
    favoriteArtist: { name: string; slug: string; count: number } | null;
    favoriteDecade: { decade: string; count: number } | null;
    mostListenedAlbum: { album: AlbumSummary; count: number; avgRating: number | null } | null;
    bestRatedAlbum: { album: AlbumSummary; count: number; avgRating: number | null } | null;
  };
}

export interface DiaryResponse {
  entries: Entry[];
  years: string[];
  summary: {
    listens: number;
    uniqueAlbums: number;
    uniqueArtists: number;
    hours: number;
    avgRating: number | null;
    reviews: number;
    topGenre: string | null;
    topArtist: string | null;
  };
}

export interface ListAlbumsResponse {
  albums: { facets: { genres: { slug: string; name: string; count: number }[]; decades: { decade: string; count: number }[] } };
  items: AlbumSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface AlbumsResponse {
  items: AlbumSummary[];
  total: number;
  limit: number;
  offset: number;
  facets: { genres: { slug: string; name: string; count: number }[]; decades: { decade: string; count: number }[] };
}

export interface ArtistResponse {
  artist: { id: number; name: string; slug: string };
  albums: AlbumSummary[];
  stats: { albumCount: number; avgRating: number | null; firstYear: number | null; genres: { name: string; count: number }[] };
  related: { name: string; slug: string; count: number }[];
}

export interface SearchResponse {
  q: string;
  albums: AlbumSummary[];
  artists: { name: string; slug: string; albumCount: number; avgRating: number | null; coverUrl: string | null }[];
  users: UserCard[];
  lists: ListSummary[];
}

export interface LandingResponse {
  stats: { albums: number; listens: number; reviews: number; members: number; lists: number; ratings: number };
  featured: AlbumSummary[];
  editorialSpotlight: AlbumSummary[];
  showcaseReviews: Entry[];
  popularLists: ListSummary[];
  people: UserCard[];
  genres: { id: number; name: string; slug: string; count: number }[];
}

export interface ProfileResponse {
  profile: UserCard;
  favorites: AlbumSummary[];
  entries: Entry[];
  reviews: Entry[];
  lists: ListSummary[];
  stats: Stats;
  followers: UserCard[];
  following: UserCard[];
}

export interface LibraryResponse {
  favorites: AlbumSummary[];
  want: AlbumSummary[];
  listened: AlbumListItem[];
}

export interface TransparencyResponse {
  generatedAt: string | null;
  importVerifiedAt: string | null;
  totalAlbums: number;
  totalTracks: number;
  coverage: { field: string; present: number; missing: string[] }[];
  duplicatePairs: { a: string; b: string; reasons: string[] }[];
  validationErrors: { slug: string; message: string }[];
  missingTracklists: string[];
  albumsWithoutGenre: number;
  sources: { name: string; url: string; purpose: string }[];
  knownLimitations: string[];
  methodology: string[];
  dataFiles: string[];
}
