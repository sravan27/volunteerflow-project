import { test, expect } from '@playwright/test';
import { requireBaseUrl } from '../helpers/env';
import { collectConsoleErrors, collectNetworkFailures } from '../helpers/reporting';
import { CRITICAL_ROUTES } from '../helpers/routes';

test.beforeAll(() => {
  requireBaseUrl();
});

for (const route of CRITICAL_ROUTES) {
  test(`smoke: ${route} loads without 4xx/5xx or JS errors`, async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page);
    const networkFailures = collectNetworkFailures(page);

    const response = await page.goto(route);
    expect(response?.status(), `${route} should return 2xx`).toBeLessThan(400);

    await page.waitForLoadState('networkidle');

    const serverErrors = networkFailures.filter(f => f.status >= 500);
    expect(serverErrors, `No 5xx API errors on ${route}: ${JSON.stringify(serverErrors)}`).toHaveLength(0);

    const jsErrors = consoleErrors.filter(
      e =>
        !e.text.startsWith('Warning:') &&
        !e.text.includes('[HMR]') &&
        // Browser logs background 401s from PlanLoader (/billing/plan) as console errors
        // on all pages for unauthenticated visitors — this is intentional app behaviour.
        !e.text.includes('401')
    );
    if (jsErrors.length > 0) {
      console.warn(`[SMOKE] Console errors on ${route}:`, jsErrors);
    }
    expect(jsErrors, `No JS errors on ${route}`).toHaveLength(0);
  });
}

test('smoke: home page has a non-empty title', async ({ page }) => {
  await page.goto('/');
  const title = await page.title();
  expect(title.trim().length, 'Page title should not be empty').toBeGreaterThan(0);
});

test('smoke: 404 page renders gracefully', async ({ page }) => {
  const response = await page.goto('/this-path-does-not-exist-qa-sentinel');
  expect(response?.status()).toBe(404);
  const body = await page.locator('body').textContent();
  expect(body?.trim().length ?? 0, '404 page should have visible content').toBeGreaterThan(10);
});

test('smoke: navigation element is present on home page', async ({ page }) => {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('nav, header').first()).toBeVisible();
});
