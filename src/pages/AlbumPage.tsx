import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CalendarDays,
  Clock3,
  Disc3,
  ExternalLink,
  Heart,
  ListPlus,
  MessageSquareText,
  Music2,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AlbumDetail, Entry } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AlbumCard } from '../components/AlbumCard';
import { CoverArt } from '../components/Cover';
import { EmptyState } from '../components/EmptyState';
import { EntryCard } from '../components/EntryCard';
import { LogModal } from '../components/LogModal';
import { SaveToListModal } from '../components/SaveToListModal';
import { Stars } from '../components/Stars';
import { FullPageLoader } from '../components/FullPageLoader';
import {
  clampText,
  countryName,
  formatDuration,
  formatFullDate,
  formatNumber,
  formatRating,
  formatShortDate,
  formatTrackDuration,
  plural,
  ratingDescriptor,
} from '../lib/format';

export function AlbumPage() {
  const { slug = '' } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [logModal, setLogModal] = useState<{ entry: Entry | null; allowNew: boolean } | null>(null);
  const [saveListOpen, setSaveListOpen] = useState(false);

  const albumKey = ['album', slug, user?.id ?? 'guest'];
  const albumQuery = useQuery({
    queryKey: albumKey,
    queryFn: () => api<{ album: AlbumDetail }>(`/albums/${slug}`),
    enabled: Boolean(slug),
  });

  const album = albumQuery.data?.album;

  const favoriteMutation = useMutation({
    mutationFn: (id: number) => api<{ active: boolean }>(`/albums/${id}/favorite`, { method: 'POST' }),
    onSuccess: async (data) => {
      toast(data.active ? 'Álbum adicionado aos seus favoritos.' : 'Álbum removido dos favoritos.', 'info');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const wantMutation = useMutation({
    mutationFn: (id: number) => api<{ active: boolean }>(`/albums/${id}/want`, { method: 'POST' }),
    onSuccess: async (data) => {
      toast(data.active ? '“Quero ouvir” adicionado à sua biblioteca.' : 'Álbum removido de “Quero ouvir”.', 'info');
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const likeMutation = useMutation({
    mutationFn: (entryId: number) => api<{ liked: boolean; likeCount: number }>(`/entries/${entryId}/like`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['album', slug] });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  function requireLogin(message: string): boolean {
    if (user) return true;
    toast(message, 'info');
    navigate('/entrar', { state: { from: location.pathname } });
    return false;
  }

  if (albumQuery.isLoading) return <FullPageLoader label="Tirando o disco da capa…" />;

  if (albumQuery.isError || !album) {
    return (
      <EmptyState
        icon={Disc3}
        title="Álbum não encontrado"
        description={albumErrorText(albumQuery.error)}
        action={
          <Link to="/explorar" className="btn btn--primary">
            <ArrowLeft size={16} /> Voltar para o catálogo
          </Link>
        }
      />
    );
  }

  const state = album.userState;
  const latestEntry = album.latestEntry;
  const details = album.details;
  const maxDistribution = Math.max(1, ...album.ratingDistribution.map((b) => b.count));

  function openLog() {
    if (!requireLogin('Entre na sua conta para registrar uma audição.')) return;
    setLogModal({ entry: latestEntry, allowNew: Boolean(latestEntry) });
  }

  return (
    <div className="album-page">
      <nav className="breadcrumb" aria-label="Você está em">
        <Link to="/explorar">
          <ArrowLeft size={14} /> Explorar
        </Link>
        <span aria-hidden="true">/</span>
        <span>{album.genres[0]?.name ?? 'Álbum'}</span>
      </nav>

      <section className="album-hero">
        <div className="album-hero__art">
          <span className="album-hero__vinyl" aria-hidden="true">
            <span className="album-hero__vinyl-label" />
          </span>
          <div className="album-hero__cover">
            <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} eager />
          </div>
        </div>

        <div className="album-hero__info">
          <p className="mono-label album-hero__eyebrow">
            {details.recordType ?? 'Álbum'} {album.year ? `· ${album.year}` : ''} {album.label ? `· ${album.label}` : ''}
            {album.editorialPick && (
              <span className="badge badge--pick">
                <Sparkles size={11} /> Curadoria Sulco
              </span>
            )}
          </p>
          <h1 className="album-hero__title">{album.title}</h1>
          {album.originalTitle && album.originalTitle !== album.title && <p className="album-hero__alt-title">Título original: {album.originalTitle}</p>}

          <p className="album-hero__artists">
            {album.mainArtists.length > 0
              ? album.mainArtists.map((artist, index) => (
                  <span key={artist.id}>
                    {index > 0 && <span className="album-hero__sep">, </span>}
                    <Link to={`/artista/${artist.slug}`}>{artist.name}</Link>
                  </span>
                ))
              : album.artists.join(', ')}
            {album.featuredArtists.length > 0 && <span className="album-hero__feat"> com {album.featuredArtists.join(', ')}</span>}
          </p>

          <div className="album-hero__rating">
            <span className="rating-big">{formatRating(album.avgRating)}</span>
            <div>
              <Stars value={album.avgRating} size={20} />
              <p className="album-hero__rating-meta">
                {album.avgRating != null ? (
                  <>
                    <strong>{ratingDescriptor(album.avgRating)}</strong> · {plural(album.ratingsCount, 'nota', 'notas')} de {plural(album.listensCount, 'audição', 'audições')} ·{' '}
                    {plural(album.reviewsCount, 'resenha', 'resenhas')}
                  </>
                ) : (
                  'Ainda sem notas da comunidade — seja a primeira pessoa a avaliar.'
                )}
              </p>
            </div>
          </div>

          {album.editorialNote && (
            <blockquote className="album-hero__note">
              <p>{album.editorialNote}</p>
              <footer>
                <span className="mono-label">POR QUE OUVIR · CURADORIA SULCO</span>
              </footer>
            </blockquote>
          )}

          {album.genres.length > 0 && (
            <div className="chip-row album-hero__genres">
              {album.genres.map((genre) => (
                <Link key={genre.slug} to={`/explorar?genre=${genre.slug}`} className="chip chip--link">
                  {genre.name}
                </Link>
              ))}
            </div>
          )}

          <div className="album-hero__actions">
            <button type="button" className="btn btn--primary btn--lg" onClick={openLog}>
              {latestEntry ? <Pencil size={17} /> : <Plus size={17} />}
              {latestEntry ? 'Editar minha audição' : 'Registrar audição'}
            </button>
            {latestEntry && (
              <button
                type="button"
                className="ghost-btn btn--lg"
                onClick={() => {
                  if (!requireLogin('Entre na sua conta para registrar uma audição.')) return;
                  setLogModal({ entry: null, allowNew: false });
                }}
              >
                <Plus size={16} /> Nova audição
              </button>
            )}
            <button
              type="button"
              className={`toggle-btn${state?.favorite ? ' is-active' : ''}`}
              aria-pressed={Boolean(state?.favorite)}
              title={state?.favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
              onClick={() => {
                if (!requireLogin('Entre na sua conta para salvar favoritos.')) return;
                favoriteMutation.mutate(album.id);
              }}
              disabled={favoriteMutation.isPending}
            >
              <Heart size={17} fill={state?.favorite ? 'currentColor' : 'none'} />
              <span>{state?.favorite ? 'Favorito' : 'Favoritar'}</span>
            </button>
            <button
              type="button"
              className={`toggle-btn${state?.want ? ' is-active' : ''}`}
              aria-pressed={Boolean(state?.want)}
              title={state?.want ? 'Remover de quero ouvir' : 'Quero ouvir'}
              onClick={() => {
                if (!requireLogin('Entre na sua conta para montar sua biblioteca.')) return;
                wantMutation.mutate(album.id);
              }}
              disabled={wantMutation.isPending}
            >
              {state?.want ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
              <span>{state?.want ? 'Quero ouvir ✓' : 'Quero ouvir'}</span>
            </button>
            <button
              type="button"
              className="toggle-btn"
              onClick={() => {
                if (!requireLogin('Entre na sua conta para salvar álbuns em listas.')) return;
                setSaveListOpen(true);
              }}
            >
              <ListPlus size={17} />
              <span>Salvar em lista</span>
            </button>
          </div>
          {state && state.listensCount > 0 && (
            <p className="album-hero__you">
              <strong>Sua relação com este disco:</strong>{' '}
              {plural(state.listensCount, 'audição registrada', 'audições registradas')}
              {state.myRating != null ? ` · sua nota mais recente: ${formatRating(state.myRating)}` : ''}
              {state.firstListenedOn ? ` · primeira vez em ${formatShortDate(state.firstListenedOn)}` : ''}
            </p>
          )}

          <div className="album-hero__listen">
            <span className="mono-label">OUÇA / VERIFIQUE</span>
            <div className="listen-links">
              {details.links.deezer && (
                <a href={details.links.deezer} target="_blank" rel="noopener noreferrer">
                  Deezer <ExternalLink size={13} />
                </a>
              )}
              {details.links.itunes && (
                <a href={details.links.itunes} target="_blank" rel="noopener noreferrer">
                  Apple Music <ExternalLink size={13} />
                </a>
              )}
              {details.links.musicbrainz && (
                <a href={details.links.musicbrainz} target="_blank" rel="noopener noreferrer">
                  MusicBrainz <ExternalLink size={13} />
                </a>
              )}
              {details.links.spotify ? (
                <a href={details.links.spotify} target="_blank" rel="noopener noreferrer">
                  Spotify <ExternalLink size={13} />
                </a>
              ) : (
                <a href={details.links.spotifySearch} target="_blank" rel="noopener noreferrer" title="Não há link de álbum verificado por fonte autorizada; abre a busca do Spotify.">
                  Buscar no Spotify <ExternalLink size={13} />
                </a>
              )}
            </div>
            {!details.links.spotify && (
              <p className="album-hero__listen-note">
                O briefing trouxe apenas a página inicial do Spotify e não havia credenciais da API; por isso não exibimos um link direto de álbum sem verificação.
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="album-layout">
        <div className="album-layout__main">
          {/* TRACKLIST */}
          <section className="panel" aria-labelledby="faixas-titulo">
            <header className="panel__head">
              <div>
                <p className="mono-label">LADO A · LADO B</p>
                <h2 id="faixas-titulo" className="panel__title">
                  Faixas
                </h2>
              </div>
              <p className="panel__meta">
                {plural(album.trackCount ?? album.tracks.length, 'faixa', 'faixas')}
                {album.totalDurationMs ? (
                  <>
                    {' '}
                    · <Clock3 size={13} aria-hidden="true" /> {formatDuration(album.totalDurationMs)}
                  </>
                ) : null}
              </p>
            </header>
            {album.tracks.length > 0 ? (
              <ol className="tracklist">
                {album.tracks.map((track, index) => {
                  const guests = track.artists.filter((name) => !album.artists.includes(name));
                  const isLongSide = album.tracks.length > 12 && index === Math.ceil(album.tracks.length / 2);
                  return (
                    <li key={track.id}>
                      {isLongSide && (
                        <div className="tracklist__divider" aria-hidden="true">
                          <span>vire o disco</span>
                        </div>
                      )}
                      <div className="tracklist__row">
                        <span className="tracklist__num">{String(track.position).padStart(2, '0')}</span>
                        <span className="tracklist__title">
                          <span>{track.title}</span>
                          {guests.length > 0 && <small>com {guests.join(', ')}</small>}
                        </span>
                        <span className="tracklist__dur">{formatTrackDuration(track.durationMs)}</span>
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="muted">Tracklist não disponível para esta edição.</p>
            )}
            {details.dataQuality.edition_note && <p className="panel__footnote">{details.dataQuality.edition_note}</p>}
          </section>

          {/* RESENHAS */}
          <section className="panel" aria-labelledby="resenhas-titulo">
            <header className="panel__head">
              <div>
                <p className="mono-label">O QUE A COMUNIDADE ACHOU</p>
                <h2 id="resenhas-titulo" className="panel__title">
                  Resenhas <span className="panel__count">{album.reviews.length}</span>
                </h2>
              </div>
              <button type="button" className="ghost-btn ghost-btn--sm" onClick={openLog}>
                <MessageSquareText size={15} /> Escrever resenha
              </button>
            </header>
            {album.reviews.length === 0 ? (
              <EmptyState
                compact
                icon={MessageSquareText}
                title="Ninguém escreveu sobre este disco ainda"
                description="Seja a primeira pessoa a contar o que este álbum deixou em você."
                action={
                  <button type="button" className="btn btn--primary btn--sm" onClick={openLog}>
                    Escrever a primeira resenha
                  </button>
                }
              />
            ) : (
              <div className="entry-list">
                {album.reviews.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={{ ...entry, album }}
                    showAlbum={false}
                    onLike={() => {
                      if (!requireLogin('Entre na sua conta para curtir resenhas.')) return;
                      likeMutation.mutate(entry.id);
                    }}
                    busy={likeMutation.isPending && likeMutation.variables === entry.id}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="album-layout__side">
          {/* SUA AUDIÇÃO */}
          <section className="panel panel--tinted">
            <header className="panel__head">
              <div>
                <p className="mono-label">SEU REGISTRO</p>
                <h2 className="panel__title panel__title--sm">Sua audição</h2>
              </div>
            </header>
            {!user ? (
              <>
                <p className="muted">Entre para dar suas estrelas, anotar a data e escrever resenhas.</p>
                <Link to="/entrar" state={{ from: location.pathname }} className="btn btn--primary btn--block">
                  Entrar para registrar
                </Link>
              </>
            ) : latestEntry ? (
              <div className="my-entry">
                <div className="my-entry__top">
                  <div>
                    <Stars value={latestEntry.rating} size={19} />
                    <p className="my-entry__date">
                      <CalendarDays size={13} aria-hidden="true" /> Ouvido em {formatFullDate(latestEntry.listenedOn)}
                      {latestEntry.listenedAgain ? ' · reouvindo' : ''}
                    </p>
                  </div>
                  <span className="my-entry__score">{formatRating(latestEntry.rating)}</span>
                </div>
                {latestEntry.review && (
                  <p className="my-entry__review">
                    {latestEntry.review.length > 420 ? `${latestEntry.review.slice(0, 420).trimEnd()}…` : latestEntry.review}
                  </p>
                )}
                <div className="button-row">
                  <button type="button" className="btn btn--primary btn--sm" onClick={() => setLogModal({ entry: latestEntry, allowNew: true })}>
                    <Pencil size={14} /> Editar
                  </button>
                  <button type="button" className="ghost-btn ghost-btn--sm" onClick={() => setLogModal({ entry: null, allowNew: false })}>
                    <Plus size={14} /> Nova audição
                  </button>
                </div>
                {state && state.listensCount > 1 && <p className="my-entry__more">Você já registrou {state.listensCount} audições deste álbum.</p>}
              </div>
            ) : (
              <>
                <p className="muted">Você ainda não registrou este álbum. Dê uma nota, escreva o que achou ou apenas guarde a data.</p>
                <button type="button" className="btn btn--primary btn--block" onClick={() => setLogModal({ entry: null, allowNew: false })}>
                  <Plus size={16} /> Registrar audição
                </button>
              </>
            )}
          </section>

          {/* DISTRIBUIÇÃO */}
          <section className="panel">
            <header className="panel__head">
              <div>
                <p className="mono-label">NOTAS DA COMUNIDADE</p>
                <h2 className="panel__title panel__title--sm">Como o disco soa</h2>
              </div>
            </header>
            {album.ratingsCount === 0 ? (
              <p className="muted">Ainda não há notas suficientes para montar a distribuição.</p>
            ) : (
              <div className="histogram">
                {[...album.ratingDistribution].reverse().map((bucket) => (
                  <div key={bucket.rating} className="histogram__row">
                    <span className="histogram__label">{formatRating(bucket.rating)}</span>
                    <span className="histogram__track">
                      <span className="histogram__bar" style={{ width: `${(bucket.count / maxDistribution) * 100}%` }} />
                    </span>
                    <span className="histogram__count">{bucket.count}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* FICHA TÉCNICA */}
          <section className="panel">
            <header className="panel__head">
              <div>
                <p className="mono-label">
                  <ShieldCheck size={13} aria-hidden="true" /> RASTREABILIDADE
                </p>
                <h2 className="panel__title panel__title--sm">Ficha técnica e fontes</h2>
              </div>
            </header>
            <dl className="meta-list">
              <div>
                <dt>Lançamento original</dt>
                <dd>{album.releaseDate ? formatFullDate(album.releaseDate) : 'Não disponível'}</dd>
              </div>
              <div>
                <dt>Edição catalogada</dt>
                <dd>
                  {details.editionTitle ?? album.title}
                  {details.editionReleaseDate ? ` (${formatShortDate(details.editionReleaseDate)})` : ''}
                </dd>
              </div>
              <div>
                <dt>Gravadora / selo</dt>
                <dd>{album.label ?? 'Não disponível'}</dd>
              </div>
              <div>
                <dt>País</dt>
                <dd>{album.country ? `${countryName(album.country)} (${album.country})` : 'Não disponível'}</dd>
              </div>
              <div>
                <dt>Duração total</dt>
                <dd>{formatDuration(album.totalDurationMs)}</dd>
              </div>
              {details.catalogNumber && (
                <div>
                  <dt>Número de catálogo</dt>
                  <dd>{details.catalogNumber}</dd>
                </div>
              )}
              <div>
                <dt>Dados verificados em</dt>
                <dd>{album.verifiedAt ? formatFullDate(album.verifiedAt) : 'Não informado'}</dd>
              </div>
            </dl>

            <div className="source-ids">
              {details.externalIds.deezer && (
                <span>
                  <span className="mono-label">DEEZER</span> {details.externalIds.deezer}
                </span>
              )}
              {details.externalIds.itunes && (
                <span>
                  <span className="mono-label">ITUNES</span> {details.externalIds.itunes}
                </span>
              )}
              {details.externalIds.musicbrainz && (
                <span title={details.externalIds.musicbrainz}>
                  <span className="mono-label">MUSICBRAINZ</span> {details.externalIds.musicbrainz.slice(0, 8)}…
                </span>
              )}
              <span>
                <span className="mono-label">SPOTIFY</span> não verificado
              </span>
            </div>

            <details className="quality-details">
              <summary>Fontes consultadas, conflitos e lacunas</summary>
              <ul className="source-list">
                {details.sources.map((url) => (
                  <li key={url}>
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      {clampText(url.replace(/^https?:\/\//, ''), 58)} <ExternalLink size={12} />
                    </a>
                  </li>
                ))}
              </ul>
              {details.dataQuality.conflicts && details.dataQuality.conflicts.length > 0 && (
                <div className="quality-block">
                  <h3>Conflitos entre fontes e como foram resolvidos</h3>
                  <ul>
                    {details.dataQuality.conflicts.map((conflict, index) => (
                      <li key={index}>
                        <strong>{conflict.field}:</strong> {conflict.resolution}
                        <span className="quality-block__values">
                          {conflict.values.map((v) => `${v.source}: ${v.value ?? 'não disponível'}`).join(' · ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {details.dataQuality.missing_fields && details.dataQuality.missing_fields.length > 0 && (
                <div className="quality-block">
                  <h3>Campos não confirmados</h3>
                  <ul>
                    {details.dataQuality.missing_fields.map((item, index) => (
                      <li key={index}>
                        <strong>{item.field}:</strong> {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </details>
          </section>

          {/* SIMILARES */}
          {album.similar.length > 0 && (
            <section className="panel">
              <header className="panel__head">
                <div>
                  <p className="mono-label">MESMA FREQUÊNCIA</p>
                  <h2 className="panel__title panel__title--sm">Se você gostou, ouça</h2>
                </div>
              </header>
              <div className="similar-list">
                {album.similar.map((similar) => (
                  <Link key={similar.id} to={`/album/${similar.slug}`} className="similar-item">
                    <CoverArt url={similar.coverUrl} alt="" className="similar-item__cover" />
                    <span className="similar-item__meta">
                      <strong>{similar.title}</strong>
                      <span>
                        {similar.artists.join(', ')} · {similar.year ?? '—'}
                      </span>
                      <Stars value={similar.avgRating} size={12} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      <div className="cta-band cta-band--compact">
        <div>
          <p className="mono-label">
            <Music2 size={13} aria-hidden="true" /> CONTINUE GIRANDO
          </p>
          <h2 className="display-md">
            Outros discos para a <em>fila</em>
          </h2>
          <p className="muted">Filtre por gênero, década ou reputação e monte a próxima sequência de audições.</p>
        </div>
        <div className="cta-band__actions">
          <Link to="/explorar" className="btn btn--primary">
            Explorar catálogo <ArrowLeft size={15} style={{ transform: 'rotate(180deg)' }} />
          </Link>
        </div>
      </div>

      {logModal && (
        <LogModal
          album={album}
          entry={logModal.entry}
          allowNew={logModal.allowNew}
          onClose={() => setLogModal(null)}
        />
      )}
      {saveListOpen && <SaveToListModal albumId={album.id} albumTitle={album.title} onClose={() => setSaveListOpen(false)} />}
    </div>
  );
}

function albumErrorText(error: unknown): string {
  const message = errorMessage(error);
  if (message.toLowerCase().includes('não encontrado')) return 'Este álbum não está no catálogo do Sulco. Ele pode ter sido removido ou o endereço está incorreto.';
  return message;
}

export default AlbumPage;
