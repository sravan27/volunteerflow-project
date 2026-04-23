# VolunteerFlow Community Forum — Design Spec
**Date:** 2026-04-22  
**Status:** Approved  
**Branch:** `feature/community-forum`

---

## Overview

A production-ready Reddit-style community forum built inside VolunteerFlow. Helps nonprofit organizations and volunteers share ideas, ask questions, post resources, and discuss event/volunteer operations. Designed to feel professional, modern, and trustworthy — not a generic gamer forum.

**Goal:** Increase platform retention, create a cross-org knowledge network, and give volunteers and organization members a structured place to collaborate.

---

## Architecture Decisions

| Decision | Choice | Reason |
|---|---|---|
| Router | **Pages Router** (`pages/community/`) | Consistent with all 58+ existing pages |
| API layer | **Express.js REST** (`/api/forum/*`) | Consistent with existing backend pattern |
| Database | **Direct PostgreSQL** via `pg` | Consistent with existing `db.js` pattern |
| Auth | **Existing JWT** in httpOnly cookies | Reuse `requireForumUser` middleware |
| Module structure | **`backend/src/forum/`** subdirectory | Mirrors existing `staff/` module pattern |
| AI moderation | **OpenAI Moderation API + GPT-4o-mini** | Free safety layer + context-aware check |
| Admin access | **Internal staff only** (for now) | Simplest correct approach; expandable later |

---

## Access Model

- **No subscription-tier gating** — all authenticated users of allowed types can access the forum
- **Allowed types:** `volunteer`, `organization_member` (mapped from existing `users.role`)
- Unauthenticated users → redirected to `/auth`
- Wrong role → clear "access not available" message (not a redirect)
- All permission checks enforced **server-side**; client-side only hides UI

### Role Mapping

| `users.role` | Forum `author_type` |
|---|---|
| `volunteer` | `volunteer` |
| `admin` | `organization_member` |
| `staff` | `organization_member` |

### Permission Matrix

| Action | Volunteer | Org Member | Internal Staff |
|---|---|---|---|
| Read communities & posts | ✓ | ✓ | ✓ |
| Create posts & comments | ✓ | ✓ | ✓ |
| Vote | ✓ | ✓ | ✓ |
| Report content | ✓ | ✓ | ✓ |
| Edit own post (within 15 min) | ✓ | ✓ | ✗ |
| Delete own post | ✓ | ✓ | ✗ |
| Moderate (approve/remove/lock) | ✗ | ✗ | ✓ |
| Manage communities | ✗ | ✗ | ✓ |
| View moderation queue | ✗ | ✗ | ✓ |
| View AI moderation results | ✗ | ✗ | ✓ |

---

## Database Schema

All tables added to existing `backend/src/db.js` `initializeDatabase()` function. Idempotent (`CREATE TABLE IF NOT EXISTS`).

### `communities`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
name text NOT NULL,
slug text UNIQUE NOT NULL,
description text,
icon text,                          -- emoji or short text marker
visibility text NOT NULL DEFAULT 'public'
  CHECK (visibility IN ('public', 'private', 'hidden')),
rules text,
is_active boolean NOT NULL DEFAULT true,
post_count integer NOT NULL DEFAULT 0,
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now()
```

### `forum_posts`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
community_id uuid NOT NULL REFERENCES communities(id),
author_user_id uuid NOT NULL REFERENCES users(id),
author_org_id uuid,                  -- org owner's user id, nullable
author_type text NOT NULL CHECK (author_type IN ('volunteer', 'organization_member')),
title text NOT NULL,
body text NOT NULL,
post_type text NOT NULL CHECK (post_type IN ('question','idea','resource','success_story','event_help')),
status text NOT NULL DEFAULT 'published'
  CHECK (status IN ('published','pending_review','removed','locked')),
vote_score integer NOT NULL DEFAULT 0,
comment_count integer NOT NULL DEFAULT 0,
tags text[] NOT NULL DEFAULT '{}',
external_link text,
related_event_id uuid,               -- nullable FK to events if applicable
is_featured boolean NOT NULL DEFAULT false,
moderation_reason text,
automated_moderation_result jsonb,
ai_moderation_result jsonb,
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now()
```

### `forum_comments`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
post_id uuid NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
parent_comment_id uuid REFERENCES forum_comments(id),  -- self-ref for threading
author_user_id uuid NOT NULL REFERENCES users(id),
author_org_id uuid,
author_type text NOT NULL CHECK (author_type IN ('volunteer', 'organization_member')),
body text NOT NULL,
status text NOT NULL DEFAULT 'published'
  CHECK (status IN ('published','pending_review','removed','hidden')),
vote_score integer NOT NULL DEFAULT 0,
moderation_reason text,
automated_moderation_result jsonb,
ai_moderation_result jsonb,
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now()
```

### `forum_votes`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
user_id uuid NOT NULL REFERENCES users(id),
post_id uuid REFERENCES forum_posts(id) ON DELETE CASCADE,
comment_id uuid REFERENCES forum_comments(id) ON DELETE CASCADE,
value integer NOT NULL DEFAULT 1,    -- upvote only (value always 1)
created_at timestamptz NOT NULL DEFAULT now(),
updated_at timestamptz NOT NULL DEFAULT now(),
UNIQUE (user_id, post_id),           -- one vote per user per post
UNIQUE (user_id, comment_id),        -- one vote per user per comment
CHECK (
  (post_id IS NOT NULL AND comment_id IS NULL) OR
  (post_id IS NULL AND comment_id IS NOT NULL)
)
```

### `forum_reports`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
reporter_user_id uuid NOT NULL REFERENCES users(id),
post_id uuid REFERENCES forum_posts(id) ON DELETE CASCADE,
comment_id uuid REFERENCES forum_comments(id) ON DELETE CASCADE,
reason text NOT NULL CHECK (reason IN ('spam','harassment','inappropriate','privacy','harmful','off_topic','other')),
details text,
status text NOT NULL DEFAULT 'open'
  CHECK (status IN ('open','reviewed','dismissed','actioned')),
created_at timestamptz NOT NULL DEFAULT now(),
reviewed_at timestamptz,
reviewed_by uuid,                    -- staff user id
UNIQUE (reporter_user_id, post_id),
UNIQUE (reporter_user_id, comment_id),
CHECK (
  (post_id IS NOT NULL AND comment_id IS NULL) OR
  (post_id IS NULL AND comment_id IS NOT NULL)
)
```

### `forum_moderation_actions`
```sql
id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
moderator_user_id uuid NOT NULL,     -- staff user id
post_id uuid REFERENCES forum_posts(id),
comment_id uuid REFERENCES forum_comments(id),
action text NOT NULL CHECK (action IN ('approve','remove','restore','lock','hide','flag')),
reason text,
source text NOT NULL DEFAULT 'manual'
  CHECK (source IN ('manual','automated','ai')),
created_at timestamptz NOT NULL DEFAULT now()
```

### Schema additions to existing tables
- `org_settings`: add `org_verified boolean NOT NULL DEFAULT false`

### Indexes
```sql
CREATE INDEX IF NOT EXISTS idx_forum_posts_community_status_created
  ON forum_posts(community_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_forum_posts_author
  ON forum_posts(author_user_id);
CREATE INDEX IF NOT EXISTS idx_forum_comments_post_status
  ON forum_comments(post_id, status);
CREATE INDEX IF NOT EXISTS idx_forum_votes_user_post
  ON forum_votes(user_id, post_id);
CREATE INDEX IF NOT EXISTS idx_forum_votes_user_comment
  ON forum_votes(user_id, comment_id);
CREATE INDEX IF NOT EXISTS idx_forum_reports_status
  ON forum_reports(status);
```

### PostgreSQL triggers
- `trg_forum_comment_count` — increments/decrements `forum_posts.comment_count` on comment insert/delete
- `trg_forum_vote_score` — recalculates `vote_score` on vote insert/delete/update (for both posts and comments)

### Seed data (idempotent)
```js
const SEED_COMMUNITIES = [
  { name: 'Fundraising Ideas', slug: 'fundraising-ideas', icon: '💡',
    description: 'Share creative fundraising strategies, campaigns, and lessons learned.' },
  { name: 'Volunteer Management', slug: 'volunteer-management', icon: '👥',
    description: 'Best practices for recruiting, retaining, and coordinating volunteers.' },
  { name: 'Event Help', slug: 'event-help', icon: '📅',
    description: 'Get help planning events, troubleshooting logistics, and sharing run-of-show tips.' },
  { name: 'Nonprofit Growth', slug: 'nonprofit-growth', icon: '🌱',
    description: 'Discuss organizational strategy, grant writing, partnerships, and scaling impact.' },
  { name: 'Resource Library', slug: 'resource-library', icon: '📚',
    description: 'Share templates, guides, checklists, and tools useful for nonprofit operations.' },
  { name: 'General Discussion', slug: 'general-discussion', icon: '💬',
    description: 'Open conversation about volunteering, nonprofit work, and community building.' },
];
```

---

## Backend Architecture

### Module structure
```
backend/src/forum/
├── communities.js        — CRUD communities, seed
├── posts.js              — create, list, get, update, delete posts
├── comments.js           — create, list, threaded replies
├── votes.js              — cast/toggle votes
├── reports.js            — submit & manage reports
├── moderation.js         — moderation actions, queue, admin controls
├── search.js             — search posts across communities
├── middleware.js         — requireForumUser, requireStaffModerator
└── moderationService.js  — AI + rules-based moderation engine
```

Registered in `server.js`:
```js
app.use('/api/forum', require('./forum/communities'));
app.use('/api/forum', require('./forum/posts'));
app.use('/api/forum', require('./forum/comments'));
app.use('/api/forum', require('./forum/votes'));
app.use('/api/forum', require('./forum/reports'));
app.use('/api/forum', require('./forum/moderation'));
app.use('/api/forum', require('./forum/search'));
```

### `middleware.js`

**`requireForumUser`**
- Verifies existing JWT cookie (reuses existing JWT verify logic)
- Confirms `users.role` is `admin`, `staff`, or `volunteer`
- Attaches `req.forumUser = { userId, authorType, orgId, orgName, orgVerified, displayName }`
- Returns 401 if unauthenticated, 403 if role not allowed

**`requireStaffModerator`**
- Verifies staff JWT (reuses existing staff middleware)
- Returns 401/403 if not staff

### API Routes

| Method | Route | Auth | Description |
|---|---|---|---|
| GET | `/api/forum/communities` | forum user | list active communities |
| GET | `/api/forum/communities/:slug` | forum user | community detail + rules |
| POST | `/api/forum/communities` | staff | create community |
| PUT | `/api/forum/communities/:id` | staff | edit community |
| PATCH | `/api/forum/communities/:id/toggle` | staff | toggle is_active |
| GET | `/api/forum/posts` | forum user | paginated feed (`?community=&sort=&page=`) |
| POST | `/api/forum/posts` | forum user | create post (runs moderation) |
| GET | `/api/forum/posts/:id` | forum user | post detail |
| PUT | `/api/forum/posts/:id` | forum user (own, <15min) | edit post |
| DELETE | `/api/forum/posts/:id` | forum user (own) | delete post |
| POST | `/api/forum/comments` | forum user | add comment/reply |
| PUT | `/api/forum/comments/:id` | forum user (own, <15min) | edit comment |
| DELETE | `/api/forum/comments/:id` | forum user (own) | delete comment |
| POST | `/api/forum/votes` | forum user | cast/toggle vote |
| POST | `/api/forum/reports` | forum user | report content |
| GET | `/api/forum/search` | forum user | `?q=&community=&type=&sort=` |
| GET | `/api/forum/admin/queue` | staff | moderation queue |
| POST | `/api/forum/admin/action` | staff | approve/remove/lock/hide |
| GET | `/api/forum/admin/stats` | staff | analytics summary |
| GET | `/api/forum/admin/communities` | staff | all communities incl. inactive |
| POST | `/api/forum/admin/communities` | staff | create community |
| PUT | `/api/forum/admin/communities/:id` | staff | edit community |

### `moderationService.js` — Full Pipeline

```
Input: { content, contentType ('post'|'comment'), communityName, userMeta }

Step 1 — Rules-based (sync, <1ms, always runs)
  ├── Profanity filter (word list regex)
  ├── Excessive URLs (>3 links → flag)
  ├── Repeated characters (aaaa, !!!! → flag)
  ├── All-caps abuse (>70% caps in text >50 chars → flag)
  ├── Spam patterns (buy now, click here, DM me, etc.)
  ├── Solicitation heuristics (crypto, earn money, referral codes)
  └── Duplicate submission (same content hash from same user in <60s → reject)

Step 2 — OpenAI Moderation API (free endpoint, ~100ms)
  Classifies: hate, harassment, violence, sexual, self-harm, illicit, threatening
  → HIGH confidence any category → reject or pending_review

Step 3 — GPT-4o-mini forum context check (~300ms)
  Skipped if: step 1 returns reject, OR step 2 returns HIGH-confidence flag
  System prompt: professional nonprofit platform moderation context
  Checks: spam/scam, doxxing, off-topic, subtle abuse, personal info sharing, dangerous advice
  Returns: { decision, categories[], rationale, severity }

Final decision merge:
  rules=reject          → reject
  openai=high severity  → reject
  openai=medium         → pending_review
  gpt=pending_review    → pending_review
  gpt=allow_but_flag    → allow_but_flag
  all clear             → allow

Fail-safe: OpenAI timeout (3s) → skip steps 2-3 → allow_but_flag + log warning
```

**Content status mapping:**

| Decision | Post status | Public | Admin queue |
|---|---|---|---|
| `allow` | `published` | Yes | No |
| `allow_but_flag` | `published` | Yes | Soft flag |
| `pending_review` | `pending_review` | No | Yes |
| `reject` | Not saved | Never | Logged |

---

## Frontend Architecture

### Pages
```
pages/community/
├── index.tsx                      — community directory
├── [slug]/
│   ├── index.tsx                  — community feed
│   └── post/
│       └── [postId].tsx           — post detail + comments

pages/staff/forum/
├── index.tsx                      — analytics dashboard
├── communities.tsx                — manage communities
└── moderation.tsx                 — moderation queue + reports
```

### Components
```
components/forum/
├── CommunityCard.tsx              — card in directory listing
├── CommunityHeader.tsx            — banner + rules sidebar
├── PostCard.tsx                   — post summary in feed
├── PostDetail.tsx                 — full post body + author block
├── PostForm.tsx                   — create post form
├── CommentThread.tsx              — recursive threaded comments
├── CommentForm.tsx                — add comment/reply
├── VoteButton.tsx                 — upvote toggle, optimistic update
├── AuthorBadge.tsx                — Volunteer/Org Member + verified badge
├── PostTypeBadge.tsx              — Question/Idea/Resource/etc.
├── ModerationStatusBadge.tsx      — pending/removed/locked indicators
├── ReportModal.tsx                — reason selector + details
├── PostingGuidelines.tsx          — rules in create form + sidebar
└── ForumSearch.tsx                — search bar + filter dropdowns
```

### Data fetching
- SWR for all reads (consistent with rest of app)
- `api.ts` fetch wrapper for mutations (handles 401 auto-redirect)
- Optimistic UI on votes (instant update, revert on error)
- Pagination: page-based (`?page=N`, 20 posts per page) — simpler to maintain than infinite scroll

### Feed sorting
- `newest` — `ORDER BY created_at DESC`
- `top` — `ORDER BY vote_score DESC, created_at DESC`
- `trending` — score combining recent votes + recency (Wilson score approximation)

### Comment threading
- Recursive `CommentThread` component, capped at **3 visual indent levels** on mobile
- Deeper threads show "View parent comment" link
- All tap targets ≥ 44px

---

## Staff Admin Integration

### New staff pages
- **`/staff/forum`** — Analytics: cards (total communities, posts, comments, pending, reports, AI flagged), top communities bar chart, recent moderation log, AI flag rate chart
- **`/staff/forum/communities`** — Table of all communities, create/edit inline form, active toggle, `org_verified` toggle
- **`/staff/forum/moderation`** — Four tabs: Pending Review | Flagged | Reports | Action Log

### Staff sidebar
Add "Forum" nav item with pending badge count to existing staff sidebar component.

### `org_verified`
- Boolean column on `org_settings`, default `false`
- Toggled from staff communities page
- Rendered as `BadgeCheck` icon (Lucide) in forum `AuthorBadge` throughout

---

## Identity & Badges

`req.forumUser` resolved once per request in `requireForumUser` middleware:
```js
{
  userId, authorType, orgId, orgName, orgVerified, displayName
}
```

`AuthorBadge` renders:
- **Volunteer** — subtle green pill
- **Organization Member** — subtle blue pill
- **Verified org** — `BadgeCheck` icon, tooltip "Verified Organization"
- **Org name** — shown when `orgName` is present

Author type and org info stored at write time on every post/comment — never recomputed on read.

---

## Posting Guidelines (surfaced in UI)

Displayed in `PostingGuidelines` component shown in post create form and community sidebar:

1. Be respectful — no harassment or personal attacks
2. No hate speech or abusive language
3. No spam, solicitation, or promotional abuse
4. Stay relevant to volunteer/nonprofit/event operations
5. No explicit or inappropriate content
6. Do not share private personal information
7. Do not encourage unsafe, illegal, or harmful actions

---

## Environment Variables

**Backend `.env` — additions:**
```bash
OPENAI_API_KEY=<already exists>        # used for AI moderation
FORUM_MODERATION_ENABLED=true          # set false to disable AI moderation without code changes
```

No new frontend environment variables needed.

---

## Git

All work on branch: `feature/community-forum`

---

## Implementation Order

1. Create `feature/community-forum` branch
2. Add schema to `db.js` (tables, indexes, triggers, seed communities)
3. Add `org_verified` to `org_settings`
4. Build `forum/middleware.js` and `forum/moderationService.js`
5. Build backend route files (communities → posts → comments → votes → reports → moderation → search)
6. Register forum routes in `server.js`
7. Build frontend components (`AuthorBadge`, `PostTypeBadge`, `VoteButton`, `PostCard`, `PostForm`, `CommentThread`, `ReportModal`, `PostingGuidelines`, `CommunityCard`, `CommunityHeader`, `ModerationStatusBadge`, `ForumSearch`)
8. Build frontend pages (`/community`, `/community/[slug]`, `/community/[slug]/post/[postId]`)
9. Build staff pages (`/staff/forum`, `/staff/forum/communities`, `/staff/forum/moderation`)
10. Wire staff sidebar badge
11. Seed sample posts (dev mode)
12. Manual smoke test of main flows

---

## Out of Scope (for now)

- Subscription-tier gating on forum access
- Org-level moderation (org admins moderating own members' content)
- Real-time comment updates (Socket.IO integration deferred)
- Rich text editor for posts (textarea + basic formatting for now — Tiptap available if desired later)
- Email notifications for moderation outcomes
- Community following / subscription feeds
