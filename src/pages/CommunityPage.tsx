import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Compass, UserPlus, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { UserCard as UserCardType } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { UserCard } from '../components/UserCard';
import { usePageTitle } from '../lib/usePageTitle';

export function CommunityPage() {
  usePageTitle('Comunidade');
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filter: 'all' | 'following' = searchParams.get('filtro') === 'following' && user ? 'following' : 'all';

  const communityQuery = useQuery({
    queryKey: ['community', filter, user?.id ?? 'guest'],
    queryFn: () => api<{ users: UserCardType[]; total: number; filter: string }>(`/community?filter=${filter}`),
  });

  function pickFilter(next: 'all' | 'following') {
    if (next === 'following' && !user) {
      toast('Entre na sua conta para ver quem você segue.', 'info');
      navigate('/entrar', { state: { from: '/comunidade?filtro=following' } });
      return;
    }
    setSearchParams(next === 'all' ? {} : { filtro: 'following' });
  }

  const users = communityQuery.data?.users ?? [];
  const total = communityQuery.data?.total ?? 0;
  const totalListens = users.reduce((sum, person) => sum + person.listenCount, 0);
  const totalReviews = users.reduce((sum, person) => sum + person.reviewCount, 0);
  const active = [...users].sort((a, b) => b.listenCount - a.listenCount)[0] ?? null;

  return (
    <div className="community-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <Users size={13} aria-hidden="true" /> COMUNIDADE
          </p>
          <h1 className="display-xl">
            Gente que ouve com <em>atenção</em>.
          </h1>
          <p className="lead lead--sm">
            Ouvintes do Sulco com diários públicos, listas e favoritos. Siga quem tem um gosto parecido com o seu — ou completamente diferente, que também é divertido.
          </p>
        </div>
      </header>

      {users.length > 0 && (
        <div className="community-stats">
          <div>
            <span className="mono-label">OUVINTES</span>
            <strong>{total}</strong>
          </div>
          <div>
            <span className="mono-label">AUDIÇÕES SOMADAS</span>
            <strong>{totalListens}</strong>
          </div>
          <div>
            <span className="mono-label">RESENHAS ESCRITAS</span>
            <strong>{totalReviews}</strong>
          </div>
          {active && (
            <div>
              <span className="mono-label">MAIS ATIVO NO MOMENTO</span>
              <strong>
                <Link to={`/u/${active.username}`}>{active.displayName}</Link>
              </strong>
            </div>
          )}
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Filtrar comunidade">
        <button type="button" role="tab" aria-selected={filter === 'all'} className={`tab${filter === 'all' ? ' is-active' : ''}`} onClick={() => pickFilter('all')}>
          Todos os ouvintes
        </button>
        <button type="button" role="tab" aria-selected={filter === 'following'} className={`tab${filter === 'following' ? ' is-active' : ''}`} onClick={() => pickFilter('following')}>
          <UserPlus size={14} aria-hidden="true" /> Quem eu sigo
        </button>
      </div>

      {communityQuery.isLoading && <FullPageLoader label="Reunindo os ouvintes…" />}

      {communityQuery.isError && (
        <EmptyState
          icon={Users}
          title="Não foi possível carregar a comunidade"
          description={errorMessage(communityQuery.error)}
          action={
            <button type="button" className="btn btn--primary" onClick={() => communityQuery.refetch()}>
              Tentar novamente
            </button>
          }
        />
      )}

      {communityQuery.isSuccess && users.length === 0 && (
        <EmptyState
          icon={UserPlus}
          title={filter === 'following' ? 'Você ainda não segue ninguém' : 'Nenhum ouvinte por aqui ainda'}
          description={
            filter === 'following'
              ? 'Veja todos os ouvintes e escolha algumas pessoas para acompanhar. O feed delas aparece no seu início.'
              : 'Crie sua conta e seja a primeira pessoa a montar um diário público no Sulco.'
          }
          action={
            filter === 'following' ? (
              <button type="button" className="ghost-btn" onClick={() => pickFilter('all')}>
                <Compass size={16} /> Ver todos os ouvintes
              </button>
            ) : (
              <Link to="/criar-conta" className="btn btn--primary">
                Criar minha conta
              </Link>
            )
          }
        />
      )}

      {communityQuery.isSuccess && users.length > 0 && (
        <>
          <p className="result-count">
            {users.length} {users.length === 1 ? 'ouvinte' : 'ouvintes'} {filter === 'following' ? 'que você segue' : 'no Sulco'} · ordenados por seguidores e audiências
          </p>
          <div className="user-grid user-grid--wide">
            {users.map((person) => (
              <UserCard key={person.id} user={person} showCovers />
            ))}
          </div>
          <p className="muted community-page__note">
            Os perfis e a atividade da demonstração são dados sintéticos criados para mostrar o produto em funcionamento. Ao criar sua conta, seus registros são reais e só seus.
          </p>
        </>
      )}
    </div>
  );
}
