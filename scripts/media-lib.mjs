import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, createReadStream } from 'node:fs';

export const ROOT = process.env.MEDIA_PROJECT_ROOT
  ? path.resolve(process.env.MEDIA_PROJECT_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.m4v', '.webm', '.mkv', '.avi']);
export const PHOTO_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.heic',
  '.heif',
  '.avif',
  '.tif',
  '.tiff',
]);
const require = createRequire(import.meta.url);

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw error;
  }
}

export async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp-${process.pid}`;
  await fs.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`);
  await fs.rename(temporary, file);
}

export async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

export function validatePeople(people) {
  const errors = [];
  if (!Array.isArray(people) || people.length !== 20)
    errors.push('content/people.json must contain exactly 20 contributors.');
  const entries = Array.isArray(people) ? people : [];
  const ids = new Set();
  const orders = new Set();
  entries.forEach((person, index) => {
    const expected = `person-${String(index + 1).padStart(2, '0')}`;
    if (!person || typeof person !== 'object') {
      errors.push(`${expected}: contributor must be an object.`);
      return;
    }
    if (!/^person-(0[1-9]|1[0-9]|20)$/.test(person.id ?? ''))
      errors.push(`Invalid stable ID: ${person.id ?? '(missing)'}.`);
    if (ids.has(person.id)) errors.push(`Duplicate contributor ID: ${person.id}.`);
    ids.add(person.id);
    if (typeof person.contributorName !== 'string' || !person.contributorName.trim())
      errors.push(`${person.id ?? expected}: contributorName is required.`);
    if (typeof person.movieTitle !== 'string' || !person.movieTitle.trim())
      errors.push(`${person.id ?? expected}: movieTitle is required.`);
    if (
      !Number.isInteger(person.displayOrder) ||
      person.displayOrder < 1 ||
      person.displayOrder > 20
    )
      errors.push(`${person.id ?? expected}: displayOrder must be an integer between 1 and 20.`);
    else if (orders.has(person.displayOrder))
      errors.push(`${person.id}: duplicate displayOrder ${person.displayOrder}.`);
    orders.add(person.displayOrder);
    if (
      person.tags !== undefined &&
      (!Array.isArray(person.tags) ||
        person.tags.some((tag) => !['family', 'friends'].includes(tag)))
    )
      errors.push(`${person.id}: tags must contain only family and/or friends.`);
    if (
      person.aliases !== undefined &&
      (!Array.isArray(person.aliases) || person.aliases.some((alias) => typeof alias !== 'string'))
    )
      errors.push(`${person.id}: aliases must be an array of names.`);
    const duration = person.photoDurationSeconds ?? 5;
    if (!Number.isFinite(duration) || duration < 1 || duration > 60)
      errors.push(`${person.id}: photoDurationSeconds must be between 1 and 60.`);
  });
  return errors;
}

export function orderFiles(names, extensions) {
  const media = names.filter((name) => extensions.has(path.extname(name).toLowerCase()));
  const errors = [];
  const prefixes = new Set();
  for (const name of media) {
    const match = name.match(/^(\d{2,})[-_ ]/);
    if (!match) {
      errors.push(`${name}: use a numeric prefix such as 01-birthday-wish.mp4.`);
      continue;
    }
    const prefix = Number(match[1]);
    if (prefixes.has(prefix)) errors.push(`${name}: duplicate ordering prefix ${match[1]}.`);
    prefixes.add(prefix);
  }
  media.sort(
    (a, b) =>
      Number(a.match(/^\d+/)?.[0] ?? 0) - Number(b.match(/^\d+/)?.[0] ?? 0) || a.localeCompare(b),
  );
  return { files: media, errors };
}

export async function inspectInbox(person) {
  const base = path.join(ROOT, 'media-inbox', 'people', person.id);
  const folders = {};
  const errors = [];
  for (const [folder, extensions] of [
    ['videos', VIDEO_EXTENSIONS],
    ['photos', PHOTO_EXTENSIONS],
  ]) {
    const entries = await fs.readdir(path.join(base, folder)).catch(() => []);
    const ordered = orderFiles(entries, extensions);
    errors.push(...ordered.errors.map((error) => `${person.id}/${folder}/${error}`));
    const unsupported = entries.filter(
      (name) =>
        !extensions.has(path.extname(name).toLowerCase()) &&
        !name.endsWith('.md') &&
        !name.startsWith('.'),
    );
    errors.push(
      ...unsupported.map((name) => `${person.id}/${folder}/${name}: unsupported file type.`),
    );
    folders[folder] = ordered.files.map((name) => path.join(base, folder, name));
  }
  const artwork = (await fs.readdir(path.join(base, 'artwork')).catch(() => [])).filter((name) =>
    PHOTO_EXTENSIONS.has(path.extname(name).toLowerCase()),
  );
  folders.artwork = artwork.map((name) => path.join(base, 'artwork', name));
  const captions = (await fs.readdir(path.join(base, 'captions')).catch(() => [])).filter((name) =>
    /\.vtt$/i.test(name),
  );
  folders.captions = captions.map((name) => path.join(base, 'captions', name));
  if (captions.length > 1) errors.push(`${person.id}: supply one combined captions.vtt file.`);
  return { base, ...folders, errors };
}

export function run(binary, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { cwd: ROOT, windowsHide: true, ...options });
    let stdout = '',
      stderr = '';
    child.stdout?.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr?.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', (error) =>
      reject(
        error.code === 'ENOENT'
          ? new Error(
              `${path.basename(binary)} could not be started. Install/rebuild ffmpeg-static (npm rebuild ffmpeg-static), or set FFMPEG_PATH and FFPROBE_PATH to installed executables.`,
            )
          : error,
      ),
    );
    child.on('close', (code) =>
      code === 0
        ? resolve({ stdout, stderr })
        : reject(new Error(`${path.basename(binary)} failed (${code}): ${stderr.slice(-5000)}`)),
    );
  });
}

export function resolveBinary(kind) {
  const configured = process.env[kind === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH'];
  if (configured) return configured;
  try {
    const bundled = kind === 'ffmpeg' ? require('ffmpeg-static') : require('ffprobe-static').path;
    return bundled && existsSync(bundled) ? bundled : kind;
  } catch {
    return kind;
  }
}

export async function probe(file) {
  const result = await run(resolveBinary('ffprobe'), [
    '-v',
    'error',
    '-show_format',
    '-show_streams',
    '-of',
    'json',
    file,
  ]);
  return JSON.parse(result.stdout);
}

export async function hashInputs(person, inbox) {
  const hash = crypto
    .createHash('sha256')
    .update('netflix-birthday-media-v3')
    .update(JSON.stringify(person));
  const files = [...inbox.videos, ...inbox.photos, ...inbox.artwork, ...inbox.captions];
  if (person.musicFile) files.push(path.resolve(ROOT, person.musicFile));
  for (const file of files) {
    hash.update(path.basename(file));
    for await (const chunk of createReadStream(file)) hash.update(chunk);
  }
  return hash.digest('hex').slice(0, 12);
}

export function trimFor(person, filename, duration) {
  const trim = person.clipTrims?.[path.basename(filename)] ?? {};
  const start = trim.start ?? 0;
  const end = trim.end ?? duration;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    end > duration + 0.1
  )
    throw new Error(
      `${person.id}/${path.basename(filename)}: invalid trim; expected 0 ≤ start < end ≤ ${duration.toFixed(2)}.`,
    );
  return { start, duration: Math.min(end, duration) - start };
}

export const placeholderPaths = (id) => ({
  poster: `/artwork/placeholders/${id}.svg`,
  backdrop: `/artwork/placeholders/${id}.svg`,
  tallPoster: `/artwork/placeholders/${id}-tall.svg`,
});

export function escapeXml(text) {
  return String(text).replace(
    /[<>&"']/g,
    (value) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[value],
  );
}

export function validateVtt(text, movieDuration = Infinity) {
  if (!/^\uFEFF?WEBVTT(?:\s|$)/.test(text)) return ['Caption file must begin with WEBVTT.'];
  const timestamp = (value) => {
    const parts = value.split(':').map(Number);
    return parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts[0] * 60 + parts[1];
  };
  const errors = [];
  const cues = [
    ...text.matchAll(/((?:\d{2}:)?\d{2}:\d{2}\.\d{3})\s+-->\s+((?:\d{2}:)?\d{2}:\d{2}\.\d{3})/g),
  ];
  if (!cues.length) errors.push('Caption file contains no valid timed cues.');
  cues.forEach((cue, index) => {
    const start = timestamp(cue[1]),
      end = timestamp(cue[2]);
    if (end <= start || end > movieDuration + 0.5)
      errors.push(`Caption cue ${index + 1} has invalid timing or extends past the movie.`);
  });
  return errors;
}

export function collectMediaPaths(catalog, site, profiles) {
  const paths = new Set();
  const add = (value) => {
    if (typeof value === 'string' && value.startsWith('/media/')) paths.add(value);
  };
  for (const movie of catalog.movies) {
    if (movie.status !== 'ready') continue;
    [
      movie.poster,
      movie.backdrop,
      movie.tallPoster,
      movie.preview,
      movie.captions,
      ...Object.values(movie.sources),
      ...movie.photos.flatMap((photo) => [photo.src, photo.thumbnail]),
    ].forEach(add);
  }
  [
    site.heroArtwork,
    site.heroMobileArtwork,
    site.heroVideo,
    site.finaleMusic,
    site.introSound,
    ...site.finalePhotos,
    ...profiles.flatMap((profile) => [
      profile.avatar,
      profile.heroArtwork,
      profile.heroMobileArtwork,
    ]),
  ].forEach(add);
  return paths;
}

export function mapHostedContent(catalog, site, profiles, mappings) {
  const map = (source) => mappings[source] ?? source;
  return {
    catalog: {
      movies: catalog.movies.map((movie) => ({
        ...movie,
        poster: map(movie.poster),
        backdrop: map(movie.backdrop),
        tallPoster: map(movie.tallPoster),
        ...(movie.preview ? { preview: map(movie.preview) } : {}),
        ...(movie.captions ? { captions: map(movie.captions) } : {}),
        sources: Object.fromEntries(
          Object.entries(movie.sources).map(([quality, source]) => [quality, map(source)]),
        ),
        photos: movie.photos.map((photo) => ({
          ...photo,
          src: map(photo.src),
          thumbnail: map(photo.thumbnail),
        })),
      })),
    },
    site: {
      ...site,
      heroArtwork: map(site.heroArtwork),
      heroMobileArtwork: map(site.heroMobileArtwork),
      ...(site.heroVideo ? { heroVideo: map(site.heroVideo) } : {}),
      ...(site.finaleMusic ? { finaleMusic: map(site.finaleMusic) } : {}),
      ...(site.introSound ? { introSound: map(site.introSound) } : {}),
      finalePhotos: site.finalePhotos.map(map),
    },
    profiles: profiles.map((profile) => ({
      ...profile,
      avatar: map(profile.avatar),
      ...(profile.heroArtwork ? { heroArtwork: map(profile.heroArtwork) } : {}),
      ...(profile.heroMobileArtwork ? { heroMobileArtwork: map(profile.heroMobileArtwork) } : {}),
    })),
  };
}
