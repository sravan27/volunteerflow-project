import { test, expect } from '../fixtures/roles';
import { FORBIDDEN_ROLE_ROUTES } from '../helpers/routes';
import { probeUnauthenticatedAccess } from '../helpers/security';
import { requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Roles: forbidden route enforcement', () => {
  for (const route of FORBIDDEN_ROLE_ROUTES) {
    test(`anonymous cannot GET ${route} with 200`, async ({ page }) => {
      const status = await probeUnauthenticatedAccess(page, route);
      expect(
        status,
        `Anonymous GET ${route} must not return 200 (got ${status})`
      ).not.toBe(200);
    });

    test(`member cannot access ${route}`, async ({ memberPage }) => {
      const response = await memberPage.request.get(route, { failOnStatusCode: false });
      expect(
        response.status(),
        `Member should be denied ${route}`
      ).not.toBe(200);
    });
  }
});

test.describe('Roles: expected access', () => {
  test('owner can load /dashboard', async ({ ownerPage }) => {
    await ownerPage.goto('/dashboard');
    await ownerPage.waitForLoadState('networkidle');
    expect(ownerPage.url()).not.toMatch(/\/auth/);
  });

  test('admin can load /dashboard', async ({ adminPage }) => {
    await adminPage.goto('/dashboard');
    await adminPage.waitForLoadState('networkidle');
    expect(adminPage.url()).not.toMatch(/\/auth/);
  });

  test('member can load /dashboard', async ({ memberPage }) => {
    await memberPage.goto('/dashboard');
    await memberPage.waitForLoadState('networkidle');
    expect(memberPage.url()).not.toMatch(/\/auth/);
  });
});
