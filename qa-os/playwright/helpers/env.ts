export const BASE_URL: string = process.env.BASE_URL ?? '';

export function requireBaseUrl(): string {
  if (!BASE_URL) {
    throw new Error(
      '[QA OS] BASE_URL is not set. Copy .env.qa.example to .env.qa and fill in BASE_URL.'
    );
  }
  return BASE_URL;
}

export const credentials = {
  owner:     { email: process.env.QA_OWNER_EMAIL ?? '',     password: process.env.QA_OWNER_PASSWORD ?? '' },
  admin:     { email: process.env.QA_ADMIN_EMAIL ?? '',     password: process.env.QA_ADMIN_PASSWORD ?? '' },
  member:    { email: process.env.QA_MEMBER_EMAIL ?? '',    password: process.env.QA_MEMBER_PASSWORD ?? '' },
  volunteer: { email: process.env.QA_VOLUNTEER_EMAIL ?? '', password: process.env.QA_VOLUNTEER_PASSWORD ?? '' },
} as const;

export type Role = keyof typeof credentials;

export function hasCredentials(role: Role): boolean {
  const c = credentials[role];
  return !!(c.email && c.password);
}

export function skipMessageIfMissing(role: Role): string | null {
  if (!hasCredentials(role)) {
    const envKey = role.toUpperCase();
    return `Skipping: QA_${envKey}_EMAIL / QA_${envKey}_PASSWORD not set in .env.qa`;
  }
  return null;
}

export const allowDestructive: boolean =
  process.env.QA_ALLOW_DESTRUCTIVE_TESTS === 'true';
