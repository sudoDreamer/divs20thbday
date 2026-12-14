import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUserState, loadUserState, persistUserState, STORAGE_KEY } from './storage';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('profile storage', () => {
  it('keeps the three moods independent and restores preferences and saved titles', () => {
    const user = createUserState();
    user.selectedProfile = 'divu';
    user.profiles.divu.saved.push('person-03');
    user.profiles.divu.prefs.previewAutoplay = false;
    user.profiles.divu.progress['person-03'] = {
      time: 21,
      duration: 90,
      revision: 'r1',
      completed: false,
      updatedAt: 1,
    };
    persistUserState(user);
    const restored = loadUserState();
    expect(restored.selectedProfile).toBe('divu');
    expect(restored.profiles.divu.saved).toEqual(['person-03']);
    expect(restored.profiles.divu.prefs.previewAutoplay).toBe(false);
    expect(restored.profiles.divu.progress['person-03'].time).toBe(21);
    expect(restored.profiles.divisha.saved).toEqual([]);
    expect(restored.profiles.divv.progress).toEqual({});
  });
  it('recovers from corrupt data and unfamiliar storage versions', () => {
    localStorage.setItem(STORAGE_KEY, '{broken');
    expect(loadUserState()).toEqual(createUserState());
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 999, selectedProfile: 'divu' }));
    expect(loadUserState()).toEqual(createUserState());
  });
  it('filters malformed records and external avatar URLs before using stored data', () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        selectedProfile: 'unknown',
        profiles: {
          divisha: {
            prefs: { name: 'D'.repeat(50), avatar: 'https://outside.example/avatar.png' },
            saved: ['person-01', 42],
            liked: null,
            progress: {
              bad: { time: -3, duration: 20, revision: 'r1' },
              good: { time: 2, duration: 20, revision: 'r1', completed: false, updatedAt: 0 },
            },
          },
        },
      }),
    );
    const user = loadUserState();
    expect(user.selectedProfile).toBeNull();
    expect(user.profiles.divisha.prefs.name).toHaveLength(30);
    expect(user.profiles.divisha.prefs.avatar).toBeUndefined();
    expect(user.profiles.divisha.saved).toEqual(['person-01']);
    expect(Object.keys(user.profiles.divisha.progress)).toEqual(['good']);
  });
  it('continues in memory when the browser denies storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Unavailable');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota');
    });
    expect(loadUserState()).toEqual(createUserState());
    expect(() => persistUserState(createUserState())).not.toThrow();
  });
  it('restores prepared personal avatars and explicitly configured hosted avatars', () => {
    const user = createUserState();
    user.profiles.divisha.prefs.avatar = '/media/shared/portraits/divisha.webp';
    user.profiles.divu.prefs.avatar = 'https://birthday.public.blob.vercel-storage.com/divu.webp';
    persistUserState(user);
    const restored = loadUserState([user.profiles.divu.prefs.avatar]);
    expect(restored.profiles.divisha.prefs.avatar).toBe(user.profiles.divisha.prefs.avatar);
    expect(restored.profiles.divu.prefs.avatar).toBe(user.profiles.divu.prefs.avatar);
  });
});
