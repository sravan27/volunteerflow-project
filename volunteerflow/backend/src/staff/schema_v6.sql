-- volunteerflow/backend/src/staff/schema_v6.sql
-- Run once. Safe to re-run (IF NOT EXISTS / IF NOT COLUMN).

-- Acquisition attribution columns on users (org accounts)
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS utm_source   TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium   TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_term     TEXT,
  ADD COLUMN IF NOT EXISTS utm_content  TEXT,
  ADD COLUMN IF NOT EXISTS referrer     TEXT;

-- Health score columns on users
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS health_score      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS health_status     TEXT NOT NULL DEFAULT 'Healthy',
  ADD COLUMN IF NOT EXISTS health_updated_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT chk_users_health_status
    CHECK (health_status IN ('Healthy','Watch','At Risk','Critical'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Analytics events (product usage tracking)
CREATE TABLE IF NOT EXISTS analytics_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_id     TEXT,
  event_type  TEXT NOT NULL,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Composite index covers the most common query: events for org X in time range
CREATE INDEX IF NOT EXISTS idx_analytics_events_org_created  ON analytics_events(org_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type   ON analytics_events(event_type);
CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at   ON analytics_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_events_user_id ON analytics_events(user_id) WHERE user_id IS NOT NULL;
