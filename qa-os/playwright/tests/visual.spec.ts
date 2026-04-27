import { test, expect } from '@playwright/test';
import { CRITICAL_ROUTES } from '../helpers/routes';
import { requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Visual: layout integrity', () => {
  for (const route of CRITICAL_ROUTES) {
    test(`visual: ${route} has visible content and no broken images`, async ({ page }) => {
      await page.goto(route);
      await page.waitForLoadState('networkidle');

      const bodyText = (await page.locator('body').textContent()) ?? '';
      expect(
        bodyText.trim().length,
        `${route} should have visible content`
      ).toBeGreaterThan(50);

      const brokenImages: string[] = await page.evaluate(() =>
        Array.from(document.images)
          .filter(img => img.complete && img.naturalWidth === 0)
          .map(img => img.src)
      );
      expect(
        brokenImages,
        `No broken images on ${route}: ${brokenImages.join(', ')}`
      ).toHaveLength(0);
    });
  }

  test('visual: navigation is visible on home page', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('nav, header').first()).toBeVisible();
  });

  test('visual: home page screenshot matches baseline (desktop)', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('home-desktop.png', {
      maxDiffPixelRatio: 0.05,
      timeout: 15000,
    });
  });

  test('visual: pricing page screenshot matches baseline (desktop)', async ({ page }) => {
    await page.goto('/pricing');
    await page.waitForLoadState('networkidle');
    await expect(page).toHaveScreenshot('pricing-desktop.png', {
      maxDiffPixelRatio: 0.05,
      timeout: 15000,
    });
  });
});
