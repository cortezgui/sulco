import { Link } from 'react-router-dom';
import { Compass, Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <section className="not-found">
      <p className="mono-label">ERRO 404 · LADO B</p>
      <h1 className="display-xl">
        Essa faixa <em>não existe</em>.
      </h1>
      <p className="lead">
        O endereço que você tentou abrir saiu de catálogo, mudou de nome ou nunca esteve aqui. Volte para o lado A e continue explorando.
      </p>
      <div className="button-row">
        <Link to="/" className="btn btn--primary">
          <Home size={16} /> Ir para o início
        </Link>
        <Link to="/explorar" className="ghost-btn">
          <Compass size={16} /> Explorar álbuns
        </Link>
      </div>
    </section>
  );
}
