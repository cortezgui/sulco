import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Disc3, Heart, ListMusic, Sparkles, UserPlus, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AlbumSummary, FeedItem, FeedResponse, UserCard as UserCardType } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { AlbumCard } from '../components/AlbumCard';
import { Avatar } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { EntryCard } from '../components/EntryCard';
import { FullPageLoader } from '../components/FullPageLoader';
import { ListCard } from '../components/ListCard';
import { UserCard } from '../components/UserCard';
import { relativeTime } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

interface RecommendationsResponse {
  items: AlbumSummary[];
  basedOn: { name: string; slug: string; count: number }[];
}

export function FeedPage() {
  usePageTitle('Feed');
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const feedQuery = useQuery({
    queryKey: ['me', 'feed'],
    queryFn: () => api<FeedResponse>('/me/feed'),
  });

  const recsQuery = useQuery({
    queryKey: ['me', 'recommendations'],
    queryFn: () => api<RecommendationsResponse>('/me/recommendations'),
  });

  const likeMutation = useMutation({
    mutationFn: (entryId: number) => api<{ liked: boolean; likeCount: number }>(`/entries/${entryId}/like`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  async function copyList(listId: number) {
    try {
      const data = await api<{ list: { id: number } }>(`/lists/${listId}`);
      await api(`/lists/${data.list.id}/like`, { method: 'POST' });
      await queryClient.invalidateQueries();
    } catch (error) {
      toast(errorMessage(error), 'error');
    }
  }

  if (feedQuery.isLoading) return <FullPageLoader label="Montando seu feed…" />;

  if (feedQuery.isError || !feedQuery.data) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Não foi possível carregar o feed"
        description={errorMessage(feedQuery.error)}
        action={
          <button type="button" className="btn btn--primary" onClick={() => feedQuery.refetch()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  const { scope, items, suggestions = [] } = feedQuery.data;
  const recs = recsQuery.data;

  return (
    <div className="feed-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <Sparkles size={13} aria-hidden="true" /> FEED
          </p>
          <h1 className="display-xl">
            O que está girando <em>por perto</em>.
          </h1>
          <p className="lead lead--sm">
            {scope === 'following'
              ? 'Audições, resenhas, listas e novos seguidores de quem você acompanha — e dos seus próprios registros.'
              : 'Você ainda não segue ninguém, então o feed mostra o movimento geral da comunidade. Siga algumas pessoas para deixá-lo com a sua cara.'}
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/comunidade" className="ghost-btn btn--lg">
            <Users size={16} /> Encontrar gente
          </Link>
        </div>
      </header>

      <div className="feed-layout">
        <div className="feed-layout__main">
          {items.length === 0 ? (
            <EmptyState
              icon={Sparkles}
              title="Nada novo por aqui ainda"
              description="Registre uma audição, crie uma lista ou siga alguém da comunidade. As atividades aparecem neste espaço."
              action={
                <Link to="/explorar" className="btn btn--primary">
                  <Disc3 size={16} /> Descobrir um álbum
                </Link>
              }
            />
          ) : (
            <div className="feed-list">
              {items.map((item) => (
                <FeedRow
                  key={`${item.type}-${item.id}`}
                  item={item}
                  onLike={() => likeMutation.mutate(item.entry!.id)}
                  likeBusy={likeMutation.isPending && likeMutation.variables === item.entry?.id}
                  onOpenList={copyList}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="feed-layout__side">
          {recs && recs.items.length > 0 && (
            <section className="panel">
              <header className="panel__head">
                <div>
                  <p className="mono-label">
                    <Sparkles size={13} aria-hidden="true" /> PARA VOCÊ
                  </p>
                  <h2 className="panel__title panel__title--sm">Próximos discos</h2>
                </div>
              </header>
              {recs.basedOn.length > 0 && (
                <p className="panel__intro">
                  Baseado no que você ouve de {recs.basedOn.map((g, i) => (
                    <span key={g.slug}>
                      {i > 0 ? (i === recs.basedOn.length - 1 ? ' e ' : ', ') : ''}
                      <Link to={`/explorar?genre=${g.slug}`} className="inline-link">{g.name}</Link>
                    </span>
                  ))}
                  , e em discos que você ainda não registrou.
                </p>
              )}
              <div className="rec-list">
                {recs.items.map((album) => (
                  <Link key={album.id} to={`/album/${album.slug}`} className="rec-item">
                    <img src={album.coverUrl ?? ''} alt="" loading="lazy" referrerPolicy="no-referrer" className="rec-item__cover" />
                    <span className="rec-item__meta">
                      <strong>{album.title}</strong>
                      <span>{album.artists.join(', ')} · {album.year ?? '—'}</span>
                      <span className="rec-item__genres">{album.genres.slice(0, 2).map((g) => g.name).join(' · ')}</span>
                    </span>
                  </Link>
                ))}
              </div>
              <Link to="/explorar" className="ghost-btn ghost-btn--sm btn--block">Explorar mais álbuns</Link>
            </section>
          )}

          {suggestions.length > 0 && (
            <section className="panel">
              <header className="panel__head">
                <div>
                  <p className="mono-label">
                    <UserPlus size={13} aria-hidden="true" /> SUGESTÕES
                  </p>
                  <h2 className="panel__title panel__title--sm">Quem seguir</h2>
                </div>
              </header>
              <div className="suggestion-list">
                {suggestions.map((person: UserCardType) => (
                  <UserCard key={person.id} user={person} showBio={false} />
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function FeedRow({
  item,
  onLike,
  likeBusy,
  onOpenList,
}: {
  item: FeedItem;
  onLike: () => void;
  likeBusy: boolean;
  onOpenList: (listId: number) => void;
}) {
  const actor = item.actor;
  const actorLink = (
    <Link to={`/u/${actor.username}`} className="feed-row__actor">
      {actor.displayName}
    </Link>
  );
  const time = <time dateTime={item.createdAt}>{relativeTime(item.createdAt)}</time>;

  if (item.type === 'logged' || item.type === 'reviewed') {
    if (!item.entry) return null;
    const hasReview = Boolean(item.entry.review);
    return (
      <article className="feed-row">
        <header className="feed-row__head">
          <Avatar name={actor.displayName} color={actor.avatarColor} src={actor.avatarUrl} size="sm" />
          <p>
            {actorLink} {hasReview ? 'escreveu uma resenha sobre' : 'registrou uma audição de'}{' '}
            {item.album && (
              <Link to={`/album/${item.album.slug}`} className="feed-row__album">
                {item.album.title}
              </Link>
            )}{' '}
            · {time}
          </p>
        </header>
        <EntryCard
          entry={item.entry}
          showAlbum
          showUser={false}
          onLike={onLike}
          busy={likeBusy}
        />
      </article>
    );
  }

  if (item.type === 'listed' && item.list) {
    return (
      <article className="feed-row">
        <header className="feed-row__head">
          <Avatar name={actor.displayName} color={actor.avatarColor} src={actor.avatarUrl} size="sm" />
          <p>
            {actorLink} compartilhou uma nova lista · {time}
          </p>
        </header>
        <div className="feed-row__list">
          <ListCard list={item.list} />
          <button type="button" className="ghost-btn ghost-btn--sm" onClick={() => onOpenList(item.list!.id)}>
            <Heart size={14} /> Curtir lista
          </button>
        </div>
      </article>
    );
  }

  if (item.type === 'followed' && item.targetUser) {
    return (
      <article className="feed-row feed-row--compact">
        <header className="feed-row__head">
          <Avatar name={actor.displayName} color={actor.avatarColor} src={actor.avatarUrl} size="sm" />
          <p>
            {actorLink} começou a seguir{' '}
            <Link to={`/u/${item.targetUser.username}`} className="feed-row__actor">
              {item.targetUser.displayName}
            </Link>{' '}
            · {time}
          </p>
        </header>
      </article>
    );
  }

  return null;
}
