import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { FullPageLoader } from './components/FullPageLoader';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { ExplorePage } from './pages/ExplorePage';
import { AlbumPage } from './pages/AlbumPage';
import { ArtistPage } from './pages/ArtistPage';
import { ListsPage } from './pages/ListsPage';
import { ListDetailPage } from './pages/ListDetailPage';
import { CommunityPage } from './pages/CommunityPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { TransparencyPage } from './pages/TransparencyPage';
import { FeedPage } from './pages/FeedPage';
import { DiaryPage } from './pages/DiaryPage';
import { StatsPage } from './pages/StatsPage';
import { LibraryPage } from './pages/LibraryPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ConfirmEmailPage } from './pages/ConfirmEmailPage';
import { NotFoundPage } from './pages/NotFoundPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <FullPageLoader label="Verificando sua sessão…" />;
  if (!user) {
    return <Navigate to="/entrar" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <>{children}</>;
}

function OwnProfile() {
  const { user } = useAuth();
  return <Navigate to={user ? `/u/${user.username}` : '/'} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<LandingPage />} />
        <Route path="explorar" element={<ExplorePage />} />
        <Route path="album/:slug" element={<AlbumPage />} />
        <Route path="artista/:slug" element={<ArtistPage />} />
        <Route path="listas" element={<ListsPage />} />
        <Route path="listas/:id" element={<ListDetailPage />} />
        <Route path="comunidade" element={<CommunityPage />} />
        <Route path="u/:username" element={<ProfilePage />} />
        <Route path="busca" element={<SearchPage />} />
        <Route path="catalogo-fontes" element={<TransparencyPage />} />
        <Route path="entrar" element={<LoginPage />} />
        <Route path="criar-conta" element={<RegisterPage />} />
        <Route path="esqueci-senha" element={<ForgotPasswordPage />} />
        <Route path="redefinir-senha" element={<ResetPasswordPage />} />
        <Route path="confirmar-email" element={<ConfirmEmailPage />} />
        <Route
          path="feed"
          element={
            <RequireAuth>
              <FeedPage />
            </RequireAuth>
          }
        />
        <Route
          path="diario"
          element={
            <RequireAuth>
              <DiaryPage />
            </RequireAuth>
          }
        />
        <Route
          path="estatisticas"
          element={
            <RequireAuth>
              <StatsPage />
            </RequireAuth>
          }
        />
        <Route
          path="biblioteca"
          element={
            <RequireAuth>
              <LibraryPage />
            </RequireAuth>
          }
        />
        <Route
          path="favoritos"
          element={
            <RequireAuth>
              <LibraryPage initialTab="favorites" />
            </RequireAuth>
          }
        />
        <Route
          path="perfil"
          element={
            <RequireAuth>
              <OwnProfile />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
