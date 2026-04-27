import { test, expect } from '../fixtures/roles';
import { CRITICAL_ROUTES } from '../helpers/routes';
import { BASE_URL, requireBaseUrl } from '../helpers/env';

test.beforeAll(() => {
  requireBaseUrl();
});

test.describe('Network: no 5xx on critical routes', () => {
  test('network: zero 5xx responses across all critical routes (anonymous)', async ({ page }) => {
    const serverErrors: { url: string; status: number }[] = [];
    page.on('response', r => {
      if (r.status() >= 500) serverErrors.push({ url: r.url(), status: r.status() });
    });

    for (const route of CRITICAL_ROUTES) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
    }

    expect(
      serverErrors,
      `5xx errors found: ${JSON.stringify(serverErrors)}`
    ).toHaveLength(0);
  });
});

test.describe('Network: API response hygiene (owner)', () => {
  test('network: API responses do not expose password or secret fields', async ({ ownerPage }) => {
    const exposedFields: { url: string; field: string }[] = [];
    const SENSITIVE = ['password', 'password_hash', 'secret', 'private_key', 'stripe_secret'];

    ownerPage.on('response', async response => {
      const ct = response.headers()['content-type'] ?? '';
      if (!ct.includes('application/json')) return;
      try {
        const body = JSON.stringify(await response.json()).toLowerCase();
        for (const field of SENSITIVE) {
          if (body.includes(`"${field}"`)) {
            exposedFields.push({ url: response.url(), field });
          }
        }
      } catch {
        // Ignore non-JSON parse errors
      }
    });

    await ownerPage.goto('/dashboard');
    await ownerPage.waitForLoadState('networkidle');

    expect(
      exposedFields,
      `Sensitive fields in API responses: ${JSON.stringify(exposedFields)}`
    ).toHaveLength(0);
  });

  test('network: no duplicate identical API calls on dashboard load', async ({ ownerPage }) => {
    const calls: string[] = [];
    ownerPage.on('request', req => {
      if (req.url().includes('/api/')) calls.push(req.url());
    });

    await ownerPage.goto('/dashboard');
    await ownerPage.waitForLoadState('networkidle');

    const duplicates = calls.filter((url, i) => calls.indexOf(url) !== i);
    if (duplicates.length > 0) {
      console.warn(`[NETWORK WARN] Duplicate API calls: ${[...new Set(duplicates)].join(', ')}`);
    }
    expect.soft(duplicates.length, 'Duplicate API calls found').toBe(0);
  });
});
