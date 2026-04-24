-- schema_v8.sql
-- Forum constraint corrections:
--   1. forum_reports.reason — expand to include all values used by the UI
--   2. forum_posts.post_type — add 'resource' (frontend uses this; schema_v7 had 'link'/'event')
--   3. forum_moderation_actions.action — add 'restore' (UI sends this; DB maps it to 'approve'
--      but the constraint still needs to allow it since we now store it directly)

-- ── 1. forum_reports reason ──────────────────────────────────────────────────

DO $$ BEGIN
  ALTER TABLE forum_reports DROP CONSTRAINT IF EXISTS chk_forum_reports_reason;
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_reports ADD CONSTRAINT chk_forum_reports_reason
    CHECK (reason IN (
      'spam', 'harassment', 'hate_speech', 'misinformation',
      'doxxing', 'off_topic', 'inappropriate', 'other'
    ));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── 2. forum_posts post_type ─────────────────────────────────────────────────
-- Add 'resource'; keep 'link'/'event' so existing rows remain valid.

DO $$ BEGIN
  ALTER TABLE forum_posts DROP CONSTRAINT IF EXISTS chk_forum_posts_post_type;
EXCEPTION WHEN undefined_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE forum_posts ADD CONSTRAINT chk_forum_posts_post_type
    CHECK (post_type IN ('discussion', 'question', 'announcement', 'resource', 'link', 'event'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
