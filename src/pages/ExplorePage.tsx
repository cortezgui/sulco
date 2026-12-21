import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Compass, Search, SlidersHorizontal, X } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AlbumsResponse } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { AlbumCard } from '../components/AlbumCard';
import { EmptyState } from '../components/EmptyState';

const SORT_OPTIONS = [
  { value: 'popular', label: 'Mais populares' },
  { value: 'rating', label: 'Melhor avaliados' },
  { value: 'listens', label: 'Mais ouvidos' },
  { value: 'recent', label: 'Lançamento mais recente' },
  { value: 'oldest', label: 'Lançamento mais antigo' },
  { value: 'title', label: 'Título (A–Z)' },
];

const PAGE_SIZE = 12;

export function ExplorePage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const genre = searchParams.get('genre') ?? '';
  const decade = searchParams.get('decade') ?? '';
  const sort = searchParams.get('sort') ?? 'popular';

  const [term, setTerm] = useState(q);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const firstRender = useRef(true);

  useEffect(() => {
    setTerm(q);
  }, [q]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      if (term.trim() !== q) updateParam('q', term.trim());
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const params = useMemo(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (genre) p.set('genre', genre);
    if (decade) p.set('decade', decade);
    p.set('sort', sort);
    p.set('limit', '60');
    return p.toString();
  }, [q, genre, decade, sort]);

  const albumsQuery = useQuery({
    queryKey: ['albums', params, user?.id ?? 'guest'],
    queryFn: () => api<AlbumsResponse>(`/albums?${params}`),
  });

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: key === 'q' });
    setVisible(PAGE_SIZE);
  }

  function clearFilters() {
    setSearchParams(new URLSearchParams());
    setTerm('');
    setVisible(PAGE_SIZE);
  }

  const data = albumsQuery.data;
  const items = data?.items ?? [];
  const hasFilters = Boolean(q || genre || decade || sort !== 'popular');
  const activeGenre = data?.facets.genres.find((g) => g.slug === genre);

  return (
    <div className="explore">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <Compass size={13} aria-hidden="true" /> EXPLORAR
          </p>
          <h1 className="display-xl">
            Encontre o próximo <em>clássico</em>.
          </h1>
          <p className="lead lead--sm">
            {data ? (
              <>
                {data.total} {data.total === 1 ? 'álbum' : 'álbuns'} no recorte atual · {data.facets.genres.length} gêneros · {data.facets.decades.length} décadas no catálogo.
              </>
            ) : (
              'Catálogo curado com dados verificáveis de Deezer, Apple iTunes e MusicBrainz.'
            )}
          </p>
        </div>
      </header>

      <section className="filter-panel" aria-label="Filtros do catálogo">
        <div className="filter-panel__row">
          <label className="filter-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder="Título, artista, gênero, selo…"
              aria-label="Filtrar álbuns"
            />
            {term && (
              <button type="button" className="icon-btn icon-btn--sm" onClick={() => setTerm('')} aria-label="Limpar busca">
                <X size={14} />
              </button>
            )}
          </label>
          <label className="filter-select">
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span className="sr-only">Ordenar por</span>
            <select value={sort} onChange={(event) => updateParam('sort', event.target.value === 'popular' ? '' : event.target.value)}>
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="filter-panel__group">
          <span className="mono-label">GÊNERO</span>
          <div className="chip-row">
            <button type="button" className={`chip chip--toggle${genre === '' ? ' is-active' : ''}`} onClick={() => updateParam('genre', '')}>
              Todos
            </button>
            {data?.facets.genres.map((g) => (
              <button
                key={g.slug}
                type="button"
                className={`chip chip--toggle${genre === g.slug ? ' is-active' : ''}`}
                onClick={() => updateParam('genre', genre === g.slug ? '' : g.slug)}
              >
                {g.name} <span>{g.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="filter-panel__group">
          <span className="mono-label">DÉCADA</span>
          <div className="chip-row">
            <button type="button" className={`chip chip--toggle${decade === '' ? ' is-active' : ''}`} onClick={() => updateParam('decade', '')}>
              Todas
            </button>
            {data?.facets.decades.map((d) => (
              <button
                key={d.decade}
                type="button"
                className={`chip chip--toggle${decade === d.decade ? ' is-active' : ''}`}
                onClick={() => updateParam('decade', decade === d.decade ? '' : d.decade)}
              >
                {d.decade}s <span>{d.count}</span>
              </button>
            ))}
          </div>
        </div>

        {hasFilters && (
          <div className="filter-panel__active">
            <span>
              Filtros ativos:
              {q && <strong> “{q}”</strong>}
              {genre && <strong> {activeGenre?.name ?? genre}</strong>}
              {decade && <strong> anos {decade}</strong>}
              {sort !== 'popular' && <strong> {SORT_OPTIONS.find((o) => o.value === sort)?.label ?? sort}</strong>}
            </span>
            <button type="button" className="link-btn" onClick={clearFilters}>
              Limpar filtros
            </button>
          </div>
        )}
      </section>

      {albumsQuery.isLoading && (
        <div className="skeleton-grid">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="skeleton skeleton--card" />
          ))}
        </div>
      )}

      {albumsQuery.isError && (
        <EmptyState
          icon={Compass}
          title="Não foi possível carregar o catálogo"
          description={errorMessage(albumsQuery.error)}
          action={
            <button type="button" className="btn btn--primary" onClick={() => albumsQuery.refetch()}>
              Tentar novamente
            </button>
          }
        />
      )}

      {data && data.total === 0 && (
        <EmptyState
          icon={Search}
          title="Nenhum álbum encontrado com esses filtros"
          description="Tente outro termo, remova o gênero ou amplie a década. O catálogo cresce aos poucos e com curadoria."
          action={
            <button type="button" className="ghost-btn" onClick={clearFilters}>
              Limpar filtros
            </button>
          }
        />
      )}

      {data && data.total > 0 && (
        <>
          <div className="album-grid">
            {items.slice(0, visible).map((album) => (
              <AlbumCard key={album.id} album={album} />
            ))}
          </div>
          <div className="load-more">
            <p className="muted">
              Mostrando {Math.min(visible, items.length)} de {items.length} {items.length === 1 ? 'álbum' : 'álbuns'}
            </p>
            {visible < items.length && (
              <button type="button" className="ghost-btn" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Mostrar mais {Math.min(PAGE_SIZE, items.length - visible)} álbuns
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
