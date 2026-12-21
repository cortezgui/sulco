import { Link } from 'react-router-dom';
import type { AlbumSummary } from '../lib/types';
import { CoverArt } from './Cover';
import { Stars } from './Stars';
import { formatRating } from '../lib/format';

interface AlbumCardProps {
  album: AlbumSummary;
  rank?: number;
  hideSub?: boolean;
}

export function AlbumCard({ album, rank, hideSub = false }: AlbumCardProps) {
  return (
    <article className="album-card">
      <Link to={`/album/${album.slug}`} className="album-card__cover-link" aria-label={`${album.title}, de ${album.artists.join(', ')}`}>
        <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} />
        {typeof rank === 'number' && <span className="album-card__rank">{String(rank).padStart(2, '0')}</span>}
        {album.editorialPick && <span className="badge badge--pick album-card__pick">Curadoria</span>}
        <span className="album-card__overlay">
          <Stars value={album.avgRating} size={13} />
          <span>
            {album.avgRating != null ? `${formatRating(album.avgRating)} · ${album.ratingsCount} ${album.ratingsCount === 1 ? 'nota' : 'notas'}` : 'Ainda sem notas'}
          </span>
        </span>
      </Link>
      <div className="album-card__meta">
        <Link to={`/album/${album.slug}`} className="album-card__title">
          {album.title}
        </Link>
        <p className="album-card__artist">{album.artists.join(', ')}</p>
        {!hideSub && (
          <p className="album-card__sub">
            {album.year ?? 'Ano não disponível'}
            {album.genres[0] ? ` · ${album.genres[0].name}` : ''}
          </p>
        )}
      </div>
    </article>
  );
}

export function AlbumGrid({ albums, empty }: { albums: AlbumSummary[]; empty?: React.ReactNode }) {
  if (albums.length === 0) return <>{empty ?? null}</>;
  return (
    <div className="album-grid">
      {albums.map((album) => (
        <AlbumCard key={album.id} album={album} />
      ))}
    </div>
  );
}
