import { Link } from 'react-router-dom';

export function VinylMark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true" className="vinyl-mark">
      <circle cx="24" cy="24" r="22.5" fill="#1c1916" stroke="#3a332c" strokeWidth="1.5" />
      <circle cx="24" cy="24" r="18.5" stroke="#39322b" strokeWidth="0.7" />
      <circle cx="24" cy="24" r="15" stroke="#332c26" strokeWidth="0.7" />
      <circle cx="24" cy="24" r="11.5" stroke="#2d2722" strokeWidth="0.7" />
      <path d="M24 2.5 A21.5 21.5 0 0 1 42.6 13.2" stroke="#fff4e0" strokeOpacity="0.28" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="24" cy="24" r="8.2" fill="#ff5a36" />
      <circle cx="24" cy="24" r="5.2" stroke="#ff8a6e" strokeWidth="0.8" />
      <circle cx="24" cy="24" r="1.9" fill="#12110f" />
    </svg>
  );
}

interface LogoProps {
  to?: string;
  compact?: boolean;
}

export function Logo({ to = '/', compact = false }: LogoProps) {
  return (
    <Link to={to} className={`logo${compact ? ' logo--compact' : ''}`} aria-label="Sulco — página inicial">
      <VinylMark size={compact ? 30 : 34} />
      <span className="logo__word">
        Sulco<span className="logo__dot">.</span>
      </span>
    </Link>
  );
}
