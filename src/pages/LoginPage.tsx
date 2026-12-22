import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, LogIn, PlayCircle } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { FullPageLoader } from '../components/FullPageLoader';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/api';

export function LoginPage() {
  const { user, isLoading, login, demo, demoEnabled } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const from = (location.state as { from?: string } | null)?.from || '/feed';

  const [loginValue, setLoginValue] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);

  if (isLoading) return <FullPageLoader label="Verificando sua sessão…" />;
  if (user && !busy) return <Navigate to={from} replace />;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!loginValue.trim() || !password) {
      setError('Preencha seu e-mail (ou usuário) e sua senha.');
      return;
    }
    setBusy('form');
    try {
      const logged = await login(loginValue.trim(), password);
      toast(`Que bom te ver por aqui, ${logged.displayName.split(' ')[0]}!`);
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleDemo() {
    setError('');
    setBusy('demo');
    try {
      const logged = await demo();
      toast(`Você entrou como ${logged.displayName} (conta de demonstração).`, 'info');
      navigate('/feed', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <AuthShell
      eyebrow="BEM-VINDO DE VOLTA"
      title={
        <>
          O disco estava <em>esperando</em>.
        </>
      }
      subtitle="Entre para continuar seu diário, rever suas listas e acompanhar quem você segue."
      asideTitle={
        <>
          A música fica melhor <em>quando vira memória</em>.
        </>
      }
      asideText="Anote a data, dê meia estrela se precisar, escreva três linhas ou três parágrafos. O importante é não deixar o disco passar em branco."
    >
      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="field">
          <span className="field__label">E-mail ou nome de usuário</span>
          <input
            className="input"
            value={loginValue}
            onChange={(event) => setLoginValue(event.target.value)}
            autoComplete="username"
            placeholder="voce@exemplo.com ou @seuusuario"
            autoFocus
            disabled={busy !== null}
          />
        </label>
        <label className="field">
          <span className="field__label">Senha</span>
          <span className="password-field">
            <input
              className="input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              placeholder="Sua senha"
              disabled={busy !== null}
            />
            <button type="button" className="icon-btn password-field__toggle" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>
        <p className="auth-hint" style={{ textAlign: 'right', marginTop: -6 }}>
          <Link to="/esqueci-senha">Esqueci minha senha</Link>
        </p>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy !== null}>
          <LogIn size={17} /> {busy === 'form' ? 'Entrando…' : 'Entrar no Sulco'}
        </button>

        {demoEnabled && (
          <>
            <div className="auth-divider">
              <span>ou experimente sem criar conta</span>
            </div>

            <button type="button" className="ghost-btn btn--block btn--lg auth-demo" onClick={handleDemo} disabled={busy !== null}>
              <PlayCircle size={18} /> {busy === 'demo' ? 'Abrindo a conta demo…' : 'Entrar como demonstração'}
            </button>
            <p className="auth-hint">
              A conta demo é <strong>@marina</strong> (senha <code>sulco1234</code>) e já vem com diário, resenhas, listas e amigos. Todos os dados sociais da demonstração são sintéticos.
            </p>
          </>
        )}

        <p className="auth-switch">
          Ainda não tem conta? <Link to="/criar-conta">Criar minha conta</Link>
        </p>
      </form>
    </AuthShell>
  );
}
