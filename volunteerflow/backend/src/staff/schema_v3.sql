-- volunteerflow/backend/src/staff/schema_v3.sql
-- Run once against the production database. Safe to re-run (IF NOT EXISTS / IF NOT COLUMN).

-- Activity score cache on the users (orgs) table
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS activity_score INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS activity_score_updated_at TIMESTAMPTZ;

-- Managed tag registry (staff create tags here in settings)
CREATE TABLE IF NOT EXISTS org_tags (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE,
  color       TEXT NOT NULL DEFAULT '#f59e0b',
  created_by  TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Org ↔ tag assignments (manual tags applied to orgs)
CREATE TABLE IF NOT EXISTS org_tag_assignments (
  org_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES org_tags(id) ON DELETE CASCADE,
  assigned_by TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_org_id ON org_tag_assignments(org_id);
CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_tag_id ON org_tag_assignments(tag_id);

-- Add crm.view + crm.manage to existing roles
UPDATE staff_roles
  SET permissions = permissions || '{"crm.view": true, "crm.manage": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');

UPDATE staff_roles
  SET permissions = permissions || '{"crm.view": true}'::jsonb
  WHERE id = 'role_manager';
