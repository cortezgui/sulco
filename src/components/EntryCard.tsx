import { Link } from 'react-router-dom';
import { Heart, Pencil, Repeat2, Trash2 } from 'lucide-react';
import type { Entry } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';
import { CoverArt } from './Cover';
import { Stars } from './Stars';
import { formatDayMonth, formatRating, formatShortDate } from '../lib/format';

interface EntryCardProps {
  entry: Entry;
  showAlbum?: boolean;
  showUser?: boolean;
  onLike?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  busy?: boolean;
  highlight?: boolean;
}

export function EntryCard({ entry, showAlbum = false, showUser = true, onLike, onEdit, onDelete, busy = false, highlight = false }: EntryCardProps) {
  const { user } = useAuth();
  const album = entry.album;
  return (
    <article className={`entry-card${highlight ? ' entry-card--highlight' : ''}`}>
      {showUser && entry.user && (
        <header className="entry-card__head">
          <Link to={`/u/${entry.user.username}`} className="entry-card__user">
            <Avatar name={entry.user.displayName} color={entry.user.avatarColor} src={entry.user.avatarUrl} size="sm" />
            <span>
              <strong>{entry.user.displayName}</strong>
              <span className="entry-card__handle">@{entry.user.username}</span>
            </span>
          </Link>
          <div className="entry-card__when">
            <span className="mono-label">OUVIU EM</span>
            <time dateTime={entry.listenedOn} title={formatShortDate(entry.listenedOn)}>
              {formatDayMonth(entry.listenedOn)}
            </time>
          </div>
        </header>
      )}

      <div className="entry-card__rating-row">
        {entry.rating != null ? (
          <>
            <Stars value={entry.rating} size={18} />
            <span className="entry-card__score">{formatRating(entry.rating)}</span>
          </>
        ) : (
          <span className="entry-card__no-score">Só resenha, sem nota</span>
        )}
        {entry.listenedAgain && (
          <span className="chip chip--relisten">
            <Repeat2 size={12} /> reouvindo
          </span>
        )}
        {!showUser && (
          <span className="entry-card__when-inline">
            <time dateTime={entry.listenedOn}>{formatShortDate(entry.listenedOn)}</time>
          </span>
        )}
      </div>

      {entry.review && <p className="entry-card__review">{entry.review}</p>}

      {showAlbum && album && (
        <Link to={`/album/${album.slug}`} className="entry-card__album">
          <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} className="entry-card__album-cover" />
          <span className="entry-card__album-meta">
            <span className="mono-label">ÁLBUM</span>
            <strong>{album.title}</strong>
            <span>
              {album.artists.join(', ')}
              {album.year ? ` · ${album.year}` : ''}
            </span>
          </span>
        </Link>
      )}

      {(onLike || onEdit || onDelete) && (
        <footer className="entry-card__foot">
          {onLike && (
            <button
              type="button"
              className={`like-btn${entry.likedByMe ? ' is-liked' : ''}`}
              onClick={() => {
                if (!user) {
                  window.location.assign('/entrar');
                  return;
                }
                onLike();
              }}
              disabled={busy}
              aria-pressed={entry.likedByMe}
              aria-label={entry.likedByMe ? 'Descurtir resenha' : 'Curtir resenha'}
            >
              <Heart size={15} fill={entry.likedByMe ? 'currentColor' : 'none'} />
              <span>{entry.likeCount > 0 ? entry.likeCount : 'Curtir'}</span>
            </button>
          )}
          {onEdit && (
            <button type="button" className="ghost-btn ghost-btn--sm" onClick={onEdit}>
              <Pencil size={14} /> Editar
            </button>
          )}
          {onDelete && (
            <button type="button" className="ghost-btn ghost-btn--sm ghost-btn--danger" onClick={onDelete}>
              <Trash2 size={14} /> Excluir
            </button>
          )}
        </footer>
      )}
    </article>
  );
}
