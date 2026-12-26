import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';

const key = 'birthday-originals:v1';
function initialUser(selectedProfile: string | null = 'divisha') {
  const profile = () => ({
    prefs: { previewAutoplay: true, nextAutoplay: true },
    saved: [],
    liked: [],
    progress: {},
  });
  return {
    version: 1,
    selectedProfile,
    profiles: { divisha: profile(), divu: profile(), divv: profile() },
  };
}
async function seed(page: Page, selectedProfile: string | null = 'divisha') {
  await page.addInitScript(
    ({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
      sessionStorage.setItem('birthday:intro', 'seen');
    },
    { key, state: initialUser(selectedProfile) },
  );
}
function originals(page: Page) {
  return page.locator('section[aria-label="Your Birthday Originals"]');
}

async function settleArtwork(page: Page) {
  await expect
    .poll(() =>
      page.locator('.movie-card .card-artwork-button img').evaluateAll((images) =>
        images
          .filter((image) => {
            const rect = image.getBoundingClientRect();
            return (
              rect.top < innerHeight && rect.bottom > 0 && rect.left < innerWidth && rect.right > 0
            );
          })
          .every(
            (image) =>
              (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0,
          ),
      ),
    )
    .toBe(true);
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

test('opening reveal can be skipped and stays skipped in the same session', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Skip intro' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(page).toHaveURL(/\/profiles$/);
  await page.goto('/');
  await expect(page).toHaveURL(/\/profiles$/);
  expect(await page.evaluate(() => sessionStorage.getItem('birthday:intro'))).toBe('seen');
  await page.goto('/?replay=1');
  await expect(page.getByRole('button', { name: /^Enter/i })).toBeVisible();
  await page.evaluate(() => {
    const original = HTMLMediaElement.prototype.play;
    const state = window as Window & { introPlayback?: string };
    state.introPlayback = 'idle';
    HTMLMediaElement.prototype.play = function () {
      const result = original.call(this);
      void result.then(
        () => {
          state.introPlayback = 'playing';
        },
        () => {
          state.introPlayback = 'blocked';
        },
      );
      return result;
    };
  });
  await page.getByRole('button', { name: /^Enter/i }).click();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { introPlayback?: string }).introPlayback))
    .toBe('playing');
  await expect(page).toHaveURL(/\/profiles$/);
});

test('three profiles open the complete birthday collection', async ({ page }, testInfo) => {
  await seed(page, null);
  await page.goto('/profiles');
  await expect(page.getByRole('heading', { name: 'Who’s watching?' })).toBeVisible();
  await expect(page.locator('.profile-choice')).toHaveCount(4);
  await expect
    .poll(() =>
      page
        .locator('.profile-choice')
        .evaluateAll((elements) =>
          elements.every((element) => getComputedStyle(element).opacity === '1'),
        ),
    )
    .toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('profiles.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.locator('.profile-choice').filter({ hasText: 'Divisha' }).click();
  await expect(page).toHaveURL(/\/browse$/);
  await expect(originals(page).getByTestId('movie-card')).toHaveCount(20);
  await expect(page.getByRole('button', { name: 'Coming soon', exact: true })).toBeDisabled();
  await expect(page.locator('.hero-title')).toContainText('DIVISHA');
  const railGeometry = await page
    .locator('.rail-track')
    .first()
    .evaluate((element) => {
      const rail = element as HTMLElement;
      const first = rail.firstElementChild as HTMLElement;
      return {
        padding: parseFloat(getComputedStyle(rail).paddingLeft),
        firstLeft: first.getBoundingClientRect().left - rail.getBoundingClientRect().left,
      };
    });
  expect(Math.abs(railGeometry.firstLeft - railGeometry.padding)).toBeLessThan(1);
  await page.screenshot({
    path: testInfo.outputPath('browse.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: 'Open profile menu' }).click();
  await page.locator('.profile-menu').getByRole('button', { name: 'Divu', exact: true }).click();
  await expect(page.locator('.hero-title')).toContainText('THE DIVU');
  await expect(originals(page).getByTestId('movie-card')).toHaveCount(20);
});

test('the three profiles have distinct aesthetics without repeating the full library', async ({
  page,
}, testInfo) => {
  await seed(page);
  await page.goto('/browse');
  const artwork = new Set<string>();
  const typeTreatments = new Set<string>();
  for (const [index, profile] of ['Divisha', 'Divu', 'Divv'].entries()) {
    const id = profile.toLowerCase();
    if (index > 0) {
      await page.getByRole('button', { name: 'Open profile menu' }).click();
      await page
        .locator('.profile-menu')
        .getByRole('button', { name: profile, exact: true })
        .click();
    }
    await expect(page.locator('.browse-page')).toHaveClass(new RegExp(`mood-${id}`));
    await expect(page.getByTestId('movie-card')).toHaveCount(20);
    await expect(originals(page).getByTestId('movie-card')).toHaveCount(20);
    const tracks = originals(page).locator('.rail-track');
    await expect(tracks).toHaveCount(4);
    for (const track of await tracks.all()) {
      await expect(track.getByTestId('movie-card')).toHaveCount(5);
      if ((page.viewportSize()?.width || 0) >= 1024) {
        const geometry = await track.evaluate((element) => ({
          width: element.clientWidth,
          content: element.scrollWidth,
        }));
        expect(geometry.content).toBeLessThanOrEqual(geometry.width + 1);
      }
    }
    const contributorIds = await originals(page)
      .getByTestId('movie-card')
      .evaluateAll((cards) => cards.map((card) => card.getAttribute('data-person')));
    expect(contributorIds).toEqual(
      Array.from({ length: 20 }, (_, index) => `person-${String(index + 1).padStart(2, '0')}`),
    );
    await expect(page.locator('.poster-rank')).toHaveCount(0);
    const hero = page.locator('.hero-art img');
    await expect(hero).toHaveAttribute('src', new RegExp(`${id}-hero\\.svg$`));
    await expect(page.locator('.hero-art source')).toHaveAttribute(
      'srcset',
      new RegExp(`${id}-hero-mobile\\.svg$`),
    );
    await expect
      .poll(() => hero.evaluate((image) => (image as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    artwork.add((await hero.getAttribute('src')) || '');
    typeTreatments.add(
      await page.locator('.hero-title > em').evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.fontFamily}|${style.fontStyle}|${style.letterSpacing}`;
      }),
    );
    await expect(
      page.getByText('A little love letter from your people.', { exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText('Twenty people. Twenty ways to say you’re loved.', { exact: true }),
    ).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    await settleArtwork(page);
    await page.screenshot({
      path: testInfo.outputPath(`browse-${id}.png`),
      fullPage: true,
      animations: 'disabled',
    });
  }
  expect(artwork.size).toBe(3);
  expect(typeTreatments.size).toBe(3);
});

test('each profile fits compact phones and desktop widths', async ({ page }, testInfo) => {
  await seed(page);
  await page.goto('/browse');
  for (const profile of ['Divisha', 'Divu', 'Divv']) {
    await page.getByRole('button', { name: 'Open profile menu' }).click();
    await page.locator('.profile-menu').getByRole('button', { name: profile, exact: true }).click();
    for (const width of [320, 393, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      await expect(page.locator('.hero-title')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      ).toBe(true);
      const title = await page.locator('.hero-title').boundingBox();
      expect(title).not.toBeNull();
      expect(title!.x).toBeGreaterThanOrEqual(0);
      expect(title!.x + title!.width).toBeLessThanOrEqual(width + 1);
      const titleLines = await page.locator('.hero-title > *').evaluateAll((elements) =>
        elements.map((element) => ({
          left: element.getBoundingClientRect().left,
          right: element.getBoundingClientRect().right,
        })),
      );
      for (const line of titleLines) {
        expect(line.left).toBeGreaterThanOrEqual(0);
        expect(line.right).toBeLessThanOrEqual(width + 1);
      }
      if (width === 320) {
        await settleArtwork(page);
        await page.screenshot({
          path: testInfo.outputPath(`browse-${profile.toLowerCase()}-320.png`),
          fullPage: true,
          animations: 'disabled',
        });
      }
    }
  }
});

test('pending details save to My List, persist on reload, and remain profile-specific', async ({
  page,
}, testInfo) => {
  await seed(page);
  await page.goto('/browse');
  const card = originals(page).locator('[data-person="person-01"]');
  const explore = card.getByRole('button', { name: 'Explore Birthday Original 01', exact: true });
  await explore.click();
  const details = page.getByRole('dialog');
  await expect(
    details.getByRole('heading', { name: 'Birthday Original 01', exact: true }),
  ).toBeVisible();
  await expect(details.getByText('Premiere arriving soon', { exact: true })).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath('details.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await details.getByRole('button', { name: /Add.*to My List/ }).click();
  await expect(details.getByRole('button', { name: /Remove.*from My List/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/browse$/);
  await expect(explore).toBeFocused();
  await page.getByRole('link', { name: 'My List', exact: true }).click();
  await expect(page.getByTestId('movie-card')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('movie-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Open profile menu' }).click();
  await page.locator('.profile-menu').getByRole('button', { name: 'Divv', exact: true }).click();
  await page.goto('/my-list');
  await expect(page.getByTestId('movie-card')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Your list is empty', exact: true }),
  ).toBeVisible();
});

test('search filters the real catalog and clears an empty result', async ({ page }) => {
  await seed(page);
  await page.goto('/search');
  const search = page.getByRole('textbox', { name: 'Search birthday originals' });
  await search.fill('Person 07');
  await expect(page.getByTestId('movie-card')).toHaveCount(1);
  await expect(
    page.getByRole('button', { name: 'Explore Birthday Original 07', exact: true }),
  ).toBeVisible();
  await search.fill('there-is-nobody-with-this-name');
  await expect(page.getByTestId('movie-card')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'No results for this search.', exact: true }),
  ).toBeVisible();
  await page.locator('.search-field').getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByTestId('movie-card')).toHaveCount(20);
});

test('profile preferences work and persist on the same browser', async ({ page }) => {
  await seed(page);
  await page.goto('/browse');
  await page.getByRole('button', { name: 'Open profile menu' }).click();
  await page.getByRole('button', { name: 'Manage profiles', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Profile name' }).fill('Birthday girl');
  await dialog.getByRole('checkbox', { name: /Autoplay previews/ }).uncheck();
  await dialog.getByRole('checkbox', { name: /Autoplay next wish/ }).uncheck();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  await page.reload();
  const data = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) || '{}'), key);
  expect(data.profiles.divisha.prefs).toMatchObject({
    name: 'Birthday girl',
    previewAutoplay: false,
    nextAutoplay: false,
  });
});

test('birthday lineup opens and closes with the keyboard and restores its trigger', async ({
  page,
}) => {
  await seed(page);
  await page.goto('/browse');
  const trigger = page.getByRole('button', { name: 'Birthday lineup' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Your birthday lineup' })).toBeVisible();
  await expect(dialog.locator('.lineup-list > a')).toHaveCount(20);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('a direct title link survives choosing a profile', async ({ page }) => {
  await seed(page, null);
  await page.goto('/title/person-12');
  await expect(page).toHaveURL(/\/profiles\?next=/);
  await page.locator('.profile-choice').filter({ hasText: 'Divv' }).click();
  await expect(page).toHaveURL(/\/title\/person-12$/);
  await expect(
    page.getByRole('heading', { name: 'Birthday Original 12', exact: true }),
  ).toBeVisible();
});

test('empty categories and galleries have intentional states without broken media requests', async ({
  page,
}) => {
  await seed(page);
  const failedMedia: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400 && /\.(mp4|webp|jpg|png|svg)(?:\?|$)/.test(response.url()))
      failedMedia.push(response.url());
  });
  await page.goto('/browse?category=family');
  await expect(
    page.getByRole('heading', { name: 'No titles here yet', exact: true }),
  ).toBeVisible();
  await page.goto('/title/person-01/photos');
  await expect(page.getByRole('heading', { name: 'No photos yet', exact: true })).toBeVisible();
  await page.goto('/watch/person-01');
  await expect(page.getByRole('heading', { name: 'Coming soon', exact: true })).toBeVisible();
  expect(failedMedia).toEqual([]);
});

test('reduced-motion browsing and the finale remain usable without page overflow', async ({
  page,
}) => {
  await seed(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/browse');
  await expect(originals(page).getByTestId('movie-card')).toHaveCount(20);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
  await page.goto('/finale');
  await expect(page.getByRole('heading', { name: 'Happy 20th, Divisha.' })).toBeVisible();
  await expect(page.locator('.finale-credit')).toHaveCount(20);
  await expect(page.locator('.finale-particle')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
});
