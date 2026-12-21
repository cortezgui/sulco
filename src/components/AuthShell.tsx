import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Logo, VinylMark } from './Logo';

interface AuthShellProps {
  eyebrow: string;
  title: ReactNode;
  subtitle: string;
  children: ReactNode;
  asideTitle: ReactNode;
  asideText: string;
}

export function AuthShell({ eyebrow, title, subtitle, children, asideTitle, asideText }: AuthShellProps) {
  return (
    <div className="auth-layout">
      <section className="auth-card">
        <Link to="/" className="auth-card__back">
          ← voltar para o início
        </Link>
        <p className="mono-label">{eyebrow}</p>
        <h1 className="display-lg">{title}</h1>
        <p className="lead lead--sm">{subtitle}</p>
        {children}
      </section>
      <aside className="auth-aside" aria-hidden="true">
        <div className="auth-aside__rings">
          <span />
          <span />
          <span />
          <span />
        </div>
        <div className="auth-aside__brand">
          <Logo to="/" />
        </div>
        <div className="auth-aside__quote">
          <VinylMark size={54} />
          <h2>{asideTitle}</h2>
          <p>{asideText}</p>
        </div>
        <p className="auth-aside__foot">Sulco · sua vida em discos</p>
      </aside>
    </div>
  );
}
