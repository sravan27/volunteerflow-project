# Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an Expo managed iOS/Android app alongside the existing Next.js web app, with shared types, API functions, and design tokens extracted into a `@vf/shared` npm workspace package.

**Architecture:** npm workspaces at the repo root with `shared/`, `frontend/`, and `mobile/` as members. `@vf/shared` exports TypeScript source directly (no build step) — consumed via `transpilePackages` in Next.js and `watchFolders` in Metro. The mobile app uses Expo Router (file-based navigation), Zustand for auth state, and React Query for server state.

**Tech Stack:** Expo SDK (managed), Expo Router, React Native, Zustand, TanStack React Query, expo-secure-store, lucide-react-native, ts-jest (shared package tests)

**Note on backend:** No backend changes required. `requireAuth` in `backend/src/middleware.js` already accepts both httpOnly cookies (`vf_token`) and `Authorization: Bearer <token>` headers (lines 153–156).

---

## Phase 1: Shared Package Foundation (Tasks 1–5)

---

### Task 1: Workspace Root + Shared Package Skeleton

**Files:**
- Modify: `volunteerflow/package.json`
- Create: `volunteerflow/shared/package.json`
- Create: `volunteerflow/shared/tsconfig.json`
- Create: `volunteerflow/shared/jest.config.js`
- Create: `volunteerflow/shared/src/index.ts` (empty barrel, filled in Task 5)

- [ ] **Step 1: Update root `package.json` to enable workspaces**

Replace the entire contents of `volunteerflow/package.json` with:

```json
{
  "name": "volunteerflow",
  "version": "1.0.0",
  "private": true,
  "workspaces": ["shared", "frontend", "mobile"],
  "scripts": {
    "dev": "concurrently \"npm run backend\" \"npm run web\" \"npm run mobile\"",
    "backend": "cd backend && npm start",
    "web": "npm run dev --workspace=frontend",
    "mobile": "npm run start --workspace=mobile",
    "install-all": "npm install && cd backend && npm install",
    "test:shared": "npm test --workspace=shared"
  },
  "devDependencies": {
    "concurrently": "^8.2.2"
  }
}
```

- [ ] **Step 2: Create `volunteerflow/shared/package.json`**

```json
{
  "name": "@vf/shared",
  "version": "1.0.0",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "test": "jest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "date-fns": "^3.6.0"
  },
  "devDependencies": {
    "@types/jest": "^29.5.0",
    "@types/node": "^20.0.0",
    "jest": "^29.7.0",
    "ts-jest": "^29.2.0",
    "typescript": "^5.3.0"
  }
}
```

- [ ] **Step 3: Create `volunteerflow/shared/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "CommonJS",
    "lib": ["ES2020"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "baseUrl": ".",
    "paths": {
      "@vf/shared/*": ["./src/*"]
    }
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

- [ ] **Step 4: Create `volunteerflow/shared/jest.config.js`**

```js
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/src/__tests__/**/*.test.ts'],
  moduleNameMapper: {
    '^@vf/shared/(.*)$': '<rootDir>/src/$1',
  },
};
```

- [ ] **Step 5: Create empty barrel `volunteerflow/shared/src/index.ts`**

```ts
// Populated in Task 5 after all modules are written.
export {};
```

- [ ] **Step 6: Install workspace dependencies**

Run from `volunteerflow/` (the workspace root):

```bash
npm install
```

Expected: Installs all workspace members. A symlink appears at `volunteerflow/node_modules/@vf/shared → ../../shared`.

- [ ] **Step 7: Verify symlink**

```bash
ls volunteerflow/node_modules/@vf/
```

Expected output includes `shared` pointing to `../../shared`.

- [ ] **Step 8: Commit**

```bash
git add volunteerflow/package.json volunteerflow/shared/
git commit -m "chore: set up npm workspaces with @vf/shared package skeleton"
```

---

### Task 2: Shared Types

**Files — all new:**
- `volunteerflow/shared/src/types/fetcher.ts`
- `volunteerflow/shared/src/types/auth.ts`
- `volunteerflow/shared/src/types/volunteer.ts`
- `volunteerflow/shared/src/types/event.ts`
- `volunteerflow/shared/src/types/hours.ts`
- `volunteerflow/shared/src/types/scheduling.ts`
- `volunteerflow/shared/src/types/dashboard.ts`
- `volunteerflow/shared/src/types/portal.ts`

- [ ] **Step 1: Create `shared/src/types/fetcher.ts`**

```ts
export interface Fetcher {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}
```

- [ ] **Step 2: Create `shared/src/types/auth.ts`**

```ts
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'admin' | 'staff' | 'volunteer';
  orgId?: string;
  orgName?: string;
  plan?: string;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}
```

- [ ] **Step 3: Create `shared/src/types/volunteer.ts`**

```ts
export interface Volunteer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  status: 'active' | 'inactive' | 'pending';
  location?: string;
  joinDate?: string;
  avatar?: string;
  totalHours?: number;
  skills?: string[];
  notes?: string;
}

export interface VolunteerFilters {
  search?: string;
  status?: string;
}
```

- [ ] **Step 4: Create `shared/src/types/event.ts`**

```ts
export interface EventShift {
  id: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  capacity: number;
  signedUp: number;
  role: string;
  description?: string;
}

/** Named VFEvent to avoid conflict with the global DOM `Event` type. */
export interface VFEvent {
  id: string;
  title: string;
  description?: string;
  status: 'draft' | 'published' | 'upcoming' | 'active' | 'completed' | 'cancelled';
  startDate: string | null;
  endDate: string | null;
  location?: string;
  address?: string;
  maxVolunteers?: number;
  participantCount: number;
  spotsAvailable?: number;
  tags?: string[];
  category?: string;
  shifts: EventShift[];
  coverImage?: string;
}

export interface EventFilters {
  search?: string;
  status?: string;
}
```

- [ ] **Step 5: Create `shared/src/types/hours.ts`**

Fields are snake_case to match the actual backend response shape (hours routes do not go through the camelCase mapper).

```ts
export interface HoursEntry {
  id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_avatar?: string;
  event_id: string | null;
  event_name: string | null;
  event_category: string | null;
  program_id: string | null;
  program_name: string | null;
  date: string;
  hours_logged: number;
  check_in: string;
  check_out: string;
  status: 'confirmed' | 'pending' | 'flagged';
  notes: string;
}

export interface HoursFilters {
  volunteer_id?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
}

export interface CreateHoursPayload {
  volunteer_id: string;
  date: string;
  hours_logged: number;
  notes?: string;
  event_id?: string;
}
```

- [ ] **Step 6: Create `shared/src/types/scheduling.ts`**

```ts
export interface ShiftAssignment {
  id: string;
  shiftId: string;
  volunteerId: string;
  volunteerName?: string;
  volunteerEmail?: string;
  status: 'confirmed' | 'pending' | 'cancelled';
}
```

- [ ] **Step 7: Create `shared/src/types/dashboard.ts`**

Fields match the actual `GET /api/dashboard/stats` response seen in `dashboard.tsx`.

```ts
export interface DashboardStats {
  totalVolunteers: number;
  activeVolunteers: number;
  totalHours: number;
  totalEvents: number;
  upcomingEvents: number;
  totalApplications: number;
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  eventsByCategory: { category: string; count: number }[];
}
```

- [ ] **Step 8: Create `shared/src/types/portal.ts`**

```ts
import type { EventShift } from './event';

export interface Badge {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  earnedAt: string;
}

export interface PortalVolunteer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  orgId: string;
  totalHours: number;
  badges: Badge[];
}

export interface PortalEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startDate: string | null;
  endDate: string | null;
  spotsAvailable: number;
  participantCount: number;
  shifts: EventShift[];
}
```

- [ ] **Step 9: Run TypeScript check**

```bash
cd volunteerflow/shared && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 10: Commit**

```bash
git add volunteerflow/shared/src/types/
git commit -m "feat(shared): add shared TypeScript type definitions"
```

---

### Task 3: Shared Utilities (with Tests)

**Files:**
- Create: `volunteerflow/shared/src/utils/query.ts`
- Create: `volunteerflow/shared/src/utils/format.ts`
- Create: `volunteerflow/shared/src/utils/validate.ts`
- Create: `volunteerflow/shared/src/utils/dates.ts`
- Create: `volunteerflow/shared/src/__tests__/utils.test.ts`

- [ ] **Step 1: Create `shared/src/utils/query.ts`**

```ts
export function buildQuery(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      q.set(key, String(value));
    }
  }
  const str = q.toString();
  return str ? `?${str}` : '';
}
```

- [ ] **Step 2: Create `shared/src/utils/format.ts`**

```ts
import { format } from 'date-fns';

export function formatDate(
  dateStr: string | null | undefined,
  fmt = 'MMM d, yyyy',
): string {
  if (!dateStr) return '—';
  try {
    return format(new Date(dateStr), fmt);
  } catch {
    return dateStr;
  }
}

export function formatHours(hours: number): string {
  return `${hours.toFixed(1)} hrs`;
}

export function formatName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}
```

- [ ] **Step 3: Create `shared/src/utils/validate.ts`**

```ts
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email: string): string | null {
  if (!email?.trim()) return 'Email is required';
  if (!EMAIL_RE.test(email)) return 'Invalid email address';
  return null;
}

export function validateRequired(value: string, label: string): string | null {
  if (!value?.trim()) return `${label} is required`;
  return null;
}

export function validateName(value: string): string | null {
  if (!value?.trim()) return 'Name is required';
  if (value.trim().split(/\s+/).length < 2) return 'Please enter first and last name';
  return null;
}
```

- [ ] **Step 4: Create `shared/src/utils/dates.ts`**

```ts
export function isFutureDate(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  try {
    return new Date(dateStr) > new Date();
  } catch {
    return false;
  }
}

export function isPastDate(dateStr: string | null | undefined): boolean {
  if (!dateStr) return false;
  try {
    return new Date(dateStr) < new Date();
  } catch {
    return false;
  }
}
```

- [ ] **Step 5: Write the failing tests in `shared/src/__tests__/utils.test.ts`**

```ts
import { buildQuery } from '../utils/query';
import { formatHours, formatName } from '../utils/format';
import { validateEmail, validateRequired, validateName } from '../utils/validate';
import { isFutureDate, isPastDate } from '../utils/dates';

describe('buildQuery', () => {
  it('returns empty string for empty params', () => {
    expect(buildQuery({})).toBe('');
  });
  it('serializes string and number values', () => {
    expect(buildQuery({ search: 'jane', page: 1 })).toBe('?search=jane&page=1');
  });
  it('omits null, undefined, and empty string', () => {
    expect(buildQuery({ a: 'x', b: null, c: undefined, d: '' })).toBe('?a=x');
  });
  it('serializes boolean values', () => {
    expect(buildQuery({ active: true })).toBe('?active=true');
  });
});

describe('formatHours', () => {
  it('formats integer to one decimal', () => {
    expect(formatHours(4)).toBe('4.0 hrs');
  });
  it('formats decimal correctly', () => {
    expect(formatHours(2.5)).toBe('2.5 hrs');
  });
});

describe('formatName', () => {
  it('joins first and last name', () => {
    expect(formatName('Jane', 'Doe')).toBe('Jane Doe');
  });
  it('trims extra whitespace', () => {
    expect(formatName('Jane', '')).toBe('Jane');
  });
});

describe('validateEmail', () => {
  it('returns null for valid email', () => {
    expect(validateEmail('user@example.com')).toBeNull();
  });
  it('returns error for empty string', () => {
    expect(validateEmail('')).toBe('Email is required');
  });
  it('returns error for missing @', () => {
    expect(validateEmail('notanemail')).toBe('Invalid email address');
  });
  it('returns error for missing domain', () => {
    expect(validateEmail('user@')).toBe('Invalid email address');
  });
});

describe('validateRequired', () => {
  it('returns null for non-empty string', () => {
    expect(validateRequired('hello', 'Field')).toBeNull();
  });
  it('returns error for empty string', () => {
    expect(validateRequired('', 'Name')).toBe('Name is required');
  });
  it('returns error for whitespace-only', () => {
    expect(validateRequired('   ', 'Name')).toBe('Name is required');
  });
});

describe('validateName', () => {
  it('returns null for first and last name', () => {
    expect(validateName('Jane Doe')).toBeNull();
  });
  it('returns error for single word', () => {
    expect(validateName('Jane')).toBe('Please enter first and last name');
  });
  it('returns error for empty string', () => {
    expect(validateName('')).toBe('Name is required');
  });
});

describe('isFutureDate / isPastDate', () => {
  it('isFutureDate returns true for future date', () => {
    expect(isFutureDate('2099-01-01')).toBe(true);
  });
  it('isFutureDate returns false for past date', () => {
    expect(isFutureDate('2000-01-01')).toBe(false);
  });
  it('isPastDate returns true for past date', () => {
    expect(isPastDate('2000-01-01')).toBe(true);
  });
  it('isPastDate returns false for future date', () => {
    expect(isPastDate('2099-01-01')).toBe(false);
  });
  it('returns false for null input', () => {
    expect(isFutureDate(null)).toBe(false);
    expect(isPastDate(null)).toBe(false);
  });
});
```

- [ ] **Step 6: Run tests and confirm they pass**

```bash
cd volunteerflow && npm test --workspace=shared
```

Expected output:
```
PASS src/__tests__/utils.test.ts
  buildQuery
    ✓ returns empty string for empty params
    ✓ serializes string and number values
    ✓ omits null, undefined, and empty string
    ✓ serializes boolean values
  formatHours
    ✓ formats integer to one decimal
    ✓ formats decimal correctly
  ...
Tests: 18 passed, 18 total
```

- [ ] **Step 7: Commit**

```bash
git add volunteerflow/shared/src/utils/ volunteerflow/shared/src/__tests__/utils.test.ts
git commit -m "feat(shared): add utility functions with tests"
```

---

### Task 4: Shared Constants + Design Tokens

**Files:**
- Create: `volunteerflow/shared/src/constants/status.ts`
- Create: `volunteerflow/shared/src/constants/plans.ts`
- Create: `volunteerflow/shared/src/constants/pagination.ts`
- Create: `volunteerflow/shared/src/design/tokens.ts`

- [ ] **Step 1: Create `shared/src/constants/status.ts`**

```ts
export const EVENT_STATUSES = [
  'draft', 'published', 'upcoming', 'active', 'completed', 'cancelled',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const APPLICATION_STATUSES = [
  'pending', 'approved', 'rejected', 'withdrawn',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const HOURS_STATUSES = ['confirmed', 'pending', 'flagged'] as const;
export type HoursStatus = (typeof HOURS_STATUSES)[number];
```

- [ ] **Step 2: Create `shared/src/constants/plans.ts`**

```ts
export const PLAN_NAMES = {
  discover: 'Discover',
  grow: 'Grow',
  enterprise: 'Enterprise',
} as const;

export type PlanKey = keyof typeof PLAN_NAMES;
```

- [ ] **Step 3: Create `shared/src/constants/pagination.ts`**

```ts
export const PAGE_SIZE = 12;
```

- [ ] **Step 4: Create `shared/src/design/tokens.ts`**

These are the canonical values — web Tailwind config derives from them, mobile StyleSheets reference them directly.

```ts
export const colors = {
  primary: {
    50:  '#f0f9ff',
    100: '#e0f2fe',
    200: '#bae6fd',
    300: '#7dd3fc',
    400: '#38bdf8',
    500: '#0ea5e9',
    600: '#0284c7',
    700: '#0369a1',
    800: '#075985',
    900: '#0c4a6e',
  },
  success: {
    50:  '#f0fdf4',
    500: '#22c55e',
    600: '#16a34a',
    700: '#15803d',
  },
  warning: {
    50:  '#fffbeb',
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
  },
  danger: {
    50:  '#fef2f2',
    500: '#ef4444',
    600: '#dc2626',
    700: '#b91c1c',
  },
  neutral: {
    50:  '#fafafa',
    100: '#f5f5f5',
    200: '#e5e5e5',
    300: '#d4d4d4',
    400: '#a3a3a3',
    500: '#737373',
    600: '#525252',
    700: '#404040',
    800: '#262626',
    900: '#171717',
  },
} as const;

export const spacing = {
  xs:   4,
  sm:   8,
  md:   16,
  lg:   24,
  xl:   32,
  '2xl': 48,
} as const;

export const radius = {
  sm:   4,
  md:   8,
  lg:   12,
  xl:   16,
  full: 9999,
} as const;

export const fontSize = {
  xs:   12,
  sm:   14,
  base: 16,
  lg:   18,
  xl:   20,
  '2xl': 24,
  '3xl': 30,
} as const;

export const fontWeight = {
  normal:   '400' as const,
  medium:   '500' as const,
  semibold: '600' as const,
  bold:     '700' as const,
};

/** Dark mode surface palette — used by mobile via useColorScheme(). */
export const dark = {
  background: colors.neutral[900],
  surface:    colors.neutral[800],
  border:     colors.neutral[700],
  text:       colors.neutral[50],
  textMuted:  colors.neutral[400],
} as const;
```

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/shared/src/constants/ volunteerflow/shared/src/design/
git commit -m "feat(shared): add constants and design tokens"
```

---

### Task 5: Shared API Factories (with Tests)

**Files:**
- Create: `volunteerflow/shared/src/api/auth.ts`
- Create: `volunteerflow/shared/src/api/dashboard.ts`
- Create: `volunteerflow/shared/src/api/volunteers.ts`
- Create: `volunteerflow/shared/src/api/events.ts`
- Create: `volunteerflow/shared/src/api/hours.ts`
- Create: `volunteerflow/shared/src/api/scheduling.ts`
- Create: `volunteerflow/shared/src/__tests__/api.test.ts`
- Modify: `volunteerflow/shared/src/index.ts`

- [ ] **Step 1: Create `shared/src/api/auth.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { AuthUser, LoginResponse } from '../types/auth';

export function createAuthApi(fetcher: Fetcher) {
  return {
    login: (email: string, password: string) =>
      fetcher.post<LoginResponse>('/auth/login', { email, password }),

    /** Volunteer portal login — separate JWT issued by /portal/login. */
    portalLogin: (email: string, password: string) =>
      fetcher.post<LoginResponse>('/portal/login', { email, password }),

    logout: () =>
      fetcher.delete<void>('/auth/sessions/current'),

    me: () =>
      fetcher.get<AuthUser>('/auth/me'),
  };
}
```

- [ ] **Step 2: Create `shared/src/api/dashboard.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { DashboardStats } from '../types/dashboard';

export function createDashboardApi(fetcher: Fetcher) {
  return {
    getStats: () => fetcher.get<DashboardStats>('/dashboard/stats'),
  };
}
```

- [ ] **Step 3: Create `shared/src/api/volunteers.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { Volunteer, VolunteerFilters } from '../types/volunteer';
import { buildQuery } from '../utils/query';

export function createVolunteersApi(fetcher: Fetcher) {
  return {
    list: (filters?: VolunteerFilters) =>
      fetcher.get<Volunteer[]>(`/volunteers${buildQuery(filters ?? {})}`),

    getById: (id: string) =>
      fetcher.get<Volunteer>(`/volunteers/${id}`),

    create: (data: Partial<Volunteer>) =>
      fetcher.post<Volunteer>('/volunteers', data),

    update: (id: string, data: Partial<Volunteer>) =>
      fetcher.put<Volunteer>(`/volunteers/${id}`, data),

    remove: (id: string) =>
      fetcher.delete<void>(`/volunteers/${id}`),
  };
}
```

- [ ] **Step 4: Create `shared/src/api/events.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { VFEvent, EventFilters } from '../types/event';
import { buildQuery } from '../utils/query';

export function createEventsApi(fetcher: Fetcher) {
  return {
    list: (filters?: EventFilters) =>
      fetcher.get<VFEvent[]>(`/events${buildQuery(filters ?? {})}`),

    getById: (id: string) =>
      fetcher.get<VFEvent>(`/events/${id}`),

    create: (data: Partial<VFEvent>) =>
      fetcher.post<VFEvent>('/events', data),

    update: (id: string, data: Partial<VFEvent>) =>
      fetcher.put<VFEvent>(`/events/${id}`, data),

    remove: (id: string) =>
      fetcher.delete<void>(`/events/${id}`),
  };
}
```

- [ ] **Step 5: Create `shared/src/api/hours.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { HoursEntry, HoursFilters, CreateHoursPayload } from '../types/hours';
import { buildQuery } from '../utils/query';

export function createHoursApi(fetcher: Fetcher) {
  return {
    list: (filters?: HoursFilters) =>
      fetcher.get<HoursEntry[]>(`/hours${buildQuery(filters ?? {})}`),

    create: (data: CreateHoursPayload) =>
      fetcher.post<HoursEntry>('/hours', data),

    approve: (id: string) =>
      fetcher.put<HoursEntry>(`/hours/${id}/approve`, {}),

    reject: (id: string) =>
      fetcher.put<HoursEntry>(`/hours/${id}/reject`, {}),

    remove: (id: string) =>
      fetcher.delete<void>(`/hours/${id}`),
  };
}
```

- [ ] **Step 6: Create `shared/src/api/scheduling.ts`**

```ts
import type { Fetcher } from '../types/fetcher';
import type { ShiftAssignment } from '../types/scheduling';

export function createSchedulingApi(fetcher: Fetcher) {
  return {
    getShiftAssignments: (eventId: string, shiftId: string) =>
      fetcher.get<ShiftAssignment[]>(`/events/${eventId}/shifts/${shiftId}/assignments`),

    assign: (eventId: string, shiftId: string, volunteerId: string) =>
      fetcher.post<ShiftAssignment>(
        `/events/${eventId}/shifts/${shiftId}/assignments`,
        { volunteerId },
      ),

    unassign: (eventId: string, shiftId: string, volunteerId: string) =>
      fetcher.delete<void>(
        `/events/${eventId}/shifts/${shiftId}/assignments/${volunteerId}`,
      ),

    /** Volunteer portal: sign up for a shift. */
    portalSignup: (shiftId: string) =>
      fetcher.post<void>(`/portal/shifts/${shiftId}/signup`, {}),

    /** Volunteer portal: withdraw from a shift. */
    portalWithdraw: (shiftId: string) =>
      fetcher.delete<void>(`/portal/shifts/${shiftId}/signup`),
  };
}
```

- [ ] **Step 7: Write failing tests in `shared/src/__tests__/api.test.ts`**

```ts
import { createAuthApi } from '../api/auth';
import { createVolunteersApi } from '../api/volunteers';
import { createDashboardApi } from '../api/dashboard';
import { createEventsApi } from '../api/events';
import { createHoursApi } from '../api/hours';
import type { Fetcher } from '../types/fetcher';

function mockFetcher(): jest.Mocked<Fetcher> {
  return {
    get:    jest.fn(),
    post:   jest.fn(),
    put:    jest.fn(),
    patch:  jest.fn(),
    delete: jest.fn(),
  };
}

beforeEach(() => jest.clearAllMocks());

describe('createAuthApi', () => {
  it('login calls POST /auth/login with credentials', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({ token: 'tok', user: {} });
    await createAuthApi(f).login('a@b.com', 'pw');
    expect(f.post).toHaveBeenCalledWith('/auth/login', { email: 'a@b.com', password: 'pw' });
  });

  it('portalLogin calls POST /portal/login', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({ token: 'tok', user: {} });
    await createAuthApi(f).portalLogin('v@b.com', 'pw');
    expect(f.post).toHaveBeenCalledWith('/portal/login', { email: 'v@b.com', password: 'pw' });
  });
});

describe('createDashboardApi', () => {
  it('getStats calls GET /dashboard/stats', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue({});
    await createDashboardApi(f).getStats();
    expect(f.get).toHaveBeenCalledWith('/dashboard/stats');
  });
});

describe('createVolunteersApi', () => {
  it('list calls GET /volunteers with no args', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createVolunteersApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/volunteers');
  });

  it('list appends query string for filters', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createVolunteersApi(f).list({ status: 'active', search: 'jane' });
    expect(f.get).toHaveBeenCalledWith(
      expect.stringMatching(/\/volunteers\?.*status=active/),
    );
  });

  it('getById calls GET /volunteers/:id', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue({});
    await createVolunteersApi(f).getById('123');
    expect(f.get).toHaveBeenCalledWith('/volunteers/123');
  });

  it('create calls POST /volunteers', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({});
    await createVolunteersApi(f).create({ firstName: 'Jane', email: 'j@example.com' });
    expect(f.post).toHaveBeenCalledWith('/volunteers', { firstName: 'Jane', email: 'j@example.com' });
  });

  it('remove calls DELETE /volunteers/:id', async () => {
    const f = mockFetcher();
    f.delete.mockResolvedValue(undefined);
    await createVolunteersApi(f).remove('456');
    expect(f.delete).toHaveBeenCalledWith('/volunteers/456');
  });
});

describe('createEventsApi', () => {
  it('list calls GET /events', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createEventsApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/events');
  });

  it('list with status filter appends query string', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createEventsApi(f).list({ status: 'published' });
    expect(f.get).toHaveBeenCalledWith('/events?status=published');
  });
});

describe('createHoursApi', () => {
  it('list calls GET /hours', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createHoursApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/hours');
  });

  it('approve calls PUT /hours/:id/approve', async () => {
    const f = mockFetcher();
    f.put.mockResolvedValue({});
    await createHoursApi(f).approve('789');
    expect(f.put).toHaveBeenCalledWith('/hours/789/approve', {});
  });

  it('reject calls PUT /hours/:id/reject', async () => {
    const f = mockFetcher();
    f.put.mockResolvedValue({});
    await createHoursApi(f).reject('789');
    expect(f.put).toHaveBeenCalledWith('/hours/789/reject', {});
  });
});
```

- [ ] **Step 8: Run tests**

```bash
cd volunteerflow && npm test --workspace=shared
```

Expected: All tests pass, including the 18 from Task 3 and the new ones from this task (~30 total).

- [ ] **Step 9: Update the shared barrel `shared/src/index.ts`**

```ts
// Types
export * from './types/fetcher';
export * from './types/auth';
export * from './types/volunteer';
export * from './types/event';
export * from './types/hours';
export * from './types/scheduling';
export * from './types/dashboard';
export * from './types/portal';

// Utils
export * from './utils/query';
export * from './utils/format';
export * from './utils/validate';
export * from './utils/dates';

// Constants
export * from './constants/status';
export * from './constants/plans';
export * from './constants/pagination';

// Design tokens
export * from './design/tokens';

// API factories
export * from './api/auth';
export * from './api/dashboard';
export * from './api/volunteers';
export * from './api/events';
export * from './api/hours';
export * from './api/scheduling';
```

- [ ] **Step 10: Run typecheck**

```bash
cd volunteerflow/shared && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 11: Commit**

```bash
git add volunteerflow/shared/src/api/ volunteerflow/shared/src/__tests__/api.test.ts volunteerflow/shared/src/index.ts
git commit -m "feat(shared): add API factory functions with tests"
```

---

## Phase 2: Web Configuration (Task 6)

---

### Task 6: Configure Next.js to Consume `@vf/shared`

**Files:**
- Modify: `volunteerflow/frontend/package.json`
- Modify: `volunteerflow/frontend/tsconfig.json`
- Modify: `volunteerflow/frontend/next.config.js`

No page logic changes. This is purely wiring the shared package into the build.

- [ ] **Step 1: Add `@vf/shared` as a dependency in `frontend/package.json`**

Add to the `"dependencies"` object (before the closing `}`):

```json
"@vf/shared": "*"
```

The `*` resolves to the local workspace symlink.

- [ ] **Step 2: Add path aliases to `frontend/tsconfig.json`**

Replace the `"paths"` block (currently `"@/*": ["./src/*"]`) with:

```json
"paths": {
  "@/*": ["./src/*"],
  "@vf/shared": ["../shared/src/index.ts"],
  "@vf/shared/*": ["../shared/src/*"]
}
```

- [ ] **Step 3: Add `transpilePackages` to `frontend/next.config.js`**

In `next.config.js`, add `transpilePackages` to the `nextConfig` object. Find the line `reactStrictMode: true,` and add the line before it:

```js
transpilePackages: ['@vf/shared'],
```

So the top of `nextConfig` becomes:

```js
const nextConfig = {
  transpilePackages: ['@vf/shared'],
  reactStrictMode: true,
  swcMinify: true,
  // ... rest unchanged
```

- [ ] **Step 4: Install the new dependency**

```bash
cd volunteerflow && npm install
```

- [ ] **Step 5: Verify the web build still passes**

```bash
cd volunteerflow/frontend && npm run build
```

Expected: Build succeeds with no TypeScript errors. (The web app is unchanged functionally.)

- [ ] **Step 6: Commit**

```bash
git add volunteerflow/frontend/package.json volunteerflow/frontend/tsconfig.json volunteerflow/frontend/next.config.js
git commit -m "feat(web): configure Next.js to consume @vf/shared package"
```

---

## Phase 3: Mobile App (Tasks 7–17)

---

### Task 7: Expo App Scaffold

**Files — all new:**
- `volunteerflow/mobile/package.json`
- `volunteerflow/mobile/app.json`
- `volunteerflow/mobile/babel.config.js`
- `volunteerflow/mobile/metro.config.js`
- `volunteerflow/mobile/tsconfig.json`
- `volunteerflow/mobile/expo-env.d.ts`

- [ ] **Step 1: Create `mobile/package.json`**

```json
{
  "name": "volunteerflow-mobile",
  "version": "1.0.0",
  "private": true,
  "main": "expo-router/entry",
  "scripts": {
    "start": "expo start",
    "android": "expo start --android",
    "ios": "expo start --ios",
    "test": "jest"
  },
  "dependencies": {
    "@tanstack/react-query": "^5.0.0",
    "@vf/shared": "*",
    "expo": "~52.0.0",
    "expo-router": "~4.0.0",
    "expo-secure-store": "~14.0.0",
    "expo-status-bar": "~2.0.0",
    "lucide-react-native": "^0.469.0",
    "react": "18.3.2",
    "react-native": "0.76.5",
    "react-native-safe-area-context": "^4.12.0",
    "react-native-screens": "^4.4.0",
    "react-native-svg": "^15.8.0",
    "zustand": "^5.0.0"
  },
  "devDependencies": {
    "@babel/core": "^7.25.0",
    "@testing-library/react-native": "^12.4.0",
    "@types/react": "~18.3.0",
    "jest": "^29.7.0",
    "jest-expo": "~52.0.0",
    "typescript": "^5.3.0"
  },
  "jest": {
    "preset": "jest-expo",
    "transformIgnorePatterns": [
      "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg)"
    ]
  }
}
```

- [ ] **Step 2: Create `mobile/app.json`**

```json
{
  "expo": {
    "name": "VolunteerFlow",
    "slug": "volunteerflow",
    "version": "1.0.0",
    "orientation": "portrait",
    "scheme": "volunteerflow",
    "userInterfaceStyle": "automatic",
    "assetBundlePatterns": ["**/*"],
    "ios": {
      "supportsTablet": true,
      "bundleIdentifier": "com.volunteerflow.app"
    },
    "android": {
      "adaptiveIcon": {
        "backgroundColor": "#0284c7"
      },
      "package": "com.volunteerflow.app"
    },
    "plugins": [
      "expo-router",
      "expo-secure-store"
    ]
  }
}
```

- [ ] **Step 3: Create `mobile/babel.config.js`**

```js
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
  };
};
```

- [ ] **Step 4: Create `mobile/metro.config.js`**

```js
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);

// Watch all files within the monorepo (includes shared/)
config.watchFolders = [workspaceRoot];

// Resolve packages from both the mobile project and the workspace root
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = config;
```

- [ ] **Step 5: Create `mobile/tsconfig.json`**

```json
{
  "extends": "expo/tsconfig.base",
  "compilerOptions": {
    "strict": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["./src/*"],
      "@vf/shared": ["../shared/src/index.ts"],
      "@vf/shared/*": ["../shared/src/*"]
    }
  },
  "include": [
    "**/*.ts",
    "**/*.tsx",
    ".expo/types/**/*.d.ts",
    "expo-env.d.ts"
  ]
}
```

- [ ] **Step 6: Create `mobile/expo-env.d.ts`**

```ts
/// <reference types="expo/types" />
// NOTE: This file should not be edited and should be in your git ignore list.
```

- [ ] **Step 7: Install mobile dependencies**

```bash
cd volunteerflow && npm install
```

- [ ] **Step 8: Verify Expo CLI is available**

```bash
cd volunteerflow/mobile && npx expo --version
```

Expected: Prints the Expo CLI version (e.g., `0.22.x`).

- [ ] **Step 9: Commit**

```bash
git add volunteerflow/mobile/
git commit -m "feat(mobile): scaffold Expo managed app with workspace config"
```

---

### Task 8: Auth Store + Mobile Fetcher + Query Client

**Files — all new:**
- `volunteerflow/mobile/src/store/auth.ts`
- `volunteerflow/mobile/src/lib/fetcher.ts`
- `volunteerflow/mobile/src/lib/queryClient.ts`

- [ ] **Step 1: Create `mobile/src/store/auth.ts`**

```ts
import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';
import type { AuthUser } from '@vf/shared/types/auth';

const TOKEN_KEY = 'vf_token';

interface AuthStore {
  token: string | null;
  user: AuthUser | null;
  role: 'admin' | 'volunteer' | null;
  hydrated: boolean;
  setAuth: (token: string, user: AuthUser) => Promise<void>;
  clearAuth: () => Promise<void>;
  hydrate: () => Promise<void>;
}

export const useAuthStore = create<AuthStore>((set) => ({
  token: null,
  user: null,
  role: null,
  hydrated: false,

  setAuth: async (token, user) => {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    set({
      token,
      user,
      role: user.role === 'admin' || user.role === 'staff' ? 'admin' : 'volunteer',
    });
  },

  clearAuth: async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    set({ token: null, user: null, role: null });
  },

  hydrate: async () => {
    const token = await SecureStore.getItemAsync(TOKEN_KEY);
    // If a token exists but we don't have user state (app restarted),
    // we set the token only. The root layout will call /auth/me to restore user.
    set({ token: token ?? null, hydrated: true });
  },
}));
```

- [ ] **Step 2: Create `mobile/src/lib/fetcher.ts`**

```ts
import * as SecureStore from 'expo-secure-store';
import type { Fetcher } from '@vf/shared/types/fetcher';

const BASE_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = await SecureStore.getItemAsync('vf_token');

  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401) {
    // Lazy import to avoid circular dependency
    const { useAuthStore } = await import('../store/auth');
    await useAuthStore.getState().clearAuth();
    throw new Error('Session expired. Please sign in again.');
  }

  if (!res.ok) {
    const json = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(json.error ?? `HTTP ${res.status}`);
  }

  const json = await res.json();
  // Unwrap { success: true, data: ... } envelope if present
  const envelope = json as { success?: boolean; data?: T };
  if (envelope?.success !== undefined && 'data' in envelope) return envelope.data as T;
  return json as T;
}

export const mobileFetcher: Fetcher = {
  get:    (path)       => request('GET',    path),
  post:   (path, body) => request('POST',   path, body),
  put:    (path, body) => request('PUT',    path, body),
  patch:  (path, body) => request('PATCH',  path, body),
  delete: (path)       => request('DELETE', path),
};
```

- [ ] **Step 3: Create `mobile/src/lib/queryClient.ts`**

```ts
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,       // 30 seconds — reuse cached data without refetch
      retry: 1,                // retry once on network error
      refetchOnWindowFocus: false, // no window focus in RN
    },
  },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/store/ volunteerflow/mobile/src/lib/
git commit -m "feat(mobile): add auth store, fetcher, and query client"
```

---

### Task 9: Root Layout + Index Redirect + Login Screen

**Files — all new:**
- `volunteerflow/mobile/src/app/_layout.tsx`
- `volunteerflow/mobile/src/app/index.tsx`
- `volunteerflow/mobile/src/app/login.tsx`

- [ ] **Step 1: Create `mobile/src/app/_layout.tsx`**

Root layout: wraps everything in React Query provider, hydrates auth on first load.

```tsx
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/lib/queryClient';
import { useAuthStore } from '@/store/auth';

export default function RootLayout() {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <QueryClientProvider client={queryClient}>
      <Stack screenOptions={{ headerShown: false }} />
    </QueryClientProvider>
  );
}
```

- [ ] **Step 2: Create `mobile/src/app/index.tsx`**

Reads hydrated auth state and routes accordingly. Shows nothing while hydrating.

```tsx
import { useEffect } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { colors } from '@vf/shared/design/tokens';

export default function IndexScreen() {
  const { token, role, hydrated } = useAuthStore();

  useEffect(() => {
    if (!hydrated) return;
    if (!token) {
      router.replace('/login');
    } else if (role === 'volunteer') {
      router.replace('/(volunteer)/dashboard');
    } else {
      router.replace('/(admin)/dashboard');
    }
  }, [hydrated, token, role]);

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.neutral[50] }}>
      <ActivityIndicator size="large" color={colors.primary[600]} />
    </View>
  );
}
```

- [ ] **Step 3: Create `mobile/src/app/login.tsx`**

Tries admin login first, falls back to portal (volunteer) login on failure.

```tsx
import { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { router } from 'expo-router';
import { createAuthApi } from '@vf/shared/api/auth';
import { validateEmail, validateRequired } from '@vf/shared/utils/validate';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { mobileFetcher } from '@/lib/fetcher';
import { useAuthStore } from '@/store/auth';

const authApi = createAuthApi(mobileFetcher);

export default function LoginScreen() {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const setAuth = useAuthStore((s) => s.setAuth);

  async function handleLogin() {
    const emailErr = validateEmail(email);
    const passErr  = validateRequired(password, 'Password');
    if (emailErr || passErr) {
      setError(emailErr ?? passErr);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let result;
      try {
        // Attempt admin/staff login first
        result = await authApi.login(email, password);
      } catch {
        // Fall back to volunteer portal login
        result = await authApi.portalLogin(email, password);
      }
      await setAuth(result.token, result.user);
      router.replace(
        result.user.role === 'volunteer' ? '/(volunteer)/dashboard' : '/(admin)/dashboard',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid email or password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.title}>VolunteerFlow</Text>
          <Text style={styles.subtitle}>Sign in to your account</Text>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TextInput
            style={styles.input}
            placeholder="Email address"
            placeholderTextColor={colors.neutral[400]}
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
          />
          <TextInput
            style={styles.input}
            placeholder="Password"
            placeholderTextColor={colors.neutral[400]}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
          />

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleLogin}
            disabled={loading}
            accessibilityRole="button"
            accessibilityLabel="Sign in"
          >
            <Text style={styles.buttonText}>{loading ? 'Signing in…' : 'Sign In'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex:           { flex: 1, backgroundColor: colors.neutral[50] },
  container:      { flexGrow: 1, justifyContent: 'center', padding: spacing.xl },
  card:           { gap: spacing.md },
  title:          { fontSize: fontSize['3xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], textAlign: 'center' },
  subtitle:       { fontSize: fontSize.base, color: colors.neutral[500], textAlign: 'center', marginBottom: spacing.sm },
  errorText:      { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  input:          { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900], backgroundColor: '#fff' },
  button:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center', marginTop: spacing.sm },
  buttonDisabled: { opacity: 0.6 },
  buttonText:     { color: '#fff', fontSize: fontSize.base, fontWeight: fontWeight.semibold },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/app/
git commit -m "feat(mobile): add root layout, index redirect, and login screen"
```

---

### Task 10: Shared React Native Components

**Files — all new:**
- `volunteerflow/mobile/src/components/StatCard.tsx`
- `volunteerflow/mobile/src/components/VolunteerCard.tsx`
- `volunteerflow/mobile/src/components/EventCard.tsx`
- `volunteerflow/mobile/src/components/HoursRow.tsx`

- [ ] **Step 1: Create `mobile/src/components/StatCard.tsx`**

```tsx
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';

interface StatCardProps {
  label: string;
  value: string | number;
  color?: string;
}

export function StatCard({ label, value, color = colors.primary[600] }: StatCardProps) {
  return (
    <View style={styles.card}>
      <Text style={[styles.value, { color }]}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card:  { flex: 1, backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, minHeight: 88, justifyContent: 'center' },
  value: { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, marginBottom: 2 },
  label: { fontSize: fontSize.sm, color: colors.neutral[500] },
});
```

- [ ] **Step 2: Create `mobile/src/components/VolunteerCard.tsx`**

```tsx
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { Volunteer } from '@vf/shared/types/volunteer';

interface VolunteerCardProps {
  volunteer: Volunteer;
  onPress: () => void;
}

const STATUS_COLOR: Record<string, string> = {
  active:   colors.success[600],
  inactive: colors.neutral[400],
  pending:  colors.warning[600],
};

export function VolunteerCard({ volunteer, onPress }: VolunteerCardProps) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} accessibilityRole="button">
      <View style={styles.row}>
        <View style={styles.info}>
          <Text style={styles.name}>{formatName(volunteer.firstName, volunteer.lastName)}</Text>
          <Text style={styles.email}>{volunteer.email}</Text>
        </View>
        <View style={styles.right}>
          <Text style={[styles.status, { color: STATUS_COLOR[volunteer.status] ?? colors.neutral[500] }]}>
            {volunteer.status}
          </Text>
          <ChevronRight size={16} color={colors.neutral[400]} />
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:   { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  info:   { flex: 1 },
  name:   { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  email:  { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  right:  { flexDirection: 'row', alignItems: 'center', gap: 4 },
  status: { fontSize: fontSize.xs, textTransform: 'capitalize' },
});
```

- [ ] **Step 3: Create `mobile/src/components/EventCard.tsx`**

```tsx
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Calendar, ChevronRight } from 'lucide-react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';
import type { VFEvent } from '@vf/shared/types/event';

interface EventCardProps {
  event: VFEvent;
  onPress: () => void;
}

const STATUS_BG: Record<string, string> = {
  published: colors.success[50],
  upcoming:  colors.primary[50] ?? '#f0f9ff',
  active:    colors.success[50],
  completed: colors.neutral[100],
  cancelled: colors.danger[50],
  draft:     colors.neutral[100],
};

const STATUS_TEXT: Record<string, string> = {
  published: colors.success[700],
  upcoming:  colors.primary[700],
  active:    colors.success[700],
  completed: colors.neutral[500],
  cancelled: colors.danger[700],
  draft:     colors.neutral[500],
};

export function EventCard({ event, onPress }: EventCardProps) {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress} accessibilityRole="button">
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>{event.title}</Text>
        <View style={[styles.badge, { backgroundColor: STATUS_BG[event.status] ?? colors.neutral[100] }]}>
          <Text style={[styles.badgeText, { color: STATUS_TEXT[event.status] ?? colors.neutral[500] }]}>
            {event.status}
          </Text>
        </View>
      </View>
      <View style={styles.meta}>
        <Calendar size={14} color={colors.neutral[400]} />
        <Text style={styles.metaText}>{formatDate(event.startDate)}</Text>
        <Text style={styles.metaDivider}>·</Text>
        <Text style={styles.metaText}>{event.participantCount} volunteers</Text>
        <ChevronRight size={16} color={colors.neutral[300]} style={styles.chevron} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card:        { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.xs },
  title:       { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900], flex: 1, marginRight: spacing.sm },
  badge:       { borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  badgeText:   { fontSize: fontSize.xs, textTransform: 'capitalize', fontWeight: '600' },
  meta:        { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText:    { fontSize: fontSize.sm, color: colors.neutral[500] },
  metaDivider: { color: colors.neutral[300] },
  chevron:     { marginLeft: 'auto' },
});
```

- [ ] **Step 4: Create `mobile/src/components/HoursRow.tsx`**

```tsx
import { View, Text, StyleSheet } from 'react-native';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';
import { formatDate, formatHours } from '@vf/shared/utils/format';
import type { HoursEntry } from '@vf/shared/types/hours';

interface HoursRowProps {
  entry: HoursEntry;
}

const STATUS_COLOR: Record<HoursEntry['status'], string> = {
  confirmed: colors.success[600],
  pending:   colors.warning[600],
  flagged:   colors.danger[600],
};

export function HoursRow({ entry }: HoursRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.info}>
        <Text style={styles.name}>{entry.volunteer_name}</Text>
        <Text style={styles.meta}>{formatDate(entry.date)}{entry.event_name ? ` · ${entry.event_name}` : ''}</Text>
      </View>
      <View style={styles.right}>
        <Text style={styles.hours}>{formatHours(entry.hours_logged)}</Text>
        <Text style={[styles.status, { color: STATUS_COLOR[entry.status] }]}>{entry.status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.neutral[100] },
  info:   { flex: 1 },
  name:   { fontSize: fontSize.base, color: colors.neutral[900], fontWeight: '500' },
  meta:   { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: 2 },
  right:  { alignItems: 'flex-end' },
  hours:  { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[800] },
  status: { fontSize: fontSize.xs, textTransform: 'capitalize', marginTop: 2 },
});
```

- [ ] **Step 5: Commit**

```bash
git add volunteerflow/mobile/src/components/
git commit -m "feat(mobile): add shared React Native UI components"
```

---

### Task 11: Admin Tab Navigator + Dashboard Screen

**Files — all new:**
- `volunteerflow/mobile/src/app/(admin)/_layout.tsx`
- `volunteerflow/mobile/src/app/(admin)/volunteers/_layout.tsx`
- `volunteerflow/mobile/src/app/(admin)/events/_layout.tsx`
- `volunteerflow/mobile/src/app/(admin)/dashboard.tsx`
- `volunteerflow/mobile/src/hooks/useDashboardStats.ts`

- [ ] **Step 1: Create `mobile/src/hooks/useDashboardStats.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { createDashboardApi } from '@vf/shared/api/dashboard';
import { mobileFetcher } from '@/lib/fetcher';

const dashboardApi = createDashboardApi(mobileFetcher);

export function useDashboardStats() {
  return useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => dashboardApi.getStats(),
  });
}
```

- [ ] **Step 2: Create `mobile/src/app/(admin)/_layout.tsx`**

Tab screen `name` must match the directory/file name exactly — not the nested `index` file.

```tsx
import { Tabs } from 'expo-router';
import { LayoutDashboard, Users, Calendar, Clock } from 'lucide-react-native';
import { colors } from '@vf/shared/design/tokens';

export default function AdminLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary[600],
        tabBarInactiveTintColor: colors.neutral[400],
        tabBarStyle: { backgroundColor: '#fff', borderTopColor: colors.neutral[200] },
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Dashboard',
          tabBarIcon: ({ color, size }) => <LayoutDashboard size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="volunteers"
        options={{
          title: 'Volunteers',
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Events',
          tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="hours"
        options={{
          title: 'Hours',
          tabBarIcon: ({ color, size }) => <Clock size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
```

- [ ] **Step 3: Create Stack layouts for nested admin routes**

`mobile/src/app/(admin)/volunteers/_layout.tsx`:

```tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function VolunteersStack() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    />
  );
}
```

`mobile/src/app/(admin)/events/_layout.tsx`:

```tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function EventsStack() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    />
  );
}
```

- [ ] **Step 3: Create `mobile/src/app/(admin)/dashboard.tsx`**

```tsx
import { ScrollView, View, Text, StyleSheet, RefreshControl } from 'react-native';
import { StatCard } from '@/components/StatCard';
import { useDashboardStats } from '@/hooks/useDashboardStats';
import { colors, spacing, fontSize, fontWeight } from '@vf/shared/design/tokens';

export default function AdminDashboardScreen() {
  const { data, isLoading, refetch, isRefetching } = useDashboardStats();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <Text style={styles.heading}>Overview</Text>

      <View style={styles.grid}>
        <StatCard
          label="Volunteers"
          value={isLoading ? '…' : (data?.totalVolunteers ?? 0)}
          color={colors.primary[600]}
        />
        <StatCard
          label="Upcoming Events"
          value={isLoading ? '…' : (data?.upcomingEvents ?? 0)}
          color={colors.success[600]}
        />
      </View>
      <View style={styles.grid}>
        <StatCard
          label="Pending Apps"
          value={isLoading ? '…' : (data?.pendingApplications ?? 0)}
          color={colors.warning[600]}
        />
        <StatCard
          label="Total Hours"
          value={isLoading ? '…' : (data?.totalHours ?? 0).toLocaleString()}
          color={colors.neutral[700]}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.md, gap: spacing.sm },
  heading:   { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.sm },
  grid:      { flexDirection: 'row', gap: spacing.sm },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/app/\(admin\)/ volunteerflow/mobile/src/hooks/useDashboardStats.ts
git commit -m "feat(mobile): add admin tab navigator, Stack sub-layouts, and dashboard screen"
```

---

### Task 12: Admin Volunteers Screens

**Files — all new:**
- `volunteerflow/mobile/src/hooks/useVolunteers.ts`
- `volunteerflow/mobile/src/app/(admin)/volunteers/index.tsx`
- `volunteerflow/mobile/src/app/(admin)/volunteers/[id].tsx`

- [ ] **Step 1: Create `mobile/src/hooks/useVolunteers.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { createVolunteersApi } from '@vf/shared/api/volunteers';
import type { VolunteerFilters } from '@vf/shared/types/volunteer';
import { mobileFetcher } from '@/lib/fetcher';

const volunteersApi = createVolunteersApi(mobileFetcher);

export function useVolunteers(filters?: VolunteerFilters) {
  return useQuery({
    queryKey: ['volunteers', filters],
    queryFn: () => volunteersApi.list(filters),
  });
}

export function useVolunteer(id: string) {
  return useQuery({
    queryKey: ['volunteer', id],
    queryFn: () => volunteersApi.getById(id),
    enabled: !!id,
  });
}
```

- [ ] **Step 2: Create `mobile/src/app/(admin)/volunteers/index.tsx`**

```tsx
import { useState } from 'react';
import { View, FlatList, TextInput, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Search } from 'lucide-react-native';
import { VolunteerCard } from '@/components/VolunteerCard';
import { useVolunteers } from '@/hooks/useVolunteers';
import { colors, spacing, radius, fontSize } from '@vf/shared/design/tokens';

export default function VolunteersScreen() {
  const [search, setSearch] = useState('');
  const { data, isLoading, refetch, isRefetching } = useVolunteers(search ? { search } : undefined);

  return (
    <View style={styles.container}>
      <View style={styles.searchRow}>
        <Search size={16} color={colors.neutral[400]} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search volunteers…"
          placeholderTextColor={colors.neutral[400]}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(v) => v.id}
          renderItem={({ item }) => (
            <VolunteerCard
              volunteer={item}
              onPress={() => router.push(`/(admin)/volunteers/${item.id}`)}
            />
          )}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={<Text style={styles.empty}>No volunteers found.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: colors.neutral[100] },
  searchRow:   { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', margin: spacing.md, borderRadius: radius.md, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.neutral[200] },
  searchIcon:  { marginRight: spacing.sm },
  searchInput: { flex: 1, paddingVertical: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  list:        { padding: spacing.md, paddingTop: 0 },
  empty:       { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
```

- [ ] **Step 3: Create `mobile/src/app/(admin)/volunteers/[id].tsx`**

```tsx
import { ScrollView, View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Mail, Phone, MapPin, Clock } from 'lucide-react-native';
import { useVolunteer } from '@/hooks/useVolunteers';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName, formatDate, formatHours } from '@vf/shared/utils/format';

export default function VolunteerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: volunteer, isLoading } = useVolunteer(id);

  if (isLoading) {
    return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  }
  if (!volunteer) {
    return <View style={styles.center}><Text style={styles.empty}>Volunteer not found.</Text></View>;
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.name}>{formatName(volunteer.firstName, volunteer.lastName)}</Text>
      <Text style={[styles.status, { color: volunteer.status === 'active' ? colors.success[600] : colors.neutral[400] }]}>
        {volunteer.status}
      </Text>

      <View style={styles.card}>
        {volunteer.email ? (
          <View style={styles.row}><Mail size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.email}</Text></View>
        ) : null}
        {volunteer.phone ? (
          <View style={styles.row}><Phone size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.phone}</Text></View>
        ) : null}
        {volunteer.location ? (
          <View style={styles.row}><MapPin size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{volunteer.location}</Text></View>
        ) : null}
        {volunteer.totalHours !== undefined ? (
          <View style={styles.row}><Clock size={16} color={colors.neutral[400]} /><Text style={styles.detail}>{formatHours(volunteer.totalHours)} logged</Text></View>
        ) : null}
      </View>

      {volunteer.joinDate ? (
        <Text style={styles.meta}>Joined {formatDate(volunteer.joinDate)}</Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.lg },
  center:    { flex: 1, justifyContent: 'center', alignItems: 'center' },
  name:      { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900] },
  status:    { fontSize: fontSize.sm, textTransform: 'capitalize', marginTop: 4, marginBottom: spacing.lg },
  card:      { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  row:       { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detail:    { fontSize: fontSize.base, color: colors.neutral[700] },
  meta:      { fontSize: fontSize.sm, color: colors.neutral[400], marginTop: spacing.md, textAlign: 'center' },
  empty:     { color: colors.neutral[400] },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/hooks/useVolunteers.ts volunteerflow/mobile/src/app/\(admin\)/volunteers/
git commit -m "feat(mobile): add admin volunteers list and detail screens"
```

---

### Task 13: Admin Events Screens

**Files — all new:**
- `volunteerflow/mobile/src/hooks/useEvents.ts`
- `volunteerflow/mobile/src/app/(admin)/events/index.tsx`
- `volunteerflow/mobile/src/app/(admin)/events/[id].tsx`

- [ ] **Step 1: Create `mobile/src/hooks/useEvents.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { createEventsApi } from '@vf/shared/api/events';
import type { EventFilters } from '@vf/shared/types/event';
import { mobileFetcher } from '@/lib/fetcher';

const eventsApi = createEventsApi(mobileFetcher);

export function useEvents(filters?: EventFilters) {
  return useQuery({
    queryKey: ['events', filters],
    queryFn: () => eventsApi.list(filters),
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: ['event', id],
    queryFn: () => eventsApi.getById(id),
    enabled: !!id,
  });
}
```

- [ ] **Step 2: Create `mobile/src/app/(admin)/events/index.tsx`**

```tsx
import { useState } from 'react';
import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { EventCard } from '@/components/EventCard';
import { useEvents } from '@/hooks/useEvents';
import { colors, spacing, fontSize } from '@vf/shared/design/tokens';

const STATUS_FILTERS = ['all', 'published', 'upcoming', 'active', 'completed'];

export default function EventsScreen() {
  const [statusFilter, setStatusFilter] = useState('all');
  const { data, isLoading, refetch, isRefetching } = useEvents(
    statusFilter !== 'all' ? { status: statusFilter } : undefined,
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={data ?? []}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <EventCard event={item} onPress={() => router.push(`/(admin)/events/${item.id}`)} />
        )}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isRefetching}
        ListHeaderComponent={
          <View style={styles.filters}>
            {STATUS_FILTERS.map((s) => (
              <Text
                key={s}
                style={[styles.chip, statusFilter === s && styles.chipActive]}
                onPress={() => setStatusFilter(s)}
              >
                {s}
              </Text>
            ))}
          </View>
        }
        ListEmptyComponent={
          isLoading
            ? <ActivityIndicator color={colors.primary[600]} style={{ marginTop: spacing.xl }} />
            : <Text style={styles.empty}>No events found.</Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  list:      { padding: spacing.md },
  filters:   { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  chip:      { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 999, backgroundColor: colors.neutral[200], color: colors.neutral[600], fontSize: fontSize.sm, textTransform: 'capitalize' },
  chipActive: { backgroundColor: colors.primary[600], color: '#fff' },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
```

- [ ] **Step 3: Create `mobile/src/app/(admin)/events/[id].tsx`**

```tsx
import { ScrollView, View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Calendar, MapPin, Users } from 'lucide-react-native';
import { useEvent } from '@/hooks/useEvents';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event, isLoading } = useEvent(id);

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!event) return <View style={styles.center}><Text style={styles.empty}>Event not found.</Text></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{event.title}</Text>

      <View style={styles.meta}>
        {event.startDate ? (
          <View style={styles.metaRow}><Calendar size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{formatDate(event.startDate)}</Text></View>
        ) : null}
        {event.location ? (
          <View style={styles.metaRow}><MapPin size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{event.location}</Text></View>
        ) : null}
        <View style={styles.metaRow}><Users size={15} color={colors.neutral[400]} /><Text style={styles.metaText}>{event.participantCount} volunteers</Text></View>
      </View>

      {event.description ? <Text style={styles.description}>{event.description}</Text> : null}

      {event.shifts.length > 0 ? (
        <>
          <Text style={styles.sectionTitle}>Shifts ({event.shifts.length})</Text>
          {event.shifts.map((shift) => (
            <View key={shift.id} style={styles.shift}>
              <Text style={styles.shiftName}>{shift.name}</Text>
              <Text style={styles.shiftMeta}>{shift.date} · {shift.startTime}–{shift.endTime}</Text>
              <Text style={styles.shiftCapacity}>{shift.signedUp}/{shift.capacity} filled</Text>
            </View>
          ))}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: colors.neutral[100] },
  content:      { padding: spacing.lg },
  center:       { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title:        { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.md },
  meta:         { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.md },
  metaRow:      { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaText:     { fontSize: fontSize.sm, color: colors.neutral[600] },
  description:  { fontSize: fontSize.base, color: colors.neutral[700], marginBottom: spacing.lg, lineHeight: 22 },
  sectionTitle: { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  shift:        { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  shiftName:    { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  shiftMeta:    { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  shiftCapacity:{ fontSize: fontSize.sm, color: colors.primary[600], marginTop: 4 },
  empty:        { color: colors.neutral[400] },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/hooks/useEvents.ts volunteerflow/mobile/src/app/\(admin\)/events/
git commit -m "feat(mobile): add admin events list and detail screens"
```

---

### Task 14: Admin Hours Screen

**Files — all new:**
- `volunteerflow/mobile/src/hooks/useHours.ts`
- `volunteerflow/mobile/src/app/(admin)/hours.tsx`

- [ ] **Step 1: Create `mobile/src/hooks/useHours.ts`**

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createHoursApi } from '@vf/shared/api/hours';
import type { HoursFilters } from '@vf/shared/types/hours';
import { mobileFetcher } from '@/lib/fetcher';

const hoursApi = createHoursApi(mobileFetcher);

export function useHours(filters?: HoursFilters) {
  return useQuery({
    queryKey: ['hours', filters],
    queryFn: () => hoursApi.list(filters),
  });
}

export function useApproveHours() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hoursApi.approve(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hours'] }),
  });
}

export function useRejectHours() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => hoursApi.reject(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hours'] }),
  });
}
```

- [ ] **Step 2: Create `mobile/src/app/(admin)/hours.tsx`**

```tsx
import { View, FlatList, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { HoursRow } from '@/components/HoursRow';
import { useHours, useApproveHours, useRejectHours } from '@/hooks/useHours';
import { colors, spacing, fontSize, radius } from '@vf/shared/design/tokens';
import type { HoursEntry } from '@vf/shared/types/hours';

export default function AdminHoursScreen() {
  const { data, isLoading, refetch, isRefetching } = useHours({ status: 'pending' });
  const approve = useApproveHours();
  const reject  = useRejectHours();

  function renderItem({ item }: { item: HoursEntry }) {
    return (
      <View style={styles.entryWrapper}>
        <HoursRow entry={item} />
        {item.status === 'pending' ? (
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.approveBtn]}
              onPress={() => approve.mutate(item.id)}
            >
              <Text style={styles.actionBtnText}>Approve</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, styles.rejectBtn]}
              onPress={() => reject.mutate(item.id)}
            >
              <Text style={styles.actionBtnText}>Reject</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>Pending Hours</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No pending hours entries.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: colors.neutral[100] },
  list:         { padding: spacing.md },
  heading:      { fontSize: fontSize.lg, fontWeight: '600', color: colors.neutral[900], marginBottom: spacing.md },
  entryWrapper: { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm },
  actions:      { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  actionBtn:    { flex: 1, padding: spacing.sm, borderRadius: radius.md, alignItems: 'center' },
  approveBtn:   { backgroundColor: colors.success[600] },
  rejectBtn:    { backgroundColor: colors.danger[600] },
  actionBtnText:{ color: '#fff', fontSize: fontSize.sm, fontWeight: '600' },
  empty:        { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
```

- [ ] **Step 3: Commit**

```bash
git add volunteerflow/mobile/src/hooks/useHours.ts volunteerflow/mobile/src/app/\(admin\)/hours.tsx
git commit -m "feat(mobile): add admin hours screen with approve/reject actions"
```

---

### Task 15: Volunteer Tab Navigator + Dashboard

**Files — all new:**
- `volunteerflow/mobile/src/app/(volunteer)/_layout.tsx`
- `volunteerflow/mobile/src/app/(volunteer)/shifts/_layout.tsx`
- `volunteerflow/mobile/src/app/(volunteer)/dashboard.tsx`

- [ ] **Step 1: Create `mobile/src/app/(volunteer)/_layout.tsx`**

```tsx
import { Tabs } from 'expo-router';
import { Calendar, Clock, Search, User } from 'lucide-react-native';
import { colors } from '@vf/shared/design/tokens';

export default function VolunteerLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary[600],
        tabBarInactiveTintColor: colors.neutral[400],
        tabBarStyle: { backgroundColor: '#fff', borderTopColor: colors.neutral[200] },
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'My Shifts',
          tabBarIcon: ({ color, size }) => <Calendar size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="hours"
        options={{
          title: 'My Hours',
          tabBarIcon: ({ color, size }) => <Clock size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="shifts"
        options={{
          title: 'Browse',
          tabBarIcon: ({ color, size }) => <Search size={size} color={color} />,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarIcon: ({ color, size }) => <User size={size} color={color} />,
        }}
      />
    </Tabs>
  );
}
```

- [ ] **Step 2: Create `mobile/src/app/(volunteer)/shifts/_layout.tsx`**

Stack layout enabling list → detail push navigation within the Browse tab.

```tsx
import { Stack } from 'expo-router';
import { colors } from '@vf/shared/design/tokens';

export default function ShiftsStack() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#fff' },
        headerTintColor: colors.neutral[900],
        headerShadowVisible: false,
      }}
    />
  );
}
```

- [ ] **Step 3: Create `mobile/src/app/(volunteer)/dashboard.tsx`**

Volunteer dashboard shows the volunteer's upcoming shifts using the portal API.

> **Implementer note:** Verify the exact endpoint for "my registered shifts" against `backend/src/index.js` portal routes. Common candidates are `/portal/my-shifts`, `/portal/registrations`, or `/portal/events?registered=true`. Update `queryFn` to match the actual route.

```tsx
import { ScrollView, View, Text, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { EventCard } from '@/components/EventCard';
import { mobileFetcher } from '@/lib/fetcher';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';
import type { PortalEvent } from '@vf/shared/types/portal';

function useMyShifts() {
  return useQuery({
    queryKey: ['portal-my-shifts'],
    queryFn: () => mobileFetcher.get<PortalEvent[]>('/portal/my-shifts'),
  });
}

export default function VolunteerDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, refetch, isRefetching } = useMyShifts();

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
    >
      <Text style={styles.greeting}>
        Hello, {user ? formatName(user.firstName, user.lastName) : ''}
      </Text>
      <Text style={styles.sub}>Your upcoming shifts</Text>

      {isLoading ? (
        <ActivityIndicator color={colors.primary[600]} style={{ marginTop: spacing.xl }} />
      ) : (data ?? []).length === 0 ? (
        <Text style={styles.empty}>No upcoming shifts. Browse open shifts to sign up.</Text>
      ) : (
        (data ?? []).map((event) => (
          <EventCard
            key={event.id}
            event={{ ...event, status: 'upcoming', shifts: event.shifts }}
            onPress={() => router.push(`/(volunteer)/shifts/${event.id}`)}
          />
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  content:   { padding: spacing.md },
  greeting:  { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  sub:       { fontSize: fontSize.base, color: colors.neutral[500], marginTop: 2, marginBottom: spacing.lg },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl, lineHeight: 22 },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/app/\(volunteer\)/
git commit -m "feat(mobile): add volunteer tab navigator, shifts Stack layout, and dashboard"
```

---

### Task 16: Volunteer Shifts Screens

**Files — all new:**
- `volunteerflow/mobile/src/hooks/useShifts.ts`
- `volunteerflow/mobile/src/app/(volunteer)/shifts/index.tsx`
- `volunteerflow/mobile/src/app/(volunteer)/shifts/[id].tsx`

- [ ] **Step 1: Create `mobile/src/hooks/useShifts.ts`**

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { createSchedulingApi } from '@vf/shared/api/scheduling';
import { mobileFetcher } from '@/lib/fetcher';
import type { PortalEvent } from '@vf/shared/types/portal';

const schedulingApi = createSchedulingApi(mobileFetcher);

export function useAvailableShifts() {
  return useQuery({
    queryKey: ['portal-available-shifts'],
    queryFn: () => mobileFetcher.get<PortalEvent[]>('/portal/events'),
  });
}

export function usePortalEvent(id: string) {
  return useQuery({
    queryKey: ['portal-event', id],
    queryFn: () => mobileFetcher.get<PortalEvent>(`/portal/events/${id}`),
    enabled: !!id,
  });
}

export function useSignupShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shiftId: string) => schedulingApi.portalSignup(shiftId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal'] }),
  });
}

export function useWithdrawShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (shiftId: string) => schedulingApi.portalWithdraw(shiftId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal'] }),
  });
}
```

- [ ] **Step 2: Create `mobile/src/app/(volunteer)/shifts/index.tsx`**

```tsx
import { View, FlatList, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { EventCard } from '@/components/EventCard';
import { useAvailableShifts } from '@/hooks/useShifts';
import { colors, spacing } from '@vf/shared/design/tokens';

export default function BrowseShiftsScreen() {
  const { data, isLoading, refetch, isRefetching } = useAvailableShifts();

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={({ item }) => (
            <EventCard
              event={{ ...item, status: 'published', shifts: item.shifts }}
              onPress={() => router.push(`/(volunteer)/shifts/${item.id}`)}
            />
          )}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListEmptyComponent={<Text style={styles.empty}>No open shifts available.</Text>}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.neutral[100] },
  list:      { padding: spacing.md },
  empty:     { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
});
```

- [ ] **Step 3: Create `mobile/src/app/(volunteer)/shifts/[id].tsx`**

```tsx
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Calendar, MapPin, Clock } from 'lucide-react-native';
import { usePortalEvent, useSignupShift, useWithdrawShift } from '@/hooks/useShifts';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatDate } from '@vf/shared/utils/format';
import type { EventShift } from '@vf/shared/types/event';

export default function ShiftDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: event, isLoading } = usePortalEvent(id);
  const signup   = useSignupShift();
  const withdraw = useWithdrawShift();

  function handleSignup(shift: EventShift) {
    Alert.alert('Sign Up', `Sign up for ${shift.name}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign Up', onPress: () => signup.mutate(shift.id) },
    ]);
  }

  if (isLoading) return <ActivityIndicator style={{ flex: 1 }} color={colors.primary[600]} />;
  if (!event) return <View style={styles.center}><Text style={styles.empty}>Event not found.</Text></View>;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{event.title}</Text>

      <View style={styles.card}>
        {event.startDate ? (
          <View style={styles.row}><Calendar size={15} color={colors.neutral[400]} /><Text style={styles.rowText}>{formatDate(event.startDate)}</Text></View>
        ) : null}
        {event.location ? (
          <View style={styles.row}><MapPin size={15} color={colors.neutral[400]} /><Text style={styles.rowText}>{event.location}</Text></View>
        ) : null}
        <View style={styles.row}>
          <Clock size={15} color={colors.neutral[400]} />
          <Text style={styles.rowText}>{event.spotsAvailable} spots available</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Available Shifts</Text>
      {event.shifts.map((shift) => {
        const full = shift.signedUp >= shift.capacity;
        return (
          <View key={shift.id} style={styles.shift}>
            <View style={styles.shiftInfo}>
              <Text style={styles.shiftName}>{shift.name}</Text>
              <Text style={styles.shiftTime}>{shift.startTime}–{shift.endTime}</Text>
              <Text style={styles.shiftCap}>{shift.signedUp}/{shift.capacity} filled</Text>
            </View>
            <TouchableOpacity
              style={[styles.signupBtn, full && styles.signupBtnDisabled]}
              onPress={() => handleSignup(shift)}
              disabled={full || signup.isPending}
            >
              <Text style={styles.signupBtnText}>{full ? 'Full' : 'Sign Up'}</Text>
            </TouchableOpacity>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: colors.neutral[100] },
  content:          { padding: spacing.lg },
  center:           { flex: 1, justifyContent: 'center', alignItems: 'center' },
  title:            { fontSize: fontSize['2xl'], fontWeight: fontWeight.bold, color: colors.neutral[900], marginBottom: spacing.md },
  card:             { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm, marginBottom: spacing.lg },
  row:              { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowText:          { fontSize: fontSize.sm, color: colors.neutral[600] },
  sectionTitle:     { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  shift:            { backgroundColor: '#fff', borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shiftInfo:        { flex: 1 },
  shiftName:        { fontSize: fontSize.base, fontWeight: '600', color: colors.neutral[900] },
  shiftTime:        { fontSize: fontSize.sm, color: colors.neutral[500], marginTop: 2 },
  shiftCap:         { fontSize: fontSize.xs, color: colors.neutral[400], marginTop: 2 },
  signupBtn:        { backgroundColor: colors.primary[600], borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  signupBtnDisabled:{ backgroundColor: colors.neutral[300] },
  signupBtnText:    { color: '#fff', fontSize: fontSize.sm, fontWeight: '600' },
  empty:            { color: colors.neutral[400] },
});
```

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/hooks/useShifts.ts volunteerflow/mobile/src/app/\(volunteer\)/shifts/
git commit -m "feat(mobile): add volunteer shift browse and detail screens"
```

---

### Task 17: Volunteer Hours + Profile Screens

**Files — all new:**
- `volunteerflow/mobile/src/app/(volunteer)/hours.tsx`
- `volunteerflow/mobile/src/app/(volunteer)/profile.tsx`

- [ ] **Step 1: Create `mobile/src/app/(volunteer)/hours.tsx`**

Volunteers log and view their own hours. Uses `volunteer_id` filter derived from the auth store.

```tsx
import { View, FlatList, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, TextInput } from 'react-native';
import { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { HoursRow } from '@/components/HoursRow';
import { useHours } from '@/hooks/useHours';
import { useAuthStore } from '@/store/auth';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createHoursApi } from '@vf/shared/api/hours';
import { mobileFetcher } from '@/lib/fetcher';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { validateRequired } from '@vf/shared/utils/validate';

const hoursApi = createHoursApi(mobileFetcher);

export default function VolunteerHoursScreen() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, refetch, isRefetching } = useHours(
    user?.id ? { volunteer_id: user.id } : undefined,
  );

  const [modalVisible, setModalVisible] = useState(false);
  const [date, setDate]   = useState('');
  const [hours, setHours] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const qc = useQueryClient();
  const logHours = useMutation({
    mutationFn: () =>
      hoursApi.create({
        volunteer_id: user!.id,
        date,
        hours_logged: parseFloat(hours),
        notes,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['hours'] });
      setModalVisible(false);
      setDate(''); setHours(''); setNotes(''); setFormError(null);
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Failed to log hours.'),
  });

  function handleSubmit() {
    const dateErr  = validateRequired(date, 'Date');
    const hoursErr = validateRequired(hours, 'Hours');
    if (dateErr || hoursErr || isNaN(parseFloat(hours))) {
      setFormError(dateErr ?? hoursErr ?? 'Hours must be a number.');
      return;
    }
    setFormError(null);
    logHours.mutate();
  }

  return (
    <View style={styles.container}>
      {isLoading ? (
        <ActivityIndicator style={{ marginTop: spacing.xl }} color={colors.primary[600]} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(e) => e.id}
          renderItem={({ item }) => <HoursRow entry={item} />}
          contentContainerStyle={styles.list}
          onRefresh={refetch}
          refreshing={isRefetching}
          ListHeaderComponent={<Text style={styles.heading}>My Hours</Text>}
          ListEmptyComponent={<Text style={styles.empty}>No hours logged yet.</Text>}
        />
      )}

      <TouchableOpacity style={styles.fab} onPress={() => setModalVisible(true)} accessibilityLabel="Log hours">
        <Plus size={24} color="#fff" />
      </TouchableOpacity>

      <Modal visible={modalVisible} animationType="slide" presentationStyle="pageSheet">
        <View style={styles.modal}>
          <Text style={styles.modalTitle}>Log Hours</Text>
          {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
          <TextInput style={styles.input} placeholder="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} placeholderTextColor={colors.neutral[400]} />
          <TextInput style={styles.input} placeholder="Hours (e.g. 3.5)" value={hours} onChangeText={setHours} keyboardType="decimal-pad" placeholderTextColor={colors.neutral[400]} />
          <TextInput style={styles.input} placeholder="Notes (optional)" value={notes} onChangeText={setNotes} placeholderTextColor={colors.neutral[400]} />
          <TouchableOpacity style={[styles.btn, logHours.isPending && styles.btnDisabled]} onPress={handleSubmit} disabled={logHours.isPending}>
            <Text style={styles.btnText}>{logHours.isPending ? 'Saving…' : 'Save'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: colors.neutral[100] },
  list:        { padding: spacing.md },
  heading:     { fontSize: fontSize.lg, fontWeight: fontWeight.semibold, color: colors.neutral[900], marginBottom: spacing.sm },
  empty:       { textAlign: 'center', color: colors.neutral[400], marginTop: spacing.xl },
  fab:         { position: 'absolute', bottom: spacing.xl, right: spacing.xl, width: 56, height: 56, borderRadius: 28, backgroundColor: colors.primary[600], justifyContent: 'center', alignItems: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4 },
  modal:       { flex: 1, padding: spacing.xl, gap: spacing.md, backgroundColor: '#fff' },
  modalTitle:  { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  errorText:   { fontSize: fontSize.sm, color: colors.danger[600], backgroundColor: colors.danger[50], padding: spacing.sm, borderRadius: radius.md },
  input:       { borderWidth: 1, borderColor: colors.neutral[300], borderRadius: radius.md, padding: spacing.md, fontSize: fontSize.base, color: colors.neutral[900] },
  btn:         { backgroundColor: colors.primary[600], borderRadius: radius.md, padding: spacing.md, alignItems: 'center' },
  btnDisabled: { opacity: 0.6 },
  btnText:     { color: '#fff', fontSize: fontSize.base, fontWeight: fontWeight.semibold },
  cancelBtn:   { alignItems: 'center', padding: spacing.sm },
  cancelText:  { color: colors.neutral[500], fontSize: fontSize.base },
});
```

- [ ] **Step 2: Create `mobile/src/app/(volunteer)/profile.tsx`**

```tsx
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { LogOut, Mail, User } from 'lucide-react-native';
import { router } from 'expo-router';
import { useAuthStore } from '@/store/auth';
import { colors, spacing, radius, fontSize, fontWeight } from '@vf/shared/design/tokens';
import { formatName } from '@vf/shared/utils/format';

export default function ProfileScreen() {
  const { user, clearAuth } = useAuthStore();

  async function handleLogout() {
    await clearAuth();
    router.replace('/login');
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.avatar}>
        <User size={40} color={colors.primary[600]} />
      </View>

      {user ? (
        <>
          <Text style={styles.name}>{formatName(user.firstName, user.lastName)}</Text>
          <Text style={styles.role}>{user.role}</Text>

          <View style={styles.card}>
            <View style={styles.row}>
              <Mail size={16} color={colors.neutral[400]} />
              <Text style={styles.detail}>{user.email}</Text>
            </View>
          </View>
        </>
      ) : null}

      <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} accessibilityRole="button">
        <LogOut size={18} color={colors.danger[600]} />
        <Text style={styles.logoutText}>Sign Out</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:  { flex: 1, backgroundColor: colors.neutral[100] },
  content:    { padding: spacing.xl, alignItems: 'center' },
  avatar:     { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.primary[50] ?? '#f0f9ff', justifyContent: 'center', alignItems: 'center', marginBottom: spacing.md },
  name:       { fontSize: fontSize.xl, fontWeight: fontWeight.bold, color: colors.neutral[900] },
  role:       { fontSize: fontSize.sm, color: colors.neutral[500], textTransform: 'capitalize', marginTop: 4, marginBottom: spacing.lg },
  card:       { backgroundColor: '#fff', borderRadius: radius.lg, padding: spacing.lg, width: '100%', gap: spacing.md },
  row:        { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  detail:     { fontSize: fontSize.base, color: colors.neutral[700] },
  logoutBtn:  { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xl, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.danger[50] },
  logoutText: { color: colors.danger[600], fontSize: fontSize.base, fontWeight: fontWeight.semibold },
});
```

- [ ] **Step 3: Final typecheck across all mobile files**

```bash
cd volunteerflow/mobile && npx tsc --noEmit
```

Expected: No errors.

- [ ] **Step 4: Commit**

```bash
git add volunteerflow/mobile/src/app/\(volunteer\)/hours.tsx volunteerflow/mobile/src/app/\(volunteer\)/profile.tsx
git commit -m "feat(mobile): add volunteer hours (with log FAB) and profile screens"
```

- [ ] **Step 5: Final shared package tests**

```bash
cd volunteerflow && npm test --workspace=shared
```

Expected: All tests pass.

- [ ] **Step 6: Final commit**

```bash
git add .
git commit -m "feat: complete mobile app MVP — shared package, Expo app, 8 screens across admin + volunteer"
```

---

## File Map Summary

| File | Status | Task |
|---|---|---|
| `volunteerflow/package.json` | Modified | 1 |
| `shared/package.json` | Created | 1 |
| `shared/tsconfig.json` | Created | 1 |
| `shared/jest.config.js` | Created | 1 |
| `shared/src/index.ts` | Created | 1, 5 |
| `shared/src/types/fetcher.ts` | Created | 2 |
| `shared/src/types/auth.ts` | Created | 2 |
| `shared/src/types/volunteer.ts` | Created | 2 |
| `shared/src/types/event.ts` | Created | 2 |
| `shared/src/types/hours.ts` | Created | 2 |
| `shared/src/types/scheduling.ts` | Created | 2 |
| `shared/src/types/dashboard.ts` | Created | 2 |
| `shared/src/types/portal.ts` | Created | 2 |
| `shared/src/utils/query.ts` | Created | 3 |
| `shared/src/utils/format.ts` | Created | 3 |
| `shared/src/utils/validate.ts` | Created | 3 |
| `shared/src/utils/dates.ts` | Created | 3 |
| `shared/src/__tests__/utils.test.ts` | Created | 3 |
| `shared/src/constants/status.ts` | Created | 4 |
| `shared/src/constants/plans.ts` | Created | 4 |
| `shared/src/constants/pagination.ts` | Created | 4 |
| `shared/src/design/tokens.ts` | Created | 4 |
| `shared/src/api/auth.ts` | Created | 5 |
| `shared/src/api/dashboard.ts` | Created | 5 |
| `shared/src/api/volunteers.ts` | Created | 5 |
| `shared/src/api/events.ts` | Created | 5 |
| `shared/src/api/hours.ts` | Created | 5 |
| `shared/src/api/scheduling.ts` | Created | 5 |
| `shared/src/__tests__/api.test.ts` | Created | 5 |
| `frontend/package.json` | Modified | 6 |
| `frontend/tsconfig.json` | Modified | 6 |
| `frontend/next.config.js` | Modified | 6 |
| `mobile/package.json` | Created | 7 |
| `mobile/app.json` | Created | 7 |
| `mobile/babel.config.js` | Created | 7 |
| `mobile/metro.config.js` | Created | 7 |
| `mobile/tsconfig.json` | Created | 7 |
| `mobile/expo-env.d.ts` | Created | 7 |
| `mobile/src/store/auth.ts` | Created | 8 |
| `mobile/src/lib/fetcher.ts` | Created | 8 |
| `mobile/src/lib/queryClient.ts` | Created | 8 |
| `mobile/src/app/_layout.tsx` | Created | 9 |
| `mobile/src/app/index.tsx` | Created | 9 |
| `mobile/src/app/login.tsx` | Created | 9 |
| `mobile/src/components/StatCard.tsx` | Created | 10 |
| `mobile/src/components/VolunteerCard.tsx` | Created | 10 |
| `mobile/src/components/EventCard.tsx` | Created | 10 |
| `mobile/src/components/HoursRow.tsx` | Created | 10 |
| `mobile/src/hooks/useDashboardStats.ts` | Created | 11 |
| `mobile/src/app/(admin)/_layout.tsx` | Created | 11 |
| `mobile/src/app/(admin)/volunteers/_layout.tsx` | Created | 11 |
| `mobile/src/app/(admin)/events/_layout.tsx` | Created | 11 |
| `mobile/src/app/(admin)/dashboard.tsx` | Created | 11 |
| `mobile/src/hooks/useVolunteers.ts` | Created | 12 |
| `mobile/src/app/(admin)/volunteers/index.tsx` | Created | 12 |
| `mobile/src/app/(admin)/volunteers/[id].tsx` | Created | 12 |
| `mobile/src/hooks/useEvents.ts` | Created | 13 |
| `mobile/src/app/(admin)/events/index.tsx` | Created | 13 |
| `mobile/src/app/(admin)/events/[id].tsx` | Created | 13 |
| `mobile/src/hooks/useHours.ts` | Created | 14 |
| `mobile/src/app/(admin)/hours.tsx` | Created | 14 |
| `mobile/src/app/(volunteer)/_layout.tsx` | Created | 15 |
| `mobile/src/app/(volunteer)/shifts/_layout.tsx` | Created | 15 |
| `mobile/src/app/(volunteer)/dashboard.tsx` | Created | 15 |
| `mobile/src/hooks/useShifts.ts` | Created | 16 |
| `mobile/src/app/(volunteer)/shifts/index.tsx` | Created | 16 |
| `mobile/src/app/(volunteer)/shifts/[id].tsx` | Created | 16 |
| `mobile/src/app/(volunteer)/hours.tsx` | Created | 17 |
| `mobile/src/app/(volunteer)/profile.tsx` | Created | 17 |
