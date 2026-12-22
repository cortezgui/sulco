import { Link } from 'react-router-dom';
import { Heart, Lock, ListOrdered } from 'lucide-react';
import type { ListSummary } from '../lib/types';
import { Avatar } from './Avatar';
import { CoverArt } from './Cover';
import { clampText, plural } from '../lib/format';

export function ListCard({ list }: { list: ListSummary }) {
  const covers = list.covers.slice(0, 3);
  return (
    <article className="list-card">
      <Link to={`/listas/${list.id}`} className="list-card__stack" aria-label={`Lista: ${list.title}`}>
        {[2, 1, 0].map((slot) =>
          covers[slot] ? (
            <span key={slot} className={`list-card__cover list-card__cover--${slot}`}>
              <CoverArt url={covers[slot]} alt="" />
            </span>
          ) : null
        )}
        {covers.length === 0 && (
          <span className="list-card__cover list-card__cover--0 list-card__cover--empty">
            <span>lista vazia</span>
          </span>
        )}
      </Link>
      <div className="list-card__body">
        <div className="list-card__badges">
          {list.isRanked && (
            <span className="chip">
              <ListOrdered size={12} /> ranqueada
            </span>
          )}
          {!list.isPublic && (
            <span className="chip chip--muted">
              <Lock size={12} /> privada
            </span>
          )}
        </div>
        <h3 className="list-card__title">
          <Link to={`/listas/${list.id}`}>{list.title}</Link>
        </h3>
        {list.description && <p className="list-card__desc">{clampText(list.description, 120)}</p>}
        <div className="list-card__meta">
          {list.owner && (
            <Link to={`/u/${list.owner.username}`} className="list-card__owner">
              <Avatar name={list.owner.displayName} color={list.owner.avatarColor} src={list.owner.avatarUrl} size="xs" />
              <span>{list.owner.displayName}</span>
            </Link>
          )}
          <span className="list-card__counts">
            {plural(list.albumCount, 'álbum', 'álbuns')}
            <span aria-hidden="true"> · </span>
            <Heart size={12} fill={list.likesCount > 0 ? 'currentColor' : 'none'} aria-hidden="true" /> {list.likesCount}
          </span>
        </div>
      </div>
    </article>
  );
}
