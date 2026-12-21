import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Database, ExternalLink, FileText, ShieldCheck, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../lib/api';
import type { TransparencyResponse } from '../lib/types';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { formatFullDate, formatNumber, plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

const FIELD_LABELS: Record<string, string> = {
  release_date: 'Data de lançamento original',
  cover_url: 'Capa (URL no CDN)',
  label: 'Gravadora / selo',
  country: 'País de lançamento',
  spotify_url: 'URL verificada do Spotify',
  musicbrainz_release_id: 'ID de release no MusicBrainz',
  deezer_id: 'ID de álbum no Deezer',
  itunes_id: 'ID de coleção no iTunes',
  catalog_number: 'Número de catálogo',
};

export function TransparencyPage() {
  usePageTitle('Catálogo e fontes');
  const transparencyQuery = useQuery({
    queryKey: ['catalog', 'transparency'],
    queryFn: () => api<TransparencyResponse>('/catalog/transparency'),
  });

  if (transparencyQuery.isLoading) return <FullPageLoader label="Conferindo as fontes do catálogo…" />;

  if (transparencyQuery.isError || !transparencyQuery.data) {
    return (
      <EmptyState
        icon={Database}
        title="Não foi possível carregar a prestação de contas do catálogo"
        description={errorMessage(transparencyQuery.error)}
        action={
          <button type="button" className="btn btn--primary" onClick={() => transparencyQuery.refetch()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  const data = transparencyQuery.data;
  const duplicatesCount = data.duplicatePairs.length;

  return (
    <div className="transparency-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <ShieldCheck size={13} aria-hidden="true" /> TRANSPARÊNCIA DO CATÁLOGO
          </p>
          <h1 className="display-xl">
            De onde vem cada <em>dado</em>.
          </h1>
          <p className="lead lead--sm">
            O Sulco separa o catálogo externo — álbuns, faixas, capas, datas e selos — de tudo o que é gerado por quem usa a plataforma: audições, notas, resenhas, favoritos, listas e seguidores. Nada de opinião de usuário se mistura com metadado de catálogo.
          </p>
          <div className="button-row">
            <Link to="/explorar" className="btn btn--primary">
              Explorar o catálogo
            </Link>
            <a href="/api/catalog/transparency" target="_blank" rel="noopener noreferrer" className="ghost-btn">
              Ver JSON da API <ExternalLink size={14} />
            </a>
          </div>
        </div>
      </header>

      <div className="metric-grid metric-grid--five">
        <div className="metric-card">
          <span className="metric-card__label">Álbuns catalogados</span>
          <strong className="metric-card__value">{formatNumber(data.totalAlbums)}</strong>
          <span className="metric-card__hint">com fontes e data de consulta</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Faixas importadas</span>
          <strong className="metric-card__value">{formatNumber(data.totalTracks)}</strong>
          <span className="metric-card__hint">na ordem das edições catalogadas</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Pares duplicados</span>
          <strong className="metric-card__value">{duplicatesCount}</strong>
          <span className="metric-card__hint">checagem por IDs e título/artista/data</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Erros de validação</span>
          <strong className="metric-card__value">{data.validationErrors.length}</strong>
          <span className="metric-card__hint">tipos, URLs, datas, ordem das faixas</span>
        </div>
        <div className="metric-card">
          <span className="metric-card__label">Última verificação</span>
          <strong className="metric-card__value metric-card__value--sm">{data.importVerifiedAt ? formatFullDate(data.importVerifiedAt) : '—'}</strong>
          <span className="metric-card__hint">relatório gerado em {data.generatedAt ? formatFullDate(data.generatedAt) : '—'}</span>
        </div>
      </div>

      <section className="panel">
        <header className="panel__head">
          <div>
            <p className="mono-label">COBERTURA POR CAMPO</p>
            <h2 className="panel__title">O que está preenchido — e o que ficou nulo</h2>
          </div>
        </header>
        <p className="panel__intro">
          Campos sem confirmação em fonte autorizada ficam <code>null</code> (“não disponível”), nunca preenchidos por chute. A tabela mostra quantos álbuns têm cada campo e quais slugs ficaram sem ele.
        </p>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Campo</th>
                <th>Cobertura</th>
                <th>Álbuns sem o campo</th>
              </tr>
            </thead>
            <tbody>
              {data.coverage.map((row) => {
                const percent = data.totalAlbums > 0 ? Math.round((row.present / data.totalAlbums) * 100) : 0;
                return (
                  <tr key={row.field}>
                    <th scope="row">
                      <span>{FIELD_LABELS[row.field] ?? row.field}</span>
                      <code>{row.field}</code>
                    </th>
                    <td>
                      <div className="coverage-cell">
                        <span className="coverage-cell__bar">
                          <span style={{ width: `${percent}%` }} />
                        </span>
                        <span className="coverage-cell__value">
                          {row.present}/{data.totalAlbums} <small>({percent}%)</small>
                        </span>
                      </div>
                    </td>
                    <td>
                      {row.missing.length === 0 ? (
                        <span className="status status--ok">
                          <CheckCircle2 size={14} /> completo
                        </span>
                      ) : (
                        <span className="missing-list">
                          {row.missing.map((slug) => (
                            <Link key={slug} to={`/album/${slug}`} className="slug-chip">
                              {slug}
                            </Link>
                          ))}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="check-list">
          <li>
            {data.missingTracklists.length === 0 ? (
              <>
                <CheckCircle2 size={16} className="ok" /> Todas as tracklists têm a mesma contagem de faixas declarada em <code>track_count</code>.
              </>
            ) : (
              <>
                <AlertTriangle size={16} className="warn" /> {data.missingTracklists.length} álbum(ns) com contagem de faixas divergente:{' '}
                {data.missingTracklists.join(', ')}.
              </>
            )}
          </li>
          <li>
            {data.albumsWithoutGenre === 0 ? (
              <>
                <CheckCircle2 size={16} className="ok" /> Todos os álbuns têm ao menos um gênero com fonte registrada.
              </>
            ) : (
              <>
                <AlertTriangle size={16} className="warn" /> {data.albumsWithoutGenre} álbum(ns) sem gênero confirmado.
              </>
            )}
          </li>
        </ul>
      </section>

      <div className="transparency-grid">
        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">DUPLICATAS E CONFLITOS</p>
              <h2 className="panel__title panel__title--sm">Checagem de identidade</h2>
            </div>
          </header>
          {duplicatesCount === 0 ? (
            <p className="status-line status-line--ok">
              <CheckCircle2 size={17} /> Nenhum par duplicado encontrado entre os {data.totalAlbums} álbuns — nem por ID externo (Deezer, iTunes, MusicBrainz), nem por título + artista + data normalizados.
            </p>
          ) : (
            <ul className="flag-list">
              {data.duplicatePairs.map((pair, index) => (
                <li key={index}>
                  <AlertTriangle size={15} /> <strong>{pair.a}</strong> e <strong>{pair.b}</strong>: {pair.reasons.join('; ')}
                </li>
              ))}
            </ul>
          )}
          {data.validationErrors.length > 0 && (
            <>
              <h3 className="mini-title">Erros de validação</h3>
              <ul className="flag-list">
                {data.validationErrors.map((item, index) => (
                  <li key={index}>
                    <XCircle size={15} /> <strong>{item.slug}</strong>: {item.message}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="panel__footnote">
            Conflitos de edição (por exemplo, faixas bônus em relançamentos ou datas de remaster diferentes da data original) são resolvidos e documentados álbum por álbum na seção “Fontes consultadas, conflitos e lacunas” de cada página.
          </p>
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">FONTES AUTORIZADAS</p>
              <h2 className="panel__title panel__title--sm">De onde os dados são coletados</h2>
            </div>
          </header>
          <ul className="source-cards">
            {data.sources.map((source) => (
              <li key={source.name}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  <strong>{source.name}</strong> <ExternalLink size={13} />
                </a>
                <p>{source.purpose}</p>
              </li>
            ))}
          </ul>
          <h3 className="mini-title">Ordem de precedência na sincronização</h3>
          <ol className="precedence-list">
            <li><strong>Revisão manual / curadoria</strong> — campos em <code>manual_fields</code> nunca são sobrescritos automaticamente.</li>
            <li><strong>MusicBrainz</strong> — release group e release original: data, país, selo, gêneros/tags e MBIDs.</li>
            <li><strong>Deezer e iTunes</strong> — capa, tracklist da edição digital, duração, gênero e checagem cruzada de contagem de faixas.</li>
            <li><strong>Nulos nunca sobrescrevem</strong> — valor ausente ou vazio em uma fonte não apaga um dado já confirmado.</li>
          </ol>
        </section>
      </div>

      <div className="transparency-grid">
        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">LIMITAÇÕES CONHECIDAS</p>
              <h2 className="panel__title panel__title--sm">O que este catálogo não promete</h2>
            </div>
          </header>
          <ul className="limitation-list">
            {data.knownLimitations.map((item, index) => (
              <li key={index}>
                <AlertTriangle size={15} /> <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <header className="panel__head">
            <div>
              <p className="mono-label">METODOLOGIA E ARQUIVOS</p>
              <h2 className="panel__title panel__title--sm">Como o catálogo é mantido</h2>
            </div>
          </header>
          <ol className="method-list">
            {data.methodology.map((step, index) => (
              <li key={index}>{step.replace(/^\d+\.\s*/, '')}</li>
            ))}
          </ol>
          <h3 className="mini-title">
            <FileText size={14} aria-hidden="true" /> Arquivos versionados no projeto
          </h3>
          <ul className="file-list">
            {data.dataFiles.map((file) => (
              <li key={file}><code>{file}</code></li>
            ))}
          </ul>
          <p className="panel__footnote">
            {plural(data.totalAlbums, 'álbum', 'álbuns')} revisados em {data.importVerifiedAt ? formatFullDate(data.importVerifiedAt) : 'data registrada no relatório'}. A sincronização é feita por <code>npm run catalog:sync</code>, usando apenas APIs públicas e autorizadas, com pausas entre chamadas e sem scraping de páginas protegidas.
          </p>
        </section>
      </div>
    </div>
  );
}
