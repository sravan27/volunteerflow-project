-- =============================================================================
-- VolunteerFlow Staff Schema v2
-- Adds: trial management, lifetime access, system-owner flag, support tickets
-- Safe to run on existing databases (uses IF NOT EXISTS / DO NOTHING).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. System-owner flag on staff_users
--    A staff user with is_system_owner = true bypasses all permission checks.
-- ---------------------------------------------------------------------------
ALTER TABLE staff_users
  ADD COLUMN IF NOT EXISTS is_system_owner BOOLEAN NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- 2. Trial & lifetime-access columns on users (org accounts)
-- ---------------------------------------------------------------------------
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS trial_end_date            TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_extended_count      INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS trial_extended_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_extended_by         TEXT,        -- staff_users.id
  ADD COLUMN IF NOT EXISTS lifetime_access           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lifetime_access_granted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lifetime_access_granted_by TEXT,       -- staff_users.id
  ADD COLUMN IF NOT EXISTS lifetime_access_revoked_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lifetime_access_revoked_by TEXT;       -- staff_users.id

-- ---------------------------------------------------------------------------
-- 3. Support tickets (created by org users, handled by staff)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS support_tickets (
  id           TEXT PRIMARY KEY,
  org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by   TEXT NOT NULL,          -- users.id (org member who opened the ticket)
  subject      TEXT NOT NULL,
  description  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open'
                 CHECK (status IN ('open','pending','in_progress','resolved','closed')),
  priority     TEXT NOT NULL DEFAULT 'normal'
                 CHECK (priority IN ('low','normal','high','urgent')),
  category     TEXT NOT NULL DEFAULT 'general'
                 CHECK (category IN ('general','billing','technical','account','feature_request','other')),
  assigned_to  TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
  tags         TEXT[] NOT NULL DEFAULT '{}',
  resolved_at  TIMESTAMPTZ,
  closed_at    TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_org_id    ON support_tickets(org_id);
CREATE INDEX IF NOT EXISTS idx_tickets_status    ON support_tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned  ON support_tickets(assigned_to);
CREATE INDEX IF NOT EXISTS idx_tickets_created   ON support_tickets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tickets_priority  ON support_tickets(priority);

-- ---------------------------------------------------------------------------
-- 4. Ticket messages (threaded conversation per ticket)
--    is_internal = true  → staff-only note (never shown to org users)
--    is_internal = false → visible to both org users and staff
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ticket_messages (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_id   TEXT NOT NULL,           -- staff_users.id  OR  users.id
  sender_type TEXT NOT NULL CHECK (sender_type IN ('staff','org')),
  sender_name TEXT NOT NULL,
  message     TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_messages_sender ON ticket_messages(sender_id);

-- ---------------------------------------------------------------------------
-- 5. Update staff role permissions to include new permission keys:
--      orgs.manage_trial          – extend / reset trial periods
--      orgs.manage_lifetime       – grant / revoke lifetime access
--      tickets.view               – read all tickets
--      tickets.manage             – change status, priority, reply
--      tickets.assign             – assign tickets to staff members
-- ---------------------------------------------------------------------------

-- Owner: full access including new keys
UPDATE staff_roles
SET permissions = permissions
  || '{"orgs.manage_trial":true,"orgs.manage_lifetime":true,
       "tickets.view":true,"tickets.manage":true,"tickets.assign":true}'::jsonb
WHERE id = 'role_owner' AND is_system = true;

-- Super Admin: same minus lifetime management
UPDATE staff_roles
SET permissions = permissions
  || '{"orgs.manage_trial":true,
       "tickets.view":true,"tickets.manage":true,"tickets.assign":true}'::jsonb
WHERE id = 'role_super_admin' AND is_system = true;

-- Admin: can view and manage tickets, and extend trials
UPDATE staff_roles
SET permissions = permissions
  || '{"orgs.manage_trial":true,
       "tickets.view":true,"tickets.manage":true}'::jsonb
WHERE id = 'role_admin' AND is_system = true;

-- Billing Specialist: trial management
UPDATE staff_roles
SET permissions = permissions
  || '{"orgs.manage_trial":true}'::jsonb
WHERE id = 'role_billing' AND is_system = true;

-- Senior Support: view + manage tickets
UPDATE staff_roles
SET permissions = permissions
  || '{"tickets.view":true,"tickets.manage":true}'::jsonb
WHERE id = 'role_senior_support' AND is_system = true;

-- Support Agent: view + manage tickets
UPDATE staff_roles
SET permissions = permissions
  || '{"tickets.view":true,"tickets.manage":true}'::jsonb
WHERE id = 'role_support_agent' AND is_system = true;

-- Onboarding: view tickets only
UPDATE staff_roles
SET permissions = permissions
  || '{"tickets.view":true}'::jsonb
WHERE id = 'role_onboarding' AND is_system = true;

-- Read Only: view tickets only
UPDATE staff_roles
SET permissions = permissions
  || '{"tickets.view":true}'::jsonb
WHERE id = 'role_read_only' AND is_system = true;

-- Manager: view + manage tickets
UPDATE staff_roles
SET permissions = permissions
  || '{"tickets.view":true,"tickets.manage":true}'::jsonb
WHERE id = 'role_manager' AND is_system = true;
