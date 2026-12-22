import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { FullPageLoader } from '../components/FullPageLoader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/api';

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

  if (isLoading) return <FullPageLoader label="Preparando seu caderno de discos…" />;
  if (user && !busy) return <Navigate to="/feed" replace />;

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
      toast(`Bem-vindo ao Sulco, ${created.displayName.split(' ')[0]}! Seu diário começa agora.`);
      navigate('/feed', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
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
          Sua senha é guardada com hash <code>scrypt</code> e nunca aparece para ninguém. Você pode editar nome, bio e cor do avatar depois.
        </p>
        <p className="auth-switch">
          Já tem uma conta? <Link to="/entrar">Entrar</Link>
        </p>
      </form>
    </AuthShell>
  );
}
