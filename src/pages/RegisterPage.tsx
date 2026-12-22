import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { MailCheck, UserPlus } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { FullPageLoader } from '../components/FullPageLoader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';

export function RegisterPage() {
  const { user, isLoading, register } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState('');

  if (isLoading) return <FullPageLoader label="Preparando seu caderno de discos…" />;
  if (user && !busy && !pendingEmail) return <Navigate to="/feed" replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (displayName.trim().length < 2) return setError('Conte como você quer ser chamado (mínimo 2 caracteres).');
    if (!/^[a-z0-9_]{3,20}$/.test(username.trim().toLowerCase())) {
      return setError('O nome de usuário deve ter de 3 a 20 caracteres, usando apenas letras minúsculas, números ou _.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Informe um e-mail válido.');
    if (password.length < 10) return setError('A senha precisa ter ao menos 10 caracteres.');
    if (password !== confirm) return setError('As duas senhas não são iguais.');

    setBusy(true);
    try {
      const created = await register({
        username: username.trim().toLowerCase(),
        displayName: displayName.trim(),
        email: email.trim().toLowerCase(),
        password,
      });
      if (created.needsEmailConfirmation) {
        setPendingEmail(created.user.email || email.trim().toLowerCase());
        toast('Conta criada! Confirme seu e-mail para entrar.', 'info');
        setBusy(false);
        return;
      }
      toast(`Bem-vindo ao Sulco, ${created.user.displayName.split(' ')[0]}! Seu diário começa agora.`);
      navigate('/feed', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function handleResend() {
    if (!pendingEmail) return;
    setResending(true);
    setResendNote('');
    try {
      const result = await api<{ ok: boolean; message: string }>('/auth/resend-confirmation', {
        method: 'POST',
        body: { email: pendingEmail },
      });
      setResendNote(result.message);
    } catch (err) {
      setResendNote(errorMessage(err));
    } finally {
      setResending(false);
    }
  }

  if (pendingEmail) {
    return (
      <AuthShell
        eyebrow="FALTA SÓ UM PASSO"
        title={
          <>
            Confirme o seu <em>e-mail</em>.
          </>
        }
        subtitle="Enviamos um link de confirmação para o endereço informado. Ele abre a confirmação automaticamente e já deixa você conectado."
        asideTitle={
          <>
            Um álbum por vez, <em>para sempre</em>.
          </>
        }
        asideText="Sem pressa e sem algoritmo mandando no seu gosto: explore por década, gênero ou curiosidade e registre o que ficou."
      >
        <div className="auth-form">
          <div className="panel">
            <p>
              <MailCheck size={18} aria-hidden="true" /> Verifique a caixa de entrada de <strong>{pendingEmail}</strong> (e também o spam/lixo eletrônico).
            </p>
            <p className="panel__footnote">
              O link expira depois de algum tempo. Se não chegar, peça um novo abaixo.
            </p>
          </div>
          {resendNote && (
            <p className="auth-hint" role="status">
              {resendNote}
            </p>
          )}
          <button type="button" className="btn btn--primary btn--block btn--lg" onClick={handleResend} disabled={resending}>
            {resending ? 'Reenviando…' : 'Reenviar e-mail de confirmação'}
          </button>
          <p className="auth-switch">
            Já confirmou? <Link to="/entrar">Entrar</Link>
          </p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="NOVO OUVINTE"
      title={
        <>
          Comece o seu <em>próprio</em> sulco.
        </>
      }
      subtitle="Crie sua conta gratuitamente e transforme cada audição em parte da sua história musical."
      asideTitle={
        <>
          Um álbum por vez, <em>para sempre</em>.
        </>
      }
      asideText="Sem pressa e sem algoritmo mandando no seu gosto: explore por década, gênero ou curiosidade e registre o que ficou."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <div className="form-grid-2">
          <label className="field">
            <span className="field__label">Nome de exibição</span>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={40} placeholder="Como quer aparecer" autoFocus disabled={busy} />
          </label>
          <label className="field">
            <span className="field__label">Nome de usuário</span>
            <span className="input-prefix">
              <span>@</span>
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} maxLength={20} placeholder="seunome" autoComplete="username" disabled={busy} />
            </span>
          </label>
        </div>
        <label className="field">
          <span className="field__label">E-mail</span>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@exemplo.com" autoComplete="email" disabled={busy} />
        </label>
        <div className="form-grid-2">
          <label className="field">
            <span className="field__label">
              <span>Senha</span>
              <span className="field__hint">mín. 10 caracteres</span>
            </span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="••••••••" disabled={busy} />
          </label>
          <label className="field">
            <span className="field__label">Repita a senha</span>
            <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" placeholder="••••••••" disabled={busy} />
          </label>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy}>
          <UserPlus size={17} /> {busy ? 'Criando sua conta…' : 'Criar minha conta'}
        </button>
        <p className="auth-hint">
          A confirmação do e-mail é obrigatória antes do primeiro login. Sua senha é protegida pelo Supabase Auth e nunca é visível para outros usuários.
        </p>
        <p className="auth-switch">
          Já tem uma conta? <Link to="/entrar">Entrar</Link>
        </p>
      </form>
    </AuthShell>
  );
}
