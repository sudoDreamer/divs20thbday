import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Movie } from '../../lib/types';
import MovieCard from './MovieCard';
import { useApp } from '../../app/AppContext';

const railPositions = new Map<string, number>();

export default function MovieRail({
  title,
  subtitle,
  movies,
  tall = false,
  hideTitle = false,
}: {
  title: string;
  subtitle?: string;
  movies: Movie[];
  tall?: boolean;
  hideTitle?: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const { user } = useApp();
  const positionKey = `${user.selectedProfile}:${title}`;
  const [edges, setEdges] = useState({ start: true, end: false });
  useLayoutEffect(() => {
    const element = rail.current;
    if (!element) return;
    element.scrollLeft = railPositions.get(positionKey) || 0;
    return () => {
      railPositions.set(positionKey, element.scrollLeft);
    };
  }, [positionKey]);
  useEffect(() => {
    const element = rail.current;
    if (!element) return;
    const update = () => {
      railPositions.set(positionKey, element.scrollLeft);
      setEdges({
        start: element.scrollLeft < 2,
        end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 3,
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    element.addEventListener('scroll', update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', update);
    };
  }, [movies.length, positionKey]);
  if (!movies.length) return null;
  const scroll = (direction: number) =>
    rail.current?.scrollBy({
      left: direction * rail.current.clientWidth * 0.9,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    });
  return (
    <section className={`movie-rail ${tall ? 'poster-rail' : ''}`} aria-label={title}>
      <div className={`rail-heading${hideTitle ? ' rail-heading-compact' : ''}`}>
        <div>
          <h2 className={hideTitle ? 'sr-only' : undefined}>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="rail-navigation">
          <span>{String(movies.length).padStart(2, '0')} ORIGINALS</span>
          <button
            className="icon-button"
            aria-label={`Scroll ${title} left`}
            disabled={edges.start}
            onClick={() => scroll(-1)}
          >
            <ChevronLeft size={19} />
          </button>
          <button
            className="icon-button"
            aria-label={`Scroll ${title} right`}
            disabled={edges.end}
            onClick={() => scroll(1)}
          >
            <ChevronRight size={19} />
          </button>
        </div>
      </div>
      <div className="rail-track" ref={rail}>
        {movies.map((movie) => (
          <MovieCard key={movie.id} movie={movie} tall={tall} />
        ))}
      </div>
    </section>
  );
}
