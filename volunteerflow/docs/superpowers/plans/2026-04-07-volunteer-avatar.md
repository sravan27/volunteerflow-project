# Volunteer Avatar Upload — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let volunteers upload a profile photo from the mobile app and the web portal, stored in Supabase Storage and served via signed URLs.

**Architecture:** A new `POST /api/portal/profile/avatar` endpoint accepts a multipart image upload, writes it to Supabase Storage at `avatars/{orgId}/{volunteerId}` (upsert — overwrites on re-upload), and stores the path in `volunteers.avatar`. `GET /api/portal/profile` gains a step that converts that path to a 1-hour signed URL and returns it as `avatarUrl`. Both clients fall back to the initials avatar when `avatarUrl` is null.

**Tech Stack:** Node.js + Multer (memory) + Supabase Storage (backend); React Native + expo-image-picker + FormData (mobile); Next.js + file input + fetch (web portal); PostgreSQL `volunteers.avatar` column (already exists).

---

## File Map

| File | Change |
|---|---|
| `backend/src/index.js` | Add `avatarUpload` Multer instance; add `POST /api/portal/profile/avatar`; update `GET /api/portal/profile` to include `avatarUrl` |
| `mobile/src/hooks/useProfile.ts` | Add `avatarUrl` to `VolunteerProfile`; add `useUploadAvatar` mutation |
| `mobile/src/app/(volunteer)/profile.tsx` | Show photo when available; tap-to-upload with expo-image-picker |
| `frontend/src/pages/volunteerportal.tsx` | Add `avatarUrl` to `VolunteerProfile` interface; update `ProfileTab` avatar section with upload button |

---

## Task 1: Backend — avatar upload endpoint + signed URL in profile

**Files:**
- Modify: `backend/src/index.js` (Multer block ~line 128, GET /api/portal/profile ~line 4901, after PUT /api/portal/profile ~line 4977)

- [ ] **Step 1: Add `avatarUpload` Multer instance after the existing `upload` const (~line 128)**

Find this block in `index.js`:
```javascript
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type not allowed: ${file.mimetype}`));
    }
  },
});
```

Add immediately after it:
```javascript
const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (AVATAR_MIME_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
  },
});
```

- [ ] **Step 2: Update `GET /api/portal/profile` to return `avatarUrl`**

Find the `GET /api/portal/profile` handler. Locate these two lines inside the try block:
```javascript
    const v = rows[0];
    res.json({ success: true, data: {
```

Replace them with:
```javascript
    const v = rows[0];
    let avatarUrl = null;
    if (v.avatar && storageEnabled) {
      const { data: signed } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .createSignedUrl(v.avatar, 3600);
      avatarUrl = signed?.signedUrl ?? null;
    }
    res.json({ success: true, data: {
```

Then add `avatarUrl,` as the last field inside the `data` object (before the closing `}`):
```javascript
      emergencyContactRelationship: v.emergency_contact_relationship || '',
      avatarUrl,
    }});
```

- [ ] **Step 3: Add `POST /api/portal/profile/avatar` endpoint after the PUT endpoint**

Find the end of the `PUT /api/portal/profile` handler (the closing `});`). Add this block immediately after it:

```javascript
app.post('/api/portal/profile/avatar', requireAuth, avatarUpload.single('avatar'), async (req, res) => {
  if (!storageEnabled) return res.status(503).json({ error: 'Storage not configured' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  try {
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Volunteer not found' });
    const volId = rows[0].id;
    const storagePath = `avatars/${req.orgId}/${volId}`;
    const { error: uploadError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: true });
    if (uploadError) throw uploadError;
    await pool.query('UPDATE volunteers SET avatar = $1 WHERE id = $2', [storagePath, volId]);
    const { data: signed, error: signError } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .createSignedUrl(storagePath, 3600);
    if (signError) throw signError;
    res.json({ success: true, data: { avatarUrl: signed.signedUrl } });
  } catch (err) {
    console.error('POST /api/portal/profile/avatar error:', err.message);
    res.status(500).json({ error: 'Upload failed' });
  }
});
```

- [ ] **Step 4: Verify with curl**

Start the backend (`node src/index.js` or however it runs). With a valid volunteer JWT in `$TOKEN` and a test image at `/tmp/test.jpg`:

```bash
# Upload
curl -X POST http://localhost:3001/api/portal/profile/avatar \
  -H "Authorization: Bearer $TOKEN" \
  -F "avatar=@/tmp/test.jpg" | jq .
# Expected: { "success": true, "data": { "avatarUrl": "https://..." } }

# Fetch profile — avatarUrl should now be present
curl http://localhost:3001/api/portal/profile \
  -H "Authorization: Bearer $TOKEN" | jq .data.avatarUrl
# Expected: "https://..." (non-null)
```

- [ ] **Step 5: Commit**

```bash
git add backend/src/index.js
git commit -m "feat: add volunteer avatar upload endpoint and signed URL in profile response"
```

---

## Task 2: Mobile — add `avatarUrl` to type and `useUploadAvatar` hook

**Files:**
- Modify: `mobile/src/hooks/useProfile.ts`

- [ ] **Step 1: Add `avatarUrl` to `VolunteerProfile` and add `useUploadAvatar`**

Replace the entire file with:

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { mobileFetcher } from '@/lib/fetcher';

export interface Availability {
  days: string[];
  times: string[];
}

export interface VolunteerProfile {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  email: string;
  phone: string;
  joinDate: string;
  hoursContributed: number;
  status: string;
  availability?: Availability | null;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  avatarUrl?: string | null;
}

export function useProfile() {
  return useQuery({
    queryKey: ['portal-profile'],
    queryFn: () => mobileFetcher.get<VolunteerProfile>('/portal/profile'),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<VolunteerProfile>) =>
      mobileFetcher.put('/portal/profile', data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-profile'] }),
  });
}

const API_BASE = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001/api').replace(/\/$/, '');

export function useUploadAvatar() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (image: { uri: string; type: string; name: string }) => {
      const token = await SecureStore.getItemAsync('vf_token');
      const formData = new FormData();
      formData.append('avatar', image as unknown as Blob);
      const res = await fetch(`${API_BASE}/portal/profile/avatar`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(json.error ?? `HTTP ${res.status}`);
      }
      const json = await res.json() as { success?: boolean; data?: { avatarUrl: string } };
      return (json.data ?? json) as { avatarUrl: string };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['portal-profile'] }),
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add mobile/src/hooks/useProfile.ts
git commit -m "feat: add avatarUrl to VolunteerProfile type and useUploadAvatar hook"
```

---

## Task 3: Mobile — profile screen photo display and upload

**Files:**
- Modify: `mobile/src/app/(volunteer)/profile.tsx`

- [ ] **Step 1: Install expo-image-picker**

```bash
cd mobile
npx expo install expo-image-picker
```

Expected: package installed, `package.json` updated with `expo-image-picker`.

- [ ] **Step 2: Add imports**

At the top of `profile.tsx`, add to the existing React Native import line:
```typescript
import { ScrollView, View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert, Image } from 'react-native';
```

Add after the existing imports:
```typescript
import * as ImagePicker from 'expo-image-picker';
import { useUploadAvatar } from '@/hooks/useProfile';
```

- [ ] **Step 3: Add `useUploadAvatar` and `handleAvatarPress` inside `ProfileScreen`**

Inside `ProfileScreen`, after the existing `const updateProfile = useUpdateProfile();` line, add:

```typescript
  const uploadAvatar = useUploadAvatar();

  const handleAvatarPress = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission required', 'Please allow access to your photo library to change your profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    const ext = (asset.uri.split('.').pop() ?? 'jpg').toLowerCase();
    const type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
    try {
      await uploadAvatar.mutateAsync({ uri: asset.uri, type, name: `avatar.${ext}` });
      showToast('Profile photo updated');
    } catch {
      showToast('Could not upload photo — try again');
    }
  }, [uploadAvatar, showToast]);
```

- [ ] **Step 4: Replace avatar section in JSX**

Find this block in the JSX:
```tsx
        <View style={[styles.avatar, { backgroundColor: brand.primary['100'] }]}>
          <Text style={[styles.avatarText, { color: brand.primary['700'] }]}>{getInitials(profile.firstName, profile.lastName)}</Text>
        </View>
```

Replace it with:
```tsx
        <TouchableOpacity
          onPress={handleAvatarPress}
          disabled={uploadAvatar.isPending}
          activeOpacity={0.8}
          style={styles.avatarWrap}
        >
          <View style={[styles.avatar, { backgroundColor: brand.primary['100'] }]}>
            {profile.avatarUrl
              ? <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImage} />
              : <Text style={[styles.avatarText, { color: brand.primary['700'] }]}>{getInitials(profile.firstName, profile.lastName)}</Text>
            }
          </View>
          {uploadAvatar.isPending && (
            <View style={styles.avatarOverlay}>
              <ActivityIndicator color="#fff" size="small" />
            </View>
          )}
          <View style={[styles.avatarEditBadge, { backgroundColor: brand.primary['600'] }]}>
            <Text style={styles.avatarEditBadgeText}>✎</Text>
          </View>
        </TouchableOpacity>
```

- [ ] **Step 5: Add new styles to StyleSheet**

Add to the `StyleSheet.create({...})` block:
```typescript
  avatarWrap:      { position: 'relative', marginBottom: 8 },
  avatarImage:     { width: 72, height: 72, borderRadius: 36 },
  avatarOverlay:   { position: 'absolute', top: 0, left: 0, width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center' },
  avatarEditBadge: { position: 'absolute', bottom: 0, right: 0, width: 22, height: 22, borderRadius: 11, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#fff' },
  avatarEditBadgeText: { color: '#fff', fontSize: 11, lineHeight: 13 },
```

Also remove `marginBottom: spacing.sm` from the existing `avatar` style if it's there (it'll be on `avatarWrap` now).

- [ ] **Step 6: Verify manually**

Run the app (`npx expo start`). Log in as a volunteer. Go to Profile tab. Tap the avatar. Select a photo. Confirm the photo appears and the toast shows "Profile photo updated". Kill and reopen the app — the photo should persist (fetched fresh from the API).

- [ ] **Step 7: Commit**

```bash
git add mobile/src/app/(volunteer)/profile.tsx mobile/package.json
git commit -m "feat: volunteer avatar upload in mobile profile screen"
```

---

## Task 4: Web portal — avatar display and upload in ProfileTab

**Files:**
- Modify: `frontend/src/pages/volunteerportal.tsx`

- [ ] **Step 1: Add `avatarUrl` to `VolunteerProfile` interface**

Find the interface at line ~129:
```typescript
interface VolunteerProfile {
  ...
  emergencyContactRelationship?: string;
}
```

Add `avatarUrl` as the last field before the closing `}`:
```typescript
  emergencyContactRelationship?: string;
  avatarUrl?: string | null;
}
```

- [ ] **Step 2: Add `uploadingAvatar` state and `avatarInputRef` to `ProfileTab`**

Inside `ProfileTab` (around line 2929 where other `useState` calls are), add after the existing state declarations:

```typescript
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
```

- [ ] **Step 3: Add `handleAvatarChange` inside `ProfileTab`**

Add this function after the `loadShareToken` function inside `ProfileTab`:

```typescript
  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const token = sessionStorage.getItem(VP_TOKEN_KEY) ?? '';
      const formData = new FormData();
      formData.append('avatar', file);
      const res = await fetch(`${BASE_URL}/portal/profile/avatar`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const json = await res.json().catch(() => ({})) as { error?: string; data?: { avatarUrl: string } };
      if (!res.ok) throw new Error(json.error ?? 'Upload failed');
      const updated = await portalApi.get<VolunteerProfile>('/portal/profile');
      onProfileUpdate(updated);
      showToast('Profile photo updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload photo');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };
```

- [ ] **Step 4: Replace the avatar section in the ProfileTab JSX**

Find this block (~line 3043):
```tsx
        <div className="relative mb-4">
          <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-700 dark:text-primary-300 font-bold text-2xl border-3 border-white dark:border-neutral-800 shadow-sm">
            {getInitials(profile.name)}
          </div>
        </div>
```

Replace it with:
```tsx
        <div className="relative mb-4">
          <div className="w-20 h-20 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-primary-700 dark:text-primary-300 font-bold text-2xl border-3 border-white dark:border-neutral-800 shadow-sm overflow-hidden">
            {profile.avatarUrl
              ? <img src={profile.avatarUrl} alt="Profile" className="w-full h-full object-cover" />
              : getInitials(profile.name)
            }
          </div>
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            disabled={uploadingAvatar}
            className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 shadow flex items-center justify-center hover:bg-neutral-50 dark:hover:bg-neutral-600 disabled:opacity-50 transition-colors"
            title="Change profile photo"
          >
            {uploadingAvatar
              ? <svg className="w-3.5 h-3.5 animate-spin text-neutral-400" viewBox="0 0 24 24" fill="none"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
              : <svg className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>
            }
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={handleAvatarChange}
          />
        </div>
```

- [ ] **Step 5: Verify manually**

Run the web portal (`npm run dev`). Log in as a volunteer. Go to the Profile tab. Click the camera icon on the avatar circle. Select an image (JPEG/PNG/WebP, under 5 MB). Confirm the photo replaces the initials immediately. Reload — photo should persist. Try a file over 5 MB — should show an error toast.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/pages/volunteerportal.tsx
git commit -m "feat: volunteer avatar upload in web portal profile tab"
```
