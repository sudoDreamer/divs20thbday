import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  ChevronDown,
  Code2,
  Gift,
  History,
  LogOut,
  Search,
  Settings,
  X,
} from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { useApp } from '../app/AppContext';
import { pauseAllMedia } from '../lib/media';
import Brand from './Brand';
import Artwork from './Artwork';
import ProfileSettings from '../features/profiles/ProfileSettings';

export default function Header() {
  const { movies, user, activeProfile, profiles, selectProfile, clearProgress } = useApp();
  const [scrolled, setScrolled] = useState(window.scrollY > 30);
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [lineup, setLineup] = useState(false);
  const [cleared, setCleared] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 30);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    setMenu(false);
  }, [location.pathname]);
  const prefs = activeProfile ? user.profiles[activeProfile.id].prefs : undefined;
  return (
    <>
      <header
        className={`site-header ${scrolled || location.pathname !== '/browse' ? 'header-solid' : ''}`}
      >
        <Brand />
        <nav className="main-nav" aria-label="Main navigation">
          <NavLink
            to="/browse"
            end
            className={location.pathname === '/browse' && !location.search ? 'active' : ''}
          >
            Home
          </NavLink>
          <Link
            className={location.search === '?category=family' ? 'active' : ''}
            to="/browse?category=family"
          >
            Family
          </Link>
          <Link
            className={location.search === '?category=friends' ? 'active' : ''}
            to="/browse?category=friends"
          >
            Friends
          </Link>
          <NavLink to="/my-list">My List</NavLink>
        </nav>
        <div className="header-actions">
          <Link className="icon-button" to="/search" aria-label="Search titles">
            <Search size={22} />
          </Link>
          <button
            className="icon-button"
            aria-label="Birthday lineup"
            onClick={() => {
              pauseAllMedia();
              setLineup(true);
            }}
          >
            <Bell size={21} />
          </button>
          <div className="profile-menu-anchor" ref={menuRef}>
            <button
              className="profile-menu-trigger"
              aria-label="Open profile menu"
              aria-expanded={menu}
              onClick={() => setMenu((value) => !value)}
            >
              {activeProfile && (
                <Artwork src={prefs?.avatar || activeProfile.avatar} alt="" eager />
              )}
              <ChevronDown size={15} className={menu ? 'rotate' : ''} />
            </button>
            {menu && (
              <div className="profile-menu">
                <div className="menu-eyebrow">YOUR PROFILES</div>
                {profiles.map((profile) => (
                  <button
                    key={profile.id}
                    onClick={() => {
                      pauseAllMedia();
                      selectProfile(profile.id);
                      setMenu(false);
                      navigate('/browse');
                    }}
                  >
                    <Artwork
                      src={user.profiles[profile.id].prefs.avatar || profile.avatar}
                      alt=""
                    />
                    {user.profiles[profile.id].prefs.name || profile.name}
                    {profile.id === activeProfile?.id && <Check size={15} />}
                  </button>
                ))}
                <hr />
                {import.meta.env.MODE !== 'hosted' && (
                  <Link to="/admin">
                    <Code2 size={17} />
                    Developer Studio
                  </Link>
                )}
                <button
                  onClick={() => {
                    setSettings(true);
                    setMenu(false);
                  }}
                >
                  <Settings size={17} />
                  Manage profiles
                </button>
                <Link to="/finale">
                  <Gift size={17} />
                  Dedication
                </Link>
                <button
                  onClick={() => {
                    clearProgress();
                    setCleared(true);
                  }}
                >
                  <History size={17} />
                  {cleared ? 'Watch history cleared' : 'Reset watch history'}
                </button>
                <Link to="/profiles">
                  <LogOut size={17} />
                  Switch profiles
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
      <ProfileSettings open={settings} onOpenChange={setSettings} />
      <Dialog.Root open={lineup} onOpenChange={setLineup}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-backdrop" />
          <Dialog.Content
            className="lineup-panel"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              document
                .querySelector<HTMLElement>('[aria-label="Birthday lineup"]')
                ?.focus({ preventScroll: true });
            }}
          >
            <Dialog.Close className="icon-button dialog-close" aria-label="Close birthday lineup">
              <X />
            </Dialog.Close>
            <Dialog.Title>Your birthday lineup</Dialog.Title>
            <Dialog.Description className="sr-only">
              All titles and their availability.
            </Dialog.Description>
            <div className="lineup-list">
              {movies.map((movie) => (
                <Link to={`/title/${movie.id}`} key={movie.id} onClick={() => setLineup(false)}>
                  <span className="lineup-number">
                    {String(movie.displayOrder).padStart(2, '0')}
                  </span>
                  <Artwork src={movie.poster} alt="" />
                  <span>
                    <strong>{movie.contributorName}</strong>
                    <small>
                      {movie.status === 'ready' ? 'Ready to watch' : 'Premiere arriving soon'}
                    </small>
                  </span>
                  <ChevronDown size={17} />
                </Link>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
