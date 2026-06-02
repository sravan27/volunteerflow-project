/**
 * PostgreSQL connection pool and schema initialisation.
 *
 * Call initializeDatabase() once at server startup. All routes import `pool` directly.
 */
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 3_000,
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected client error:', err.message);
});

// ── Schema ────────────────────────────────────────────────────────────────────

const SCHEMA_SQL = `
  -- ── Users (one row = one organisation owner or team member) ──────────────────
  CREATE TABLE IF NOT EXISTS users (
    id                     TEXT        PRIMARY KEY,
    org_id                 TEXT        NOT NULL DEFAULT '',   -- owner: same as id; team member: owner's id
    email                  TEXT        UNIQUE NOT NULL,
    password_hash          TEXT        NOT NULL,
    full_name              TEXT        NOT NULL DEFAULT '',
    org_name               TEXT        NOT NULL DEFAULT '',
    role                   TEXT        NOT NULL DEFAULT 'admin',
    plan                   TEXT        NOT NULL DEFAULT 'launch',
    billing_cycle          TEXT        NOT NULL DEFAULT 'monthly',
    plan_updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    two_factor_enabled     BOOLEAN     NOT NULL DEFAULT FALSE,
    two_factor_secret      TEXT,
    session_timeout        TEXT        NOT NULL DEFAULT '8',
    status                 TEXT        NOT NULL DEFAULT 'active',
    contact_name           TEXT        NOT NULL DEFAULT '',
    contact_email          TEXT        NOT NULL DEFAULT '',
    referral_source        TEXT        NOT NULL DEFAULT '',
    custom_price_cents     INTEGER,
    last_login             TIMESTAMPTZ,
    stripe_customer_id     TEXT,
    stripe_subscription_id TEXT,
    paypal_subscription_id TEXT,
    billing_provider       TEXT,
    subscription_status    TEXT,
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- ── Organisation settings (one row per org, id = users.id of owner) ──────────
  CREATE TABLE IF NOT EXISTS org_settings (
    id                   TEXT     PRIMARY KEY,
    email_from_name      TEXT     NOT NULL DEFAULT '',
    email_from_address   TEXT     NOT NULL DEFAULT '',
    sms_from_name        TEXT     NOT NULL DEFAULT '',
    org_name             TEXT     NOT NULL DEFAULT '',
    website              TEXT     NOT NULL DEFAULT '',
    org_email            TEXT     NOT NULL DEFAULT '',
    phone                TEXT     NOT NULL DEFAULT '',
    address              TEXT     NOT NULL DEFAULT '',
    timezone             TEXT     NOT NULL DEFAULT 'America/New_York',
    language             TEXT     NOT NULL DEFAULT 'English (US)',
    description          TEXT     NOT NULL DEFAULT '',
    tax_id               TEXT     NOT NULL DEFAULT '',
    logo_url             TEXT     NOT NULL DEFAULT '',
    logo_base64          TEXT     NOT NULL DEFAULT '',
    notif_prefs          JSONB    NOT NULL DEFAULT '{}',
    portal_name          TEXT     NOT NULL DEFAULT '',
    portal_subdomain     TEXT     NOT NULL DEFAULT '',
    brand_primary        TEXT     NOT NULL DEFAULT '#10b981',
    brand_accent         TEXT     NOT NULL DEFAULT '#0d9488',
    welcome_heading      TEXT     NOT NULL DEFAULT '',
    welcome_subtext      TEXT     NOT NULL DEFAULT '',
    footer_text          TEXT     NOT NULL DEFAULT '',
    show_powered_by      BOOLEAN  NOT NULL DEFAULT TRUE,
    checkr_api_key       TEXT     NOT NULL DEFAULT '',
    checkr_package       TEXT     NOT NULL DEFAULT 'tasker_standard',
    retention_volunteers TEXT     NOT NULL DEFAULT '12',
    retention_events     TEXT     NOT NULL DEFAULT '36',
    retention_applications TEXT   NOT NULL DEFAULT '24',
    volunteer_form_id       TEXT,
    public_profiles_enabled BOOLEAN  NOT NULL DEFAULT FALSE,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- ── Locations (branches/sites within an org) ─────────────────────────────────
  CREATE TABLE IF NOT EXISTS locations (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    name        TEXT        NOT NULL,
    address     TEXT        NOT NULL DEFAULT '',
    color       TEXT        NOT NULL DEFAULT '#6366f1',
    description TEXT        NOT NULL DEFAULT '',
    active      BOOLEAN     NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_locations_org ON locations(org_id);

  -- ── Org roles (system-wide; shared across all orgs) ───────────────────────────
  CREATE TABLE IF NOT EXISTS org_roles (
    id          TEXT    PRIMARY KEY,
    name        TEXT    NOT NULL,
    description TEXT    NOT NULL DEFAULT '',
    color       TEXT    NOT NULL DEFAULT 'bg-gray-500',
    permissions JSONB   NOT NULL DEFAULT '{}',
    is_system   BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order  INTEGER NOT NULL DEFAULT 0
  );

  -- ── User sessions ─────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS user_sessions (
    id         TEXT        PRIMARY KEY,
    user_id    TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_agent TEXT        NOT NULL DEFAULT '',
    ip_address TEXT        NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- ── Invoices ──────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS invoices (
    id           TEXT        PRIMARY KEY,
    user_id      TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider     TEXT        NOT NULL DEFAULT 'stripe',
    amount_cents INTEGER     NOT NULL DEFAULT 0,
    currency     TEXT        NOT NULL DEFAULT 'usd',
    status       TEXT        NOT NULL DEFAULT 'paid',
    description  TEXT        NOT NULL DEFAULT '',
    invoice_url  TEXT        NOT NULL DEFAULT '',
    invoice_pdf  TEXT        NOT NULL DEFAULT '',
    period_start TIMESTAMPTZ,
    period_end   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_invoices_user_id ON invoices(user_id);

  -- ── Portal designer settings (one row per portal type per org) ────────────────
  CREATE TABLE IF NOT EXISTS portal_settings (
    id          TEXT    PRIMARY KEY,                          -- org_id + ':' + portal_type
    org_id      TEXT    NOT NULL DEFAULT 'admin-1',
    portal_type TEXT    NOT NULL DEFAULT 'volunteer',        -- 'volunteer' | 'member' | 'employee'
    theme_id    TEXT    NOT NULL DEFAULT 'default',
    custom_html TEXT    NOT NULL DEFAULT '',
    use_custom  BOOLEAN NOT NULL DEFAULT false,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_portal_settings_org ON portal_settings(org_id);

  ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS show_volunteer_count BOOLEAN NOT NULL DEFAULT TRUE;
  ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS welcome_message TEXT NOT NULL DEFAULT '';

  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS checkr_api_key TEXT NOT NULL DEFAULT '';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS checkr_package TEXT NOT NULL DEFAULT 'tasker_standard';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS show_powered_by BOOLEAN NOT NULL DEFAULT TRUE;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS retention_volunteers TEXT NOT NULL DEFAULT '12';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS retention_events TEXT NOT NULL DEFAULT '36';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS retention_applications TEXT NOT NULL DEFAULT '24';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS volunteer_form_id TEXT;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS skills_matching_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS onboarding_workflow_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS reference_checks_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS orientation_tracking_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS square_access_token TEXT; -- stored encrypted via encryptField(); never write plaintext
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS square_location_id TEXT;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS square_location_name TEXT;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS square_merchant_id TEXT;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS square_terminal_device_id TEXT; -- Square Terminal device for card-present payments
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS kiosk_signup_mode TEXT NOT NULL DEFAULT 'apply';

  ALTER TABLE application_templates ADD COLUMN IF NOT EXISTS notify_emails JSONB NOT NULL DEFAULT '[]';

  -- ── Orientation / induction sessions (org-defined templates) ─────────────
  CREATE TABLE IF NOT EXISTS orientation_sessions (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    title       TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    is_required BOOLEAN     NOT NULL DEFAULT TRUE,
    sort_order  INTEGER     NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_orientation_sessions_org ON orientation_sessions(org_id);

  -- ── Per-volunteer orientation attendance records ───────────────────────────
  CREATE TABLE IF NOT EXISTS volunteer_orientation_records (
    id            TEXT        PRIMARY KEY,
    org_id        TEXT        NOT NULL,
    volunteer_id  TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    session_id    TEXT,
    title         TEXT        NOT NULL,
    attended_date DATE        NOT NULL,
    notes         TEXT        NOT NULL DEFAULT '',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_orientation_records_vol ON volunteer_orientation_records(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_orientation_records_org ON volunteer_orientation_records(org_id);

  -- ── Volunteer references (for reference check collection) ─────────────────
  CREATE TABLE IF NOT EXISTS volunteer_references (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL,
    volunteer_id TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    name         TEXT        NOT NULL,
    relationship TEXT        NOT NULL DEFAULT '',
    email        TEXT        NOT NULL DEFAULT '',
    phone        TEXT        NOT NULL DEFAULT '',
    status       TEXT        NOT NULL DEFAULT 'pending',
    notes        TEXT        NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    contacted_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_vol_refs_volunteer ON volunteer_references(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_vol_refs_org ON volunteer_references(org_id);

  -- ── Onboarding task templates (org-level, configurable in Settings) ──────────
  CREATE TABLE IF NOT EXISTS onboarding_task_templates (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    title       TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    required    BOOLEAN     NOT NULL DEFAULT TRUE,
    sort_order  INTEGER     NOT NULL DEFAULT 0,
    enabled     BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_onboarding_tmpl_org ON onboarding_task_templates(org_id);

  -- ── Per-volunteer onboarding tasks (seeded from template, lazily) ────────────
  CREATE TABLE IF NOT EXISTS volunteer_onboarding_tasks (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL,
    volunteer_id TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    template_id  TEXT,
    title        TEXT        NOT NULL,
    required     BOOLEAN     NOT NULL DEFAULT TRUE,
    completed    BOOLEAN     NOT NULL DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    completed_by TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_vol_onboarding_vol ON volunteer_onboarding_tasks(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_vol_onboarding_org ON volunteer_onboarding_tasks(org_id);

  -- ── Volunteers ────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS volunteers (
    id                TEXT        PRIMARY KEY,
    org_id            TEXT        NOT NULL DEFAULT 'admin-1',
    first_name        TEXT        NOT NULL,
    last_name         TEXT        NOT NULL,
    email             TEXT        NOT NULL,
    phone             TEXT        NOT NULL DEFAULT '',
    location          TEXT        NOT NULL DEFAULT '',
    join_date         TEXT        NOT NULL DEFAULT '',
    avatar            TEXT        NOT NULL DEFAULT '',
    skills            JSONB       NOT NULL DEFAULT '[]',
    hours_contributed INTEGER     NOT NULL DEFAULT 0,
    status            TEXT        NOT NULL DEFAULT 'PENDING',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_volunteers_org_id ON volunteers(org_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteers_email_org ON volunteers(email, org_id);
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS password_hash          TEXT;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS portal_invite_token    TEXT;
  CREATE INDEX IF NOT EXISTS idx_volunteers_portal_invite_token ON volunteers(portal_invite_token) WHERE portal_invite_token IS NOT NULL;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS portal_invite_expires  TIMESTAMPTZ;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS login_attempts         INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS locked_until           TIMESTAMPTZ;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]';
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS checkr_candidate_id TEXT;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS checkr_report_id TEXT;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS checkr_status TEXT;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS checkr_report_url TEXT;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS background_checked_at TIMESTAMPTZ;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS share_token TEXT UNIQUE DEFAULT NULL;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT NOT NULL DEFAULT '';
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT NOT NULL DEFAULT '';
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS emergency_contact_relationship TEXT NOT NULL DEFAULT '';

  -- ── Events ────────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS events (
    id                    TEXT PRIMARY KEY,
    org_id                TEXT NOT NULL DEFAULT 'admin-1',
    title                 TEXT NOT NULL,
    description           TEXT NOT NULL DEFAULT '',
    category              TEXT NOT NULL,
    location              TEXT NOT NULL DEFAULT '',
    address               TEXT NOT NULL DEFAULT '',
    start_date            TEXT,
    end_date              TEXT,
    spots_available       INTEGER NOT NULL DEFAULT 10,
    max_volunteers        INTEGER NOT NULL DEFAULT 10,
    status                TEXT NOT NULL DEFAULT 'DRAFT',
    visibility            TEXT NOT NULL DEFAULT 'PUBLIC',
    tags                  JSONB NOT NULL DEFAULT '[]',
    cover_image           TEXT NOT NULL DEFAULT '',
    images                JSONB NOT NULL DEFAULT '[]',
    contact_name          TEXT NOT NULL DEFAULT '',
    contact_email         TEXT NOT NULL DEFAULT '',
    contact_phone         TEXT NOT NULL DEFAULT '',
    notes                 TEXT NOT NULL DEFAULT '',
    registration_deadline TEXT NOT NULL DEFAULT '',
    shifts                JSONB NOT NULL DEFAULT '[]',
    eligibility           JSONB NOT NULL DEFAULT '{}',
    created_at            TEXT NOT NULL,
    updated_at            TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_events_org_id ON events(org_id);
  ALTER TABLE events ADD COLUMN IF NOT EXISTS need_lead BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE events ADD COLUMN IF NOT EXISTS lead_tag TEXT NOT NULL DEFAULT '';
  ALTER TABLE events ADD COLUMN IF NOT EXISTS recurrence_type TEXT DEFAULT NULL;
  ALTER TABLE events ADD COLUMN IF NOT EXISTS recurrence_interval INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE events ADD COLUMN IF NOT EXISTS recurrence_days JSONB NOT NULL DEFAULT '[]';
  ALTER TABLE events ADD COLUMN IF NOT EXISTS recurrence_end_date TEXT DEFAULT NULL;
  ALTER TABLE events ADD COLUMN IF NOT EXISTS recurrence_series_id TEXT DEFAULT NULL;

  -- ── Applications (volunteer ↔ event) ─────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS applications (
    id            TEXT        PRIMARY KEY,
    org_id        TEXT        NOT NULL DEFAULT 'admin-1',
    volunteer_id  TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    event_id      TEXT        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    message       TEXT        NOT NULL DEFAULT '',
    status        TEXT        NOT NULL DEFAULT 'PENDING',
    vetting_stage TEXT        NOT NULL DEFAULT 'applied',
    rating        INTEGER,
    flagged       BOOLEAN     NOT NULL DEFAULT false,
    notes         JSONB       NOT NULL DEFAULT '[]',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_applications_org_id ON applications(org_id);

  -- ── Volunteer hours log ───────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS volunteer_hours_log (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL DEFAULT 'admin-1',
    volunteer_id TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
    event_id     TEXT        REFERENCES events(id) ON DELETE SET NULL,
    date         DATE        NOT NULL,
    hours_logged DECIMAL(6,2) NOT NULL,
    check_in     TEXT        NOT NULL DEFAULT '',
    check_out    TEXT        NOT NULL DEFAULT '',
    status       TEXT        NOT NULL DEFAULT 'confirmed',
    notes        TEXT        NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_hours_log_org_id ON volunteer_hours_log(org_id);
  CREATE INDEX IF NOT EXISTS idx_hours_log_volunteer ON volunteer_hours_log(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_hours_log_date ON volunteer_hours_log(date);

  -- ── File storage ──────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS folders (
    id         TEXT        PRIMARY KEY,
    org_id     TEXT        NOT NULL DEFAULT 'admin-1',
    name       TEXT        NOT NULL,
    color      TEXT        NOT NULL DEFAULT '#6366f1',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_folders_org_id ON folders(org_id);

  CREATE TABLE IF NOT EXISTS files (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL DEFAULT 'admin-1',
    name         TEXT        NOT NULL,
    type         TEXT        NOT NULL DEFAULT 'other',
    size         TEXT        NOT NULL DEFAULT '',
    folder_id    TEXT        REFERENCES folders(id) ON DELETE SET NULL,
    url          TEXT        NOT NULL DEFAULT '',
    storage_path TEXT        NOT NULL DEFAULT '',
    uploaded_by  TEXT        NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_files_org_id ON files(org_id);

  -- ── Training ──────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS training_courses (
    id                TEXT        PRIMARY KEY,
    org_id            TEXT        NOT NULL DEFAULT 'admin-1',
    title             TEXT        NOT NULL,
    description       TEXT        NOT NULL DEFAULT '',
    category          TEXT        NOT NULL DEFAULT 'Other',
    color             TEXT        NOT NULL DEFAULT '#2563eb',
    estimated_minutes INTEGER     NOT NULL DEFAULT 30,
    sections          JSONB       NOT NULL DEFAULT '[]',
    published         BOOLEAN     NOT NULL DEFAULT false,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_training_courses_org ON training_courses(org_id);

  CREATE TABLE IF NOT EXISTS training_modules (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL DEFAULT 'admin-1',
    name        TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    color       TEXT        NOT NULL DEFAULT '#2563eb',
    course_ids  JSONB       NOT NULL DEFAULT '[]',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS training_completions (
    id              TEXT        PRIMARY KEY,
    org_id          TEXT        NOT NULL DEFAULT 'admin-1',
    course_id       TEXT        NOT NULL REFERENCES training_courses(id) ON DELETE CASCADE,
    volunteer_id    TEXT        NOT NULL,
    volunteer_name  TEXT        NOT NULL DEFAULT '',
    completed_at    TEXT        NOT NULL,
    submitted_files JSONB       NOT NULL DEFAULT '[]',
    notes           TEXT        NOT NULL DEFAULT '',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS training_assignments (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL DEFAULT 'admin-1',
    course_id   TEXT        NOT NULL REFERENCES training_courses(id) ON DELETE CASCADE,
    person_id   TEXT        NOT NULL,
    person_name TEXT        NOT NULL DEFAULT '',
    person_type TEXT        NOT NULL DEFAULT 'volunteer',
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    due_date    TEXT,
    UNIQUE(course_id, person_id, person_type)
  );

  CREATE TABLE IF NOT EXISTS training_section_progress (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL DEFAULT 'admin-1',
    course_id    TEXT        NOT NULL REFERENCES training_courses(id) ON DELETE CASCADE,
    volunteer_id TEXT        NOT NULL,
    section_id   TEXT        NOT NULL,
    completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(course_id, volunteer_id, section_id)
  );

  -- ── People ────────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS members (
    id              TEXT        PRIMARY KEY,
    org_id          TEXT        NOT NULL DEFAULT 'admin-1',
    name            TEXT        NOT NULL,
    email           TEXT        NOT NULL DEFAULT '',
    phone           TEXT        NOT NULL DEFAULT '',
    membership_type TEXT        NOT NULL DEFAULT 'standard',
    status          TEXT        NOT NULL DEFAULT 'active',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_members_org_id ON members(org_id);

  CREATE TABLE IF NOT EXISTS employees (
    id         TEXT        PRIMARY KEY,
    org_id     TEXT        NOT NULL DEFAULT 'admin-1',
    name       TEXT        NOT NULL,
    email      TEXT        NOT NULL DEFAULT '',
    phone      TEXT        NOT NULL DEFAULT '',
    department TEXT        NOT NULL DEFAULT '',
    title      TEXT        NOT NULL DEFAULT '',
    status     TEXT        NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_employees_org_id ON employees(org_id);

  CREATE TABLE IF NOT EXISTS people_groups (
    id                      TEXT        PRIMARY KEY,
    org_id                  TEXT        NOT NULL DEFAULT 'admin-1',
    name                    TEXT        NOT NULL,
    slug                    TEXT        NOT NULL DEFAULT '',
    color                   TEXT        NOT NULL DEFAULT '#6366f1',
    application_template_id TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_people_groups_org_id ON people_groups(org_id);

  CREATE TABLE IF NOT EXISTS group_members (
    id        TEXT        PRIMARY KEY,
    org_id    TEXT        NOT NULL DEFAULT 'admin-1',
    group_id  TEXT        NOT NULL REFERENCES people_groups(id) ON DELETE CASCADE,
    name      TEXT        NOT NULL,
    email     TEXT        NOT NULL DEFAULT '',
    phone     TEXT        NOT NULL DEFAULT '',
    status    TEXT        NOT NULL DEFAULT 'active',
    notes     TEXT        NOT NULL DEFAULT '',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  -- ── Application templates & submissions ───────────────────────────────────────
  CREATE TABLE IF NOT EXISTS application_templates (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL DEFAULT 'admin-1',
    name        TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    questions   JSONB       NOT NULL DEFAULT '[]',
    status        TEXT        NOT NULL DEFAULT 'active',
    notify_emails JSONB       NOT NULL DEFAULT '[]',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_app_templates_org_id ON application_templates(org_id);

  CREATE TABLE IF NOT EXISTS form_submissions (
    id             TEXT        PRIMARY KEY,
    org_id         TEXT        NOT NULL DEFAULT 'admin-1',
    template_id    TEXT        REFERENCES application_templates(id) ON DELETE SET NULL,
    template_name  TEXT        NOT NULL DEFAULT '',
    applicant_type TEXT        NOT NULL DEFAULT 'volunteer',
    name           TEXT        NOT NULL DEFAULT '',
    email          TEXT        NOT NULL DEFAULT '',
    phone          TEXT        NOT NULL DEFAULT '',
    answers        JSONB       NOT NULL DEFAULT '{}',
    status         TEXT        NOT NULL DEFAULT 'PENDING',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_form_submissions_org ON form_submissions(org_id);

  -- ── QR codes ──────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS qr_campaigns (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL DEFAULT 'admin-1',
    name        TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    color       TEXT        NOT NULL DEFAULT '#3b82f6',
    status      TEXT        NOT NULL DEFAULT 'active',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_qr_campaigns_org_id ON qr_campaigns(org_id);

  -- ── QR brand templates ────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS qr_brand_templates (
    id            TEXT        PRIMARY KEY,
    org_id        TEXT        NOT NULL DEFAULT 'admin-1',
    name          TEXT        NOT NULL DEFAULT 'Default',
    is_default    BOOLEAN     NOT NULL DEFAULT false,
    logo_src      TEXT        NOT NULL DEFAULT 'org',
    logo_url      TEXT        NOT NULL DEFAULT '',
    logo_size     REAL        NOT NULL DEFAULT 0.22,
    dot_shape     TEXT        NOT NULL DEFAULT 'rounded',
    corner_shape  TEXT        NOT NULL DEFAULT 'rounded',
    fg_color      TEXT        NOT NULL DEFAULT '#1e3a5f',
    bg_color      TEXT        NOT NULL DEFAULT '#ffffff',
    frame         BOOLEAN     NOT NULL DEFAULT false,
    frame_color   TEXT        NOT NULL DEFAULT '#1e3a5f',
    caption       TEXT        NOT NULL DEFAULT '',
    silhouette    TEXT        NOT NULL DEFAULT 'none',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_qr_brand_templates_org_id ON qr_brand_templates(org_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_qr_brand_templates_one_default
    ON qr_brand_templates(org_id) WHERE is_default = true;

  CREATE TABLE IF NOT EXISTS qr_codes (
    id              TEXT        PRIMARY KEY,
    org_id          TEXT        NOT NULL DEFAULT 'admin-1',
    name            TEXT        NOT NULL,
    type            TEXT        NOT NULL DEFAULT 'URL',
    content         TEXT        NOT NULL DEFAULT '',
    display_value   TEXT        NOT NULL DEFAULT '',
    fg_color        TEXT        NOT NULL DEFAULT '#1e3a5f',
    bg_color        TEXT        NOT NULL DEFAULT '#ffffff',
    style           TEXT        NOT NULL DEFAULT 'rounded',
    size            INTEGER     NOT NULL DEFAULT 256,
    include_margin  BOOLEAN     NOT NULL DEFAULT true,
    status          TEXT        NOT NULL DEFAULT 'active',
    campaign_id     TEXT        REFERENCES qr_campaigns(id) ON DELETE SET NULL,
    total_scans     INTEGER     NOT NULL DEFAULT 0,
    last_scanned_at TIMESTAMPTZ,
    template_id     TEXT        REFERENCES qr_brand_templates(id) ON DELETE SET NULL,
    dot_shape       TEXT,
    corner_shape    TEXT,
    logo_src        TEXT,
    logo_url        TEXT,
    logo_size       REAL,
    frame           BOOLEAN,
    frame_color     TEXT,
    caption         TEXT,
    silhouette      TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_qr_codes_org_id ON qr_codes(org_id);

  CREATE TABLE IF NOT EXISTS qr_scans (
    id          TEXT        PRIMARY KEY,
    qr_id       TEXT        NOT NULL REFERENCES qr_codes(id) ON DELETE CASCADE,
    scanned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_hash     TEXT        NOT NULL DEFAULT '',
    user_agent  TEXT        NOT NULL DEFAULT '',
    device_type TEXT        NOT NULL DEFAULT 'unknown',
    referrer    TEXT        NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_qr_scans_qr_id      ON qr_scans(qr_id);
  CREATE INDEX IF NOT EXISTS idx_qr_scans_scanned_at ON qr_scans(scanned_at);

  -- ── Messaging ─────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS message_templates (
    id         TEXT        PRIMARY KEY,
    org_id     TEXT        NOT NULL DEFAULT 'admin-1',
    name       TEXT        NOT NULL,
    channel    TEXT        NOT NULL DEFAULT 'email',
    subject    TEXT        NOT NULL DEFAULT '',
    body       TEXT        NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS auto_reminders (
    id            TEXT        PRIMARY KEY,
    org_id        TEXT        NOT NULL DEFAULT 'admin-1',
    name          TEXT        NOT NULL,
    channel       TEXT        NOT NULL DEFAULT 'email',
    trigger_hours NUMERIC     NOT NULL DEFAULT 24,
    template_id   TEXT        REFERENCES message_templates(id) ON DELETE SET NULL,
    custom_body   TEXT        NOT NULL DEFAULT '',
    enabled       BOOLEAN     NOT NULL DEFAULT true,
    event_scope   TEXT        NOT NULL DEFAULT 'all',
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS sent_messages (
    id         TEXT        PRIMARY KEY,
    org_id     TEXT        NOT NULL DEFAULT 'admin-1',
    channel    TEXT        NOT NULL,
    subject    TEXT        NOT NULL DEFAULT '',
    body       TEXT        NOT NULL DEFAULT '',
    recipients INTEGER     NOT NULL DEFAULT 0,
    sent_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status     TEXT        NOT NULL DEFAULT 'delivered'
  );

  CREATE TABLE IF NOT EXISTS sent_auto_reminders (
    reminder_id TEXT        NOT NULL,
    event_id    TEXT        NOT NULL,
    sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (reminder_id, event_id)
  );

  CREATE TABLE IF NOT EXISTS scheduled_messages (
    id             TEXT        PRIMARY KEY,
    org_id         TEXT        NOT NULL DEFAULT 'admin-1',
    channel        TEXT        NOT NULL DEFAULT 'email',
    subject        TEXT        NOT NULL DEFAULT '',
    body           TEXT        NOT NULL,
    recipient_mode TEXT        NOT NULL DEFAULT 'all',
    event_id       TEXT,
    volunteer_ids  JSONB       NOT NULL DEFAULT '[]',
    scheduled_for  TIMESTAMPTZ NOT NULL,
    status         TEXT        NOT NULL DEFAULT 'pending',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_scheduled_messages_org ON scheduled_messages(org_id);

  -- ── Notifications & audit ─────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS login_notifications (
    id         TEXT        PRIMARY KEY,
    org_id     TEXT        NOT NULL DEFAULT 'admin-1',
    title      TEXT        NOT NULL,
    message    TEXT        NOT NULL DEFAULT '',
    type       TEXT        NOT NULL DEFAULT 'info',
    active     BOOLEAN     NOT NULL DEFAULT true,
    seen_by    JSONB       NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS job_notif_rules (
    id                TEXT    PRIMARY KEY,
    org_id            TEXT    NOT NULL DEFAULT 'admin-1',
    event             TEXT    NOT NULL,
    label             TEXT    NOT NULL,
    description       TEXT    NOT NULL DEFAULT '',
    grp               TEXT    NOT NULL DEFAULT '',
    volunteer_channel TEXT    NOT NULL DEFAULT 'email',
    leader_channel    TEXT    NOT NULL DEFAULT 'none',
    admin_channel     TEXT    NOT NULL DEFAULT 'none',
    UNIQUE(org_id, event)
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id        TEXT        PRIMARY KEY,
    org_id    TEXT        NOT NULL DEFAULT 'admin-1',
    timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    user_id   TEXT        NOT NULL DEFAULT '',
    user_name TEXT        NOT NULL DEFAULT 'System',
    user_role TEXT        NOT NULL DEFAULT 'system',
    category  TEXT        NOT NULL DEFAULT '',
    verb      TEXT        NOT NULL DEFAULT '',
    resource  TEXT        NOT NULL DEFAULT '',
    detail    TEXT        NOT NULL DEFAULT '',
    ip        TEXT        NOT NULL DEFAULT ''
  );

  CREATE INDEX IF NOT EXISTS idx_audit_logs_org_id    ON audit_logs(org_id);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_category  ON audit_logs(category);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_user_name ON audit_logs(user_name);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_verb      ON audit_logs(verb);

  -- ── REST API keys (enterprise) ───────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS api_keys (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL,
    name         TEXT        NOT NULL DEFAULT '',
    key_hash     TEXT        NOT NULL,
    key_prefix   TEXT        NOT NULL,
    is_active    BOOLEAN     NOT NULL DEFAULT true,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_api_keys_org_id ON api_keys(org_id);
  CREATE INDEX IF NOT EXISTS idx_api_keys_hash   ON api_keys(key_hash);

  -- ── Outbound webhooks (enterprise) ──────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS webhooks (
    id               TEXT        PRIMARY KEY,
    org_id           TEXT        NOT NULL,
    url              TEXT        NOT NULL,
    events           TEXT[]      NOT NULL DEFAULT '{}',
    secret           TEXT        NOT NULL DEFAULT '',
    is_active        BOOLEAN     NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_triggered_at TIMESTAMPTZ,
    last_status      TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_webhooks_org_id ON webhooks(org_id);

  -- ── SSO / SAML configuration (enterprise) ────────────────────────────────────
  CREATE TABLE IF NOT EXISTS sso_configs (
    id              TEXT        PRIMARY KEY,
    org_id          TEXT        NOT NULL UNIQUE,
    is_enabled      BOOLEAN     NOT NULL DEFAULT false,
    provider        TEXT        NOT NULL DEFAULT 'custom',
    metadata_url    TEXT        NOT NULL DEFAULT '',
    entity_id       TEXT        NOT NULL DEFAULT '',
    sso_url         TEXT        NOT NULL DEFAULT '',
    slo_url         TEXT        NOT NULL DEFAULT '',
    x509_cert       TEXT        NOT NULL DEFAULT '',
    name_id_format  TEXT        NOT NULL DEFAULT 'email',
    attr_email      TEXT        NOT NULL DEFAULT 'email',
    attr_name       TEXT        NOT NULL DEFAULT 'name',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_sso_configs_org_id ON sso_configs(org_id);

  -- ── Leader / captain user type (enterprise) ──────────────────────────────────
  ALTER TABLE volunteers           ADD COLUMN IF NOT EXISTS is_leader BOOLEAN NOT NULL DEFAULT false;

  -- ── Location columns (multi-location support) ────────────────────────────────
  ALTER TABLE users                ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE users                ADD COLUMN IF NOT EXISTS location_id TEXT;
  ALTER TABLE users                ADD COLUMN IF NOT EXISTS location_restricted BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE volunteers           ADD COLUMN IF NOT EXISTS location_id TEXT;
  ALTER TABLE events               ADD COLUMN IF NOT EXISTS location_id TEXT;
  ALTER TABLE applications         ADD COLUMN IF NOT EXISTS location_id TEXT;
  ALTER TABLE volunteer_hours_log  ADD COLUMN IF NOT EXISTS location_id TEXT;

  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS public_profiles_enabled BOOLEAN NOT NULL DEFAULT FALSE;
  ALTER TABLE volunteers   ADD COLUMN IF NOT EXISTS share_token TEXT UNIQUE DEFAULT NULL;
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS slack_config      JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS teams_config      JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS mailchimp_config  JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS bloomerang_config JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS salesforce_config JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS donorperfect_config JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS quickbooks_config   JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS bgc_provider        TEXT  NOT NULL DEFAULT 'checkr';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS sterling_config     JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS bgc_settings        JSONB NOT NULL DEFAULT '{}';
  ALTER TABLE volunteers   ADD COLUMN IF NOT EXISTS sterling_candidate_id TEXT;
  ALTER TABLE volunteers   ADD COLUMN IF NOT EXISTS sterling_order_id    TEXT;
  ALTER TABLE volunteers   ADD COLUMN IF NOT EXISTS sterling_status      TEXT;
  ALTER TABLE volunteers   ADD COLUMN IF NOT EXISTS sterling_report_url  TEXT;

  -- ── BGC deeper integration additions ─────────────────────────────────────────
  -- Adverse action tracking (FCRA compliance)
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS bgc_invited_at              TIMESTAMPTZ;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS adverse_action_pre_sent_at  TIMESTAMPTZ;
  ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS adverse_action_final_sent_at TIMESTAMPTZ;

  -- Full history of every background check run per volunteer
  CREATE TABLE IF NOT EXISTS background_check_runs (
    id           TEXT        PRIMARY KEY,
    org_id       TEXT        NOT NULL,
    volunteer_id TEXT        NOT NULL,
    provider     TEXT        NOT NULL,               -- 'checkr' | 'sterling'
    candidate_id TEXT,
    report_id    TEXT,
    order_id     TEXT,
    status       TEXT,                               -- pending | processing | clear | consider | suspended | expired | adverse_action
    report_url   TEXT,
    invited_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    metadata     JSONB       NOT NULL DEFAULT '{}'   -- provider-specific raw data snapshot
  );
  CREATE INDEX IF NOT EXISTS idx_bgc_runs_volunteer ON background_check_runs(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_bgc_runs_org       ON background_check_runs(org_id);

  -- ── Backward-compat migrations (no-ops on fresh installs) ────────────────────
  ALTER TABLE users            ADD COLUMN IF NOT EXISTS org_id TEXT NOT NULL DEFAULT '';
  ALTER TABLE portal_settings  ADD COLUMN IF NOT EXISTS org_id TEXT NOT NULL DEFAULT 'admin-1';
  ALTER TABLE job_notif_rules  ADD COLUMN IF NOT EXISTS org_id TEXT NOT NULL DEFAULT 'admin-1';

  -- QR branded templates (added 2026-05-01)
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS template_id   TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dot_shape     TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS corner_shape  TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_src      TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_url      TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_size     REAL;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame         BOOLEAN;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame_color   TEXT;
  ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS caption       TEXT;

  -- Silhouette pivot (added 2026-05-01)
  ALTER TABLE qr_brand_templates ADD COLUMN IF NOT EXISTS silhouette TEXT NOT NULL DEFAULT 'none';
  ALTER TABLE qr_codes           ADD COLUMN IF NOT EXISTS silhouette TEXT;

  -- Migrate broken per-module shape values to silhouette equivalents
  UPDATE qr_brand_templates
     SET silhouette = CASE dot_shape
                        WHEN 'paw'     THEN 'paw'
                        WHEN 'heart'   THEN 'heart'
                        WHEN 'leaf'    THEN 'leaf'
                        WHEN 'star'    THEN 'star'
                        WHEN 'hexagon' THEN 'shield'
                      END,
         dot_shape  = 'rounded'
   WHERE dot_shape IN ('paw','heart','leaf','star','hexagon');

  UPDATE qr_codes
     SET silhouette = CASE dot_shape
                        WHEN 'paw'     THEN 'paw'
                        WHEN 'heart'   THEN 'heart'
                        WHEN 'leaf'    THEN 'leaf'
                        WHEN 'star'    THEN 'star'
                        WHEN 'hexagon' THEN 'shield'
                      END,
         dot_shape  = 'rounded'
   WHERE dot_shape IN ('paw','heart','leaf','star','hexagon');

  -- Performance indexes for org scoping
  CREATE INDEX IF NOT EXISTS idx_volunteers_org_id   ON volunteers(org_id);
  CREATE INDEX IF NOT EXISTS idx_events_org_id        ON events(org_id);
  CREATE INDEX IF NOT EXISTS idx_applications_org_id  ON applications(org_id);
  CREATE INDEX IF NOT EXISTS idx_employees_org_id     ON employees(org_id);
  CREATE INDEX IF NOT EXISTS idx_members_org_id       ON members(org_id);
  CREATE INDEX IF NOT EXISTS idx_people_groups_org_id ON people_groups(org_id);
  CREATE INDEX IF NOT EXISTS idx_app_templates_org_id ON application_templates(org_id);
  CREATE INDEX IF NOT EXISTS idx_training_courses_org ON training_courses(org_id);
  CREATE INDEX IF NOT EXISTS idx_form_submissions_org ON form_submissions(org_id);
  CREATE INDEX IF NOT EXISTS idx_folders_org_id       ON folders(org_id);
  CREATE INDEX IF NOT EXISTS idx_files_org_id         ON files(org_id);
  CREATE INDEX IF NOT EXISTS idx_qr_campaigns_org_id  ON qr_campaigns(org_id);
  CREATE INDEX IF NOT EXISTS idx_qr_codes_org_id      ON qr_codes(org_id);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_org_id    ON audit_logs(org_id);

  CREATE TABLE IF NOT EXISTS help_content (
    id         SERIAL       PRIMARY KEY,
    type       VARCHAR(20)  NOT NULL CHECK (type IN ('faq', 'article')),
    title      TEXT         NOT NULL,
    body       TEXT         NOT NULL DEFAULT '',
    category   TEXT,
    sort_order INTEGER      NOT NULL DEFAULT 0,
    published  BOOLEAN      NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_help_content_type      ON help_content(type);
  CREATE INDEX IF NOT EXISTS idx_help_content_published ON help_content(published);
  CREATE INDEX IF NOT EXISTS idx_help_content_order     ON help_content(type, sort_order);

  -- ── Feedback & suggestions ────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS feedback (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    org_name    TEXT        NOT NULL DEFAULT '',
    type        TEXT        NOT NULL CHECK (type IN ('suggestion', 'feedback')),
    message     TEXT        NOT NULL,
    status      TEXT        NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_feedback_org_id  ON feedback (org_id);
  CREATE INDEX IF NOT EXISTS idx_feedback_status  ON feedback (status);
  CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback (created_at DESC);

  -- ── Credentials & Badges ─────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS badge_types (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    name        TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    icon        TEXT        NOT NULL DEFAULT '🏅',
    color       TEXT        NOT NULL DEFAULT '#f59e0b',
    criteria    TEXT        NOT NULL DEFAULT '',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_badge_types_org_id ON badge_types(org_id);

  CREATE TABLE IF NOT EXISTS issued_badges (
    id                 TEXT        PRIMARY KEY,
    org_id             TEXT        NOT NULL,
    badge_type_id      TEXT        NOT NULL REFERENCES badge_types(id) ON DELETE CASCADE,
    volunteer_id       TEXT        NOT NULL,
    volunteer_name     TEXT        NOT NULL DEFAULT '',
    volunteer_avatar   TEXT        NOT NULL DEFAULT '',
    issued_by_id       TEXT        NOT NULL DEFAULT '',
    issued_by_name     TEXT        NOT NULL DEFAULT '',
    note               TEXT        NOT NULL DEFAULT '',
    expires_at         DATE,
    issued_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_issued_badges_org_id       ON issued_badges(org_id);
  CREATE INDEX IF NOT EXISTS idx_issued_badges_volunteer_id ON issued_badges(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_issued_badges_type_id      ON issued_badges(badge_type_id);

  -- ── Waivers ──────────────────────────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS waiver_templates (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    name        TEXT        NOT NULL,
    content     TEXT        NOT NULL DEFAULT '',
    version     INTEGER     NOT NULL DEFAULT 1,
    is_required BOOLEAN     NOT NULL DEFAULT false,
    is_active   BOOLEAN     NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_waiver_templates_org_id ON waiver_templates(org_id);
  ALTER TABLE waiver_templates ADD COLUMN IF NOT EXISTS require_signature BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE waiver_templates ADD COLUMN IF NOT EXISTS require_date      BOOLEAN NOT NULL DEFAULT false;

  CREATE TABLE IF NOT EXISTS waiver_signatures (
    id                  TEXT        PRIMARY KEY,
    org_id              TEXT        NOT NULL,
    waiver_template_id  TEXT        NOT NULL REFERENCES waiver_templates(id) ON DELETE CASCADE,
    waiver_version      INTEGER     NOT NULL,
    volunteer_id        TEXT        NOT NULL,
    volunteer_name      TEXT        NOT NULL DEFAULT '',
    volunteer_email     TEXT        NOT NULL DEFAULT '',
    signed_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address          TEXT        NOT NULL DEFAULT '',
    user_agent          TEXT        NOT NULL DEFAULT '',
    signature_data      TEXT        NOT NULL DEFAULT '',
    signed_date         TEXT        NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_waiver_signatures_org_id       ON waiver_signatures(org_id);
  CREATE INDEX IF NOT EXISTS idx_waiver_signatures_volunteer_id ON waiver_signatures(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_waiver_signatures_template_id  ON waiver_signatures(waiver_template_id);

  -- ── Event check-in tokens & log ──────────────────────────────────────────────
  CREATE TABLE IF NOT EXISTS event_checkin_tokens (
    id          TEXT        PRIMARY KEY,
    org_id      TEXT        NOT NULL,
    event_id    TEXT        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    shift_id    TEXT,
    label       TEXT        NOT NULL DEFAULT '',
    token       TEXT        NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ,
    is_active   BOOLEAN     NOT NULL DEFAULT true,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_checkin_tokens_org_id   ON event_checkin_tokens(org_id);
  CREATE INDEX IF NOT EXISTS idx_checkin_tokens_event_id ON event_checkin_tokens(event_id);
  CREATE INDEX IF NOT EXISTS idx_checkin_tokens_token    ON event_checkin_tokens(token);

  CREATE TABLE IF NOT EXISTS event_checkins (
    id               TEXT        PRIMARY KEY,
    org_id           TEXT        NOT NULL,
    event_id         TEXT        NOT NULL,
    shift_id         TEXT,
    token_id         TEXT        REFERENCES event_checkin_tokens(id) ON DELETE SET NULL,
    volunteer_id     TEXT        REFERENCES volunteers(id) ON DELETE SET NULL,
    volunteer_name   TEXT        NOT NULL DEFAULT '',
    volunteer_email  TEXT        NOT NULL DEFAULT '',
    checked_in_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    checked_out_at   TIMESTAMPTZ,
    hours_logged     NUMERIC(5,2),
    method           TEXT        NOT NULL DEFAULT 'qr',
    notes            TEXT        NOT NULL DEFAULT ''
  );
  CREATE INDEX IF NOT EXISTS idx_event_checkins_org_id       ON event_checkins(org_id);
  CREATE INDEX IF NOT EXISTS idx_event_checkins_event_id     ON event_checkins(event_id);
  CREATE INDEX IF NOT EXISTS idx_event_checkins_volunteer_id ON event_checkins(volunteer_id);

  -- ── System settings (global key/value store) ─────────────────────────────────
  CREATE TABLE IF NOT EXISTS system_settings (
    key         TEXT        PRIMARY KEY,
    value       JSONB       NOT NULL,
    updated_by  TEXT        REFERENCES staff_users(id) ON DELETE SET NULL,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_system_settings_key ON system_settings (key);

  -- ── Performance & integrity additions ─────────────────────────────────────────

  -- user_sessions: required for auth middleware session lookups (userId → session rows)
  CREATE INDEX IF NOT EXISTS idx_user_sessions_user_id   ON user_sessions(user_id);
  -- user_sessions: expire old sessions efficiently
  CREATE INDEX IF NOT EXISTS idx_user_sessions_last_seen ON user_sessions(last_seen DESC);

  -- volunteers: status filter is used on every org list page
  CREATE INDEX IF NOT EXISTS idx_volunteers_status ON volunteers(status);

  -- applications: per-volunteer and per-event lookups are both very frequent
  CREATE INDEX IF NOT EXISTS idx_applications_volunteer_id ON applications(volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_applications_event_id     ON applications(event_id);
  CREATE INDEX IF NOT EXISTS idx_applications_shift_id     ON applications(shift_id);
  -- Prevent duplicate signups for the same volunteer+event+shift
  CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_no_dupe
    ON applications(volunteer_id, event_id, COALESCE(shift_id, ''));

  -- volunteer_hours_log: compound index covers the most common query pattern
  CREATE INDEX IF NOT EXISTS idx_hours_log_org_volunteer ON volunteer_hours_log(org_id, volunteer_id);
  CREATE INDEX IF NOT EXISTS idx_hours_log_event         ON volunteer_hours_log(event_id);

  -- audit_logs: compound (org_id + timestamp) covers paged audit log queries
  CREATE INDEX IF NOT EXISTS idx_audit_logs_org_ts ON audit_logs(org_id, timestamp DESC);

  -- staff_sessions: used in requireStaffAuth on every authenticated staff request
  CREATE INDEX IF NOT EXISTS idx_staff_sessions_staff_user ON staff_sessions(staff_user_id);
  CREATE INDEX IF NOT EXISTS idx_staff_sessions_active     ON staff_sessions(is_active, last_seen DESC);

  -- waiver_signatures: compound lookup for "has this volunteer signed this waiver"
  CREATE INDEX IF NOT EXISTS idx_waiver_sigs_vol_tpl ON waiver_signatures(volunteer_id, waiver_template_id);

  -- event_checkins: compound lookup for per-event roster queries
  CREATE INDEX IF NOT EXISTS idx_checkins_event_vol ON event_checkins(event_id, volunteer_id);

  -- issued_badges: per-volunteer badge listing
  CREATE INDEX IF NOT EXISTS idx_issued_badges_vol_type ON issued_badges(volunteer_id, badge_type_id);

  -- background_check_runs: active check lookups
  CREATE INDEX IF NOT EXISTS idx_bgc_runs_status ON background_check_runs(status);

  -- ── Schema migration tracking ───────────────────────────────────────────────
  -- One row per applied migration. version is the canonical ordering key.
  -- DO NOT drop or rename this table — it is the single source of truth for
  -- what schema changes have been applied to this database instance.
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER     PRIMARY KEY,
    name        TEXT        NOT NULL,
    description TEXT        NOT NULL DEFAULT '',
    applied_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Stringify a value for JSONB columns (pg won't auto-serialize arrays/objects). */
function jsn(v) {
  return v === undefined || v === null ? null : JSON.stringify(v);
}

// ── Seed data ─────────────────────────────────────────────────────────────────

async function seedData(client) {
  const seedPwd = process.env.SEED_ADMIN_PASSWORD;
  if (!seedPwd || seedPwd.startsWith('replace-with')) {
    throw new Error(
      'SEED_ADMIN_PASSWORD must be set to a strong password before seeding.\n' +
      'Generate one: node -e "console.log(require(\'crypto\').randomBytes(16).toString(\'hex\'))"'
    );
  }
  const hash = await bcrypt.hash(seedPwd, 12);
  await client.query(`
    INSERT INTO users (id, email, password_hash, full_name, org_name, role)
    VALUES ('admin-1', 'admin@volunteerflow.com', $1, 'Admin User', 'VolunteerFlow', 'admin')
    ON CONFLICT (email) DO NOTHING
  `, [hash]);

  console.log('[DB] Schema ready. Default admin: admin@volunteerflow.com');
}

// ── Job notification rules seed ───────────────────────────────────────────────

const JOB_NOTIF_RULES_SEED = [
  { event: 'signup_confirmed',    label: 'Signup confirmed',       description: 'When a volunteer is confirmed for a shift',             grp: 'Signups',      volunteerChannel: 'email', leaderChannel: 'email', adminChannel: 'none' },
  { event: 'signup_waitlisted',   label: 'Added to waitlist',      description: 'When a volunteer is placed on a shift waitlist',        grp: 'Signups',      volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'signup_cancelled',    label: 'Signup cancelled',       description: 'When a volunteer cancels their shift registration',      grp: 'Signups',      volunteerChannel: 'email', leaderChannel: 'email', adminChannel: 'none' },
  { event: 'shift_reminder_24h',  label: '24-hour shift reminder', description: 'Reminder sent 24 hours before the shift starts',        grp: 'Reminders',    volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'shift_reminder_1h',   label: '1-hour shift reminder',  description: 'Reminder sent 1 hour before the shift starts',          grp: 'Reminders',    volunteerChannel: 'sms',   leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'hours_logged',        label: 'Hours logged',           description: 'When hours are logged for a volunteer',                  grp: 'Hours',        volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'hours_approved',      label: 'Hours approved',         description: 'When pending hours are confirmed by an admin/leader',    grp: 'Hours',        volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'badge_issued',        label: 'Badge issued',           description: 'When a credential or badge is awarded to a volunteer',   grp: 'Badges',       volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'application_received',label: 'Application received',   description: 'When a new volunteer application is submitted',          grp: 'Applications', volunteerChannel: 'email', leaderChannel: 'email', adminChannel: 'email' },
  { event: 'application_approved',label: 'Application approved',   description: 'When an application advances to Approved stage',         grp: 'Applications', volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'application_rejected',label: 'Application rejected',   description: 'When an application is rejected',                        grp: 'Applications', volunteerChannel: 'email', leaderChannel: 'none',  adminChannel: 'none' },
  { event: 'event_cancelled',     label: 'Event cancelled',        description: 'When a published event is cancelled',                    grp: 'Events',       volunteerChannel: 'email', leaderChannel: 'email', adminChannel: 'email' },
  { event: 'event_updated',       label: 'Event details changed',  description: 'When date, location, or capacity of an event changes',   grp: 'Events',       volunteerChannel: 'email', leaderChannel: 'email', adminChannel: 'none' },
];

async function seedJobNotifRules(client) {
  for (const r of JOB_NOTIF_RULES_SEED) {
    await client.query(
      `INSERT INTO job_notif_rules (id, org_id, event, label, description, grp, volunteer_channel, leader_channel, admin_channel)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (org_id, event) DO NOTHING`,
      [`jnr_${r.event}`, 'admin-1', r.event, r.label, r.description, r.grp, r.volunteerChannel, r.leaderChannel, r.adminChannel]
    );
  }
}

async function seedJobNotifRulesForOrg(pool, orgId) {
  for (const r of JOB_NOTIF_RULES_SEED) {
    await pool.query(
      `INSERT INTO job_notif_rules (id, org_id, event, label, description, grp, volunteer_channel, leader_channel, admin_channel)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (org_id, event) DO NOTHING`,
      [`jnr_${r.event}_${orgId}`, orgId, r.event, r.label, r.description, r.grp, r.volunteerChannel, r.leaderChannel, r.adminChannel]
    );
  }
}

// ── Message template seed ─────────────────────────────────────────────────────

const MESSAGE_TEMPLATES_SEED = [
  {
    id: 'tpl_welcome_volunteer',
    name: 'Welcome New Volunteer',
    channel: 'email',
    subject: 'Welcome to [Organization Name] — We\'re glad you\'re here!',
    body: `Hi [Volunteer Name],

Welcome to [Organization Name]! We're thrilled to have you join our team of dedicated volunteers.

Here's what to expect next:
• You'll receive details about upcoming events and opportunities
• Our team will be in touch to get you started
• Feel free to reach out if you have any questions

We look forward to making a difference together.

Warm regards,
The [Organization Name] Team`,
  },
  {
    id: 'tpl_event_reminder_24h',
    name: 'Event Reminder (24 Hours)',
    channel: 'email',
    subject: 'Reminder: [Event Name] is tomorrow!',
    body: `Hi [Volunteer Name],

Just a friendly reminder that you're signed up to volunteer at [Event Name] tomorrow!

Event Details:
• Date: [Date]
• Time: [Time]
• Location: [Location]

What to bring: [Details]

If you have any last-minute questions, please don't hesitate to contact us. We're looking forward to seeing you there!

Thank you for your commitment,
[Organization Name]`,
  },
  {
    id: 'tpl_application_received',
    name: 'Application Received',
    channel: 'email',
    subject: 'We received your application — [Organization Name]',
    body: `Hi [Volunteer Name],

Thank you for applying to volunteer with [Organization Name]! We've received your application and our team will review it shortly.

What happens next:
1. Our team reviews your application (typically within 3–5 business days)
2. You'll receive an email with our decision
3. If approved, we'll send you onboarding information

In the meantime, if you have any questions please reply to this email.

Thank you for your interest in making a difference!

Best,
[Organization Name] Team`,
  },
  {
    id: 'tpl_application_approved',
    name: 'Application Approved',
    channel: 'email',
    subject: 'You\'re approved! Welcome to the team — [Organization Name]',
    body: `Hi [Volunteer Name],

Great news — your volunteer application has been approved! Welcome to the [Organization Name] family.

Access your volunteer portal here to get started:
[Portal Link]

Next steps:
• Sign in using the email and password you provided when you applied
• Browse upcoming events and sign up for shifts
• Connect with our volunteer coordinator for any questions

We're excited to have you on board. Together we can make a real difference in our community.

See you soon,
[Organization Name] Team`,
  },
  {
    id: 'tpl_event_cancelled',
    name: 'Event Cancelled',
    channel: 'email',
    subject: 'Important: [Event Name] has been cancelled',
    body: `Hi [Volunteer Name],

We regret to inform you that [Event Name], scheduled for [Date], has been cancelled.

We sincerely apologize for any inconvenience this may cause. Your time and commitment mean a lot to us.

If you had questions about future events or rescheduling opportunities, please don't hesitate to reach out.

Thank you for your understanding and continued support.

Sincerely,
[Organization Name] Team`,
  },
  {
    id: 'tpl_thank_you',
    name: 'Thank You for Volunteering',
    channel: 'email',
    subject: 'Thank you for volunteering at [Event Name]!',
    body: `Hi [Volunteer Name],

Thank you so much for volunteering at [Event Name] on [Date]! Your dedication and hard work made a real impact.

Here's a summary of your contribution:
• Hours volunteered: [Hours]
• Event: [Event Name]

Your service helps us fulfil our mission every single day. We truly couldn't do it without volunteers like you.

We hope to see you again at future events!

With gratitude,
[Organization Name] Team`,
  },
  {
    id: 'tpl_new_event',
    name: 'New Event Announcement',
    channel: 'email',
    subject: 'New opportunity: [Event Name] — Sign up today!',
    body: `Hi [Volunteer Name],

We have an exciting new volunteer opportunity we'd love for you to be part of!

Event: [Event Name]
Date: [Date]
Time: [Time]
Location: [Location]

About this event:
[Event Description]

Spots are limited, so sign up early to secure your place. Visit [Link] to register or log in to your volunteer portal.

Questions? Reply to this email or contact [Contact Name] at [Contact Email].

We hope to see you there!

[Organization Name] Team`,
  },
  {
    id: 'tpl_sms_reminder',
    name: 'Event Reminder (SMS)',
    channel: 'sms',
    subject: '',
    body: 'Hi [Volunteer Name]! Reminder: You\'re volunteering at [Event Name] tomorrow at [Time], [Location]. Questions? Call [Phone]. See you there! — [Organization Name]',
  },
  {
    id: 'tpl_sms_confirmed',
    name: 'Shift Confirmed (SMS)',
    channel: 'sms',
    subject: '',
    body: 'Hi [Volunteer Name]! Your shift at [Event Name] on [Date] at [Time] is confirmed. We\'ll send a reminder the day before. Thanks! — [Organization Name]',
  },
];

// ── Org roles seed ────────────────────────────────────────────────────────────

const ORG_ROLES_SEED = [
  {
    id: 'role_admin',
    name: 'Admin',
    description: 'Full access except billing and owner-level settings.',
    color: 'bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
    permissions: {
      manage_volunteers: true, view_volunteers: true, manage_events: true, view_events: true,
      manage_applications: true, manage_hours: true, view_hours: true, manage_messages: true,
      manage_files: true, view_files: true, manage_import: true, manage_badges: true,
      view_audit: true, manage_settings: true, manage_billing: false, manage_team: true,
    },
    is_system: true,
    sort_order: 0,
  },
  {
    id: 'role_member',
    name: 'Member',
    description: 'Can manage events, volunteers, hours, and messages. Cannot access settings or billing.',
    color: 'bg-warning-100 text-warning-700 dark:bg-warning-900/30 dark:text-warning-300',
    permissions: {
      manage_volunteers: true, view_volunteers: true, manage_events: true, view_events: true,
      manage_applications: true, manage_hours: true, view_hours: true, manage_messages: true,
      manage_files: false, view_files: true, manage_import: false, manage_badges: true,
      view_audit: false, manage_settings: false, manage_billing: false, manage_team: false,
    },
    is_system: true,
    sort_order: 1,
  },
  {
    id: 'role_viewer',
    name: 'Viewer',
    description: 'Read-only access to volunteers, events, hours, and files.',
    color: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-700 dark:text-neutral-300',
    permissions: {
      manage_volunteers: false, view_volunteers: true, manage_events: false, view_events: true,
      manage_applications: false, manage_hours: false, view_hours: true, manage_messages: false,
      manage_files: false, view_files: true, manage_import: false, manage_badges: false,
      view_audit: false, manage_settings: false, manage_billing: false, manage_team: false,
    },
    is_system: true,
    sort_order: 2,
  },
];

async function seedOrgRoles(client) {
  for (const r of ORG_ROLES_SEED) {
    await client.query(
      `INSERT INTO org_roles (id, name, description, color, permissions, is_system, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [r.id, r.name, r.description, r.color, jsn(r.permissions), r.is_system, r.sort_order]
    );
  }
  console.log('[DB] Org roles seeded.');
}

async function seedMessageTemplates(client) {
  for (const t of MESSAGE_TEMPLATES_SEED) {
    await client.query(
      `INSERT INTO message_templates (id, name, channel, subject, body)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`,
      [t.id, t.name, t.channel, t.subject, t.body]
    );
  }
  console.log('[DB] Message templates seeded.');
}

async function seedOrgMessageTemplates(orgId) {
  for (const t of MESSAGE_TEMPLATES_SEED) {
    const id = `${t.id}_${orgId}`;
    await pool.query(
      `INSERT INTO message_templates (id, org_id, name, channel, subject, body)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
      [id, orgId, t.name, t.channel, t.subject, t.body]
    );
  }
  console.log(`[DB] Message templates seeded for org ${orgId}.`);
}

// ── Schema migrations ─────────────────────────────────────────────────────────
// Each entry represents one atomic, idempotent schema change.
// Migrations are applied in version order and recorded in schema_migrations.
// RULES:
//   1. Never edit or delete an existing migration — only append new ones.
//   2. All SQL must be idempotent (IF NOT EXISTS / ON CONFLICT DO NOTHING).
//   3. Version numbers must be consecutive integers starting at 1.
//   4. version 1 is the baseline — it marks everything applied by SCHEMA_SQL
//      and the legacy inline ALTER TABLEs in initDb(). New work starts at v2+.

const MIGRATIONS = [
  {
    version: 1,
    name: 'baseline',
    description: 'Marks initial schema state. All tables in SCHEMA_SQL and legacy inline ALTER TABLEs in initDb() are considered applied.',
    up: async () => { /* no-op — existing code handles this */ },
  },
  // ── Add future migrations below this line ──────────────────────────────────
  {
    version: 2,
    name: 'stripe_webhook_events_dedup',
    description: 'Idempotency table for Stripe webhook events. Prevents duplicate processing when Stripe retries a delivery.',
    up: async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS stripe_webhook_events (
          id           TEXT        PRIMARY KEY,   -- Stripe event ID (evt_...)
          type         TEXT        NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    },
  },
  {
    version: 3,
    name: 'normalize_volunteer_status_casing',
    description: 'Normalizes volunteer status values to uppercase to match chk_vol_status constraint. Fixes rows written with lowercase status (e.g. "active" from onboarding auto-activation bug).',
    up: async (client) => {
      await client.query(`
        UPDATE volunteers
        SET status = CASE
          WHEN LOWER(status) IN ('active', 'approved') THEN 'ACTIVE'
          WHEN LOWER(status) = 'inactive'              THEN 'INACTIVE'
          WHEN LOWER(status) = 'suspended'             THEN 'SUSPENDED'
          ELSE 'PENDING'
        END
        WHERE status NOT IN ('PENDING', 'ACTIVE', 'INACTIVE', 'SUSPENDED')
      `);
    },
  },
  {
    version: 4,
    name: 'chat_system',
    description: 'Adds real-time chat: chat_rooms + chat_messages tables, chat_enabled on org_settings and events.',
    up: async (client) => {
      // ── Chat rooms (one per org for ORG type, one per event for EVENT type) ──
      await client.query(`
        CREATE TABLE IF NOT EXISTS chat_rooms (
          id         TEXT        PRIMARY KEY,
          org_id     TEXT        NOT NULL,
          type       TEXT        NOT NULL DEFAULT 'ORG',
          event_id   TEXT,
          is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
          archive_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_chat_rooms_org   ON chat_rooms(org_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_chat_rooms_event ON chat_rooms(event_id) WHERE event_id IS NOT NULL`);

      // ── Chat messages ─────────────────────────────────────────────────────
      await client.query(`
        CREATE TABLE IF NOT EXISTS chat_messages (
          id          TEXT        PRIMARY KEY,
          room_id     TEXT        NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
          sender_id   TEXT        NOT NULL,
          sender_name TEXT        NOT NULL DEFAULT '',
          sender_role TEXT        NOT NULL DEFAULT 'volunteer',
          content     TEXT        NOT NULL,
          deleted_at  TIMESTAMPTZ,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_chat_msgs_room ON chat_messages(room_id, created_at)`);

      // ── New columns on existing tables ────────────────────────────────────
      await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS chat_enabled       BOOLEAN NOT NULL DEFAULT FALSE`);
      await client.query(`ALTER TABLE events       ADD COLUMN IF NOT EXISTS chat_enabled       BOOLEAN NOT NULL DEFAULT FALSE`);
      await client.query(`ALTER TABLE events       ADD COLUMN IF NOT EXISTS chat_archive_hours INTEGER NOT NULL DEFAULT 24`);
    },
  },
  {
    version: 5,
    name: 'support_tickets',
    description: 'Adds support_tickets and ticket_messages tables for org-user → staff ticket system.',
    up: async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS support_tickets (
          id           TEXT PRIMARY KEY,
          org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_by   TEXT NOT NULL,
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
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_tickets_org_id   ON support_tickets(org_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_tickets_status   ON support_tickets(status)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON support_tickets(assigned_to)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_tickets_created  ON support_tickets(created_at DESC)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_tickets_priority ON support_tickets(priority)`);

      await client.query(`
        CREATE TABLE IF NOT EXISTS ticket_messages (
          id          TEXT PRIMARY KEY,
          ticket_id   TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
          sender_id   TEXT NOT NULL,
          sender_type TEXT NOT NULL CHECK (sender_type IN ('staff','org')),
          sender_name TEXT NOT NULL,
          message     TEXT NOT NULL,
          is_internal BOOLEAN NOT NULL DEFAULT false,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_ticket_msgs_ticket ON ticket_messages(ticket_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_ticket_msgs_sender ON ticket_messages(sender_id)`);
    },
  },
  {
    version: 6,
    name: 'staff_schema_columns',
    description: 'Applies staff schema additions missing from the inline runner: trial/lifetime columns, activity_score, org_tags, staff_alerts, and role permission updates.',
    up: async (client) => {
      // schema_v2: system-owner flag on staff_users
      await client.query(`ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS is_system_owner BOOLEAN NOT NULL DEFAULT false`);

      // schema_v2: trial & lifetime-access columns on users
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS trial_end_date              TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS trial_extended_count        INTEGER NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS trial_extended_at           TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS trial_extended_by           TEXT,
          ADD COLUMN IF NOT EXISTS lifetime_access             BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS lifetime_access_granted_at  TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS lifetime_access_granted_by  TEXT,
          ADD COLUMN IF NOT EXISTS lifetime_access_revoked_at  TIMESTAMPTZ,
          ADD COLUMN IF NOT EXISTS lifetime_access_revoked_by  TEXT
      `);

      // schema_v2: role permission updates (trial/lifetime/tickets)
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"orgs.manage_trial":true,"orgs.manage_lifetime":true,"tickets.view":true,"tickets.manage":true,"tickets.assign":true}'::jsonb WHERE id = 'role_owner' AND is_system = true`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"orgs.manage_trial":true,"tickets.view":true,"tickets.manage":true,"tickets.assign":true}'::jsonb WHERE id = 'role_super_admin' AND is_system = true`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"orgs.manage_trial":true,"tickets.view":true,"tickets.manage":true}'::jsonb WHERE id = 'role_admin' AND is_system = true`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"orgs.manage_trial":true}'::jsonb WHERE id = 'role_billing' AND is_system = true`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"tickets.view":true,"tickets.manage":true}'::jsonb WHERE id IN ('role_senior_support','role_support_agent','role_manager') AND is_system = true`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"tickets.view":true}'::jsonb WHERE id IN ('role_onboarding','role_read_only') AND is_system = true`);

      // schema_v3: activity score on users
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS activity_score            INTEGER NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS activity_score_updated_at TIMESTAMPTZ
      `);

      // schema_v3: org tags tables
      await client.query(`
        CREATE TABLE IF NOT EXISTS org_tags (
          id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          name        TEXT NOT NULL UNIQUE,
          color       TEXT NOT NULL DEFAULT '#f59e0b',
          created_by  TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS org_tag_assignments (
          org_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          tag_id      UUID NOT NULL REFERENCES org_tags(id) ON DELETE CASCADE,
          assigned_by TEXT REFERENCES staff_users(id) ON DELETE SET NULL,
          assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (org_id, tag_id)
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_org_id ON org_tag_assignments(org_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_org_tag_assignments_tag_id ON org_tag_assignments(tag_id)`);

      // schema_v3: crm permissions
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"crm.view":true,"crm.manage":true}'::jsonb WHERE id IN ('role_owner','role_super_admin','role_admin')`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"crm.view":true}'::jsonb WHERE id = 'role_manager'`);

      // schema_v4: staff alerts table
      await client.query(`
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
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_staff_alerts_type       ON staff_alerts(type)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_staff_alerts_org_id     ON staff_alerts(org_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_staff_alerts_created_at ON staff_alerts(created_at DESC)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_staff_alerts_read_at    ON staff_alerts(read_at)`);

      // schema_v4: alerts permissions
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"alerts.view":true,"alerts.manage":true}'::jsonb WHERE id IN ('role_owner','role_super_admin','role_admin')`);
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"alerts.view":true}'::jsonb WHERE id = 'role_manager'`);

      // schema_v5: metrics permissions
      await client.query(`UPDATE staff_roles SET permissions = permissions || '{"metrics.view":true}'::jsonb WHERE id IN ('role_owner','role_super_admin','role_admin')`);

      // schema_v6: UTM attribution columns on users
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS utm_source   TEXT,
          ADD COLUMN IF NOT EXISTS utm_medium   TEXT,
          ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
          ADD COLUMN IF NOT EXISTS utm_term     TEXT,
          ADD COLUMN IF NOT EXISTS utm_content  TEXT,
          ADD COLUMN IF NOT EXISTS referrer     TEXT
      `);

      // schema_v6: health score columns on users
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS health_score      INTEGER NOT NULL DEFAULT 0,
          ADD COLUMN IF NOT EXISTS health_status     TEXT NOT NULL DEFAULT 'Healthy',
          ADD COLUMN IF NOT EXISTS health_updated_at TIMESTAMPTZ
      `);
      await client.query(`
        DO $$ BEGIN
          ALTER TABLE users ADD CONSTRAINT chk_users_health_status
            CHECK (health_status IN ('Healthy','Watch','At Risk','Critical'));
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$
      `);

      // schema_v6: analytics_events table
      await client.query(`
        CREATE TABLE IF NOT EXISTS analytics_events (
          id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          org_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          user_id     TEXT,
          event_type  TEXT NOT NULL,
          metadata    JSONB DEFAULT '{}',
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_analytics_events_org_created  ON analytics_events(org_id, created_at DESC)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_analytics_events_event_type   ON analytics_events(event_type)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at   ON analytics_events(created_at DESC)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_analytics_events_user_id ON analytics_events(user_id) WHERE user_id IS NOT NULL`);
    },
  },
  {
    version: 7,
    name: 'billing_plans_system',
    description: 'Adds plans table for DB-driven pricing, paypal_webhook_events dedup table, and billing permissions on staff roles.',
    up: async (client) => {
      // ── plans table ──────────────────────────────────────────────────────────
      await client.query(`
        CREATE TABLE IF NOT EXISTS plans (
          id               TEXT    PRIMARY KEY,
          name             TEXT    NOT NULL,
          price_monthly    INTEGER NOT NULL DEFAULT 0,
          price_yearly     INTEGER NOT NULL DEFAULT 0,
          features         JSONB   NOT NULL DEFAULT '{}',
          stripe_price_ids JSONB   NOT NULL DEFAULT '{}',
          paypal_plan_ids  JSONB   NOT NULL DEFAULT '{}',
          active           BOOLEAN NOT NULL DEFAULT true,
          sort_order       INTEGER NOT NULL DEFAULT 0,
          created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // ── paypal_webhook_events dedup table ────────────────────────────────────
      await client.query(`
        CREATE TABLE IF NOT EXISTS paypal_webhook_events (
          id           TEXT PRIMARY KEY,
          event_type   TEXT NOT NULL,
          processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // ── seed plans from env vars (idempotent + self-correcting) ───────────────
      // Per DECISION-005 (2026-04-30): prices reflect Path C — Launch $99/$990,
      // Flow $249/$2,490, Impact $999/$9,590 published. ON CONFLICT DO UPDATE so
      // this seed updates existing prod plan rows on backend redeploy, not just
      // inserts on fresh DBs.
      const planUpsertSql = `
        INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          price_monthly = EXCLUDED.price_monthly,
          price_yearly = EXCLUDED.price_yearly,
          stripe_price_ids = EXCLUDED.stripe_price_ids,
          paypal_plan_ids = EXCLUDED.paypal_plan_ids,
          active = EXCLUDED.active,
          sort_order = EXCLUDED.sort_order
      `;
      await client.query(planUpsertSql,
        ['launch', 'Launch', 9900, 99000,
         JSON.stringify({ monthly: process.env.STRIPE_PRICE_LAUNCH_MONTHLY || '', yearly: process.env.STRIPE_PRICE_LAUNCH_YEARLY || '' }),
         JSON.stringify({ monthly: process.env.PAYPAL_PLAN_LAUNCH_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_LAUNCH_YEARLY || '' }),
         true, 0]
      );
      await client.query(planUpsertSql,
        ['flow', 'Flow', 24900, 249000,
         JSON.stringify({ monthly: process.env.STRIPE_PRICE_FLOW_MONTHLY || '', yearly: process.env.STRIPE_PRICE_FLOW_YEARLY || '' }),
         JSON.stringify({ monthly: process.env.PAYPAL_PLAN_FLOW_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_FLOW_YEARLY || '' }),
         true, 1]
      );
      // Impact: per [DECISION-006] (amended twice) — published "Starting at"
      // floor of $999/mo / $9,990/yr (99900 / 999000 cents). Yearly = 10×
      // monthly = 2 months free, matching the Launch + Flow discount mechanic.
      // Sales-led signup; no public self-serve Stripe Price. The staff
      // dashboard custom-pricing feature creates a one-off Stripe Price (at
      // the floor or higher) tied to the org's Stripe Customer at deal time.
      // JSON ID fields are empty by design — populated per-customer at
      // runtime, never via env vars. The price_monthly / price_yearly columns
      // serve as the published floor / anchor for the public website and as
      // the minimum any custom Stripe Price should land at.
      await client.query(planUpsertSql,
        ['impact', 'Impact', 99900, 999000, '{}', '{}', true, 2]
      );

      // ── billing permissions on staff roles ───────────────────────────────────
      await client.query(`
        UPDATE staff_roles SET permissions = permissions || '{"billing.view":true,"billing.manage":true}'::jsonb
        WHERE id IN ('role_owner','role_super_admin','role_billing')
      `);
      await client.query(`
        UPDATE staff_roles SET permissions = permissions || '{"billing.view":true}'::jsonb
        WHERE id IN ('role_admin','role_manager')
      `);
    },
  },
  {
    version: 8,
    name: 'kiosk_system',
    description: 'Adds kiosk payment system tables: kiosk_products (Square product catalog) and kiosk_transactions (payment records). Includes updated_at on products and nullable volunteer_id on transactions.',
    up: async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS kiosk_products (
          id          TEXT        PRIMARY KEY,
          org_id      TEXT        NOT NULL,
          name        TEXT        NOT NULL,
          description TEXT        NOT NULL DEFAULT '',
          price_cents INTEGER     NOT NULL,
          enabled     BOOLEAN     NOT NULL DEFAULT true,
          sort_order  INTEGER     NOT NULL DEFAULT 0,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_kiosk_products_org ON kiosk_products(org_id)`);

      await client.query(`
        CREATE TABLE IF NOT EXISTS kiosk_transactions (
          id                TEXT        PRIMARY KEY,
          org_id            TEXT        NOT NULL,
          event_id          TEXT,
          square_payment_id TEXT,
          volunteer_id      TEXT,
          amount_cents      INTEGER     NOT NULL,
          items_json        JSONB       NOT NULL DEFAULT '[]',
          created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_kiosk_transactions_org ON kiosk_transactions(org_id)`);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_kiosk_transactions_org_created ON kiosk_transactions(org_id, created_at DESC)`);
    },
  },
  {
    version: 9,
    name: 'users_totp_columns',
    description: 'Adds TOTP 2FA columns to users: pending_totp_secret/expires for setup flow, totp_secret for confirmed secret, totp_enabled flag.',
    up: async (client) => {
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_totp_secret  TEXT`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS pending_totp_expires TIMESTAMPTZ`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret          TEXT`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled         BOOLEAN NOT NULL DEFAULT false`);
      await client.query(`
        DO $$ BEGIN
          ALTER TABLE users ADD CONSTRAINT chk_totp_enabled_requires_secret
            CHECK (NOT totp_enabled OR totp_secret IS NOT NULL);
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$
      `);
    },
  },
  {
    version: 10,
    name: 'users_totp_last_used',
    description: 'Adds totp_last_used column to users for TOTP replay prevention — stores the last verified code to reject within-window reuse.',
    up: async (client) => {
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_last_used TEXT`);
    },
  },
  {
    version: 11,
    name: 'users_totp_lockout',
    description: 'Adds totp_attempts and totp_locked_until to users for per-account TOTP brute-force lockout, mirroring the password lockout pattern.',
    up: async (client) => {
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_attempts     INTEGER NOT NULL DEFAULT 0`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_locked_until TIMESTAMPTZ`);
    },
  },
  {
    version: 12,
    name: 'volunteer_sessions_and_staff_lockout',
    description: 'Adds volunteer_sessions table (MED-6: revocable portal tokens) and login_attempts/locked_until to staff_users (MED-7: per-account staff lockout).',
    up: async (client) => {
      // MED-6: volunteer sessions — enables portal JWT revocation
      await client.query(`
        CREATE TABLE IF NOT EXISTS volunteer_sessions (
          id           TEXT        PRIMARY KEY,
          volunteer_id TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
          ip_address   TEXT        NOT NULL DEFAULT '',
          user_agent   TEXT        NOT NULL DEFAULT '',
          created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          last_seen    TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_volunteer_sessions_volunteer ON volunteer_sessions(volunteer_id)`);

      // MED-7: per-account lockout for staff login
      await client.query(`ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS login_attempts INTEGER     NOT NULL DEFAULT 0`);
      await client.query(`ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS locked_until   TIMESTAMPTZ`);
    },
  },
  {
    version: 13,
    name: 'users_staff_crm_columns',
    description: 'Adds staff CRM columns to users: assigned_rep, paid_status, billing_info, payment_method, internal_notes, tax_id — required by GET /api/staff/orgs/:id.',
    up: async (client) => {
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS assigned_rep    TEXT,
          ADD COLUMN IF NOT EXISTS paid_status     BOOLEAN     NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS billing_info    TEXT,
          ADD COLUMN IF NOT EXISTS payment_method  TEXT,
          ADD COLUMN IF NOT EXISTS internal_notes  TEXT,
          ADD COLUMN IF NOT EXISTS tax_id          TEXT        NOT NULL DEFAULT ''
      `);
    },
  },
  {
    version: 14,
    name: 'founders_circle_state',
    description: 'Adds brand_state singleton table tracking Founder\'s Circle counter (per DECISION-002 + DECISION-006), and users.fc_eligible_at_signup boolean for idempotent counter decrement on first paid invoice. Counter starts at 25; decrements when an FC-eligible org\'s first invoice is paid.',
    up: async (client) => {
      // Singleton settings row — easy to extend later with other brand-state flags
      await client.query(`
        CREATE TABLE IF NOT EXISTS brand_state (
          id                          TEXT        PRIMARY KEY DEFAULT 'singleton',
          founders_circle_remaining   INTEGER     NOT NULL DEFAULT 25,
          founders_circle_closed_at   TIMESTAMPTZ,
          updated_at                  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CHECK (id = 'singleton')
        )
      `);
      await client.query(`INSERT INTO brand_state (id) VALUES ('singleton') ON CONFLICT (id) DO NOTHING`);

      // Per-user FC eligibility marker — set true at signup if counter > 0 and the
      // FC coupon was applied; consumed once on first invoice.paid (then set false
      // to prevent double-decrement on retries / renewals).
      await client.query(`
        ALTER TABLE users
          ADD COLUMN IF NOT EXISTS fc_eligible_at_signup BOOLEAN NOT NULL DEFAULT false,
          ADD COLUMN IF NOT EXISTS fc_counter_decremented_at TIMESTAMPTZ
      `);
    },
  },
  {
    version: 15,
    name: 'plans_pricing_reconcile',
    description: 'Updates the plans table to match DECISION-005/006 canonical pricing on prod databases that ran migration 7 before today\'s seed update. This migration explicitly UPDATEs the plans rows so prod gets the correct cents amounts and the new Stripe Price IDs from env vars. Idempotent. Without this, prod plans table is stuck with whatever values migration 7 first inserted.',
    up: async (client) => {
      // Per [DECISION-005] (Path C) + [DECISION-006] (Path D + amended for floor):
      //   Launch  $99/mo · $990/yr      → 9900 / 99000 cents
      //   Flow    $249/mo · $2,490/yr   → 24900 / 249000 cents
      //   Impact  $999/mo · $9,990/yr   → 99900 / 999000 cents (published floor;
      //                                    sales-led — stripe_price_ids stay empty
      //                                    because each Impact deal creates a
      //                                    one-off Stripe Price tied to the org's
      //                                    Stripe Customer via the staff custom-
      //                                    pricing flow).
      // We use ON CONFLICT-style UPDATEs here (not INSERT ON CONFLICT) because the
      // rows are guaranteed to exist after migration 7. UPDATEs are idempotent
      // and harmless to re-run.
      await client.query(`
        UPDATE plans
           SET name             = 'Launch',
               price_monthly    = 9900,
               price_yearly     = 99000,
               stripe_price_ids = $1,
               paypal_plan_ids  = $2,
               active           = true,
               sort_order       = 0
         WHERE id = 'launch'
      `, [
        JSON.stringify({ monthly: process.env.STRIPE_PRICE_LAUNCH_MONTHLY || '', yearly: process.env.STRIPE_PRICE_LAUNCH_YEARLY || '' }),
        JSON.stringify({ monthly: process.env.PAYPAL_PLAN_LAUNCH_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_LAUNCH_YEARLY || '' }),
      ]);
      await client.query(`
        UPDATE plans
           SET name             = 'Flow',
               price_monthly    = 24900,
               price_yearly     = 249000,
               stripe_price_ids = $1,
               paypal_plan_ids  = $2,
               active           = true,
               sort_order       = 1
         WHERE id = 'flow'
      `, [
        JSON.stringify({ monthly: process.env.STRIPE_PRICE_FLOW_MONTHLY || '', yearly: process.env.STRIPE_PRICE_FLOW_YEARLY || '' }),
        JSON.stringify({ monthly: process.env.PAYPAL_PLAN_FLOW_MONTHLY || '', yearly: process.env.PAYPAL_PLAN_FLOW_YEARLY || '' }),
      ]);
      await client.query(`
        UPDATE plans
           SET name             = 'Impact',
               price_monthly    = 99900,
               price_yearly     = 999000,
               stripe_price_ids = '{}',
               paypal_plan_ids  = '{}',
               active           = true,
               sort_order       = 2
         WHERE id = 'impact'
      `);
      // Defensive: if the impact row didn't exist (e.g., a fresh DB that ran
      // migration 7 without the impact insert), insert it now. Idempotent.
      await client.query(`
        INSERT INTO plans (id, name, price_monthly, price_yearly, stripe_price_ids, paypal_plan_ids, active, sort_order)
        VALUES ('impact', 'Impact', 99900, 999000, '{}', '{}', true, 2)
        ON CONFLICT (id) DO NOTHING
      `);
    },
  },
  {
    version: 16,
    name: 'reset_fc_test_data',
    description: 'One-time cleanup: resets brand_state counter back to 25 and clears fc_eligible_at_signup + fc_counter_decremented_at on any user row that consumed an FC slot during the bridge window (after WORK-015 deploy but before migration 15 fixed plans pricing). The test signup on 2026-04-30 charged $29.50 instead of the intended $49.50 because the seed inside migration 7 never re-ran with the new $99 price; that test was cancelled + refunded in Stripe but left the brand_state counter at 24 and the user row marked as FC-consumed. This migration restores the counter so the FIRST real FC slot is preserved for an actual customer. Safe to run in environments that never had the bridge-window test (no users have fc_counter_decremented_at set, so 0 user rows are affected).',
    up: async (client) => {
      // Restore the FC counter to 25, since the only decrement so far was a test
      // signup at the wrong price (since cancelled and refunded). Idempotent —
      // if the counter is already 25, this is a no-op set-to-same-value.
      await client.query(`
        UPDATE brand_state
           SET founders_circle_remaining = 25,
               founders_circle_closed_at = NULL,
               updated_at = NOW()
         WHERE id = 'singleton'
      `);
      // Clear fc_eligible_at_signup + fc_counter_decremented_at on any user that
      // consumed an FC slot during the bridge window. Conditional WHERE makes
      // this safe in environments that never tested (0 rows match).
      await client.query(`
        UPDATE users
           SET fc_eligible_at_signup = false,
               fc_counter_decremented_at = NULL
         WHERE fc_counter_decremented_at IS NOT NULL
      `);
    },
  },
  {
    version: 17,
    name: 'reset_fc_post_test_signup',
    description: 'One-time cleanup after the second FC test signup on 2026-04-30 (after migration v15 fixed plans pricing). The test charged the correct $49.50 (50% off $99) — confirming the fix worked end-to-end — but the test consumed FC slot #1 and decremented brand_state to 24. The test subscription was cancelled + refunded externally; this migration restores the counter to 25 so the FIRST real customer gets slot #1. Also clears fc markers on any user with fc_counter_decremented_at IS NOT NULL (idempotent / safe in fresh environments).',
    up: async (client) => {
      await client.query(`
        UPDATE brand_state
           SET founders_circle_remaining = 25,
               founders_circle_closed_at = NULL,
               updated_at = NOW()
         WHERE id = 'singleton'
      `);
      await client.query(`
        UPDATE users
           SET fc_eligible_at_signup = false,
               fc_counter_decremented_at = NULL
         WHERE fc_counter_decremented_at IS NOT NULL
      `);
    },
  },
  {
    version: 18,
    name: 'user_profile_setup_fields',
    description: 'Adds phone, avatar (base64), and invite_pending columns to users for the invited-member setup wizard.',
    up: async (client) => {
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone          TEXT    NOT NULL DEFAULT ''`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar         TEXT    NOT NULL DEFAULT ''`);
      await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS invite_pending BOOLEAN NOT NULL DEFAULT FALSE`);
    },
  },
  {
    version: 19,
    name: 'form_submissions_vetting_fields',
    description: 'Adds vetting workflow columns to form_submissions so the Vetting board and Submissions list share one row. vetting_stage/rating/flagged/notes mirror the (now-legacy) columns on applications; volunteer_id links the submission to the volunteer created at approval.',
    up: async (client) => {
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS vetting_stage TEXT    NOT NULL DEFAULT 'applied'`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS rating        INTEGER`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS flagged       BOOLEAN NOT NULL DEFAULT FALSE`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS notes         JSONB   NOT NULL DEFAULT '[]'`);
      await client.query(`ALTER TABLE form_submissions ADD COLUMN IF NOT EXISTS volunteer_id  TEXT    REFERENCES volunteers(id) ON DELETE SET NULL`);
    },
  },
  {
    version: 20,
    name: 'saved_reports',
    description: 'Persists every report run from the Reports page as a frozen snapshot. kind selects the renderer (grant|impact|programs|yearend|custom); params holds the run inputs (from/to/funder/type/fields/filters); snapshot holds the full rendered payload (ReportData or CustomResult) so re-viewing never re-queries.',
    up: async (client) => {
      await client.query(`
        CREATE TABLE IF NOT EXISTS saved_reports (
          id         TEXT        PRIMARY KEY,
          org_id     TEXT        NOT NULL,
          kind       TEXT        NOT NULL,
          title      TEXT        NOT NULL DEFAULT 'Report',
          params     JSONB       NOT NULL DEFAULT '{}',
          snapshot   JSONB       NOT NULL DEFAULT '{}',
          created_by TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await client.query(`CREATE INDEX IF NOT EXISTS idx_saved_reports_org_kind ON saved_reports(org_id, kind, created_at DESC)`);
    },
  },
];

/**
 * Runs any pending migrations against the given client (must be in a transaction
 * or at minimum the same pool client as the rest of initDb).
 */
async function runMigrations(client) {
  const { rows } = await client.query('SELECT version FROM schema_migrations ORDER BY version');
  const applied = new Set(rows.map(r => r.version));

  let count = 0;
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    await migration.up(client);
    await client.query(
      'INSERT INTO schema_migrations (version, name, description) VALUES ($1, $2, $3)',
      [migration.version, migration.name, migration.description]
    );
    console.log(`[DB] Migration v${migration.version} applied: ${migration.name}`);
    count++;
  }

  const total = applied.size + count;
  if (count === 0) {
    console.log(`[DB] Schema up to date (${total} migration${total !== 1 ? 's' : ''} applied).`);
  } else {
    console.log(`[DB] Applied ${count} new migration${count !== 1 ? 's' : ''} (${total} total).`);
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

async function initDb() {
  const client = await pool.connect();
  try {
    await client.query(SCHEMA_SQL);
    // Ensure org_id column exists before the backfill UPDATE below.
    // SCHEMA_SQL only adds it via CREATE TABLE IF NOT EXISTS (no-op on existing DBs),
    // so we need the ALTER TABLE here for pre-existing databases.
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS org_id TEXT NOT NULL DEFAULT ''`);
    // Backfill org_id for existing users (no-op for users already set)
    await client.query(`UPDATE users SET org_id = id WHERE org_id = ''`);
    // sso_config stores the org's SAML/IdP configuration as JSON. Backs the GET/PUT /api/sso routes.
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS sso_config JSONB NOT NULL DEFAULT '{}'::jsonb`);
    // Zapier/Make automation integration credentials. Both stored as plain text columns.
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS zapier_api_key TEXT NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS make_webhook_url TEXT NOT NULL DEFAULT ''`);
    // CRM provider configs (mailchimp / bloomerang / salesforce / donorperfect) and QuickBooks.
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS crm_configs JSONB NOT NULL DEFAULT '{}'::jsonb`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS quickbooks_config JSONB NOT NULL DEFAULT '{}'::jsonb`);
    // Seed default portal_settings rows for the default org
    for (const type of ['volunteer', 'member', 'employee']) {
      await client.query(
        "INSERT INTO portal_settings (id, org_id, portal_type) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING",
        [`admin-1:${type}`, 'admin-1', type]
      );
    }
    // Ensure the single-row org_settings record exists (id = owner's user id)
    await client.query(
      "INSERT INTO org_settings (id) VALUES ('admin-1') ON CONFLICT (id) DO NOTHING"
    );
    const { rows } = await client.query('SELECT COUNT(*) FROM volunteers');
    if (parseInt(rows[0].count, 10) === 0) {
      await seedData(client);
    }
    const { rows: ruleRows } = await client.query('SELECT COUNT(*) FROM job_notif_rules');
    if (parseInt(ruleRows[0].count, 10) === 0) {
      await seedJobNotifRules(client);
    }
    const { rows: tplRows } = await client.query('SELECT COUNT(*) FROM message_templates');
    if (parseInt(tplRows[0].count, 10) === 0) {
      await seedMessageTemplates(client);
    }
    const { rows: roleRows } = await client.query('SELECT COUNT(*) FROM org_roles');
    if (parseInt(roleRows[0].count, 10) === 0) {
      await seedOrgRoles(client);
    }
    // Migrate legacy role values to org_roles IDs
    await client.query(`UPDATE users SET role = 'role_admin'  WHERE role = 'admin'`);
    await client.query(`UPDATE users SET role = 'role_member' WHERE role = 'member'`);
    // Migrate approval templates that are missing [Portal Link]
    const approvedTpl = MESSAGE_TEMPLATES_SEED.find(t => t.id === 'tpl_application_approved');
    if (approvedTpl) {
      await client.query(
        `UPDATE message_templates SET body = $1, subject = $2 WHERE id LIKE 'tpl_application_approved_%' AND body NOT LIKE '%[Portal Link]%'`,
        [approvedTpl.body, approvedTpl.subject]
      );
    }
    // Add shift_id column to applications for per-shift signup tracking
    await client.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS shift_id TEXT`);
    // Add waitlist_position for ordered waitlist queue
    await client.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS waitlist_position INTEGER DEFAULT NULL`);
    // Migrate approval templates with outdated "Create your password" wording
    await client.query(
      `UPDATE message_templates
       SET body = REPLACE(
         REPLACE(body,
           'Access your volunteer portal here to set up your account and get started:',
           'Access your volunteer portal here to get started:'),
         '• Create your password using the link above',
         '• Sign in using the email and password you provided when you applied')
       WHERE id LIKE 'tpl_application_approved_%'
         AND body LIKE '%Create your password using the link above%'`
    );
    // Add calendar_token for iCal subscription feed
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS calendar_token TEXT UNIQUE DEFAULT NULL`);
    // Add availability preferences (days/times a volunteer is available)
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS availability JSONB DEFAULT NULL`);
    // Milestone tracking table
    await client.query(`
      CREATE TABLE IF NOT EXISTS milestones (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        volunteer_id TEXT        NOT NULL,
        type         TEXT        NOT NULL,
        value        INTEGER     NOT NULL,
        achieved_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        notified_at  TIMESTAMPTZ DEFAULT NULL,
        UNIQUE (org_id, volunteer_id, type, value)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_milestones_volunteer ON milestones(volunteer_id, org_id)`);
    // Per-org milestone definition config (enabled/disabled per type+value)
    await client.query(`
      CREATE TABLE IF NOT EXISTS milestone_defs (
        id       TEXT    PRIMARY KEY,
        org_id   TEXT    NOT NULL,
        type     TEXT    NOT NULL,
        value    INTEGER NOT NULL,
        enabled  BOOLEAN NOT NULL DEFAULT true,
        UNIQUE (org_id, type, value)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_milestone_defs_org ON milestone_defs(org_id)`);
    // ── Surveys ───────────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS surveys (
        id          TEXT        PRIMARY KEY,
        org_id      TEXT        NOT NULL,
        title       TEXT        NOT NULL,
        description TEXT        NOT NULL DEFAULT '',
        event_id    TEXT,
        status      TEXT        NOT NULL DEFAULT 'draft',
        questions   JSONB       NOT NULL DEFAULT '[]',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_surveys_org ON surveys(org_id)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS survey_responses (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        survey_id    TEXT        NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        volunteer_id TEXT        NOT NULL,
        answers      JSONB       NOT NULL DEFAULT '{}',
        submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_survey_responses_org    ON survey_responses(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_survey_responses_survey ON survey_responses(survey_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_survey_responses_vol    ON survey_responses(volunteer_id)`);
    // ── Volunteer message log ─────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS volunteer_message_log (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        volunteer_id TEXT        NOT NULL,
        sent_msg_id  TEXT,
        channel      TEXT        NOT NULL DEFAULT 'email',
        subject      TEXT        NOT NULL DEFAULT '',
        body         TEXT        NOT NULL DEFAULT '',
        source       TEXT        NOT NULL DEFAULT 'blast',
        sent_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_msg_log_vol  ON volunteer_message_log(volunteer_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_msg_log_org  ON volunteer_message_log(org_id)`);
    // ── Announcements ─────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS announcements (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        title        TEXT        NOT NULL DEFAULT '',
        body         TEXT        NOT NULL DEFAULT '',
        pinned       BOOLEAN     NOT NULL DEFAULT FALSE,
        expires_at   TIMESTAMPTZ,
        created_by   TEXT        NOT NULL DEFAULT '',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_announcements_org ON announcements(org_id)`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS shift_swap_requests (
        id                  TEXT        PRIMARY KEY,
        org_id              TEXT        NOT NULL,
        event_id            TEXT        NOT NULL,
        requester_id        TEXT        NOT NULL,
        requester_app_id    TEXT        NOT NULL,
        shift_id            TEXT        NOT NULL,
        acceptor_id         TEXT,
        reason              TEXT,
        status              TEXT        NOT NULL DEFAULT 'open',
        admin_note          TEXT,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_swap_requests_org    ON shift_swap_requests(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_swap_requests_event  ON shift_swap_requests(event_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_swap_requests_req    ON shift_swap_requests(requester_id)`);
    // ── Report Schedules ──────────────────────────────────────────────────────
    await client.query(`
CREATE TABLE IF NOT EXISTS report_schedules (
id           TEXT        PRIMARY KEY,
org_id       TEXT        NOT NULL,
name         TEXT        NOT NULL DEFAULT 'Scheduled Report',
frequency    TEXT        NOT NULL DEFAULT 'weekly',
day_of_week  INTEGER     NOT NULL DEFAULT 1,
day_of_month INTEGER     NOT NULL DEFAULT 1,
hour         INTEGER     NOT NULL DEFAULT 8,
report_type  TEXT        NOT NULL DEFAULT 'session',
fields       TEXT[]      NOT NULL DEFAULT ARRAY[]::TEXT[],
filters      JSONB       NOT NULL DEFAULT '{}',
recipients   TEXT[]      NOT NULL DEFAULT ARRAY[]::TEXT[],
enabled      BOOLEAN     NOT NULL DEFAULT TRUE,
last_sent_at TIMESTAMPTZ,
created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
)
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_report_schedules_org ON report_schedules(org_id)`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS referral_tracking_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS referred_by TEXT`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS personal_hours_goal INTEGER`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_goals (
        id         TEXT        PRIMARY KEY,
        org_id     TEXT        NOT NULL,
        title      TEXT        NOT NULL,
        target_hours INTEGER   NOT NULL,
        period     TEXT        NOT NULL DEFAULT 'all_time',
        is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
        sort_order INTEGER     NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_org_goals_org ON org_goals(org_id)`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS public_board_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS map_view_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS embeddable_widget_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`);
    await client.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`);
    // ── Compliance / Safety feature flags ────────────────────────────────────────
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS incident_reporting_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS health_certs_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS insurance_certs_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS hipaa_mode_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    // ── Incident / injury reports ─────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS incidents (
        id                       TEXT        PRIMARY KEY,
        org_id                   TEXT        NOT NULL,
        volunteer_id             TEXT        NOT NULL,
        event_id                 TEXT,
        type                     TEXT        NOT NULL DEFAULT 'injury',
        description              TEXT        NOT NULL DEFAULT '',
        severity                 TEXT        NOT NULL DEFAULT 'minor',
        occurred_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        location                 TEXT        NOT NULL DEFAULT '',
        witnesses                TEXT        NOT NULL DEFAULT '',
        medical_attention        BOOLEAN     NOT NULL DEFAULT FALSE,
        reported_by              TEXT        NOT NULL DEFAULT '',
        follow_up_required       BOOLEAN     NOT NULL DEFAULT FALSE,
        follow_up_notes          TEXT        NOT NULL DEFAULT '',
        status                   TEXT        NOT NULL DEFAULT 'open',
        created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_incidents_org ON incidents(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_incidents_volunteer ON incidents(volunteer_id)`);
    // ── Vaccination / health certifications ───────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS health_certs (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        volunteer_id TEXT        NOT NULL,
        cert_type    TEXT        NOT NULL DEFAULT 'vaccination',
        cert_name    TEXT        NOT NULL,
        issued_date  TEXT        NOT NULL DEFAULT '',
        expiry_date  TEXT        NOT NULL DEFAULT '',
        issued_by    TEXT        NOT NULL DEFAULT '',
        file_url     TEXT        NOT NULL DEFAULT '',
        file_name    TEXT        NOT NULL DEFAULT '',
        notes        TEXT        NOT NULL DEFAULT '',
        status       TEXT        NOT NULL DEFAULT 'valid',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_health_certs_org ON health_certs(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_health_certs_volunteer ON health_certs(volunteer_id)`);
    // ── Insurance certificates ────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS volunteer_insurance_certs (
        id            TEXT        PRIMARY KEY,
        org_id        TEXT        NOT NULL,
        volunteer_id  TEXT        NOT NULL,
        insurer       TEXT        NOT NULL DEFAULT '',
        policy_number TEXT        NOT NULL DEFAULT '',
        coverage_type TEXT        NOT NULL DEFAULT '',
        start_date    TEXT        NOT NULL DEFAULT '',
        expiry_date   TEXT        NOT NULL DEFAULT '',
        file_url      TEXT        NOT NULL DEFAULT '',
        file_name     TEXT        NOT NULL DEFAULT '',
        file_size     INTEGER     NOT NULL DEFAULT 0,
        notes         TEXT        NOT NULL DEFAULT '',
        uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ins_certs_org ON volunteer_insurance_certs(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ins_certs_volunteer ON volunteer_insurance_certs(volunteer_id)`);
    // ── Programs ──────────────────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS programs (
        id               TEXT        PRIMARY KEY,
        org_id           TEXT        NOT NULL,
        name             TEXT        NOT NULL,
        description      TEXT        NOT NULL DEFAULT '',
        color            TEXT        NOT NULL DEFAULT '#6366f1',
        icon             TEXT        NOT NULL DEFAULT '📁',
        manager_user_id  TEXT,
        is_active        BOOLEAN     NOT NULL DEFAULT TRUE,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_programs_org ON programs(org_id)`);
    await client.query(`ALTER TABLE events ADD COLUMN IF NOT EXISTS program_id TEXT`);
    await client.query(`ALTER TABLE volunteer_hours_log ADD COLUMN IF NOT EXISTS program_id TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS managed_program_id TEXT`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS automation_config JSONB NOT NULL DEFAULT '{}'`);

    // ── AI & Workflow tables ────────────────────────────────────────────────────
    await client.query(`CREATE EXTENSION IF NOT EXISTS vector`);

    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS embedding vector(1536)`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS embedding_text TEXT`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS embedded_at TIMESTAMPTZ`);
    // ivfflat index created separately after data exists; skip if already present
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'idx_volunteer_embedding') THEN
          CREATE INDEX idx_volunteer_embedding ON volunteers USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
        END IF;
      END $$
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_usage_log (
        id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        org_id           TEXT NOT NULL,
        user_id          TEXT,
        feature          TEXT NOT NULL,
        model            TEXT NOT NULL,
        prompt_tokens    INTEGER NOT NULL DEFAULT 0,
        completion_tokens INTEGER NOT NULL DEFAULT 0,
        cost_usd         NUMERIC(10,6) NOT NULL DEFAULT 0,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ai_usage_org ON ai_usage_log(org_id, created_at DESC)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_message_drafts (
        id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        org_id      TEXT NOT NULL,
        created_by  TEXT NOT NULL,
        type        TEXT NOT NULL,
        tone        TEXT NOT NULL DEFAULT 'professional',
        channel     TEXT NOT NULL DEFAULT 'email',
        subject     TEXT,
        body        TEXT NOT NULL,
        metadata    JSONB NOT NULL DEFAULT '{}',
        sent_at     TIMESTAMPTZ,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ai_drafts_org ON ai_message_drafts(org_id, created_at DESC)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS workflows (
        id             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        org_id         TEXT NOT NULL,
        name           TEXT NOT NULL,
        description    TEXT,
        is_active      BOOLEAN NOT NULL DEFAULT true,
        trigger_type   TEXT NOT NULL DEFAULT 'event',
        trigger_config JSONB NOT NULL DEFAULT '{}',
        created_by     TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_workflows_org ON workflows(org_id, is_active)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS workflow_actions (
        id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
        org_id      TEXT NOT NULL,
        action_type TEXT NOT NULL,
        config      JSONB NOT NULL DEFAULT '{}',
        position    INTEGER NOT NULL DEFAULT 0,
        condition   JSONB,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS workflow_runs (
        id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
        workflow_id   TEXT NOT NULL REFERENCES workflows(id),
        org_id        TEXT NOT NULL,
        trigger_event TEXT NOT NULL,
        trigger_data  JSONB NOT NULL DEFAULT '{}',
        status        TEXT NOT NULL DEFAULT 'pending',
        started_at    TIMESTAMPTZ,
        completed_at  TIMESTAMPTZ,
        error         TEXT,
        actions_log   JSONB NOT NULL DEFAULT '[]',
        created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_wf_runs_workflow ON workflow_runs(workflow_id, created_at DESC)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_wf_runs_org ON workflow_runs(org_id, status, created_at DESC)`);

    // Load staff schema (tables + seed roles) — runs after customer tables exist
    await loadStaffSchema(client);
    // Ensure staff_users columns used by auth.js exist even if migration v12 hasn't
    // been recorded yet (e.g. the DB was in a crash-loop before runMigrations ran).
    await client.query(`ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS login_attempts INTEGER NOT NULL DEFAULT 0`);
    await client.query(`ALTER TABLE staff_users ADD COLUMN IF NOT EXISTS locked_until   TIMESTAMPTZ`);
    // Seed user-configurable system_settings (DO NOTHING preserves any admin changes)
    const systemSettingSeeds = [
      ['signup_enabled', 'true'],
      ['signup_closed_message', '"Signups are currently closed. Please check back soon."'],
      ['maintenance_mode', 'false'],
      ['maintenance_message', '"We are performing scheduled maintenance. We\'ll be back shortly."'],
      ['feature_flags', '{"volunteer_portal":true,"member_portal":true,"employee_portal":true,"training":true,"vetting":true,"hours_tracking":true,"badges":true,"file_library":true,"messaging":true,"login_notifications":true,"data_import":true,"audit_logs":true,"portal_designer":true,"signup_forms":true}'],
    ];
    for (const [key, value] of systemSettingSeeds) {
      await client.query(
        'INSERT INTO system_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO NOTHING',
        [key, value]
      );
    }
    // Always refresh the built-in themes catalog so new/updated themes are always available
    const THEMES_CATALOG = '[{"id":"default","name":"Default","description":"Clean white layout with blue accents — works for any organization.","badge":"Default","plan":"all","builtIn":true,"colors":{"bg":"#f8fafc","header":"#2563eb","headerText":"#ffffff","accent":"#2563eb","accentText":"#ffffff","card":"#ffffff","text":"#1e293b","subtext":"#64748b","border":"#e2e8f0"}},{"id":"dark_pro","name":"Dark Pro","description":"Modern dark theme with purple highlights. Great for tech-forward orgs.","plan":"all","builtIn":true,"colors":{"bg":"#0f172a","header":"#1e1b4b","headerText":"#e0e7ff","accent":"#7c3aed","accentText":"#ffffff","card":"#1e293b","text":"#e2e8f0","subtext":"#94a3b8","border":"#334155"}},{"id":"ocean","name":"Ocean","description":"Calming teal and navy palette. Perfect for environmental or coastal causes.","plan":"all","builtIn":true,"colors":{"bg":"#f0fdfa","header":"#0f766e","headerText":"#ffffff","accent":"#0d9488","accentText":"#ffffff","card":"#ffffff","text":"#134e4a","subtext":"#5eead4","border":"#ccfbf1"}},{"id":"forest","name":"Forest","description":"Earthy greens and warm tones. Ideal for nature and conservation groups.","plan":"all","builtIn":true,"colors":{"bg":"#f7fee7","header":"#3f6212","headerText":"#ffffff","accent":"#65a30d","accentText":"#ffffff","card":"#ffffff","text":"#1a2e05","subtext":"#4d7c0f","border":"#d9f99d"}},{"id":"sunset","name":"Sunset","description":"Warm oranges and coral. Energetic and welcoming for community events.","plan":"all","builtIn":true,"colors":{"bg":"#fff7ed","header":"#c2410c","headerText":"#ffffff","accent":"#ea580c","accentText":"#ffffff","card":"#ffffff","text":"#431407","subtext":"#9a3412","border":"#fed7aa"}},{"id":"lavender","name":"Lavender","description":"Soft purple and pink palette. Welcoming for health, senior, or youth orgs.","plan":"all","builtIn":true,"colors":{"bg":"#faf5ff","header":"#7e22ce","headerText":"#ffffff","accent":"#9333ea","accentText":"#ffffff","card":"#ffffff","text":"#3b0764","subtext":"#7c3aed","border":"#e9d5ff"}},{"id":"charcoal","name":"Charcoal","description":"Minimal and professional. Works well for corporate volunteer programs.","plan":"all","builtIn":true,"colors":{"bg":"#f9fafb","header":"#111827","headerText":"#f9fafb","accent":"#374151","accentText":"#ffffff","card":"#ffffff","text":"#111827","subtext":"#6b7280","border":"#e5e7eb"}},{"id":"rose","name":"Rose","description":"Warm pink and red for causes focused on compassion and care.","plan":"all","builtIn":true,"colors":{"bg":"#fff1f2","header":"#be123c","headerText":"#ffffff","accent":"#e11d48","accentText":"#ffffff","card":"#ffffff","text":"#4c0519","subtext":"#9f1239","border":"#fecdd3"}},{"id":"aurora","name":"Aurora","description":"Northern lights gradient on deep navy. Striking for science or environmental orgs.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#030712","header":"#0c1445","headerText":"#a5f3fc","accent":"#06b6d4","accentText":"#ffffff","card":"#0f172a","text":"#e0f2fe","subtext":"#7dd3fc","border":"#1e3a5f","heroGradient":"linear-gradient(135deg, #0c1445 0%, #064e3b 45%, #0f2d48 100%)"}},{"id":"golden_hour","name":"Golden Hour","description":"Amber to rose sunset gradient. Warm and vibrant for community or creative orgs.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#fffbeb","header":"#b45309","headerText":"#ffffff","accent":"#d97706","accentText":"#ffffff","card":"#ffffff","text":"#1c1917","subtext":"#78350f","border":"#fde68a","heroGradient":"linear-gradient(135deg, #f59e0b 0%, #f97316 55%, #db2777 100%)"}},{"id":"galaxy","name":"Midnight Galaxy","description":"Deep space purples and indigo gradient. Dramatic for tech, arts, or youth programs.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#09090f","header":"#150b2e","headerText":"#e9d5ff","accent":"#a855f7","accentText":"#ffffff","card":"#130d24","text":"#f3e8ff","subtext":"#c084fc","border":"#2e1065","heroGradient":"linear-gradient(135deg, #150b2e 0%, #4c1d95 50%, #1e1b4b 100%)"}},{"id":"coral_reef","name":"Coral Reef","description":"Coral to turquoise gradient. Bright and tropical for environmental or coastal causes.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#f0fdfa","header":"#0f766e","headerText":"#ffffff","accent":"#0d9488","accentText":"#ffffff","card":"#ffffff","text":"#0f172a","subtext":"#0f766e","border":"#b2f5ea","heroGradient":"linear-gradient(135deg, #f97316 0%, #ef4444 42%, #0d9488 100%)"}},{"id":"neon_city","name":"Neon City","description":"Electric pink to violet on dark. Bold for music, arts, or youth events.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#09090f","header":"#18041a","headerText":"#fce7f3","accent":"#ec4899","accentText":"#ffffff","card":"#120519","text":"#fdf4ff","subtext":"#f0abfc","border":"#3b0764","heroGradient":"linear-gradient(135deg, #db2777 0%, #7c3aed 50%, #2563eb 100%)"}},{"id":"mountain_mist","name":"Mountain Mist","description":"Slate to stone gradient. Calm and professional for wellness or corporate programs.","badge":"Gradient","plan":"flow","builtIn":true,"colors":{"bg":"#f8fafc","header":"#334155","headerText":"#f1f5f9","accent":"#475569","accentText":"#ffffff","card":"#ffffff","text":"#1e293b","subtext":"#64748b","border":"#e2e8f0","heroGradient":"linear-gradient(135deg, #1e293b 0%, #334155 50%, #475569 100%)"}}]';
    await client.query(
      'INSERT INTO system_settings (key, value) VALUES ($1, $2::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      ['themes', THEMES_CATALOG]
    );
    // ── Analytics materialized views ──────────────────────────────────────────
    // Drop and recreate so we always have the correct table references.
    await client.query(`DROP MATERIALIZED VIEW IF EXISTS volunteer_metrics CASCADE`);
    await client.query(`
      CREATE MATERIALIZED VIEW volunteer_metrics AS
      SELECT
        v.id       AS volunteer_id,
        v.org_id,
        COUNT(DISTINCT a.event_id)                                          AS events_attended,
        COALESCE(SUM(h.hours_logged), 0)                                    AS total_hours,
        MAX(a.created_at)                                                   AS last_active,
        EXTRACT(day FROM NOW() - MAX(a.created_at))                        AS days_since_active,
        COUNT(DISTINCT DATE_TRUNC('month', a.created_at))                  AS active_months
      FROM volunteers v
      LEFT JOIN applications a
             ON a.volunteer_id = v.id AND a.status = 'APPROVED'
      LEFT JOIN volunteer_hours_log h
             ON h.volunteer_id = v.id AND h.status = 'confirmed'
      WHERE v.org_id IS NOT NULL
      GROUP BY v.id, v.org_id
    `);
    await client.query(`CREATE UNIQUE INDEX volunteer_metrics_idx    ON volunteer_metrics(volunteer_id)`);
    await client.query(`CREATE INDEX        volunteer_metrics_org_idx ON volunteer_metrics(org_id)`);

    await client.query(`DROP MATERIALIZED VIEW IF EXISTS retention_cohorts CASCADE`);
    await client.query(`
      CREATE MATERIALIZED VIEW retention_cohorts AS
      SELECT
        org_id,
        DATE_TRUNC('month', first_active)                                              AS cohort_month,
        COUNT(DISTINCT volunteer_id)                                                   AS cohort_size,
        COUNT(DISTINCT CASE WHEN months_active >= 1  THEN volunteer_id END)            AS retained_m1,
        COUNT(DISTINCT CASE WHEN months_active >= 3  THEN volunteer_id END)            AS retained_m3,
        COUNT(DISTINCT CASE WHEN months_active >= 6  THEN volunteer_id END)            AS retained_m6,
        COUNT(DISTINCT CASE WHEN months_active >= 12 THEN volunteer_id END)            AS retained_m12
      FROM (
        SELECT
          v.id                                                      AS volunteer_id,
          v.org_id,
          MIN(DATE_TRUNC('month', a.created_at))                    AS first_active,
          COUNT(DISTINCT DATE_TRUNC('month', a.created_at))         AS months_active
        FROM volunteers v
        JOIN applications a ON a.volunteer_id = v.id
        GROUP BY v.id, v.org_id
      ) sub
      GROUP BY org_id, cohort_month
    `);
    await client.query(`CREATE UNIQUE INDEX retention_cohorts_idx ON retention_cohorts(org_id, cohort_month)`);

    // org_daily_metrics — was incorrectly typed (UUID/BIGSERIAL vs TEXT schema)
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_daily_metrics (
        id          TEXT        PRIMARY KEY DEFAULT gen_random_uuid()::text,
        org_id      TEXT        NOT NULL,
        metric_date DATE        NOT NULL DEFAULT CURRENT_DATE,
        active_volunteers INT   NOT NULL DEFAULT 0,
        new_volunteers    INT   NOT NULL DEFAULT 0,
        hours_logged      NUMERIC(10,2) NOT NULL DEFAULT 0,
        events_held       INT   NOT NULL DEFAULT 0,
        UNIQUE(org_id, metric_date)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_org_daily_metrics_org ON org_daily_metrics(org_id)`);

    // push_subscriptions — was incorrectly typed (BIGINT/UUID vs TEXT schema)
    await client.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id           TEXT        PRIMARY KEY DEFAULT gen_random_uuid()::text,
        volunteer_id TEXT        NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
        org_id       TEXT        NOT NULL,
        endpoint     TEXT        NOT NULL UNIQUE,
        p256dh       TEXT        NOT NULL,
        auth         TEXT        NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_push_subs_volunteer ON push_subscriptions(volunteer_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_push_subs_org       ON push_subscriptions(org_id)`);

    // ── Missing indexes (audit fix) ───────────────────────────────────────────
    // applications — the most-queried join table had only one index
    await client.query(`CREATE INDEX IF NOT EXISTS idx_applications_volunteer    ON applications(volunteer_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_applications_event_status ON applications(event_id, status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_applications_shift        ON applications(shift_id) WHERE shift_id IS NOT NULL`);
    // composite org+status indexes for the most common filter pair
    await client.query(`CREATE INDEX IF NOT EXISTS idx_volunteers_org_status    ON volunteers(org_id, status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_events_org_status        ON events(org_id, status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_hours_log_org_status     ON volunteer_hours_log(org_id, status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_hours_log_vol_date       ON volunteer_hours_log(volunteer_id, date DESC)`);
    // audit_logs — composite replaces the separate org_id + timestamp indexes for this pattern
    await client.query(`CREATE INDEX IF NOT EXISTS idx_audit_logs_org_ts        ON audit_logs(org_id, timestamp DESC)`);
    // user_sessions — needed for GET /api/auth/sessions which queries by user_id
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_sessions_user       ON user_sessions(user_id, last_seen DESC)`);
    // training sub-tables — all missing org indexes
    await client.query(`CREATE INDEX IF NOT EXISTS idx_training_completions_org  ON training_completions(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_training_completions_vol  ON training_completions(volunteer_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_training_assignments_org  ON training_assignments(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_training_section_org      ON training_section_progress(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_training_section_vol      ON training_section_progress(volunteer_id)`);
    // messaging tables — all missing org indexes
    await client.query(`CREATE INDEX IF NOT EXISTS idx_message_templates_org    ON message_templates(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_auto_reminders_org       ON auto_reminders(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_sent_messages_org        ON sent_messages(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_login_notifications_org  ON login_notifications(org_id)`);
    // group_members — no indexes at all
    await client.query(`CREATE INDEX IF NOT EXISTS idx_group_members_org        ON group_members(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_group_members_group      ON group_members(group_id)`);
    // recurring events series lookup
    await client.query(`CREATE INDEX IF NOT EXISTS idx_events_series            ON events(recurrence_series_id) WHERE recurrence_series_id IS NOT NULL`);
    // background checks — provider filter added to the volunteer index
    await client.query(`CREATE INDEX IF NOT EXISTS idx_bgc_runs_vol_provider    ON background_check_runs(volunteer_id, provider)`);

    // ── volunteers.hours_contributed: INTEGER → NUMERIC for fractional hours ──
    await client.query(`
      ALTER TABLE volunteers
        ALTER COLUMN hours_contributed TYPE NUMERIC(8,2) USING hours_contributed::NUMERIC
    `);

    // ── user_sessions: add expires_at + prune stale sessions ─────────────────
    await client.query(`ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ`);
    // Backfill: treat sessions not seen in 30 days as expired
    await client.query(`
      UPDATE user_sessions SET expires_at = last_seen + INTERVAL '30 days'
      WHERE expires_at IS NULL
    `);
    // Delete sessions that have already expired (run on every startup as cheap cleanup)
    await client.query(`DELETE FROM user_sessions WHERE expires_at < NOW()`);

    // ── CHECK constraints (NOT VALID — checked for new rows only, existing data ─
    //    validated separately to avoid blocking a potentially large table scan)  ─
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_app_status' AND conrelid = 'applications'::regclass
        ) THEN
          ALTER TABLE applications ADD CONSTRAINT chk_app_status
            CHECK (status IN ('PENDING','APPROVED','REJECTED','WAITLISTED','CANCELLED')) NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_vol_status' AND conrelid = 'volunteers'::regclass
        ) THEN
          ALTER TABLE volunteers ADD CONSTRAINT chk_vol_status
            CHECK (status IN ('PENDING','ACTIVE','INACTIVE','SUSPENDED')) NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_event_status' AND conrelid = 'events'::regclass
        ) THEN
          ALTER TABLE events ADD CONSTRAINT chk_event_status
            CHECK (status IN ('DRAFT','PUBLISHED','CANCELLED','COMPLETED')) NOT VALID;
        END IF;
      END $$
    `);
    // ── Billing columns (added to schema; back-fill for databases created before these columns existed) ─
    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS billing_cycle          TEXT        NOT NULL DEFAULT 'monthly',
        ADD COLUMN IF NOT EXISTS plan_updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        ADD COLUMN IF NOT EXISTS stripe_customer_id     TEXT,
        ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
        ADD COLUMN IF NOT EXISTS billing_provider       TEXT,
        ADD COLUMN IF NOT EXISTS subscription_status    TEXT,
        ADD COLUMN IF NOT EXISTS paypal_subscription_id TEXT
    `);

    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_plan' AND conrelid = 'users'::regclass
        ) THEN
          ALTER TABLE users ADD CONSTRAINT chk_user_plan
            CHECK (plan IN ('launch','flow','impact')) NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'chk_user_billing_cycle' AND conrelid = 'users'::regclass
        ) THEN
          ALTER TABLE users ADD CONSTRAINT chk_user_billing_cycle
            CHECK (billing_cycle IN ('monthly','yearly')) NOT VALID;
        END IF;
      END $$
    `);

    // ── Missing FK constraints (NOT VALID — avoids full table scan on startup) ─
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_events_program' AND conrelid = 'events'::regclass
        ) THEN
          ALTER TABLE events ADD CONSTRAINT fk_events_program
            FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE SET NULL NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_hours_program' AND conrelid = 'volunteer_hours_log'::regclass
        ) THEN
          ALTER TABLE volunteer_hours_log ADD CONSTRAINT fk_hours_program
            FOREIGN KEY (program_id) REFERENCES programs(id) ON DELETE SET NULL NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_badges_volunteer' AND conrelid = 'issued_badges'::regclass
        ) THEN
          ALTER TABLE issued_badges ADD CONSTRAINT fk_badges_volunteer
            FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_waiver_sigs_volunteer' AND conrelid = 'waiver_signatures'::regclass
        ) THEN
          ALTER TABLE waiver_signatures ADD CONSTRAINT fk_waiver_sigs_volunteer
            FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE NOT VALID;
        END IF;
      END $$
    `);
    await client.query(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'fk_completions_volunteer' AND conrelid = 'training_completions'::regclass
        ) THEN
          ALTER TABLE training_completions ADD CONSTRAINT fk_completions_volunteer
            FOREIGN KEY (volunteer_id) REFERENCES volunteers(id) ON DELETE CASCADE NOT VALID;
        END IF;
      END $$
    `);

    // ── training_module_courses junction table (replaces JSONB course_ids array) ─
    await client.query(`
      CREATE TABLE IF NOT EXISTS training_module_courses (
        module_id  TEXT    NOT NULL REFERENCES training_modules(id) ON DELETE CASCADE,
        course_id  TEXT    NOT NULL REFERENCES training_courses(id) ON DELETE CASCADE,
        position   INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (module_id, course_id)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_tmc_course ON training_module_courses(course_id)`);
    // Migrate existing JSONB course_ids into the junction table (idempotent via ON CONFLICT)
    await client.query(`
      INSERT INTO training_module_courses (module_id, course_id, position)
      SELECT
        m.id AS module_id,
        c.value AS course_id,
        c.ordinality - 1 AS position
      FROM training_modules m,
           JSONB_ARRAY_ELEMENTS_TEXT(m.course_ids) WITH ORDINALITY c(value, ordinality)
      WHERE m.course_ids IS NOT NULL AND JSONB_ARRAY_LENGTH(m.course_ids) > 0
      ON CONFLICT (module_id, course_id) DO NOTHING
    `);

    // ── Security columns (invite tokens, email verification, password reset, lockout) ─
    // volunteers: portal invite token (one-time, required to call setup-password)
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS portal_invite_token    TEXT`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_volunteers_portal_invite_token ON volunteers(portal_invite_token) WHERE portal_invite_token IS NOT NULL`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS portal_invite_expires  TIMESTAMPTZ`);
    // volunteers: account lockout for portal login
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS login_attempts         INTEGER NOT NULL DEFAULT 0`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS locked_until           TIMESTAMPTZ`);
    // volunteers: password reset
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS password_reset_token   TEXT`);
    await client.query(`ALTER TABLE volunteers ADD COLUMN IF NOT EXISTS password_reset_expires TIMESTAMPTZ`);
    // users: email verification
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified              BOOLEAN NOT NULL DEFAULT false`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_token    TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verification_expires  TIMESTAMPTZ`);
    // users: password reset
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token        TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires      TIMESTAMPTZ`);
    // users: account lockout
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS login_attempts              INTEGER NOT NULL DEFAULT 0`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until               TIMESTAMPTZ`);
    // Treat all existing users as verified (backfill) so current users aren't locked out
    await client.query(`UPDATE users SET email_verified = true WHERE email_verified = false`);
    // users: referral source
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_source TEXT NOT NULL DEFAULT ''`);
    // users: enterprise custom price
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_price_cents INTEGER`);

  // ── Onboarding automation tables ─────────────────────────────────────────────
  await client.query(`
    CREATE TABLE IF NOT EXISTS email_templates (
      id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      name             TEXT NOT NULL UNIQUE,
      category         TEXT NOT NULL CHECK (category IN ('onboarding','feedback','testimonial')),
      subject          TEXT NOT NULL,
      body_html        TEXT NOT NULL DEFAULT '',
      variables        JSONB NOT NULL DEFAULT '[]',
      last_modified    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_modified_by TEXT
    )
  `);
  // Backfill unique constraint on name for tables that already existed before this migration
  await client.query(`
    DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'email_templates'::regclass AND conname = 'email_templates_name_key'
      ) THEN
        ALTER TABLE email_templates ADD CONSTRAINT email_templates_name_key UNIQUE (name);
      END IF;
    END $$
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS testimonials (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      org_name     TEXT NOT NULL,
      rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      message      TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','approved','rejected')),
      submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reviewed_at  TIMESTAMPTZ,
      reviewed_by  TEXT
    )
  `);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_testimonials_org_id ON testimonials(org_id)`);
  await client.query(`CREATE INDEX IF NOT EXISTS idx_testimonials_status  ON testimonials(status)`);

  await client.query(`
    CREATE TABLE IF NOT EXISTS feedback_requests (
      id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
      org_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      request_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      status       TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','sent','completed')),
      trigger_day  INTEGER NOT NULL DEFAULT 14
    )
  `);
  await client.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_feedback_requests_org
    ON feedback_requests(org_id)
  `);

  await client.query(`
    CREATE TABLE IF NOT EXISTS onboarding_settings (
      id                       TEXT PRIMARY KEY DEFAULT 'global',
      testimonial_request_days INTEGER NOT NULL DEFAULT 14,
      updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by               TEXT
    )
  `);
  await client.query(`
    INSERT INTO onboarding_settings (id) VALUES ('global') ON CONFLICT DO NOTHING
  `);

  await client.query(`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS onboarding_status TEXT
        NOT NULL DEFAULT 'setup_in_progress'
        CHECK (onboarding_status IN
          ('setup_in_progress','fully_onboarded','feedback_requested','testimonial_submitted'))
  `);

  // Seed onboarding + feedback email templates (idempotent — per-row ON CONFLICT DO NOTHING)
  {
    const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
    const templates = [
      {
        name: 'Welcome — Day 0',
        category: 'onboarding',
        subject: 'Welcome to VolunteerFlow, {{organization_name}}!',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Welcome to VolunteerFlow! Your organization <strong>{{organization_name}}</strong> is all set up.</p>
<p>To get the most out of VolunteerFlow, complete your setup checklist:</p>
<p><a href="${FRONTEND_URL}/dashboard">View your checklist →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 1 — Add Volunteers',
        category: 'onboarding',
        subject: '{{organization_name}}: Add your first volunteers',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Your organization is off to a great start! The next step is to <strong>add your first volunteers</strong>.</p>
<p><a href="${FRONTEND_URL}/volunteers">Add volunteers →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 2 — Create Event',
        category: 'onboarding',
        subject: '{{organization_name}}: Create your first event',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Ready for the next step? <strong>Create your first event</strong> so volunteers can sign up.</p>
<p><a href="${FRONTEND_URL}/events">Create event →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 4 — Assign Roles',
        category: 'onboarding',
        subject: '{{organization_name}}: Assign roles & permissions',
        body_html: `<p>Hi {{admin_name}},</p>
<p>Invite your team and <strong>assign roles and permissions</strong> so everyone has the right access.</p>
<p><a href="${FRONTEND_URL}/settings?tab=roles">Manage roles →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Onboarding Day 7 — Explore Reports',
        category: 'onboarding',
        subject: '{{organization_name}}: See your volunteer impact',
        body_html: `<p>Hi {{admin_name}},</p>
<p>You're almost fully set up! <strong>Explore your reporting dashboard</strong> to see volunteer hours and activity.</p>
<p><a href="${FRONTEND_URL}/analytics">View reports →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name']),
      },
      {
        name: 'Feedback Request',
        category: 'feedback',
        subject: 'How is VolunteerFlow working for {{organization_name}}?',
        body_html: `<p>Hi {{admin_name}},</p>
<p>You've been using VolunteerFlow for {{days_active}} days — we'd love to hear how it's going!</p>
<p>It only takes 30 seconds:</p>
<p><a href="${FRONTEND_URL}/dashboard">Share your feedback →</a></p>
<p>— The VolunteerFlow Team</p>`,
        variables: JSON.stringify(['organization_name','admin_name','days_active']),
      },
    ];

    for (const t of templates) {
      await client.query(
        `INSERT INTO email_templates (name, category, subject, body_html, variables)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (name) DO NOTHING`,
        [t.name, t.category, t.subject, t.body_html, t.variables],
      );
    }
    console.log('[DB] Email templates seeded.');
  }

    // ── Materialized view refresh (nightly via pg_cron if extension is present) ─
    await client.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
          PERFORM cron.schedule(
            'refresh-volunteer-metrics',
            '0 3 * * *',
            'REFRESH MATERIALIZED VIEW CONCURRENTLY volunteer_metrics'
          );
          PERFORM cron.schedule(
            'refresh-retention-cohorts',
            '0 4 * * *',
            'REFRESH MATERIALIZED VIEW CONCURRENTLY retention_cohorts'
          );
        END IF;
      END $$
    `);

    // ── Phase 3: Enterprise Security & Compliance ─────────────────────────────

    // Per-org security policy (2FA enforcement, SSO enforcement, session timeout, etc.)
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_security_policy (
        org_id                  TEXT        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        enforce_2fa             BOOLEAN     NOT NULL DEFAULT false,
        enforce_sso             BOOLEAN     NOT NULL DEFAULT false,
        session_timeout_minutes INTEGER     NOT NULL DEFAULT 480,
        ip_allowlist_enabled    BOOLEAN     NOT NULL DEFAULT false,
        device_tracking_enabled BOOLEAN     NOT NULL DEFAULT false,
        field_encryption_enabled BOOLEAN   NOT NULL DEFAULT false,
        data_region             TEXT        NOT NULL DEFAULT 'us',
        max_session_hours       INTEGER     NOT NULL DEFAULT 24,
        updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // CIDR-based IP allowlist — org admins can only access dashboard from these ranges
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_ip_allowlist (
        id          TEXT        PRIMARY KEY,
        org_id      TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        cidr        TEXT        NOT NULL,
        label       TEXT        NOT NULL DEFAULT '',
        created_by  TEXT        NOT NULL DEFAULT '',
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ip_allowlist_org ON org_ip_allowlist(org_id)`);

    // Trusted device registry — track devices that have authenticated
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_devices (
        id             TEXT        PRIMARY KEY,
        org_id         TEXT        NOT NULL,
        user_id        TEXT        NOT NULL,
        fingerprint    TEXT        NOT NULL,
        device_label   TEXT        NOT NULL DEFAULT '',
        user_agent     TEXT        NOT NULL DEFAULT '',
        ip_address     TEXT        NOT NULL DEFAULT '',
        is_trusted     BOOLEAN     NOT NULL DEFAULT false,
        last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_devices_org    ON user_devices(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_user_devices_user   ON user_devices(user_id)`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_user_devices_fp ON user_devices(user_id, fingerprint)`);

    // Force-logout table — JWTs issued before the stored timestamp are rejected
    await client.query(`
      CREATE TABLE IF NOT EXISTS forced_logouts (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        user_id      TEXT,                              -- NULL = force-logout ALL org users
        issued_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),-- JWTs with iat < issued_at are invalid
        reason       TEXT        NOT NULL DEFAULT '',
        triggered_by TEXT        NOT NULL DEFAULT ''
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_forced_logouts_org    ON forced_logouts(org_id, issued_at DESC)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_forced_logouts_user   ON forced_logouts(user_id, issued_at DESC) WHERE user_id IS NOT NULL`);

    // ── Phase 3: Field-level Permissions ──────────────────────────────────────

    // Field-level RBAC matrix — which roles can view/edit which fields on which resource types
    await client.query(`
      CREATE TABLE IF NOT EXISTS field_permissions (
        id            TEXT     PRIMARY KEY,
        org_id        TEXT     NOT NULL,
        resource_type TEXT     NOT NULL,  -- 'volunteer' | 'event' | 'application' | 'hours'
        field_name    TEXT     NOT NULL,
        role_id       TEXT     NOT NULL,
        can_view      BOOLEAN  NOT NULL DEFAULT true,
        can_edit      BOOLEAN  NOT NULL DEFAULT false,
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(org_id, resource_type, field_name, role_id)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_field_perms_org      ON field_permissions(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_field_perms_resource ON field_permissions(org_id, resource_type)`);

    // User access scopes — restrict admins to specific programs/locations
    await client.query(`
      CREATE TABLE IF NOT EXISTS user_access_scopes (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        user_id      TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        scope_type   TEXT        NOT NULL,  -- 'program' | 'location'
        scope_id     TEXT        NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, scope_type, scope_id)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_access_scopes_org  ON user_access_scopes(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_access_scopes_user ON user_access_scopes(user_id)`);

    // ── Phase 3: Approval Workflows ───────────────────────────────────────────

    // Workflow template definitions
    await client.query(`
      CREATE TABLE IF NOT EXISTS approval_workflows (
        id           TEXT        PRIMARY KEY,
        org_id       TEXT        NOT NULL,
        name         TEXT        NOT NULL,
        description  TEXT        NOT NULL DEFAULT '',
        trigger_type TEXT        NOT NULL DEFAULT 'manual',  -- 'manual' | 'application' | 'hours' | 'waiver'
        is_active    BOOLEAN     NOT NULL DEFAULT true,
        created_by   TEXT        NOT NULL DEFAULT '',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_workflows_org ON approval_workflows(org_id)`);

    // Ordered steps within a workflow template
    await client.query(`
      CREATE TABLE IF NOT EXISTS approval_steps (
        id                  TEXT        PRIMARY KEY,
        workflow_id         TEXT        NOT NULL REFERENCES approval_workflows(id) ON DELETE CASCADE,
        org_id              TEXT        NOT NULL,
        step_order          INTEGER     NOT NULL,
        name                TEXT        NOT NULL,
        approver_type       TEXT        NOT NULL DEFAULT 'role',  -- 'role' | 'user' | 'manager' | 'any_admin'
        approver_role_id    TEXT,
        approver_user_id    TEXT,
        sla_hours           INTEGER     NOT NULL DEFAULT 48,
        escalate_after_hours INTEGER    NOT NULL DEFAULT 72,
        escalate_to_user_id TEXT,
        condition_field     TEXT,        -- optional: only run this step if field matches value
        condition_op        TEXT,        -- 'eq' | 'neq' | 'gt' | 'lt' | 'contains'
        condition_value     TEXT,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_steps_workflow ON approval_steps(workflow_id)`);

    // Live workflow instances
    await client.query(`
      CREATE TABLE IF NOT EXISTS approval_requests (
        id              TEXT        PRIMARY KEY,
        org_id          TEXT        NOT NULL,
        workflow_id     TEXT        NOT NULL REFERENCES approval_workflows(id),
        resource_type   TEXT        NOT NULL,   -- 'application' | 'hours' | 'waiver' | 'custom'
        resource_id     TEXT        NOT NULL,
        submitted_by    TEXT        NOT NULL DEFAULT '',
        current_step    INTEGER     NOT NULL DEFAULT 0,
        status          TEXT        NOT NULL DEFAULT 'pending',  -- 'pending' | 'approved' | 'rejected' | 'escalated' | 'cancelled'
        final_decision  TEXT,
        final_note      TEXT        NOT NULL DEFAULT '',
        created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at    TIMESTAMPTZ
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_requests_org      ON approval_requests(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_requests_workflow ON approval_requests(workflow_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_requests_resource ON approval_requests(resource_type, resource_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_requests_status   ON approval_requests(org_id, status)`);

    // Per-step decisions on live instances
    await client.query(`
      CREATE TABLE IF NOT EXISTS approval_request_steps (
        id             TEXT        PRIMARY KEY,
        request_id     TEXT        NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
        step_id        TEXT        NOT NULL REFERENCES approval_steps(id),
        org_id         TEXT        NOT NULL,
        step_order     INTEGER     NOT NULL,
        status         TEXT        NOT NULL DEFAULT 'pending',  -- 'pending' | 'approved' | 'rejected' | 'skipped' | 'escalated'
        assigned_to    TEXT,
        decided_by     TEXT,
        decision_note  TEXT        NOT NULL DEFAULT '',
        due_at         TIMESTAMPTZ,
        decided_at     TIMESTAMPTZ,
        escalated_at   TIMESTAMPTZ,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_req_steps_req    ON approval_request_steps(request_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_req_steps_org    ON approval_request_steps(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_approval_req_steps_assign ON approval_request_steps(assigned_to) WHERE assigned_to IS NOT NULL`);

    // ── Phase 3: White-Label custom domains ───────────────────────────────────

    // Custom domain configuration per org
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_custom_domains (
        org_id           TEXT        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        custom_domain    TEXT        UNIQUE,
        dns_verified     BOOLEAN     NOT NULL DEFAULT false,
        ssl_provisioned  BOOLEAN     NOT NULL DEFAULT false,
        verification_txt TEXT        NOT NULL DEFAULT '',
        status           TEXT        NOT NULL DEFAULT 'pending',  -- 'pending' | 'dns_verified' | 'active' | 'failed'
        last_checked_at  TIMESTAMPTZ,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_custom_domains_domain ON org_custom_domains(custom_domain) WHERE custom_domain IS NOT NULL`);

    // Extend org_settings with branding fields (no-ops if column already exists)
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS white_label_enabled BOOLEAN NOT NULL DEFAULT false`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS custom_font        TEXT    NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS brand_secondary     TEXT    NOT NULL DEFAULT '#6366f1'`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS favicon_url         TEXT    NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS email_logo_url      TEXT    NOT NULL DEFAULT ''`);
    await client.query(`ALTER TABLE org_settings ADD COLUMN IF NOT EXISTS portal_hero_url     TEXT    NOT NULL DEFAULT ''`);

    // ── Automation: no-show tracking column ───────────────────────────────────
    await client.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS no_show_processed BOOLEAN NOT NULL DEFAULT FALSE`);

    // ── Automation System ──────────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS automation_workflows (
        id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id          TEXT NOT NULL,
        name            TEXT NOT NULL,
        description     TEXT,
        is_active       BOOLEAN NOT NULL DEFAULT TRUE,
        trigger_type    TEXT NOT NULL,
        trigger_config  JSONB NOT NULL DEFAULT '{}',
        conditions      JSONB NOT NULL DEFAULT '[]',
        actions         JSONB NOT NULL DEFAULT '[]',
        execution_count INTEGER NOT NULL DEFAULT 0,
        last_executed_at TIMESTAMPTZ,
        created_by      TEXT,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_automation_workflows_org     ON automation_workflows(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_automation_workflows_trigger ON automation_workflows(trigger_type, is_active)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS automation_logs (
        id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id        TEXT NOT NULL,
        workflow_id   TEXT NOT NULL,
        workflow_name TEXT NOT NULL,
        trigger_type  TEXT NOT NULL,
        trigger_data  JSONB NOT NULL DEFAULT '{}',
        status        TEXT NOT NULL CHECK (status IN ('success','failed','partial','skipped')),
        actions_result JSONB NOT NULL DEFAULT '[]',
        error_message TEXT,
        started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        completed_at  TIMESTAMPTZ,
        duration_ms   INTEGER,
        triggered_by  TEXT NOT NULL DEFAULT 'system'
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_automation_logs_org      ON automation_logs(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_automation_logs_workflow  ON automation_logs(workflow_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_automation_logs_started   ON automation_logs(started_at DESC)`);

    // ── AI Scheduling System ──────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_schedule_suggestions (
        id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id          TEXT NOT NULL,
        event_id        TEXT NOT NULL,
        shift_id        TEXT NOT NULL,
        volunteer_id    TEXT NOT NULL,
        confidence      NUMERIC(5,2) NOT NULL DEFAULT 0,
        score_breakdown JSONB NOT NULL DEFAULT '{}',
        conflicts       JSONB NOT NULL DEFAULT '[]',
        reasoning       TEXT,
        status          TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','accepted','rejected','expired')),
        generated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        acted_on_at     TIMESTAMPTZ,
        acted_on_by     TEXT,
        feedback        TEXT
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ai_sched_org_event ON ai_schedule_suggestions(org_id, event_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ai_sched_shift     ON ai_schedule_suggestions(shift_id, status)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ai_sched_volunteer  ON ai_schedule_suggestions(volunteer_id)`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS ai_schedule_feedback (
        id           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id       TEXT NOT NULL,
        suggestion_id TEXT NOT NULL REFERENCES ai_schedule_suggestions(id) ON DELETE CASCADE,
        feedback     TEXT NOT NULL,
        submitted_by TEXT NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // ── Certification Tracking System ─────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS certification_types (
        id                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id            TEXT NOT NULL,
        name              TEXT NOT NULL,
        description       TEXT NOT NULL DEFAULT '',
        issuing_authority TEXT NOT NULL DEFAULT '',
        validity_days     INTEGER,
        is_mandatory      BOOLEAN NOT NULL DEFAULT FALSE,
        alert_days        INTEGER[] NOT NULL DEFAULT '{30,14,7}',
        document_url      TEXT,
        created_by        TEXT NOT NULL,
        created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        is_active         BOOLEAN NOT NULL DEFAULT TRUE
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_cert_types_org ON certification_types(org_id) WHERE is_active = TRUE`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS volunteer_certifications (
        id              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        org_id          TEXT NOT NULL,
        volunteer_id    TEXT NOT NULL,
        cert_type_id    TEXT NOT NULL REFERENCES certification_types(id) ON DELETE CASCADE,
        issue_date      DATE NOT NULL,
        expiry_date     DATE,
        document_url    TEXT,
        document_name   TEXT,
        notes           TEXT NOT NULL DEFAULT '',
        verified        BOOLEAN NOT NULL DEFAULT FALSE,
        verified_by     TEXT,
        verified_at     TIMESTAMPTZ,
        created_by      TEXT NOT NULL,
        created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_certs_org        ON volunteer_certifications(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_certs_volunteer   ON volunteer_certifications(volunteer_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_certs_type       ON volunteer_certifications(cert_type_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_vol_certs_expiry     ON volunteer_certifications(expiry_date) WHERE expiry_date IS NOT NULL`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS certification_alerts_sent (
        id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
        cert_id     TEXT NOT NULL REFERENCES volunteer_certifications(id) ON DELETE CASCADE,
        alert_days  INTEGER NOT NULL,
        channel     TEXT NOT NULL,
        sent_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_cert_alert_dedup ON certification_alerts_sent(cert_id, alert_days, channel)`);

    // ── Onboarding checklist progress ────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS org_onboarding_progress (
        org_id       TEXT        NOT NULL,
        step_id      TEXT        NOT NULL,
        completed    BOOLEAN     NOT NULL DEFAULT FALSE,
        completed_at TIMESTAMPTZ,
        PRIMARY KEY (org_id, step_id)
      )
    `);

    await client.query(`
      ALTER TABLE users
        ADD COLUMN IF NOT EXISTS onboarding_dismissed BOOLEAN NOT NULL DEFAULT FALSE
    `);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ein_number    TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tax_form_path TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_nonprofit      BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS has_501c         BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS tax_exempt       BOOLEAN NOT NULL DEFAULT FALSE`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_poll_token TEXT`);
    await client.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email_poll_expires TIMESTAMPTZ`);

    // Fix: plan column default was 'discover' before billing refactor renamed plans to launch/flow/impact.
    // CREATE TABLE IF NOT EXISTS never updates existing column defaults, so this ALTER is required.
    await client.query(`ALTER TABLE users ALTER COLUMN plan SET DEFAULT 'launch'`);

    // ── Event add-on purchases ─────────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS event_addon_purchases (
        id                   TEXT        PRIMARY KEY,
        org_id               TEXT        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id             TEXT        NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        addon_type           TEXT        NOT NULL,
        addon_name           TEXT        NOT NULL DEFAULT '',
        price_cents          INTEGER     NOT NULL DEFAULT 0,
        currency             TEXT        NOT NULL DEFAULT 'usd',
        purchased_by_user_id TEXT        NOT NULL DEFAULT '',
        payment_status       TEXT        NOT NULL DEFAULT 'pending',
        payment_provider     TEXT,
        provider_payment_id  TEXT,
        status               TEXT        NOT NULL DEFAULT 'purchased',
        plan_tier            TEXT        NOT NULL DEFAULT 'launch',
        purchased_at         TIMESTAMPTZ,
        created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_event_addon UNIQUE (org_id, event_id, addon_type)
      )
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org     ON event_addon_purchases(org_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_event   ON event_addon_purchases(event_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_event_addon_purchases_org_evt ON event_addon_purchases(org_id, event_id)`);
    await client.query(`ALTER TABLE event_addon_purchases ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'launch'`);

    // ── Event add-on intake forms ─────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS event_addon_intake (
        id                        TEXT        PRIMARY KEY,
        purchase_id               TEXT        NOT NULL UNIQUE REFERENCES event_addon_purchases(id) ON DELETE CASCADE,
        contact_name              TEXT        NOT NULL DEFAULT '',
        contact_email             TEXT        NOT NULL DEFAULT '',
        contact_phone             TEXT        NOT NULL DEFAULT '',
        event_goal                TEXT        NOT NULL DEFAULT '',
        estimated_volunteer_count INTEGER,
        support_topics            JSONB       NOT NULL DEFAULT '[]',
        preferred_times           TEXT        NOT NULL DEFAULT '',
        notes                     TEXT        NOT NULL DEFAULT '',
        submitted_at              TIMESTAMPTZ,
        created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    // ── QR brand templates (runtime ALTER for pre-existing databases) ────────────
    await client.query(`CREATE TABLE IF NOT EXISTS qr_brand_templates (
      id TEXT PRIMARY KEY, org_id TEXT NOT NULL DEFAULT 'admin-1',
      name TEXT NOT NULL DEFAULT 'Default', is_default BOOLEAN NOT NULL DEFAULT false,
      logo_src TEXT NOT NULL DEFAULT 'org', logo_url TEXT NOT NULL DEFAULT '',
      logo_size REAL NOT NULL DEFAULT 0.22,
      dot_shape TEXT NOT NULL DEFAULT 'rounded', corner_shape TEXT NOT NULL DEFAULT 'rounded',
      fg_color TEXT NOT NULL DEFAULT '#1e3a5f', bg_color TEXT NOT NULL DEFAULT '#ffffff',
      frame BOOLEAN NOT NULL DEFAULT false, frame_color TEXT NOT NULL DEFAULT '#1e3a5f',
      caption TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_qr_brand_templates_org_id ON qr_brand_templates(org_id)`);
    await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_qr_brand_templates_one_default
      ON qr_brand_templates(org_id) WHERE is_default = true`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS template_id   TEXT`);
    await client.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'qr_codes_template_id_fkey') THEN
        ALTER TABLE qr_codes ADD CONSTRAINT qr_codes_template_id_fkey
          FOREIGN KEY (template_id) REFERENCES qr_brand_templates(id) ON DELETE SET NULL;
      END IF;
    END $$`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS dot_shape     TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS corner_shape  TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_src      TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_url      TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS logo_size     REAL`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame         BOOLEAN`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS frame_color   TEXT`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS caption       TEXT`);
    await client.query(`ALTER TABLE qr_brand_templates ADD COLUMN IF NOT EXISTS silhouette TEXT NOT NULL DEFAULT 'none'`);
    await client.query(`ALTER TABLE qr_codes ADD COLUMN IF NOT EXISTS silhouette TEXT`);
    await client.query(`UPDATE qr_brand_templates
       SET silhouette = CASE dot_shape
                          WHEN 'paw'     THEN 'paw'
                          WHEN 'heart'   THEN 'heart'
                          WHEN 'leaf'    THEN 'leaf'
                          WHEN 'star'    THEN 'star'
                          WHEN 'hexagon' THEN 'shield'
                        END,
           dot_shape  = 'rounded'
       WHERE dot_shape IN ('paw','heart','leaf','star','hexagon')`);
    await client.query(`UPDATE qr_codes
       SET silhouette = CASE dot_shape
                          WHEN 'paw'     THEN 'paw'
                          WHEN 'heart'   THEN 'heart'
                          WHEN 'leaf'    THEN 'leaf'
                          WHEN 'star'    THEN 'star'
                          WHEN 'hexagon' THEN 'shield'
                        END,
           dot_shape  = 'rounded'
       WHERE dot_shape IN ('paw','heart','leaf','star','hexagon')`);

    await runMigrations(client);
    console.log('[DB] Schema ready.');
  } finally {
    client.release();
  }
}

// Also load the staff schema (staff tables must come AFTER customer tables)
async function loadStaffSchema(client) {
  const staffSchemaPath = path.join(__dirname, 'staff/schema.sql');
  if (fs.existsSync(staffSchemaPath)) {
    const staffSql = fs.readFileSync(staffSchemaPath, 'utf8');
    await client.query(staffSql);
  }
}

// initializeDatabase is the canonical startup function (alias kept for compatibility)
const initializeDatabase = initDb;

module.exports = { pool, initDb, initializeDatabase, seedOrgMessageTemplates, seedJobNotifRulesForOrg };
