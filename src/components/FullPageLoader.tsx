import { Disc3 } from 'lucide-react';

export function FullPageLoader({ label = 'Afinando os pratos…' }: { label?: string }) {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="vinyl-spinner" aria-hidden="true">
        <Disc3 size={30} />
      </span>
      <span>{label}</span>
    </div>
  );
}
