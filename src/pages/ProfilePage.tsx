import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarDays,
  Camera,
  Heart,
  ListMusic,
  MessageSquareText,
  Pencil,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  UserRoundX,
  Users,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import type { AvatarColor, Entry, ProfileResponse, User } from '../lib/types';
import { useAuth, type AuthMe } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AlbumCard } from '../components/AlbumCard';
import { Avatar } from '../components/Avatar';
import { EmptyState } from '../components/EmptyState';
import { EntryCard } from '../components/EntryCard';
import { FullPageLoader } from '../components/FullPageLoader';
import { ListCard } from '../components/ListCard';
import { Modal } from '../components/Modal';
import { StatsView } from '../components/StatsView';
import { UserCard } from '../components/UserCard';
import { formatFullDate, formatMonthYear, formatNumber, formatRating, plural } from '../lib/format';
import { usePageTitle } from '../lib/usePageTitle';

type ProfileTab = 'visao' | 'estatisticas' | 'resenhas' | 'listas' | 'seguidores' | 'seguindo';

const AVATAR_OPTIONS: { value: AvatarColor; label: string }[] = [
  { value: 'coral', label: 'Coral' },
  { value: 'lime', label: 'Lima' },
  { value: 'lilac', label: 'Lilás' },
  { value: 'sky', label: 'Céu' },
  { value: 'rose', label: 'Rosa' },
  { value: 'mint', label: 'Menta' },
  { value: 'amber', label: 'Âmbar' },
  { value: 'sand', label: 'Areia' },
];

export function ProfilePage() {
  const { username = '' } = useParams();
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<ProfileTab>('visao');
  const [editing, setEditing] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);

  useEffect(() => {
    setTab('visao');
  }, [username]);

  const profileQuery = useQuery({
    queryKey: ['user', username.toLowerCase(), user?.id ?? 'guest'],
    queryFn: () => api<ProfileResponse>(`/users/${encodeURIComponent(username)}`),
    enabled: Boolean(username),
  });

  const profile = profileQuery.data?.profile;
  usePageTitle(profile ? `${profile.displayName} (@${profile.username})` : 'Perfil');

  const followMutation = useMutation({
    mutationFn: () => api<{ following: boolean; followersCount: number }>(`/users/${profile!.id}/follow`, { method: 'POST' }),
    onSuccess: async (data) => {
      toast(data.following ? `Você agora segue ${profile!.displayName}.` : `Você deixou de seguir ${profile!.displayName}.`, 'info');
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

  if (profileQuery.isLoading || authLoading) return <FullPageLoader label="Abrindo o perfil…" />;

  if (profileQuery.isError || !profile || !profileQuery.data) {
    return (
      <EmptyState
        icon={UserRoundX}
        title="Perfil não encontrado"
        description={`Não existe ninguém com o nome de usuário “@${username}” no Sulco. Confira a grafia ou descubra outros ouvintes na comunidade.`}
        action={
          <Link to="/comunidade" className="btn btn--primary">
            <Users size={16} /> Ver a comunidade
          </Link>
        }
      />
    );
  }

  const data = profileQuery.data;
  const { favorites, entries, reviews, lists, stats, followers, following } = data;
  const isSelf = profile.isSelf;

  const tabs: { id: ProfileTab; label: string; count?: number; icon?: typeof Heart }[] = [
    { id: 'visao', label: 'Visão geral' },
    { id: 'estatisticas', label: 'Estatísticas', icon: BarChart3 },
    { id: 'resenhas', label: 'Resenhas', count: reviews.length > 0 ? profile.reviewCount : 0, icon: MessageSquareText },
    { id: 'listas', label: 'Listas', count: lists.length, icon: ListMusic },
    { id: 'seguidores', label: 'Seguidores', count: profile.followersCount, icon: Users },
    { id: 'seguindo', label: 'Seguindo', count: profile.followingCount, icon: UserCheck },
  ];

  return (
    <div className="profile-page">
      <header className="profile-hero">
        <div className="profile-hero__banner" aria-hidden="true">
          <span className="profile-hero__groove" />
          <span className="profile-hero__groove" />
          <span className="profile-hero__groove" />
        </div>
        <div className="profile-hero__body">
          <div className="profile-hero__avatar">
            <Avatar name={profile.displayName} color={profile.avatarColor} src={profile.avatarUrl} size="xl" />
          </div>
          <div className="profile-hero__info">
            <div className="profile-hero__names">
              <div>
                <p className="mono-label">OUVINTE DO SULCO</p>
                <h1 className="display-lg">{profile.displayName}</h1>
                <p className="profile-hero__handle">
                  @{profile.username}
                  {isSelf && <span className="badge badge--pick">você</span>}
                </p>
              </div>
              <div className="profile-hero__actions">
                {isSelf ? (
                  <>
                    <button type="button" className="ghost-btn" onClick={() => setEditing(true)}>
                      <Pencil size={15} /> Editar perfil
                    </button>
                    <button type="button" className="ghost-btn" onClick={() => setSecurityOpen(true)}>
                      <ShieldCheck size={15} /> Conta e segurança
                    </button>
                    <Link to="/estatisticas" className="ghost-btn">
                      <BarChart3 size={15} /> Estatísticas completas
                    </Link>
                  </>
                ) : (
                  <button
                    type="button"
                    className={profile.isFollowing ? 'ghost-btn btn--lg' : 'btn btn--primary btn--lg'}
                    onClick={() => {
                      if (!user) {
                        toast('Entre na sua conta para seguir outros ouvintes.', 'info');
                        navigate('/entrar', { state: { from: location.pathname } });
                        return;
                      }
                      followMutation.mutate();
                    }}
                    disabled={followMutation.isPending}
                  >
                    {profile.isFollowing ? <UserMinus size={17} /> : <UserPlus size={17} />}
                    {profile.isFollowing ? 'Seguindo' : 'Seguir ouvinte'}
                  </button>
                )}
              </div>
            </div>

            {profile.bio ? (
              <p className="profile-hero__bio">{profile.bio}</p>
            ) : (
              <p className="profile-hero__bio profile-hero__bio--empty">
                {isSelf ? 'Você ainda não escreveu uma bio. Conte em poucas linhas que tipo de som te move.' : 'Este ouvinte ainda não escreveu uma bio.'}
              </p>
            )}

            <p className="profile-hero__joined">
              <CalendarDays size={14} aria-hidden="true" /> No Sulco desde {formatMonthYear(profile.createdAt)}
            </p>
          </div>
        </div>

        <dl className="profile-stats">
          <div>
            <dt>Audições</dt>
            <dd>{formatNumber(profile.listenCount)}</dd>
          </div>
          <div>
            <dt>Álbuns únicos</dt>
            <dd>{formatNumber(profile.albumCount)}</dd>
          </div>
          <div>
            <dt>Resenhas</dt>
            <dd>{formatNumber(profile.reviewCount)}</dd>
          </div>
          <div>
            <dt>Favoritos</dt>
            <dd>{formatNumber(profile.favoriteCount)}</dd>
          </div>
          <div>
            <dt>Nota média</dt>
            <dd>{formatRating(profile.avgRating)}</dd>
          </div>
          <div>
            <dt>Seguidores</dt>
            <dd>{formatNumber(profile.followersCount)}</dd>
          </div>
          <div>
            <dt>Seguindo</dt>
            <dd>{formatNumber(profile.followingCount)}</dd>
          </div>
        </dl>
      </header>

      <div className="tabs tabs--scroll" role="tablist" aria-label="Seções do perfil">
        {tabs.map((item) => (
          <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={`tab${tab === item.id ? ' is-active' : ''}`} onClick={() => setTab(item.id)}>
            {item.icon && <item.icon size={14} aria-hidden="true" />}
            {item.label}
            {item.count != null && <span>{item.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'visao' && (
        <div className="profile-overview">
          <section className="profile-block">
            <header className="section__head section__head--sm">
              <div>
                <p className="mono-label">
                  <Heart size={13} aria-hidden="true" /> FAVORITOS
                </p>
                <h2 className="display-md">
                  Discos que <em>marcaram</em>
                </h2>
              </div>
            </header>
            {favorites.length === 0 ? (
              <EmptyState
                compact
                icon={Heart}
                title={isSelf ? 'Você ainda não favoritou nenhum álbum' : 'Nenhum favorito público por aqui'}
                description={isSelf ? 'Abra a página de um álbum que você ama e toque no coração. Ele aparece aqui e na sua estante.' : undefined}
                action={isSelf ? <Link to="/explorar" className="btn btn--primary btn--sm">Explorar álbuns</Link> : undefined}
              />
            ) : (
              <div className="album-grid">
                {favorites.slice(0, 8).map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            )}
          </section>

          <div className="profile-overview__cols">
            <section className="profile-block">
              <header className="section__head section__head--sm">
                <div>
                  <p className="mono-label">ÚLTIMAS AUDIÇÕES</p>
                  <h2 className="display-md">
                    No prato <em>recentemente</em>
                  </h2>
                </div>
              </header>
              {entries.length === 0 ? (
                <EmptyState
                  compact
                  icon={MessageSquareText}
                  title={isSelf ? 'Seu diário ainda está em branco' : 'Nenhuma audição registrada ainda'}
                  description={isSelf ? 'Registre um álbum para começar a preencher o seu perfil.' : undefined}
                  action={isSelf ? <Link to="/explorar" className="btn btn--primary btn--sm">Registrar audição</Link> : undefined}
                />
              ) : (
                <div className="entry-list">
                  {entries.slice(0, 5).map((entry: Entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      showAlbum
                      showUser={false}
                      onLike={() => likeMutation.mutate(entry.id)}
                      busy={likeMutation.isPending && likeMutation.variables === entry.id}
                    />
                  ))}
                </div>
              )}
              {entries.length > 0 && (
                <p className="muted profile-block__more">
                  {isSelf ? <Link to="/diario" className="text-link">Ver meu diário completo</Link> : `Últimas ${entries.length} audições de ${profile.displayName.split(' ')[0]} — o diário completo é privado.`}
                </p>
              )}
            </section>

            <section className="profile-block">
              <header className="section__head section__head--sm">
                <div>
                  <p className="mono-label">RESENHAS RECENTES</p>
                  <h2 className="display-md">
                    O que <em>escreveu</em>
                  </h2>
                </div>
              </header>
              {reviews.length === 0 ? (
                <EmptyState
                  compact
                  icon={MessageSquareText}
                  title={isSelf ? 'Você ainda não publicou resenhas' : 'Nenhuma resenha escrita ainda'}
                  description={isSelf ? 'Ao registrar uma audição, escreva algumas linhas no campo “Resenha”. Seu texto aparece aqui e na página do álbum.' : undefined}
                />
              ) : (
                <div className="entry-list">
                  {reviews.slice(0, 3).map((entry) => (
                    <EntryCard
                      key={entry.id}
                      entry={entry}
                      showAlbum
                      showUser={false}
                      onLike={() => likeMutation.mutate(entry.id)}
                      busy={likeMutation.isPending && likeMutation.variables === entry.id}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === 'estatisticas' && (
        <div className="profile-tab">
          {stats.totals.listens === 0 ? (
            <EmptyState
              icon={BarChart3}
              title={isSelf ? 'Suas estatísticas começam na primeira audição' : `${profile.displayName} ainda não tem estatísticas para mostrar`}
              description="Assim que houver audições registradas, os gráficos de meses, gêneros, décadas e notas aparecem aqui."
              action={isSelf ? <Link to="/explorar" className="btn btn--primary">Explorar catálogo</Link> : undefined}
            />
          ) : (
            <StatsView stats={stats} />
          )}
        </div>
      )}

      {tab === 'resenhas' && (
        <div className="profile-tab">
          {reviews.length === 0 ? (
            <EmptyState
              icon={MessageSquareText}
              title={isSelf ? 'Nenhuma resenha escrita ainda' : `${profile.displayName} ainda não escreveu resenhas`}
              description={isSelf ? 'Escreva suas impressões ao registrar uma audição — mesmo uma frase já ajuda quem vem depois.' : 'As resenhas mais recentes de quem você segue aparecem no seu feed.'}
              action={isSelf ? <Link to="/explorar" className="btn btn--primary">Escolher um álbum para resenhar</Link> : <Link to="/feed" className="btn btn--primary">Ir para o feed</Link>}
            />
          ) : (
            <>
              <p className="result-count">{plural(profile.reviewCount, 'resenha publicada', 'resenhas publicadas')} · exibindo as {reviews.length} mais recentes</p>
              <div className="entry-list entry-list--wide">
                {reviews.map((entry) => (
                  <EntryCard
                    key={entry.id}
                    entry={entry}
                    showAlbum
                    showUser={false}
                    onLike={() => likeMutation.mutate(entry.id)}
                    busy={likeMutation.isPending && likeMutation.variables === entry.id}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'listas' && (
        <div className="profile-tab">
          {lists.length === 0 ? (
            <EmptyState
              icon={ListMusic}
              title={isSelf ? 'Você ainda não criou listas' : `${profile.displayName} ainda não tem listas públicas`}
              description={isSelf ? 'Reúna álbuns com uma ideia em comum — dos essenciais de um gênero aos discos de uma fase da vida.' : 'Quando criar uma lista pública, ela aparece aqui e na página de listas.'}
              action={isSelf ? <Link to="/listas" className="btn btn--primary">Criar minha primeira lista</Link> : <Link to="/listas" className="btn btn--primary">Ver listas da comunidade</Link>}
            />
          ) : (
            <div className="list-grid">
              {lists.map((list) => (
                <ListCard key={list.id} list={list} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'seguidores' && (
        <div className="profile-tab">
          {followers.length === 0 ? (
            <EmptyState
              icon={Users}
              title={isSelf ? 'Você ainda não tem seguidores' : `${profile.displayName} ainda não tem seguidores`}
              description="Participe da comunidade, escreva resenhas e monte listas públicas para que outras pessoas encontrem o seu perfil."
              action={<Link to="/comunidade" className="btn btn--primary">Conhecer ouvintes</Link>}
            />
          ) : (
            <div className="user-grid">
              {followers.map((person) => (
                <UserCard key={person.id} user={person} showBio={false} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'seguindo' && (
        <div className="profile-tab">
          {following.length === 0 ? (
            <EmptyState
              icon={UserCheck}
              title={isSelf ? 'Você ainda não segue ninguém' : `${profile.displayName} ainda não segue ninguém`}
              description="Seguir outros ouvintes deixa o seu feed mais pessoal e ajuda a descobrir discos fora da sua bolha."
              action={<Link to="/comunidade" className="btn btn--primary">Encontrar quem seguir</Link>}
            />
          ) : (
            <div className="user-grid">
              {following.map((person) => (
                <UserCard key={person.id} user={person} showBio={false} />
              ))}
            </div>
          )}
        </div>
      )}

      {editing && (
        <EditProfileModal
          current={
            user ?? {
              id: profile.id,
              username: profile.username,
              displayName: profile.displayName,
              bio: profile.bio,
              avatarColor: profile.avatarColor,
              avatarUrl: profile.avatarUrl,
              createdAt: profile.createdAt,
            }
          }
          onClose={() => setEditing(false)}
        />
      )}
      {securityOpen && <SecurityModal onClose={() => setSecurityOpen(false)} />}
    </div>
  );
}

function applyMeUser(queryClient: ReturnType<typeof useQueryClient>, nextUser: User) {
  queryClient.setQueryData<AuthMe>(['me'], (old) => ({ user: nextUser, demoEnabled: old?.demoEnabled ?? false, recovery: old?.recovery ?? false }));
}

function EditProfileModal({ current, onClose }: { current: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [displayName, setDisplayName] = useState(current.displayName);
  const [bio, setBio] = useState(current.bio ?? '');
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(current.avatarColor);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(current.avatarUrl ?? null);
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () =>
      api<{ user: User }>('/me', {
        method: 'PATCH',
        body: { displayName: displayName.trim(), bio: bio.trim(), avatarColor },
      }),
    onSuccess: async (data) => {
      applyMeUser(queryClient, data.user);
      toast('Perfil atualizado.');
      await queryClient.invalidateQueries();
      onClose();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const uploadAvatar = useMutation({
    mutationFn: (file: File) => api<{ user: User }>('/me/avatar', { method: 'POST', body: file }),
    onSuccess: async (data) => {
      applyMeUser(queryClient, data.user);
      setAvatarUrl(data.user.avatarUrl ?? null);
      setError('');
      toast('Foto de perfil atualizada.');
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const removeAvatar = useMutation({
    mutationFn: () => api<{ user: User }>('/me/avatar', { method: 'DELETE' }),
    onSuccess: async (data) => {
      applyMeUser(queryClient, data.user);
      setAvatarUrl(null);
      setError('');
      toast('Foto de perfil removida.', 'info');
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const avatarBusy = uploadAvatar.isPending || removeAvatar.isPending;

  function handleAvatarFile(file: File | undefined) {
    setError('');
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Formato não permitido. Use JPEG, PNG ou WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('A imagem pode ter no máximo 2 MB.');
      return;
    }
    uploadAvatar.mutate(file);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (displayName.trim().length < 2) return setError('O nome de exibição precisa ter ao menos 2 caracteres.');
    if (bio.length > 240) return setError('A bio pode ter até 240 caracteres.');
    save.mutate();
  }

  return (
    <Modal title="Editar perfil" subtitle="Essas informações aparecem para outras pessoas na comunidade." onClose={onClose} size="sm">
      <form className="stack-form" onSubmit={submit}>
        <div className="avatar-upload">
          <Avatar name={displayName || '?'} color={avatarColor} src={avatarUrl} size="xl" />
          <div>
            <label className={`ghost-btn${avatarBusy ? ' is-disabled' : ''}`}>
              <Camera size={15} /> {avatarBusy ? 'Enviando…' : 'Enviar foto'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                disabled={avatarBusy || save.isPending}
                onChange={(event) => {
                  handleAvatarFile(event.target.files?.[0]);
                  event.target.value = '';
                }}
              />
            </label>
            {avatarUrl && (
              <button type="button" className="ghost-btn" onClick={() => removeAvatar.mutate()} disabled={avatarBusy || save.isPending}>
                <Trash2 size={15} /> Remover foto
              </button>
            )}
            <p className="panel__footnote">JPEG, PNG ou WebP, até 2 MB. A foto é guardada no Supabase Storage e aparece no lugar da inicial.</p>
          </div>
        </div>
        <label className="field">
          <span className="field__label">
            <span>Nome de exibição</span>
            <span className="field__hint">{displayName.length}/40</span>
          </span>
          <input className="input" value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={40} autoFocus disabled={save.isPending} />
        </label>
        <label className="field">
          <span className="field__label">
            <span>Bio</span>
            <span className="field__hint">{bio.length}/240</span>
          </span>
          <textarea
            className="textarea"
            rows={3}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={240}
            placeholder="Ex.: ouvinte de jazz, MPB e barulheira em geral. Sempre atrás de um disco que mude meu dia."
            disabled={save.isPending}
          />
        </label>
        <fieldset className="field">
          <legend className="field__label">Cor do avatar</legend>
          <div className="avatar-options">
            {AVATAR_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`avatar-option${avatarColor === option.value ? ' is-active' : ''}`}
                onClick={() => setAvatarColor(option.value)}
                aria-pressed={avatarColor === option.value}
                aria-label={option.label}
                title={option.label}
                disabled={save.isPending}
              >
                <Avatar name={displayName || '?'} color={option.value} size="md" />
              </button>
            ))}
          </div>
        </fieldset>
        <p className="panel__footnote">Para trocar o nome de usuário (@{current.username}) ou o e-mail, seria necessário um fluxo específico — nesta versão eles são fixos.</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose} disabled={save.isPending}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary" disabled={save.isPending || avatarBusy}>
            {save.isPending ? 'Salvando…' : 'Salvar perfil'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SecurityModal({ onClose }: { onClose: () => void }) {
  const { logoutAll } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  const changePassword = useMutation({
    mutationFn: () =>
      api<{ ok: boolean }>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      }),
    onSuccess: async () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setError('');
      toast('Senha alterada. Outras sessões foram encerradas.');
      await queryClient.invalidateQueries();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const endOtherSessions = useMutation({
    mutationFn: () => api<{ ok: boolean }>('/me/sessions', { method: 'DELETE' }),
    onSuccess: () => toast('Todas as outras sessões foram encerradas.', 'info'),
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  const signOutEverywhere = useMutation({
    mutationFn: () => logoutAll(),
    onSuccess: () => {
      toast('Você saiu de todas as sessões.', 'info');
      onClose();
      navigate('/');
    },
    onError: (err) => toast(errorMessage(err), 'error'),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!currentPassword) return setError('Informe sua senha atual.');
    if (newPassword.length < 10) return setError('A nova senha precisa ter ao menos 10 caracteres.');
    if (newPassword === currentPassword) return setError('A nova senha precisa ser diferente da atual.');
    if (newPassword !== confirm) return setError('As duas senhas novas não são iguais.');
    changePassword.mutate();
  }

  const anyPending = changePassword.isPending || endOtherSessions.isPending || signOutEverywhere.isPending;

  return (
    <Modal title="Conta e segurança" subtitle="Altere sua senha e controle onde a sua conta está conectada." onClose={onClose} size="sm">
      <form className="stack-form" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field__label">Senha atual</span>
          <input
            className="input"
            type="password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            autoComplete="current-password"
            disabled={anyPending}
          />
        </label>
        <div className="form-grid-2">
          <label className="field">
            <span className="field__label">
              <span>Nova senha</span>
              <span className="field__hint">mín. 10 caracteres</span>
            </span>
            <input
              className="input"
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              disabled={anyPending}
            />
          </label>
          <label className="field">
            <span className="field__label">Repita a nova senha</span>
            <input
              className="input"
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              disabled={anyPending}
            />
          </label>
        </div>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="ghost-btn" onClick={onClose} disabled={anyPending}>
            Fechar
          </button>
          <button type="submit" className="btn btn--primary" disabled={anyPending}>
            {changePassword.isPending ? 'Alterando…' : 'Alterar senha'}
          </button>
        </div>
      </form>

      <div className="panel" style={{ marginTop: 18 }}>
        <p className="mono-label">SESSÕES</p>
        <p className="panel__footnote">
          Se você entrou em outro aparelho ou navegador, pode encerrar essas sessões sem sair da atual. Ao alterar a senha, as outras sessões já são encerradas automaticamente.
        </p>
        <div className="form-actions" style={{ justifyContent: 'flex-start', flexWrap: 'wrap' }}>
          <button type="button" className="ghost-btn" onClick={() => endOtherSessions.mutate()} disabled={anyPending}>
            {endOtherSessions.isPending ? 'Encerrando…' : 'Encerrar outras sessões'}
          </button>
          <button type="button" className="ghost-btn" onClick={() => signOutEverywhere.mutate()} disabled={anyPending}>
            {signOutEverywhere.isPending ? 'Saindo…' : 'Sair de todas as sessões'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
