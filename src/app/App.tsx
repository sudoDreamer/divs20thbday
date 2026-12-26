import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import type { Location } from 'react-router-dom';
import { useApp } from './AppContext';
import { mediaUrl, validProgress } from '../lib/utils';
import { pauseAllMedia } from '../lib/media';
import Header from '../components/Header';
import IntroPage from '../features/profiles/IntroPage';
import ProfilesPage from '../features/profiles/ProfilesPage';
import BrowsePage from '../features/browse/BrowsePage';
import LibraryPage from '../features/browse/LibraryPage';
import TitlePage from '../features/title-details/TitlePage';
const PlayerPage = lazy(() => import('../features/player/PlayerPage'));
const GalleryPage = lazy(() => import('../features/gallery/GalleryPage'));
const FinalePage = lazy(() => import('../features/finale/FinalePage'));
const AdminPage =
  import.meta.env.MODE === 'hosted' ? null : lazy(() => import('../features/admin/AdminPage'));

function RequireProfile({ children }: { children: ReactNode }) {
  const { activeProfile } = useApp();
  const location = useLocation();
  return activeProfile ? (
    children
  ) : (
    <Navigate
      to={`/profiles?next=${encodeURIComponent(location.pathname + location.search)}`}
      replace
    />
  );
}
function Layout({ children }: { children: ReactNode }) {
  const { activeProfile } = useApp();
  return (
    <div className={`profile-experience theme-${activeProfile?.id || 'divisha'}`}>
      <Header />
      {children}
    </div>
  );
}
function PlayerRoute() {
  const { personId } = useParams();
  const { movies, user, saveProgress, site } = useApp();
  const person = movies.find((movie) => movie.id === personId);
  const state = user.profiles[user.selectedProfile || 'divisha'];
  return (
    <PlayerPage
      person={person}
      people={movies}
      preferences={state.prefs}
      progress={person ? validProgress(person, state.progress[person.id]) : undefined}
      onProgress={saveProgress}
      mediaUrl={mediaUrl}
      wordmark={site.wordmark}
      age={site.age}
      recipient={site.recipient}
    />
  );
}
function GalleryRoute() {
  const { personId } = useParams();
  const { movies, site } = useApp();
  return (
    <GalleryPage
      person={movies.find((movie) => movie.id === personId)}
      mediaUrl={mediaUrl}
      wordmark={site.wordmark}
      recipient={site.recipient}
    />
  );
}
function FinaleRoute() {
  const { movies, site } = useApp();
  return (
    <FinalePage
      people={movies}
      dedication={site.dedication}
      photos={site.finalePhotos}
      music={site.finaleMusic}
      mediaUrl={mediaUrl}
      recipient={site.recipient}
      age={site.age}
      wordmark={site.wordmark}
    />
  );
}
const scrollPositions = new Map<string, number>();
function ScrollRestoration({ location }: { location: Location }) {
  const key = location.key;
  const current = useRef(key);
  useLayoutEffect(() => {
    current.current = key;
    window.scrollTo({ top: scrollPositions.get(key) || 0, behavior: 'instant' });
    return () => {
      scrollPositions.set(key, window.scrollY);
    };
  }, [key]);
  useEffect(() => {
    const save = () => scrollPositions.set(current.current, window.scrollY);
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);
  return null;
}
export default function App() {
  const location = useLocation();
  const background = (location.state as { backgroundLocation?: Location } | null)
    ?.backgroundLocation;
  const shown = background || location;
  useEffect(() => {
    pauseAllMedia();
  }, [location.pathname]);
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <ScrollRestoration location={shown} />
      <div id="main-content" tabIndex={-1}>
        <Suspense
          fallback={
            <main className="app-loading">
              <span className="loading-spinner" />
              <p>A little birthday magic…</p>
            </main>
          }
        >
          <Routes location={shown}>
            <Route path="/" element={<IntroPage />} />
            <Route path="/profiles" element={<ProfilesPage />} />
            {AdminPage && <Route path="/admin" element={<AdminPage />} />}
            <Route
              path="/browse"
              element={
                <RequireProfile>
                  <Layout>
                    <BrowsePage />
                  </Layout>
                </RequireProfile>
              }
            />
            <Route
              path="/search"
              element={
                <RequireProfile>
                  <Layout>
                    <LibraryPage mode="search" />
                  </Layout>
                </RequireProfile>
              }
            />
            <Route
              path="/my-list"
              element={
                <RequireProfile>
                  <Layout>
                    <LibraryPage mode="saved" />
                  </Layout>
                </RequireProfile>
              }
            />
            <Route
              path="/title/:personId"
              element={
                <RequireProfile>
                  <Layout>
                    <TitlePage />
                  </Layout>
                </RequireProfile>
              }
            />
            <Route
              path="/title/:personId/photos"
              element={
                <RequireProfile>
                  <GalleryRoute />
                </RequireProfile>
              }
            />
            <Route
              path="/watch/:personId"
              element={
                <RequireProfile>
                  <PlayerRoute />
                </RequireProfile>
              }
            />
            <Route
              path="/finale"
              element={
                <RequireProfile>
                  <FinaleRoute />
                </RequireProfile>
              }
            />
            <Route
              path="*"
              element={
                <main className="not-found">
                  <span className="eyebrow">A SMALL PLOT TWIST</span>
                  <h1>This page wandered off.</h1>
                  <p>Your birthday originals are right where you left them.</p>
                  <Link to="/browse" className="btn btn-primary">
                    Back to your world
                  </Link>
                </main>
              }
            />
          </Routes>
          {background && (
            <Routes>
              <Route
                path="/title/:personId"
                element={
                  <RequireProfile>
                    <TitlePage modal />
                  </RequireProfile>
                }
              />
            </Routes>
          )}
        </Suspense>
      </div>
    </>
  );
}
