import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import IntroPage from './IntroPage';

const settings = vi.hoisted(() => ({ reducedMotion: false, rejectPlayback: false }));
vi.mock('../../app/AppContext', () => ({
  useApp: () => ({ site: { wordmark: 'NETFLIX', introSound: '/audio/intro.mp3' } }),
}));
vi.mock('motion/react', () => ({ useReducedMotion: () => settings.reducedMotion }));
vi.mock('../../lib/media', () => ({ claimMedia: vi.fn(() => vi.fn()) }));

const audioInstances: HTMLAudioElement[] = [];
const play = vi.fn();
const pause = vi.fn();

function showIntro(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<IntroPage />} />
        <Route path="/profiles" element={<h1>Who’s watching?</h1>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  settings.reducedMotion = false;
  settings.rejectPlayback = false;
  audioInstances.length = 0;
  play
    .mockReset()
    .mockImplementation(() =>
      settings.rejectPlayback
        ? Promise.reject(new DOMException('Playback denied', 'NotAllowedError'))
        : Promise.resolve(),
    );
  pause.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.stubGlobal(
    'Audio',
    vi.fn(function (src?: string) {
      const audio = document.createElement('audio');
      if (src) audio.src = src;
      audioInstances.push(audio);
      return audio;
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('opening sound', () => {
  it('waits for a gesture, plays the cue, then continues to profiles', async () => {
    showIntro();
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });
    expect(play).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Who’s watching?' })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Enter/i }));
    });
    expect(play).toHaveBeenCalledTimes(1);
    expect(audioInstances[0]?.src).toContain('/audio/intro.mp3');
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
    expect(sessionStorage.getItem('birthday:intro')).toBe('seen');
  });

  it('skips without starting audio and remembers the session', async () => {
    showIntro();
    fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(play).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
    expect(sessionStorage.getItem('birthday:intro')).toBe('seen');
  });

  it('continues gracefully when the browser rejects audible playback', async () => {
    settings.rejectPlayback = true;
    showIntro();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Enter/i }));
    });
    expect(play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(/sound/i);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
  });

  it('bypasses the opening on later visits in the same session', async () => {
    sessionStorage.setItem('birthday:intro', 'seen');
    showIntro();
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
    expect(play).not.toHaveBeenCalled();
  });

  it('allows an explicit replay even when the session opening was seen', () => {
    sessionStorage.setItem('birthday:intro', 'seen');
    showIntro('/?replay=1');
    expect(screen.getByRole('button', { name: /^Enter/i })).toBeTruthy();
    expect(play).not.toHaveBeenCalled();
  });

  it('stops the cue when the opening is skipped during playback', async () => {
    showIntro();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Enter/i }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(pause).toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
  });

  it('remembers mute and lets the intro continue silently', async () => {
    localStorage.setItem('birthday:intro-muted', 'true');
    showIntro();
    expect(screen.getByRole('button', { name: 'Enable intro sound' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enable intro sound' }));
    expect(localStorage.getItem('birthday:intro-muted')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Mute intro sound' }));
    expect(localStorage.getItem('birthday:intro-muted')).toBe('true');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Enter/i }));
    });
    expect(audioInstances[0]?.muted).toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
  });

  it('does not cut the sound short when reduced motion is enabled', async () => {
    settings.reducedMotion = true;
    showIntro();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /^Enter/i }));
    });
    expect(play).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(350);
    });
    expect(screen.queryByRole('heading', { name: 'Who’s watching?' })).toBeNull();
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('heading', { name: 'Who’s watching?' })).toBeTruthy();
  });
});
