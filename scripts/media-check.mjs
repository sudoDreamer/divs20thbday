import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT,
  readJson,
  validatePeople,
  inspectInbox,
  exists,
  probe,
  trimFor,
  validateVtt,
} from './media-lib.mjs';

const release = process.argv.includes('--release');
const deep = process.argv.includes('--deep');
const people = await readJson(path.join(ROOT, 'content/people.json'));
const catalog = await readJson(path.join(ROOT, 'src/generated/catalog.json'), { movies: [] });
const errors = validatePeople(people);
if (errors.length) {
  console.error(errors.map((error) => `• ${error}`).join('\n'));
  process.exit(1);
}
let ready = 0,
  pending = 0;
for (const person of people) {
  const inbox = await inspectInbox(person);
  errors.push(...inbox.errors);
  const movie = catalog.movies.find((entry) => entry.id === person.id);
  if (movie?.status === 'ready') {
    const sources = Object.values(movie.sources);
    const missing = [];
    for (const source of sources)
      if (source.startsWith('/') && !(await exists(path.join(ROOT, 'public', source))))
        missing.push(source);
    if (missing.length)
      errors.push(`${person.id}: generated movie files are missing. Run media:prepare -- --force.`);
    else ready++;
  } else pending++;
  if (deep)
    for (const clip of inbox.videos) {
      try {
        const metadata = await probe(clip);
        const video = metadata.streams?.find((stream) => stream.codec_type === 'video');
        if (!video) throw new Error('No video stream found.');
        trimFor(person, clip, Number(metadata.format.duration));
      } catch (error) {
        errors.push(`${person.id}/${path.basename(clip)}: ${error.message}`);
      }
    }
  if (deep)
    for (const photo of [...inbox.photos, ...inbox.artwork]) {
      try {
        const { default: sharp } = await import('sharp');
        try {
          await sharp(photo).metadata();
        } catch {
          const metadata = await probe(photo);
          if (!metadata.streams?.some((stream) => stream.codec_type === 'video'))
            throw new Error('No readable image found.');
        }
      } catch (error) {
        errors.push(`${person.id}/${path.basename(photo)}: unreadable photo (${error.message}).`);
      }
    }
  for (const caption of inbox.captions)
    errors.push(
      ...validateVtt(await fs.readFile(caption, 'utf8'), movie?.duration || Infinity).map(
        (error) => `${person.id}: ${error}`,
      ),
    );
  console.log(
    `${movie?.status === 'ready' ? 'READY  ' : 'PENDING'} ${person.id} · ${person.contributorName} · ${inbox.videos.length} clip(s), ${inbox.photos.length} photo(s)`,
  );
}
if (release) {
  if (ready !== 20) errors.push(`Release requires all 20 ready movies; currently ${ready}/20.`);
  for (const person of people)
    if (/^Person\s\d+$/i.test(person.contributorName))
      errors.push(`${person.id}: replace the placeholder contributor name before release.`);
  const profiles = await readJson(path.join(ROOT, 'content/profiles.json'));
  for (const profile of profiles)
    if (/\/artwork\/profiles\/.*\.svg$/.test(profile.avatar))
      errors.push(
        `${profile.name}: replace the illustrated placeholder profile avatar before release.`,
      );
  const site = await readJson(path.join(ROOT, 'content/site.json'));
  if (!site.dedication?.trim())
    errors.push('Add a final dedication in content/site.json before release.');
}
console.log(`\nCollection: ${ready} ready · ${pending} pending · ${errors.length} problem(s).`);
if (!deep)
  console.log(
    'Use --deep to decode/probe original clips; use --release for the final 20-title gate.',
  );
if (errors.length) {
  console.error('\n' + errors.map((error) => `• ${error}`).join('\n'));
  process.exitCode = 1;
}
