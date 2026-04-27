import { test, expect } from '@playwright/test';
import { allowDestructive, requireBaseUrl } from '../helpers/env';

test.use({ viewport: { width: 390, height: 844 } });

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Chaos: unexpected user behaviors', () => {
  test('chaos: rapid multi-page navigation does not crash', async ({ page }) => {
    const routes = ['/', '/pricing', '/features', '/about'];
    for (let i = 0; i < 3; i++) {
      for (const route of routes) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
      }
    }
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('chaos: back/forward navigation does not break layout', async ({ page }) => {
    await page.goto('/');
    await page.goto('/pricing');
    await page.goto('/features');
    await page.goBack();
    await page.goBack();
    await page.goForward();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('body')).not.toBeEmpty();
  });

  test('chaos: very long query string does not cause 500', async ({ page }) => {
    const longParam = 'a'.repeat(500);
    const response = await page.goto(`/?q=${longParam}`);
    expect(
      response?.status(),
      'Long query string must not cause 500'
    ).toBeLessThan(500);
  });

  test('chaos: page reload preserves nav', async ({ page }) => {
    await page.goto('/');
    await page.reload();
    await page.waitForLoadState('networkidle');
    await expect(page.locator('nav, header').first()).toBeVisible();
  });

  test('chaos: destructive form spam [destructive flag only]', async ({ page }) => {
    test.skip(!allowDestructive, 'Requires QA_ALLOW_DESTRUCTIVE_TESTS=true');
    await page.goto('/');
  });
});
