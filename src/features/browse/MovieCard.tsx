import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Gift, Play, Plus, ThumbsUp } from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import { useApp } from '../../app/AppContext';
import type { Movie } from '../../lib/types';
import { mediaUrl, runtimeLabel, validProgress } from '../../lib/utils';
import { claimMedia } from '../../lib/media';
import Artwork from '../../components/Artwork';

export default function MovieCard({
  movie,
  tall = false,
  rank,
}: {
  movie: Movie;
  tall?: boolean;
  rank?: number;
}) {
  const { user, toggleSaved, toggleLiked } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const id = useId();
  const tile = useRef<HTMLElement>(null);
  const enterTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const exitTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [expanded, setExpanded] = useState(false);
  const [preview, setPreview] = useState(false);
  const [rect, setRect] = useState({ left: 0, top: 0, width: 0 });
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  const state = user.profiles[user.selectedProfile || 'divisha'];
  const saved = state.saved.includes(movie.id);
  const liked = state.liked.includes(movie.id);
  const progress = validProgress(movie, state.progress[movie.id]);
  const openDetails = () => {
    setExpanded(false);
    navigate(`/title/${movie.id}`, { state: { backgroundLocation: location } });
  };
  const play = () => {
    setExpanded(false);
    movie.status === 'ready' ? navigate(`/watch/${movie.id}`) : openDetails();
  };
  const close = () => {
    clearTimeout(enterTimer.current);
    clearTimeout(exitTimer.current);
    setExpanded(false);
    setPreview(false);
  };
  useEffect(() => {
    const onCard = (event: Event) => {
      if ((event as CustomEvent).detail !== id) close();
    };
    const onHide = () => {
      if (document.hidden) close();
    };
    window.addEventListener('birthday:card', onCard);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearTimeout(enterTimer.current);
      clearTimeout(exitTimer.current);
      window.removeEventListener('birthday:card', onCard);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [id]);
  useEffect(() => {
    if (
      !expanded ||
      !movie.preview ||
      !state.prefs.previewAutoplay ||
      reduced ||
      (navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData
    )
      return;
    const timer = setTimeout(() => setPreview(true), 250);
    return () => clearTimeout(timer);
  }, [expanded, movie.preview, state.prefs.previewAutoplay, reduced]);
  useEffect(() => {
    const element = video.current;
    if (!element || !preview) return;
    const release = claimMedia(element);
    element.play().catch(() => setPreview(false));
    return () => {
      element.pause();
      release();
    };
  }, [preview]);
  const enter = () => {
    clearTimeout(exitTimer.current);
    if (!window.matchMedia('(hover: hover)').matches) return;
    enterTimer.current = setTimeout(() => {
      const bounds = tile.current?.getBoundingClientRect();
      if (!bounds) return;
      const width = Math.min(bounds.width * (tall ? 1.6 : 1.35), 420, innerWidth - 32);
      setRect({
        width,
        left: Math.max(
          16,
          Math.min(bounds.left - (width - bounds.width) / 2, innerWidth - width - 16),
        ),
        top: Math.max(82, Math.min(bounds.top - 20, innerHeight - width * 0.5625 - 145)),
      });
      window.dispatchEvent(new CustomEvent('birthday:card', { detail: id }));
      setExpanded(true);
    }, 450);
  };
  const leave = () => {
    clearTimeout(enterTimer.current);
    exitTimer.current = setTimeout(close, 100);
  };
  const controls = (
    <>
      <button
        className="icon-button card-play"
        onClick={play}
        aria-label={
          movie.status === 'ready' ? `Play ${movie.movieTitle}` : `View ${movie.movieTitle}`
        }
      >
        {movie.status === 'ready' ? <Play size={19} fill="currentColor" /> : <Gift size={19} />}
      </button>
      <button
        className="icon-button"
        onClick={() => toggleSaved(movie.id)}
        aria-label={
          saved ? `Remove ${movie.movieTitle} from My List` : `Add ${movie.movieTitle} to My List`
        }
        aria-pressed={saved}
      >
        {saved ? <Check size={18} /> : <Plus size={18} />}
      </button>
      <button
        className="icon-button"
        onClick={() => toggleLiked(movie.id)}
        aria-label={`Like ${movie.movieTitle}`}
        aria-pressed={liked}
      >
        <ThumbsUp size={16} fill={liked ? 'currentColor' : 'none'} />
      </button>
      <button
        className="icon-button card-info"
        onClick={openDetails}
        aria-label={`More info about ${movie.movieTitle}`}
      >
        <ChevronDown size={20} />
      </button>
    </>
  );
  return (
    <>
      <article
        ref={tile}
        className={`movie-card ${tall ? 'movie-card-tall' : ''}`}
        onPointerEnter={enter}
        onPointerLeave={leave}
        data-testid="movie-card"
        data-person={movie.id}
      >
        <div className="card-frame">
          <button
            className="card-artwork-button"
            onClick={openDetails}
            aria-label={`Explore ${movie.movieTitle}`}
          >
            <Artwork src={tall ? movie.tallPoster : movie.poster} alt={movie.movieTitle} />
            <span className="card-availability">
              {movie.status === 'ready' ? 'BIRTHDAY ORIGINAL' : 'COMING SOON'}
            </span>
            {progress && !progress.completed && (
              <span className="card-progress">
                <span
                  style={{ width: `${Math.min(100, (progress.time / progress.duration) * 100)}%` }}
                />
              </span>
            )}
          </button>
          {rank !== undefined && (
            <span className="poster-rank" aria-hidden="true">
              {rank}
            </span>
          )}
        </div>
        <div className="card-caption">
          <span>{movie.contributorName}</span>
        </div>
        <div className="card-accessible-actions">{controls}</div>
      </article>
      {expanded &&
        createPortal(
          <div
            className="expanded-card"
            style={rect}
            onPointerEnter={() => clearTimeout(exitTimer.current)}
            onPointerLeave={leave}
          >
            <button
              className="expanded-artwork"
              onClick={openDetails}
              aria-label={`Explore ${movie.movieTitle}`}
            >
              <Artwork src={movie.poster} alt="" eager />
              {preview && movie.preview && (
                <video
                  ref={video}
                  src={mediaUrl(movie.preview)}
                  muted
                  playsInline
                  loop
                  preload="none"
                  aria-hidden="true"
                  onError={() => setPreview(false)}
                />
              )}
            </button>
            <div className="expanded-body">
              <div className="expanded-actions">{controls}</div>
              <h3>{movie.movieTitle}</h3>
              <div className="expanded-meta">
                <span className={movie.status === 'ready' ? 'ready-label' : ''}>
                  {movie.status === 'ready' ? 'Made just for you' : 'Premiere arriving soon'}
                </span>
                {movie.status === 'ready' && <span>{runtimeLabel(movie.duration)}</span>}
                <span className="quality-badge">20</span>
              </div>
              <p>{movie.relationship || 'A wish from someone in your world'}</p>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
