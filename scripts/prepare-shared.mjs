import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { createReadStream } from 'node:fs';
import {
  ROOT,
  PHOTO_EXTENSIONS,
  readJson,
  writeJson,
  exists,
  orderFiles,
  resolveBinary,
  run,
} from './media-lib.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');

export async function prepareShared() {
  const base = path.join(ROOT, 'media-inbox/shared');
  const profiles = await readJson(path.join(ROOT, 'content/profiles.json'));
  const site = await readJson(path.join(ROOT, 'content/site.json'));
  const list = async (folder) =>
    (await fs.readdir(path.join(base, folder)).catch(() => [])).filter(
      (name) => !name.endsWith('.md') && !name.startsWith('.'),
    );
  const digest = async (file) => {
    const hash = crypto.createHash('sha256');
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    return hash.digest('hex').slice(0, 10);
  };
  async function image(source, category, stem, width, height) {
    const revision = await digest(source);
    const relative = `/media/shared/${category}/${stem}-${revision}.webp`;
    const destination = path.join(ROOT, 'public', relative);
    if (!(await exists(destination))) {
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await sharp(source)
        .rotate()
        .resize(width, height, { fit: 'contain', background: '#101014' })
        .webp({ quality: 88 })
        .toFile(destination);
    }
    return relative;
  }
  const avatarFiles = await list('profile-photos');
  for (const profile of profiles) {
    const source = avatarFiles.find(
      (name) =>
        path.parse(name).name.toLowerCase() === profile.id &&
        PHOTO_EXTENSIONS.has(path.extname(name).toLowerCase()),
    );
    if (source)
      profile.avatar = await image(
        path.join(base, 'profile-photos', source),
        'profiles',
        profile.id,
        480,
        480,
      );
  }
  const heroFiles = await list('hero-photos');
  const previousSharedHero = {
    heroArtwork: site.heroArtwork,
    heroMobileArtwork: site.heroMobileArtwork,
  };
  for (const [name, field, width, height] of [
    ['desktop', 'heroArtwork', 2560, 1440],
    ['mobile', 'heroMobileArtwork', 1000, 1600],
  ]) {
    const source = heroFiles.find(
      (file) =>
        path.parse(file).name.toLowerCase() === name &&
        PHOTO_EXTENSIONS.has(path.extname(file).toLowerCase()),
    );
    if (source)
      site[field] = await image(
        path.join(base, 'hero-photos', source),
        'hero',
        name,
        width,
        height,
      );
  }
  // Specific profile compositions take priority; a supplied shared image replaces
  // built-in placeholder artwork without overwriting an authored profile image.
  for (const profile of profiles) {
    for (const [suffix, field, width, height] of [
      ['desktop', 'heroArtwork', 2560, 1440],
      ['mobile', 'heroMobileArtwork', 1000, 1600],
    ]) {
      const stem = `${profile.id}-${suffix}`;
      const source = heroFiles.find(
        (file) =>
          path.parse(file).name.toLowerCase() === stem &&
          PHOTO_EXTENSIONS.has(path.extname(file).toLowerCase()),
      );
      if (source) {
        profile[field] = await image(
          path.join(base, 'hero-photos', source),
          'hero',
          stem,
          width,
          height,
        );
      } else if (
        site[field]?.startsWith('/media/') &&
        (!profile[field] ||
          profile[field].startsWith('/artwork/brand/') ||
          profile[field] === previousSharedHero[field])
      ) {
        profile[field] = site[field];
      }
    }
  }
  const heroPreview = heroFiles.find((file) => /^preview\.(mp4|mov|m4v)$/i.test(file));
  if (heroPreview) {
    const source = path.join(base, 'hero-photos', heroPreview);
    const revision = await digest(source);
    const relative = `/media/shared/hero/preview-${revision}.mp4`;
    const destination = path.join(ROOT, 'public', relative);
    if (!(await exists(destination))) {
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await run(resolveBinary('ffmpeg'), [
        '-y',
        '-v',
        'error',
        '-i',
        source,
        '-t',
        '15',
        '-an',
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x101014,setsar=1',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '24',
        '-pix_fmt',
        'yuv420p',
        '-threads',
        '2',
        '-movflags',
        '+faststart',
        destination,
      ]);
    }
    site.heroVideo = relative;
  }
  const finale = orderFiles(await list('finale-photos'), PHOTO_EXTENSIONS);
  if (finale.errors.length) throw new Error(`Shared finale photos: ${finale.errors.join(' ')}`);
  if (finale.files.length) {
    site.finalePhotos = [];
    for (const [index, filename] of finale.files.entries())
      site.finalePhotos.push(
        await image(
          path.join(base, 'finale-photos', filename),
          'finale',
          String(index + 1).padStart(2, '0'),
          1600,
          1200,
        ),
      );
  }
  const music = await list('music');
  for (const [name, field] of [
    ['finale', 'finaleMusic'],
    ['intro', 'introSound'],
  ]) {
    const filename = music.find(
      (file) => path.parse(file).name.toLowerCase() === name && /\.(mp3|m4a|wav|ogg)$/i.test(file),
    );
    if (!filename) continue;
    const source = path.join(base, 'music', filename);
    const relative = `/media/shared/music/${name}-${await digest(source)}${path.extname(filename).toLowerCase()}`;
    const destination = path.join(ROOT, 'public', relative);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    if (!(await exists(destination))) await fs.copyFile(source, destination);
    site[field] = relative;
  }
  const dedication = path.join(ROOT, 'content/dedication.md');
  if (await exists(dedication)) site.dedication = (await fs.readFile(dedication, 'utf8')).trim();
  await writeJson(path.join(ROOT, 'content/profiles.json'), profiles);
  await writeJson(path.join(ROOT, 'content/site.json'), site);
  console.log('Shared artwork and dedication synchronized.');
}
