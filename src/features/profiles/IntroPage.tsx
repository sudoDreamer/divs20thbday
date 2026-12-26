import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useReducedMotion } from 'motion/react';
import { Play, Volume2, VolumeX } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { claimMedia } from '../../lib/media';
import { mediaUrl } from '../../lib/utils';

const INTRO_DURATION = 2200;
const MUTE_KEY = 'birthday:intro-muted';
function hasSeenIntro() {
  try {
    return sessionStorage.getItem('birthday:intro') === 'seen';
  } catch {
    return false;
  }
}
function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}
export default function IntroPage() {
  const { site } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const reduced = useReducedMotion();
  const replay = params.get('replay') === '1';
  const [seen] = useState(hasSeenIntro);
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(readMuted);
  const [soundFailed, setSoundFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const release = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const soundPath = site.introSound || '/audio/intro.mp3';
  const finish = useCallback(() => {
    audio.current?.pause();
    try {
      sessionStorage.setItem('birthday:intro', 'seen');
    } catch {
      /* Optional storage. */
    }
    navigate('/profiles', { replace: true });
  }, [navigate]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      audio.current?.pause();
      release.current?.();
    };
  }, []);
  useEffect(() => {
    if (seen && !replay) {
      navigate('/profiles', { replace: true });
      return;
    }
    if (!started) return;
    const timer = window.setTimeout(finish, INTRO_DURATION);
    return () => clearTimeout(timer);
  }, [seen, replay, started, finish, navigate]);
  const enter = () => {
    if (started) return;
    setStarted(true);
    setSoundFailed(false);
    try {
      const cue = new Audio(mediaUrl(soundPath));
      cue.volume = 0.85;
      cue.muted = muted;
      audio.current = cue;
      release.current = claimMedia(cue);
      // Start directly inside the click so browsers permit audible playback.
      const playback = cue.play();
      playback?.catch(() => {
        if (mounted.current) setSoundFailed(true);
      });
    } catch {
      setSoundFailed(true);
    }
  };
  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    if (audio.current) audio.current.muted = next;
    try {
      localStorage.setItem(MUTE_KEY, String(next));
    } catch {
      /* Keep the preference in memory if storage is unavailable. */
    }
  };
  return (
    <main
      className={`intro-page${started ? ' intro-playing' : ' intro-ready'}${reduced ? ' intro-reduced' : ''}`}
    >
      <div className="intro-lights" aria-hidden="true" />
      <div className="intro-wordmark">{site.wordmark}</div>
      {!started && (
        <button className="btn btn-primary intro-enter" onClick={enter}>
          <Play size={16} fill="currentColor" />
          Enter<span className="sr-only">{muted ? ' silently' : ' with sound'}</span>
        </button>
      )}
      <button
        className="intro-audio-toggle"
        aria-label={muted ? 'Enable intro sound' : 'Mute intro sound'}
        aria-pressed={!muted}
        onClick={toggleMuted}
      >
        {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
        {muted ? 'Sound off' : 'Sound on'}
      </button>
      {soundFailed && (
        <div className="intro-audio-status" role="status">
          Sound is unavailable. Continuing to profiles.
        </div>
      )}
      <button className="intro-skip" onClick={finish}>
        Skip intro
      </button>
    </main>
  );
}
