import { test as base, expect } from '@playwright/test';

type BrowserHealth = { pageErrors: string[]; consoleErrors: string[] };

export const test = base.extend<{ browserHealth: BrowserHealth }>({
  browserHealth: [
    async ({ page }, use, testInfo) => {
      const health: BrowserHealth = { pageErrors: [], consoleErrors: [] };
      page.on('pageerror', error => health.pageErrors.push(error.stack || error.message));
      page.on('console', message => {
        if (message.type() === 'error') health.consoleErrors.push(message.text());
      });
      await use(health);
      await testInfo.attach('browser-health', {
        body: JSON.stringify(health, null, 2),
        contentType: 'application/json',
      });
      expect(health.pageErrors, 'No unhandled browser errors').toEqual([]);
      expect(health.consoleErrors, 'No browser console errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
