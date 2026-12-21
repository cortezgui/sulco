import { useEffect } from 'react';

/** Atualiza o título do documento por página. */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Sulco` : 'Sulco — sua vida em discos';
    return () => {
      document.title = 'Sulco — sua vida em discos';
    };
  }, [title]);
}
