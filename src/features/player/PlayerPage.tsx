import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Movie, ProfilePrefs, Progress } from '../../lib/types';
import { claimMedia } from '../../lib/media';
import { formatTime } from '../../lib/utils';
import './player.css';

export type PlayerPageProps = {
  person: Movie | undefined;
  people: Movie[];
  preferences: ProfilePrefs;
  progress: Progress | undefined;
  onProgress: (id: string, progress: Progress) => void;
  mediaUrl: (path: string) => string;
  wordmark?: string;
  recipient?: string;
  age?: number;
};

type SafariVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type NetworkNavigator = Navigator & { connection?: { saveData?: boolean } };

function firstQuality(person?: Movie): '1080' | '720' {
  const economical =
    typeof window !== 'undefined' &&
    (window.innerWidth <= 768 || (navigator as NetworkNavigator).connection?.saveData);
  return economical && person?.sources['720'] ? '720' : person?.sources['1080'] ? '1080' : '720';
}

function startPosition(search: string, person?: Movie, progress?: Progress) {
  const parameters = new URLSearchParams(search);
  const rawTime = parameters.get('t');
  if (rawTime !== null && rawTime.trim() !== '') {
    const requestedTime = Number(rawTime);
    if (Number.isFinite(requestedTime) && requestedTime >= 0) return requestedTime;
  }
  if (parameters.get('restart') === '1') return 0;
  return progress?.revision === person?.revision &&
    !progress?.completed &&
    Number.isFinite(progress?.time)
    ? Math.max(0, progress?.time || 0)
    : 0;
}

export default function PlayerPage({
  person,
  people,
  preferences,
  progress,
  onProgress,
  mediaUrl,
  wordmark = 'NETFLIX',
  recipient = 'Divisha',
  age = 20,
}: PlayerPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const releaseMediaRef = useRef<(() => void) | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const shouldPlay = useRef(true);
  const lastSaved = useRef(0);
  const completedRef = useRef(new Set<string>());
  const [quality, setQuality] = useState<'1080' | '720'>(() => firstQuality(person));
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(person?.duration || 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [captions, setCaptions] = useState(false);
  const [captionError, setCaptionError] = useState(false);
  const [ended, setEnded] = useState(false);
  const [countdown, setCountdown] = useState(10);
  const [autoplayCanceled, setAutoplayCanceled] = useState(false);
  const [toast, setToast] = useState('');
  const source = person?.sources[quality] || person?.sources['1080'] || person?.sources['720'];
  const available = person?.status === 'ready' && !!source;
  const ready = people
    .filter((movie) => movie.status === 'ready' && (movie.sources['1080'] || movie.sources['720']))
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const currentIndex = ready.findIndex((movie) => movie.id === person?.id);
  const nextMovie = currentIndex >= 0 ? ready[currentIndex + 1] : undefined;
  const activeChapter = person?.chapters.find(
    (chapter) => time >= chapter.start && time < chapter.end,
  );

  const save = useCallback(
    (complete = false, video = videoRef.current) => {
      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
      const id = video.dataset.personId || person?.id;
      const revision = video.dataset.revision || person?.revision;
      if (!id || !revision) return;
      const key = `${id}:${revision}`;
      if (complete || video.ended) completedRef.current.add(key);
      onProgress(id, {
        time: video.currentTime,
        duration: video.duration,
        revision,
        completed: completedRef.current.has(key),
        updatedAt: Date.now(),
      });
      lastSaved.current = Date.now();
    },
    [onProgress, person],
  );
  const saveRef = useRef(save);
  saveRef.current = save;
  const attachVideo = useCallback((video: HTMLVideoElement | null) => {
    const previous = videoRef.current;
    if (!video && previous) {
      // React detaches refs before passive effect cleanup on browser Back.
      saveRef.current(false, previous);
      previous.pause();
      releaseMediaRef.current?.();
      releaseMediaRef.current = null;
    }
    videoRef.current = video;
  }, []);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3000);
  }, []);

  const revealChrome = useCallback(() => {
    setChrome(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => {
      const video = videoRef.current;
      if (video && !video.paused && !pageRef.current?.contains(document.activeElement))
        setChrome(false);
    }, 3000);
  }, []);

  const play = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    setError('');
    try {
      await video.play();
      setBlocked(false);
    } catch (playError) {
      if ((playError as DOMException)?.name === 'AbortError') return;
      setBlocked(true);
      setBuffering(false);
      revealChrome();
    }
  }, [revealChrome]);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void play();
    else video.pause();
    revealChrome();
  }, [play, revealChrome]);

  const seek = useCallback(
    (target: number) => {
      const video = videoRef.current;
      if (!video || !Number.isFinite(video.duration)) return;
      video.currentTime = Math.min(Math.max(0, target), video.duration);
      setTime(video.currentTime);
      revealChrome();
    },
    [revealChrome],
  );

  const toggleFullscreen = useCallback(async () => {
    const page = pageRef.current;
    const video = videoRef.current as SafariVideo | null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (page?.requestFullscreen) await page.requestFullscreen();
      else if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else notify('Fullscreen is unavailable in this browser.');
    } catch {
      if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else notify('Fullscreen is unavailable. You can keep watching here.');
    }
    revealChrome();
  }, [notify, revealChrome]);

  const goBack = useCallback(() => {
    saveRef.current();
    if (location.key === 'default')
      navigate(person ? `/title/${person.id}` : '/browse', { replace: true });
    else navigate(-1);
  }, [location.key, navigate, person]);

  useEffect(() => {
    setQuality(firstQuality(person));
    // Quality is a per-movie choice; chapter navigation preserves that choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person?.id, person?.revision]);

  useEffect(() => {
    pendingSeek.current = startPosition(location.search, person, progress);
    shouldPlay.current = true;
    if (person) completedRef.current.delete(`${person.id}:${person.revision}`);
    setTime(pendingSeek.current);
    setDuration(person?.duration || 0);
    setError('');
    setBlocked(false);
    setEnded(false);
    setCountdown(10);
    setAutoplayCanceled(false);
    setBuffering(true);
    setCaptions(false);
    setCaptionError(false);
    setChrome(true);
    const video = videoRef.current;
    if (video && video.readyState >= 1 && Number.isFinite(video.duration)) {
      video.currentTime = Math.min(pendingSeek.current, Math.max(0, video.duration));
      pendingSeek.current = null;
      setTime(video.currentTime);
      setDuration(video.duration);
      setBuffering(false);
      if (!document.hidden) void play();
      else setBuffering(false);
    }
    // A changed chapter/restart URL is deliberate; progress saves must not reset playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person?.id, person?.revision, location.search, play]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        videoRef.current?.pause();
        saveRef.current();
        setChrome(true);
      }
    };
    const onPageHide = () => saveRef.current();
    const onFullscreen = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      saveRef.current();
      releaseMediaRef.current?.();
      if (hideTimer.current) clearTimeout(hideTimer.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest('input,select,textarea,button,a,[contenteditable="true"]') ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      const key = event.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        event.preventDefault();
        if (!ended) togglePlay();
      } else if (key === 'arrowleft') {
        event.preventDefault();
        seek((videoRef.current?.currentTime || 0) - 10);
      } else if (key === 'arrowright') {
        event.preventDefault();
        seek((videoRef.current?.currentTime || 0) + 10);
      } else if (key === 'm') {
        event.preventDefault();
        setMuted((value) => !value);
        revealChrome();
      } else if (key === 'f') {
        event.preventDefault();
        void toggleFullscreen();
      } else if (key === 'escape' && !document.fullscreenElement) {
        event.preventDefault();
        goBack();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [ended, goBack, revealChrome, seek, toggleFullscreen, togglePlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    video.volume = volume;
  }, [muted, volume]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    for (let index = 0; index < video.textTracks.length; index++)
      video.textTracks[index].mode = captions ? 'showing' : 'hidden';
  }, [captions]);

  useEffect(() => {
    if (!ended || !nextMovie || !preferences.nextAutoplay || autoplayCanceled) return;
    const timer = setInterval(() => {
      if (!document.hidden) setCountdown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [ended, nextMovie?.id, preferences.nextAutoplay, autoplayCanceled]);

  useEffect(() => {
    if (ended && nextMovie && countdown === 0 && preferences.nextAutoplay && !autoplayCanceled)
      navigate(`/watch/${nextMovie.id}`, { replace: true });
  }, [ended, nextMovie, countdown, preferences.nextAutoplay, autoplayCanceled, navigate]);

  const onMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = muted;
    setDuration(video.duration);
    if (pendingSeek.current !== null)
      video.currentTime = Math.min(pendingSeek.current, Math.max(0, video.duration));
    setTime(video.currentTime);
    pendingSeek.current = null;
    for (let index = 0; index < video.textTracks.length; index++)
      video.textTracks[index].mode = captions ? 'showing' : 'hidden';
    if (shouldPlay.current && !document.hidden) void play();
    else setBuffering(false);
  };

  const changeQuality = (nextQuality: '1080' | '720') => {
    if (nextQuality === quality) return;
    const video = videoRef.current;
    pendingSeek.current = video?.currentTime || 0;
    shouldPlay.current = video ? !video.paused : true;
    setBuffering(true);
    setQuality(nextQuality);
    revealChrome();
  };

  const retry = () => {
    const video = videoRef.current;
    if (!video) return;
    pendingSeek.current = video.currentTime || time;
    shouldPlay.current = true;
    setError('');
    setBuffering(true);
    video.load();
  };

  const replay = () => {
    if (person) completedRef.current.delete(`${person.id}:${person.revision}`);
    setEnded(false);
    setAutoplayCanceled(false);
    setCountdown(10);
    seek(0);
    void play();
  };

  if (!available) {
    return (
      <main className="player-page">
        <div className="player-top">
          <Link
            className="pf-icon"
            to={person ? `/title/${person.id}` : '/browse'}
            aria-label="Back to collection"
          >
            <ArrowLeft />
          </Link>
        </div>
        <section className="player-pending">
          {person && (
            <img
              className="player-pending-art"
              src={mediaUrl(person.backdrop || person.poster)}
              alt=""
            />
          )}
          <div className="player-pending-copy">
            <p className="player-eyebrow">
              <span>{wordmark.charAt(0)}</span> A {age}th birthday original
            </p>
            <h1>{person ? 'Coming soon' : 'Title unavailable'}</h1>
            <p>
              {person
                ? `${person.contributorName}’s video isn’t available yet.`
                : 'Choose another title from the collection.'}
            </p>
            <div className="player-actions">
              <Link className="player-action" to={person ? `/title/${person.id}` : '/browse'}>
                <ArrowLeft size={17} />
                {person ? 'Title details' : 'Browse titles'}
              </Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main
      ref={pageRef}
      className={`player-page${!chrome && playing && !ended && !error ? ' player-chrome-hidden' : ''}`}
      onPointerMove={revealChrome}
      onTouchStart={revealChrome}
      onFocusCapture={revealChrome}
      aria-label={`${person.movieTitle} video player`}
    >
      <video
        key={`${person.id}-${quality}`}
        ref={attachVideo}
        data-person-id={person.id}
        data-revision={person.revision}
        className="player-video"
        src={mediaUrl(source!)}
        poster={mediaUrl(person.backdrop || person.poster)}
        playsInline
        crossOrigin="anonymous"
        preload="metadata"
        onClick={togglePlay}
        onDoubleClick={() => void toggleFullscreen()}
        onLoadedMetadata={onMetadata}
        onCanPlay={() => setBuffering(false)}
        onWaiting={() => setBuffering(true)}
        onSeeking={() => setBuffering(true)}
        onSeeked={() => setBuffering(false)}
        onPlay={(event) => {
          releaseMediaRef.current?.();
          releaseMediaRef.current = claimMedia(event.currentTarget);
          setPlaying(true);
          setBlocked(false);
          setBuffering(false);
          revealChrome();
        }}
        onPause={(event) => {
          setPlaying(false);
          setChrome(true);
          if (!event.currentTarget.ended) saveRef.current(false, event.currentTarget);
        }}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          setTime(video.currentTime);
          if (Date.now() - lastSaved.current > 5000) saveRef.current(false, video);
        }}
        onEnded={(event) => {
          saveRef.current(true, event.currentTarget);
          setPlaying(false);
          setEnded(true);
          setBuffering(false);
          setCountdown(10);
          setChrome(true);
        }}
        onError={() => {
          setBuffering(false);
          setError(
            'The movie couldn’t load. Your place is saved. Check the connection and try again.',
          );
          setChrome(true);
        }}
        onVolumeChange={(event) => {
          setMuted(event.currentTarget.muted);
          setVolume(event.currentTarget.volume);
        }}
        aria-label={`${person.contributorName}’s birthday wish`}
      >
        {person.captions && (
          <track
            kind="captions"
            src={mediaUrl(person.captions)}
            srcLang="en"
            label="Captions"
            onError={() => {
              setCaptionError(true);
              setCaptions(false);
              notify('Captions are unavailable for this wish.');
            }}
          />
        )}
      </video>

      {!ended && (
        <>
          <header className="player-top">
            <button className="pf-icon" onClick={goBack} aria-label="Back to browsing">
              <ArrowLeft />
            </button>
            <div className="player-top-copy">
              <p>
                {age}th birthday original · {person.contributorName}
              </p>
              <h1>{person.movieTitle}</h1>
            </div>
          </header>
          {buffering && !error && !blocked && (
            <div className="player-center-status" role="status">
              <div className="player-spinner" />
              <span className="player-buffer-copy">Loading…</span>
            </div>
          )}
          {!playing && !buffering && !error && (
            <div className="player-center-status">
              <button
                className="player-play-trigger"
                onClick={() => void play()}
                aria-label={blocked ? 'Start video playback' : 'Play video'}
              >
                <Play fill="currentColor" />
              </button>
              {blocked && (
                <p className="player-buffer-copy" style={{ marginTop: 18 }}>
                  Press play to continue
                </p>
              )}
            </div>
          )}
          {error && (
            <div className="player-center-status">
              <div className="player-error" role="alert">
                <h2>Let’s try that again.</h2>
                <p>{error}</p>
                <div className="player-actions">
                  <button className="player-action" onClick={retry}>
                    <RotateCw size={16} />
                    Retry
                  </button>
                  <button className="player-action secondary" onClick={goBack}>
                    Back to browsing
                  </button>
                </div>
              </div>
            </div>
          )}
          <div
            ref={controlsRef}
            className="player-controls"
            onFocusCapture={() => {
              setChrome(true);
              if (hideTimer.current) clearTimeout(hideTimer.current);
            }}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) revealChrome();
            }}
          >
            <div className="player-progress-line">
              <span className="player-time" aria-label="Elapsed time">
                {formatTime(time)}
              </span>
              <input
                className="player-range"
                type="range"
                aria-label="Seek movie"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(time, duration || 1)}
                onChange={(event) => seek(Number(event.target.value))}
                style={
                  {
                    '--range-progress': `${duration ? (time / duration) * 100 : 0}%`,
                  } as CSSProperties
                }
              />
              <span className="player-time" aria-label="Remaining time">
                -{formatTime(Math.max(0, duration - time))}
              </span>
            </div>
            <div className="player-control-row">
              <button
                className="pf-icon"
                onClick={togglePlay}
                aria-label={playing ? 'Pause' : 'Play'}
              >
                {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              </button>
              <button
                className="pf-icon"
                onClick={() => seek(time - 10)}
                aria-label="Rewind 10 seconds"
                title="Rewind 10 seconds"
              >
                <RotateCcw />
              </button>
              <button
                className="pf-icon"
                onClick={() => seek(time + 10)}
                aria-label="Forward 10 seconds"
                title="Forward 10 seconds"
              >
                <RotateCw />
              </button>
              <div className="player-volume">
                <button
                  className="pf-icon"
                  onClick={() => setMuted((value) => !value)}
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? <VolumeX /> : <Volume2 />}
                </button>
                <input
                  className="player-range"
                  type="range"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.01}
                  value={muted ? 0 : volume}
                  onChange={(event) => {
                    setVolume(Number(event.target.value));
                    setMuted(false);
                  }}
                  style={{ '--range-progress': `${muted ? 0 : volume * 100}%` } as CSSProperties}
                />
              </div>
              <div className="player-control-right">
                {person.chapters.length > 0 && (
                  <select
                    className="player-select player-chapter-select"
                    aria-label="Movie chapters"
                    value={activeChapter?.id || ''}
                    onChange={(event) => {
                      const chapter = person.chapters.find(
                        (item) => item.id === event.target.value,
                      );
                      if (chapter) seek(chapter.start);
                    }}
                  >
                    <option value="" disabled>
                      Chapters
                    </option>
                    {person.chapters.map((chapter) => (
                      <option key={chapter.id} value={chapter.id}>
                        {chapter.title}
                      </option>
                    ))}
                  </select>
                )}
                {person.captions && (
                  <label
                    className="player-caption-label"
                    title={captionError ? 'Captions unavailable' : 'Toggle captions'}
                  >
                    <input
                      type="checkbox"
                      checked={captions}
                      disabled={captionError}
                      onChange={(event) => setCaptions(event.target.checked)}
                    />
                    <span>CC</span>
                  </label>
                )}
                <select
                  className="player-select"
                  value={quality}
                  aria-label="Video quality"
                  onChange={(event) => changeQuality(event.target.value as '1080' | '720')}
                >
                  {person.sources['1080'] && <option value="1080">1080p</option>}
                  {person.sources['720'] && <option value="720">720p</option>}
                </select>
                <button
                  className="pf-icon"
                  onClick={() => void toggleFullscreen()}
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                >
                  {fullscreen ? <Minimize /> : <Maximize />}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {ended && (
        <section
          className="player-upnext"
          aria-label={nextMovie ? 'Up next' : 'End of the birthday collection'}
        >
          <div className="player-upnext-inner">
            <img
              className="player-upnext-art"
              src={mediaUrl(nextMovie?.poster || person.poster)}
              alt=""
            />
            <div>
              <p className="player-upnext-kicker">
                {nextMovie ? 'Up next' : 'Collection complete'}
              </p>
              <h2>{nextMovie?.movieTitle || `${recipient}’s birthday finale`}</h2>
              <p className="player-upnext-description">
                {nextMovie ? nextMovie.contributorName : 'View the dedication and credits.'}
              </p>
              {nextMovie && preferences.nextAutoplay && !autoplayCanceled && (
                <p className="player-upnext-count" aria-live="off">
                  Playing in {countdown} seconds
                </p>
              )}
              <div className="player-actions">
                <button
                  className="player-action"
                  onClick={() =>
                    navigate(nextMovie ? `/watch/${nextMovie.id}` : '/finale', { replace: true })
                  }
                >
                  {nextMovie ? <Play size={17} fill="currentColor" /> : <ArrowRight size={17} />}
                  {nextMovie ? 'Play now' : 'The birthday finale'}
                </button>
                {nextMovie && preferences.nextAutoplay && !autoplayCanceled && (
                  <button
                    className="player-action secondary"
                    onClick={() => setAutoplayCanceled(true)}
                  >
                    <Check size={15} />
                    Cancel autoplay
                  </button>
                )}
              </div>
              <button className="player-upnext-secondary" onClick={replay}>
                Watch this wish again
              </button>
              <button className="player-upnext-secondary" onClick={() => navigate('/browse')}>
                Back to browsing
              </button>
            </div>
          </div>
        </section>
      )}
      {toast && (
        <div className="player-live-status" role="status">
          {toast}
        </div>
      )}
    </main>
  );
}
