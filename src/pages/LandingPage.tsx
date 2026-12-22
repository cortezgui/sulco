import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Disc3, ListMusic, PlayCircle, Quote, Sparkles, Star, Users } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { Entry, LandingResponse } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AlbumCard } from '../components/AlbumCard';
import { EntryCard } from '../components/EntryCard';
import { ListCard } from '../components/ListCard';
import { UserCard } from '../components/UserCard';
import { CoverArt } from '../components/Cover';
import { Stars } from '../components/Stars';
import { formatNumber, formatRating, plural } from '../lib/format';

export function LandingPage() {
  const { user, demo, demoEnabled } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const landingQuery = useQuery({
    queryKey: ['landing', user?.id ?? 'guest'],
    queryFn: () => api<LandingResponse>('/landing'),
  });

  const demoMutation = useMutation({
    mutationFn: () => demo(),
    onSuccess: (logged) => {
      toast(`Você entrou como ${logged.displayName} (conta de demonstração).`, 'info');
      navigate('/feed');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const likeMutation = useMutation({
    mutationFn: (entryId: number) => api<{ liked: boolean; likeCount: number }>(`/entries/${entryId}/like`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['landing'] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const data = landingQuery.data;
  const spotlight = data?.editorialSpotlight?.[0] ?? data?.featured?.[0] ?? null;

  return (
    <div className="landing">
      {/* HERO */}
      <section className="hero">
        <div className="hero__copy">
          <p className="mono-label hero__eyebrow">
            <Sparkles size={13} aria-hidden="true" /> DIÁRIO MUSICAL · CATÁLOGO · COMUNIDADE
          </p>
          <h1 className="hero__title">
            Cada álbum deixa um <em>sulco</em>.
          </h1>
          <p className="lead">
            O Sulco é o lugar onde você anota o que ouviu, dá estrelas com honestidade, escreve resenhas e monta listas — enquanto descobre discos que valem a próxima audição.
          </p>
          <div className="hero__actions">
            {user ? (
              <>
                <Link to="/explorar" className="btn btn--primary btn--lg">
                  Descobrir um disco <ArrowRight size={17} />
                </Link>
                <Link to="/feed" className="ghost-btn btn--lg">
                  Ver meu feed
                </Link>
              </>
            ) : (
              <>
                <Link to="/criar-conta" className="btn btn--primary btn--lg">
                  Começar meu diário <ArrowRight size={17} />
                </Link>
                {demoEnabled && (
                  <button type="button" className="ghost-btn btn--lg" onClick={() => demoMutation.mutate()} disabled={demoMutation.isPending}>
                    <PlayCircle size={18} /> {demoMutation.isPending ? 'Abrindo…' : 'Entrar como demonstração'}
                  </button>
                )}
              </>
            )}
          </div>

          <dl className="hero__stats">
            <div>
              <dt>álbuns catalogados</dt>
              <dd>{formatNumber(data?.stats.albums ?? 0)}</dd>
            </div>
            <div>
              <dt>audições registradas</dt>
              <dd>{formatNumber(data?.stats.listens ?? 0)}</dd>
            </div>
            <div>
              <dt>resenhas escritas</dt>
              <dd>{formatNumber(data?.stats.reviews ?? 0)}</dd>
            </div>
            <div>
              <dt>ouvintes no Sulco</dt>
              <dd>{formatNumber(data?.stats.members ?? 0)}</dd>
            </div>
          </dl>
        </div>

        <div className="hero__art" aria-hidden={!spotlight}>
          <div className="hero__rings" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          {spotlight ? (
            <>
              <Link to={`/album/${spotlight.slug}`} className="hero__disc">
                <div className="hero__vinyl">
                  <span className="hero__vinyl-label">
                    <Disc3 size={18} />
                    <span>SULCO · 33⅓</span>
                  </span>
                </div>
                <div className="hero__cover">
                  <CoverArt url={spotlight.coverUrl} alt={`Capa de ${spotlight.title}`} eager />
                </div>
                <span className="hero__cover-caption">
                  <span className="mono-label">DESTAQUE DA CURADORIA</span>
                  <strong>{spotlight.title}</strong>
                  <span>
                    {spotlight.artists.join(', ')} · {spotlight.year ?? '—'}
                  </span>
                </span>
              </Link>

              <div className="hero__float hero__float--rating">
                <Stars value={spotlight.avgRating ?? 4.5} size={17} />
                <strong>{formatRating(spotlight.avgRating)}</strong>
                <span>{plural(spotlight.ratingsCount, 'nota', 'notas')}</span>
              </div>

              {data?.showcaseReviews?.[0] && (
                <Link to={`/album/${data.showcaseReviews[0].album?.slug ?? ''}`} className="hero__float hero__float--quote">
                  <Quote size={15} aria-hidden="true" />
                  <p>“{(data.showcaseReviews[0].review ?? '').slice(0, 112)}{(data.showcaseReviews[0].review ?? '').length > 112 ? '…' : ''}”</p>
                  <span>— {data.showcaseReviews[0].user?.displayName}</span>
                </Link>
              )}

              {data?.popularLists?.[0] && (
                <Link to={`/listas/${data.popularLists[0].id}`} className="hero__float hero__float--list">
                  <ListMusic size={15} aria-hidden="true" />
                  <span>
                    <strong>{data.popularLists[0].title}</strong>
                    <small>{plural(data.popularLists[0].albumCount, 'álbum', 'álbuns')} · {plural(data.popularLists[0].likesCount, 'curtida', 'curtidas')}</small>
                  </span>
                </Link>
              )}
            </>
          ) : (
            <div className="hero__skeleton" />
          )}
        </div>
      </section>

      {/* CURADORIA */}
      <section className="section">
        <header className="section__head">
          <div>
            <p className="mono-label">ESCOLHA DA CASA</p>
            <h2 className="display-md">
              Para começar com o <em>pé direito</em>
            </h2>
          </div>
          <Link to="/explorar?sort=rating" className="text-link">
            Ver catálogo completo <ArrowRight size={15} />
          </Link>
        </header>

        {data && data.editorialSpotlight.length > 0 ? (
          <div className="spotlight-grid">
            {data.editorialSpotlight.map((album, index) => (
              <article key={album.id} className={`spotlight-card spotlight-card--${index + 1}`}>
                <Link to={`/album/${album.slug}`} className="spotlight-card__cover">
                  <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} />
                </Link>
                <div className="spotlight-card__body">
                  <span className="spotlight-card__index">0{index + 1}</span>
                  <div>
                    <Link to={`/album/${album.slug}`} className="spotlight-card__title">
                      {album.title}
                    </Link>
                    <p className="spotlight-card__artist">
                      {album.mainArtists.length > 0 ? (
                        album.mainArtists.map((artist, i) => (
                          <span key={artist.id}>
                            {i > 0 && ', '}
                            <Link to={`/artista/${artist.slug}`}>{artist.name}</Link>
                          </span>
                        ))
                      ) : (
                        album.artists.join(', ')
                      )}
                      {album.year ? ` · ${album.year}` : ''}
                    </p>
                    {album.editorialNote && <p className="spotlight-card__note">{album.editorialNote}</p>}
                    <div className="spotlight-card__meta">
                      <span className="rating-pill">
                        <Star size={13} fill="currentColor" aria-hidden="true" />
                        {formatRating(album.avgRating)}
                      </span>
                      <span>{album.genres.slice(0, 2).map((g) => g.name).join(' · ')}</span>
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="skeleton-row">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton skeleton--card" />
            ))}
          </div>
        )}
      </section>

      {/* CATÁLOGO */}
      <section className="section">
        <header className="section__head">
          <div>
            <p className="mono-label">GIRANDO AGORA</p>
            <h2 className="display-md">
              Discos que a comunidade <em>não larga</em>
            </h2>
          </div>
          <Link to="/explorar" className="text-link">
            Explorar todos <ArrowRight size={15} />
          </Link>
        </header>
        {data ? (
          <div className="album-grid album-grid--landing">
            {data.featured.map((album, index) => (
              <AlbumCard key={album.id} album={album} rank={index + 1} />
            ))}
          </div>
        ) : (
          <div className="skeleton-grid">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton skeleton--card" />
            ))}
          </div>
        )}
        {data && data.genres.length > 0 && (
          <div className="genre-strip">
            <span className="mono-label">NAVEGUE POR GÊNERO</span>
            <div className="chip-row">
              {data.genres.slice(0, 12).map((genre) => (
                <Link key={genre.slug} to={`/explorar?genre=${genre.slug}`} className="chip chip--link">
                  {genre.name} <span>{genre.count}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* RESENHAS */}
      <section className="section">
        <header className="section__head">
          <div>
            <p className="mono-label">PALAVRA DE OUVINTE</p>
            <h2 className="display-md">
              Resenhas que merecem <em>play</em>
            </h2>
          </div>
        </header>
        {data ? (
          <div className="reviews-grid">
            {data.showcaseReviews.map((entry: Entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                showAlbum
                onLike={() => likeMutation.mutate(entry.id)}
                busy={likeMutation.isPending && likeMutation.variables === entry.id}
              />
            ))}
          </div>
        ) : (
          <div className="skeleton-row">
            {[1, 2].map((i) => (
              <div key={i} className="skeleton skeleton--card" />
            ))}
          </div>
        )}
      </section>

      {/* LISTAS */}
      <section className="section">
        <header className="section__head">
          <div>
            <p className="mono-label">COLEÇÕES DA COMUNIDADE</p>
            <h2 className="display-md">
              Listas para <em>perder a tarde</em>
            </h2>
          </div>
          <Link to="/listas" className="text-link">
            Ver todas as listas <ArrowRight size={15} />
          </Link>
        </header>
        {data && data.popularLists.length > 0 ? (
          <div className="list-grid">
            {data.popularLists.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </div>
        ) : (
          <div className="skeleton-row">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton skeleton--card" />
            ))}
          </div>
        )}
      </section>

      {/* PESSOAS */}
      <section className="section">
        <header className="section__head">
          <div>
            <p className="mono-label">
              <Users size={13} aria-hidden="true" /> GENTE DO SULCO
            </p>
            <h2 className="display-md">
              Ouça com <em>companhia</em>
            </h2>
          </div>
          <Link to="/comunidade" className="text-link">
            Conhecer a comunidade <ArrowRight size={15} />
          </Link>
        </header>
        {data ? (
          <div className="user-grid">
            {data.people.map((person) => (
              <UserCard key={person.id} user={person} showCovers />
            ))}
          </div>
        ) : (
          <div className="skeleton-row">
            {[1, 2, 3].map((i) => (
              <div key={i} className="skeleton skeleton--card" />
            ))}
          </div>
        )}
      </section>

      {/* CTA FINAL */}
      <section className="cta-band">
        <div>
          <p className="mono-label">PRONTO PARA O PRÓXIMO LADO A?</p>
          <h2 className="display-lg">
            Qual foi o último disco que <em>mexeu</em> com você?
          </h2>
        </div>
        <div className="cta-band__actions">
          {user ? (
            <Link to="/explorar" className="btn btn--primary btn--lg">
              Escolher o próximo álbum <ArrowRight size={17} />
            </Link>
          ) : (
            <>
              <Link to="/criar-conta" className="btn btn--primary btn--lg">
                Criar minha conta <ArrowRight size={17} />
              </Link>
              {demoEnabled && (
                <button type="button" className="ghost-btn btn--lg" onClick={() => demoMutation.mutate()} disabled={demoMutation.isPending}>
                  <PlayCircle size={18} /> Entrar como demonstração
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
