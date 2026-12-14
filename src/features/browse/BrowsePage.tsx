import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Info, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useApp } from '../../app/AppContext';
import { claimMedia } from '../../lib/media';
import { mediaUrl, readyQueue, validProgress } from '../../lib/utils';
import EmptyState from '../../components/EmptyState';
import MovieRail from './MovieRail';
import MovieCard from './MovieCard';

export default function BrowsePage() {
  const { movies, activeProfile, user, site } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const category = params.get('category');
  const state = user.profiles[user.selectedProfile || 'divisha'];
  const profile = activeProfile!;
  const heroArtwork = profile.heroArtwork || site.heroArtwork;
  const heroMobileArtwork = profile.heroMobileArtwork || site.heroMobileArtwork;
  const titleParts = profile.heroTitle.includes(':')
    ? profile.heroTitle.split(/:\s*/, 2)
    : [
        profile.heroTitle.slice(0, profile.heroTitle.lastIndexOf(' ')) || profile.heroTitle,
        profile.heroTitle.includes(' ')
          ? profile.heroTitle.slice(profile.heroTitle.lastIndexOf(' ') + 1)
          : '',
      ];
  const ready = readyQueue(movies);
  const originalRows = Array.from({ length: 4 }, (_, index) =>
    movies.slice(index * 5, index * 5 + 5),
  );
  const video = useRef<HTMLVideoElement>(null);
  const [heroPlaying, setHeroPlaying] = useState(true);
  const [muted, setMuted] = useState(true);
  const [heroFailed, setHeroFailed] = useState(false);
  const reduced = useReducedMotion();
  const showHeroVideo =
    !!site.heroVideo &&
    state.prefs.previewAutoplay &&
    !reduced &&
    !heroFailed &&
    !(navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData;
  const filtered =
    category === 'family' || category === 'friends'
      ? movies.filter((movie) => movie.tags.includes(category))
      : [];
  useEffect(() => {
    document.title = `${state.prefs.name || profile.name}’s birthday originals · ${site.wordmark}`;
  }, [profile.name, state.prefs.name, site.wordmark]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) element.pause();
      },
      { threshold: 0.3 },
    );
    observer.observe(element);
    const hidden = () => {
      if (document.hidden) element.pause();
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', hidden);
      element.pause();
    };
  }, [showHeroVideo]);
  const playAll = () => {
    if (ready.length) navigate(`/watch/${ready[0].id}`);
  };
  if (category === 'family' || category === 'friends')
    return (
      <main className={`collection-page mood-${profile.id}`}>
        <h1>{category === 'family' ? 'Family' : 'Friends'}</h1>
        {filtered.length ? (
          <div className="movie-grid">
            {filtered.map((movie) => (
              <MovieCard key={movie.id} movie={movie} />
            ))}
          </div>
        ) : (
          <EmptyState
            title="No titles here yet"
            action={
              <Link to="/browse" className="btn btn-secondary">
                Browse titles
                <ArrowRight size={17} />
              </Link>
            }
          >
            New titles will appear here as they’re added.
          </EmptyState>
        )}
      </main>
    );
  return (
    <main className={`browse-page mood-${profile.id}`}>
      <section className="hero" aria-label="Featured birthday collection">
        <picture className="hero-art">
          <source media="(max-width: 600px)" srcSet={mediaUrl(heroMobileArtwork)} />
          <img src={mediaUrl(heroArtwork)} alt="" fetchPriority="high" />
        </picture>
        {showHeroVideo && (
          <video
            className="hero-video"
            ref={video}
            src={mediaUrl(site.heroVideo!)}
            autoPlay
            muted={muted}
            loop
            playsInline
            onPlay={(event) => {
              claimMedia(event.currentTarget);
              setHeroPlaying(true);
            }}
            onPause={() => setHeroPlaying(false)}
            onError={() => setHeroFailed(true)}
          />
        )}
        <div className="hero-shade" />
        <div className="hero-content">
          <div className="hero-original">
            <span>{site.wordmark.charAt(0)}</span>
            <span>{profile.heroEyebrow.replace(/^A\s+\S+\s+/i, '')}</span>
          </div>
          <h1 className="hero-title">
            <span>{titleParts[0]}</span>
            {titleParts[1] && <em>{titleParts[1].toLowerCase()}</em>}
          </h1>
          <div className="hero-meta">
            <span className="birthday-pill">{site.age}TH BIRTHDAY</span>
            <span>{movies.length} titles</span>
          </div>
          {profile.heroDescription && <p className="hero-description">{profile.heroDescription}</p>}
          <div className="hero-buttons">
            <button
              className={`btn ${ready.length ? 'btn-primary' : 'btn-upcoming'}`}
              disabled={!ready.length}
              onClick={playAll}
            >
              <Play fill="currentColor" size={22} />
              {ready.length ? 'Play all' : 'Coming soon'}
            </button>
            <button
              className="btn btn-secondary"
              onClick={() =>
                document
                  .getElementById('originals')
                  ?.scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' })
              }
            >
              <Info size={23} />
              Browse titles
            </button>
          </div>
        </div>
        {showHeroVideo && (
          <div className="hero-media-controls">
            <button
              className="icon-button"
              aria-label={heroPlaying ? 'Pause hero preview' : 'Play hero preview'}
              onClick={() => {
                if (video.current?.paused) video.current.play().catch(() => {});
                else video.current?.pause();
              }}
            >
              {heroPlaying ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              className="icon-button"
              aria-label={muted ? 'Unmute hero preview' : 'Mute hero preview'}
              onClick={() => setMuted((value) => !value)}
            >
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          </div>
        )}
      </section>
      <div className="browse-rails" id="originals">
        <section className="originals-collection" aria-label="Your Birthday Originals">
          <h2 className="originals-heading">Your Birthday Originals</h2>
          {originalRows.map((row, index) => (
            <MovieRail
              key={index}
              title={`Birthday Originals ${index * 5 + 1}–${index * 5 + row.length}`}
              movies={row}
              tall={profile.id === 'divv'}
              hideTitle
            />
          ))}
        </section>
        <MovieRail
          title="Continue Watching"
          movies={movies.filter((movie) => {
            const progress = validProgress(movie, state.progress[movie.id]);
            return (
              movie.status === 'ready' && progress && progress.time >= 10 && !progress.completed
            );
          })}
        />
        <MovieRail
          title="Family"
          movies={movies.filter((movie) => movie.tags.includes('family'))}
        />
        <MovieRail
          title="Friends"
          movies={movies.filter((movie) => movie.tags.includes('friends'))}
        />
        <MovieRail
          title="My List"
          movies={movies.filter((movie) => state.saved.includes(movie.id))}
        />
      </div>
      <footer className="site-footer">
        <span className="footer-edition">
          {site.recipient} · {site.age}
        </span>
        <Link to="/finale">Credits</Link>
        <Link to="/profiles">
          Switch profiles <ArrowRight size={14} />
        </Link>
      </footer>
    </main>
  );
}
