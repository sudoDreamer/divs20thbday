import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const catalog = JSON.parse(
  readFileSync(new URL('../src/generated/catalog.json', import.meta.url), 'utf8'),
);
const storageKey = 'birthday-originals:v1';
let fixtureRoot = '';
let videoBytes: Buffer;

test.beforeAll(async () => {
  fixtureRoot = await mkdtemp(path.join(tmpdir(), 'birthday-playback-'));
  const output = path.join(fixtureRoot, 'sample.mp4');
  const ffmpeg = require('ffmpeg-static') as string;
  execFileSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=duration=12:size=320x180:rate=15',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000:duration=12',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-crf',
      '32',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '64k',
      '-movflags',
      '+faststart',
      '-shortest',
      output,
    ],
    { windowsHide: true, timeout: 30_000 },
  );
  videoBytes = await readFile(output);
});
test.afterAll(async () => {
  if (
    fixtureRoot &&
    path.dirname(path.resolve(fixtureRoot)) === path.resolve(tmpdir()) &&
    path.basename(fixtureRoot).startsWith('birthday-playback-')
  ) {
    await rm(fixtureRoot, { recursive: true, force: true });
  }
});

async function installFixture(page: Page, twoReady = false) {
  const movies = structuredClone(catalog.movies);
  Object.assign(movies[0], {
    status: 'ready',
    revision: 'browser-fixture-v1',
    duration: 12,
    sources: { '1080': '/test-media/watch-1080.mp4', '720': '/test-media/watch-720.mp4' },
    preview: '/test-media/preview.mp4',
    chapters: [
      { id: 'wish', title: 'Birthday wish', start: 0, end: 6, type: 'clip' },
      { id: 'photo-01', title: 'Memory one', start: 6, end: 9, type: 'photo', photoIndex: 0 },
      { id: 'photo-02', title: 'Memory two', start: 9, end: 12, type: 'photo', photoIndex: 1 },
    ],
    photos: [
      {
        src: '/artwork/placeholders/person-01.svg',
        thumbnail: '/artwork/placeholders/person-01.svg',
        caption: 'The first memory',
      },
      {
        src: '/artwork/placeholders/person-02.svg',
        thumbnail: '/artwork/placeholders/person-02.svg',
        caption: 'The second memory',
      },
    ],
  });
  if (twoReady)
    Object.assign(movies[1], {
      status: 'ready',
      revision: 'browser-fixture-v1',
      duration: 12,
      sources: { '1080': '/test-media/watch-1080.mp4', '720': '/test-media/watch-720.mp4' },
      preview: '/test-media/preview-second.mp4',
    });
  await page.route('**/catalog.json', (route) => route.fulfill({ json: { movies } }));
  await page.route('**/test-media/*.mp4', (route) => {
    const range = route.request().headers().range;
    const match = range && /^bytes=(\d+)-(\d*)$/.exec(range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2]
        ? Math.min(Number(match[2]), videoBytes.length - 1)
        : videoBytes.length - 1;
      return route.fulfill({
        status: 206,
        contentType: 'video/mp4',
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end}/${videoBytes.length}`,
        },
        body: videoBytes.subarray(start, end + 1),
      });
    }
    return route.fulfill({
      contentType: 'video/mp4',
      headers: { 'Accept-Ranges': 'bytes' },
      body: videoBytes,
    });
  });
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) {
      const profile = () => ({
        prefs: { previewAutoplay: true, nextAutoplay: false },
        saved: [],
        liked: [],
        progress: {},
      });
      localStorage.setItem(
        key,
        JSON.stringify({
          version: 1,
          selectedProfile: 'divisha',
          profiles: { divisha: profile(), divu: profile(), divv: profile() },
        }),
      );
    }
    sessionStorage.setItem('birthday:intro', 'seen');
  }, storageKey);
}

test('a real MP4 plays, changes quality without losing place, and preserves completed progress', async ({
  page,
}) => {
  await installFixture(page);
  await page.goto('/watch/person-01');
  const video = page.locator('video.player-video');
  await expect(video).toHaveCount(1);
  await expect
    .poll(() => video.evaluate((video) => (video as HTMLVideoElement).readyState))
    .toBeGreaterThanOrEqual(1);
  if (await video.evaluate((video) => (video as HTMLVideoElement).paused))
    await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect
    .poll(() => video.evaluate((video) => (video as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0);
  await video.evaluate((video) => {
    const element = video as HTMLVideoElement;
    element.currentTime = 7;
    element.pause();
  });
  await expect(page.getByRole('combobox', { name: 'Movie chapters' })).toHaveValue('photo-01');
  const quality = page.getByRole('combobox', { name: 'Video quality' });
  const other = (await quality.inputValue()) === '1080' ? '720' : '1080';
  await quality.selectOption(other);
  await expect
    .poll(() => video.evaluate((video) => (video as HTMLVideoElement).currentTime))
    .toBeGreaterThanOrEqual(6.9);
  await video.evaluate(async (video) => {
    const element = video as HTMLVideoElement;
    element.currentTime = element.duration - 0.2;
    await element.play();
  });
  await expect(page.getByRole('region', { name: 'End of the birthday collection' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to browsing', exact: true }).click();
  const data = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || '{}'),
    storageKey,
  );
  expect(data.profiles.divisha.progress['person-01'].completed).toBe(true);
});

test('prepared photographs open in a keyboard-accessible gallery and return focus', async ({
  page,
}) => {
  await installFixture(page);
  await page.goto('/title/person-01/photos');
  const first = page.getByRole('button', { name: 'Open memory 1: The first memory' });
  await first.click();
  const lightbox = page.getByRole('dialog');
  await expect(lightbox.getByText('The first memory', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(lightbox.getByText('The second memory', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toHaveCount(0);
  await expect(first).toBeFocused();
});

test('reduced motion suppresses automatic card preview requests', async ({ page, isMobile }) => {
  await installFixture(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const previewRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/test-media/preview.mp4')) previewRequests.push(request.url());
  });
  await page.goto('/browse');
  const first = page.locator(
    'section[aria-label="Your Birthday Originals"] [data-person="person-01"]',
  );
  await expect(first).toBeVisible();
  if (!isMobile) {
    await first.hover();
    // Exercise the complete 450ms hover-intent + 250ms preview delay.
    await page.waitForTimeout(950);
  }
  await expect(page.locator('.expanded-card video')).toHaveCount(0);
  expect(previewRequests).toEqual([]);
});

test('desktop hover previews follow intent and stop when switching cards or scrolling', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Touch browsing opens title details directly.');
  await installFixture(page, true);
  await page.goto('/browse');
  const rail = page.locator('section[aria-label="Your Birthday Originals"]');
  const first = rail.locator('[data-person="person-01"]');
  await first.scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await first.hover();
  await expect(page.locator('.expanded-card')).toHaveCount(0);
  const expanded = page.locator('.expanded-card');
  await expect(expanded).toBeVisible();
  await expect(expanded.locator('video')).toHaveCount(1);
  await expect
    .poll(() => expanded.locator('video').evaluate((video) => !(video as HTMLVideoElement).paused))
    .toBe(true);
  await rail.locator('[data-person="person-02"]').hover();
  await expect(expanded.getByRole('heading', { name: 'Birthday Original 02' })).toBeVisible();
  await expect(expanded.locator('video')).toHaveCount(1);
  expect(
    await page
      .locator('video')
      .evaluateAll(
        (videos) => videos.filter((video) => !(video as HTMLVideoElement).paused).length,
      ),
  ).toBeLessThanOrEqual(1);
  await page.evaluate(() => window.scrollBy({ top: 180, behavior: 'instant' }));
  await expect(expanded).toHaveCount(0);
});
