import { Page, TestInfo } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';

export const SCREENSHOTS_DIR = path.resolve(__dirname, '../reports/screenshots');

export async function captureOnFailure(page: Page, testInfo: TestInfo): Promise<void> {
  if (testInfo.status !== testInfo.expectedStatus) {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    const name = testInfo.title.replace(/\s+/g, '-').replace(/[^a-z0-9-]/gi, '');
    const screenshotPath = path.join(SCREENSHOTS_DIR, `${name}-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: true });
    await testInfo.attach('failure-screenshot', {
      path: screenshotPath,
      contentType: 'image/png',
    });
  }
}

export interface ConsoleMessage {
  type: string;
  text: string;
}

export function collectConsoleErrors(page: Page): ConsoleMessage[] {
  const errors: ConsoleMessage[] = [];
  page.on('console', msg => {
    if (msg.type() === 'error') {
      errors.push({ type: msg.type(), text: msg.text() });
    }
  });
  return errors;
}

export interface NetworkFailure {
  url: string;
  status: number;
  method: string;
}

export function collectNetworkFailures(page: Page): NetworkFailure[] {
  const failures: NetworkFailure[] = [];
  page.on('response', response => {
    if (response.status() >= 400) {
      failures.push({
        url: response.url(),
        status: response.status(),
        method: response.request().method(),
      });
    }
  });
  return failures;
}
