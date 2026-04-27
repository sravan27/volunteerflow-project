import { Browser } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';
import { credentials, Role, BASE_URL } from './env';

export const AUTH_DIR = path.resolve(__dirname, '../.auth');

export function authStatePath(role: Role): string {
  return path.join(AUTH_DIR, `${role}.json`);
}

export function authStateExists(role: Role): boolean {
  return fs.existsSync(authStatePath(role));
}

export async function loginAndSave(browser: Browser, role: Role): Promise<void> {
  const creds = credentials[role];
  const context = await browser.newContext();
  const page = await context.newPage();

  const loginPath = role === 'volunteer' ? '/portal' : '/auth';
  await page.goto(`${BASE_URL}${loginPath}`);
  await page.waitForLoadState('networkidle');

  await page.locator('input[type="email"]').first().fill(creds.email);
  await page.locator('input[type="password"]').first().fill(creds.password);

  await Promise.all([
    page.waitForLoadState('networkidle'),
    page.locator('button[type="submit"]').first().click(),
  ]);

  // For org users: verify we navigated away from /auth
  if (role !== 'volunteer') {
    const currentPath = new URL(page.url()).pathname;
    if (currentPath === '/auth' || currentPath === '/login') {
      const errorText = await page.locator('[role="alert"]').textContent().catch(() => '');
      await context.close();
      throw new Error(
        `Login failed for role "${role}" — still on login page. Error: "${errorText}". ` +
        `Check QA_${role.toUpperCase()}_EMAIL and QA_${role.toUpperCase()}_PASSWORD in .env.qa`
      );
    }
  }

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  await context.storageState({ path: authStatePath(role) });
  await context.close();
}
