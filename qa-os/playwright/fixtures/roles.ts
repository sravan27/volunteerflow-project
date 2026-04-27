import { test as base, Page, expect } from '@playwright/test';
import { authStatePath, authStateExists } from '../helpers/auth';
import type { Role } from '../helpers/env';

type RoleFixtures = {
  ownerPage:     Page;
  adminPage:     Page;
  memberPage:    Page;
  volunteerPage: Page;
};

function makeRoleFixture(role: Role) {
  return async (
    { browser }: { browser: import('@playwright/test').Browser },
    use: (page: Page) => Promise<void>,
    testInfo: import('@playwright/test').TestInfo
  ) => {
    if (!authStateExists(role)) {
      const envKey = role.toUpperCase();
      testInfo.skip(
        true,
        `Skipping: QA_${envKey}_EMAIL / QA_${envKey}_PASSWORD not set or login failed during globalSetup`
      );
      return;
    }
    const ctx = await browser.newContext({ storageState: authStatePath(role) });
    const page = await ctx.newPage();
    await use(page);
    await ctx.close();
  };
}

export const test = base.extend<RoleFixtures>({
  ownerPage:     makeRoleFixture('owner'),
  adminPage:     makeRoleFixture('admin'),
  memberPage:    makeRoleFixture('member'),
  volunteerPage: makeRoleFixture('volunteer'),
});

export { expect };
