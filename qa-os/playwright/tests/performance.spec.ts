import { test, expect } from '@playwright/test';
import { CRITICAL_ROUTES } from '../helpers/routes';
import { requireBaseUrl } from '../helpers/env';

const LCP_HARD_MS = 6000;
const LCP_WARN_MS = 3000;
const TTFB_WARN_MS = 2000;

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Performance: page load times', () => {
  for (const route of CRITICAL_ROUTES.slice(0, 4)) {
    test(`perf: ${route} loads within ${LCP_HARD_MS}ms`, async ({ page }) => {
      const start = Date.now();
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const elapsed = Date.now() - start;

      if (elapsed > LCP_WARN_MS) {
        console.warn(`[PERF WARN] ${route} load time: ${elapsed}ms (target <${LCP_WARN_MS}ms)`);
      }
      expect(elapsed, `${route} must load within ${LCP_HARD_MS}ms`).toBeLessThan(LCP_HARD_MS);
    });
  }

  test('perf: home page TTFB under 2000ms', async ({ page }) => {
    const [response] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === '/'),
      page.goto('/'),
    ]);
    const timing = response.timing();
    const ttfb = timing.responseStart - timing.requestStart;
    if (ttfb > TTFB_WARN_MS) {
      console.warn(`[PERF WARN] Home TTFB: ${ttfb}ms`);
    }
    expect(ttfb, `Home TTFB must be under ${TTFB_WARN_MS}ms`).toBeLessThan(TTFB_WARN_MS);
  });
});

test.describe('Performance: mobile throttled', () => {
  test('perf: pricing loads within limits on mobile viewport', async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
    });
    const page = await ctx.newPage();
    const start = Date.now();
    await page.goto('/pricing');
    await page.waitForLoadState('networkidle');
    const elapsed = Date.now() - start;
    if (elapsed > LCP_WARN_MS) {
      console.warn(`[PERF WARN] /pricing mobile: ${elapsed}ms`);
    }
    expect(elapsed, `Pricing mobile load must be under ${LCP_HARD_MS}ms`).toBeLessThan(LCP_HARD_MS);
    await ctx.close();
  });
});
