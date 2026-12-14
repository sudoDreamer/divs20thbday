import { describe, expect, it } from 'vitest';
import type { Movie, Progress } from './types';
import { formatTime, readyQueue, searchMovies, validProgress } from './utils';

function movie(id: string, order: number, overrides: Partial<Movie> = {}): Movie {
  return {
    id,
    displayOrder: order,
    contributorName: `Person ${order}`,
    relationship: '',
    aliases: [],
    movieTitle: `Original ${order}`,
    synopsis: '',
    tags: [],
    status: 'pending',
    revision: 'draft',
    poster: '/poster.svg',
    backdrop: '/backdrop.svg',
    tallPoster: '/tall.svg',
    duration: 0,
    sources: {},
    photos: [],
    chapters: [],
    ...overrides,
  };
}

describe('birthday watch queue', () => {
  it('orders available movies, skips pending and unplayable records, and starts at the selected title', () => {
    const movies = [
      movie('last', 4, { status: 'ready', sources: { '720': '/last.mp4' } }),
      movie('pending', 2),
      movie('first', 1, { status: 'ready', sources: { '1080': '/first.mp4' } }),
      movie('broken', 3, { status: 'ready' }),
    ];
    expect(readyQueue(movies).map((item) => item.id)).toEqual(['first', 'last']);
    expect(readyQueue(movies, 'last').map((item) => item.id)).toEqual(['last']);
    expect(movies.map((item) => item.id)).toEqual(['last', 'pending', 'first', 'broken']);
  });
  it('has no playable queue for a newly scaffolded collection', () => {
    expect(readyQueue([movie('person-01', 1)])).toEqual([]);
  });
});

describe('catalog search', () => {
  const aunt = movie('aunt', 1, {
    contributorName: 'Riya',
    aliases: ['Masi'],
    relationship: 'Aunt',
    tags: ['family'],
    movieTitle: 'Home Again',
  });
  const friend = movie('friend', 2, {
    contributorName: 'Aditi',
    tags: ['friends'],
    movieTitle: 'Partner in Chaos',
  });
  it('matches names, aliases, relationships, tags, and title terms without case sensitivity', () => {
    for (const query of ['RIYA', 'masi', 'aunt', 'family', 'home'])
      expect(searchMovies([aunt, friend], query)).toEqual([aunt]);
    expect(searchMovies([aunt, friend], ' partner   chaos ')).toEqual([friend]);
  });
  it('requires all search words and returns an honest empty result', () => {
    expect(searchMovies([aunt, friend], 'home chaos')).toEqual([]);
    expect(searchMovies([aunt, friend], 'missing')).toEqual([]);
    expect(searchMovies([aunt, friend], '  ')).toEqual([aunt, friend]);
  });
});

describe('watch progress', () => {
  const progress: Progress = {
    time: 30,
    duration: 90,
    revision: 'r1',
    completed: false,
    updatedAt: 1000,
  };
  it('resumes the current movie revision and rejects replaced edits', () => {
    expect(validProgress(movie('person-01', 1, { revision: 'r1' }), progress)).toBe(progress);
    expect(validProgress(movie('person-01', 1, { revision: 'r2' }), progress)).toBeUndefined();
    expect(validProgress(movie('person-01', 1))).toBeUndefined();
  });
  it('formats safe clock values for unavailable and long media', () => {
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-4)).toBe('0:00');
    expect(formatTime(125.9)).toBe('2:05');
    expect(formatTime(3661)).toBe('61:01');
  });
});
