import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ListPlus, Plus } from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { ListSummary } from '../lib/types';
import { useToast } from '../context/ToastContext';
import { Modal } from './Modal';

interface SaveToListModalProps {
  albumId: number;
  albumTitle: string;
  onClose: () => void;
}

export function SaveToListModal({ albumId, albumTitle, onClose }: SaveToListModalProps) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [newTitle, setNewTitle] = useState('');
  const [error, setError] = useState('');

  const listsQuery = useQuery({
    queryKey: ['lists', 'mine'],
    queryFn: () => api<{ items: ListSummary[] }>('/lists?filter=mine'),
  });

  const toggle = useMutation({
    mutationFn: async ({ list, included }: { list: ListSummary; included: boolean }) => {
      if (included) {
        await api(`/lists/${list.id}/items/${albumId}`, { method: 'DELETE' });
        return { list, added: false };
      }
      await api(`/lists/${list.id}/items`, { method: 'POST', body: { albumId } });
      return { list, added: true };
    },
    onSuccess: async ({ list, added }) => {
      toast(added ? `“${albumTitle}” entrou em “${list.title}”.` : `“${albumTitle}” saiu de “${list.title}”.`, 'info');
      await queryClient.invalidateQueries();
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  const createAndAdd = useMutation({
    mutationFn: async () => {
      const created = await api<{ list: ListSummary }>('/lists', {
        method: 'POST',
        body: { title: newTitle.trim(), description: '', isPublic: true, isRanked: false },
      });
      await api(`/lists/${created.list.id}/items`, { method: 'POST', body: { albumId } });
      return created.list;
    },
    onSuccess: async (list) => {
      toast(`Lista “${list.title}” criada com “${albumTitle}”.`);
      setNewTitle('');
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  function handleCreate(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (newTitle.trim().length < 3) return setError('O título precisa ter ao menos 3 caracteres.');
    createAndAdd.mutate();
  }

  const lists = listsQuery.data?.items ?? [];

  return (
    <Modal title="Salvar em uma lista" subtitle={`Escolha onde guardar “${albumTitle}”.`} onClose={onClose} size="sm">
      <div className="save-list">
        {listsQuery.isLoading && <p className="muted">Carregando suas listas…</p>}
        {listsQuery.isError && (
          <p className="form-error" role="alert">
            {errorMessage(listsQuery.error)}
          </p>
        )}
        {!listsQuery.isLoading && !listsQuery.isError && lists.length === 0 && (
          <p className="muted">Você ainda não criou listas. Crie a primeira aqui embaixo.</p>
        )}
        <ul className="save-list__items">
          {lists.map((list) => {
            const included = list.items.some((item) => item.id === albumId);
            const busy = toggle.isPending && toggle.variables?.list.id === list.id;
            return (
              <li key={list.id}>
                <button
                  type="button"
                  className={`save-list__row${included ? ' is-included' : ''}`}
                  onClick={() => toggle.mutate({ list, included })}
                  disabled={toggle.isPending || createAndAdd.isPending}
                  aria-pressed={included}
                >
                  <span className="save-list__check">{included ? <Check size={15} /> : <Plus size={15} />}</span>
                  <span className="save-list__meta">
                    <strong>{list.title}</strong>
                    <small>
                      {list.albumCount} {list.albumCount === 1 ? 'álbum' : 'álbuns'}
                      {list.isPublic ? '' : ' · privada'}
                      {list.isRanked ? ' · ranqueada' : ''}
                    </small>
                  </span>
                  <span className="save-list__state">{busy ? '…' : included ? 'Na lista' : 'Adicionar'}</span>
                </button>
              </li>
            );
          })}
        </ul>

        <form className="save-list__create" onSubmit={handleCreate}>
          <span className="mono-label">
            <ListPlus size={13} aria-hidden="true" /> NOVA LISTA
          </span>
          <div className="save-list__create-row">
            <input
              className="input"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="Título da nova lista"
              maxLength={80}
              disabled={createAndAdd.isPending}
            />
            <button type="submit" className="btn btn--primary btn--sm" disabled={createAndAdd.isPending}>
              {createAndAdd.isPending ? 'Criando…' : 'Criar e adicionar'}
            </button>
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </form>
      </div>
    </Modal>
  );
}
