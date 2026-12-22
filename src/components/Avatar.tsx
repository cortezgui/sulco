import { useEffect, useState } from 'react';
import { initials } from '../lib/format';

interface AvatarProps {
  name: string;
  color?: string | null;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function Avatar({ name, color, src, size = 'md', className = '' }: AvatarProps) {
  const tone = color || 'coral';
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <span className={`avatar avatar--${size} avatar--${tone} ${className}`.trim()} aria-hidden="true">
      {src && !failed ? (
        <img className="avatar__img" src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span>{initials(name || '?')}</span>
      )}
    </span>
  );
}
