import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}

export function EmptyState({ icon: Icon, title, description, action, compact = false }: EmptyStateProps) {
  return (
    <div className={`empty-state${compact ? ' empty-state--compact' : ''}`}>
      <span className="empty-state__icon" aria-hidden="true">
        <Icon size={compact ? 20 : 26} strokeWidth={1.5} />
      </span>
      <div>
        <h3 className="empty-state__title">{title}</h3>
        {description && <p className="empty-state__text">{description}</p>}
        {action && <div className="empty-state__action">{action}</div>}
      </div>
    </div>
  );
}
