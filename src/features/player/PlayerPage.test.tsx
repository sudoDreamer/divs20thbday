import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, useLocation } from 'react-router-dom';
import PlayerPage from './PlayerPage';
import type { Movie, Progress } from '../../lib/types';

const movie = (id: string, order: number, ready = true): Movie => ({
  id,
  displayOrder: order,
  contributorName: `Person ${order}`,
  relationship: '',
  aliases: [],
  tags: [],
  movieTitle: `Birthday original ${order}`,
  synopsis: '',
  status: ready ? 'ready' : 'pending',
  revision: 'test-1',
  poster: '/poster.svg',
  backdrop: '/poster.svg',
  tallPoster: '/poster.svg',
  duration: 120,
  sources: ready ? { '1080': '/test-1080.mp4', '720': '/test-720.mp4' } : {},
  photos: [],
  chapters: [],
});
const prefs = { previewAutoplay: true, nextAutoplay: true };
const mediaUrl = (path: string) => path;
const Location = () => <output data-testid="location">{useLocation().pathname}</output>;

function loadedVideo() {
  const video = document.querySelector('video')!;
  Object.defineProperty(video, 'duration', { configurable: true, value: 120 });
  Object.defineProperty(video, 'readyState', { configurable: true, value: 1 });
  fireEvent.loadedMetadata(video);
  return video;
}

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, 'paused', { configurable: true, value: false });
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    Object.defineProperty(this, 'paused', { configurable: true, value: true });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('birthday player', () => {
  it('does not attach a video or a broken media request for an unfinished contributor', () => {
    const person = movie('person-01', 1, false);
    render(
      <MemoryRouter>
        <PlayerPage
          person={person}
          people={[person]}
          preferences={prefs}
          progress={undefined}
          onProgress={vi.fn()}
          mediaUrl={mediaUrl}
        />
      </MemoryRouter>,
    );
    expect(document.querySelector('video')).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Coming soon' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Title details' }).getAttribute('href')).toBe(
      '/title/person-01',
    );
  });

  it('resumes a movie and keeps position and audio settings while changing quality', async () => {
    const person = movie('person-01', 1);
    const progress: Progress = {
      time: 42,
      duration: 120,
      completed: false,
      revision: person.revision,
      updatedAt: 1,
    };
    render(
      <MemoryRouter>
        <PlayerPage
          person={person}
          people={[person]}
          preferences={prefs}
          progress={progress}
          onProgress={vi.fn()}
          mediaUrl={mediaUrl}
        />
      </MemoryRouter>,
    );
    let video: HTMLVideoElement;
    await act(async () => {
      video = loadedVideo();
    });
    expect(video!.currentTime).toBe(42);
    fireEvent.change(screen.getByRole('slider', { name: 'Volume' }), { target: { value: '0.4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    video!.currentTime = 65;
    fireEvent.timeUpdate(video!);
    const nextQuality =
      (screen.getByRole('combobox', { name: 'Video quality' }) as HTMLSelectElement).value ===
      '1080'
        ? '720'
        : '1080';
    fireEvent.change(screen.getByRole('combobox', { name: 'Video quality' }), {
      target: { value: nextQuality },
    });
    await act(async () => {
      video = loadedVideo();
    });
    expect(video!.currentTime).toBe(65);
    expect(video!.volume).toBe(0.4);
    expect(video!.muted).toBe(true);
    expect(video!.getAttribute('src')).toBe(`/test-${nextQuality}.mp4`);
  });

  it('skips pending contributors and lets the viewer stop automatic advancement', async () => {
    vi.useFakeTimers();
    const people = [movie('person-01', 1), movie('person-02', 2, false), movie('person-03', 3)];
    const onProgress = vi.fn();
    render(
      <MemoryRouter initialEntries={['/watch/person-01']}>
        <PlayerPage
          person={people[0]}
          people={people}
          preferences={prefs}
          progress={undefined}
          onProgress={onProgress}
          mediaUrl={mediaUrl}
        />
        <Location />
      </MemoryRouter>,
    );
    await act(async () => {
      loadedVideo();
    });
    fireEvent.ended(document.querySelector('video')!);
    expect(screen.getByRole('heading', { name: 'Birthday original 3' })).toBeTruthy();
    expect(onProgress).toHaveBeenCalledWith(
      'person-01',
      expect.objectContaining({ completed: true }),
    );
    fireEvent.pause(document.querySelector('video')!);
    expect(onProgress).toHaveBeenLastCalledWith(
      'person-01',
      expect.objectContaining({ completed: true }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel autoplay' }));
    act(() => {
      vi.advanceTimersByTime(11000);
    });
    expect(screen.getByTestId('location').textContent).toBe('/watch/person-01');
    fireEvent.click(screen.getByRole('button', { name: 'Play now' }));
    expect(screen.getByTestId('location').textContent).toBe('/watch/person-03');
  });

  it('shows a deliberate play control if the browser blocks playback', async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      new DOMException('Blocked', 'NotAllowedError'),
    );
    const person = movie('person-01', 1);
    render(
      <MemoryRouter>
        <PlayerPage
          person={person}
          people={[person]}
          preferences={prefs}
          progress={undefined}
          onProgress={vi.fn()}
          mediaUrl={mediaUrl}
        />
      </MemoryRouter>,
    );
    await act(async () => {
      loadedVideo();
    });
    expect(screen.getByRole('button', { name: 'Start video playback' })).toBeTruthy();
  });

  it.each([
    ['?restart=1', 0],
    ['?t=77&restart=1', 77],
    ['?t=0', 0],
    ['?t=999', 120],
    ['?t=-1', 42],
    ['?t=Infinity', 42],
  ])(
    'applies an explicit starting URL %s before matching saved progress',
    async (query, expected) => {
      const person = movie('person-01', 1);
      const progress: Progress = {
        time: 42,
        duration: 120,
        completed: false,
        revision: person.revision,
        updatedAt: 1,
      };
      render(
        <MemoryRouter initialEntries={[`/watch/person-01${query}`]}>
          <PlayerPage
            person={person}
            people={[person]}
            preferences={prefs}
            progress={progress}
            onProgress={vi.fn()}
            mediaUrl={mediaUrl}
          />
        </MemoryRouter>,
      );
      let video: HTMLVideoElement;
      await act(async () => {
        video = loadedVideo();
      });
      expect(video!.currentTime).toBe(expected);
    },
  );

  it('jumps to a chapter through a changed URL without changing the movie or chosen quality', async () => {
    const person = movie('person-01', 1);
    render(
      <MemoryRouter initialEntries={['/watch/person-01']}>
        <PlayerPage
          person={person}
          people={[person]}
          preferences={prefs}
          progress={undefined}
          onProgress={vi.fn()}
          mediaUrl={mediaUrl}
        />
        <Link to="/watch/person-01?t=82">Jump to memories</Link>
        <Link to="/watch/person-01?restart=1">Restart this movie</Link>
      </MemoryRouter>,
    );
    await act(async () => {
      loadedVideo();
    });
    const quality = (screen.getByRole('combobox', { name: 'Video quality' }) as HTMLSelectElement)
      .value;
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Jump to memories' }));
    });
    expect(document.querySelector('video')!.currentTime).toBe(82);
    expect(
      (screen.getByRole('combobox', { name: 'Video quality' }) as HTMLSelectElement).value,
    ).toBe(quality);
    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Restart this movie' }));
    });
    expect(document.querySelector('video')!.currentTime).toBe(0);
  });

  it('saves the final position when browser navigation detaches the video', async () => {
    const person = movie('person-01', 1);
    const onProgress = vi.fn();
    const view = render(
      <MemoryRouter>
        <PlayerPage
          person={person}
          people={[person]}
          preferences={prefs}
          progress={undefined}
          onProgress={onProgress}
          mediaUrl={mediaUrl}
        />
      </MemoryRouter>,
    );
    let video: HTMLVideoElement;
    await act(async () => {
      video = loadedVideo();
    });
    video!.currentTime = 83;
    view.unmount();
    expect(onProgress).toHaveBeenLastCalledWith(
      person.id,
      expect.objectContaining({ time: 83, revision: person.revision, completed: false }),
    );
  });
});
