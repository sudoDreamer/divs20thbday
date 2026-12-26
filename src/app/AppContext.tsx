import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { z } from 'zod';
import rawCatalog from '../generated/catalog.json';
import rawProfiles from '../../content/profiles.json';
import rawSite from '../../content/site.json';
import hostedCatalog from '../generated/hosted-catalog.json';
import hostedProfiles from '../generated/hosted-profiles.json';
import hostedSite from '../generated/hosted-site.json';
import type {
  Movie,
  Profile,
  ProfileId,
  ProfilePrefs,
  Progress,
  SiteConfig,
  UserState,
} from '../lib/types';
import { loadUserState, persistUserState } from '../lib/storage';

const movieSchema = z.object({
  id: z.string(),
  contributorName: z.string(),
  relationship: z.string(),
  aliases: z.array(z.string()),
  movieTitle: z.string(),
  synopsis: z.string(),
  tags: z.array(z.enum(['family', 'friends'])),
  displayOrder: z.number(),
  status: z.enum(['pending', 'ready', 'error']),
  revision: z.string(),
  poster: z.string(),
  backdrop: z.string(),
  tallPoster: z.string(),
  duration: z.number(),
  sources: z.object({ '1080': z.string().optional(), '720': z.string().optional() }),
  preview: z.string().optional(),
  photos: z.array(
    z.object({
      src: z.string(),
      thumbnail: z.string(),
      caption: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
  ),
  chapters: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      start: z.number(),
      end: z.number(),
      type: z.enum(['clip', 'photo']),
      photoIndex: z.number().optional(),
    }),
  ),
  captions: z.string().optional(),
});
function parseMovies(input: unknown) {
  const parsed = z.object({ movies: z.array(movieSchema).length(20) }).parse(input);
  if (new Set(parsed.movies.map((movie) => movie.id)).size !== 20)
    throw new Error('Contributor IDs must be unique.');
  return parsed.movies.sort((a, b) => a.displayOrder - b.displayOrder);
}
const hostedMode = import.meta.env.MODE === 'hosted';
const defaultProfiles = (hostedMode ? hostedProfiles : rawProfiles) as Profile[];
const defaultSite = (hostedMode ? hostedSite : rawSite) as SiteConfig;
type AppValue = {
  movies: Movie[];
  profiles: Profile[];
  site: SiteConfig;
  user: UserState;
  activeProfile: Profile | undefined;
  selectProfile: (id: ProfileId) => void;
  updatePrefs: (id: ProfileId, prefs: Partial<ProfilePrefs>) => void;
  toggleSaved: (id: string) => void;
  toggleLiked: (id: string) => void;
  saveProgress: (id: string, progress: Progress) => void;
  clearProgress: () => void;
  refreshCatalog: () => Promise<void>;
};
const AppContext = createContext<AppValue | null>(null);
export function AppProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState(() =>
    loadUserState(defaultProfiles.map((profile) => profile.avatar)),
  );
  const [movies, setMovies] = useState<Movie[]>(() =>
    parseMovies(hostedMode ? hostedCatalog : rawCatalog),
  );
  const [profiles, setProfiles] = useState<Profile[]>(defaultProfiles);
  const [site, setSite] = useState<SiteConfig>(defaultSite);
  const refreshCatalog = useCallback(async () => {
    const response = await fetch(hostedMode ? '/catalog-hosted.json' : '/catalog.json', {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('The collection could not be refreshed.');
    setMovies(parseMovies(await response.json()));
  }, []);
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) void refreshCatalog().catch(() => {});
    };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refreshCatalog]);
  useEffect(() => {
    persistUserState(user);
  }, [user]);
  useEffect(() => {
    const controller = new AbortController();
    const read = (path: string) =>
      fetch(path, { cache: 'no-store', signal: controller.signal }).then((response) => {
        if (!response.ok) throw new Error('Content unavailable');
        return response.json();
      });
    if (hostedMode) {
      Promise.all([
        read('/catalog-hosted.json'),
        read('/profiles-hosted.json'),
        read('/site-hosted.json'),
      ])
        .then(([catalog, nextProfiles, nextSite]) => {
          const nextMovies = parseMovies(catalog);
          const validProfiles = z
            .array(
              z.object({
                id: z.enum(['divisha', 'divu', 'divv']),
                name: z.string(),
                avatar: z.string(),
                mood: z.string(),
                tagline: z.string(),
                heroEyebrow: z.string(),
                heroTitle: z.string(),
                heroDescription: z.string(),
                heroArtwork: z.string().optional(),
                heroMobileArtwork: z.string().optional(),
              }),
            )
            .length(3)
            .parse(nextProfiles);
          const validSite = z
            .object({
              wordmark: z.string(),
              recipient: z.string(),
              age: z.number(),
              heroArtwork: z.string(),
              heroMobileArtwork: z.string(),
              heroVideo: z.string().optional(),
              finalePhotos: z.array(z.string()),
              finaleMusic: z.string().optional(),
              introSound: z.string().optional(),
              dedication: z.string(),
            })
            .parse(nextSite);
          setMovies(nextMovies);
          setProfiles(validProfiles);
          setSite(validSite);
        })
        .catch(() => {
          /* Keep the bundled collection available if a hosted request fails. */
        });
    } else {
      read('/catalog.json')
        .then((data) => setMovies(parseMovies(data)))
        .catch(() => {
          /* Bundled catalog is an offline fallback. */
        });
    }
    return () => controller.abort();
  }, []);
  const selectProfile = useCallback(
    (id: ProfileId) => setUser((state) => ({ ...state, selectedProfile: id })),
    [],
  );
  const updatePrefs = useCallback(
    (id: ProfileId, prefs: Partial<ProfilePrefs>) =>
      setUser((state) => ({
        ...state,
        profiles: {
          ...state.profiles,
          [id]: { ...state.profiles[id], prefs: { ...state.profiles[id].prefs, ...prefs } },
        },
      })),
    [],
  );
  const toggle = useCallback(
    (key: 'saved' | 'liked', id: string) =>
      setUser((state) => {
        if (!state.selectedProfile) return state;
        const profile = state.profiles[state.selectedProfile];
        return {
          ...state,
          profiles: {
            ...state.profiles,
            [state.selectedProfile]: {
              ...profile,
              [key]: profile[key].includes(id)
                ? profile[key].filter((item) => item !== id)
                : [...profile[key], id],
            },
          },
        };
      }),
    [],
  );
  const toggleSaved = useCallback((id: string) => toggle('saved', id), [toggle]);
  const toggleLiked = useCallback((id: string) => toggle('liked', id), [toggle]);
  const saveProgress = useCallback(
    (id: string, progress: Progress) =>
      setUser((state) => {
        if (!state.selectedProfile) return state;
        const profile = state.profiles[state.selectedProfile];
        return {
          ...state,
          profiles: {
            ...state.profiles,
            [state.selectedProfile]: {
              ...profile,
              progress: { ...profile.progress, [id]: progress },
            },
          },
        };
      }),
    [],
  );
  const clearProgress = useCallback(
    () =>
      setUser((state) => {
        if (!state.selectedProfile) return state;
        return {
          ...state,
          profiles: {
            ...state.profiles,
            [state.selectedProfile]: { ...state.profiles[state.selectedProfile], progress: {} },
          },
        };
      }),
    [],
  );
  const activeProfile = profiles.find((profile) => profile.id === user.selectedProfile);
  const value = useMemo(
    () => ({
      movies,
      profiles,
      site,
      user,
      activeProfile,
      selectProfile,
      updatePrefs,
      toggleSaved,
      toggleLiked,
      saveProgress,
      clearProgress,
      refreshCatalog,
    }),
    [
      movies,
      profiles,
      site,
      user,
      activeProfile,
      selectProfile,
      updatePrefs,
      toggleSaved,
      toggleLiked,
      saveProgress,
      clearProgress,
      refreshCatalog,
    ],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppProvider is missing');
  return value;
}
