import type { ProfileId, Progress, UserState } from './types';
export const STORAGE_KEY = 'birthday-originals:v1';
export const PROFILE_IDS: ProfileId[] = ['divisha', 'divu', 'divv'];
export function createUserState(): UserState {
  const profile = () => ({
    prefs: { previewAutoplay: true, nextAutoplay: true },
    saved: [],
    liked: [],
    progress: {},
  });
  return {
    version: 1,
    selectedProfile: null,
    profiles: { divisha: profile(), divu: profile(), divv: profile() },
  };
}
export function loadUserState(allowedAvatars: readonly string[] = []): UserState {
  const fallback = createUserState();
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (raw?.version !== 1) return fallback;
    if (PROFILE_IDS.includes(raw.selectedProfile)) fallback.selectedProfile = raw.selectedProfile;
    for (const id of PROFILE_IDS) {
      const data = raw.profiles?.[id];
      if (!data) continue;
      fallback.profiles[id] = {
        prefs: {
          previewAutoplay: data.prefs?.previewAutoplay !== false,
          nextAutoplay: data.prefs?.nextAutoplay !== false,
          ...(typeof data.prefs?.name === 'string' ? { name: data.prefs.name.slice(0, 30) } : {}),
          ...(typeof data.prefs?.avatar === 'string' &&
          (data.prefs.avatar.startsWith('/artwork/') ||
            data.prefs.avatar.startsWith('/media/shared/') ||
            allowedAvatars.includes(data.prefs.avatar))
            ? { avatar: data.prefs.avatar }
            : {}),
        },
        saved: Array.isArray(data.saved)
          ? data.saved.filter((item: unknown) => typeof item === 'string')
          : [],
        liked: Array.isArray(data.liked)
          ? data.liked.filter((item: unknown) => typeof item === 'string')
          : [],
        progress: Object.fromEntries(
          Object.entries(data.progress || {}).filter(([, value]) => {
            const p = value as Record<string, unknown>;
            return (
              p &&
              typeof p.revision === 'string' &&
              typeof p.time === 'number' &&
              Number.isFinite(p.time) &&
              p.time >= 0 &&
              typeof p.duration === 'number' &&
              Number.isFinite(p.duration) &&
              p.duration > 0 &&
              typeof p.completed === 'boolean' &&
              typeof p.updatedAt === 'number' &&
              Number.isFinite(p.updatedAt)
            );
          }),
        ) as Record<string, Progress>,
      };
    }
  } catch {
    /* Private browsing and unavailable storage retain session state. */
  }
  return fallback;
}
export function persistUserState(state: UserState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* Session state still works. */
  }
}
