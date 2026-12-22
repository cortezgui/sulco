import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { MailCheck, Send } from 'lucide-react';
import { AuthShell } from '../components/AuthShell';
import { api, errorMessage } from '../lib/api';

export function ConfirmEmailPage() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const invalid = params.get('erro') === 'link-invalido';
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleResend(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNote('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Informe um e-mail válido.');
      return;
    }
    setBusy(true);
    try {
      const result = await api<{ ok: boolean; message: string }>('/auth/resend-confirmation', {
        method: 'POST',
        body: { email: email.trim().toLowerCase() },
      });
      setNote(result.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="CONFIRMAÇÃO DE E-MAIL"
      title={
        invalid ? (
          <>
            O link <em>expirou</em> ou é inválido.
          </>
        ) : (
          <>
            Falta só <em>confirmar</em>.
          </>
        )
      }
      subtitle={
        invalid
          ? 'Links de confirmação são de uso único e expiram. Informe seu e-mail abaixo para receber um novo.'
          : 'Clique no link enviado para o seu e-mail. Se ele expirou, informe o endereço abaixo para receber outro.'
      }
      asideTitle={
        <>
          Seu diário começa na <em>primeira audição</em>.
        </>
      }
      asideText="A confirmação do e-mail protege sua conta e libera o login. O link é enviado pelo Supabase Auth."
    >
      <form className="auth-form" onSubmit={handleResend} noValidate>
        {invalid && (
          <p className="form-error" role="alert">
            O link de confirmação não pôde ser validado. Solicite um novo.
          </p>
        )}
        <label className="field">
          <span className="field__label">E-mail cadastrado</span>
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
        {note && (
          <p className="auth-hint" role="status">
            <MailCheck size={16} aria-hidden="true" /> {note}
          </p>
        )}
        <button type="submit" className="btn btn--primary btn--block btn--lg" disabled={busy}>
          <Send size={17} /> {busy ? 'Reenviando…' : 'Reenviar confirmação'}
        </button>
        <p className="auth-switch">
          Já confirmou? <Link to="/entrar">Entrar</Link>
        </p>
      </form>
    </AuthShell>
  );
}
