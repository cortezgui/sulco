import { Link } from 'react-router-dom';
import { Award, BarChart3, CalendarRange, Disc3, Flame, Star, Users } from 'lucide-react';
import type { Stats } from '../lib/types';
import { CoverArt } from './Cover';
import { Stars } from './Stars';
import { formatNumber, formatRating, plural, ratingDescriptor } from '../lib/format';

export function StatsView({ stats, compact = false }: { stats: Stats; compact?: boolean }) {
  const maxMonth = Math.max(1, ...stats.monthly.map((m) => m.count));
  const maxDecade = Math.max(1, ...stats.decades.map((d) => d.count));
  const maxGenre = Math.max(1, ...stats.topGenres.map((g) => g.count));
  const totalRating = Math.max(1, ...stats.ratingDistribution.map((r) => r.count));
  const { insights, totals } = stats;

  const monthSpan = stats.monthly.length > 0 ? `${stats.monthly[0].fullLabel} — ${stats.monthly[stats.monthly.length - 1].fullLabel}` : '';

  return (
    <div className={`stats-view${compact ? ' stats-view--compact' : ''}`}>
      <div className="metric-grid">
        <div className="metric-card">
          <span className="metric-card__icon"><Disc3 size={17} /></span>
          <span className="metric-card__label">Audições registradas</span>
          <strong className="metric-card__value">{formatNumber(totals.listens)}</strong>
          <span className="metric-card__hint">{plural(totals.uniqueAlbums, 'álbum único', 'álbuns únicos')}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__icon"><Star size={17} /></span>
          <span className="metric-card__label">Nota média</span>
          <strong className="metric-card__value">{formatRating(totals.avgRating)}</strong>
          <span className="metric-card__hint">{totals.avgRating != null ? `${ratingDescriptor(totals.avgRating)} · ${plural(totals.ratingsCount, 'nota', 'notas')}` : 'Nenhuma nota ainda'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__icon"><BarChart3 size={17} /></span>
          <span className="metric-card__label">Tempo de música</span>
          <strong className="metric-card__value">{totals.hours.toLocaleString('pt-BR')} h</strong>
          <span className="metric-card__hint">somando a duração dos álbuns ouvidos</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__icon"><Flame size={17} /></span>
          <span className="metric-card__label">Artistas e gêneros</span>
          <strong className="metric-card__value">{formatNumber(totals.uniqueArtists)}</strong>
          <span className="metric-card__hint">{plural(totals.uniqueArtists, 'artista', 'artistas')} · {plural(totals.uniqueGenres, 'gênero', 'gêneros')}</span>
        </div>
        {!compact && (
          <div className="metric-card">
            <span className="metric-card__icon"><Users size={17} /></span>
            <span className="metric-card__label">Sua rede</span>
            <strong className="metric-card__value">{formatNumber(totals.followersCount)}</strong>
            <span className="metric-card__hint">{plural(totals.followersCount, 'seguidor', 'seguidores')} · segue {formatNumber(totals.followingCount)}</span>
          </div>
        )}
      </div>

      {(insights.favoriteGenre || insights.favoriteArtist || insights.bestRatedAlbum) && (
        <div className="insight-grid">
          {insights.favoriteGenre && (
            <div className="insight-card">
              <span className="mono-label">GÊNERO MAIS OUVINDO</span>
              <strong>{insights.favoriteGenre.name}</strong>
              <span>{plural(insights.favoriteGenre.count, 'audição', 'audições')}</span>
              <Link to={`/explorar?genre=${insights.favoriteGenre.slug}`} className="text-link">Explorar gênero</Link>
            </div>
          )}
          {insights.favoriteArtist && (
            <div className="insight-card">
              <span className="mono-label">ARTISTA MAIS OUVINDO</span>
              <strong>{insights.favoriteArtist.name}</strong>
              <span>{plural(insights.favoriteArtist.count, 'audição', 'audições')}</span>
              <Link to={`/artista/${insights.favoriteArtist.slug}`} className="text-link">Ver artista</Link>
            </div>
          )}
          {insights.bestRatedAlbum && (
            <div className="insight-card insight-card--album">
              <CoverArt url={insights.bestRatedAlbum.album.coverUrl} alt="" className="insight-card__cover" />
              <div>
                <span className="mono-label">MELHOR AVALIADO POR VOCÊ</span>
                <strong>{insights.bestRatedAlbum.album.title}</strong>
                <span>{formatRating(insights.bestRatedAlbum.avgRating)} em {plural(insights.bestRatedAlbum.count, 'audição', 'audições')}</span>
                <Link to={`/album/${insights.bestRatedAlbum.album.slug}`} className="text-link">Abrir álbum</Link>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="stats-panels">
        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label"><CalendarRange size={13} aria-hidden="true" /> RITMO</p>
              <h2 className="panel__title panel__title--sm">Audições por mês</h2>
            </div>
            <span className="panel__meta">{monthSpan}</span>
          </header>
          <div className="bar-chart" role="img" aria-label="Gráfico de audições por mês">
            {stats.monthly.map((month) => (
              <div
                key={month.key}
                className="bar-chart__col"
                title={`${month.fullLabel}: ${plural(month.count, 'audição', 'audições')}${month.avgRating != null ? ` · média ${formatRating(month.avgRating)}` : ''}`}
              >
                <span className="bar-chart__value">{month.count > 0 ? month.count : ''}</span>
                <span className="bar-chart__track">
                  <span className="bar-chart__bar" style={{ height: `${(month.count / maxMonth) * 100}%` }} />
                </span>
                <span className="bar-chart__label">
                  {month.label.slice(0, 3)}
                  {month.shortYear ? <small>/{month.shortYear}</small> : null}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label"><Star size={13} aria-hidden="true" /> SUAS NOTAS</p>
              <h2 className="panel__title panel__title--sm">Distribuição de estrelas</h2>
            </div>
          </header>
          <div className="histogram">
            {[...stats.ratingDistribution].reverse().map((bucket) => (
              <div key={bucket.rating} className="histogram__row">
                <span className="histogram__label">{formatRating(bucket.rating)}</span>
                <span className="histogram__track">
                  <span className="histogram__bar" style={{ width: `${(bucket.count / totalRating) * 100}%` }} />
                </span>
                <span className="histogram__count">{bucket.count}</span>
              </div>
            ))}
          </div>
          <p className="panel__footnote">Contagem de audições por nota dada — não é a média do álbum, e sim o quanto você distribui suas próprias estrelas.</p>
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label"><Award size={13} aria-hidden="true" /> PREFERÊNCIAS</p>
              <h2 className="panel__title panel__title--sm">Gêneros mais presentes</h2>
            </div>
          </header>
          {stats.topGenres.length === 0 ? (
            <p className="muted">Registre audições para descobrir seus gêneros mais frequentes.</p>
          ) : (
            <div className="rank-list">
              {stats.topGenres.map((genre, index) => (
                <div key={genre.slug} className="rank-row">
                  <span className="rank-row__pos">{String(index + 1).padStart(2, '0')}</span>
                  <div className="rank-row__body">
                    <div className="rank-row__top">
                      <Link to={`/explorar?genre=${genre.slug}`} className="rank-row__name">{genre.name}</Link>
                      <span className="rank-row__meta">{plural(genre.count, 'audição', 'audições')}{genre.avgRating != null ? ` · média ${formatRating(genre.avgRating)}` : ''}</span>
                    </div>
                    <span className="rank-row__track"><span style={{ width: `${(genre.count / maxGenre) * 100}%` }} /></span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">DÉCADAS</p>
              <h2 className="panel__title panel__title--sm">De que época vem o seu som</h2>
            </div>
          </header>
          {stats.decades.length === 0 ? (
            <p className="muted">Sem dados suficientes por enquanto.</p>
          ) : (
            <div className="decade-list">
              {stats.decades.map((decade) => (
                <div key={decade.decade} className="decade-row">
                  <span className="decade-row__label">{decade.decade}</span>
                  <span className="decade-row__track"><span style={{ width: `${(decade.count / maxDecade) * 100}%` }} /></span>
                  <span className="decade-row__count">{decade.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {!compact && (stats.topArtists.length > 0 || stats.topAlbums.length > 0) && (
        <div className="stats-panels stats-panels--two">
          <section className="panel">
            <header className="panel__head">
              <div>
                <p className="mono-label">EM ROTAÇÃO</p>
                <h2 className="panel__title panel__title--sm">Artistas mais ouvidos</h2>
              </div>
            </header>
            <div className="rank-list">
              {stats.topArtists.map((artist, index) => (
                <div key={artist.slug} className="rank-row rank-row--plain">
                  <span className="rank-row__pos">{String(index + 1).padStart(2, '0')}</span>
                  <div className="rank-row__body">
                    <div className="rank-row__top">
                      <Link to={`/artista/${artist.slug}`} className="rank-row__name">{artist.name}</Link>
                      <span className="rank-row__meta">{plural(artist.count, 'audição', 'audições')}{artist.avgRating != null ? ` · média ${formatRating(artist.avgRating)}` : ''}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
          <section className="panel">
            <header className="panel__head">
              <div>
                <p className="mono-label">REPETIÇÕES</p>
                <h2 className="panel__title panel__title--sm">Álbuns mais ouvidos</h2>
              </div>
            </header>
            {stats.topAlbums.length === 0 ? (
              <p className="muted">Nenhuma audição registrada ainda.</p>
            ) : (
              <div className="top-album-list">
                {stats.topAlbums.map((item) => (
                  <Link key={item.album.id} to={`/album/${item.album.slug}`} className="top-album">
                    <CoverArt url={item.album.coverUrl} alt="" className="top-album__cover" />
                    <span className="top-album__meta">
                      <strong>{item.album.title}</strong>
                      <span>{item.album.artists.join(', ')}</span>
                      <Stars value={item.avgRating} size={12} />
                    </span>
                    <span className="top-album__count">
                      <strong>{item.count}×</strong>
                      <small>{item.count === 1 ? 'audição' : 'audições'}</small>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
