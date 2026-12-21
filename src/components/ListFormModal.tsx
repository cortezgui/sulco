import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../lib/api';
import type { ListSummary } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { Modal } from './Modal';

interface ListFormModalProps {
  list?: ListSummary | null;
  onClose: () => void;
  onSaved?: (list: ListSummary) => void;
}

export function ListFormModal({ list = null, onClose, onSaved }: ListFormModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const editing = Boolean(list);

  const [title, setTitle] = useState(list?.title ?? '');
  const [description, setDescription] = useState(list?.description ?? '');
  const [isRanked, setIsRanked] = useState(list?.isRanked ?? false);
  const [isPublic, setIsPublic] = useState(list?.isPublic ?? true);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: async () => {
      const payload = { title: title.trim(), description: description.trim(), isRanked, isPublic };
      if (editing && list) {
        const data = await api<{ list: ListSummary }>(`/lists/${list.id}`, { method: 'PATCH', body: payload });
        return data.list;
      }
      const data = await api<{ list: ListSummary }>('/lists', { method: 'POST', body: payload });
      return data.list;
    },
    onSuccess: async (saved) => {
      toast(editing ? 'Lista atualizada.' : 'Lista criada. Agora é só adicionar álbuns.');
      await queryClient.invalidateQueries();
      onSaved?.(saved);
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (title.trim().length < 3) return setError('O título precisa ter ao menos 3 caracteres.');
    save.mutate();
  }

  return (
    <Modal
      title={editing ? 'Editar lista' : 'Criar lista'}
      subtitle={editing ? 'Mude o título, a descrição ou a visibilidade.' : 'Reúna álbuns com uma ideia em comum — do jeito que fizer sentido para você.'}
      onClose={onClose}
      size="sm"
    >
      <form className="stack-form" onSubmit={handleSubmit}>
        <label className="field">
          <span className="field__label">
            <span>Título</span>
            <span className="field__hint">{title.length}/80</span>
          </span>
          <input
            className="input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="Ex.: Discos para dias de chuva"
            autoFocus
            disabled={save.isPending}
          />
        </label>
        <label className="field">
          <span className="field__label">
            <span>Descrição (opcional)</span>
            <span className="field__hint">{description.length}/600</span>
          </span>
          <textarea
            className="textarea"
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={600}
            placeholder="Conte qual é a proposta da lista."
            disabled={save.isPending}
          />
        </label>
        <label className="check-field">
          <input type="checkbox" checked={isRanked} onChange={(event) => setIsRanked(event.target.checked)} disabled={save.isPending} />
          <span>
            <strong>Lista ranqueada</strong>
            <small>Mostra a posição de cada álbum (1º, 2º, 3º…) e permite reordenar.</small>
          </span>
        </label>
        <label className="check-field">
          <input type="checkbox" checked={isPublic} onChange={(event) => setIsPublic(event.target.checked)} disabled={save.isPending} />
          <span>
            <strong>Lista pública</strong>
            <small>Aparece na comunidade e no seu perfil. Desmarque para manter só para você.</small>
          </span>
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose} disabled={save.isPending}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending}>
            {save.isPending ? 'Salvando…' : editing ? 'Salvar alterações' : 'Criar lista'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
