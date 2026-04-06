# VolunteerFlow Mobile App — Design Spec
**Date:** 2026-04-06  
**Status:** Approved  
**Approach:** Approach B — npm workspaces with `@vf/shared` package

---

## 1. Overview

Convert the VolunteerFlow volunteer management web portal into a cross-platform product by adding a native iOS/Android mobile app (Expo managed) while keeping the existing Next.js web app fully intact. Logic, types, API functions, and design tokens are extracted into a shared `@vf/shared` npm workspace package consumed by both platforms.

### Goals
- Native mobile app for both volunteers and org admins (MVP scope)
- Zero duplication of business logic
- Web app untouched structurally; adopts shared functions incrementally
- Single source of truth for design tokens and API contracts

### Non-goals (post-MVP)
- Full feature parity with the 50+ page web app
- Push notifications (Expo Notifications — gated post-MVP)
- Biometric login (Expo LocalAuthentication — gated post-MVP)
- Offline support (gated post-MVP)

---

## 2. Repository & Workspace Structure

The repo root becomes an npm workspace root. `backend/` stays standalone (it is a server, not a shared-code consumer).

```
volunteerflow/
├── package.json              ← workspace root: workspaces: ["shared","frontend","mobile"]
├── shared/                   ← @vf/shared package
│   ├── package.json          ← name: "@vf/shared", no build step
│   ├── tsconfig.json
│   └── src/
│       ├── api/              ← pure async domain functions
│       │   ├── auth.ts
│       │   ├── volunteers.ts
│       │   ├── events.ts
│       │   ├── hours.ts
│       │   ├── scheduling.ts
│       │   └── dashboard.ts
│       ├── types/            ← TypeScript interfaces
│       │   ├── fetcher.ts
│       │   ├── auth.ts
│       │   ├── volunteer.ts
│       │   ├── event.ts
│       │   ├── hours.ts
│       │   ├── scheduling.ts
│       │   ├── dashboard.ts
│       │   └── portal.ts
│       ├── utils/
│       │   ├── format.ts     ← formatDate, formatHours, formatName
│       │   ├── validate.ts   ← validateEmail, validateName, validateRequired
│       │   ├── query.ts      ← buildQuery (moved from frontend/src/lib/api.ts)
│       │   └── dates.ts      ← isFuture, isPast, formatRelative
│       ├── constants/
│       │   ├── status.ts     ← EVENT_STATUSES, APPLICATION_STATUSES, HOURS_STATUSES
│       │   ├── plans.ts      ← PLAN_NAMES, PLAN_FEATURES
│       │   └── pagination.ts ← PAGE_SIZE = 12
│       └── design/
│           └── tokens.ts     ← colors, spacing, radius, fontSize, fontWeight, dark
├── mobile/                   ← Expo managed app
│   ├── package.json
│   ├── app.json
│   ├── metro.config.js       ← watchFolders: ['../shared']
│   ├── tsconfig.json         ← paths: @vf/shared → ../shared/src
│   └── src/
│       ├── app/              ← Expo Router screens (file-based)
│       ├── components/       ← React Native UI components
│       ├── hooks/            ← React Query hooks
│       ├── store/            ← Zustand stores
│       └── lib/              ← fetcher, queryClient
├── frontend/                 ← Next.js web app (structure unchanged)
│   ├── next.config.js        ← add transpilePackages: ['@vf/shared']
│   └── src/
│       └── lib/api.ts        ← stays; domain functions adopt @vf/shared incrementally
├── backend/                  ← Express.js (standalone, not a workspace member)
└── docker-compose.yml
```

### Workspace setup

**Root `package.json`:**
```json
{
  "name": "volunteerflow",
  "private": true,
  "workspaces": ["shared", "frontend", "mobile"],
  "scripts": {
    "dev": "concurrently \"npm run backend\" \"npm run web\" \"npm run mobile\"",
    "backend": "cd backend && npm start",
    "web": "npm run dev --workspace=frontend",
    "mobile": "npm run start --workspace=mobile",
    "install-all": "npm install && cd backend && npm install"
  },
  "devDependencies": {
    "concurrently": "^8.2.2"
  }
}
```

**`shared/package.json`:**
```json
{
  "name": "@vf/shared",
  "version": "1.0.0",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "exports": {
    "./api/*": "./src/api/*.ts",
    "./types/*": "./src/types/*.ts",
    "./utils/*": "./src/utils/*.ts",
    "./constants/*": "./src/constants/*.ts",
    "./design/*": "./src/design/*.ts"
  }
}
```

No build step. Next.js uses `transpilePackages: ['@vf/shared']`. Metro uses `watchFolders` + custom resolver.

---

## 3. `@vf/shared` Package Design

### 3.1 Fetcher interface (the only platform seam)

```ts
// shared/src/types/fetcher.ts
export interface Fetcher {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  patch<T>(path: string, body: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}
```

- **Web:** passes the existing `api` object from `frontend/src/lib/api.ts` (already matches this shape)
- **Mobile:** constructs one using `SecureStore` Bearer tokens (see Section 5)

### 3.2 Domain API modules

Each domain module is a factory that takes a `Fetcher` and returns typed async functions.

```ts
// shared/src/api/auth.ts
export function createAuthApi(fetcher: Fetcher) {
  return {
    login: (email: string, password: string) =>
      fetcher.post<{ token: string; user: AuthUser }>('/auth/login', { email, password }),
    logout: () =>
      fetcher.delete<void>('/auth/sessions/current'),
    me: () =>
      fetcher.get<AuthUser>('/auth/me'),
  };
}

// shared/src/api/volunteers.ts
export function createVolunteersApi(fetcher: Fetcher) {
  return {
    list: (filters?: VolunteerFilters) =>
      fetcher.get<PaginatedResult<Volunteer>>(`/volunteers${buildQuery(filters ?? {})}`),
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

// shared/src/api/dashboard.ts
export function createDashboardApi(fetcher: Fetcher) {
  return {
    getStats: () => fetcher.get<DashboardStats>('/dashboard/stats'),
  };
}

// shared/src/api/events.ts — list, getById, create, update, remove
// shared/src/api/hours.ts — list, getById, create, approve, reject
// shared/src/api/scheduling.ts — getShifts, assignVolunteer, unassignVolunteer
```

### 3.3 Design tokens

```ts
// shared/src/design/tokens.ts
export const colors = {
  primary: {
    50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc',
    400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1',
    800: '#075985', 900: '#0c4a6e',
  },
  success: { 50: '#f0fdf4', 500: '#22c55e', 600: '#16a34a', 700: '#15803d' },
  warning: { 50: '#fffbeb', 500: '#f59e0b', 600: '#d97706', 700: '#b45309' },
  danger:  { 50: '#fef2f2', 500: '#ef4444', 600: '#dc2626', 700: '#b91c1c' },
  neutral: {
    50: '#fafafa', 100: '#f5f5f5', 200: '#e5e5e5', 300: '#d4d4d4',
    400: '#a3a3a3', 500: '#737373', 600: '#525252', 700: '#404040',
    800: '#262626', 900: '#171717',
  },
} as const;

export const spacing   = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, '2xl': 48 } as const;
export const radius    = { sm: 4, md: 8, lg: 12, xl: 16, full: 9999 } as const;
export const fontSize  = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20, '2xl': 24, '3xl': 30 } as const;
export const fontWeight = { normal: '400', medium: '500', semibold: '600', bold: '700' } as const;

export const dark = {
  background: colors.neutral[900],
  surface:    colors.neutral[800],
  border:     colors.neutral[700],
  text:       colors.neutral[50],
  textMuted:  colors.neutral[400],
} as const;
```

**Web:** Tailwind config's hardcoded color scales (success/warning/danger/neutral) are replaced with imports from `@vf/shared/design/tokens` — no visual change, one source of truth.  
**Mobile:** StyleSheet objects reference tokens directly.

---

## 4. Backend Changes

**Scope: minimal — one function in one file.**

`backend/src/middleware.js` `requireAuth` is updated to accept a Bearer token in the `Authorization` header in addition to the existing `vf_token` httpOnly cookie:

```js
function requireAuth(req, res, next) {
  // 1. httpOnly cookie (web)
  let token = req.cookies?.vf_token;

  // 2. Bearer header (mobile)
  if (!token) {
    const auth = req.headers.authorization;
    if (auth?.startsWith('Bearer ')) token = auth.slice(7);
  }

  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  // ... rest unchanged: jwt.verify, attach req.user, next()
}
```

No new endpoints, tables, routes, or login flows. The volunteer portal already uses Bearer auth (`vp_token`) — this brings the admin routes to parity.

### Mobile auth flow
1. `POST /api/auth/login` with `{ email, password }` → returns `{ token, user }`
2. Mobile stores `token` in `SecureStore`
3. All subsequent requests send `Authorization: Bearer <token>`
4. On 401 → `clearAuth()` → navigate to `/login`

---

## 5. Mobile App (Expo)

### 5.1 Expo SDK packages

| Package | Purpose |
|---|---|
| `expo-router` | File-based navigation (same mental model as Next.js Pages Router) |
| `expo-secure-store` | Encrypted token storage (replaces localStorage/sessionStorage) |
| `@tanstack/react-query` | Server state, caching, background refetch |
| `zustand` | Auth token + user state (global, persisted to SecureStore on change) |
| `lucide-react-native` | Icons (same names as `lucide-react` used in web) |
| `expo-notifications` | Push notifications (post-MVP) |
| `expo-local-authentication` | Biometric login (post-MVP) |

### 5.2 Navigation structure

```
mobile/src/app/
├── _layout.tsx              ← root: QueryClientProvider, auth gate
├── index.tsx                ← redirect → /login or /(admin) or /(volunteer)
├── login.tsx                ← shared login screen; routes by role after success
├── (admin)/
│   ├── _layout.tsx          ← bottom tab navigator (4 tabs)
│   ├── dashboard.tsx        ← stats: volunteers, events, pending apps, hours
│   ├── volunteers/
│   │   ├── index.tsx        ← searchable volunteer list (FlatList)
│   │   └── [id].tsx         ← volunteer detail: contact, hours summary, status
│   ├── events/
│   │   ├── index.tsx        ← event list with status filter
│   │   └── [id].tsx         ← event detail with shift list
│   └── hours.tsx            ← hours log, weekly summary, approve/reject
└── (volunteer)/
    ├── _layout.tsx          ← bottom tab navigator (4 tabs)
    ├── dashboard.tsx        ← my upcoming shifts, hours summary
    ├── shifts/
    │   ├── index.tsx        ← available shifts to sign up for
    │   └── [id].tsx         ← shift detail + sign-up/withdraw action
    ├── hours.tsx            ← my logged hours + "Log Hours" FAB
    └── profile.tsx          ← name, contact info, badges
```

### 5.3 Admin tab bar

| Tab | Icon | Screen |
|---|---|---|
| Dashboard | LayoutDashboard | 2×2 stat card grid |
| Volunteers | Users | Searchable list → detail |
| Events | Calendar | List + status filter → shifts |
| Hours | Clock | Weekly grouped log |

### 5.4 Volunteer tab bar

| Tab | Icon | Screen |
|---|---|---|
| My Shifts | Calendar | Upcoming + sign-up |
| Hours | Clock | My hours + log FAB |
| Browse | Search | All open shifts |
| Profile | User | Info + badges |

### 5.5 Auth store (Zustand)

```ts
// mobile/src/store/auth.ts
interface AuthStore {
  token: string | null;
  user: AuthUser | null;
  role: 'admin' | 'volunteer' | null;
  setAuth: (token: string, user: AuthUser) => void;
  clearAuth: () => void;
}
```

On app start: `SecureStore.getItemAsync('vf_token')` hydrates the store. Root layout reads `role` to route to `/(admin)` or `/(volunteer)`.

### 5.6 Mobile fetcher

```ts
// mobile/src/lib/fetcher.ts
import * as SecureStore from 'expo-secure-store';
import type { Fetcher } from '@vf/shared/types/fetcher';

export function createMobileFetcher(baseUrl: string): Fetcher {
  async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await SecureStore.getItemAsync('vf_token');
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (res.status === 401) {
      useAuthStore.getState().clearAuth();
      throw new Error('Unauthorized');
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return (json?.data ?? json) as T;
  }
  return {
    get:    (path)       => req('GET',    path),
    post:   (path, body) => req('POST',   path, body),
    put:    (path, body) => req('PUT',    path, body),
    patch:  (path, body) => req('PATCH',  path, body),
    delete: (path)       => req('DELETE', path),
  };
}

// Singleton used throughout the mobile app
export const mobileFetcher = createMobileFetcher(process.env.EXPO_PUBLIC_API_URL!);
```

### 5.7 React Query hooks pattern

```ts
// mobile/src/hooks/useVolunteers.ts
import { useQuery } from '@tanstack/react-query';
import { createVolunteersApi } from '@vf/shared/api/volunteers';
import { mobileFetcher } from '../lib/fetcher';

export function useVolunteers(filters?: VolunteerFilters) {
  return useQuery({
    queryKey: ['volunteers', filters],
    queryFn: () => createVolunteersApi(mobileFetcher).list(filters),
  });
}
```

### 5.8 Volunteer portal auth on mobile

The volunteer portal uses a separate `vp_token` and login endpoint (`POST /api/portal/login`). On mobile, both admin and volunteer access the same login screen. After credentials are submitted:
1. Try `POST /api/auth/login` (admin/staff)
2. On failure, try `POST /api/portal/login` (volunteer)
3. Store whichever token succeeds as `vf_token` in SecureStore
4. Route to `/(admin)` or `/(volunteer)` based on `user.role`

The `mobileFetcher` uses the stored token for all subsequent requests regardless of which auth path was taken.

---

## 6. Web App Changes

**Scope: minimal — no structural changes, incremental adoption of shared functions.**

| File | Change |
|---|---|
| `frontend/next.config.js` | Add `transpilePackages: ['@vf/shared']` |
| `frontend/package.json` | Add `"@vf/shared": "*"` as dependency |
| `frontend/tsconfig.json` | Add path alias `@vf/shared` → `../shared/src` |
| `frontend/src/lib/api.ts` | Stays unchanged; `buildQuery` export is deprecated in favour of `@vf/shared/utils/query` |
| `frontend/src/pages/dashboard.tsx` | Replace inline `api.get('/dashboard/stats')` with `createDashboardApi(api).getStats()` |
| `frontend/src/pages/volunteers.tsx` | Replace inline calls with `createVolunteersApi(api).*` |
| `frontend/src/pages/events.tsx` | Replace inline calls with `createEventsApi(api).*` |
| `frontend/src/pages/hours.tsx` | Replace inline calls with `createHoursApi(api).*` |
| `frontend/tailwind.config.js` | Import color scales from `@vf/shared/design/tokens` |

All other pages are untouched. The web UI does not change visually.

---

## 7. MVP Feature Matrix

| Feature | Web | Mobile (Admin) | Mobile (Volunteer) |
|---|---|---|---|
| Login / Logout | Exists | New screen | New screen (same) |
| Dashboard stats | Exists | New screen | New screen (my stats) |
| Volunteer list | Exists | New screen | — |
| Volunteer detail | Exists | New screen | — |
| Event list | Exists | New screen | — |
| Event detail + shifts | Exists | New screen | — |
| Shift sign-up | Exists (portal) | — | New screen |
| Hours log | Exists | New screen | New screen |
| Log hours (volunteer) | Exists (portal) | — | New FAB sheet |
| My profile | Exists (portal) | — | New screen |

---

## 8. Post-MVP Gates

The following are explicitly deferred and guarded by feature flags or Expo SDK availability:

- **Push notifications** — `expo-notifications` + backend `web-push` integration
- **Biometric login** — `expo-local-authentication` behind a settings toggle
- **Offline support** — React Query `persistQueryClient` + `expo-sqlite` cache
- **Dark mode (mobile)** — `useColorScheme()` + `dark` tokens from `@vf/shared/design/tokens`
- **Full admin feature parity** — applications, programs, scheduling editor, settings, billing

---

## 9. Implementation Order

1. Set up npm workspaces (root `package.json`)
2. Create `shared/` package skeleton (tsconfig, package.json, index)
3. Extract types into `shared/src/types/`
4. Extract `buildQuery` util; add `format.ts`, `validate.ts`, `dates.ts`
5. Extract constants into `shared/src/constants/`
6. Add design tokens to `shared/src/design/tokens.ts`
7. Implement domain API factories in `shared/src/api/`
8. Update `frontend/next.config.js` and tsconfig to consume `@vf/shared`
9. Update `backend/src/middleware.js` Bearer token support
10. Scaffold Expo app in `mobile/` (app.json, metro.config, tsconfig)
11. Implement auth store (Zustand) + mobile fetcher
12. Wire React Query provider in root layout
13. Build Login screen
14. Build Admin: Dashboard → Volunteers → Events → Hours
15. Build Volunteer: Dashboard → Shifts → Hours → Profile
