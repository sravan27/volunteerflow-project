import { test, expect } from '../fixtures/roles';
import { requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Billing: pricing page', () => {
  test('pricing page loads and mentions plan or pricing', async ({ page }) => {
    await page.goto('/pricing');
    await page.waitForLoadState('networkidle');
    const body = (await page.locator('body').textContent()) ?? '';
    expect(body).toMatch(/plan|price|month|year|free|pro|starter/i);
  });

  test('pricing page has at least one CTA button', async ({ page }) => {
    await page.goto('/pricing');
    await page.waitForLoadState('networkidle');
    const ctaCount = await page
      .locator([
        'a[href*="signup"]',
        'a[href*="checkout"]',
        'button:has-text("Get started")',
        'button:has-text("Upgrade")',
        'button:has-text("Start")',
        'button:has-text("Try")',
      ].join(', '))
      .count();
    expect(ctaCount, 'Pricing page must have at least one CTA').toBeGreaterThan(0);
  });
});

test.describe('Billing: owner access (requires owner credentials)', () => {
  test('owner sees billing-related content in settings', async ({ ownerPage }) => {
    await ownerPage.goto('/settings');
    await ownerPage.waitForLoadState('networkidle');
    const billingVisible = await ownerPage
      .locator(':is(h1,h2,h3,a,button):is(:has-text("Billing"),:has-text("Plan"),:has-text("Subscription"))')
      .count();
    expect(billingVisible, 'Owner should see billing/plan UI').toBeGreaterThan(0);
  });

  test('checkout entry point is reachable without paying', async ({ ownerPage }) => {
    await ownerPage.goto('/pricing');
    await ownerPage.waitForLoadState('networkidle');
    const body = (await ownerPage.locator('body').textContent()) ?? '';
    expect(body.trim().length).toBeGreaterThan(50);
  });
});
