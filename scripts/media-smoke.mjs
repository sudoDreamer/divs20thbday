// Explicit integration check. Creates tiny synthetic media, checks real FFmpeg
// assembly, and restores the contributor inbox and authored/generated catalogs.
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  ROOT,
  readJson,
  writeJson,
  exists,
  inspectInbox,
  resolveBinary,
  run,
  probe,
} from './media-lib.mjs';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const personId = 'person-20';
const ffmpeg = resolveBinary('ffmpeg');
await run(ffmpeg, ['-version']);
const peopleFile = path.join(ROOT, 'content/people.json');
const people = await readJson(peopleFile);
const person = people.find((entry) => entry.id === personId);
const inbox = await inspectInbox(person);
if (inbox.videos.length || inbox.photos.length || inbox.artwork.length || inbox.captions.length)
  throw new Error('Smoke test needs the empty person-20 slot; no files were changed.');
const snapshots = new Map();
for (const relative of [
  'content/people.json',
  'content/site.json',
  'content/profiles.json',
  'src/generated/catalog.json',
  'public/catalog.json',
]) {
  const file = path.join(ROOT, relative);
  snapshots.set(file, await fs.readFile(file));
}
const generatedRoot = path.resolve(ROOT, 'public/media/generated', personId);
const originalDirectories = new Set(await fs.readdir(generatedRoot).catch(() => []));
const created = [
  path.join(inbox.base, 'videos/01-smoke-audible.mp4'),
  path.join(inbox.base, 'videos/02-smoke-silent.mp4'),
  path.join(inbox.base, 'photos/01-smoke-portrait.png'),
  path.join(inbox.base, 'photos/02-smoke-landscape.png'),
  path.join(inbox.base, 'videos/01-smoke-duplicate.mp4'),
  path.join(inbox.base, 'videos/03-smoke-corrupt.mp4'),
];

try {
  await run(ffmpeg, [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=0x245b68:s=240x400:r=30',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:sample_rate=48000',
    '-t',
    '0.7',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-threads',
    '2',
    created[0],
  ]);
  await run(ffmpeg, [
    '-y',
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=0xb34b43:s=400x240:r=30',
    '-t',
    '0.6',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-pix_fmt',
    'yuv420p',
    '-an',
    '-threads',
    '2',
    created[1],
  ]);
  await sharp({ create: { width: 160, height: 240, channels: 3, background: '#d6c09c' } })
    .png()
    .toFile(created[2]);
  await sharp({ create: { width: 320, height: 240, channels: 3, background: '#526c5f' } })
    .png()
    .toFile(created[3]);
  person.photoDurationSeconds = 1;
  person.clipTrims = { '01-smoke-audible.mp4': { start: 0.1, end: 0.6 } };
  await writeJson(peopleFile, people);
  const prepared = await run(process.execPath, ['scripts/media-prepare.mjs', '--person', personId]);
  const movie = (await readJson(path.join(ROOT, 'src/generated/catalog.json'))).movies.find(
    (entry) => entry.id === personId,
  );
  assert.equal(movie.status, 'ready', prepared.stdout + prepared.stderr);
  assert.equal(movie.photos.length, 2);
  assert.equal(movie.chapters.length, 4);
  assert.deepEqual(
    movie.chapters.map((chapter) => chapter.type),
    ['clip', 'clip', 'photo', 'photo'],
  );
  assert.ok(movie.duration >= 2.7 && movie.duration < 4, `Unexpected duration ${movie.duration}`);
  assert.ok(movie.chapters[0].end < 0.7, 'The requested clip trim was not applied.');
  for (const [quality, expectedWidth] of [
    ['1080', 1920],
    ['720', 1280],
  ]) {
    const metadata = await probe(path.join(ROOT, 'public', movie.sources[quality]));
    assert.equal(
      metadata.streams.find((stream) => stream.codec_type === 'video').width,
      expectedWidth,
    );
    assert.ok(metadata.streams.some((stream) => stream.codec_type === 'audio'));
  }
  const teaser = await probe(path.join(ROOT, 'public', movie.preview));
  assert.equal(
    teaser.streams.some((stream) => stream.codec_type === 'audio'),
    false,
  );
  const repeat = await run(process.execPath, ['scripts/media-prepare.mjs', '--person', personId]);
  assert.match(repeat.stdout, /unchanged/);
  assert.equal(
    (await readJson(path.join(ROOT, 'src/generated/catalog.json'))).movies.find(
      (entry) => entry.id === personId,
    ).revision,
    movie.revision,
  );
  await fs.copyFile(created[0], created[4]);
  await assert.rejects(
    run(process.execPath, ['scripts/media-prepare.mjs', '--person', personId]),
    /duplicate ordering prefix/,
  );
  assert.equal(
    (await readJson(path.join(ROOT, 'src/generated/catalog.json'))).movies.find(
      (entry) => entry.id === personId,
    ).revision,
    movie.revision,
  );
  await fs.unlink(created[4]);
  await fs.writeFile(created[5], 'This is deliberately not a video.');
  await assert.rejects(
    run(process.execPath, ['scripts/media-prepare.mjs', '--person', personId]),
    /failed/,
  );
  assert.equal(
    (await readJson(path.join(ROOT, 'src/generated/catalog.json'))).movies.find(
      (entry) => entry.id === personId,
    ).revision,
    movie.revision,
  );
  console.log(
    'PASS: trimmed audible portrait + silent landscape clips, two photos/dissolves, dual qualities, muted teaser, chapters, repeat skip, and safe error retention.',
  );
} finally {
  for (const [file, contents] of snapshots) await fs.writeFile(file, contents);
  for (const file of created)
    if (await exists(file)) {
      const absolute = path.resolve(file);
      if (!absolute.startsWith(path.resolve(inbox.base) + path.sep))
        throw new Error('Refusing unsafe smoke-fixture cleanup.');
      await fs.unlink(absolute);
    }
  for (const directory of await fs.readdir(generatedRoot).catch(() => []))
    if (!originalDirectories.has(directory)) {
      const absolute = path.resolve(generatedRoot, directory);
      if (!absolute.startsWith(generatedRoot + path.sep))
        throw new Error('Refusing unsafe generated cleanup.');
      await fs.rm(absolute, { recursive: true, force: true });
    }
  console.log('Smoke fixtures removed; original content and catalogs restored.');
}
