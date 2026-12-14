import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { Movie } from '../../lib/types';
import { claimMedia } from '../../lib/media';
import './finale.css';

export type FinalePageProps = {
  people: Movie[];
  dedication: string;
  photos: string[];
  music?: string;
  mediaUrl: (path: string) => string;
  recipient: string;
  age: number;
  wordmark?: string;
};

export default function FinalePage({
  people,
  dedication,
  photos,
  music,
  mediaUrl,
  recipient,
  age,
  wordmark = 'NETFLIX',
}: FinalePageProps) {
  const reducedMotion = useReducedMotion();
  const [automatic, setAutomatic] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [sound, setSound] = useState(false);
  const [soundError, setSoundError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const releaseMedia = useRef<(() => void) | null>(null);
  const ordered = [...people].sort((a, b) => a.displayOrder - b.displayOrder);
  const firstReady = ordered.find((person) => person.status === 'ready');
  const mosaicPhotos = photos.length
    ? photos
    : ordered
        .flatMap((person) => person.photos.map((photo) => photo.thumbnail || photo.src))
        .slice(0, 24);
  const chapter =
    elapsed < 4
      ? 'intro'
      : elapsed < 10
        ? 'mosaic'
        : elapsed < 18
          ? 'dedication'
          : elapsed < 26
            ? 'credits'
            : 'ending';
  const message =
    dedication.trim() ||
    'Here’s to every version of you. The little girl in the photographs. The person everyone here knows and loves. And all the wonderful things you’re still becoming.';
  const plainMessage = message
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*/g, '')
    .trim();

  useEffect(() => {
    if (reducedMotion) setAutomatic(false);
  }, [reducedMotion]);

  useEffect(() => {
    if (!automatic || paused || elapsed >= 30) return;
    const timer = setInterval(() => {
      if (!document.hidden) setElapsed((current) => Math.min(30, current + 0.5));
    }, 500);
    return () => clearInterval(timer);
  }, [automatic, paused, elapsed >= 30]);

  useEffect(() => {
    const pauseHidden = () => {
      if (document.hidden) {
        audioRef.current?.pause();
        setSound(false);
      }
    };
    document.addEventListener('visibilitychange', pauseHidden);
    return () => {
      audioRef.current?.pause();
      releaseMedia.current?.();
      document.removeEventListener('visibilitychange', pauseHidden);
    };
  }, []);

  useEffect(() => {
    if (elapsed >= 30 && audioRef.current) {
      audioRef.current.pause();
      setSound(false);
    }
  }, [elapsed >= 30]);

  const toggleSound = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (sound) {
      audio.pause();
      setSound(false);
    } else {
      try {
        audio.volume = 0.45;
        await audio.play();
        setSound(true);
        setSoundError(false);
      } catch {
        setSoundError(true);
        setSound(false);
      }
    }
  };

  const replay = () => {
    setElapsed(0);
    setAutomatic(true);
    setPaused(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (audioRef.current) audioRef.current.currentTime = 0;
  };

  const togglePaused = () => {
    if (!paused) audioRef.current?.pause();
    else if (sound) void audioRef.current?.play().catch(() => setSound(false));
    setPaused((value) => !value);
  };

  const intro = (
    <section className="finale-scene" aria-label="Twenty years of you">
      <p className="finale-kicker">A {age}th birthday original</p>
      <h1 className="finale-title">
        {age === 20 ? 'Twenty' : age} years
        <br /> <em>of you.</em>
      </h1>
      <p className="finale-subtitle">
        All the little moments. All the people.
        <br />
        One very loved person.
      </p>
      <div className="finale-line" />
    </section>
  );
  const mosaic = (
    <section className="finale-scene finale-mosaic-scene" aria-label="A world of memories">
      <p className="finale-section-label">A whole world, with you in it.</p>
      <div className="finale-mosaic">
        {Array.from({ length: 24 }, (_, index) => {
          const src = mosaicPhotos.length ? mosaicPhotos[index % mosaicPhotos.length] : undefined;
          return (
            <div className={`finale-mosaic-cell${!src ? ' numbered' : ''}`} key={index}>
              {src ? (
                <img
                  src={mediaUrl(src)}
                  alt="A birthday memory"
                  loading="lazy"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              ) : (
                String((index % 20) + 1).padStart(2, '0')
              )}
            </div>
          );
        })}
      </div>
      <p className="finale-subtitle">
        The years look different in every photograph.
        <br />
        The love stays.
      </p>
    </section>
  );
  const letter = (
    <section className="finale-scene finale-dedication" aria-label="Birthday dedication">
      <p className="finale-section-label">For you, {recipient}.</p>
      <blockquote>{plainMessage}</blockquote>
      <p className="finale-dedication-sign">With love, from your people.</p>
    </section>
  );
  const credits = (
    <section className="finale-scene" aria-label="The people behind the wishes">
      <div className="finale-credit-stage">
        <p className="finale-section-label">Starring everyone who loves you.</p>
        <ol className="finale-credits">
          {ordered.map((person, index) => (
            <li className="finale-credit" key={person.id}>
              <span>{String(index + 1).padStart(2, '0')}</span>
              <span>{person.contributorName}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
  const ending = (
    <section className="finale-scene finale-ending" aria-label="Happy birthday">
      <p className="finale-kicker">And the next chapter?</p>
      <h2>
        Happy {age}th, {recipient}.
      </h2>
      <p>
        It’s yours.
        <br />
        We can’t wait to watch it unfold.
      </p>
      <div className="finale-actions">
        {firstReady ? (
          <Link className="finale-button" to={`/watch/${firstReady.id}`}>
            <Play size={15} fill="currentColor" />
            Play all wishes
          </Link>
        ) : (
          <Link className="finale-button" to="/browse">
            <ArrowLeft size={15} />
            Explore your originals
          </Link>
        )}
        <Link className="finale-button secondary" to="/browse">
          Back to your world
          <ArrowRight size={15} />
        </Link>
        <button className="finale-text-button" onClick={replay}>
          <RotateCcw size={14} />
          Replay finale
        </button>
      </div>
      <p className="finale-note">Made for {recipient}. Made with love.</p>
    </section>
  );

  return (
    <main className={`finale-page${automatic ? ' finale-automatic' : ''}`}>
      <header className="finale-nav">
        <Link className="finale-brand" to="/browse">
          {wordmark}
        </Link>
        <div className="finale-nav-actions">
          {music && (
            <button
              className="finale-text-button"
              onClick={() => void toggleSound()}
              aria-label={sound ? 'Mute finale soundtrack' : 'Play finale soundtrack'}
            >
              {sound ? <Volume2 size={15} /> : <VolumeX size={15} />}
              <span>{sound ? 'Sound on' : 'Sound off'}</span>
            </button>
          )}
          {automatic && elapsed < 30 && (
            <button className="finale-text-button" onClick={togglePaused}>
              {paused ? <Play size={14} /> : <Pause size={14} />}
              <span>{paused ? 'Resume' : 'Pause'}</span>
            </button>
          )}
          {automatic && (
            <button className="finale-text-button" onClick={() => setAutomatic(false)}>
              View all
            </button>
          )}
          {automatic && elapsed < 26 && (
            <button className="finale-text-button" onClick={() => setElapsed(30)}>
              Skip
              <ArrowRight size={14} />
            </button>
          )}
          {!automatic && (
            <Link className="finale-text-button" to="/browse">
              <ArrowLeft size={14} />
              Back
            </Link>
          )}
        </div>
      </header>
      {music && (
        <audio
          ref={audioRef}
          src={mediaUrl(music)}
          preload="none"
          onPlay={() => {
            releaseMedia.current?.();
            releaseMedia.current = claimMedia(audioRef.current!);
          }}
          onError={() => {
            setSound(false);
            setSoundError(true);
          }}
        />
      )}
      {soundError && (
        <p
          style={{
            position: 'relative',
            zIndex: 5,
            textAlign: 'center',
            color: '#a89985',
            fontSize: 12,
          }}
          role="status"
        >
          The soundtrack couldn’t play. The dedication is still here.
        </p>
      )}
      <div className="finale-content">
        {!automatic ? (
          <>
            {intro}
            {mosaic}
            {letter}
            {credits}
            {ending}
          </>
        ) : (
          <div key={chapter}>
            {chapter === 'intro'
              ? intro
              : chapter === 'mosaic'
                ? mosaic
                : chapter === 'dedication'
                  ? letter
                  : chapter === 'credits'
                    ? credits
                    : ending}
          </div>
        )}
      </div>
      {automatic && chapter === 'ending' && !reducedMotion && (
        <div className="finale-particles" aria-hidden="true">
          {Array.from({ length: 22 }, (_, index) => (
            <span
              className="finale-particle"
              key={index}
              style={{
                left: `${index * 4.7}%`,
                animationDelay: `${(index % 7) * 0.16}s`,
                animationDuration: `${4 + (index % 4) * 0.6}s`,
                background: index % 3 ? '#c6aa79' : '#81343a',
              }}
            />
          ))}
        </div>
      )}
      {automatic && (
        <div className="finale-timeline" aria-hidden="true">
          <div className="finale-timeline-progress" style={{ width: `${(elapsed / 30) * 100}%` }} />
        </div>
      )}
    </main>
  );
}
