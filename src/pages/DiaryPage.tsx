import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpenCheck, Clock3, Compass, Disc3, MessageSquareText, MicVocal, Star, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { DiaryResponse, Entry } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { EntryCard } from '../components/EntryCard';
import { EmptyState } from '../components/EmptyState';
import { FullPageLoader } from '../components/FullPageLoader';
import { LogModal } from '../components/LogModal';
import { Modal } from '../components/Modal';
import { formatNumber, formatRating, plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

export function DiaryPage() {
  usePageTitle('Diário');
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [year, setYear] = useState<string>('all');
  const [editing, setEditing] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);

  const diaryQuery = useQuery({
    queryKey: ['me', 'diary', year],
    queryFn: () => api<DiaryResponse>(`/me/diary${year === 'all' ? '' : `?year=${year}`}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (entryId: number) => api(`/entries/${entryId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      toast('Registro removido do diário.', 'info');
      setDeleting(null);
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const likeMutation = useMutation({
    mutationFn: (entryId: number) => api<{ liked: boolean; likeCount: number }>(`/entries/${entryId}/like`, { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });

  const months = useMemo(() => {
    const entries = diaryQuery.data?.entries ?? [];
    const groups: { key: string; label: string; entries: Entry[] }[] = [];
    const formatter = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    for (const entry of entries) {
      const [y, m] = entry.listenedOn.split('-').map(Number);
      const key = `${y}-${String(m).padStart(2, '0')}`;
      const label = formatter.format(new Date(Date.UTC(y, m - 1, 1)));
      let group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = { key, label: label.charAt(0).toUpperCase() + label.slice(1), entries: [] };
        groups.push(group);
      }
      group.entries.push(entry);
    }
    return groups;
  }, [diaryQuery.data]);

  if (diaryQuery.isLoading) return <FullPageLoader label="Abrindo seu diário…" />;

  if (diaryQuery.isError || !diaryQuery.data) {
    return (
      <EmptyState
        icon={BookOpenCheck}
        title="Não foi possível abrir o seu diário"
        description={errorMessage(diaryQuery.error)}
        action={
          <button type="button" className="btn btn--primary" onClick={() => diaryQuery.refetch()}>
            Tentar novamente
          </button>
        }
      />
    );
  }

  const { entries, summary, years } = diaryQuery.data;

  return (
    <div className="diary-page">
      <header className="page-head">
        <div>
          <p className="mono-label">
            <BookOpenCheck size={13} aria-hidden="true" /> MEU DIÁRIO
          </p>
          <h1 className="display-xl">
            Cada audição, uma <em>página</em>.
          </h1>
          <p className="lead lead--sm">
            Tudo o que você registrou, em ordem — com data, nota e o que ficou de cada disco. Edite ou apague qualquer registro quando quiser.
          </p>
        </div>
        <div className="page-head__actions">
          <Link to="/explorar" className="btn btn--primary btn--lg">
            <Compass size={17} /> Registrar nova audição
          </Link>
        </div>
      </header>

      {years.length > 0 && (
        <div className="year-tabs" role="tablist" aria-label="Filtrar diário por ano">
          <button type="button" role="tab" aria-selected={year === 'all'} className={`chip chip--toggle${year === 'all' ? ' is-active' : ''}`} onClick={() => setYear('all')}>
            Todos os anos
          </button>
          {years.map((y) => (
            <button key={y} type="button" role="tab" aria-selected={year === y} className={`chip chip--toggle${year === y ? ' is-active' : ''}`} onClick={() => setYear(y)}>
              {y}
            </button>
          ))}
        </div>
      )}

      <div className="diary-summary">
        <div className="diary-summary__item">
          <span className="mono-label">AUDIÇÕES</span>
          <strong>{formatNumber(summary.listens)}</strong>
          <small>{plural(summary.uniqueAlbums, 'álbum único', 'álbuns únicos')}</small>
        </div>
        <div className="diary-summary__item">
          <span className="mono-label"><MessageSquareText size={12} aria-hidden="true" /> RESENHAS</span>
          <strong>{formatNumber(summary.reviews)}</strong>
          <small>textos escritos por você</small>
        </div>
        <div className="diary-summary__item">
          <span className="mono-label"><Star size={12} aria-hidden="true" /> MÉDIA DAS NOTAS</span>
          <strong>{formatRating(summary.avgRating)}</strong>
          <small>de 0,5 a 5 estrelas</small>
        </div>
        <div className="diary-summary__item">
          <span className="mono-label"><Clock3 size={12} aria-hidden="true" /> TEMPO DE MÚSICA</span>
          <strong>{summary.hours.toLocaleString('pt-BR')} h</strong>
          <small>duração dos álbuns ouvidos</small>
        </div>
        <div className="diary-summary__item">
          <span className="mono-label"><Disc3 size={12} aria-hidden="true" /> MAIS OUVIDOS</span>
          <strong className="diary-summary__text">{summary.topGenre ?? '—'}</strong>
          <small>{summary.topArtist ? `Artista: ${summary.topArtist}` : 'Sem dados ainda'}</small>
        </div>
      </div>

      {entries.length === 0 ? (
        <EmptyState
          icon={BookOpenCheck}
          title={year === 'all' ? 'Seu diário está em branco — por enquanto' : `Nenhum registro em ${year}`}
          description={
            year === 'all'
              ? 'Escolha um álbum no catálogo, ouça com atenção e registre a data, sua nota e algumas linhas sobre o que sentiu. Seu diário cresce a partir daí.'
              : 'Troque o filtro de ano ou registre uma audição com essa data para começar.'
          }
          action={
            <Link to="/explorar" className="btn btn--primary">
              <Compass size={16} /> Encontrar um álbum para ouvir
            </Link>
          }
        />
      ) : (
        <div className="diary-timeline">
          {months.map((month) => (
            <section key={month.key} className="diary-month" aria-labelledby={`mes-${month.key}`}>
              <header className="diary-month__head">
                <h2 id={`mes-${month.key}`}>{month.label}</h2>
                <span className="mono-label">{plural(month.entries.length, 'AUDIÇÃO', 'AUDIÇÕES')}</span>
              </header>
              <div className="entry-list">
                {month.entries.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    showAlbum
                    showUser={false}
                    onLike={() => likeMutation.mutate(entry.id)}
                    busy={likeMutation.isPending && likeMutation.variables === entry.id}
                    onEdit={() => setEditing(entry)}
                    onDelete={() => setDeleting(entry)}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {editing && editing.album && (
        <LogModal album={editing.album} entry={editing} allowNew={false} onClose={() => setEditing(null)} />
      )}

      {deleting && deleting.album && (
        <Modal
          title="Excluir registro do diário?"
          subtitle="Essa ação não pode ser desfeita."
          onClose={() => setDeleting(null)}
          size="sm"
        >
          <div className="confirm-dialog">
            <div className="confirm-dialog__album">
              {deleting.album.title} · {deleting.album.artists.join(', ')}
            </div>
            <p className="muted">
              A audição de {new Date(`${deleting.listenedOn}T12:00:00Z`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' })}
              {deleting.rating != null ? ` com nota ${formatRating(deleting.rating)}` : ''} será apagada, junto com a resenha e as curtidas recebidas. As estatísticas e a média do álbum serão recalculadas.
            </p>
            <div className="form-actions">
              <button type="button" className="ghost-btn" onClick={() => setDeleting(null)} disabled={deleteMutation.isPending}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => deleteMutation.mutate(deleting.id)}
                disabled={deleteMutation.isPending}
              >
                <Trash2 size={15} /> {deleteMutation.isPending ? 'Excluindo…' : 'Excluir registro'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
