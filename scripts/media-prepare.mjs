import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  ROOT,
  readJson,
  writeJson,
  exists,
  validatePeople,
  inspectInbox,
  hashInputs,
  probe,
  resolveBinary,
  run,
  trimFor,
  placeholderPaths,
  validateVtt,
} from './media-lib.mjs';
import { prepareShared } from './prepare-shared.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
// libvips' open-file cache can keep Windows directories locked after encoding.
sharp.cache({ files: 0 });
const force = process.argv.includes('--force');
const personFlag = process.argv.indexOf('--person');
const requested = personFlag >= 0 ? process.argv[personFlag + 1] : null;
if (personFlag >= 0 && !/^person-(0[1-9]|1\d|20)$/.test(requested ?? ''))
  throw new Error('Use --person person-01 (through person-20).');
const ffmpeg = resolveBinary('ffmpeg');
const people = await readJson(path.join(ROOT, 'content/people.json'));
const validationErrors = validatePeople(people);
if (validationErrors.length) throw new Error(validationErrors.join('\n'));
const previous = await readJson(path.join(ROOT, 'src/generated/catalog.json'), { movies: [] });
const previousById = new Map(previous.movies.map((movie) => [movie.id, movie]));
const catalog = [];
let problems = 0;

const encode = [
  '-c:v',
  'libx264',
  '-preset',
  'fast',
  '-crf',
  '22',
  '-pix_fmt',
  'yuv420p',
  '-threads',
  '2',
  '-c:a',
  'aac',
  '-b:a',
  '160k',
  '-ar',
  '48000',
  '-ac',
  '2',
  '-movflags',
  '+faststart',
];
const fit =
  "scale=w='min(1920,iw)':h='min(1080,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0x09090c,setsar=1,fps=30,format=yuv420p";
const authored = (person) => ({
  id: person.id,
  contributorName: person.contributorName,
  relationship: person.relationship ?? '',
  aliases: person.aliases ?? [],
  movieTitle: person.movieTitle,
  synopsis: person.synopsis,
  tags: person.tags ?? [],
  displayOrder: person.displayOrder,
});
const pending = (person) => ({
  ...authored(person),
  status: 'pending',
  revision: 'placeholder',
  ...placeholderPaths(person.id),
  duration: 0,
  sources: {},
  photos: [],
  chapters: [],
});

async function picture(input, destination, width, height, temporary) {
  let source = input;
  try {
    await sharp(source).metadata();
  } catch {
    const intermediate = path.join(temporary, `decoded-${path.basename(destination)}.png`);
    await run(ffmpeg, ['-y', '-v', 'error', '-i', input, '-frames:v', '1', intermediate]);
    source = intermediate;
  }
  await sharp(source)
    .rotate()
    .resize(width, height, { fit: 'contain', background: '#09090c' })
    .webp({ quality: 85 })
    .toFile(destination);
  return sharp(destination).metadata();
}

async function prepare(person, inbox, revision) {
  const parent = path.join(ROOT, 'public/media/generated', person.id);
  const temporary = path.join(parent, `.processing-${process.pid}-${Date.now()}`);
  const destination = path.join(parent, revision);
  await fs.mkdir(temporary, { recursive: true });
  try {
    const segments = [];
    const chapters = [];
    let cursor = 0;
    for (const [index, clip] of inbox.videos.entries()) {
      const metadata = await probe(clip);
      const video = metadata.streams?.find((stream) => stream.codec_type === 'video');
      if (!video) throw new Error(`${path.basename(clip)} has no video stream.`);
      const duration = Number(metadata.format.duration);
      if (!Number.isFinite(duration) || duration <= 0)
        throw new Error(`${path.basename(clip)} has no readable duration.`);
      const trim = trimFor(person, clip, duration);
      const audio = metadata.streams.some((stream) => stream.codec_type === 'audio');
      const output = path.join(temporary, `clip-${index}.mp4`);
      const hdr = ['smpte2084', 'arib-std-b67'].includes(video.color_transfer);
      const colorFilter = hdr
        ? 'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,'
        : '';
      const args = ['-y', '-v', 'error', '-ss', String(trim.start), '-i', clip];
      if (!audio)
        args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
      args.push(
        '-t',
        String(trim.duration),
        '-map',
        '0:v:0',
        '-map',
        audio ? '0:a:0' : '1:a:0',
        '-vf',
        colorFilter + fit,
        '-af',
        'loudnorm=I=-16:TP=-1.5:LRA=11',
        ...encode,
        '-maxrate',
        '5M',
        '-bufsize',
        '10M',
        output,
      );
      await run(ffmpeg, args);
      const actualDuration = Number((await probe(output)).format.duration);
      chapters.push({
        id: `clip-${index + 1}`,
        title: inbox.videos.length === 1 ? 'A birthday wish' : `Birthday wish · Part ${index + 1}`,
        type: 'clip',
        start: cursor,
        end: cursor + actualDuration,
      });
      cursor += actualDuration;
      segments.push(output);
    }

    const photoDirectory = path.join(temporary, 'photos');
    await fs.mkdir(photoDirectory, { recursive: true });
    const photos = [];
    const canvasFiles = [];
    for (const [index, photo] of inbox.photos.entries()) {
      const id = String(index + 1).padStart(2, '0');
      const full = path.join(photoDirectory, `${id}.webp`);
      const dimensions = await picture(photo, full, 1920, 1080, temporary);
      await picture(photo, path.join(photoDirectory, `${id}-thumb.webp`), 480, 270, temporary);
      const canvas = path.join(temporary, `photo-${id}.png`);
      await sharp(full).png().toFile(canvas);
      canvasFiles.push(canvas);
      photos.push({
        src: `photos/${id}.webp`,
        thumbnail: `photos/${id}-thumb.webp`,
        width: dimensions.width,
        height: dimensions.height,
        ...(person.photoCaptions?.[path.basename(photo)]
          ? { caption: person.photoCaptions[path.basename(photo)] }
          : {}),
      });
    }
    if (photos.length) {
      const dwell = person.photoDurationSeconds ?? 5;
      const transition = Math.min(0.3, dwell / 4);
      const montageDuration = dwell * photos.length - transition * (photos.length - 1);
      const args = ['-y', '-v', 'error'];
      for (const photo of canvasFiles)
        args.push('-loop', '1', '-framerate', '30', '-t', String(dwell), '-i', photo);
      const filters = canvasFiles.map(
        (_, i) => `[${i}:v]format=yuv420p,setsar=1,settb=AVTB[v${i}]`,
      );
      let label = 'v0';
      for (let index = 1; index < photos.length; index++) {
        const next = `mix${index}`;
        filters.push(
          `[${label}][v${index}]xfade=transition=fade:duration=${transition}:offset=${(dwell - transition) * index}[${next}]`,
        );
        label = next;
      }
      filters.push(
        `[${label}]fade=t=in:st=0:d=0.3,fade=t=out:st=${Math.max(0, montageDuration - 0.3)}:d=0.3[montage]`,
      );
      const music = person.musicFile ? path.resolve(ROOT, person.musicFile) : null;
      if (music) args.push('-stream_loop', '-1', '-i', music);
      else args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=48000');
      args.push(
        '-filter_complex_threads',
        '1',
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[montage]',
        '-map',
        `${photos.length}:a:0`,
        '-af',
        music
          ? `volume=0.22,afade=t=in:st=0:d=1,afade=t=out:st=${Math.max(0, montageDuration - 1)}:d=1`
          : 'anull',
        '-t',
        String(montageDuration),
        ...encode,
        path.join(temporary, 'montage.mp4'),
      );
      await run(ffmpeg, args);
      photos.forEach((_, index) =>
        chapters.push({
          id: `photo-${index + 1}`,
          title:
            person.photoCaptions?.[path.basename(inbox.photos[index])] || `Memory ${index + 1}`,
          type: 'photo',
          photoIndex: index,
          start: cursor + index * (dwell - transition),
          end: cursor + Math.min(montageDuration, index * (dwell - transition) + dwell),
        }),
      );
      segments.push(path.join(temporary, 'montage.mp4'));
    }
    const list = segments
      .map((file) => `file '${file.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
      .join('\n');
    await fs.writeFile(path.join(temporary, 'segments.txt'), list);
    const primary = path.join(temporary, 'watch-1080.mp4');
    await run(ffmpeg, [
      '-y',
      '-v',
      'error',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      path.join(temporary, 'segments.txt'),
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      primary,
    ]);
    await run(ffmpeg, [
      '-y',
      '-v',
      'error',
      '-i',
      primary,
      '-vf',
      'scale=1280:720',
      ...encode,
      '-maxrate',
      '3M',
      '-bufsize',
      '6M',
      path.join(temporary, 'watch-720.mp4'),
    ]);
    const finalProbe = await probe(primary);
    const duration = Number(finalProbe.format.duration);
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error('Prepared movie has no valid duration.');
    const previewStart = Math.max(0, Math.min(person.previewStartSeconds ?? 0, duration - 0.2));
    const previewDuration = Math.min(person.previewDurationSeconds ?? 8, duration - previewStart);
    await run(ffmpeg, [
      '-y',
      '-v',
      'error',
      '-ss',
      String(previewStart),
      '-i',
      primary,
      '-t',
      String(previewDuration),
      '-an',
      '-vf',
      'scale=640:360',
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '26',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '2',
      '-movflags',
      '+faststart',
      path.join(temporary, 'preview.mp4'),
    ]);
    const extracted = path.join(temporary, 'extracted-cover.png');
    const artwork = inbox.artwork[0];
    if (!artwork)
      await run(ffmpeg, [
        '-y',
        '-v',
        'error',
        '-ss',
        String(Math.min(person.posterTimeSeconds ?? 0.25, duration / 2)),
        '-i',
        primary,
        '-frames:v',
        '1',
        extracted,
      ]);
    await picture(artwork ?? extracted, path.join(temporary, 'poster.webp'), 1280, 720, temporary);
    await picture(
      artwork ?? extracted,
      path.join(temporary, 'backdrop.webp'),
      1920,
      1080,
      temporary,
    );
    await picture(
      artwork ?? extracted,
      path.join(temporary, 'poster-tall.webp'),
      600,
      900,
      temporary,
    );
    let captions;
    if (inbox.captions.length) {
      const vtt = await fs.readFile(inbox.captions[0], 'utf8');
      const errors = validateVtt(vtt, duration);
      if (errors.length) throw new Error(errors.join('\n'));
      await fs.writeFile(path.join(temporary, 'captions.vtt'), vtt);
      captions = 'captions.vtt';
    }
    const keep = new Set([
      'watch-1080.mp4',
      'watch-720.mp4',
      'preview.mp4',
      'poster.webp',
      'backdrop.webp',
      'poster-tall.webp',
      'photos',
      'captions.vtt',
    ]);
    for (const file of await fs.readdir(temporary))
      if (!keep.has(file)) await fs.rm(path.join(temporary, file), { force: true });
    // Every deletion stays inside this contributor's generated working directory.
    if (await exists(destination))
      throw new Error(
        'Revision already exists; existing successful output has been preserved. Retry with --force.',
      );
    const safeParent = path.resolve(parent) + path.sep;
    if (
      !path.resolve(temporary).startsWith(safeParent) ||
      !path.resolve(destination).startsWith(safeParent)
    )
      throw new Error('Refusing unsafe generated media publication.');
    // Files are unreferenced until the catalog is committed below. Copying is
    // more reliable than renaming a directory watched by Vite/Defender on Windows.
    await fs.cp(temporary, destination, { recursive: true, errorOnExist: true, force: false });
    await fs
      .rm(temporary, { recursive: true, force: true })
      .catch(() =>
        console.warn(
          `${person.id}: successful output published; temporary files could not be removed yet.`,
        ),
      );
    const prefix = `/media/generated/${person.id}/${revision}`;
    return {
      ...authored(person),
      status: 'ready',
      revision,
      poster: `${prefix}/poster.webp`,
      backdrop: `${prefix}/backdrop.webp`,
      tallPoster: `${prefix}/poster-tall.webp`,
      duration,
      sources: { 1080: `${prefix}/watch-1080.mp4`, 720: `${prefix}/watch-720.mp4` },
      preview: `${prefix}/preview.mp4`,
      photos: photos.map((photo) => ({
        ...photo,
        src: `${prefix}/${photo.src}`,
        thumbnail: `${prefix}/${photo.thumbnail}`,
      })),
      chapters,
      ...(captions ? { captions: `${prefix}/${captions}` } : {}),
    };
  } catch (error) {
    // Retain the failed temporary folder for diagnosis; no source or successful revision is removed.
    throw error;
  }
}

for (const person of people) {
  const old = previousById.get(person.id);
  if (requested && person.id !== requested) {
    catalog.push(old ? { ...old, ...authored(person) } : pending(person));
    continue;
  }
  const inbox = await inspectInbox(person);
  if (inbox.errors.length) {
    problems++;
    console.error(`${person.id}: ${inbox.errors.join('\n')}`);
    catalog.push(
      old?.status === 'ready'
        ? { ...old, ...authored(person) }
        : { ...pending(person), status: 'error' },
    );
    continue;
  }
  if (!inbox.videos.length) {
    if (old?.status === 'ready') {
      console.log(`${person.id}: keeping prepared movie (no source videos currently in inbox).`);
      catalog.push({ ...old, ...authored(person) });
    } else {
      console.log(`${person.id}: awaiting video clips.`);
      catalog.push(pending(person));
    }
    continue;
  }
  try {
    const hash = await hashInputs(person, inbox);
    const oldHash = old?.revision?.split('-')[0];
    const completeOld =
      old?.sources['1080'] &&
      old?.sources['720'] &&
      (await exists(path.join(ROOT, 'public', old.sources['1080']))) &&
      (await exists(path.join(ROOT, 'public', old.sources['720'])));
    if (!force && oldHash === hash && old.status === 'ready' && completeOld) {
      console.log(`${person.id}: unchanged.`);
      catalog.push({ ...old, ...authored(person) });
      continue;
    }
    const revision =
      force || (await exists(path.join(ROOT, 'public/media/generated', person.id, hash)))
        ? `${hash}-${Date.now()}`
        : hash;
    console.log(
      `${person.id}: preparing ${inbox.videos.length} clip(s) + ${inbox.photos.length} photo(s)…`,
    );
    catalog.push(await prepare(person, inbox, revision));
    console.log(`${person.id}: ready.`);
  } catch (error) {
    problems++;
    console.error(`${person.id}: ${error.message}`);
    catalog.push(
      old?.status === 'ready'
        ? { ...old, ...authored(person) }
        : { ...pending(person), status: 'error' },
    );
  }
  await writeJson(path.join(ROOT, 'src/generated/catalog.json'), {
    movies: catalog.concat(
      people.slice(catalog.length).map((entry) => previousById.get(entry.id) ?? pending(entry)),
    ),
  });
}
catalog.sort((a, b) => a.displayOrder - b.displayOrder);
await writeJson(path.join(ROOT, 'src/generated/catalog.json'), { movies: catalog });
await writeJson(path.join(ROOT, 'public/catalog.json'), { movies: catalog });
try {
  await prepareShared();
} catch (error) {
  problems++;
  console.error(`Shared artwork: ${error.message}`);
}
console.log(
  `\nPreparation finished: ${catalog.filter((movie) => movie.status === 'ready').length}/20 ready. Originals preserved.`,
);
if (problems) process.exitCode = 1;
