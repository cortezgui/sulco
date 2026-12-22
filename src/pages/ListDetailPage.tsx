import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Heart,
  ListMusic,
  ListOrdered,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AlbumListItem, AlbumSummary, ListSummary } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar } from '../components/Avatar';
import { CoverArt } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { ListFormModal } from '../components/ListFormModal';
import { Modal } from '../components/Modal';
import { Stars } from '../components/Stars';
import { formatNumber, formatRating, formatShortDate, plural, relativeTime } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

export function ListDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();

  const listKey = ['list', id, user?.id ?? 'guest'];
  const listQuery = useQuery({
    queryKey: listKey,
    queryFn: () => api<{ list: ListSummary }>(`/lists/${id}`),
    enabled: Boolean(id),
  });

  const list = listQuery.data?.list;
  usePageTitle(list ? list.title : 'Lista');

  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const likeMutation = useMutation({
    mutationFn: () => api<{ liked: boolean; likesCount: number }>(`/lists/${id}/like`, { method: 'POST' }),
    onSuccess: async (data) => {
      toast(data.liked ? 'Lista curtida.' : 'Curtida removida.', 'info');
      await invalidate();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const removeMutation = useMutation({
    mutationFn: (albumId: number) => api<{ list: ListSummary }>(`/lists/${id}/items/${albumId}`, { method: 'DELETE' }),
    onSuccess: async (data) => {
      queryClient.setQueryData(listKey, data);
      toast('Álbum removido da lista.', 'info');
      await invalidate();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const orderMutation = useMutation({
    mutationFn: (albumIds: number[]) => api<{ list: ListSummary }>(`/lists/${id}/order`, { method: 'PATCH', body: { albumIds } }),
    onSuccess: async (data) => {
      queryClient.setQueryData(listKey, data);
      await invalidate();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api(`/lists/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast('Lista excluída.', 'info');
      await queryClient.invalidateQueries();
      navigate('/listas');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  async function invalidate() {
    await queryClient.invalidateQueries();
  }

  function requireLogin(message: string): boolean {
    if (user) return true;
    toast(message, 'info');
    navigate('/entrar', { state: { from: location.pathname } });
    return false;
  }

  if (listQuery.isLoading) return <FullPageLoader label="Abrindo a lista…" />;

  if (listQuery.isError || !list) {
    return (
      <EmptyState
        icon={ListMusic}
        title="Lista não encontrada"
        description="Ela pode ter sido excluída, virado privada ou o endereço está incorreto."
        action={
          <Link to="/listas" className="btn btn--primary">
            <ArrowLeft size={16} /> Ver listas públicas
          </Link>
        }
      />
    );
  }

  const items = list.items;
  const ordered = [...items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    [next[index], next[target]] = [next[target], next[index]];
    orderMutation.mutate(next.map((album) => album.id));
  }

  return (
    <div className="list-detail-page">
      <nav className="breadcrumb" aria-label="Você está em">
        <Link to="/listas">
          <ArrowLeft size={14} /> Listas
        </Link>
        <span aria-hidden="true">/</span>
        <span>{list.title}</span>
      </nav>

      <header className="list-hero">
        <div className="list-hero__mosaic" aria-hidden="true">
          {[0, 1, 2, 3].map((slot) =>
            list.covers[slot] ? (
              <span key={slot} className={`list-hero__tile list-hero__tile--${slot}`}>
                <CoverArt url={list.covers[slot]} alt="" eager />
              </span>
            ) : (
              <span key={slot} className={`list-hero__tile list-hero__tile--${slot} list-hero__tile--empty`}>
                <ListMusic size={22} />
              </span>
            )
          )}
        </div>

        <div className="list-hero__info">
          <div className="list-hero__badges">
            <span className="mono-label">LISTA · {plural(list.albumCount, 'ÁLBUM', 'ÁLBUNS')}</span>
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
          <h1 className="display-xl">{list.title}</h1>
          {list.description && <p className="lead lead--sm">{list.description}</p>}

          {list.owner && (
            <Link to={`/u/${list.owner.username}`} className="list-hero__owner">
              <Avatar name={list.owner.displayName} color={list.owner.avatarColor} src={list.owner.avatarUrl} size="md" />
              <span>
                <strong>{list.owner.displayName}</strong>
                <small>
                  @{list.owner.username} · atualizada {relativeTime(list.updatedAt)}
                </small>
              </span>
            </Link>
          )}

          <div className="list-hero__actions">
            <button
              type="button"
              className={`btn ${list.likedByMe ? 'btn--lime' : 'btn--primary'}`}
              onClick={() => {
                if (!requireLogin('Entre na sua conta para curtir listas.')) return;
                likeMutation.mutate();
              }}
              disabled={likeMutation.isPending}
              aria-pressed={list.likedByMe}
            >
              <Heart size={16} fill={list.likedByMe ? 'currentColor' : 'none'} />
              {list.likedByMe ? 'Curtida' : 'Curtir lista'} · {formatNumber(list.likesCount)}
            </button>
            {list.isOwner && (
              <>
                <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>
                  <Plus size={16} /> Adicionar álbum
                </button>
                <button type="button" className="ghost-btn" onClick={() => setEditing(true)}>
                  <Pencil size={15} /> Editar
                </button>
                <button type="button" className="ghost-btn ghost-btn--danger" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={15} /> Excluir
                </button>
              </>
            )}
          </div>
          {!list.isPublic && <p className="list-hero__private-note">Esta lista é privada: só você (dono) consegue vê-la.</p>}
        </div>
      </header>

      {ordered.length === 0 ? (
        <EmptyState
          icon={ListMusic}
          title="Esta lista ainda está vazia"
          description={
            list.isOwner
              ? 'Adicione álbuns do catálogo para dar forma à sua ideia. Você pode reordenar, remover e mudar a visibilidade quando quiser.'
              : 'Quem criou a lista ainda não adicionou nenhum álbum.'
          }
          action={
            list.isOwner ? (
              <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>
                <Plus size={16} /> Adicionar o primeiro álbum
              </button>
            ) : (
              <Link to="/explorar" className="btn btn--primary">
                Explorar o catálogo
              </Link>
            )
          }
        />
      ) : (
        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">{list.isRanked ? 'RANKING DA LISTA' : 'ÁLBUNS NA LISTA'}</p>
              <h2 className="panel__title panel__title--sm">
                {list.isRanked ? 'Na ordem escolhida por quem ouve' : 'A coleção'}
              </h2>
            </div>
            {list.isOwner && ordered.length > 1 && (
              <span className="panel__meta">
                {list.isRanked ? 'Use as setas para mudar a posição.' : 'Use as setas para mudar a ordem.'}
              </span>
            )}
          </header>

          <ol className="list-items">
            {ordered.map((album, index) => (
              <ListRow
                key={album.id}
                album={album}
                index={index}
                ranked={list.isRanked}
                canEdit={list.isOwner}
                busy={removeMutation.isPending || orderMutation.isPending}
                canUp={index > 0}
                canDown={index < ordered.length - 1}
                onUp={() => move(index, -1)}
                onDown={() => move(index, 1)}
                onRemove={() => removeMutation.mutate(album.id)}
              />
            ))}
          </ol>
        </section>
      )}

      {editing && <ListFormModal list={list} onClose={() => setEditing(false)} />}

      {adding && (
        <AddAlbumModal
          listId={list.id}
          existingIds={new Set(items.map((item) => item.id))}
          onClose={() => setAdding(false)}
          onAdded={async () => {
            await invalidate();
          }}
        />
      )}

      {confirmDelete && (
        <Modal title="Excluir esta lista?" subtitle="Essa ação não pode ser desfeita." onClose={() => setConfirmDelete(false)} size="sm">
          <div className="confirm-dialog">
            <p className="muted">
              A lista <strong>“{list.title}”</strong> com {plural(list.albumCount, 'álbum', 'álbuns')} e {plural(list.likesCount, 'curtida', 'curtidas')} será apagada. Os álbuns continuam no catálogo e no seu diário.
            </p>
            <div className="form-actions">
              <button type="button" className="ghost-btn" onClick={() => setConfirmDelete(false)} disabled={deleteMutation.isPending}>
                Cancelar
              </button>
              <button type="button" className="btn btn--danger" onClick={() => deleteMutation.mutate()} disabled={deleteMutation.isPending}>
                <Trash2 size={15} /> {deleteMutation.isPending ? 'Excluindo…' : 'Excluir lista'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ListRow({
  album,
  index,
  ranked,
  canEdit,
  busy,
  canUp,
  canDown,
  onUp,
  onDown,
  onRemove,
}: {
  album: AlbumListItem;
  index: number;
  ranked: boolean;
  canEdit: boolean;
  busy: boolean;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  return (
    <li className="list-row">
      <span className={`list-row__pos${ranked ? ' list-row__pos--ranked' : ''}`}>{String(index + 1).padStart(2, '0')}</span>
      <Link to={`/album/${album.slug}`} className="list-row__cover" aria-label={`Abrir ${album.title}`}>
        <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} />
      </Link>
      <div className="list-row__meta">
        <Link to={`/album/${album.slug}`} className="list-row__title">
          {album.title}
        </Link>
        <p className="list-row__artist">
          {album.mainArtists.length > 0
            ? album.mainArtists.map((artist, i) => (
                <span key={artist.id}>
                  {i > 0 && ', '}
                  <Link to={`/artista/${artist.slug}`}>{artist.name}</Link>
                </span>
              ))
            : album.artists.join(', ')}
          {album.year ? ` · ${album.year}` : ''}
          {album.genres[0] ? ` · ${album.genres[0].name}` : ''}
        </p>
        <div className="list-row__rating">
          <Stars value={album.avgRating} size={13} />
          <span>{album.avgRating != null ? `${formatRating(album.avgRating)} · ${plural(album.ratingsCount, 'nota', 'notas')}` : 'Ainda sem notas'}</span>
        </div>
        {album.note && <p className="list-row__note">“{album.note}”</p>}
      </div>
      {canEdit && (
        <div className="list-row__controls">
          {canEdit && (
            <>
              <button type="button" className="icon-btn" onClick={onUp} disabled={!canUp || busy} aria-label={`Mover ${album.title} para cima`} title="Mover para cima">
                <ArrowUp size={16} />
              </button>
              <button type="button" className="icon-btn" onClick={onDown} disabled={!canDown || busy} aria-label={`Mover ${album.title} para baixo`} title="Mover para baixo">
                <ArrowDown size={16} />
              </button>
              <button type="button" className="icon-btn icon-btn--danger" onClick={onRemove} disabled={busy} aria-label={`Remover ${album.title} da lista`} title="Remover da lista">
                <X size={17} />
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function AddAlbumModal({
  listId,
  existingIds,
  onClose,
  onAdded,
}: {
  listId: number;
  existingIds: Set<number>;
  onClose: () => void;
  onAdded: () => Promise<void>;
}) {
  const { toast } = useToast();
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(term.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [term]);

  const albumsQuery = useQuery({
    queryKey: ['albums', 'add-to-list', debounced],
    queryFn: () => api<{ items: AlbumSummary[] }>(`/albums?q=${encodeURIComponent(debounced)}&sort=title&limit=12`),
  });

  const addMutation = useMutation({
    mutationFn: (album: AlbumSummary) => api(`/lists/${listId}/items`, { method: 'POST', body: { albumId: album.id } }),
    onSuccess: async (_data, album) => {
      toast(`“${album.title}” foi adicionado à lista.`);
      await onAdded();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const results = albumsQuery.data?.items ?? [];

  return (
    <Modal title="Adicionar álbum à lista" subtitle="Busque no catálogo por título, artista, gênero ou selo." onClose={onClose} size="md">
      <div className="add-album">
        <label className="filter-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Digite para buscar…"
            aria-label="Buscar álbum no catálogo"
            autoFocus
          />
          {term && (
            <button type="button" className="icon-btn icon-btn--sm" onClick={() => setTerm('')} aria-label="Limpar busca">
              <X size={14} />
            </button>
          )}
        </label>

        {albumsQuery.isLoading && <p className="muted add-album__state">Buscando álbuns…</p>}
        {albumsQuery.isError && (
          <p className="form-error" role="alert">
            {errorMessage(albumsQuery.error)}
          </p>
        )}
        {!albumsQuery.isLoading && results.length === 0 && (
          <p className="muted add-album__state">Nenhum álbum encontrado para “{debounced}”. Tente outro termo.</p>
        )}

        <ul className="add-album__list">
          {results.map((album) => {
            const already = existingIds.has(album.id);
            const busy = addMutation.isPending && addMutation.variables?.id === album.id;
            return (
              <li key={album.id} className="add-album__row">
                <CoverArt url={album.coverUrl} alt="" className="add-album__cover" />
                <div className="add-album__meta">
                  <strong>{album.title}</strong>
                  <span>
                    {album.artists.join(', ')} · {album.year ?? '—'}
                  </span>
                </div>
                {already ? (
                  <span className="status status--ok">já na lista</span>
                ) : (
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => addMutation.mutate(album)} disabled={addMutation.isPending}>
                    <Plus size={14} /> {busy ? 'Adicionando…' : 'Adicionar'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {existingIds.size > 0 && (
          <p className="panel__footnote">Álbuns marcados como “já na lista” não podem ser adicionados duas vezes. Você pode remover e reordenar na página da lista.</p>
        )}
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>
            Concluir
          </button>
        </div>
      </div>
    </Modal>
  );
}
