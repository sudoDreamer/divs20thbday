import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';
import { useApp } from '../../app/AppContext';
import { claimMedia } from '../../lib/media';
import { mediaUrl } from '../../lib/utils';

function hasSeenIntro() {
  try {
    return sessionStorage.getItem('birthday:intro') === 'seen';
  } catch {
    return false;
  }
}
export default function IntroPage() {
  const { site } = useApp();
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const [seen] = useState(hasSeenIntro);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [sound, setSound] = useState(false);
  useEffect(
    () => () => {
      audio.current?.pause();
    },
    [],
  );
  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        try {
          sessionStorage.setItem('birthday:intro', 'seen');
        } catch {
          /* Optional storage. */
        }
        navigate('/profiles', { replace: true });
      },
      seen ? 0 : reduced ? 350 : 1800,
    );
    return () => clearTimeout(timer);
  }, [navigate, reduced, seen]);
  return (
    <main className={`intro-page ${reduced ? 'intro-reduced' : ''}`}>
      <div className="intro-lights" aria-hidden="true" />
      <div className="intro-wordmark">{site.wordmark}</div>
      {site.introSound && (
        <button
          className="intro-sound"
          onClick={() => {
            if (!audio.current) audio.current = new Audio(mediaUrl(site.introSound!));
            if (sound) {
              audio.current.pause();
              setSound(false);
            } else {
              claimMedia(audio.current);
              audio.current
                .play()
                .then(() => setSound(true))
                .catch(() => setSound(false));
            }
          }}
        >
          {sound ? 'Sound on' : 'Enable sound'}
        </button>
      )}
      <button
        className="intro-skip"
        onClick={() => {
          try {
            sessionStorage.setItem('birthday:intro', 'seen');
          } catch {
            /* Optional storage. */
          }
          navigate('/profiles', { replace: true });
        }}
      >
        Skip intro
      </button>
    </main>
  );
}
