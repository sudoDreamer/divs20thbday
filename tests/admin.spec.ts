import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalServer } from '../scripts/serve-local.mjs';

const require = createRequire(import.meta.url);
test.use({ actionTimeout: 15_000 });
const repoRoot = path.resolve(fileURLToPath(new URL('../', import.meta.url)));
const actualPeoplePath = path.join(repoRoot, 'content/people.json');
let fixtureRoot = '';
let base = '';
let server: ReturnType<typeof createLocalServer>;
let videoFile = '';
let photoFile = '';
let originalPeopleHash = '';

const hash = (content: Buffer) => createHash('sha256').update(content).digest('hex');

async function selectFirstPerson(page: Page) {
  await expect(page.getByLabel('Contributor name', { exact: true })).toBeVisible();
  const mobilePicker = page.getByRole('combobox', { name: 'Contributor', exact: true });
  if (await mobilePicker.isVisible()) {
    await expect(mobilePicker.locator('option')).toHaveCount(20);
    await mobilePicker.selectOption('person-01');
  } else {
    await expect(page.locator('.admin-person-button')).toHaveCount(20);
    await page.locator('.admin-person-button[data-person="person-01"]').click();
  }
}

test.beforeAll(async () => {
  originalPeopleHash = hash(await readFile(actualPeoplePath));
  fixtureRoot = await mkdtemp(path.join(tmpdir(), 'birthday-admin-e2e-'));
  for (const directory of ['content', 'public', 'src/generated', 'fixtures']) {
    await mkdir(path.join(fixtureRoot, directory), { recursive: true });
  }
  for (const file of ['people.json', 'profiles.json', 'site.json', 'dedication.md']) {
    await copyFile(path.join(repoRoot, 'content', file), path.join(fixtureRoot, 'content', file));
  }
  for (const destination of ['public/catalog.json', 'src/generated/catalog.json']) {
    await copyFile(
      path.join(repoRoot, 'src/generated/catalog.json'),
      path.join(fixtureRoot, destination),
    );
  }
  videoFile = path.join(fixtureRoot, 'fixtures', 'birthday-message.mp4');
  photoFile = path.join(fixtureRoot, 'fixtures', 'birthday-photo.png');
  execFileSync(
    require('ffmpeg-static') as string,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=duration=2:size=320x180:rate=15',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:sample_rate=48000:duration=2',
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
      videoFile,
    ],
    { windowsHide: true, timeout: 30_000 },
  );
  await require('sharp')({
    create: { width: 120, height: 180, channels: 3, background: '#b9a178' },
  })
    .png()
    .toFile(photoFile);
  server = createLocalServer({
    root: path.join(repoRoot, 'dist'),
    projectRoot: fixtureRoot,
    admin: true,
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

test.afterAll(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  expect(hash(await readFile(actualPeoplePath)), 'The real contributor metadata is unchanged').toBe(
    originalPeopleHash,
  );
  const resolved = path.resolve(fixtureRoot);
  if (
    fixtureRoot &&
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('birthday-admin-e2e-')
  ) {
    await rm(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  }
});

test('Developer uploads and edits persist, and preparation makes a real movie available without rebuilding', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(180_000);
  await page.goto(`${base}/profiles`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.locator('.developer-profile').click();
  await expect(page).toHaveURL(`${base}/admin`);
  await selectFirstPerson(page);

  await page.getByLabel('Contributor name', { exact: true }).fill('Admin Test Contributor');
  await page.getByLabel('Movie title', { exact: true }).fill('A Test Birthday Original');
  await page.getByLabel('Relationship', { exact: true }).fill('Friend');
  await page.getByLabel('Synopsis', { exact: true }).fill('A locally uploaded birthday wish.');
  await page.getByText('More options', { exact: true }).click();
  await page.getByLabel('Photo duration (seconds)', { exact: true }).fill('1');
  await page.getByLabel('Friends', { exact: true }).check();
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await expect
    .poll(async () => {
      const response = await request.get(`${base}/catalog.json`);
      const catalog = await response.json();
      return catalog.movies.find((person: { id: string }) => person.id === 'person-01')
        ?.contributorName;
    })
    .toBe('Admin Test Contributor');

  await page.getByLabel('Upload videos', { exact: true }).setInputFiles(videoFile);
  await expect
    .poll(async () => {
      const state = await (await request.get(`${base}/api/admin`)).json();
      return state.people.find((person: { id: string }) => person.id === 'person-01')?.files.videos
        .length;
    })
    .toBe(1);
  await page.getByLabel('Upload photos', { exact: true }).setInputFiles(photoFile);
  await expect
    .poll(async () => {
      const state = await (await request.get(`${base}/api/admin`)).json();
      return state.people.find((person: { id: string }) => person.id === 'person-01')?.files.photos
        .length;
    })
    .toBe(1);
  const inventory = await (await request.get(`${base}/api/admin`)).json();
  const edited = inventory.people.find((person: { id: string }) => person.id === 'person-01');
  expect(edited.files.videos[0].name).toMatch(/^01[-_ ]/);
  expect(edited.files.photos[0].name).toMatch(/^01[-_ ]/);
  expect(
    await readFile(
      path.join(fixtureRoot, 'media-inbox/people/person-01/videos', edited.files.videos[0].name),
    ),
  ).toEqual(await readFile(videoFile));

  await page.getByRole('button', { name: 'Prepare movie', exact: true }).click();
  await expect
    .poll(
      async () => {
        const body = await (await request.get(`${base}/api/admin/jobs/current`)).json();
        return body.job?.status;
      },
      { timeout: 120_000, intervals: [250, 500, 1000] },
    )
    .toBe('completed');
  await expect(page.getByRole('heading', { name: 'Movie ready', exact: true })).toBeVisible();
  await page.reload();
  await selectFirstPerson(page);
  await expect(page.getByLabel('Contributor name', { exact: true })).toHaveValue(
    'Admin Test Contributor',
  );
  await expect(page.getByLabel('Movie title', { exact: true })).toHaveValue(
    'A Test Birthday Original',
  );
  await page.screenshot({
    path: testInfo.outputPath('developer-ready.png'),
    fullPage: true,
    animations: 'disabled',
  });

  const catalog = await (await request.get(`${base}/catalog.json`)).json();
  const movie = catalog.movies.find((person: { id: string }) => person.id === 'person-01');
  expect(movie.status).toBe('ready');
  expect(movie.movieTitle).toBe('A Test Birthday Original');
  expect(movie.photos).toHaveLength(1);
  expect(movie.chapters.some((chapter: { type: string }) => chapter.type === 'photo')).toBe(true);
  const seeking = await request.get(`${base}${movie.sources['720']}`, {
    headers: { Range: 'bytes=0-100' },
  });
  expect(seeking.status()).toBe(206);

  await page.goto(`${base}/profiles`);
  await page.locator('.profile-choice').filter({ hasText: 'Divisha' }).click();
  await expect(page).toHaveURL(`${base}/browse`);
  await expect(page.locator('.browse-page')).toBeVisible();
  await page.goto(`${base}/title/person-01`);
  await expect(
    page.getByRole('heading', { name: 'A Test Birthday Original', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const video = page.locator('video.player-video');
  await expect(video).toHaveCount(1);
  await expect
    .poll(() => video.evaluate((element) => (element as HTMLVideoElement).readyState))
    .toBeGreaterThanOrEqual(1);
  expect(
    await readFile(
      path.join(fixtureRoot, 'media-inbox/people/person-01/photos', edited.files.photos[0].name),
    ),
  ).toEqual(await readFile(photoFile));
});

test('a static deployment explains that Developer requires the local server', async ({ page }) => {
  await page.route('**/api/admin', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html>Static frontend</html>' }),
  );
  await page.goto(`${base}/admin`);
  await expect(
    page.getByRole('heading', { name: 'Developer tools require the local server', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save changes', exact: true })).toHaveCount(0);
});
