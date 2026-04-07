# Mobile Volunteer Feature Parity Design

**Date:** 2026-04-06  
**Status:** Approved  
**Scope:** Volunteer-facing mobile app (`volunteerflow/mobile`) — bring to full feature parity with the web volunteer portal (`/volunteerportal`)

---

## Goal

The mobile app currently has 4 tabs (My Shifts, Hours, Browse, Profile) with minimal functionality. The web volunteer portal has 8 feature areas: Home, Events, My Events, Training, Waivers, Surveys, Profile (full edit), and Chat. This spec defines how to bring the mobile app to full parity — same data, same API endpoints, same volunteer experience.

---

## Tab Structure

Replace the current fixed 4-tab bottom bar with a **horizontally scrollable custom tab bar** (React Native `ScrollView` inside a `SafeAreaView`, pinned to the bottom). Active tab shows primary color, inactive shows neutral. Height ~56px.

**9 tabs in order:**

| # | Route file | Tab title | Icon (lucide-react-native) |
|---|-----------|-----------|---------------------------|
| 1 | `dashboard.tsx` | Home | `House` |
| 2 | `events/index.tsx` | Events | `Calendar` |
| 3 | `my-events.tsx` | My Events | `CheckSquare` |
| 4 | `hours.tsx` | Hours | `Clock` |
| 5 | `training.tsx` | Training | `BookOpen` |
| 6 | `waivers.tsx` | Waivers | `FileText` |
| 7 | `surveys.tsx` | Surveys | `ClipboardList` |
| 8 | `chat.tsx` | Chat | `MessageSquare` |
| 9 | `profile.tsx` | Profile | `User` |

Waivers and Surveys show a numeric badge on the tab icon when there are pending items (required unsigned waivers / unanswered surveys).

---

## Screens

### Modified: `dashboard.tsx` (Home)

Currently shows only upcoming shifts. Expands to match the web's `HomeTab`:

- **Greeting** — time-of-day greeting with volunteer's first name
- **Announcements** — pinned/recent announcements, collapsible (`GET /portal/my/announcements`)
- **Upcoming shifts summary** — count of upcoming signups, quick-link to My Events
- **Profile completion card** — progress bar (phone, emergency contact, availability), links to Profile
- **Leaderboard** — top volunteers by hours, with "you" highlighted (`GET /portal/leaderboard`)
- **Org goals** — progress bars for organization hour goals (`GET /portal/goals`)
- **Personal goal** — editable personal hour target (`PUT /portal/profile/personal-goal`)
- **Action cards** — pending waivers count card, incomplete training count card (tap navigates to respective tab)

### New: `my-events.tsx` (My Events)

- **Sub-tabs:** Upcoming | Past (horizontal pill toggle)
- **Upcoming:** grouped by event, shows shift name/time if shift signup; Cancel button per signup; Swap Request button for shift signups (opens bottom sheet with reason field)
- **Past:** read-only list of completed signups
- Cancelling a signup calls `DELETE /portal/signup/:eventId` and invalidates `['portal-my-signups']` and `['portal-events']`
- Swap request calls `POST /portal/swap-requests`

### New: `training.tsx` (Training)

- **Course list:** each card shows title, category, estimated time, due date, progress bar (completed sections / total), color stripe
- **Course viewer** (pushed as stack screen): sections rendered in order — text (scrollable), video (WebView embed), quiz (multiple choice / true-false / short answer), form (text/select/checkbox/date fields)
- Section complete: `POST /portal/training/progress { courseId, sectionId }`
- Course complete: `POST /portal/training/complete { courseId }`
- Overdue courses shown with danger border

### New: `waivers.tsx` (Waivers)

- **Waiver list:** required waivers shown first with "Needs signature" badge; already-signed show date
- **Waiver viewer** (bottom sheet or stack screen): full waiver content in a scrollable view, then signature — drawn on a `Canvas`/`PanResponder` pad OR typed name fallback
- Sign: `POST /portal/waivers/:id/sign { signatureData }`

### New: `surveys.tsx` (Surveys)

- **Survey list:** pending surveys only (completed ones are removed from the list post-submit)
- **Survey responder** (pushed screen): renders each question by type:
  - `rating` — 1–5 star row buttons
  - `yes_no` — Yes / No pill buttons
  - `choice` — single-select list
  - `text` — multiline `TextInput`
- Required questions validated before submit
- Submit: `POST /portal/surveys/:id/respond { answers }`

### New: `chat.tsx` (Chat)

- On mount: `GET /portal/chat/org` to check if chat is enabled and get room ID
- If disabled: empty state "Chat is not available for your organization"
- If enabled: connect socket.io-client with `{ auth: { token } }` using `vf_token` from SecureStore
- **Message list:** `FlatList` inverted, each message shows sender name + avatar initials, body, timestamp
- **Input bar:** `TextInput` + Send button pinned above keyboard (`KeyboardAvoidingView`)
- Socket events: `message` (incoming), emit `message` (outgoing)
- Disconnect on unmount

### Modified: `profile.tsx` (Profile — full edit)

Currently shows name, email, logout only. Expands to match web's `ProfileTab`:

- **Header:** avatar initials circle, name, role, join date, total hours contributed
- **Editable fields:** phone, emergency contact name/phone/relationship
- **Availability:** day-of-week multi-select (Mon–Sun), time-of-day multi-select (Morning/Afternoon/Evening)
- **Badges section:** grid of earned badges with icon, name, issue date
- Save: `PUT /portal/profile`
- Badges: `GET /portal/my/badges`

---

## Data Flow

### API Endpoints

All endpoints are existing — no backend changes needed.

| Screen | Endpoints |
|--------|-----------|
| Home | `GET /portal/my/announcements`, `GET /portal/leaderboard`, `GET /portal/goals`, `PUT /portal/profile/personal-goal` |
| My Events | `GET /portal/my-signups`, `DELETE /portal/signup/:eventId`, `POST /portal/swap-requests` |
| Training | `GET /portal/training`, `POST /portal/training/progress`, `POST /portal/training/complete` |
| Waivers | `GET /portal/waivers`, `POST /portal/waivers/:id/sign` |
| Surveys | `GET /portal/surveys`, `POST /portal/surveys/:id/respond` |
| Chat | `GET /portal/chat/org`, then socket.io |
| Profile | `GET /portal/profile`, `PUT /portal/profile`, `GET /portal/my/badges` |

### React Query Keys

| Data | Query key |
|------|-----------|
| Signups | `['portal-my-signups']` |
| Events | `['portal-events']` |
| Training | `['portal-training']` |
| Waivers | `['portal-waivers']` |
| Surveys | `['portal-surveys']` |
| Announcements | `['portal-announcements']` |
| Leaderboard | `['portal-leaderboard']` |
| Goals | `['portal-goals']` |
| Profile | `['portal-profile']` |
| Badges | `['portal-badges']` |

Cancelling a signup invalidates `['portal-my-signups']` and `['portal-events']`.  
Completing a training section invalidates `['portal-training']`.  
Signing a waiver invalidates `['portal-waivers']`.  
Submitting a survey invalidates `['portal-surveys']`.

### Auth

All `mobileFetcher` calls use `vf_token` from SecureStore (already in place). Chat socket connects with the same token via `{ auth: { token } }`.

---

## Navigation Structure

```
src/app/
  (volunteer)/
    _layout.tsx          ← replace with scrollable custom tab bar
    dashboard.tsx        ← expanded Home (modified)
    events/
      _layout.tsx        ← stack navigator (unchanged)
      index.tsx          ← browse events (unchanged)
      [id].tsx           ← event detail / shift signup (unchanged)
    my-events.tsx        ← NEW
    hours.tsx            ← unchanged
    training.tsx         ← NEW (list view)
    training/
      [id].tsx           ← NEW (course viewer, stack screen)
    waivers.tsx          ← NEW
    surveys.tsx          ← NEW
    surveys/
      [id].tsx           ← NEW (survey responder, stack screen)
    chat.tsx             ← NEW
    profile.tsx          ← expanded (modified)
```

---

## New Hooks

| Hook | Purpose |
|------|---------|
| `useMySignups` | fetch + cache `/portal/my-signups` |
| `useTraining` | fetch + cache `/portal/training` |
| `useWaivers` | fetch + cache `/portal/waivers` |
| `useSurveys` | fetch + cache `/portal/surveys` |
| `useAnnouncements` | fetch + cache `/portal/my/announcements` |
| `useLeaderboard` | fetch + cache `/portal/leaderboard` |
| `useGoals` | fetch + cache `/portal/goals` |
| `useProfile` | fetch + cache `/portal/profile` + `PUT` mutation |
| `useBadges` | fetch + cache `/portal/my/badges` |
| `useOrgChat` | socket.io connection lifecycle for org chat |

---

## Out of Scope

- Admin mobile screens (separate effort)
- Push notifications
- Calendar export / ICS download (mobile share sheet could be added later)
- Public volunteer profiles
- QR check-in (separate camera flow)
