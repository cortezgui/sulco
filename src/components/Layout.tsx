import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  BookOpenCheck,
  Compass,
  Database,
  Heart,
  Home,
  Library,
  ListMusic,
  LogIn,
  LogOut,
  Search,
  Sparkles,
  UserRound,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { errorMessage } from '../lib/api';
import { Avatar } from './Avatar';
import { Logo } from './Logo';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

const discoverNav = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/explorar', label: 'Explorar', icon: Compass },
  { to: '/listas', label: 'Listas', icon: ListMusic },
  { to: '/comunidade', label: 'Comunidade', icon: Users },
];

const personalNav = [
  { to: '/feed', label: 'Feed', icon: Sparkles },
  { to: '/diario', label: 'Diário', icon: BookOpenCheck },
  { to: '/estatisticas', label: 'Estatísticas', icon: BarChart3 },
  { to: '/biblioteca', label: 'Biblioteca', icon: Library },
];

function SearchForm({ variant = 'topbar' }: { variant?: 'topbar' | 'mobile' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [term, setTerm] = useState('');

  useEffect(() => {
    if (location.pathname === '/busca') {
      const q = new URLSearchParams(location.search).get('q') ?? '';
      setTerm(q);
    }
  }, [location.pathname, location.search]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = term.trim();
    if (!q) {
      navigate('/busca');
      return;
    }
    navigate(`/busca?q=${encodeURIComponent(q)}`);
  }

  return (
    <form className={`search-form search-form--${variant}`} role="search" onSubmit={submit}>
      <Search size={17} aria-hidden="true" />
      <input
        type="search"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        placeholder="Busque álbuns, artistas, listas…"
        aria-label="Buscar no Sulco"
        autoComplete="off"
      />
      <button type="submit" className="search-form__submit" aria-label="Buscar">
        Buscar
      </button>
    </form>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await logout();
      toast('Você saiu da sua conta. Até logo!', 'info');
      navigate('/');
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="app-shell">
      <ScrollToTop />
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>

      <aside className="sidebar" aria-label="Navegação principal">
        <div className="sidebar__brand">
          <Logo />
          <p className="sidebar__tagline">sua vida em discos</p>
        </div>

        <nav className="sidebar__nav">
          <p className="mono-label sidebar__section">DESCUBRA</p>
          {discoverNav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
              <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}

          {user ? (
            <>
              <p className="mono-label sidebar__section">MINHA MÚSICA</p>
              {personalNav.map((item) => (
                <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                  <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              ))}
              <NavLink to="/favoritos" className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
                <Heart size={18} strokeWidth={1.7} aria-hidden="true" />
                <span>Favoritos</span>
              </NavLink>
            </>
          ) : (
            <div className="sidebar__invite">
              <span className="mono-label">COMECE AGORA</span>
              <p>Registre audições, dê estrelas e monte listas. Leva menos de um minuto.</p>
              <Link to="/criar-conta" className="btn btn--primary btn--sm btn--block">
                Criar minha conta
              </Link>
              <Link to="/entrar" className="ghost-btn ghost-btn--sm btn--block">
                Já tenho conta
              </Link>
            </div>
          )}

          <p className="mono-label sidebar__section">TRANSPARÊNCIA</p>
          <NavLink to="/catalogo-fontes" className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}>
            <Database size={18} strokeWidth={1.7} aria-hidden="true" />
            <span>Catálogo e fontes</span>
          </NavLink>
        </nav>

        <div className="sidebar__bottom">
          {user ? (
            <div className="sidebar-user">
              <Link to={`/u/${user.username}`} className="sidebar-user__identity">
                <Avatar name={user.displayName} color={user.avatarColor} src={user.avatarUrl} size="sm" />
                <span>
                  <strong>{user.displayName}</strong>
                  <small>@{user.username}</small>
                </span>
              </Link>
              <button type="button" className="icon-btn" onClick={handleLogout} disabled={loggingOut} aria-label="Sair da conta" title="Sair">
                <LogOut size={17} />
              </button>
            </div>
          ) : (
            <div className="sidebar__auth">
              <Link to="/entrar" className="btn btn--primary btn--sm btn--block">
                <LogIn size={15} /> Entrar
              </Link>
            </div>
          )}
          <p className="sidebar__fineprint">Dados de demonstração são sintéticos. Capas via Deezer CDN.</p>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar">
          <div className="topbar__mobile-brand">
            <Logo compact />
          </div>
          <SearchForm />
          <div className="topbar__actions">
            {user ? (
              <>
                <Link to="/explorar" className="btn btn--primary btn--sm topbar__cta">
                  <Sparkles size={15} /> Descobrir discos
                </Link>
                <Link to={`/u/${user.username}`} className="topbar__avatar" aria-label={`Perfil de ${user.displayName}`}>
                  <Avatar name={user.displayName} color={user.avatarColor} src={user.avatarUrl} size="sm" />
                </Link>
              </>
            ) : (
              <>
                <Link to="/entrar" className="ghost-btn ghost-btn--sm topbar__login">
                  Entrar
                </Link>
                <Link to="/criar-conta" className="btn btn--primary btn--sm">
                  Criar conta
                </Link>
              </>
            )}
          </div>
        </header>

        <main id="conteudo" className="content">
          <Outlet />
        </main>

        <footer className="site-footer">
          <div>
            <Logo compact />
            <p>Cada álbum deixa um sulco. Catálogo com fontes verificáveis, dados de usuários separados e nenhum áudio redistribuído.</p>
          </div>
          <nav aria-label="Links do rodapé">
            <Link to="/catalogo-fontes">Catálogo e fontes</Link>
            <Link to="/explorar">Explorar</Link>
            <Link to="/listas">Listas</Link>
            <Link to="/comunidade">Comunidade</Link>
          </nav>
        </footer>
      </div>

      <nav className="mobile-nav" aria-label="Navegação móvel">
        <NavLink to="/" end className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
          <Home size={20} />
          <span>Início</span>
        </NavLink>
        <NavLink to="/explorar" className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
          <Compass size={20} />
          <span>Explorar</span>
        </NavLink>
        <NavLink to="/busca" className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
          <Search size={20} />
          <span>Busca</span>
        </NavLink>
        <NavLink to="/listas" className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
          <ListMusic size={20} />
          <span>Listas</span>
        </NavLink>
        {user ? (
          <NavLink to="/diario" className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
            <BookOpenCheck size={20} />
            <span>Diário</span>
          </NavLink>
        ) : (
          <NavLink to="/entrar" className={({ isActive }) => `mobile-nav__item${isActive ? ' is-active' : ''}`}>
            <UserRound size={20} />
            <span>Entrar</span>
          </NavLink>
        )}
      </nav>
    </div>
  );
}
