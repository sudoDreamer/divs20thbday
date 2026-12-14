export type ProfileId = 'divisha' | 'divu' | 'divv';
export type Category = 'family' | 'friends';
export type Chapter = {
  id: string;
  title: string;
  start: number;
  end: number;
  type: 'clip' | 'photo';
  photoIndex?: number;
};
export type GalleryPhoto = {
  src: string;
  thumbnail: string;
  caption?: string;
  width?: number;
  height?: number;
};
export type Movie = {
  id: string;
  contributorName: string;
  relationship: string;
  aliases: string[];
  movieTitle: string;
  synopsis: string;
  tags: Category[];
  displayOrder: number;
  status: 'pending' | 'ready' | 'error';
  revision: string;
  poster: string;
  backdrop: string;
  tallPoster: string;
  duration: number;
  sources: { '1080'?: string; '720'?: string };
  preview?: string;
  photos: GalleryPhoto[];
  chapters: Chapter[];
  captions?: string;
};
export type Profile = {
  id: ProfileId;
  name: string;
  avatar: string;
  mood: string;
  tagline: string;
  heroEyebrow: string;
  heroTitle: string;
  heroDescription: string;
  heroArtwork?: string;
  heroMobileArtwork?: string;
};
export type SiteConfig = {
  wordmark: string;
  recipient: string;
  age: number;
  heroArtwork: string;
  heroMobileArtwork: string;
  heroVideo?: string;
  finalePhotos: string[];
  finaleMusic?: string;
  introSound?: string;
  dedication: string;
};
export type Progress = {
  time: number;
  duration: number;
  revision: string;
  completed: boolean;
  updatedAt: number;
};
export type ProfilePrefs = {
  name?: string;
  avatar?: string;
  previewAutoplay: boolean;
  nextAutoplay: boolean;
};
export type UserState = {
  version: 1;
  selectedProfile: ProfileId | null;
  profiles: Record<
    ProfileId,
    { prefs: ProfilePrefs; saved: string[]; liked: string[]; progress: Record<string, Progress> }
  >;
};
