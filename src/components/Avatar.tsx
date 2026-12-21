import { initials } from '../lib/format';

interface AvatarProps {
  name: string;
  color?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export function Avatar({ name, color, size = 'md', className = '' }: AvatarProps) {
  const tone = color || 'coral';
  return (
    <span className={`avatar avatar--${size} avatar--${tone} ${className}`.trim()} aria-hidden="true">
      <span>{initials(name || '?')}</span>
    </span>
  );
}
