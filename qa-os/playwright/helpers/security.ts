import { Page } from '@playwright/test';
import { BASE_URL } from './env';

export async function checkSecurityHeaders(
  page: Page
): Promise<Record<string, string | null>> {
  const response = await page.request.get(BASE_URL || '/');
  const h = response.headers();
  return {
    'x-frame-options':           h['x-frame-options'] ?? null,
    'content-security-policy':   h['content-security-policy'] ?? null,
    'x-content-type-options':    h['x-content-type-options'] ?? null,
    'strict-transport-security': h['strict-transport-security'] ?? null,
    'referrer-policy':           h['referrer-policy'] ?? null,
  };
}

export const BAD_INPUTS: string[] = [
  '<script>alert(1)</script>',
  '"><img src=x onerror=alert(1)>',
  "' OR '1'='1",
  '../../../etc/passwd',
  'a'.repeat(500),
];

export async function probeUnauthenticatedAccess(
  page: Page,
  routePath: string
): Promise<number> {
  const response = await page.request.get(
    `${BASE_URL}${routePath}`,
    { failOnStatusCode: false }
  );
  return response.status();
}
