import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';

interface CoverArtProps {
  url?: string | null;
  alt: string;
  className?: string;
  eager?: boolean;
}

/** Capa do álbum com fallback visual quando a imagem não carrega. */
export function CoverArt({ url, alt, className = '', eager = false }: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const showImage = Boolean(url) && !failed;

  return (
    <span className={`cover-art ${className}`.trim()}>
      {showImage ? (
        <img
          src={url as string}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="cover-art__fallback" role="img" aria-label={`${alt} (capa não disponível)`}>
          <span className="cover-art__grooves" aria-hidden="true" />
          <Disc3 size={28} strokeWidth={1.2} aria-hidden="true" />
          <span className="cover-art__fallback-text">capa não disponível</span>
        </span>
      )}
    </span>
  );
}
