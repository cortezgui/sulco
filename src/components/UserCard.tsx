import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserMinus, UserPlus } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { UserCard as UserCardType } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar } from './Avatar';
import { CoverArt } from './Cover';
import { plural } from '../lib/format';

interface UserCardProps {
  user: UserCardType;
  showCovers?: boolean;
  showBio?: boolean;
}

export function UserCard({ user, showCovers = false, showBio = true }: UserCardProps) {
  const { user: viewer } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const follow = useMutation({
    mutationFn: () => api<{ following: boolean; followersCount: number }>(`/users/${user.id}/follow`, { method: 'POST' }),
    onSuccess: async (data) => {
      toast(data.following ? `Você agora segue ${user.displayName}.` : `Você deixou de seguir ${user.displayName}.`, 'info');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  return (
    <article className="user-card">
      <Link to={`/u/${user.username}`} className="user-card__identity">
        <Avatar name={user.displayName} color={user.avatarColor} src={user.avatarUrl} size="lg" />
        <span className="user-card__names">
          <strong>{user.displayName}</strong>
          <span>@{user.username}</span>
        </span>
      </Link>
      {showBio && user.bio && <p className="user-card__bio">{user.bio}</p>}
      {showCovers && user.favoriteCovers.length > 0 && (
        <div className="user-card__covers" aria-label="Álbuns favoritos">
          {user.favoriteCovers.map((fav, index) => (
            <Link key={`${fav.slug}-${index}`} to={`/album/${fav.slug}`} className="user-card__cover" aria-label={`Álbum favorito: ${fav.slug}`}>
              <CoverArt url={fav.coverUrl} alt="" />
            </Link>
          ))}
        </div>
      )}
      <div className="user-card__stats">
        <span>
          <strong>{plural(user.listenCount, 'audição', 'audições')}</strong>
        </span>
        <span>{plural(user.followersCount, 'seguidor', 'seguidores')}</span>
        {user.avgRating != null && <span>média {user.avgRating.toLocaleString('pt-BR')}</span>}
      </div>
      <div className="user-card__actions">
        {user.isSelf ? (
          <Link to="/perfil" className="ghost-btn ghost-btn--sm">
            Ver meu perfil
          </Link>
        ) : (
          <button
            type="button"
            className={user.isFollowing ? 'ghost-btn ghost-btn--sm' : 'btn btn--sm btn--primary'}
            disabled={follow.isPending}
            onClick={() => {
              if (!viewer) {
                navigate('/entrar', { state: { from: `/u/${user.username}` } });
                return;
              }
              follow.mutate();
            }}
          >
            {user.isFollowing ? <UserMinus size={14} /> : <UserPlus size={14} />}
            {user.isFollowing ? 'Seguindo' : 'Seguir'}
          </button>
        )}
      </div>
    </article>
  );
}
