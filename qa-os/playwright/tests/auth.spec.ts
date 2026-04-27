import { test, expect } from '../fixtures/roles';
import { requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Auth: login page structure', () => {
  test('login page renders email + password + submit', async ({ page }) => {
    await page.goto('/auth');
    await expect(page.locator('input[type="email"]').first()).toBeVisible();
    await expect(page.locator('input[type="password"]').first()).toBeVisible();
    await expect(page.locator('button[type="submit"]').first()).toBeVisible();
  });

  test('wrong credentials show an error message', async ({ page }) => {
    await page.goto('/auth');
    await page.locator('input[type="email"]').first().fill('qa-nobody@example.com');
    await page.locator('input[type="password"]').first().fill('wrongpass999');
    await page.locator('button[type="submit"]').first().click();
    await expect(
      page.locator('[role="alert"], .error, [data-error]').first()
    ).toBeVisible({ timeout: 8000 });
  });

  test('unauthenticated visit to /dashboard redirects to /auth', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(url => /auth|login/.test(url), { timeout: 8000 });
    expect(page.url()).toMatch(/auth|login/);
  });
});

test.describe('Auth: session lifecycle (requires credentials)', () => {
  test('owner storageState gives access to /dashboard', async ({ ownerPage }) => {
    await ownerPage.goto('/dashboard');
    await ownerPage.waitForLoadState('networkidle');
    expect(ownerPage.url()).not.toMatch(/\/auth/);
  });

  test('session persists across page reload', async ({ memberPage }) => {
    await memberPage.goto('/dashboard');
    await memberPage.reload();
    await memberPage.waitForLoadState('networkidle');
    expect(memberPage.url()).not.toMatch(/\/auth/);
  });

  test('logout clears session and redirects', async ({ ownerPage }) => {
    await ownerPage.goto('/dashboard');
    await ownerPage.waitForLoadState('networkidle');

    const logoutBtn = ownerPage
      .locator([
        '[data-testid="logout"]',
        'button:has-text("Sign out")',
        'button:has-text("Log out")',
        'a:has-text("Sign out")',
        'a:has-text("Log out")',
      ].join(', '))
      .first();

    await expect(logoutBtn).toBeVisible({ timeout: 5000 });
    await logoutBtn.click();
    await ownerPage.waitForURL(url => /auth|login|^\/$/.test(new URL(url).pathname), {
      timeout: 8000,
    });

    await ownerPage.goto('/dashboard');
    await ownerPage.waitForURL(url => /auth|login/.test(url), { timeout: 8000 });
    expect(ownerPage.url()).toMatch(/auth|login/);
  });
});
