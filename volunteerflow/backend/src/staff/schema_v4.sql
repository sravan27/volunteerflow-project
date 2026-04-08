-- volunteerflow/backend/src/staff/schema_v4.sql
-- Run once. Safe to re-run (IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS staff_alerts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type        TEXT NOT NULL,
  org_id      TEXT REFERENCES users(id) ON DELETE CASCADE,
  org_name    TEXT,
  message     TEXT NOT NULL,
  metadata    JSONB DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at     TIMESTAMPTZ,
  read_by     TEXT REFERENCES staff_users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_alerts_type       ON staff_alerts(type);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_org_id     ON staff_alerts(org_id);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_created_at ON staff_alerts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_alerts_read_at    ON staff_alerts(read_at);

-- alerts.view: bell + /staff/alerts page (Owner, Super Admin, Admin, Manager)
-- alerts.manage: mark/delete alerts + change retention (Owner, Super Admin, Admin)
UPDATE staff_roles
  SET permissions = permissions || '{"alerts.view": true, "alerts.manage": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');

UPDATE staff_roles
  SET permissions = permissions || '{"alerts.view": true}'::jsonb
  WHERE id = 'role_manager';
