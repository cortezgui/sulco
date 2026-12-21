import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Disc3, ListMusic, MicVocal, Search, SearchX, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { SearchResponse } from '../lib/types';
import { AlbumCard } from '../components/AlbumCard';
import { CoverArt } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { ListCard } from '../components/ListCard';
import { Stars } from '../components/Stars';
import { UserCard } from '../components/UserCard';
import { formatRating, plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

const SUGGESTIONS = ['Milton Nascimento', 'jazz', 'Björk', 'Tropicália', 'Radiohead', 'samba', 'Fleetwood Mac', 'Hip Hop'];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const q = (searchParams.get('q') ?? '').trim();
  const [term, setTerm] = useState(q);

  usePageTitle(q ? `Busca: ${q}` : 'Busca');

  useEffect(() => {
    setTerm(q);
  }, [q]);

  const searchQuery = useQuery({
    queryKey: ['search', q],
    queryFn: () => api<SearchResponse>(`/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 0,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const next = term.trim();
    navigate(next ? `/busca?q=${encodeURIComponent(next)}` : '/busca');
  }

  const data = searchQuery.data;
  const totalResults = data ? data.albums.length + data.artists.length + data.users.length + data.lists.length : 0;

  return (
    <div className="search-page">
      <header className="page-head page-head--center">
        <div>
          <p className="mono-label">
            <Search size={13} aria-hidden="true" /> BUSCA
          </p>
          <h1 className="display-xl">
            O que você quer <em>ouvir</em> hoje?
          </h1>
          <p className="lead lead--sm">Procure por álbum, artista, gênero, selo, lista ou por alguém do Sulco.</p>
        </div>
      </header>

      <form className="big-search" role="search" onSubmit={submit}>
        <Search size={21} aria-hidden="true" />
        <input
          type="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          placeholder="Ex.: “Kind of Blue”, “Milton Nascimento”, “MPB”…"
          aria-label="Buscar no Sulco"
          autoFocus
        />
        <button type="submit" className="btn btn--primary">
          Buscar
        </button>
      </form>

      {!q && (
        <div className="search-suggestions">
          <span className="mono-label">TENTE BUSCAR POR</span>
          <div className="chip-row">
            {SUGGESTIONS.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="chip chip--link"
                onClick={() => {
                  setSearchParams({ q: suggestion });
                }}
              >
                {suggestion}
              </button>
            ))}
          </div>
          <p className="muted">A busca ignora acentos e maiúsculas, e procura também em gêneros e anos de lançamento.</p>
        </div>
      )}

      {q && searchQuery.isLoading && <FullPageLoader label="Procurando nos sulcos…" />}

      {q && searchQuery.isError && (
        <EmptyState
          icon={SearchX}
          title="A busca não respondeu"
          description={errorMessage(searchQuery.error)}
          action={
            <button type="button" className="btn btn--primary" onClick={() => searchQuery.refetch()}>
              Tentar novamente
            </button>
          }
        />
      )}

      {q && data && totalResults === 0 && (
        <EmptyState
          icon={SearchX}
          title={`Nada encontrado para “${q}”`}
          description="Confira a grafia, tente apenas o sobrenome do artista ou busque por um gênero. O catálogo é curado e pode não ter todos os discos do mundo — ainda."
          action={
            <Link to="/explorar" className="btn btn--primary">
              <Disc3 size={16} /> Navegar pelo catálogo
            </Link>
          }
        />
      )}

      {q && data && totalResults > 0 && (
        <div className="search-results">
          <p className="result-count">
            {plural(totalResults, 'resultado', 'resultados')} para <strong>“{data.q}”</strong>
          </p>

          {data.albums.length > 0 && (
            <section className="search-section">
              <header className="search-section__head">
                <h2 className="display-md">
                  <Disc3 size={20} aria-hidden="true" /> Álbuns
                </h2>
                <span className="mono-label">{data.albums.length} {data.albums.length === 1 ? 'ENCONTRADO' : 'ENCONTRADOS'}</span>
              </header>
              <div className="album-grid">
                {data.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}

          {data.artists.length > 0 && (
            <section className="search-section">
              <header className="search-section__head">
                <h2 className="display-md">
                  <MicVocal size={20} aria-hidden="true" /> Artistas
                </h2>
              </header>
              <div className="artist-result-grid">
                {data.artists.map((artist) => (
                  <Link key={artist.slug} to={`/artista/${artist.slug}`} className="artist-result">
                    <CoverArt url={artist.coverUrl} alt="" className="artist-result__cover" />
                    <span className="artist-result__meta">
                      <strong>{artist.name}</strong>
                      <span>{plural(artist.albumCount, 'álbum no catálogo', 'álbuns no catálogo')}</span>
                      <span className="artist-result__rating">
                        <Stars value={artist.avgRating} size={12} /> {formatRating(artist.avgRating)}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data.lists.length > 0 && (
            <section className="search-section">
              <header className="search-section__head">
                <h2 className="display-md">
                  <ListMusic size={20} aria-hidden="true" /> Listas
                </h2>
              </header>
              <div className="list-grid">
                {data.lists.map((list) => (
                  <ListCard key={list.id} list={list} />
                ))}
              </div>
            </section>
          )}

          {data.users.length > 0 && (
            <section className="search-section">
              <header className="search-section__head">
                <h2 className="display-md">
                  <Users size={20} aria-hidden="true" /> Ouvintes
                </h2>
              </header>
              <div className="user-grid">
                {data.users.map((person) => (
                  <UserCard key={person.id} user={person} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
