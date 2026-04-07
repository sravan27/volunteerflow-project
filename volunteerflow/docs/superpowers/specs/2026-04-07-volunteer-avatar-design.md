# Volunteer Avatar Upload — Design Spec

## Goal

Allow volunteers to upload a profile photo from both the mobile app and the web portal. Photos are stored in Supabase Storage and surfaced via short-lived signed URLs, matching the pattern already used for org file attachments.

## Architecture

### Storage

- **Bucket:** `volunteerflow-files` (existing, already configured)
- **Path per volunteer:** `avatars/{orgId}/{volunteerId}` — fixed path so uploading a new photo silently replaces the old one; no separate delete step required.
- **URL strategy:** The backend generates a 1-hour signed URL each time `GET /api/portal/profile` is called. The raw Supabase path (not the URL) is persisted in the database.
- **Fallback:** If `volunteers.avatar` is empty, `avatarUrl` is `null`. Both clients display the existing initials avatar in that case.

### Database

The `volunteers` table already has an `avatar TEXT NOT NULL DEFAULT ''` column. No migration required — it just gets populated.

---

## Backend (`backend/src/index.js`)

### New endpoint: `POST /api/portal/profile/avatar`

- **Auth:** volunteer portal JWT middleware (same as all `/api/portal/*` routes)
- **File handling:** Multer memory storage, single file field `avatar`
- **Validation:**
  - MIME type must be `image/jpeg`, `image/png`, or `image/webp`
  - File size max 5 MB
  - Return `400` with a message on violation
- **Upload:** Supabase Storage `upload` with `upsert: true` to path `avatars/{orgId}/{volunteerId}`
- **DB write:** `UPDATE volunteers SET avatar = $path WHERE id = $id AND org_id = $orgId`
- **Response:** `{ avatarUrl: <1-hour signed URL> }`
- **Errors:** `500` with `{ error: 'Upload failed' }` on Supabase failure

### Modified endpoint: `GET /api/portal/profile`

- After fetching the volunteer row, if `avatar` is non-empty: call `supabase.storage.from(bucket).createSignedUrl(avatar, 3600)` and include `avatarUrl` in the response object.
- If `avatar` is empty or signing fails: include `avatarUrl: null`.
- All other fields unchanged.

---

## Web Portal (`frontend/src/pages/volunteerportal.tsx`)

### ProfileTab changes

- **Avatar display:** Replace the initials `<div>` with a relative-positioned container:
  - Show `<img src={avatarUrl}>` when `avatarUrl` is set; fall back to the initials circle.
  - Overlay a small camera-icon button (bottom-right of the circle) that is always visible.
- **Upload flow:**
  - Camera button triggers a hidden `<input type="file" accept="image/jpeg,image/png,image/webp">`.
  - On `change`, POST the selected file as `multipart/form-data` to `POST /api/portal/profile/avatar`.
  - On success: invalidate / refetch the profile query to pick up the new `avatarUrl`.
  - On error: show an existing-style toast with the server error message.
  - While uploading: show a spinner over the avatar; disable the button.
- **Type update:** Add `avatarUrl?: string | null` to the inline volunteer profile type used in `ProfileTab`.

---

## Mobile (`mobile/src/`)

### `hooks/useProfile.ts`

- Add `avatarUrl?: string | null` to `VolunteerProfile` interface.
- Add `useUploadAvatar` mutation hook:
  - Calls `POST /api/portal/profile/avatar` with a `multipart/form-data` body built from the picked image URI.
  - On success: invalidates `['portal-profile']` query.

### `app/(volunteer)/profile.tsx`

- **Avatar display:** Wrap the avatar `<View>` in a `<TouchableOpacity>` that triggers the upload flow. When `profile.avatarUrl` is set, render `<Image source={{ uri: profile.avatarUrl }}>` instead of the initials text. Keep initials as fallback.
- **Upload flow:**
  - On press: call `expo-image-picker` `launchImageLibraryAsync` with `mediaTypes: Images`, `allowsEditing: true`, `aspect: [1,1]`, `quality: 0.8`.
  - If not cancelled: call `useUploadAvatar.mutateAsync`.
  - While `isPending`: show `<ActivityIndicator>` overlay on the avatar circle.
  - On error: `showToast('Could not upload photo — try again')`.
- **Permissions:** Request `MediaLibrary` permission before launching picker; show `Alert` if denied.

---

## Dependencies

- **Backend:** No new packages — `multer` and `@supabase/supabase-js` are already imported in `index.js`.
- **Mobile:** `expo-image-picker` must be installed (`npx expo install expo-image-picker`). The multipart upload to the avatar endpoint uses the native `fetch` API with `FormData` (not `mobileFetcher`) since the existing fetcher is JSON-only.
- **Web portal:** No new packages — standard file input + existing `fetch`.

---

## Constraints

- Max upload size: 5 MB
- Accepted formats: JPEG, PNG, WebP
- Signed URL TTL: 1 hour (matches existing files pattern)
- No admin-side moderation of volunteer photos in this scope
- No crop/resize on the server — client-side `quality: 0.8` and square crop via expo-image-picker is sufficient
