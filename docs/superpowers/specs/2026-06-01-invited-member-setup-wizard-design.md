# Invited-Member Setup Wizard — Design

**Date:** 2026-06-01
**Status:** Approved (pre-implementation)

## Problem

When an admin invites a team member (`POST /api/team/invite`), the invitee receives an
email linking to `/reset-password?token=…`. They set a password, see a "Password updated"
screen, then must manually sign in. We have no real profile data for them — the invite seeds
`full_name` with the email local-part as a placeholder. We want the invitee to fill in their
profile (name, phone, photo) immediately after setting their password, then land in the app
without a separate manual login.

## Goals

- After an invited member sets their password, collect **full name, phone, and photo** —
  **all three required** — before they reach the app.
- **Auto-sign-in** to the dashboard once the profile is saved (no second login).
- Leave the shared `reset-password` page and all normal forgot-password resets **unchanged**.

## Non-Goals

- No changes to the normal forgot-password reset flow.
- No "Pending setup" badge on the team list (possible later; out of scope here).
- No Supabase storage wiring for the photo (the member is unauthenticated during setup).

## Approach (chosen: dedicated wizard + single endpoint)

A dedicated `/welcome` page and one public, token-scoped `accept-invite` endpoint, rather than
branching the shared `reset-password` page. This isolates the new wizard + auto-login logic
from the security-sensitive normal-reset path and lets the final step be one atomic call.

## Data Model

Add three columns to `users`. Each must appear in **both** the `CREATE TABLE` block (for fresh
databases) **and** a paired `ALTER TABLE … ADD COLUMN IF NOT EXISTS` (for existing databases) —
per the established project pattern (CREATE TABLE IF NOT EXISTS is a no-op on existing tables).

```sql
phone          TEXT    NOT NULL DEFAULT '';    -- team-member phone
avatar         TEXT    NOT NULL DEFAULT '';    -- base64 data URL (data:image/*)
invite_pending BOOLEAN NOT NULL DEFAULT FALSE; -- true between invite and accept
```

Photo is stored as a **base64 data URL** in `users.avatar` (matching the existing
`org_settings.logo_base64` / `issued_badges.volunteer_avatar` precedent), not Supabase storage —
because the invitee is not authenticated during setup. Client resizes to a 256px square before
encoding to keep the row small.

## Backend

### Invite creation change — `routes/team.js` `POST /invite`

- Set `invite_pending = true` on the `INSERT INTO users`.
- Change the setup link from `/reset-password?token=…` to `/welcome?token=…`.
- Reuse the existing one-time `password_reset_token` (sha256 hash stored, raw emailed) and its
  7-day `password_reset_expires` as the setup token. No new token mechanism.

### New endpoint — `routes/auth.js` `POST /api/auth/accept-invite`

Middleware: `writeLimiter`, `validate(schemas.auth.acceptInvite)`.

Request body: `{ token, password, fullName, phone, avatar }`.

Validation (zod `acceptInvite` schema):
- `token`: non-empty string.
- `password`: reuse the shared `password` rule (min 8).
- `fullName`: non-empty, trimmed, reasonable max (e.g. 120).
- `phone`: non-empty, trimmed, reasonable max (e.g. 40).
- `avatar`: string starting with `data:image/`, byte length under ~700 KB → else 400.

Logic:
1. `tokenHash = sha256(token)`.
2. `SELECT id, password_reset_expires FROM users WHERE password_reset_token = $1 AND invite_pending = true LIMIT 1`.
   - Not found → 400 "Invalid or expired invitation link."
   - Expired (`password_reset_expires` null or past) → 400 "This invitation link has expired. Ask your admin to resend it."
3. `password_hash = bcrypt.hash(password, 12)`.
4. `UPDATE users SET password_hash, full_name, phone, avatar, invite_pending = false,
   password_reset_token = NULL, password_reset_expires = NULL, email_verified = true,
   login_attempts = 0, locked_until = NULL WHERE id = $id`.
5. **Auto-login**, mirroring the normal login path exactly:
   - Generate `sid`; `INSERT INTO user_sessions (id, user_id, user_agent, ip_address) …`.
   - `jwt.sign({ sub: user.id, email, fullName, role: user.role, sid, orgId: user.org_id || user.id, locationId: null, locationRestricted: false }, JWT_SECRET, …)`.
   - Set the same httpOnly `vf_token` cookie (same flags/maxAge) as login.
6. Respond `{ success: true, data: { user: { id, email, fullName, orgName, role, onboardingCompleted } } }`.

Reuse any existing session-cookie / token-mint helper used by the login routes rather than
duplicating cookie flags inline, to keep them in lockstep.

## Frontend — new page `pages/welcome.tsx`

Reuses the `reset-password` card styling. Two steps in one page (local `step` state):

- **No token in query** → "Invalid invitation link" state (mirrors reset-password's tokenMissing).
- **Step 1 — Password:** `password` + `confirm`, show/hide toggle, min-8 + match validation. Next.
- **Step 2 — Profile (all required):**
  - Full name (text).
  - Phone (tel).
  - Photo: `<input type="file" accept="image/*">` → draw to a canvas, resize/crop to 256px
    square, export `toDataURL('image/jpeg', 0.85)` → base64; show a circular preview. Required.
  - Submit → `api.post('/auth/accept-invite', { token, password, fullName, phone, avatar })`
    (api client already sends `credentials: 'include'`).
  - On success → `router.push` to the dashboard home route.
  - On error → inline message (expired/invalid token, oversized photo, etc.).

## Security / Correctness

- `accept-invite` only matches rows with `invite_pending = true`; a normal forgot-password token
  (invite_pending false) cannot drive this endpoint → normal resets unaffected.
- Single-use: token nulled on success; `invite_pending` flipped false → link cannot be replayed.
- Same lockout/`email_verified` resets as the reset-password endpoint.
- Avatar size cap prevents oversized-row / payload abuse (body parser limit is 1 MB).

## Testing

Backend:
- accept-invite happy path: sets `password_hash, full_name, phone, avatar`, flips
  `invite_pending=false`, nulls token, issues a `vf_token` cookie + `user_sessions` row.
- expired token → 400.
- missing/empty `fullName` / `phone` / `avatar` → 400.
- oversized avatar → 400.
- non-invite token (invite_pending false) → 400 (cannot accept).
- regression: normal `POST /auth/reset-password` still works and is untouched.

Frontend:
- token missing → invalid-link state.
- step gating: cannot reach step 2 without a valid matching password.
- step 2 required-field validation (name, phone, photo all enforced).
- success → redirect to dashboard.

## Affected Files

- `volunteerflow/backend/src/db.js` — three `users` columns (CREATE + ALTER).
- `volunteerflow/backend/src/routes/team.js` — `invite_pending=true`, `/welcome` link.
- `volunteerflow/backend/src/routes/auth.js` — new `accept-invite` route.
- `volunteerflow/backend/src/middleware/validate.js` — `acceptInvite` schema.
- `volunteerflow/frontend/src/pages/welcome.tsx` — new wizard page.
