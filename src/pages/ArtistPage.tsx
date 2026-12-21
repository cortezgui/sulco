import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MicVocal, Star, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { ArtistResponse } from '../lib/types';
import { AlbumCard } from '../components/AlbumCard';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { formatNumber, formatRating, plural } from '../lib/format';

export function ArtistPage() {
  const { slug = '' } = useParams();
  const artistQuery = useQuery({
    queryKey: ['artist', slug],
    queryFn: () => api<ArtistResponse>(`/artists/${slug}`),
    enabled: Boolean(slug),
  });

  if (artistQuery.isLoading) return <FullPageLoader label="Procurando o artista no acervo…" />;
  if (artistQuery.isError || !artistQuery.data) {
    return (
      <EmptyState
        icon={MicVocal}
        title="Artista não encontrado no catálogo"
        description={errorMessage(artistQuery.error)}
        action={
          <Link to="/explorar" className="btn btn--primary">
            <ArrowLeft size={16} /> Explorar álbuns
          </Link>
        }
      />
    );
  }

  const { artist, albums, stats, related } = artistQuery.data;
  const years = albums.map((a) => a.year).filter((y): y is number => y != null);
  const span = years.length > 0 ? `${Math.min(...years)}${Math.max(...years) !== Math.min(...years) ? `–${Math.max(...years)}` : ''}` : '—';

  return (
    <div className="artist-page">
      <nav className="breadcrumb" aria-label="Você está em">
        <Link to="/explorar">
          <ArrowLeft size={14} /> Explorar
        </Link>
        <span aria-hidden="true">/</span>
        <span>Artista</span>
      </nav>

      <header className="artist-hero">
        <div>
          <p className="mono-label">
            <MicVocal size={13} aria-hidden="true" /> ARTISTA NO CATÁLOGO
          </p>
          <h1 className="display-xl">{artist.name}</h1>
          <p className="lead lead--sm">
            {plural(stats.albumCount, 'álbum catalogado', 'álbuns catalogados')} · {span} · {stats.genres.slice(0, 3).map((g) => g.name).join(', ') || 'gêneros não informados'}
          </p>
        </div>
        <dl className="artist-hero__stats">
          <div>
            <dt>
              <Star size={13} aria-hidden="true" /> Média no Sulco
            </dt>
            <dd>{formatRating(stats.avgRating)}</dd>
          </div>
          <div>
            <dt>Álbuns no catálogo</dt>
            <dd>{formatNumber(stats.albumCount)}</dd>
          </div>
          <div>
            <dt>Gêneros mais presentes</dt>
            <dd className="artist-hero__genres">{stats.genres.slice(0, 3).map((g) => g.name).join(' · ') || '—'}</dd>
          </div>
        </dl>
      </header>

      <section className="section section--tight">
        <header className="section__head">
          <div>
            <p className="mono-label">DISCOGRAFIA NO CATÁLOGO</p>
            <h2 className="display-md">
              Álbuns de <em>{artist.name}</em>
            </h2>
          </div>
        </header>
        <div className="album-grid">
          {albums.map((album) => (
            <AlbumCard key={album.id} album={album} />
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section className="section section--tight">
          <header className="section__head">
            <div>
              <p className="mono-label">
                <Users size={13} aria-hidden="true" /> CONEXÕES
              </p>
              <h2 className="display-md">
                Quem aparece <em>junto</em>
              </h2>
            </div>
          </header>
          <div className="chip-row">
            {related.map((item) => (
              <Link key={item.slug} to={`/artista/${item.slug}`} className="chip chip--link chip--lg">
                {item.name} <span>{plural(item.count, 'álbum', 'álbuns')}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
