import { test, expect } from '../fixtures/roles';
import { checkSecurityHeaders, BAD_INPUTS, probeUnauthenticatedAccess } from '../helpers/security';
import { FORBIDDEN_ROLE_ROUTES } from '../helpers/routes';
import { BASE_URL, requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Security: response headers', () => {
  test('home page sets x-content-type-options header', async ({ page }) => {
    const headers = await checkSecurityHeaders(page);
    expect(
      headers['x-content-type-options'],
      'x-content-type-options should be present'
    ).not.toBeNull();
  });
});

test.describe('Security: unauthenticated API access', () => {
  const sensitiveEndpoints = [
    '/api/volunteers',
    '/api/dashboard',
    '/api/billing',
    '/api/users',
  ];

  for (const endpoint of sensitiveEndpoints) {
    test(`GET ${endpoint} without auth must not return 200`, async ({ page }) => {
      const response = await page.request.get(`${BASE_URL}${endpoint}`, {
        failOnStatusCode: false,
      });
      expect(
        response.status(),
        `${endpoint} must require authentication`
      ).not.toBe(200);
    });
  }
});

test.describe('Security: forbidden route probing', () => {
  for (const route of FORBIDDEN_ROLE_ROUTES) {
    test(`${route} is not accessible to anonymous users`, async ({ page }) => {
      const status = await probeUnauthenticatedAccess(page, route);
      expect(status, `${route} must not return 200 anonymously`).not.toBe(200);
    });
  }
});

test.describe('Security: bad input handling (member)', () => {
  test('search inputs handle XSS and SQL payloads without 500 errors', async ({ memberPage }) => {
    await memberPage.goto('/dashboard');
    await memberPage.waitForLoadState('networkidle');

    const searchInput = memberPage
      .locator('input[type="search"], input[placeholder*="search" i]')
      .first();

    if (!(await searchInput.isVisible())) {
      test.skip(true, 'No visible search input found on /dashboard');
      return;
    }

    for (const payload of BAD_INPUTS.slice(0, 3)) {
      await searchInput.fill(payload);
      await searchInput.press('Enter');
      await memberPage.waitForLoadState('networkidle');
      const response = await memberPage.request.get(memberPage.url(), {
        failOnStatusCode: false,
      });
      expect(
        response.status(),
        `Bad input should not cause 500: ${payload.slice(0, 40)}`
      ).toBeLessThan(500);
      await searchInput.clear();
    }
  });
});
