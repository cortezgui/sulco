import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MailCheck, Send } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { api, errorMessage } from '../lib/api';

export function ForgotPasswordPage() {
  const location = useLocation();
  const linkExpired = new URLSearchParams(location.search).get('erro') === 'link-invalido';
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um e-mail válido.');
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ ok: boolean; message: string }>('/auth/forgot-password', {
        method: 'POST',
        body: { email: email.trim().toLowerCase() },
      });
      setSent(result.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="RECUPERAR ACESSO"
      title={
        <>
          Vamos abrir a <em>porta</em> de novo.
        </>
      }
      subtitle="Informe o e-mail cadastrado na sua conta e enviaremos um link seguro para criar uma nova senha."
      asideTitle={
        <>
          Cada disco deixa um <em>sulco</em>.
        </>
      }
      asideText="A recuperação de senha usa links de uso único e expira em pouco tempo. Por segurança, não informamos se um e-mail está ou não cadastrado."
    >
      {sent ? (
        <div className="auth-form">
          <div className="panel">
            <p>
              <MailCheck size={18} aria-hidden="true" /> {sent}
            </p>
            <p className="panel__footnote">Verifique também a pasta de spam. O link leva direto para a criação de uma nova senha.</p>
          </div>
          <Link to="/entrar" className="btn btn--primary btn--block btn--lg">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {linkExpired && (
            <p className="form-error" role="alert">
              O link de recuperação é inválido ou expirou. Solicite um novo abaixo.
            </p>
          )}
          <label className="field">
            <span className="field__label">E-mail</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@exemplo.com"
              autoComplete="email"
              autoFocus
              disabled={busy}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy}>
            <Send size={17} /> {busy ? 'Enviando…' : 'Enviar link de recuperação'}
          </button>
          <p className="auth-switch">
            Lembrou a senha? <Link to="/entrar">Entrar</Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
