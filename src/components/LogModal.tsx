import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Plus, Repeat2 } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AlbumSummary, Entry } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { todayIso } from '../lib/format';
import { Modal } from './Modal';
import { StarPicker } from './Stars';
import { CoverArt } from './Cover';

type AlbumLike = Pick<AlbumSummary, 'id' | 'title' | 'artists' | 'coverUrl' | 'slug'>;

interface LogModalProps {
  album: AlbumLike;
  entry?: Entry | null;
  allowNew?: boolean;
  onClose: () => void;
  onSaved?: (entry: Entry) => void;
}

const MAX_REVIEW = 6000;

export function LogModal({ album, entry = null, allowNew = false, onClose, onSaved }: LogModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const today = todayIso();

  const [mode, setMode] = useState<'edit' | 'create'>(entry ? 'edit' : 'create');
  const [listenedOn, setListenedOn] = useState(entry?.listenedOn ?? today);
  const [rating, setRating] = useState<number | null>(entry?.rating ?? null);
  const [review, setReview] = useState(entry?.review ?? '');
  const [relisten, setRelisten] = useState(entry?.listenedAgain ?? false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
  }, [mode]);

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        listenedOn,
        rating,
        review: review.trim() ? review.trim() : null,
        listenedAgain: relisten,
      };
      if (mode === 'edit' && entry) {
        const data = await api<{ entry: Entry }>(`/entries/${entry.id}`, { method: 'PATCH', body: payload });
        return data.entry;
      }
      const data = await api<{ entry: Entry }>(`/albums/${album.id}/entries`, { method: 'POST', body: payload });
      return data.entry;
    },
    onSuccess: async (saved) => {
      toast(mode === 'edit' ? 'Registro atualizado.' : 'Audição registrada no seu diário.');
      await queryClient.invalidateQueries();
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!listenedOn) return setError('Informe a data em que você ouviu o álbum.');
    if (listenedOn > today) return setError('A data da audição não pode estar no futuro.');
    if (rating == null && !review.trim()) return setError('Dê uma nota ou escreva uma resenha para registrar a audição.');
    if (review.length > MAX_REVIEW) return setError(`A resenha pode ter até ${MAX_REVIEW} caracteres.`);
    save.mutate();
  }

  function switchToCreate() {
    setMode('create');
    setListenedOn(today);
    setRating(null);
    setReview('');
    setRelisten(true);
  }

  return (
    <Modal
      title={mode === 'edit' ? 'Editar registro' : 'Registrar audição'}
      subtitle={mode === 'edit' ? 'Ajuste a data, a nota ou o texto da sua resenha.' : 'Anote quando você ouviu, dê suas estrelas e escreva o que ficou.'}
      onClose={onClose}
      size="md"
    >
      <form className="log-form" onSubmit={handleSubmit}>
        <div className="log-form__album">
          <CoverArt url={album.coverUrl} alt={`Capa de ${album.title}`} className="log-form__cover" />
          <div>
            <span className="mono-label">ÁLBUM</span>
            <strong>{album.title}</strong>
            <span className="muted">{album.artists.join(', ')}</span>
          </div>
        </div>

        <div className="field">
          <span className="field__label">
            <span>Sua nota</span>
            <span className="field__hint">meias-estrelas valem</span>
          </span>
          <StarPicker value={rating} onChange={setRating} disabled={save.isPending} />
        </div>

        <div className="log-form__row">
          <label className="field field--grow">
            <span className="field__label">
              <span>
                <CalendarDays size={14} aria-hidden="true" /> Quando você ouviu?
              </span>
            </span>
            <input
              type="date"
              className="input"
              value={listenedOn}
              max={today}
              onChange={(event) => setListenedOn(event.target.value)}
              disabled={save.isPending}
              required
            />
          </label>
          <label className="check-field log-form__relisten">
            <input type="checkbox" checked={relisten} onChange={(event) => setRelisten(event.target.checked)} disabled={save.isPending} />
            <span>
              <Repeat2 size={14} aria-hidden="true" /> Já tinha ouvido antes
            </span>
          </label>
        </div>

        <label className="field">
          <span className="field__label">
            <span>Resenha (opcional)</span>
            <span className="field__hint">
              {review.length}/{MAX_REVIEW}
            </span>
          </span>
          <textarea
            className="textarea"
            rows={5}
            placeholder="O que te marcou neste disco? Uma frase já basta."
            value={review}
            maxLength={MAX_REVIEW}
            onChange={(event) => setReview(event.target.value)}
            disabled={save.isPending}
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="log-form__actions">
          {mode === 'edit' && allowNew && (
            <button type="button" className="ghost-btn log-form__new" onClick={switchToCreate} disabled={save.isPending}>
              <Plus size={15} /> Registrar nova audição
            </button>
          )}
          <div className="log-form__buttons">
            <button type="button" className="ghost-btn" onClick={onClose} disabled={save.isPending}>
              Cancelar
            </button>
            <button type="submit" className="btn btn--primary" disabled={save.isPending}>
              {save.isPending ? 'Salvando…' : mode === 'edit' ? 'Salvar alterações' : 'Salvar no diário'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
