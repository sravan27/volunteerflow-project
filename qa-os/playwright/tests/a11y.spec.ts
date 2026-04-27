import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { CRITICAL_ROUTES } from '../helpers/routes';
import { authStateExists, authStatePath } from '../helpers/auth';
import { requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

for (const route of CRITICAL_ROUTES) {
  test(`a11y: ${route} has no critical axe violations`, async ({ page }) => {
    await page.goto(route);
    await page.waitForLoadState('networkidle');

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();

    const critical = results.violations.filter(v => v.impact === 'critical');

    if (critical.length > 0) {
      const summary = critical
        .map(v => `  • ${v.id}: ${v.description} (${v.nodes.length} node(s))`)
        .join('\n');
      console.error(`[A11Y] Critical violations on ${route}:\n${summary}`);
    }

    expect(critical, `Critical axe violations on ${route}`).toHaveLength(0);

    const serious = results.violations.filter(v => v.impact === 'serious' || v.impact === 'moderate');
    if (serious.length > 0) {
      console.warn(`[A11Y WARN] ${serious.length} serious/moderate violation(s) on ${route}`);
    }
  });
}

test('a11y: /dashboard has no critical axe violations (owner)', async ({ browser }) => {
  if (!authStateExists('owner')) {
    test.skip(true, 'Skipping: owner auth state not available');
    return;
  }
  const ctx = await browser.newContext({ storageState: authStatePath('owner') });
  const page = await ctx.newPage();
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const critical = results.violations.filter(v => v.impact === 'critical');
  expect(critical, 'No critical violations on /dashboard').toHaveLength(0);
  await ctx.close();
});
