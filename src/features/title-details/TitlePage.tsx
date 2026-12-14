import { useEffect, useRef } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Gift,
  Images,
  Play,
  Plus,
  RotateCcw,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { pauseAllMedia } from '../../lib/media';
import { formatTime, runtimeLabel, validProgress } from '../../lib/utils';
import Artwork from '../../components/Artwork';
import EmptyState from '../../components/EmptyState';

export default function TitlePage({ modal = false }: { modal?: boolean }) {
  const { personId } = useParams();
  const { movies, user, site, toggleSaved, toggleLiked } = useApp();
  const movie = movies.find((item) => item.id === personId);
  const navigate = useNavigate();
  const location = useLocation();
  const previousFocus = useRef(document.activeElement as HTMLElement | null);
  const state = user.profiles[user.selectedProfile || 'divisha'];
  const close = () => {
    if (modal && location.state?.backgroundLocation) navigate(-1);
    else navigate('/browse');
  };
  useEffect(() => {
    pauseAllMedia();
    if (movie) document.title = `${movie.movieTitle} · ${site.wordmark}`;
  }, [movie, site.wordmark]);
  if (!movie)
    return (
      <main className="collection-page">
        <EmptyState
          eyebrow=""
          title="Title unavailable"
          action={
            <Link to="/browse" className="btn btn-primary">
              Browse titles
            </Link>
          }
        >
          Choose another title from the collection.
        </EmptyState>
      </main>
    );
  const progress = validProgress(movie, state.progress[movie.id]);
  const saved = state.saved.includes(movie.id);
  const liked = state.liked.includes(movie.id);
  const content = (
    <>
      <div className="detail-art">
        <Artwork src={movie.backdrop || movie.poster} alt={movie.movieTitle} eager />
        <div className="detail-art-shade" />
        <div className="detail-art-title">
          <div className="detail-original">
            <span>N</span>BIRTHDAY ORIGINAL
          </div>
          {modal ? (
            <Dialog.Title className="detail-title-art">{movie.movieTitle}</Dialog.Title>
          ) : (
            <h1 className="detail-title-art">{movie.movieTitle}</h1>
          )}
          <div className="detail-play-actions">
            <button
              className={`btn ${movie.status === 'ready' ? 'btn-primary' : 'btn-upcoming'}`}
              disabled={movie.status !== 'ready'}
              onClick={() => navigate(`/watch/${movie.id}`)}
            >
              {movie.status === 'ready' ? (
                <Play fill="currentColor" size={20} />
              ) : (
                <Gift size={20} />
              )}
              {movie.status !== 'ready'
                ? 'Premiere arriving soon'
                : progress && !progress.completed && progress.time >= 10
                  ? 'Resume'
                  : 'Play'}
            </button>
            <button
              className="icon-button"
              onClick={() => toggleSaved(movie.id)}
              aria-label={saved ? 'Remove from My List' : 'Add to My List'}
              aria-pressed={saved}
            >
              {saved ? <Check /> : <Plus />}
            </button>
            <button
              className="icon-button"
              aria-label="Like this original"
              aria-pressed={liked}
              onClick={() => toggleLiked(movie.id)}
            >
              <ThumbsUp size={20} fill={liked ? 'currentColor' : 'none'} />
            </button>
          </div>
        </div>
      </div>
      <div className="detail-copy">
        <div className="detail-main">
          <div className="detail-meta">
            <span>{site.age}TH BIRTHDAY</span>
            {movie.status === 'ready' && <span>{runtimeLabel(movie.duration)}</span>}
            <span className="quality-badge">ORIGINAL</span>
          </div>
          {modal ? (
            <Dialog.Description className="detail-synopsis">{movie.synopsis}</Dialog.Description>
          ) : (
            <p className="detail-synopsis">{movie.synopsis}</p>
          )}
          {progress && !progress.completed && movie.status === 'ready' && (
            <div className="detail-resume">
              <span>
                {formatTime(progress.time)} of {formatTime(movie.duration)}
              </span>
              <button
                className="text-button"
                onClick={() => navigate(`/watch/${movie.id}?restart=1`)}
              >
                <RotateCcw size={14} />
                Start over
              </button>
            </div>
          )}
        </div>
        <aside className="detail-facts">
          <p>
            <span>From:</span> {movie.contributorName}
          </p>
          {movie.relationship && (
            <p>
              <span>Your:</span> {movie.relationship}
            </p>
          )}
        </aside>
      </div>
      {movie.chapters.length > 0 && (
        <section className="detail-chapters">
          <div className="detail-section-heading">
            <h2>Chapters</h2>
            <span>{movie.chapters.length} chapters</span>
          </div>
          {movie.chapters.map((chapter, index) => (
            <button
              key={chapter.id}
              className="chapter-row"
              onClick={() => navigate(`/watch/${movie.id}?t=${Math.floor(chapter.start)}`)}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <span>
                {chapter.title}
                <small>{chapter.type === 'photo' ? 'Photo' : 'Video'}</small>
              </span>
              <span>{formatTime(chapter.end - chapter.start)}</span>
              <Play size={17} />
            </button>
          ))}
        </section>
      )}
      <section className="detail-gallery">
        <div className="detail-section-heading">
          <h2>Photos</h2>
          <Images size={20} />
        </div>
        {movie.photos.length ? (
          <>
            <div className="detail-photo-strip">
              {movie.photos.slice(0, 4).map((photo, index) => (
                <Link key={photo.src} to={`/title/${movie.id}/photos?photo=${index}`}>
                  <Artwork src={photo.thumbnail} alt={photo.caption || `Memory ${index + 1}`} />
                </Link>
              ))}
            </div>
            <Link className="text-button" to={`/title/${movie.id}/photos`}>
              View all {movie.photos.length} photos
              <ArrowRight size={16} />
            </Link>
          </>
        ) : (
          <div className="photo-pending">
            <span className="photo-pending-icon">
              <Images size={28} strokeWidth={1} />
            </span>
            <div>
              <h3>No photos yet.</h3>
            </div>
          </div>
        )}
      </section>
    </>
  );
  return modal ? (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-backdrop" />
        <Dialog.Content
          className="title-dialog"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            previousFocus.current?.isConnected &&
              previousFocus.current.focus({ preventScroll: true });
          }}
        >
          <Dialog.Close className="icon-button dialog-close" aria-label="Close title details">
            <X />
          </Dialog.Close>
          {content}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  ) : (
    <main className="title-standalone">
      <button className="text-button detail-back" onClick={close}>
        <ArrowLeft size={18} />
        Back to browse
      </button>
      <div className="title-dialog standalone-dialog">{content}</div>
    </main>
  );
}
