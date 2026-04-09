-- volunteerflow/backend/src/staff/schema_v5.sql
-- Run once. Safe to re-run (idempotent JSONB merge).

-- metrics.view: access to /staff/metrics page (Owner, Super Admin, Admin only)
UPDATE staff_roles
  SET permissions = permissions || '{"metrics.view": true}'::jsonb
  WHERE id IN ('role_owner', 'role_super_admin', 'role_admin');
