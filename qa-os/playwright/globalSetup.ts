import { chromium, FullConfig } from '@playwright/test';
import { credentials, hasCredentials, BASE_URL, Role } from './helpers/env';
import { loginAndSave } from './helpers/auth';

const ROLES: Role[] = ['owner', 'admin', 'member', 'volunteer'];

export default async function globalSetup(_config: FullConfig): Promise<void> {
  if (!BASE_URL) {
    console.warn(
      '\n[QA OS] BASE_URL is not set — skipping auth setup.' +
      '\n        Copy .env.qa.example → .env.qa and fill in BASE_URL.\n'
    );
    return;
  }

  const browser = await chromium.launch();

  for (const role of ROLES) {
    if (hasCredentials(role)) {
      try {
        console.log(`[QA OS] Saving auth state for: ${role}`);
        await loginAndSave(browser, role);
        console.log(`[QA OS] ✓ Auth saved: ${role}`);
      } catch (err) {
        console.error(`[QA OS] ✗ Auth failed for ${role}: ${(err as Error).message}`);
      }
    } else {
      console.log(`[QA OS] Skipping auth for ${role} — no credentials configured`);
    }
  }

  await browser.close();
}
