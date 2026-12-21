import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, Compass, Heart, Library, Repeat2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { LibraryResponse } from '../lib/types';
import { AlbumCard } from '../components/AlbumCard';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { formatShortDate, plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

type Tab = 'favorites' | 'want' | 'listened';

export function LibraryPage({ initialTab = 'listened' }: { initialTab?: Tab }) {
  usePageTitle('Biblioteca');
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('aba');
  const tab: Tab = raw === 'favorites' || raw === 'want' || raw === 'listened' ? raw : initialTab;

  const libraryQuery = useQuery({
    queryKey: ['me', 'library'],
    queryFn: () => api<LibraryResponse>('/me/library'),
  });

  function setTab(next: Tab) {
    setSearchParams(next === initialTab ? {} : { aba: next });
  }

  if (libraryQuery.isLoading) return <FullPageLoader label="Organizando sua estante…" />;

  if (libraryQuery.isError || !libraryQuery.data) {
    return (
      <EmptyState
        icon={Library}
        title="Não foi possível abrir sua biblioteca"
        description={errorMessage(libraryQuery.error)}
        action={
          <button type="button" className="btn btn--primary" onClick={() => libraryQuery.refetch()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  const { favorites, want, listened } = libraryQuery.data;

  return (
    <div className="library-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <Library size={13} aria-hidden="true" /> MINHA BIBLIOTECA
          </p>
          <h1 className="display-xl">
            Sua estante, do seu <em>jeito</em>.
          </h1>
          <p className="lead lead--sm">
            Os discos que ganharam seu coração, os que estão na fila para a próxima audição e todos os que já passaram pelo seu diário.
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/explorar" className="btn btn--primary btn--lg">
            <Compass size={17} /> Adicionar discos
          </Link>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Seções da biblioteca">
        <button type="button" role="tab" aria-selected={tab === 'listened'} className={`tab${tab === 'listened' ? ' is-active' : ''}`} onClick={() => setTab('listened')}>
          <Repeat2 size={14} aria-hidden="true" /> Já ouvi <span>{listened.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'favorites'} className={`tab${tab === 'favorites' ? ' is-active' : ''}`} onClick={() => setTab('favorites')}>
          <Heart size={14} aria-hidden="true" /> Favoritos <span>{favorites.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'want'} className={`tab${tab === 'want' ? ' is-active' : ''}`} onClick={() => setTab('want')}>
          <Bookmark size={14} aria-hidden="true" /> Quero ouvir <span>{want.length}</span>
        </button>
      </div>

      {tab === 'favorites' && (
        <>
          <p className="result-count">{plural(favorites.length, 'álbum favorito', 'álbuns favoritos')}</p>
          {favorites.length === 0 ? (
            <EmptyState
              icon={Heart}
              title="Nenhum favorito ainda"
              description="Quando um disco virar parte de você, toque no coração na página dele. Ele aparece aqui e no seu perfil."
              action={
                <Link to="/explorar" className="btn btn--primary">
                  <Compass size={16} /> Explorar álbuns
                </Link>
              }
            />
          ) : (
            <div className="album-grid">
              {favorites.map((album) => (
                <AlbumCard key={album.id} album={album} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'want' && (
        <>
          <p className="result-count">{plural(want.length, 'álbum na fila', 'álbuns na fila')}</p>
          {want.length === 0 ? (
            <EmptyState
              icon={Bookmark}
              title="Sua fila de “quero ouvir” está vazia"
              description="Use o botão “Quero ouvir” nos álbuns que despertaram curiosidade mas ainda não tiveram sua vez."
              action={
                <Link to="/explorar" className="btn btn--primary">
                  <Compass size={16} /> Montar minha fila
                </Link>
              }
            />
          ) : (
            <div className="album-grid">
              {want.map((album) => (
                <AlbumCard key={album.id} album={album} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'listened' && (
        <>
          <p className="result-count">{plural(listened.length, 'álbum já ouvido', 'álbuns já ouvidos')}</p>
          {listened.length === 0 ? (
            <EmptyState
              icon={Repeat2}
              title="Você ainda não registrou nenhuma audição"
              description="Escolha um disco, ouça com calma e registre a data e a sua nota. Ele passa a fazer parte da sua estante."
              action={
                <Link to="/explorar" className="btn btn--primary">
                  <Compass size={16} /> Escolher o primeiro disco
                </Link>
              }
            />
          ) : (
            <div className="album-grid">
              {listened.map((album) => (
                <div key={album.id} className="listened-cell">
                  <AlbumCard album={album} />
                  <p className="listened-cell__note">
                    {plural(album.myListens ?? 1, 'audição', 'audições')} · última em {formatShortDate(album.lastListenedOn)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
