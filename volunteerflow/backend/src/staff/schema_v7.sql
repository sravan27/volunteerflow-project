-- volunteerflow/backend/src/staff/schema_v7.sql
-- Community Forum: communities, forum_posts, forum_comments, forum_votes,
--                  forum_reports, forum_moderation_actions
-- Run once against the production database.
-- Safe to re-run: CREATE IF NOT EXISTS, DO $$ EXCEPTION WHEN duplicate_object blocks.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Communities
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS communities (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL,
  slug          TEXT        UNIQUE NOT NULL,
  description   TEXT,
  icon          TEXT,
  -- 'public': visible to all allowed users
  -- 'members_only': visible only to signed-in users with an allowed role
  -- 'unlisted': accessible by direct link only, not listed in directory
  visibility    TEXT        NOT NULL DEFAULT 'public',
  -- mirrors users.role values; controls who may read/post in this community
  allowed_roles TEXT[]      NOT NULL DEFAULT ARRAY['admin','volunteer','member','employee','leader'],
  -- ordered list of community rules shown to members before posting
  rules         TEXT[]      NOT NULL DEFAULT '{}',
  is_active     BOOLEAN     NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE communities ADD CONSTRAINT chk_communities_visibility
    CHECK (visibility IN ('public', 'members_only', 'unlisted'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_communities_is_active ON communities(is_active);

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Forum Posts
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS forum_posts (
  id                          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id                UUID        NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
  -- author_user_id: references the users table (org owner OR team member row)
  author_user_id              TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- author_org_id: the owner row of the author's organisation; NULL for volunteers
  --   who have no org affiliation in the platform
  author_org_id               TEXT        REFERENCES users(id) ON DELETE SET NULL,
  -- 'volunteer' | 'organization_member'
  author_type                 TEXT        NOT NULL,
  title                       TEXT        NOT NULL,
  body                        TEXT        NOT NULL,
  post_type                   TEXT        NOT NULL DEFAULT 'discussion',
  -- New content defaults to pending_review so AI moderation can run before publish.
  -- The backend sets this to 'active' after moderation passes.
  status                      TEXT        NOT NULL DEFAULT 'pending_review',
  -- Denormalised; maintained by trg_forum_votes_vote_score trigger
  vote_score                  INTEGER     NOT NULL DEFAULT 0,
  -- Denormalised (non-removed comments only); maintained by trg_forum_comments_count trigger
  comment_count               INTEGER     NOT NULL DEFAULT 0,
  tags                        TEXT[]      NOT NULL DEFAULT '{}',
  external_link               TEXT,
  related_event_id            TEXT        REFERENCES events(id) ON DELETE SET NULL,
  moderation_reason           TEXT,
  -- Populated by the rules-based moderation layer before publish
  automated_moderation_result JSONB,
  -- Populated by the AI moderation layer before publish
  ai_moderation_result        JSONB,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE forum_posts ADD CONSTRAINT chk_forum_posts_author_type
    CHECK (author_type IN ('volunteer', 'organization_member'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_posts ADD CONSTRAINT chk_forum_posts_post_type
    CHECK (post_type IN ('discussion', 'question', 'announcement', 'link', 'event'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_posts ADD CONSTRAINT chk_forum_posts_status
    CHECK (status IN ('active', 'pending_review', 'removed', 'locked'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_forum_posts_community_id     ON forum_posts(community_id);
CREATE INDEX IF NOT EXISTS idx_forum_posts_author_user_id   ON forum_posts(author_user_id);
CREATE INDEX IF NOT EXISTS idx_forum_posts_status           ON forum_posts(status);
CREATE INDEX IF NOT EXISTS idx_forum_posts_created_at       ON forum_posts(created_at DESC);
-- Covers the primary feed query: community + active posts ordered by recency
CREATE INDEX IF NOT EXISTS idx_forum_posts_community_status ON forum_posts(community_id, status, created_at DESC);
-- Covers tag-based filtering
CREATE INDEX IF NOT EXISTS idx_forum_posts_tags             ON forum_posts USING GIN (tags);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Forum Comments
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS forum_comments (
  id                          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id                     UUID        NOT NULL REFERENCES forum_posts(id) ON DELETE CASCADE,
  -- NULL = top-level comment; non-NULL = reply
  parent_comment_id           UUID        REFERENCES forum_comments(id) ON DELETE CASCADE,
  author_user_id              TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_org_id               TEXT        REFERENCES users(id) ON DELETE SET NULL,
  author_type                 TEXT        NOT NULL,
  body                        TEXT        NOT NULL,
  status                      TEXT        NOT NULL DEFAULT 'pending_review',
  vote_score                  INTEGER     NOT NULL DEFAULT 0,
  moderation_reason           TEXT,
  automated_moderation_result JSONB,
  ai_moderation_result        JSONB,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE forum_comments ADD CONSTRAINT chk_forum_comments_author_type
    CHECK (author_type IN ('volunteer', 'organization_member'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_comments ADD CONSTRAINT chk_forum_comments_status
    CHECK (status IN ('active', 'pending_review', 'removed'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_forum_comments_post_id           ON forum_comments(post_id);
CREATE INDEX IF NOT EXISTS idx_forum_comments_author_user_id    ON forum_comments(author_user_id);
CREATE INDEX IF NOT EXISTS idx_forum_comments_parent_comment_id ON forum_comments(parent_comment_id) WHERE parent_comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_comments_status            ON forum_comments(status);
-- Covers fetching a post's comment thread in chronological order
CREATE INDEX IF NOT EXISTS idx_forum_comments_post_created      ON forum_comments(post_id, created_at ASC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Forum Votes
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS forum_votes (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Exactly one of post_id / comment_id must be non-NULL (enforced by check constraint below)
  post_id    UUID        REFERENCES forum_posts(id)    ON DELETE CASCADE,
  comment_id UUID        REFERENCES forum_comments(id) ON DELETE CASCADE,
  -- 1 = upvote, -1 = downvote
  value      SMALLINT    NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE forum_votes ADD CONSTRAINT chk_forum_votes_one_target
    CHECK (
      (post_id IS NOT NULL AND comment_id IS NULL) OR
      (post_id IS NULL     AND comment_id IS NOT NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_votes ADD CONSTRAINT chk_forum_votes_value
    CHECK (value IN (1, -1));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- One vote per user per post (partial unique index — only rows where post_id IS NOT NULL)
CREATE UNIQUE INDEX IF NOT EXISTS uidx_forum_votes_user_post
  ON forum_votes(user_id, post_id)
  WHERE post_id IS NOT NULL;

-- One vote per user per comment
CREATE UNIQUE INDEX IF NOT EXISTS uidx_forum_votes_user_comment
  ON forum_votes(user_id, comment_id)
  WHERE comment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_forum_votes_post_id    ON forum_votes(post_id)    WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_votes_comment_id ON forum_votes(comment_id) WHERE comment_id IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Forum Reports
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS forum_reports (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id          UUID        REFERENCES forum_posts(id)    ON DELETE CASCADE,
  comment_id       UUID        REFERENCES forum_comments(id) ON DELETE CASCADE,
  reason           TEXT        NOT NULL,
  details          TEXT,
  status           TEXT        NOT NULL DEFAULT 'pending',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at      TIMESTAMPTZ,
  -- Reviewed by a staff user (moderation is staff-only)
  reviewed_by      TEXT        REFERENCES staff_users(id) ON DELETE SET NULL
);

DO $$ BEGIN
  ALTER TABLE forum_reports ADD CONSTRAINT chk_forum_reports_one_target
    CHECK (
      (post_id IS NOT NULL AND comment_id IS NULL) OR
      (post_id IS NULL     AND comment_id IS NOT NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_reports ADD CONSTRAINT chk_forum_reports_reason
    CHECK (reason IN ('spam', 'harassment', 'misinformation', 'inappropriate', 'other'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_reports ADD CONSTRAINT chk_forum_reports_status
    CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_forum_reports_status     ON forum_reports(status);
CREATE INDEX IF NOT EXISTS idx_forum_reports_reporter   ON forum_reports(reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_forum_reports_post_id    ON forum_reports(post_id)    WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_reports_comment_id ON forum_reports(comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_reports_created_at ON forum_reports(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Forum Moderation Actions
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS forum_moderation_actions (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  -- NULL when source = 'automated' or 'ai' (no human actor)
  moderator_user_id TEXT        REFERENCES staff_users(id) ON DELETE SET NULL,
  post_id           UUID        REFERENCES forum_posts(id)    ON DELETE CASCADE,
  comment_id        UUID        REFERENCES forum_comments(id) ON DELETE CASCADE,
  action            TEXT        NOT NULL,
  reason            TEXT,
  source            TEXT        NOT NULL DEFAULT 'manual',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$ BEGIN
  ALTER TABLE forum_moderation_actions ADD CONSTRAINT chk_forum_modaction_one_target
    CHECK (
      (post_id IS NOT NULL AND comment_id IS NULL) OR
      (post_id IS NULL     AND comment_id IS NOT NULL)
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_moderation_actions ADD CONSTRAINT chk_forum_modaction_action
    CHECK (action IN ('approve', 'remove', 'lock', 'unlock', 'warn', 'pending_review'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_moderation_actions ADD CONSTRAINT chk_forum_modaction_source
    CHECK (source IN ('manual', 'automated', 'ai'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_forum_modaction_post_id    ON forum_moderation_actions(post_id)    WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_modaction_comment_id ON forum_moderation_actions(comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_modaction_moderator  ON forum_moderation_actions(moderator_user_id) WHERE moderator_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_forum_modaction_source     ON forum_moderation_actions(source);
CREATE INDEX IF NOT EXISTS idx_forum_modaction_created_at ON forum_moderation_actions(created_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Trigger: vote_score denormalisation on forum_votes changes
--    Recalculates SUM(value) on the parent post or comment after every
--    insert / update / delete, avoiding race conditions from app-layer arithmetic.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION forum_recalc_vote_score() RETURNS TRIGGER AS $$
DECLARE
  ref_post_id    UUID;
  ref_comment_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    ref_post_id    := OLD.post_id;
    ref_comment_id := OLD.comment_id;
  ELSE
    ref_post_id    := NEW.post_id;
    ref_comment_id := NEW.comment_id;
  END IF;

  IF ref_post_id IS NOT NULL THEN
    UPDATE forum_posts
      SET vote_score = COALESCE(
        (SELECT SUM(value) FROM forum_votes WHERE post_id = ref_post_id), 0
      )
      WHERE id = ref_post_id;
  ELSIF ref_comment_id IS NOT NULL THEN
    UPDATE forum_comments
      SET vote_score = COALESCE(
        (SELECT SUM(value) FROM forum_votes WHERE comment_id = ref_comment_id), 0
      )
      WHERE id = ref_comment_id;
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_forum_votes_vote_score ON forum_votes;
CREATE TRIGGER trg_forum_votes_vote_score
  AFTER INSERT OR UPDATE OR DELETE ON forum_votes
  FOR EACH ROW EXECUTE FUNCTION forum_recalc_vote_score();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Trigger: comment_count denormalisation on forum_comments changes
--    Counts only non-removed comments so the display count stays accurate
--    as moderation approves or removes content.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION forum_recalc_comment_count() RETURNS TRIGGER AS $$
DECLARE
  target_post_id UUID;
BEGIN
  target_post_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.post_id ELSE NEW.post_id END;

  UPDATE forum_posts
    SET comment_count = (
      SELECT COUNT(*) FROM forum_comments
      WHERE post_id = target_post_id AND status != 'removed'
    )
    WHERE id = target_post_id;

  IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_forum_comments_count ON forum_comments;
CREATE TRIGGER trg_forum_comments_count
  -- Fire on status changes too so removing/restoring a comment updates the count
  AFTER INSERT OR UPDATE OF status OR DELETE ON forum_comments
  FOR EACH ROW EXECUTE FUNCTION forum_recalc_comment_count();

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Staff permission grants
--    Extend existing role permission sets to cover forum moderation.
--    Safe to re-run (JSONB merge is idempotent).
-- ─────────────────────────────────────────────────────────────────────────────

-- Owner / Super Admin / Admin: full moderation + report review
UPDATE staff_roles
  SET permissions = permissions || '{"forum.moderate": true, "forum.view_reports": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');

-- Manager / Senior Support: report visibility only (no moderation actions)
UPDATE staff_roles
  SET permissions = permissions || '{"forum.view_reports": true}'::jsonb
  WHERE id IN ('role_manager', 'role_senior_support');
