import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Heart, ListMusic, Plus, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { ListSummary } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ListCard } from '../components/ListCard';
import { ListFormModal } from '../components/ListFormModal';
import { EmptyState } from '../components/EmptyState';

type Filter = 'popular' | 'mine' | 'liked';

export function ListsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [creating, setCreating] = useState(false);

  const rawFilter = searchParams.get('aba');
  const filter: Filter = rawFilter === 'mine' || rawFilter === 'liked' ? rawFilter : 'popular';

  const listsQuery = useQuery({
    queryKey: ['lists', filter, user?.id ?? 'guest'],
    queryFn: () => api<{ items: ListSummary[]; filter: Filter }>(`/lists?filter=${filter}`),
    enabled: filter === 'popular' || Boolean(user),
  });

  function setFilter(next: Filter) {
    if (next === 'popular') setSearchParams({});
    else setSearchParams({ aba: next });
  }

  const items = listsQuery.data?.items ?? [];

  return (
    <div className="lists-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <ListMusic size={13} aria-hidden="true" /> LISTAS
          </p>
          <h1 className="display-xl">
            Coleções com curadoria de <em>quem ouve</em>.
          </h1>
          <p className="lead lead--sm">Listas temáticas, ranqueadas ou livres: do jazz essencial às noites que pedem batida. Crie as suas e curta as da comunidade.</p>
        </div>
        <div className="page-head__actions">
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={() => {
              if (!user) {
                toast('Entre na sua conta para criar listas.', 'info');
                navigate('/entrar', { state: { from: '/listas' } });
                return;
              }
              setCreating(true);
            }}
          >
            <Plus size={17} /> Criar lista
          </button>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Filtrar listas">
        <button type="button" role="tab" aria-selected={filter === 'popular'} className={`tab${filter === 'popular' ? ' is-active' : ''}`} onClick={() => setFilter('popular')}>
          Populares
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'mine'}
          className={`tab${filter === 'mine' ? ' is-active' : ''}`}
          onClick={() => (user ? setFilter('mine') : navigate('/entrar', { state: { from: '/listas?aba=mine' } }))}
        >
          Minhas listas
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === 'liked'}
          className={`tab${filter === 'liked' ? ' is-active' : ''}`}
          onClick={() => (user ? setFilter('liked') : navigate('/entrar', { state: { from: '/listas?aba=liked' } }))}
        >
          <Heart size={14} aria-hidden="true" /> Curtidas
        </button>
      </div>

      {listsQuery.isLoading && (
        <div className="skeleton-row">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton skeleton--card" />
          ))}
        </div>
      )}

      {listsQuery.isError && (
        <EmptyState
          icon={ListMusic}
          title="Não foi possível carregar as listas"
          description={errorMessage(listsQuery.error)}
          action={
            <button type="button" className="btn btn--primary" onClick={() => listsQuery.refetch()}>
              Tentar novamente
            </button>
          }
        />
      )}

      {listsQuery.isSuccess && items.length === 0 && (
        <EmptyState
          icon={filter === 'mine' ? ListMusic : filter === 'liked' ? Heart : Users}
          title={filter === 'popular' ? 'Nenhuma lista pública ainda' : filter === 'mine' ? 'Você ainda não criou listas' : 'Você ainda não curtiu listas'}
          description={
            filter === 'popular'
              ? 'Seja a primeira pessoa a montar uma coleção pública.'
              : filter === 'mine'
                ? 'Comece com uma ideia simples: “discos para começar o dia devagar” ou “clássicos que ainda não ouvi”.'
                : 'Explore as listas populares e curta as que combinam com o seu gosto.'
          }
          action={
            filter === 'mine' ? (
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                <Plus size={16} /> Criar minha primeira lista
              </button>
            ) : (
              <button type="button" className="ghost-btn" onClick={() => setFilter('popular')}>
                Ver listas populares
              </button>
            )
          }
        />
      )}

      {items.length > 0 && (
        <>
          <p className="result-count">
            {items.length} {items.length === 1 ? 'lista' : 'listas'} {filter === 'popular' ? 'públicas em destaque' : filter === 'mine' ? 'suas, incluindo privadas' : 'curtidas por você'}
          </p>
          <div className="list-grid">
            {items.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </div>
        </>
      )}

      {(filter === 'mine' || filter === 'liked') && items.length > 0 && filter === 'mine' && (
        <p className="muted lists-page__hint">
          Listas privadas aparecem só para você e ficam marcadas com o selo “privada”. Você pode mudar a visibilidade a qualquer momento em <em>Editar lista</em>.
        </p>
      )}

      {creating && (
        <ListFormModal
          onClose={() => setCreating(false)}
          onSaved={(list) => {
            navigate(`/listas/${list.id}`);
          }}
        />
      )}

      {filter === 'popular' && items.length > 0 && (
        <p className="muted lists-page__hint">
          Quer aparecer aqui? Crie uma lista pública com uma proposta clara e adicione ao menos três álbuns. <Link to="/explorar">Explore o catálogo</Link> para começar.
        </p>
      )}
    </div>
  );
}
