import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import type { Stats } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { StatsView } from '../components/StatsView';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { usePageTitle } from '../lib/usePageTitle';

export function StatsPage() {
  usePageTitle('Estatísticas');
  const { user } = useAuth();
  const [year, setYear] = useState<string>('all');

  const statsQuery = useQuery({
    queryKey: ['me', 'stats', user?.id ?? 0, year],
    queryFn: () => api<{ stats: Stats }>(`/me/stats${year === 'all' ? '' : `?year=${year}`}`),
    enabled: Boolean(user),
  });

  if (statsQuery.isLoading) return <FullPageLoader label="Somando seus discos…" />;

  if (statsQuery.isError || !statsQuery.data) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Não foi possível carregar suas estatísticas"
        description={errorMessage(statsQuery.error)}
        action={
          <button type="button" className="btn btn--primary" onClick={() => statsQuery.refetch()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  const stats = statsQuery.data.stats;
  const empty = stats.totals.listens === 0;

  return (
    <div className="stats-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <BarChart3 size={13} aria-hidden="true" /> ESTATÍSTICAS
          </p>
          <h1 className="display-xl">
            O seu ano em <em>sulcos</em>.
          </h1>
          <p className="lead lead--sm">
            Um retrato do que você ouviu, de como distribuiu suas estrelas e das épocas e gêneros que mais voltaram aos seus alto-falantes.
          </p>
        </div>
      </header>

      <div className="year-tabs" role="tablist" aria-label="Filtrar por ano">
        <button type="button" role="tab" aria-selected={year === 'all'} className={`chip chip--toggle${year === 'all' ? ' is-active' : ''}`} onClick={() => setYear('all')}>
          Tudo
        </button>
        {stats.years.map((y) => (
          <button key={y} type="button" role="tab" aria-selected={year === y} className={`chip chip--toggle${year === y ? ' is-active' : ''}`} onClick={() => setYear(y)}>
            {y}
          </button>
        ))}
      </div>

      {empty ? (
        <EmptyState
          icon={BarChart3}
          title={year === 'all' ? 'Suas estatísticas começam com a primeira audição' : `Nenhuma audição registrada em ${year}`}
          description="Vá até o catálogo, ouça um disco com calma e registre a data e a sua nota. Gráficos, gêneros favoritos e recordes aparecem aqui automaticamente."
          action={
            <Link to="/explorar" className="btn btn--primary">
              <Compass size={16} /> Explorar o catálogo
            </Link>
          }
        />
      ) : (
        <>
          <p className="result-count">
            {year === 'all' ? 'Todo o seu histórico' : `Audições registradas em ${year}`} · {stats.totals.favoritesCount} {stats.totals.favoritesCount === 1 ? 'favorito' : 'favoritos'} · {stats.totals.wantCount} na fila de “quero ouvir”
          </p>
          <StatsView stats={stats} />
        </>
      )}
    </div>
  );
}
