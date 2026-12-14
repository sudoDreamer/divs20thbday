import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Search, X } from 'lucide-react';
import { useApp } from '../../app/AppContext';
import { searchMovies } from '../../lib/utils';
import MovieCard from './MovieCard';
import EmptyState from '../../components/EmptyState';

export default function LibraryPage({ mode }: { mode: 'search' | 'saved' }) {
  const { movies, user } = useApp();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const saved = user.profiles[user.selectedProfile || 'divisha'].saved;
  const results =
    mode === 'saved'
      ? movies.filter((movie) => saved.includes(movie.id))
      : searchMovies(movies, query);
  useEffect(() => {
    document.title = `${mode === 'saved' ? 'My List' : 'Search'} · NETFLIX`;
  }, [mode]);
  return (
    <main className="collection-page">
      <h1>{mode === 'saved' ? 'My List' : 'Search'}</h1>
      {mode === 'search' && (
        <div className="search-field">
          <Search size={22} />
          <input
            autoFocus
            aria-label="Search birthday originals"
            placeholder="Names, nicknames, titles"
            value={query}
            onChange={(event) =>
              setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })
            }
          />
          {query && (
            <button
              className="icon-button"
              aria-label="Clear search"
              onClick={() => setParams({}, { replace: true })}
            >
              <X size={19} />
            </button>
          )}
        </div>
      )}
      <div className="results-heading">
        <span>
          {mode === 'search' && query
            ? `RESULTS FOR “${query}”`
            : mode === 'saved'
              ? 'YOUR SAVED ORIGINALS'
              : 'ALL BIRTHDAY ORIGINALS'}
        </span>
        <span>
          {results.length} {results.length === 1 ? 'title' : 'titles'}
        </span>
      </div>
      {results.length ? (
        <div className="movie-grid">
          {results.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      ) : (
        <EmptyState
          eyebrow=""
          title={mode === 'saved' ? 'Your list is empty' : 'No results for this search.'}
          action={
            mode === 'saved' ? (
              <Link className="btn btn-secondary" to="/browse">
                Browse titles
                <ArrowRight size={17} />
              </Link>
            ) : (
              <button
                className="btn btn-secondary"
                onClick={() => setParams({}, { replace: true })}
              >
                Clear search
              </button>
            )
          }
        >
          {mode === 'saved'
            ? 'Add titles using the plus button.'
            : 'Try a different name, nickname, or movie title.'}
        </EmptyState>
      )}
    </main>
  );
}
