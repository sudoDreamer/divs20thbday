import type { Movie, Progress } from './types';

export function formatTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const minutes = Math.floor(value / 60);
  return `${minutes}:${String(value % 60).padStart(2, '0')}`;
}
export function runtimeLabel(seconds: number) {
  return seconds > 0 ? `${Math.max(1, Math.round(seconds / 60))} min` : 'Premiere arriving soon';
}
export function readyQueue(movies: Movie[], startId?: string) {
  const ready = [...movies]
    .filter((movie) => movie.status === 'ready' && (movie.sources['1080'] || movie.sources['720']))
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const start = startId ? ready.findIndex((movie) => movie.id === startId) : 0;
  return ready.slice(Math.max(0, start));
}
export function validProgress(movie: Movie, progress?: Progress) {
  return progress?.revision === movie.revision ? progress : undefined;
}
export function searchMovies(movies: Movie[], query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return movies.filter((movie) => {
    const haystack = [
      movie.movieTitle,
      movie.contributorName,
      movie.relationship,
      ...movie.aliases,
      ...movie.tags,
    ]
      .join(' ')
      .toLocaleLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
export function mediaUrl(path: string) {
  if (!path || /^(https?:|data:|blob:)/.test(path)) return path;
  const base = import.meta.env.VITE_MEDIA_BASE_URL?.replace(/\/$/, '');
  return base && path.startsWith('/media/') ? `${base}${path}` : path;
}
