import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { FullPageLoader } from '../components/FullPageLoader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, errorMessage } from '../lib/api';

export function ResetPasswordPage() {
  const { user, isLoading, refresh, recovery } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  if (isLoading) return <FullPageLoader label="Validando o link de recuperação…" />;

  if (!user || !recovery) {
    return (
      <AuthShell
        eyebrow="LINK DE RECUPERAÇÃO"
        title={
          <>
            Este link <em>não vale mais</em>.
          </>
        }
        subtitle="Links de redefinição são de uso único e expiram rapidamente. Solicite um novo e-mail para continuar."
        asideTitle={
          <>
            Sem pressa, <em>sem susto</em>.
          </>
        }
        asideText="Pedir um novo link leva poucos segundos e não altera nada na sua conta até você escolher a nova senha."
      >
        <div className="auth-form">
          <Link to="/esqueci-senha" className="btn btn--primary btn--block btn--lg">
            Solicitar novo link
          </Link>
          <p className="auth-switch">
            <Link to="/entrar">Voltar para o login</Link>
          </p>
        </div>
      </AuthShell>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (password.length < 10) return setError('A senha precisa ter ao menos 10 caracteres.');
    if (password !== confirm) return setError('As duas senhas não são iguais.');
    setBusy(true);
    try {
      await api<{ ok: boolean }>('/auth/reset-password', { method: 'POST', body: { password } });
      setDone(true);
      toast('Senha redefinida. Outras sessões foram encerradas por segurança.');
      await refresh();
      navigate('/feed', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="NOVA SENHA"
      title={
        <>
          Escolha uma senha <em>nova</em>.
        </>
      }
      subtitle={`Você está redefinindo a senha de @${user.username}. Ao salvar, todas as outras sessões abertas serão encerradas.`}
      asideTitle={
        <>
          A música fica melhor <em>quando vira memória</em>.
        </>
      }
      asideText="Use ao menos 10 caracteres e evite senhas óbvias ou usadas em outros sites."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field__label">
            <span>Nova senha</span>
            <span className="field__hint">mín. 10 caracteres</span>
          </span>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            placeholder="••••••••"
            autoFocus
            disabled={busy || done}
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
            placeholder="••••••••"
            disabled={busy || done}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy || done}>
          <KeyRound size={17} /> {busy ? 'Salvando…' : done ? 'Senha redefinida' : 'Salvar nova senha'}
        </button>
        <p className="auth-hint">Se o link já tiver sido usado, solicite outro em “Esqueci minha senha”.</p>
      </form>
    </AuthShell>
  );
}
