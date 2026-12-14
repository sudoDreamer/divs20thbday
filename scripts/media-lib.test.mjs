import test from 'node:test';
import assert from 'node:assert/strict';
import {
  orderFiles,
  VIDEO_EXTENSIONS,
  PHOTO_EXTENSIONS,
  validatePeople,
  trimFor,
  validateVtt,
  collectMediaPaths,
  mapHostedContent,
} from './media-lib.mjs';

test('numeric prefixes sort clips in intended order and ignore instruction files', () => {
  assert.deepEqual(
    orderFiles(
      ['10-last.mp4', '02-middle.mov', '01-first.mp4', 'ADD-VIDEOS-HERE.md'],
      VIDEO_EXTENSIONS,
    ),
    { files: ['01-first.mp4', '02-middle.mov', '10-last.mp4'], errors: [] },
  );
});
test('ambiguous ordering rejects duplicate and absent prefixes', () => {
  const result = orderFiles(['01-first.jpg', '01-second.png', 'holiday.jpeg'], PHOTO_EXTENSIONS);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors.join(' '), /duplicate ordering prefix/);
});
test('contributor contract rejects duplicate IDs, invalid duration, and missing records', () => {
  const people = Array.from({ length: 20 }, (_, i) => ({
    id: `person-${String(i + 1).padStart(2, '0')}`,
    contributorName: `Name ${i}`,
    movieTitle: 'Title',
    displayOrder: i + 1,
    photoDurationSeconds: 5,
  }));
  assert.deepEqual(validatePeople(people), []);
  people[2].id = people[1].id;
  people[3].photoDurationSeconds = 0;
  assert.equal(validatePeople(people).length, 2);
  assert.match(validatePeople(people.slice(1)).join(' '), /exactly 20/);
});
test('malformed contributor field types fail validation without crashing', () => {
  const errors = validatePeople([
    null,
    {
      id: 'person-01',
      contributorName: 4,
      movieTitle: false,
      displayOrder: 0,
      tags: ['unknown'],
      aliases: [42],
    },
  ]);
  assert.ok(errors.length >= 6);
});
test('clip trim validates boundaries without silently cutting speech', () => {
  assert.deepEqual(
    trimFor(
      { id: 'person-01', clipTrims: { '01-test.mp4': { start: 2, end: 8 } } },
      '01-test.mp4',
      10,
    ),
    { start: 2, duration: 6 },
  );
  assert.throws(
    () =>
      trimFor(
        { id: 'person-01', clipTrims: { '01-test.mp4': { start: 8, end: 7 } } },
        '01-test.mp4',
        10,
      ),
    /invalid trim/,
  );
  assert.throws(
    () =>
      trimFor({ id: 'person-01', clipTrims: { '01-test.mp4': { end: 12 } } }, '01-test.mp4', 10),
    /invalid trim/,
  );
});
test('captions need a valid header, timed cue, and within-movie timing', () => {
  assert.deepEqual(validateVtt('WEBVTT\n\n00:00.000 --> 00:02.000\nHappy birthday!\n', 10), []);
  assert.equal(validateVtt('not captions').length, 1);
  assert.equal(validateVtt('WEBVTT\n\n00:05.000 --> 00:12.000\nToo late\n', 10).length, 1);
});
test('hosted publication maps every shared and movie path without mutating local content', () => {
  const movie = {
    status: 'ready',
    poster: '/artwork/default.svg',
    backdrop: '/media/generated/backdrop.webp',
    tallPoster: '/artwork/tall.svg',
    preview: '/media/generated/preview.mp4',
    captions: '/media/generated/captions.vtt',
    sources: { 1080: '/media/generated/watch.mp4' },
    photos: [{ src: '/media/generated/photo.webp', thumbnail: '/media/generated/thumb.webp' }],
  };
  const site = {
    heroArtwork: '/media/shared/hero.webp',
    heroMobileArtwork: '/artwork/mobile.svg',
    heroVideo: '/media/shared/hero.mp4',
    introSound: '/media/shared/intro.mp3',
    finaleMusic: '/media/shared/finale.mp3',
    finalePhotos: ['/media/shared/finale.webp'],
  };
  const profiles = [
    {
      avatar: '/media/shared/avatar.webp',
      heroArtwork: '/media/shared/divu-hero.webp',
      heroMobileArtwork: '/media/shared/divu-mobile.webp',
    },
  ];
  const paths = collectMediaPaths({ movies: [movie] }, site, profiles);
  assert.equal(paths.size, 14);
  assert.equal(paths.has('/artwork/default.svg'), false);
  const mappings = Object.fromEntries(
    [...paths].map((source) => [source, `https://cdn.example${source}`]),
  );
  const hosted = mapHostedContent({ movies: [movie] }, site, profiles, mappings);
  assert.equal(hosted.site.introSound, 'https://cdn.example/media/shared/intro.mp3');
  assert.equal(hosted.profiles[0].avatar, 'https://cdn.example/media/shared/avatar.webp');
  assert.equal(hosted.profiles[0].heroArtwork, 'https://cdn.example/media/shared/divu-hero.webp');
  assert.equal(
    hosted.profiles[0].heroMobileArtwork,
    'https://cdn.example/media/shared/divu-mobile.webp',
  );
  assert.equal(
    hosted.catalog.movies[0].sources['1080'],
    'https://cdn.example/media/generated/watch.mp4',
  );
  assert.equal(movie.sources['1080'], '/media/generated/watch.mp4');
});
