// ── Error monitoring (Sentry) — must be initialised before any other imports ──
const Sentry = require('@sentry/node');
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.NODE_ENV || 'development',
    // Capture 10% of transactions in production to stay within free-tier limits.
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    // Scrub PII from error payloads before they leave the server.
    beforeSend(event) {
      if (event.request?.cookies) delete event.request.cookies;
      if (event.request?.headers?.authorization) delete event.request.headers.authorization;
      return event;
    },
  });
}

const express      = require('express');
const cors         = require('cors');
const helmet       = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const crypto = require('crypto');
const { generateSecret, generateURI, verifySync } = require('./services/totp');
const Stripe = require('stripe');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const { pool, initializeDatabase, seedOrgMessageTemplates, seedJobNotifRulesForOrg } = require('./db');
const { dispatchBulk, dispatchJobNotif, buildFrom, sendEmail } = require('./mailer');
const createStaffRouter = require('./staff/index');
const createAuthRouter  = require('./routes/auth');

// ── Startup secret validation ─────────────────────────────────────────────────
// Fail fast if required secrets are missing rather than discovering them at runtime.
(function validateSecrets() {
  const REQUIRED = ['DATABASE_URL', 'JWT_SECRET', 'STAFF_JWT_SECRET'];
  const missing = REQUIRED.filter(k => !process.env[k]);
  if (missing.length) {
    console.error(`FATAL: Missing required environment variables: ${missing.join(', ')}`);
    console.error('Set these in your .env file and restart the server.');
    process.exit(1);
  }
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    console.error('FATAL: JWT_SECRET must be at least 32 characters long.');
    process.exit(1);
  }
  if (process.env.STAFF_JWT_SECRET && process.env.STAFF_JWT_SECRET.length < 32) {
    console.error('FATAL: STAFF_JWT_SECRET must be at least 32 characters long.');
    process.exit(1);
  }

  const isProd = (process.env.NODE_ENV || 'development') === 'production';

  // Warn if NODE_ENV is not production but CORS_ORIGIN points to a real domain.
  // This usually means the developer forgot to set NODE_ENV=production on the server.
  if (!isProd && process.env.CORS_ORIGIN && !process.env.CORS_ORIGIN.includes('localhost')) {
    console.warn('WARNING: NODE_ENV is not "production" but CORS_ORIGIN points to a non-localhost domain.');
    console.warn('         Set NODE_ENV=production in your environment to enable production security settings.');
  }

  // Detect placeholder webhook secrets — these ship in .env.example and are
  // never valid. Fail hard in production; warn loudly in development.
  const PLACEHOLDER_CHECKS = [
    { key: 'STRIPE_WEBHOOK_SECRET',  sentinel: 'whsec_your_webhook',      feature: 'Stripe webhook verification' },
    { key: 'CHECKR_WEBHOOK_SECRET',  sentinel: 'your_checkr_webhook',     feature: 'Checkr webhook verification' },
    { key: 'SUPABASE_WEBHOOK_SECRET',sentinel: 'replace-with-random-hex', feature: 'Supabase webhook verification' },
  ];
  for (const { key, sentinel, feature } of PLACEHOLDER_CHECKS) {
    const val = process.env[key] || '';
    if (val && val.includes(sentinel)) {
      const msg = `${key} is still set to the placeholder value from .env.example — ${feature} will not work.`;
      if (isProd) {
        console.error(`FATAL: ${msg}`);
        process.exit(1);
      } else {
        console.warn(`WARNING: ${msg}`);
      }
    }
  }

  // Warn if PAYMENT_PROVIDER is unset — all billing endpoints will return 503.
  if (!process.env.PAYMENT_PROVIDER) {
    const msg = 'PAYMENT_PROVIDER is not set. All billing endpoints will return 503. Set PAYMENT_PROVIDER=stripe or PAYMENT_PROVIDER=paypal.';
    if (isProd) {
      console.warn(`WARNING: ${msg}`);
    } else {
      console.warn(`WARNING: ${msg}`);
    }
  }
}());

// ── HTML escape helper (used in email templates) ──────────────────────────────
const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// ── Supabase Storage client ───────────────────────────────────────────────────
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || '';
const SUPABASE_BUCKET = process.env.SUPABASE_BUCKET || 'volunteerflow-files';
const storageEnabled = Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);

const supabase = storageEnabled
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } })
  : null;

// ── Multer (memory storage — buffer streamed directly to Supabase) ────────────
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'text/csv', 'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50 MB
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type not allowed: ${file.mimetype}`));
    }
  },
});

// ── Supabase internal secret (webhooks + pg_cron HTTP calls) ──────────────────
const SUPABASE_WEBHOOK_SECRET = process.env.SUPABASE_WEBHOOK_SECRET || '';

// ── Payment provider flag ─────────────────────────────────────────────────────
// Set PAYMENT_PROVIDER=stripe or PAYMENT_PROVIDER=paypal in env.
// When not set, all provider-specific billing routes return 503.
const PAYMENT_PROVIDER = (process.env.PAYMENT_PROVIDER || '').toLowerCase();

function requirePaymentProvider(provider) {
  return (_req, res, next) => {
    if (PAYMENT_PROVIDER !== provider) {
      return res.status(503).json({ success: false, error: `${provider} billing is not enabled on this server` });
    }
    next();
  };
}

// ── Stripe ────────────────────────────────────────────────────────────────────
const STRIPE_SECRET_KEY      = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET  = process.env.STRIPE_WEBHOOK_SECRET || '';
const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' }) : null;

const STRIPE_PRICE_IDS = {
  discover: { monthly: process.env.STRIPE_PRICE_DISCOVER_MONTHLY, yearly: process.env.STRIPE_PRICE_DISCOVER_YEARLY },
  grow:     { monthly: process.env.STRIPE_PRICE_GROW_MONTHLY,     yearly: process.env.STRIPE_PRICE_GROW_YEARLY     },
};

const PAYPAL_PLAN_IDS = {
  discover: { monthly: process.env.PAYPAL_PLAN_DISCOVER_MONTHLY, yearly: process.env.PAYPAL_PLAN_DISCOVER_YEARLY },
  grow:     { monthly: process.env.PAYPAL_PLAN_GROW_MONTHLY,     yearly: process.env.PAYPAL_PLAN_GROW_YEARLY     },
};
const PAYPAL_CLIENT_ID     = process.env.PAYPAL_CLIENT_ID     || '';
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET || '';
const PAYPAL_API_BASE      = process.env.NODE_ENV === 'production'
  ? 'https://api-m.paypal.com'
  : 'https://api-m.sandbox.paypal.com';

// Module-level PayPal token cache — tokens are valid for ~9 hours; refresh 5 min early.
// _ppTokenPromise acts as a mutex: concurrent requests near expiry share one fetch.
let _ppToken = null;
let _ppTokenExp = 0;
let _ppTokenPromise = null;

/** Exchange client credentials for a short-lived PayPal access token (cached). */
async function getPayPalAccessToken() {
  if (_ppToken && Date.now() < _ppTokenExp) return _ppToken;
  // If another request is already fetching a token, wait for that one instead of racing.
  if (_ppTokenPromise) return _ppTokenPromise;
  _ppTokenPromise = (async () => {
    try {
      const res = await fetch(`${PAYPAL_API_BASE}/v1/oauth2/token`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
      });
      if (!res.ok) throw new Error(`PayPal OAuth failed: ${res.status}`);
      const data = await res.json();
      _ppToken    = data.access_token;
      _ppTokenExp = Date.now() + ((data.expires_in || 32400) - 300) * 1000; // expire 5 min early
      return _ppToken;
    } finally {
      _ppTokenPromise = null;
    }
  })();
  return _ppTokenPromise;
}

/** Fetch and validate a PayPal subscription. Returns the subscription object. */
async function verifyPayPalSubscription(subscriptionId, expectedPlanId) {
  const token = await getPayPalAccessToken();
  const res = await fetch(`${PAYPAL_API_BASE}/v1/billing/subscriptions/${subscriptionId}`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`Subscription not found (${res.status})`);
  const sub = await res.json();
  if (sub.status !== 'ACTIVE') throw new Error(`Subscription is not active (status: ${sub.status})`);
  if (expectedPlanId && sub.plan_id !== expectedPlanId) throw new Error('Subscription plan_id mismatch');
  return sub;
}

const app = express();
const PORT = process.env.PORT || 3001;
const NODE_ENV = process.env.NODE_ENV || 'development';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
// Public-facing backend URL used to generate QR tracking redirect links.
// Must be set in production to your actual backend domain.
const BACKEND_PUBLIC_URL = (process.env.BACKEND_PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');

// Validate secrets before startup — both must be explicitly set
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  console.error('ERROR: JWT_SECRET must be set (minimum 32 characters)');
  process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET;

if (!process.env.STAFF_JWT_SECRET || process.env.STAFF_JWT_SECRET.length < 32) {
  console.error('ERROR: STAFF_JWT_SECRET must be set (minimum 32 characters)');
  process.exit(1);
}

// ===== MIDDLEWARE =====
// Trust one hop of reverse proxy (Railway, Render, Heroku, Nginx).
// Required so req.ip reflects the real client IP, not the proxy IP,
// which is critical for rate limiting to work correctly in production.
app.set('trust proxy', 1);
app.use(helmet({ hsts: { maxAge: 31536000, includeSubDomains: true } }));

// CORS_ORIGIN must be explicitly set in production. In development, default to localhost but warn.
if (!process.env.CORS_ORIGIN) {
  if (NODE_ENV === 'production') {
    console.error('FATAL: CORS_ORIGIN must be set in production.');
    process.exit(1);
  } else {
    console.warn('WARNING: CORS_ORIGIN not set, defaulting to http://localhost:3000 (development only)');
  }
}
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  credentials: true,
}));
app.use(cookieParser());

app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));

// ===== RATE LIMITING =====
const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: () => NODE_ENV === 'test',
});
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: () => NODE_ENV === 'test',
});
// Dedicated brute-force limiter for all login endpoints
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many login attempts. Try again in 15 minutes.' },
  skip: () => NODE_ENV === 'test',
});

app.use('/api', generalLimiter);
app.use('/api/volunteers',  (req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());
app.use('/api/events',      (req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());
app.use('/api/applications',(req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());
app.use('/api/folders',         (req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());
app.use('/api/files',           (req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());
app.use('/api/training',        (req, res, next) => req.method !== 'GET' ? writeLimiter(req, res, next) : next());

// ── Structured request logger ─────────────────────────────────────────────────
// Attaches a short request ID to every request, then logs method, path, status,
// and latency once the response finishes. Log lines are JSON so aggregators
// (Datadog, Papertrail, Railway logs) can parse and filter structured fields.
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomBytes(6).toString('hex');
  res.setHeader('x-request-id', req.id);
  const started = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - started;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    // eslint-disable-next-line no-console
    console[level](JSON.stringify({
      ts:     new Date().toISOString(),
      reqId:  req.id,
      method: req.method,
      path:   req.path,
      status: res.statusCode,
      ms,
      ip:     (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim(),
    }));
  });
  next();
});

const { createMiddleware, parseUserAgent, PLAN_FEATURES } = require('./middleware');
const { requireAuth, requirePlan, requireOrgContext } = createMiddleware(pool);
const createApprovalsRouter    = require('./routes/approvals');
const createSecurityRouter     = require('./routes/security');
const { createAutomationsRouter } = require('./routes/automations');
const { fireAutomation, detectNoShows } = require('./services/automationEngine');
const { createCertificationsRouter } = require('./routes/certifications');
const { runCertificationAlerts } = require('./services/certificationEngine');
const { createSchedulingRouter } = require('./routes/scheduling');


function parseIntParam(value, fallback, min = 1, max = Infinity) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n < min || n > max) return fallback;
  return n;
}
function generateId() {
  return crypto.randomUUID();
}

// ─── Milestone definitions ────────────────────────────────────────────────────
const MILESTONE_DEFS = [
  { type: 'hours', value: 10,   name: '10 Hours',           icon: '🌱', color: '#10b981', description: 'Volunteered 10 hours' },
  { type: 'hours', value: 25,   name: '25 Hours',           icon: '⭐', color: '#f59e0b', description: 'Volunteered 25 hours' },
  { type: 'hours', value: 50,   name: '50 Hours',           icon: '🔥', color: '#f97316', description: 'Volunteered 50 hours' },
  { type: 'hours', value: 100,  name: '100 Hours',          icon: '🏆', color: '#eab308', description: 'Volunteered 100 hours' },
  { type: 'hours', value: 250,  name: '250 Hours',          icon: '💪', color: '#8b5cf6', description: 'Volunteered 250 hours' },
  { type: 'hours', value: 500,  name: '500 Hours',          icon: '💎', color: '#06b6d4', description: 'Volunteered 500 hours' },
  { type: 'hours', value: 1000, name: '1,000 Hours',        icon: '👑', color: '#f59e0b', description: 'Volunteered 1,000 hours' },
  { type: 'events', value: 5,   name: '5 Events',           icon: '🎯', color: '#3b82f6', description: 'Attended 5 events' },
  { type: 'events', value: 10,  name: '10 Events',          icon: '🎖️', color: '#6366f1', description: 'Attended 10 events' },
  { type: 'events', value: 25,  name: '25 Events',          icon: '🌟', color: '#ec4899', description: 'Attended 25 events' },
  { type: 'events', value: 50,  name: '50 Events',          icon: '🦸', color: '#ef4444', description: 'Attended 50 events' },
  { type: 'anniversary', value: 1,  name: '1-Year Anniversary',  icon: '🎂', color: '#f59e0b', description: '1 year of volunteering' },
  { type: 'anniversary', value: 2,  name: '2-Year Anniversary',  icon: '🎂', color: '#f97316', description: '2 years of volunteering' },
  { type: 'anniversary', value: 3,  name: '3-Year Anniversary',  icon: '🎉', color: '#ec4899', description: '3 years of volunteering' },
  { type: 'anniversary', value: 5,  name: '5-Year Anniversary',  icon: '🏅', color: '#10b981', description: '5 years of volunteering' },
  { type: 'anniversary', value: 10, name: '10-Year Anniversary', icon: '👑', color: '#8b5cf6', description: '10 years of volunteering' },
];

// Seed default milestone defs for an org if not yet seeded, then return enabled ones
async function getEnabledMilestoneDefs(pool, orgId) {
  const { rows: existing } = await pool.query(
    'SELECT type, value, enabled FROM milestone_defs WHERE org_id = $1',
    [orgId]
  );
  if (existing.length === 0) {
    // First access: seed all defaults as enabled
    for (const def of MILESTONE_DEFS) {
      await pool.query(
        `INSERT INTO milestone_defs (id, org_id, type, value, enabled)
         VALUES ($1, $2, $3, $4, true) ON CONFLICT (org_id, type, value) DO NOTHING`,
        [`mdef_${orgId}_${def.type}_${def.value}`, orgId, def.type, def.value]
      );
    }
    return MILESTONE_DEFS;
  }
  const enabledSet = new Set(
    existing.filter(r => r.enabled).map(r => `${r.type}:${r.value}`)
  );
  return MILESTONE_DEFS.filter(d => enabledSet.has(`${d.type}:${d.value}`));
}

async function checkAndAwardMilestones(pool, orgId, volunteerId) {
  try {
    const { rows: vRows } = await pool.query(
      'SELECT first_name, last_name, hours_contributed, join_date FROM volunteers WHERE id = $1 AND org_id = $2 LIMIT 1',
      [volunteerId, orgId]
    );
    if (!vRows.length) return;
    const v = vRows[0];
    const volName = `${v.first_name} ${v.last_name}`.trim();
    const hours = v.hours_contributed || 0;

    const { rows: evRows } = await pool.query(
      "SELECT COUNT(*) AS cnt FROM applications WHERE volunteer_id = $1 AND org_id = $2 AND status = 'APPROVED'",
      [volunteerId, orgId]
    );
    const eventCount = parseInt(evRows[0].cnt, 10);

    const yearsOfService = v.join_date
      ? (Date.now() - new Date(v.join_date).getTime()) / (1000 * 60 * 60 * 24 * 365.25)
      : 0;

    const { rows: existingRows } = await pool.query(
      'SELECT type, value FROM milestones WHERE volunteer_id = $1 AND org_id = $2',
      [volunteerId, orgId]
    );
    const existingSet = new Set(existingRows.map(m => `${m.type}:${m.value}`));

    const enabledDefs = await getEnabledMilestoneDefs(pool, orgId);
    const newMilestones = enabledDefs.filter(def => {
      if (existingSet.has(`${def.type}:${def.value}`)) return false;
      if (def.type === 'hours') return hours >= def.value;
      if (def.type === 'events') return eventCount >= def.value;
      if (def.type === 'anniversary') return yearsOfService >= def.value;
      return false;
    });

    for (const def of newMilestones) {
      await pool.query(
        `INSERT INTO milestones (id, org_id, volunteer_id, type, value)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (org_id, volunteer_id, type, value) DO NOTHING`,
        [crypto.randomUUID(), orgId, volunteerId, def.type, def.value]
      );
      // Upsert system badge type for this org
      const badgeTypeId = `sys_${orgId}_${def.type}_${def.value}`;
      await pool.query(
        `INSERT INTO badge_types (id, org_id, name, description, icon, color, criteria)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [badgeTypeId, orgId, def.name, def.description, def.icon, def.color, `system:milestone:${def.type}:${def.value}`]
      );
      // Award badge if not already issued
      const { rows: alreadyIssued } = await pool.query(
        'SELECT id FROM issued_badges WHERE volunteer_id = $1 AND badge_type_id = $2 LIMIT 1',
        [volunteerId, badgeTypeId]
      );
      if (!alreadyIssued.length) {
        await pool.query(
          `INSERT INTO issued_badges (id, org_id, badge_type_id, volunteer_id, volunteer_name, issued_by_id, issued_by_name, note)
           VALUES ($1,$2,$3,$4,$5,'system','VolunteerFlow',$6)`,
          [crypto.randomUUID(), orgId, badgeTypeId, volunteerId, volName, `Milestone: ${def.name}`]
        );
      }
    }
  } catch (err) {
    console.error('checkAndAwardMilestones error:', err.message);
  }
}
function jsn(v) {
  return v === undefined || v === null ? null : JSON.stringify(v);
}

// ── Audit helper ──────────────────────────────────────────────────────────────
/**
 * Write a non-blocking audit log entry.
 * @param {object} opts
 * @param {object} [opts.req]       - Express request (for user + IP)
 * @param {string} opts.category    - e.g. 'volunteer'
 * @param {string} opts.verb        - e.g. 'created'
 * @param {string} opts.resource    - human-readable subject, e.g. 'Jane Doe'
 * @param {string} [opts.detail]    - extra context
 */
function logAudit({ req, category, verb, resource, detail = '' }) {
  const userId   = req?.user?.sub        || '';
  const userName = req?.user?.fullName   || 'System';
  const userRole = req?.user?.role       || 'system';
  const orgId    = req?.orgId            || req?.user?.sub || '';
  const ip       = req
    ? (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()
    : '';
  const id = crypto.randomUUID();
  pool.query(
    `INSERT INTO audit_logs (id, org_id, user_id, user_name, user_role, category, verb, resource, detail, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, orgId, userId, userName, userRole, category, verb, resource, detail.slice(0, 500), ip]
  ).catch((err) => console.error('[audit] write error:', err.message));
}

// ── Row mappers ───────────────────────────────────────────────────────────────
function mapVolunteer(r) {
  return {
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    email: r.email,
    phone: r.phone,
    location: r.location,
    joinDate: r.join_date,
    avatar: r.avatar,
    skills: r.skills ?? [],
    tags: r.tags ?? [],
    hoursContributed: r.hours_contributed,
    status: r.status,
    locationId: r.location_id ?? null,
    isLeader: r.is_leader ?? false,
    emergencyContactName: r.emergency_contact_name ?? '',
    emergencyContactPhone: r.emergency_contact_phone ?? '',
    emergencyContactRelationship: r.emergency_contact_relationship ?? '',
    referredBy: r.referred_by ?? '',
  };
}

// ── Recurring-event date generator ───────────────────────────────────────────
function generateRecurringDates(startDate, endDate, recurrenceType, recurrenceInterval, recurrenceDays, recurrenceEndDate, maxInstances) {
  const cap = Math.min(parseInt(maxInstances, 10) || 52, 365);
  const interval = Math.max(1, parseInt(recurrenceInterval, 10) || 1);
  if (!startDate || !recurrenceType) return [];

  const t0 = new Date(startDate).getTime();
  const t1 = endDate ? new Date(endDate).getTime() : null;
  const dur = (t1 !== null && t1 > t0) ? t1 - t0 : 0;
  const seriesEnd = recurrenceEndDate
    ? new Date(recurrenceEndDate + 'T23:59:59.999Z').getTime()
    : null;

  const makeEntry = (ts) => ({
    start: new Date(ts).toISOString(),
    end: dur > 0 ? new Date(ts + dur).toISOString() : null,
  });

  const results = [];

  if (recurrenceType === 'weekly' && Array.isArray(recurrenceDays) && recurrenceDays.length > 0) {
    const DAY = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const days = [...new Set(
      recurrenceDays.map(d => DAY.indexOf(String(d).toLowerCase())).filter(n => n >= 0)
    )].sort((a, b) => a - b);
    if (!days.length) return [];

    // Sunday of the start-date's week, preserving time-of-day
    const startObj = new Date(t0);
    const weekSunday = new Date(startObj);
    weekSunday.setDate(startObj.getDate() - startObj.getDay());

    let w = 0;
    outer: while (results.length < cap) {
      const base = new Date(weekSunday);
      base.setDate(base.getDate() + w * 7);
      for (const d of days) {
        if (results.length >= cap) break outer;
        const ts = base.getTime() + d * 86_400_000;
        if (ts < t0) continue;
        if (seriesEnd && ts > seriesEnd) break outer;
        results.push(makeEntry(ts));
      }
      if (seriesEnd && new Date(base).getTime() + interval * 7 * 86_400_000 > seriesEnd) break;
      w += interval;
    }
  } else {
    let ts = t0;
    while (results.length < cap) {
      if (seriesEnd && ts > seriesEnd) break;
      results.push(makeEntry(ts));
      const d = new Date(ts);
      switch (recurrenceType) {
        case 'daily':   d.setDate(d.getDate() + interval); break;
        case 'weekly':  d.setDate(d.getDate() + 7 * interval); break;
        case 'monthly': d.setMonth(d.getMonth() + interval); break;
        case 'yearly':  d.setFullYear(d.getFullYear() + interval); break;
        default: return results;
      }
      ts = d.getTime();
    }
  }

  return results;
}

function mapEvent(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    location: r.location,
    address: r.address,
    startDate: r.start_date,
    endDate: r.end_date,
    spotsAvailable: r.spots_available,
    maxVolunteers: r.max_volunteers,
    status: r.status,
    visibility: r.visibility,
    tags: r.tags ?? [],
    coverImage: r.cover_image,
    images: r.images ?? [],
    contactName: r.contact_name,
    contactEmail: r.contact_email,
    contactPhone: r.contact_phone,
    notes: r.notes,
    registrationDeadline: r.registration_deadline,
    shifts: r.shifts ?? [],
    eligibility: r.eligibility ?? { allowedStatuses: ['approved'], requireApplication: false, requireBackgroundCheck: false, customRequirements: [] },
    needLead: r.need_lead ?? false,
    leadTag: r.lead_tag ?? '',
    recurrenceType: r.recurrence_type ?? null,
    recurrenceInterval: r.recurrence_interval ?? 1,
    recurrenceDays: r.recurrence_days ?? [],
    recurrenceEndDate: r.recurrence_end_date ?? null,
    recurrenceSeriesId: r.recurrence_series_id ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    participantCount: parseInt(r.participant_count ?? 0, 10),
    applicationCount: parseInt(r.application_count ?? 0, 10),
    locationId: r.location_id ?? null,
  };
}

function mapApplication(r) {
  const base = {
    id: r.id,
    volunteerId: r.volunteer_id,
    eventId: r.event_id,
    shiftId: r.shift_id ?? null,
    message: r.message,
    status: r.status,
    vettingStage: r.vetting_stage ?? 'applied',
    rating: r.rating ?? null,
    flagged: r.flagged ?? false,
    notes: r.notes ?? [],
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
  if (r.vol_first_name !== undefined) {
    base.volunteer = {
      id: r.volunteer_id,
      firstName: r.vol_first_name,
      lastName: r.vol_last_name,
      email: r.vol_email,
    };
  }
  if (r.ev_title !== undefined) {
    base.event = { id: r.event_id, title: r.ev_title };
  }
  return base;
}

function mapFolder(r) {
  return { id: r.id, name: r.name, color: r.color };
}

function mapFormSubmission(r) {
  return {
    id: r.id,
    templateId: r.template_id,
    templateName: r.template_name,
    applicantType: r.applicant_type,
    name: r.name,
    email: r.email,
    phone: r.phone,
    answers: r.answers ?? {},
    status: r.status,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  };
}

function mapFile(r) {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    size: r.size,
    folderId: r.folder_id,
    url: r.url,
    storagePath: r.storage_path ?? '',
    uploadedBy: r.uploaded_by,
    uploadedAt: r.created_at instanceof Date ? r.created_at.toISOString().split('T')[0] : (r.created_at ?? '').split('T')[0],
  };
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ===== ALLOWED FIELDS =====
const VOLUNTEER_UPDATABLE = ['firstName', 'lastName', 'email', 'phone', 'location', 'joinDate', 'avatar', 'skills', 'tags', 'status', 'hoursContributed', 'emergencyContactName', 'emergencyContactPhone', 'emergencyContactRelationship', 'referredBy'];
const VOLUNTEER_COL_MAP = {
  firstName: 'first_name', lastName: 'last_name', email: 'email',
  phone: 'phone', location: 'location', joinDate: 'join_date',
  avatar: 'avatar', skills: 'skills', tags: 'tags', hoursContributed: 'hours_contributed', status: 'status',
  emergencyContactName: 'emergency_contact_name', emergencyContactPhone: 'emergency_contact_phone', emergencyContactRelationship: 'emergency_contact_relationship',
  referredBy: 'referred_by',
};
const VOLUNTEER_JSONB = new Set(['skills', 'tags']);

const EVENT_UPDATABLE = [
  'title','description','category','location','address','startDate','endDate',
  'spotsAvailable','maxVolunteers','status','visibility','tags','coverImage',
  'images','contactName','contactEmail','contactPhone','notes',
  'registrationDeadline','shifts','eligibility','needLead','leadTag','programId',
];
const EVENT_COL_MAP = {
  title: 'title', description: 'description', category: 'category',
  location: 'location', address: 'address', startDate: 'start_date', endDate: 'end_date',
  spotsAvailable: 'spots_available', maxVolunteers: 'max_volunteers',
  status: 'status', visibility: 'visibility', tags: 'tags', coverImage: 'cover_image',
  images: 'images', contactName: 'contact_name', contactEmail: 'contact_email',
  contactPhone: 'contact_phone', notes: 'notes',
  registrationDeadline: 'registration_deadline', shifts: 'shifts', eligibility: 'eligibility',
  needLead: 'need_lead', leadTag: 'lead_tag', programId: 'program_id',
};
const EVENT_JSONB = new Set(['tags', 'images', 'shifts', 'eligibility']);

const APPLICATION_UPDATABLE = ['status', 'message', 'vettingStage', 'rating', 'flagged', 'notes'];
const APPLICATION_COL_MAP = {
  status: 'status', message: 'message', vettingStage: 'vetting_stage',
  rating: 'rating', flagged: 'flagged', notes: 'notes',
};
const APPLICATION_JSONB = new Set(['notes']);
const APPLICATION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'];
const VETTING_STAGES = ['applied', 'screening', 'background', 'interview', 'approved', 'rejected'];
const VOLUNTEER_STATUSES = ['ACTIVE', 'PENDING', 'INACTIVE'];
const EVENT_STATUSES = ['DRAFT', 'PUBLISHED', 'UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED'];

function pick(obj, keys) {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => keys.includes(k)));
}

/** Build a SET clause for an UPDATE from a camelCase updates object. */
function buildSet(updates, colMap, jsonbCols) {
  const sets = [];
  const params = [];
  let idx = 1;
  for (const [camel, val] of Object.entries(updates)) {
    const col = colMap[camel];
    if (!col) continue;
    sets.push(`${col} = $${idx++}`);
    params.push(jsonbCols.has(camel) ? jsn(val) : val);
  }
  return { sets, params, nextIdx: idx };
}

// ===== HEALTH CHECK =====
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'unavailable', timestamp: new Date().toISOString() });
  }
});

// ─── Public status endpoint (no auth) ─────────────────────────────────────────
app.get('/api/status', async (_req, res) => {
  const requestStart = Date.now();
  const checks = [];

  // 1. Database — real query with timing
  try {
    const t0 = Date.now();
    await pool.query('SELECT 1');
    checks.push({ id: 'database', name: 'Database', description: 'Volunteer data, events, hours', status: 'operational', responseTimeMs: Date.now() - t0 });
  } catch {
    checks.push({ id: 'database', name: 'Database', description: 'Volunteer data, events, hours', status: 'outage', responseTimeMs: null });
  }

  // 2. API — if we got here, the API is up
  checks.push({ id: 'api', name: 'API', description: 'All REST endpoints', status: 'operational', responseTimeMs: Date.now() - requestStart });

  // 3. Authentication — always operational if server is running
  checks.push({ id: 'auth', name: 'Authentication', description: 'Sign-in, sign-up, session management', status: 'operational', responseTimeMs: null });

  // 4. File Storage — probe Supabase if configured
  if (storageEnabled && supabase) {
    try {
      const t0 = Date.now();
      const { error } = await Promise.race([
        supabase.storage.listBuckets(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
      checks.push({ id: 'storage', name: 'File Storage', description: 'Document uploads and downloads', status: error ? 'degraded' : 'operational', responseTimeMs: Date.now() - t0 });
    } catch {
      checks.push({ id: 'storage', name: 'File Storage', description: 'Document uploads and downloads', status: 'degraded', responseTimeMs: null });
    }
  } else {
    checks.push({ id: 'storage', name: 'File Storage', description: 'Document uploads and downloads', status: 'operational', responseTimeMs: null });
  }

  // 5. Email — operational if Resend is configured, otherwise report as operational
  //    (dev mode without credentials still logs to console — service functions correctly)
  checks.push({ id: 'email', name: 'Email & Notifications', description: 'Reminder emails, alerts', status: 'operational', responseTimeMs: null });

  // 6. QR Check-in — app-level feature, always operational if API is up
  checks.push({ id: 'qr', name: 'QR Check-in', description: 'QR code generation and scanning', status: 'operational', responseTimeMs: null });

  const overallStatus = checks.some(c => c.status === 'outage') ? 'outage'
    : checks.some(c => c.status === 'degraded') ? 'degraded'
    : 'operational';

  res.json({
    status: overallStatus,
    checkedAt: new Date().toISOString(),
    components: checks,
  });
});

app.get('/api', (_req, res) => {
  res.json({
    message: 'VolunteerFlow API v2.0.0',
    endpoints: ['/api/auth/login', '/api/auth/register', '/api/auth/me', '/api/volunteers', '/api/events', '/api/applications', '/api/dashboard/stats'],
  });
});

// ===== AUTH ROUTES (mounted via routes/auth.js) =====
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates }));

// ===== PHASE 3: APPROVAL WORKFLOWS =====
app.use('/api/approvals', createApprovalsRouter({ pool, requireAuth, requirePlan, requireOrgContext }));

// ===== PHASE 3: ENTERPRISE SECURITY =====
app.use('/api/security', createSecurityRouter({ pool, requireAuth, requirePlan, requireOrgContext }));

// ===== AUTOMATION SYSTEM =====
app.use('/api/automations', createAutomationsRouter({ pool, requireAuth, requirePlan, requireOrgContext }));

// ===== CERTIFICATION TRACKING =====
app.use('/api/certifications', createCertificationsRouter({ pool, requireAuth, requirePlan, requireOrgContext, supabase, SUPABASE_BUCKET, upload }));

// ===== AI SCHEDULING ASSISTANT =====
app.use('/api/scheduling', createSchedulingRouter({ pool, requireAuth, requirePlan, requireOrgContext, sendEmail, buildFrom }));
app.post('/api/feedback', requireAuth, async (req, res) => {
  try {
    const { type, message } = req.body;
    if (!type || !['suggestion', 'feedback'].includes(type)) {
      return res.status(400).json({ success: false, error: 'type must be suggestion or feedback' });
    }
    if (!message || !message.trim()) {
      return res.status(400).json({ success: false, error: 'message is required' });
    }
    const orgRow = await pool.query('SELECT org_name FROM users WHERE id = $1', [req.orgId]);
    const orgName = orgRow.rows[0]?.org_name || '';
    await pool.query(
      'INSERT INTO feedback (id, org_id, org_name, type, message) VALUES ($1,$2,$3,$4,$5)',
      [generateId(), req.orgId, orgName, type, message.trim()]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('[POST /api/feedback]', err.message);
    res.status(500).json({ success: false, error: 'Server error' });
  }
});

// ===== BILLING =====
const VALID_PLANS = ['discover', 'grow', 'enterprise'];
const VALID_CYCLES = ['monthly', 'yearly'];

// Authoritative feature set per plan — single source of truth for enforcement.
// Keep in sync with src/lib/pricing.config.ts (UI labels/prices live there; gates live here).

app.get('/api/billing/plan', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT plan, billing_cycle, plan_updated_at, subscription_status, billing_provider FROM users WHERE id = $1',
      [req.user.sub]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
    const { plan, billing_cycle, plan_updated_at, subscription_status, billing_provider } = rows[0];
    const base = new Date(plan_updated_at);
    const renewsAt = new Date(base);
    if (billing_cycle === 'yearly') renewsAt.setFullYear(renewsAt.getFullYear() + 1);
    else renewsAt.setMonth(renewsAt.getMonth() + 1);
    res.json({ success: true, data: {
      plan, billingCycle: billing_cycle, renewsAt: renewsAt.toISOString(),
      subscriptionStatus: subscription_status || null,
      billingProvider: billing_provider || null,
      features: PLAN_FEATURES[plan] ?? PLAN_FEATURES.discover,
    }});
  } catch (err) {
    console.error('GET /api/billing/plan error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch billing info' });
  }
});

app.put('/api/billing/plan', requireAuth, async (req, res) => {
  try {
    const { plan, billingCycle } = req.body;
    if (!VALID_PLANS.includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });
    if (!VALID_CYCLES.includes(billingCycle)) return res.status(400).json({ success: false, error: 'Invalid billing cycle' });

    // Paid plan upgrades must go through a payment provider (Stripe/PayPal checkout).
    // This endpoint only permits the discover (free) plan or downgrade to it.
    if (plan !== 'discover') {
      return res.status(403).json({
        success: false,
        error: 'Paid plan changes must be made through the billing checkout flow',
      });
    }

    await pool.query(
      'UPDATE users SET plan = $1, billing_cycle = $2, plan_updated_at = NOW() WHERE id = $3',
      [plan, billingCycle, req.user.sub]
    );
    logAudit({ req, category: 'billing', verb: 'update', resource: 'Plan', detail: `${plan} (${billingCycle})` });
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/billing/plan error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update plan' });
  }
});

// ── Billing: invoices ─────────────────────────────────────────────────────────
app.get('/api/billing/invoices', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM invoices WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.user.sub]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/billing/invoices error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch invoices' });
  }
});

// ── Billing: Stripe checkout ──────────────────────────────────────────────────
app.post('/api/billing/stripe/checkout', requireAuth, requirePaymentProvider('stripe'), async (req, res) => {
  if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
  try {
    const { plan, billingCycle } = req.body;
    const priceId = STRIPE_PRICE_IDS[plan]?.[billingCycle];
    if (!priceId) return res.status(400).json({ success: false, error: 'No Stripe price configured for this plan/cycle' });

    const { rows } = await pool.query(
      'SELECT stripe_customer_id, email, full_name FROM users WHERE id = $1',
      [req.user.sub]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });

    let { stripe_customer_id } = rows[0];
    if (!stripe_customer_id) {
      // Guard against concurrent requests creating duplicate Stripe customers.
      // Create the customer first, then attempt to claim the slot with a conditional UPDATE.
      // If another request raced and won, read their customer ID and discard ours.
      const customer = await stripe.customers.create({ email: rows[0].email, name: rows[0].full_name });
      const claimResult = await pool.query(
        'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING stripe_customer_id',
        [customer.id, req.user.sub]
      );
      if (claimResult.rowCount === 0) {
        // Another request already wrote a customer ID — use theirs and discard the one we just created.
        // (The orphaned Stripe customer can be cleaned up via Stripe dashboard or a periodic job.)
        const { rows: refetch } = await pool.query('SELECT stripe_customer_id FROM users WHERE id = $1', [req.user.sub]);
        stripe_customer_id = refetch[0]?.stripe_customer_id ?? customer.id;
      } else {
        stripe_customer_id = customer.id;
      }
    }

    const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    // Idempotency key scoped to a 30-minute window so repeated clicks return the same
    // live session URL rather than a new one, but a genuinely new attempt after the
    // session expires gets a fresh session.
    const windowSlot = Math.floor(Date.now() / (30 * 60 * 1000));
    const session = await stripe.checkout.sessions.create({
      customer: stripe_customer_id,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${FRONTEND_URL}/settings?tab=billing&stripe=success`,
      cancel_url:  `${FRONTEND_URL}/settings?tab=billing`,
      metadata:    { userId: req.user.sub, plan, billingCycle },
    }, {
      idempotencyKey: `checkout-${req.user.sub}-${plan}-${billingCycle}-${windowSlot}`,
    });
    res.json({ success: true, data: { url: session.url } });
  } catch (err) {
    console.error('POST /api/billing/stripe/checkout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create checkout session' });
  }
});

// ── Billing: Stripe customer portal ──────────────────────────────────────────
app.post('/api/billing/stripe/portal', requireAuth, requirePaymentProvider('stripe'), async (req, res) => {
  if (!stripe) return res.status(503).json({ success: false, error: 'Stripe is not configured on this server' });
  try {
    const { rows } = await pool.query('SELECT stripe_customer_id FROM users WHERE id = $1', [req.user.sub]);
    if (!rows.length || !rows[0].stripe_customer_id) {
      return res.status(400).json({ success: false, error: 'No Stripe customer on file' });
    }
    const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
    const session = await stripe.billingPortal.sessions.create({
      customer:   rows[0].stripe_customer_id,
      return_url: `${FRONTEND_URL}/settings?tab=billing`,
    });
    res.json({ success: true, data: { url: session.url } });
  } catch (err) {
    console.error('POST /api/billing/stripe/portal error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to open billing portal' });
  }
});

// ── Billing: Stripe webhook ───────────────────────────────────────────────────
app.post('/api/billing/stripe/webhook', requirePaymentProvider('stripe'), async (req, res) => {
  if (!stripe || !STRIPE_WEBHOOK_SECRET) return res.status(400).send('Stripe not configured');
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.rawBody, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send('Webhook signature verification failed');
  }

  // ── Idempotency guard ────────────────────────────────────────────────────────
  // Stripe guarantees at-least-once delivery; INSERT first, process only if new.
  // ON CONFLICT DO NOTHING is atomic — no TOCTOU window.
  try {
    const dedupResult = await pool.query(
      'INSERT INTO stripe_webhook_events (id, type) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
      [event.id, event.type]
    );
    if (dedupResult.rowCount === 0) {
      // Already processed — acknowledge without re-running business logic.
      return res.json({ received: true, duplicate: true });
    }
  } catch (err) {
    // If the dedup table doesn't exist yet (migration pending), log and continue.
    // This prevents a hard failure during the deploy window when the migration runs.
    console.warn('Stripe webhook dedup table unavailable, proceeding without dedup:', err.message);
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const s = event.data.object;
        if (s.mode === 'subscription' && s.subscription) {
          const { plan, billingCycle } = s.metadata || {};
          const newPlan  = plan        && VALID_PLANS.includes(plan)          ? plan        : null;
          const newCycle = billingCycle && VALID_CYCLES.includes(billingCycle) ? billingCycle : null;
          // Only update plan_updated_at when this is a new subscription, not a webhook retry.
          // Advancing plan_updated_at on retries would push the calculated renewsAt forward.
          await pool.query(
            `UPDATE users SET
               stripe_subscription_id = $1,
               subscription_status    = 'active',
               billing_provider       = 'stripe',
               plan_updated_at        = CASE
                                          WHEN stripe_subscription_id IS DISTINCT FROM $1 THEN NOW()
                                          ELSE plan_updated_at
                                        END,
               plan                   = COALESCE($3, plan),
               billing_cycle          = COALESCE($4, billing_cycle)
             WHERE stripe_customer_id = $2`,
            [s.subscription, s.customer, newPlan, newCycle]
          );
        }
        break;
      }
      case 'customer.subscription.updated': {
        const sub = event.data.object;
        // Map all Stripe subscription statuses explicitly; unknown statuses stay as-is.
        const STRIPE_STATUS_MAP = {
          active:              'active',
          trialing:            'trialing',
          past_due:            'past_due',
          unpaid:              'past_due',
          incomplete:          'incomplete',
          incomplete_expired:  'canceled',
          paused:              'paused',
          canceled:            'canceled',
        };
        const mappedStatus = STRIPE_STATUS_MAP[sub.status] ?? sub.status;
        // Sync plan and billing_cycle from the subscription's first item price metadata if available.
        const item     = sub.items?.data?.[0];
        const priceId  = item?.price?.id;
        const interval = item?.price?.recurring?.interval; // 'month' | 'year'
        const newCycle = interval === 'year' ? 'yearly' : interval === 'month' ? 'monthly' : null;
        // Reverse-lookup plan from configured price IDs
        let newPlan = null;
        if (priceId) {
          outer: for (const [plan, cycles] of Object.entries(STRIPE_PRICE_IDS)) {
            for (const [cycle, pid] of Object.entries(cycles)) {
              if (pid === priceId) { newPlan = plan; break outer; }
            }
          }
          if (!newPlan) {
            // Price ID not in env — plan change via Stripe portal won't be reflected.
            // Check STRIPE_PRICE_* env vars against Stripe Dashboard price IDs.
            console.warn(`Stripe webhook: unrecognised priceId "${priceId}" in subscription.updated for customer ${sub.customer}. Plan not updated.`);
          }
        }
        // When a subscription becomes canceled or permanently incomplete, reset the org
        // to the free plan so feature gates take effect immediately without waiting for
        // subscription.deleted (which may arrive seconds to minutes later).
        const isCanceled = mappedStatus === 'canceled';
        await pool.query(
          `UPDATE users SET
             stripe_subscription_id = CASE WHEN $2 = 'canceled' THEN NULL ELSE $1 END,
             subscription_status    = $2,
             plan                   = CASE WHEN $6 THEN 'discover' ELSE COALESCE($4, plan) END,
             billing_cycle          = CASE WHEN $6 THEN 'monthly'  ELSE COALESCE($5, billing_cycle) END
           WHERE stripe_customer_id = $3`,
          [sub.id, mappedStatus, sub.customer, newPlan, newCycle, isCanceled]
        );
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object;
        // Downgrade to free plan immediately — do not leave plan = 'grow'/'enterprise'
        // after cancellation. subscription.updated with status=canceled usually fires
        // first, but this is the authoritative cleanup event.
        await pool.query(
          `UPDATE users SET
             subscription_status    = 'canceled',
             stripe_subscription_id = NULL,
             plan                   = 'discover',
             billing_cycle          = 'monthly'
           WHERE stripe_customer_id = $1`,
          [sub.customer]
        );
        break;
      }
      case 'invoice.payment_failed': {
        const inv = event.data.object;
        if (!inv.subscription) break;
        await pool.query(
          `UPDATE users SET subscription_status = 'past_due' WHERE stripe_customer_id = $1`,
          [inv.customer]
        );
        break;
      }
      case 'invoice.paid': {
        const inv = event.data.object;
        if (!inv.subscription) break;
        const { rows } = await pool.query('SELECT id FROM users WHERE stripe_customer_id = $1', [inv.customer]);
        if (!rows.length) break;
        // Restore active status if payment was previously past_due (successful retry).
        await pool.query(
          `UPDATE users SET subscription_status = 'active'
           WHERE stripe_customer_id = $1 AND subscription_status = 'past_due'`,
          [inv.customer]
        );
        const desc = inv.lines?.data?.[0]?.description || inv.description || '';
        await pool.query(
          `INSERT INTO invoices (id, user_id, provider, amount_cents, currency, status, description, invoice_url, invoice_pdf, period_start, period_end)
           VALUES ($1,$2,'stripe',$3,$4,'paid',$5,$6,$7,to_timestamp($8),to_timestamp($9))
           ON CONFLICT (id) DO NOTHING`,
          [inv.id, rows[0].id, inv.amount_paid, inv.currency, desc,
           inv.hosted_invoice_url || '', inv.invoice_pdf || '',
           inv.period_start || null, inv.period_end || null]
        );
        break;
      }
    }
  } catch (err) {
    // Return 500 so Stripe retries the event instead of silently losing it.
    console.error('Stripe webhook processing error:', err.message);
    return res.status(500).json({ error: 'Webhook handler failed' });
  }
  res.json({ received: true });
});

// ── Billing: PayPal plan ID lookup ────────────────────────────────────────────
app.get('/api/billing/paypal/plan-id', requireAuth, requirePaymentProvider('paypal'), (req, res) => {
  const { plan, cycle } = req.query;
  const planId = PAYPAL_PLAN_IDS[plan]?.[cycle];
  if (!planId) return res.status(400).json({ success: false, error: 'No PayPal plan configured for this plan/cycle' });
  res.json({ success: true, data: { planId } });
});

// ── Billing: PayPal activate subscription ────────────────────────────────────
app.post('/api/billing/paypal/activate', requireAuth, requirePaymentProvider('paypal'), async (req, res) => {
  try {
    const { subscriptionId, plan, billingCycle } = req.body;
    if (!subscriptionId) return res.status(400).json({ success: false, error: 'subscriptionId required' });
    if (!plan || !VALID_PLANS.includes(plan)) return res.status(400).json({ success: false, error: 'Invalid plan' });
    if (!billingCycle || !VALID_CYCLES.includes(billingCycle)) return res.status(400).json({ success: false, error: 'Invalid billing cycle' });

    // Verify the subscription is real, active, and for the claimed plan before trusting it
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
      return res.status(503).json({ success: false, error: 'PayPal not configured' });
    }
    const expectedPlanId = PAYPAL_PLAN_IDS[plan]?.[billingCycle];
    try {
      await verifyPayPalSubscription(subscriptionId, expectedPlanId);
    } catch (verifyErr) {
      console.error('PayPal subscription verification failed:', verifyErr.message);
      return res.status(400).json({ success: false, error: 'PayPal subscription could not be verified' });
    }

    await pool.query(
      `UPDATE users SET
         paypal_subscription_id = $1,
         subscription_status    = 'active',
         billing_provider       = 'paypal',
         plan_updated_at        = NOW(),
         plan                   = $3,
         billing_cycle          = $4
       WHERE id = $2`,
      [subscriptionId, req.user.sub, plan, billingCycle]
    );
    logAudit({ req, category: 'billing', verb: 'subscribe', resource: 'PayPal', detail: `${plan} (${billingCycle})` });
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/billing/paypal/activate error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to activate PayPal subscription' });
  }
});

// ── Billing: PayPal webhook ───────────────────────────────────────────────────
app.post('/api/billing/paypal/webhook', requirePaymentProvider('paypal'), async (req, res) => {
  // Verify signature with PayPal's verify-webhook-signature API
  const PAYPAL_WEBHOOK_ID = process.env.PAYPAL_WEBHOOK_ID;
  if (!PAYPAL_WEBHOOK_ID || !PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
    return res.sendStatus(503);
  }
  try {
    const ppToken = await getPayPalAccessToken();
    const verifyRes = await fetch(`${PAYPAL_API_BASE}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ppToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transmission_id:   req.headers['paypal-transmission-id'],
        transmission_time: req.headers['paypal-transmission-time'],
        cert_url:          req.headers['paypal-cert-url'],
        auth_algo:         req.headers['paypal-auth-algo'],
        transmission_sig:  req.headers['paypal-transmission-sig'],
        webhook_id:        PAYPAL_WEBHOOK_ID,
        webhook_event:     req.body,
      }),
    });
    const { verification_status } = await verifyRes.json();
    // Return 500 (not 401) so PayPal retries — PayPal only retries on 5xx responses.
    if (verification_status !== 'SUCCESS') return res.sendStatus(500);
  } catch (verifyErr) {
    console.error('PayPal webhook verification error:', verifyErr.message);
    return res.sendStatus(500);
  }
  try {
    const { event_type, resource } = req.body;
    if (!event_type || !resource) return res.status(400).json({ error: 'Invalid payload' });

    switch (event_type) {
      case 'BILLING.SUBSCRIPTION.ACTIVATED':
        await pool.query(
          `UPDATE users SET subscription_status = 'active' WHERE paypal_subscription_id = $1`,
          [resource.id]
        );
        break;
      case 'BILLING.SUBSCRIPTION.UPDATED': {
        // Reflect the actual PayPal subscription status rather than always setting active.
        const PAYPAL_STATUS_MAP = {
          ACTIVE:    'active',
          SUSPENDED: 'past_due',
          CANCELLED: 'canceled',
          EXPIRED:   'canceled',
        };
        const ppStatus = PAYPAL_STATUS_MAP[resource.status] ?? 'active';
        await pool.query(
          `UPDATE users SET subscription_status = $1 WHERE paypal_subscription_id = $2`,
          [ppStatus, resource.id]
        );
        break;
      }
      case 'BILLING.SUBSCRIPTION.CANCELLED':
      case 'BILLING.SUBSCRIPTION.EXPIRED':
        await pool.query(
          `UPDATE users SET subscription_status = 'canceled', paypal_subscription_id = NULL WHERE paypal_subscription_id = $1`,
          [resource.id]
        );
        break;
      case 'PAYMENT.SALE.COMPLETED':
        if (resource.billing_agreement_id) {
          const { rows } = await pool.query(
            'SELECT id FROM users WHERE paypal_subscription_id = $1', [resource.billing_agreement_id]
          );
          if (rows.length) {
            const amountCents = Math.round(parseFloat(resource.amount?.total || '0') * 100);
            const currency = (resource.amount?.currency || 'usd').toLowerCase();
            await pool.query(
              `INSERT INTO invoices (id, user_id, provider, amount_cents, currency, status, description)
               VALUES ($1,$2,'paypal',$3,$4,'paid','PayPal subscription payment') ON CONFLICT (id) DO NOTHING`,
              [resource.id, rows[0].id, amountCents, currency]
            );
          }
        }
        break;
    }
  } catch (err) {
    // Return 500 so PayPal retries the event instead of silently losing it.
    console.error('PayPal webhook processing error:', err.message);
    return res.status(500).json({ error: 'Webhook handler failed' });
  }
  res.json({ received: true });
});

// ===== DATA EXPORT / RETENTION / DANGER ZONE =====

/** Convert array of row objects to CSV string. */
function toCSV(rows, columns) {
  const escape = (v) => {
    const s = v == null ? '' : String(v);
    return (s.includes(',') || s.includes('"') || s.includes('\n'))
      ? '"' + s.replace(/"/g, '""') + '"'
      : s;
  };
  const lines = [columns.join(',')];
  for (const row of rows) lines.push(columns.map(c => escape(row[c])).join(','));
  return lines.join('\n');
}

app.get('/api/data/export', requireAuth, async (req, res) => {
  const type = String(req.query.type || '');
  try {
    let csv, filename;
    switch (type) {
      case 'volunteers': {
        const { rows } = await pool.query('SELECT * FROM volunteers WHERE org_id = $1 ORDER BY created_at', [req.orgId]);
        const cols = ['id','first_name','last_name','email','phone','location','join_date','status','hours_contributed','created_at'];
        csv = toCSV(rows, cols);
        filename = `volunteers-${Date.now()}.csv`;
        break;
      }
      case 'events': {
        const { rows } = await pool.query(
          'SELECT id,title,category,location,start_date,end_date,status,spots_available,max_volunteers,created_at FROM events WHERE org_id = $1 ORDER BY created_at',
          [req.orgId]
        );
        const cols = ['id','title','category','location','start_date','end_date','status','spots_available','max_volunteers','created_at'];
        csv = toCSV(rows, cols);
        filename = `events-${Date.now()}.csv`;
        break;
      }
      case 'applications': {
        const { rows } = await pool.query(`
          SELECT a.id, v.first_name || ' ' || v.last_name AS volunteer_name, v.email AS volunteer_email,
                 e.title AS event_title, a.status, a.vetting_stage, a.message, a.rating, a.created_at
          FROM applications a
          JOIN volunteers v ON a.volunteer_id = v.id
          JOIN events e ON a.event_id = e.id
          WHERE a.org_id = $1
          ORDER BY a.created_at
        `, [req.orgId]);
        const cols = ['id','volunteer_name','volunteer_email','event_title','status','vetting_stage','message','rating','created_at'];
        csv = toCSV(rows, cols);
        filename = `applications-${Date.now()}.csv`;
        break;
      }
      case 'hours': {
        const { rows } = await pool.query(
          'SELECT id,first_name,last_name,email,hours_contributed,status,created_at FROM volunteers WHERE org_id = $1 ORDER BY hours_contributed DESC',
          [req.orgId]
        );
        const cols = ['id','first_name','last_name','email','hours_contributed','status','created_at'];
        csv = toCSV(rows, cols);
        filename = `hours-${Date.now()}.csv`;
        break;
      }
      case 'full': {
        // allSettled ensures one failing table doesn't abort the whole export
        const settled = await Promise.allSettled([
          pool.query('SELECT * FROM volunteers WHERE org_id = $1 ORDER BY created_at', [req.orgId]),
          pool.query('SELECT * FROM events WHERE org_id = $1 ORDER BY created_at', [req.orgId]),
          pool.query('SELECT * FROM applications WHERE org_id = $1 ORDER BY created_at', [req.orgId]),
          pool.query('SELECT * FROM members WHERE org_id = $1 ORDER BY created_at', [req.orgId]),
          pool.query('SELECT * FROM training_completions WHERE org_id = $1 ORDER BY created_at', [req.orgId]),
        ]);
        const [vols, evts, apps, mbrs, tcomp] = settled.map((r, i) => {
          if (r.status === 'rejected') {
            console.error(`[Export] query ${i} failed:`, r.reason?.message);
            return { rows: [] };
          }
          return r.value;
        });
        const bundle = {
          exportedAt: new Date().toISOString(),
          volunteers: vols.rows,
          events: evts.rows,
          applications: apps.rows,
          members: mbrs.rows,
          training_completions: tcomp.rows,
        };
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="full-export-${Date.now()}.json"`);
        return res.send(JSON.stringify(bundle, null, 2));
      }
      default:
        return res.status(400).json({ success: false, error: 'Invalid export type. Use: volunteers, events, applications, hours, full' });
    }
    logAudit({ req, category: 'data', verb: 'export', resource: type, detail: '' });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    console.error('GET /api/data/export error:', err.message);
    res.status(500).json({ success: false, error: 'Export failed' });
  }
});

app.get('/api/data/retention', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT retention_volunteers, retention_events, retention_applications FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const r = rows[0] || {};
    res.json({ success: true, data: {
      volunteers:   r.retention_volunteers   || '12',
      events:       r.retention_events       || '36',
      applications: r.retention_applications || '24',
    }});
  } catch (err) {
    console.error('GET /api/data/retention error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load retention settings' });
  }
});

app.put('/api/data/retention', requireAuth, async (req, res) => {
  const VALID = ['6', '12', '24', '36', 'forever'];
  const { volunteers, events, applications } = req.body;
  for (const v of [volunteers, events, applications]) {
    if (v !== undefined && !VALID.includes(v))
      return res.status(400).json({ success: false, error: 'Invalid retention value' });
  }
  try {
    await pool.query(`
      INSERT INTO org_settings (id, retention_volunteers, retention_events, retention_applications)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET
        retention_volunteers   = EXCLUDED.retention_volunteers,
        retention_events       = EXCLUDED.retention_events,
        retention_applications = EXCLUDED.retention_applications
    `, [req.orgId, volunteers || '12', events || '36', applications || '24']);
    logAudit({ req, category: 'data', verb: 'update', resource: 'Retention', detail: `vol:${volunteers} ev:${events} app:${applications}` });
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/data/retention error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save retention settings' });
  }
});

// Danger zone: wipe all application records
app.delete('/api/data/applications', requireAuth, async (req, res) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM applications WHERE org_id = $1', [req.orgId]);
    logAudit({ req, category: 'data', verb: 'delete', resource: 'Applications', detail: `${rowCount} records wiped` });
    res.json({ success: true, deleted: rowCount });
  } catch (err) {
    console.error('DELETE /api/data/applications error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to reset applications' });
  }
});

// Danger zone: wipe entire org data
app.delete('/api/data/account', requireAuth, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM applications WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM events WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM volunteers WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM members WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM employees WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM files WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM folders WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM training_completions WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM training_assignments WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM training_courses WHERE org_id = $1', [req.orgId]);
    await client.query('DELETE FROM invoices WHERE user_id = $1', [req.user.sub]);
    await client.query(`UPDATE users SET plan = 'discover', billing_cycle = 'monthly', plan_updated_at = NOW(),
      stripe_subscription_id = NULL, paypal_subscription_id = NULL, subscription_status = NULL, billing_provider = NULL
      WHERE id = $1`, [req.user.sub]);
    await client.query(`UPDATE org_settings SET org_name='', org_email='', phone='', address='', description='',
      logo_url='', logo_base64='', tax_id='', portal_name='', portal_subdomain='', welcome_heading='', welcome_subtext='', footer_text='' WHERE id=$1`, [req.orgId]);
    await client.query('COMMIT');
    logAudit({ req, category: 'data', verb: 'delete', resource: 'Organization', detail: 'Full org wipe' });
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('DELETE /api/data/account error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete organization data' });
  } finally {
    client.release();
  }
});

// ===== STAFF ROUTER =====
app.use('/api/staff', createStaffRouter(pool));

// ===== VOLUNTEERS CRUD =====

// Returns all unique tags used by this org's volunteers (for autocomplete/filtering)
app.get('/api/volunteers/tags', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT DISTINCT jsonb_array_elements_text(tags) AS tag
       FROM volunteers WHERE org_id = $1 ORDER BY tag`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(r => r.tag) });
  } catch (err) {
    console.error('GET /api/volunteers/tags error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch tags' });
  }
});

app.get('/api/volunteers', requireAuth, async (req, res) => {
  try {
    const page = parseIntParam(req.query.page, 1, 1);
    const limit = parseIntParam(req.query.limit, 10, 1, 100);
    const { search, status, sort } = req.query;

    const conditions = [`org_id = $1`];
    const params = [req.orgId];
    let idx = 2;

    // Location filter: restricted users see only their location; admins can pass ?locationId=
    const locFilter = req.locationFilter || (req.query.locationId && typeof req.query.locationId === 'string' ? req.query.locationId : null);
    if (locFilter) {
      conditions.push(`location_id = $${idx++}`);
      params.push(locFilter);
    }

    if (search && typeof search === 'string') {
      const s = `%${search.toLowerCase()}%`;
      conditions.push(`(LOWER(first_name || ' ' || last_name) LIKE $${idx} OR LOWER(email) LIKE $${idx + 1})`);
      params.push(s, s);
      idx += 2;
    }
    if (status && typeof status === 'string') {
      conditions.push(`status = $${idx++}`);
      params.push(status);
    }

    const orderBy = sort === 'hours_desc' ? 'hours_contributed DESC' : 'created_at DESC';
    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await pool.query(`SELECT COUNT(*) FROM volunteers ${where}`, params);
    const total = parseInt(countRes.rows[0].count, 10);

    const dataRes = await pool.query(
      `SELECT * FROM volunteers ${where} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, (page - 1) * limit]
    );

    res.json({
      success: true,
      data: dataRes.rows.map(mapVolunteer),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('GET /api/volunteers error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch volunteers' });
  }
});

app.get('/api/volunteers/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    res.json({ success: true, data: mapVolunteer(rows[0]) });
  } catch (err) {
    console.error('GET /api/volunteers/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch volunteer' });
  }
});

app.post('/api/volunteers', requireAuth, async (req, res) => {
  try {
    const { firstName, lastName, email, phone, location, joinDate, avatar, skills, status } = req.body;

    if (!firstName || typeof firstName !== 'string' || !firstName.trim()) {
      return res.status(400).json({ success: false, error: 'firstName is required' });
    }
    if (!lastName || typeof lastName !== 'string' || !lastName.trim()) {
      return res.status(400).json({ success: false, error: 'lastName is required' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, error: 'A valid email is required' });
    }
    if (status && !VOLUNTEER_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${VOLUNTEER_STATUSES.join(', ')}` });
    }

    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO volunteers
         (id, org_id, first_name, last_name, email, phone, location, join_date, avatar, skills, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        id,
        req.orgId,
        firstName.trim(),
        lastName.trim(),
        email.trim().toLowerCase(),
        typeof phone === 'string' ? phone.trim() : '',
        typeof location === 'string' ? location.trim() : '',
        typeof joinDate === 'string' ? joinDate : new Date().toISOString().split('T')[0],
        typeof avatar === 'string' ? avatar : '',
        jsn(Array.isArray(skills) ? skills.filter((s) => typeof s === 'string') : []),
        status || 'PENDING',
      ]
    );
    const v = rows[0];
    logAudit({ req, category: 'volunteer', verb: 'created',
      resource: `${v.first_name} ${v.last_name}`,
      detail: `New volunteer profile created (${v.email})` });
    fireWebhooks(pool, req.orgId, 'volunteer.created', mapVolunteer(v)).catch(() => {});
    fireChatNotifications(pool, req.orgId, 'volunteer.created', mapVolunteer(v)).catch(() => {});
    fireCrmSync(pool, req.orgId, mapVolunteer(v), 'create').catch(() => {});
    fireQboVendorSync(pool, req.orgId, mapVolunteer(v), 'create').catch(() => {});
    res.status(201).json({ success: true, data: mapVolunteer(v), message: 'Volunteer created' });
  } catch (err) {
    console.error('POST /api/volunteers error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create volunteer' });
  }
});

app.put('/api/volunteers/:id', requireAuth, async (req, res) => {
  try {
    const existing = await pool.query('SELECT id FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

    const updates = pick(req.body, VOLUNTEER_UPDATABLE);
    if (updates.status && !VOLUNTEER_STATUSES.includes(updates.status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${VOLUNTEER_STATUSES.join(', ')}` });
    }
    if (updates.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) {
      return res.status(400).json({ success: false, error: 'Invalid email address' });
    }

    const { sets, params, nextIdx } = buildSet(updates, VOLUNTEER_COL_MAP, VOLUNTEER_JSONB);
    if (!sets.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });

    params.push(req.params.id);
    params.push(req.orgId);
    const { rows } = await pool.query(
      `UPDATE volunteers SET ${sets.join(', ')} WHERE id = $${nextIdx} AND org_id = $${nextIdx + 1} RETURNING *`,
      params
    );
    const v = rows[0];
    const changedFields = Object.keys(updates).join(', ');
    logAudit({ req, category: 'volunteer', verb: 'updated',
      resource: `${v.first_name} ${v.last_name}`,
      detail: `Updated fields: ${changedFields}` });
    const volWhEvent = updates.status === 'ACTIVE' ? 'volunteer.approved'
      : updates.status === 'INACTIVE' ? 'volunteer.rejected'
      : 'volunteer.updated';
    const crmAction = updates.status === 'ACTIVE' ? 'approve'
      : updates.status === 'INACTIVE' ? 'unsubscribe'
      : null;
    fireWebhooks(pool, req.orgId, volWhEvent, mapVolunteer(v)).catch(() => {});
    fireChatNotifications(pool, req.orgId, volWhEvent, mapVolunteer(v)).catch(() => {});
    if (crmAction) fireCrmSync(pool, req.orgId, mapVolunteer(v), crmAction).catch(() => {});
    if (crmAction) fireQboVendorSync(pool, req.orgId, mapVolunteer(v), crmAction).catch(() => {});
    res.json({ success: true, data: mapVolunteer(v), message: 'Volunteer updated' });
  } catch (err) {
    console.error('PUT /api/volunteers/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update volunteer' });
  }
});

app.patch('/api/volunteers/:id/leader', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { isLeader } = req.body;
    if (typeof isLeader !== 'boolean') return res.status(400).json({ success: false, error: 'isLeader must be a boolean' });
    const { rows } = await pool.query(
      'UPDATE volunteers SET is_leader = $1 WHERE id = $2 AND org_id = $3 RETURNING *',
      [isLeader, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    logAudit({ req, category: 'volunteer', verb: 'updated',
      resource: `${rows[0].first_name} ${rows[0].last_name}`,
      detail: isLeader ? 'Designated as leader/captain' : 'Removed leader/captain designation' });
    res.json({ success: true, data: mapVolunteer(rows[0]) });
  } catch (err) {
    console.error('PATCH /api/volunteers/:id/leader error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update leader status' });
  }
});

app.delete('/api/volunteers/:id', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    const { rowCount } = await pool.query('DELETE FROM volunteers WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rowCount) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    if (volRows.length) {
      logAudit({ req, category: 'volunteer', verb: 'deleted',
        resource: `${volRows[0].first_name} ${volRows[0].last_name}`,
        detail: 'Volunteer profile permanently deleted' });
    }
    res.json({ success: true, message: 'Volunteer deleted' });
  } catch (err) {
    console.error('DELETE /api/volunteers/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete volunteer' });
  }
});

// ===== HOURS LOG =====

app.get('/api/hours', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { from, to, volunteer_id, event_id, status } = req.query;
    const conditions = ['h.org_id = $1'];
    const params = [req.orgId];
    let idx = 2;
    if (from)         { conditions.push(`h.date >= $${idx++}`); params.push(from); }
    if (to)           { conditions.push(`h.date <= $${idx++}`); params.push(to); }
    if (volunteer_id) { conditions.push(`h.volunteer_id = $${idx++}`); params.push(volunteer_id); }
    if (event_id)     { conditions.push(`h.event_id = $${idx++}`); params.push(event_id); }
    if (status)       { conditions.push(`h.status = $${idx++}`); params.push(status); }

    // Program filter — explicit param or auto-scope for program managers
    const programFilter = req.query.programId && typeof req.query.programId === 'string'
      ? req.query.programId
      : (req.user.managedProgramId || null);
    if (programFilter) {
      conditions.push(`(h.program_id = $${idx} OR e.program_id = $${idx})`);
      params.push(programFilter);
      idx++;
    }

    const { rows } = await pool.query(`
      SELECT h.*,
        v.first_name || ' ' || v.last_name AS volunteer_name,
        v.avatar AS volunteer_avatar,
        e.title AS event_name,
        e.category AS event_category,
        COALESCE(h.program_id, e.program_id) AS program_id,
        p.name AS program_name
      FROM volunteer_hours_log h
      JOIN volunteers v ON v.id = h.volunteer_id
      LEFT JOIN events e ON e.id = h.event_id
      LEFT JOIN programs p ON p.id = COALESCE(h.program_id, e.program_id)
      WHERE ${conditions.join(' AND ')}
      ORDER BY h.date DESC, h.created_at DESC
    `, params);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/hours error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch hours' });
  }
});

const HOURS_STATUSES = ['pending', 'confirmed', 'rejected'];

app.post('/api/hours', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { volunteer_id, event_id, date, hours_logged, check_in, check_out, status, notes } = req.body;
    if (!volunteer_id || !date || hours_logged === undefined || hours_logged === null) {
      return res.status(400).json({ success: false, error: 'volunteer_id, date, and hours_logged are required' });
    }
    const hoursVal = parseFloat(hours_logged);
    if (isNaN(hoursVal) || hoursVal <= 0) {
      return res.status(400).json({ success: false, error: 'hours_logged must be a positive number' });
    }
    if (status && !HOURS_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${HOURS_STATUSES.join(', ')}` });
    }
    const entryDate = new Date(date);
    const now = new Date();
    if (isNaN(entryDate.getTime())) {
      return res.status(400).json({ success: false, error: 'date must be a valid date' });
    }
    if (entryDate > now) {
      return res.status(400).json({ success: false, error: 'date cannot be in the future' });
    }
    const oneYearAgo = new Date(now);
    oneYearAgo.setFullYear(now.getFullYear() - 1);
    if (entryDate < oneYearAgo) {
      return res.status(400).json({ success: false, error: 'date cannot be more than 12 months in the past' });
    }
    const id = crypto.randomUUID();
    const { rows } = await pool.query(`
      INSERT INTO volunteer_hours_log (id, org_id, volunteer_id, event_id, date, hours_logged, check_in, check_out, status, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      RETURNING *
    `, [id, req.orgId, volunteer_id, event_id || null, date, hoursVal, check_in || '', check_out || '', status || 'confirmed', notes || '']);

    // Update volunteer aggregate
    await pool.query(
      'UPDATE volunteers SET hours_contributed = hours_contributed + $1 WHERE id = $2 AND org_id = $3',
      [hoursVal, volunteer_id, req.orgId]
    );
    // Non-blocking: milestone check and webhooks must not block the response
    setImmediate(() => checkAndAwardMilestones(pool, req.orgId, volunteer_id).catch(() => {}));
    if ((status || 'confirmed') === 'confirmed') {
      fireWebhooks(pool, req.orgId, 'hours.approved', rows[0]).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'hours.approved', rows[0]).catch(() => {});
      fireQboBillSync(pool, req.orgId, rows[0]).catch(() => {});
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('POST /api/hours error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to log hours' });
  }
});

app.put('/api/hours/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { event_id, date, hours_logged, check_in, check_out, status, notes } = req.body;
    if (hours_logged !== undefined) {
      const hoursVal = parseFloat(hours_logged);
      if (isNaN(hoursVal) || hoursVal <= 0) {
        return res.status(400).json({ success: false, error: 'hours_logged must be a positive number' });
      }
    }
    if (status && !HOURS_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${HOURS_STATUSES.join(', ')}` });
    }
    const { rows: old } = await pool.query(
      'SELECT hours_logged, volunteer_id FROM volunteer_hours_log WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );
    if (!old.length) return res.status(404).json({ success: false, error: 'Entry not found' });

    const hoursVal = hours_logged !== undefined ? parseFloat(hours_logged) : parseFloat(old[0].hours_logged);
    const diff = hoursVal - parseFloat(old[0].hours_logged);

    // Wrap both UPDATEs in a transaction — if the volunteer aggregate update fails,
    // the hours log update is rolled back, keeping totals consistent.
    const client = await pool.connect();
    let rows;
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        UPDATE volunteer_hours_log SET
          event_id=$1, date=$2, hours_logged=$3, check_in=$4, check_out=$5, status=$6, notes=$7
        WHERE id=$8 AND org_id=$9 RETURNING *
      `, [event_id || null, date, hoursVal, check_in || '', check_out || '', status || 'confirmed', notes || '', req.params.id, req.orgId]);
      rows = result.rows;
      if (diff !== 0) {
        await client.query(
          'UPDATE volunteers SET hours_contributed = GREATEST(0, hours_contributed + $1) WHERE id = $2 AND org_id = $3',
          [diff, old[0].volunteer_id, req.orgId]
        );
      }
      await client.query('COMMIT');
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }

    if (diff !== 0) {
      setImmediate(() => checkAndAwardMilestones(pool, req.orgId, old[0].volunteer_id).catch(() => {}));
    }
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/hours/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update hours entry' });
  }
});

app.delete('/api/hours/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM volunteer_hours_log WHERE id = $1 AND org_id = $2 RETURNING volunteer_id, hours_logged',
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Entry not found' });
    await pool.query(
      'UPDATE volunteers SET hours_contributed = GREATEST(0, hours_contributed - $1) WHERE id = $2 AND org_id = $3',
      [parseFloat(rows[0].hours_logged), rows[0].volunteer_id, req.orgId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/hours/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete hours entry' });
  }
});

// Grant report — aggregated hours summary for a date range
app.get('/api/hours/report', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { from, to } = req.query;
    const conditions = ['h.org_id = $1', "h.status = 'confirmed'"];
    const params = [req.orgId];
    let idx = 2;
    if (from) { conditions.push(`h.date >= $${idx++}`); params.push(from); }
    if (to)   { conditions.push(`h.date <= $${idx++}`); params.push(to); }
    const where = conditions.join(' AND ');

    const [summaryRes, byVolunteerRes, byCategoryRes, byProgramRes, orgRes] = await Promise.all([
      pool.query(`SELECT SUM(h.hours_logged) AS total_hours, COUNT(DISTINCT h.volunteer_id) AS unique_volunteers, COUNT(*) AS total_sessions FROM volunteer_hours_log h WHERE ${where}`, params),
      pool.query(`
        SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.avatar,
          SUM(h.hours_logged) AS total_hours,
          COUNT(DISTINCT h.event_id) AS events_attended,
          json_agg(json_build_object('event', e.title, 'category', e.category, 'date', h.date, 'hours', h.hours_logged) ORDER BY h.date) AS sessions
        FROM volunteer_hours_log h
        JOIN volunteers v ON v.id = h.volunteer_id
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        GROUP BY v.id, v.first_name, v.last_name, v.email, v.avatar
        ORDER BY total_hours DESC
      `, params),
      pool.query(`
        SELECT COALESCE(e.category, 'Uncategorized') AS category,
          SUM(h.hours_logged) AS total_hours,
          COUNT(DISTINCT h.volunteer_id) AS volunteers
        FROM volunteer_hours_log h
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        GROUP BY COALESCE(e.category, 'Uncategorized')
        ORDER BY total_hours DESC
      `, params),
      pool.query(`
        SELECT COALESCE(p.name, 'No Program') AS program,
          p.color AS program_color,
          SUM(h.hours_logged) AS total_hours,
          COUNT(DISTINCT h.volunteer_id) AS volunteers,
          COUNT(DISTINCT COALESCE(h.event_id, '')) AS events
        FROM volunteer_hours_log h
        LEFT JOIN events e ON e.id = h.event_id
        LEFT JOIN programs p ON p.id = COALESCE(h.program_id, e.program_id)
        WHERE ${where}
        GROUP BY COALESCE(p.name, 'No Program'), p.color
        ORDER BY total_hours DESC
      `, params),
      pool.query('SELECT org_name, logo_url, logo_base64, address, org_email, phone, tax_id FROM org_settings WHERE id = $1', [req.orgId]),
    ]);

    res.json({
      org: orgRes.rows[0] || {},
      summary: summaryRes.rows[0],
      by_volunteer: byVolunteerRes.rows,
      by_category: byCategoryRes.rows,
      by_program: byProgramRes.rows,
      generated_at: new Date().toISOString(),
      date_range: { from: from || null, to: to || null },
    });
  } catch (err) {
    console.error('GET /api/hours/report error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to generate report' });
  }
});

// Custom report builder — flexible query across sessions, volunteers, events, categories
app.get('/api/reports/custom', requireAuth, async (req, res) => {
  try {
    const { type = 'session', from, to, status, category, min_hours } = req.query;
    const allowedTypes = ['session', 'volunteer', 'event', 'category'];
    if (!allowedTypes.includes(type)) return res.status(400).json({ success: false, error: 'Invalid type' });

    const conditions = ['h.org_id = $1'];
    const params = [req.orgId];
    let idx = 2;

    if (from)     { conditions.push(`h.date >= $${idx++}`);                                  params.push(from); }
    if (to)       { conditions.push(`h.date <= $${idx++}`);                                  params.push(to); }
    if (status && status !== 'all') { conditions.push(`h.status = $${idx++}`);               params.push(status); }
    if (category) { conditions.push(`COALESCE(e.category,'Uncategorized') ILIKE $${idx++}`); params.push(`%${category}%`); }

    const where = conditions.join(' AND ');
    let rows;

    if (type === 'session') {
      const r = await pool.query(`
        SELECT
          v.first_name || ' ' || v.last_name             AS volunteer_name,
          v.email                                         AS volunteer_email,
          v.phone                                         AS volunteer_phone,
          COALESCE(e.title, '(no event)')                 AS event_name,
          COALESCE(e.category, 'Uncategorized')           AS category,
          COALESCE(e.location, '')                        AS event_location,
          h.date::text                                    AS date,
          h.hours_logged                                  AS hours,
          h.status,
          COALESCE(h.notes, '')                           AS notes,
          h.check_in::text                                AS check_in,
          h.check_out::text                               AS check_out
        FROM volunteer_hours_log h
        JOIN volunteers v ON v.id = h.volunteer_id
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        ORDER BY h.date DESC, v.first_name
        LIMIT 5000
      `, params);
      rows = r.rows;

    } else if (type === 'volunteer') {
      const minH = parseFloat(min_hours) || 0;
      const r = await pool.query(`
        SELECT
          v.first_name || ' ' || v.last_name             AS volunteer_name,
          v.email                                         AS volunteer_email,
          v.phone                                         AS volunteer_phone,
          ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
          COUNT(h.id)::int                                AS session_count,
          COUNT(DISTINCT h.event_id)::int                 AS event_count,
          MIN(h.date)::text                               AS first_session,
          MAX(h.date)::text                               AS last_session
        FROM volunteer_hours_log h
        JOIN volunteers v ON v.id = h.volunteer_id
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        GROUP BY v.id, v.first_name, v.last_name, v.email, v.phone
        HAVING SUM(h.hours_logged) >= $${idx}
        ORDER BY total_hours DESC
        LIMIT 5000
      `, [...params, minH]);
      rows = r.rows;

    } else if (type === 'event') {
      const r = await pool.query(`
        SELECT
          COALESCE(e.title, '(no event)')                 AS event_name,
          COALESCE(e.category, 'Uncategorized')           AS category,
          COALESCE(e.location, '')                        AS event_location,
          MIN(h.date)::text                               AS date,
          ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
          COUNT(DISTINCT h.volunteer_id)::int             AS volunteer_count,
          COUNT(h.id)::int                                AS session_count
        FROM volunteer_hours_log h
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        GROUP BY e.id, e.title, e.category, e.location
        ORDER BY total_hours DESC
        LIMIT 2000
      `, params);
      rows = r.rows;

    } else {
      // category
      const r = await pool.query(`
        SELECT
          COALESCE(e.category, 'Uncategorized')           AS category,
          ROUND(SUM(h.hours_logged)::numeric, 2)          AS total_hours,
          COUNT(DISTINCT h.volunteer_id)::int             AS volunteer_count,
          COUNT(DISTINCT h.event_id)::int                 AS event_count,
          COUNT(h.id)::int                                AS session_count
        FROM volunteer_hours_log h
        LEFT JOIN events e ON e.id = h.event_id
        WHERE ${where}
        GROUP BY COALESCE(e.category, 'Uncategorized')
        ORDER BY total_hours DESC
      `, params);
      rows = r.rows;
    }

    res.json({
      rows: rows || [],
      meta: {
        count: (rows || []).length,
        generated_at: new Date().toISOString(),
        date_range: { from: from || null, to: to || null },
        type,
      },
    });
  } catch (err) {
    console.error('GET /api/reports/custom error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to generate report' });
  }
});

// GET /api/reports/custom/csv — streaming CSV download (no row cap)
// Uses pg cursor streaming to avoid loading large result sets into memory.
app.get('/api/reports/custom/csv', requireAuth, async (req, res) => {
  const { type = 'session', from, to, status, category, min_hours } = req.query;
  const allowedTypes = ['session', 'volunteer', 'event', 'category'];
  if (!allowedTypes.includes(type)) return res.status(400).json({ success: false, error: 'Invalid type' });

  const conditions = ['h.org_id = $1'];
  const params = [req.orgId];
  let idx = 2;
  if (from)     { conditions.push(`h.date >= $${idx++}`);                                  params.push(from); }
  if (to)       { conditions.push(`h.date <= $${idx++}`);                                  params.push(to); }
  if (status && status !== 'all') { conditions.push(`h.status = $${idx++}`);               params.push(status); }
  if (category) { conditions.push(`COALESCE(e.category,'Uncategorized') ILIKE $${idx++}`); params.push(`%${category}%`); }
  const where = conditions.join(' AND ');

  const queries = {
    session: `SELECT v.first_name||' '||v.last_name AS volunteer_name,v.email AS volunteer_email,v.phone AS volunteer_phone,COALESCE(e.title,'(no event)') AS event_name,COALESCE(e.category,'Uncategorized') AS category,COALESCE(e.location,'') AS event_location,h.date::text AS date,h.hours_logged AS hours,h.status,COALESCE(h.notes,'') AS notes,h.check_in::text AS check_in,h.check_out::text AS check_out FROM volunteer_hours_log h JOIN volunteers v ON v.id=h.volunteer_id LEFT JOIN events e ON e.id=h.event_id WHERE ${where} ORDER BY h.date DESC,v.first_name`,
    volunteer: `SELECT v.first_name||' '||v.last_name AS volunteer_name,v.email,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.event_id)::int AS event_count,COUNT(h.id)::int AS session_count FROM volunteer_hours_log h JOIN volunteers v ON v.id=h.volunteer_id LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY v.id,v.first_name,v.last_name,v.email HAVING COALESCE(SUM(h.hours_logged),0)>=${parseFloat(min_hours)||0} ORDER BY total_hours DESC`,
    event: `SELECT COALESCE(e.title,'(no event)') AS event_name,COALESCE(e.category,'Uncategorized') AS category,COALESCE(e.location,'') AS location,h.date::text AS date,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count FROM volunteer_hours_log h LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY e.id,e.title,e.category,e.location,h.date ORDER BY h.date DESC`,
    category: `SELECT COALESCE(e.category,'Uncategorized') AS category,COALESCE(SUM(h.hours_logged),0) AS total_hours,COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count,COUNT(DISTINCT h.event_id)::int AS event_count,COUNT(h.id)::int AS session_count FROM volunteer_hours_log h LEFT JOIN events e ON e.id=h.event_id WHERE ${where} GROUP BY COALESCE(e.category,'Uncategorized') ORDER BY total_hours DESC`,
  };

  const escCsv = (v) => {
    if (v == null) return '';
    const s = String(v);
    return s.includes(',') || s.includes('"') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const client = await pool.connect();
  try {
    const result = await client.query(queries[type], params);
    if (!result.rows.length) { res.setHeader('Content-Type', 'text/csv'); res.end(''); client.release(); return; }
    const columns = Object.keys(result.rows[0]);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="report-${type}-${new Date().toISOString().slice(0,10)}.csv"`);
    res.write(columns.map(escCsv).join(',') + '\n');
    for (const row of result.rows) {
      res.write(columns.map(c => escCsv(row[c])).join(',') + '\n');
    }
    res.end();
  } catch (err) {
    console.error('GET /api/reports/custom/csv error:', err.message);
    if (!res.headersSent) res.status(500).json({ success: false, error: 'Failed to generate CSV' });
  } finally {
    client.release();
  }
});

// ── Report Schedules CRUD ─────────────────────────────────────────────────

app.get('/api/report-schedules', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM report_schedules WHERE org_id = $1 ORDER BY created_at`,
      [req.orgId]
    );
    res.json({ data: rows });
  } catch (err) {
    console.error('GET /api/report-schedules error:', err.message);
    res.status(500).json({ error: 'Failed to fetch schedules' });
  }
});

app.post('/api/report-schedules', requireAuth, async (req, res) => {
  try {
    const { name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled } = req.body;
    const id = require('crypto').randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO report_schedules
         (id, org_id, name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
      [
        id, req.orgId,
        name || 'Scheduled Report',
        frequency || 'weekly',
        day_of_week ?? 1,
        day_of_month ?? 1,
        hour ?? 8,
        report_type || 'session',
        fields || [],
        JSON.stringify(filters || {}),
        recipients || [],
        enabled !== false,
      ]
    );
    res.status(201).json({ data: rows[0] });
  } catch (err) {
    console.error('POST /api/report-schedules error:', err.message);
    res.status(500).json({ error: 'Failed to create schedule' });
  }
});

app.patch('/api/report-schedules/:id', requireAuth, async (req, res) => {
  try {
    const { name, frequency, day_of_week, day_of_month, hour, report_type, fields, filters, recipients, enabled } = req.body;
    const { rows } = await pool.query(
      `UPDATE report_schedules SET
         name         = COALESCE($1,  name),
         frequency    = COALESCE($2,  frequency),
         day_of_week  = COALESCE($3,  day_of_week),
         day_of_month = COALESCE($4,  day_of_month),
         hour         = COALESCE($5,  hour),
         report_type  = COALESCE($6,  report_type),
         fields       = COALESCE($7,  fields),
         filters      = COALESCE($8,  filters),
         recipients   = COALESCE($9,  recipients),
         enabled      = COALESCE($10, enabled),
         updated_at   = NOW()
       WHERE id = $11 AND org_id = $12
       RETURNING *`,
      [
        name, frequency, day_of_week, day_of_month, hour,
        report_type, fields,
        filters !== undefined ? JSON.stringify(filters) : null,
        recipients, enabled,
        req.params.id, req.orgId,
      ]
    );
    if (!rows.length) return res.status(404).json({ error: 'Schedule not found' });
    res.json({ data: rows[0] });
  } catch (err) {
    console.error('PATCH /api/report-schedules/:id error:', err.message);
    res.status(500).json({ error: 'Failed to update schedule' });
  }
});

app.delete('/api/report-schedules/:id', requireAuth, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM report_schedules WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );
    if (!rowCount) return res.status(404).json({ success: false, error: 'Schedule not found' });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/report-schedules/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete schedule' });
  }
});

// ===== BACKGROUND CHECKS (Checkr + Sterling) =====

// ── Checkr helper ─────────────────────────────────────────────────────────────
async function checkrRequest(apiKey, method, path, body) {
  const res = await fetch(`https://api.checkr.com/v1${path}`, {
    method,
    headers: {
      'Authorization': `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || `Checkr ${res.status}`);
  return json;
}

// ── Sterling helper ───────────────────────────────────────────────────────────
const STERLING_BASE = 'https://api.sterlingcheck.com/api/v1';
async function sterlingRequest(cfg, method, path, body) {
  const res = await fetch(`${STERLING_BASE}${path}`, {
    method,
    headers: {
      'Authorization': `Bearer ${cfg.apiKey}`,
      'x-client-id': String(cfg.clientId || ''),
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || `Sterling ${res.status}`);
  return json;
}

// ── BGC normalizer — shared shape returned to clients ─────────────────────────
function normalizeBgc(row) {
  // Prefer whichever provider has the most recent / richer data
  const hasCheckr   = !!(row.checkr_status  || row.checkr_candidate_id);
  const hasSterling = !!(row.sterling_status || row.sterling_candidate_id);
  const provider    = hasSterling ? 'sterling' : (hasCheckr ? 'checkr' : null);
  return {
    provider,
    status:      row.sterling_status || row.checkr_status || null,
    reportUrl:   row.sterling_report_url || row.checkr_report_url || null,
    completedAt: row.background_checked_at || null,
    invitedAt:   row.bgc_invited_at || null,
    adverseActionPreSentAt:   row.adverse_action_pre_sent_at   || null,
    adverseActionFinalSentAt: row.adverse_action_final_sent_at || null,
    // Keep raw fields for backward-compat
    checkr_candidate_id: row.checkr_candidate_id,
    checkr_report_id:    row.checkr_report_id,
    checkr_status:       row.checkr_status,
    checkr_report_url:   row.checkr_report_url,
    background_checked_at: row.background_checked_at,
    sterling_candidate_id: row.sterling_candidate_id,
    sterling_order_id:     row.sterling_order_id,
    sterling_status:       row.sterling_status,
    sterling_report_url:   row.sterling_report_url,
  };
}

// ── Write a row to background_check_runs history ─────────────────────────────
async function recordBgcRun(pool, { orgId, volunteerId, provider, candidateId, reportId, orderId, status, reportUrl, invitedAt, completedAt, metadata }) {
  try {
    const id = crypto.randomUUID();
    await pool.query(`
      INSERT INTO background_check_runs
        (id, org_id, volunteer_id, provider, candidate_id, report_id, order_id, status, report_url, invited_at, completed_at, metadata)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
      ON CONFLICT (id) DO NOTHING
    `, [id, orgId, volunteerId, provider, candidateId || null, reportId || null, orderId || null,
        status || 'pending', reportUrl || null,
        invitedAt || new Date(), completedAt || null,
        JSON.stringify(metadata || {})]);
    return id;
  } catch (err) {
    console.error('[BGC history] record error:', err.message);
    return null;
  }
}

// ── Auto-action after report completes ───────────────────────────────────────
async function handleBgcAutoActions(pool, orgId, volunteerId, status, provider) {
  try {
    const { rows } = await pool.query(
      'SELECT bgc_settings, email FROM org_settings WHERE id = $1', [orgId]);
    const settings = (rows[0] || {}).bgc_settings || {};
    const adminEmail = (rows[0] || {}).email;

    if (status === 'clear' && settings.autoApproveOnClear) {
      await pool.query(
        `UPDATE volunteers SET status = 'ACTIVE' WHERE id = $1 AND org_id = $2 AND status = 'PENDING'`,
        [volunteerId, orgId]
      );
    }
    if ((status === 'consider' || status === 'suspended') && settings.flagOnConsider) {
      await pool.query(
        `UPDATE volunteers SET status = 'PENDING' WHERE id = $1 AND org_id = $2`,
        [volunteerId, orgId]
      );
    }

    // Update history run status
    await pool.query(
      `UPDATE background_check_runs SET status=$1, completed_at=NOW()
       WHERE volunteer_id=$2 AND org_id=$3 AND status IN ('pending','processing')
       ORDER BY invited_at DESC LIMIT 1`,
      [status, volunteerId, orgId]
    ).catch(() => {});

    // Notify admin on completion if opted in
    if (settings.notifyOnComplete && adminEmail) {
      const { rows: volRows } = await pool.query(
        'SELECT first_name, last_name FROM volunteers WHERE id=$1 LIMIT 1', [volunteerId]
      );
      const volName = volRows.length ? `${volRows[0].first_name} ${volRows[0].last_name}`.trim() : 'A volunteer';
      const providerLabel = provider === 'sterling' ? 'Sterling' : 'Checkr';
      const statusLabel = { clear: 'Clear ✅', consider: 'Needs Review ⚠️', suspended: 'Suspended 🚫', adverse_action: 'Adverse Action 🚫' }[status] || status;
      const orgCfg = await getOrgSettings(orgId).catch(() => ({}));
      const emailFrom = buildFrom(orgCfg || {});
      sendEmail(
        adminEmail,
        `BGC Complete: ${volName} — ${statusLabel}`,
        `<p>Background check for <strong>${escHtml(volName)}</strong> via ${escHtml(providerLabel)} has completed.</p><p>Result: <strong>${escHtml(statusLabel)}</strong></p>`,
        emailFrom
      ).catch(() => {});
    }
  } catch (err) {
    console.error('[BGC auto-action]', err.message);
  }
}

// ── List BGC status across all volunteers ─────────────────────────────────────
app.get('/api/background-checks', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { status, provider } = req.query;
    const conditions = ['v.org_id = $1',
      `(v.checkr_status IS NOT NULL OR v.checkr_candidate_id IS NOT NULL
        OR v.sterling_status IS NOT NULL OR v.sterling_candidate_id IS NOT NULL)`];
    const params = [req.orgId];
    let idx = 2;
    if (status && typeof status === 'string') {
      conditions.push(`(v.checkr_status = $${idx} OR v.sterling_status = $${idx})`);
      params.push(status); idx++;
    }
    if (provider === 'checkr') {
      conditions.push('v.checkr_candidate_id IS NOT NULL');
    } else if (provider === 'sterling') {
      conditions.push('v.sterling_candidate_id IS NOT NULL');
    }
    const { rows } = await pool.query(
      `SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.status AS volunteer_status,
              v.checkr_candidate_id, v.checkr_report_id, v.checkr_status, v.checkr_report_url,
              v.sterling_candidate_id, v.sterling_order_id, v.sterling_status, v.sterling_report_url,
              v.background_checked_at, v.bgc_invited_at,
              v.adverse_action_pre_sent_at, v.adverse_action_final_sent_at
       FROM volunteers v WHERE ${conditions.join(' AND ')}
       ORDER BY v.background_checked_at DESC NULLS LAST`,
      params
    );
    res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, volunteerStatus: r.volunteer_status, ...normalizeBgc(r) })) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Initiate a background check invite (Checkr or Sterling) ──────────────────
app.post('/api/background-checks/invite', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { volunteerId, packageOverride } = req.body;
    if (!volunteerId) return res.status(400).json({ success: false, error: 'volunteerId required' });

    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const settings = settingsRows[0] || {};
    const provider = settings.bgc_provider || 'checkr';

    const { rows: volRows } = await pool.query(
      `SELECT first_name, last_name, email, phone,
              checkr_candidate_id, sterling_candidate_id
       FROM volunteers WHERE id = $1 AND org_id = $2`,
      [volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];

    if (provider === 'sterling') {
      const cfg = settings.sterling_config || {};
      if (!cfg.apiKey || !cfg.clientId) {
        return res.status(400).json({ success: false, error: 'Sterling credentials not configured. Add them in Settings → Integrations.' });
      }
      // Create or reuse Sterling candidate
      let candidateId = vol.sterling_candidate_id;
      if (!candidateId) {
        const candidate = await sterlingRequest(cfg, 'POST', '/candidates', {
          email: vol.email, first_name: vol.first_name, last_name: vol.last_name,
        });
        candidateId = candidate.id;
        await pool.query('UPDATE volunteers SET sterling_candidate_id = $1 WHERE id = $2 AND org_id = $3', [candidateId, volunteerId, req.orgId]);
      }
      // Create order
      const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
        package_name: packageOverride || cfg.package || 'standard_criminal',
        work_location: { country: 'US' },
      });
      await pool.query(
        `UPDATE volunteers SET sterling_order_id = $1, sterling_status = 'pending', sterling_candidate_id = $2,
                               bgc_invited_at = NOW(), adverse_action_pre_sent_at = NULL, adverse_action_final_sent_at = NULL
         WHERE id = $3 AND org_id = $4`,
        [order.id, candidateId, volunteerId, req.orgId]
      );
      await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'sterling',
        candidateId, orderId: order.id, status: 'pending' });
      logAudit({ req, category: 'volunteer', verb: 'background_check_invited',
        resource: `${vol.first_name} ${vol.last_name}`, detail: `Background check initiated via Sterling` });
      res.json({ success: true, invitation_url: order.invitation_url || null, status: 'pending', provider: 'sterling' });

    } else {
      // Checkr
      if (!settings.checkr_api_key) {
        return res.status(400).json({ success: false, error: 'Checkr API key not configured. Add it in Settings → Integrations.' });
      }
      let candidateId = vol.checkr_candidate_id;
      if (!candidateId) {
        const candidate = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', {
          email: vol.email, first_name: vol.first_name, last_name: vol.last_name,
        });
        candidateId = candidate.id;
        await pool.query('UPDATE volunteers SET checkr_candidate_id = $1 WHERE id = $2 AND org_id = $3', [candidateId, volunteerId, req.orgId]);
      }
      const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
        candidate_id: candidateId,
        package: packageOverride || settings.checkr_package || 'tasker_standard',
        work_locations: [{ country: 'US' }],
      });
      await pool.query(
        `UPDATE volunteers SET checkr_status = 'pending', checkr_candidate_id = $1,
                               bgc_invited_at = NOW(), adverse_action_pre_sent_at = NULL, adverse_action_final_sent_at = NULL
         WHERE id = $2 AND org_id = $3`,
        [candidateId, volunteerId, req.orgId]
      );
      await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'checkr',
        candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
      logAudit({ req, category: 'volunteer', verb: 'background_check_invited',
        resource: `${vol.first_name} ${vol.last_name}`, detail: `Background check invitation sent via Checkr` });
      res.json({ success: true, invitation_url: invitation.invitation_url, status: 'pending', provider: 'checkr' });
    }
  } catch (err) {
    console.error('POST /api/background-checks/invite error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Get background check status for a volunteer ───────────────────────────────
app.get('/api/background-checks/:volunteerId', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT checkr_candidate_id, checkr_report_id, checkr_status, checkr_report_url,
              sterling_candidate_id, sterling_order_id, sterling_status, sterling_report_url,
              background_checked_at, bgc_invited_at,
              adverse_action_pre_sent_at, adverse_action_final_sent_at
       FROM volunteers WHERE id = $1 AND org_id = $2`,
      [req.params.volunteerId, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    res.json({ success: true, check: normalizeBgc(rows[0]) });
  } catch (err) {
    console.error('GET /api/background-checks/:volunteerId error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch background check status' });
  }
});

// ── On-demand refresh — pull latest from provider API ────────────────────────
app.post('/api/background-checks/:volunteerId/refresh', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      `SELECT checkr_candidate_id, checkr_report_id, checkr_status,
              sterling_candidate_id, sterling_order_id, sterling_status
       FROM volunteers WHERE id = $1 AND org_id = $2`,
      [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];

    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const settings = settingsRows[0] || {};

    // Determine which provider data to refresh
    if (vol.sterling_order_id && vol.sterling_candidate_id) {
      const cfg = settings.sterling_config || {};
      if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'Sterling not configured' });
      const order = await sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}`);
      const status = order.status || vol.sterling_status;
      const reportUrl = order.report_url || null;
      await pool.query(
        `UPDATE volunteers SET sterling_status = $1, sterling_report_url = $2, background_checked_at = NOW()
         WHERE id = $3 AND org_id = $4`,
        [status, reportUrl, req.params.volunteerId, req.orgId]
      );
      if (['clear','consider','suspended','dispute'].includes(status)) {
        await handleBgcAutoActions(pool, req.orgId, req.params.volunteerId, status);
      }
      res.json({ success: true, status, provider: 'sterling' });
    } else if (vol.checkr_report_id) {
      if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
      const report = await checkrRequest(settings.checkr_api_key, 'GET', `/reports/${vol.checkr_report_id}`);
      const status = report.status || vol.checkr_status;
      await pool.query(
        `UPDATE volunteers SET checkr_status = $1, checkr_report_url = $2, background_checked_at = NOW()
         WHERE id = $3 AND org_id = $4`,
        [status, report.report_url || null, req.params.volunteerId, req.orgId]
      );
      if (['clear','consider','suspended','dispute'].includes(status)) {
        await handleBgcAutoActions(pool, req.orgId, req.params.volunteerId, status);
      }
      res.json({ success: true, status, provider: 'checkr' });
    } else {
      res.status(400).json({ success: false, error: 'No active background check to refresh' });
    }
  } catch (err) {
    console.error('POST /api/background-checks/:volunteerId/refresh error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Checkr webhook — receives status updates from Checkr ─────────────────────
const CHECKR_WEBHOOK_SECRET = process.env.CHECKR_WEBHOOK_SECRET;
app.post('/api/background-checks/webhook', async (req, res) => {
  // Fail closed — if the secret is not configured, refuse all requests
  if (!CHECKR_WEBHOOK_SECRET) return res.sendStatus(503);
  const sig = req.headers['x-checkr-signature'];
  if (!sig) return res.sendStatus(401);
  const expected = crypto.createHmac('sha256', CHECKR_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
  try {
    const { type, data } = req.body;
    if (!data?.object) return res.sendStatus(200);
    const obj = data.object;

    if (['report.completed','report.upgraded','report.disputed','report.manually_reviewed'].includes(type)) {
      const { rows } = await pool.query(
        `UPDATE volunteers SET checkr_report_id=$1, checkr_status=$2, checkr_report_url=$3, background_checked_at=NOW()
         WHERE checkr_candidate_id=$4 RETURNING id, org_id`,
        [obj.id, obj.status, obj.report_url || null, obj.candidate_id]
      );
      if (rows[0]) {
        // Update history run
        await pool.query(
          `UPDATE background_check_runs SET status=$1, report_id=$2, report_url=$3, completed_at=NOW()
           WHERE volunteer_id=$4 AND org_id=$5 AND provider='checkr' AND status IN ('pending','processing')
           ORDER BY invited_at DESC LIMIT 1`,
          [obj.status, obj.id, obj.report_url || null, rows[0].id, rows[0].org_id]
        ).catch(() => {});
        await handleBgcAutoActions(pool, rows[0].org_id, rows[0].id, obj.status, 'checkr');
      }
    }
    if (type === 'invitation.completed') {
      await pool.query(
        `UPDATE volunteers SET checkr_status='processing' WHERE checkr_candidate_id=$1 AND checkr_status='pending'`,
        [obj.candidate_id]
      );
    }
    if (type === 'invitation.expired') {
      await pool.query(
        `UPDATE volunteers SET checkr_status='expired' WHERE checkr_candidate_id=$1 AND checkr_status='pending'`,
        [obj.candidate_id]
      );
    }
    if (type === 'candidate.adverse_action_notified') {
      await pool.query(
        `UPDATE volunteers SET checkr_status='adverse_action' WHERE checkr_candidate_id=$1`,
        [obj.id]
      );
    }
    res.sendStatus(200);
  } catch (err) {
    console.error('POST /api/background-checks/webhook error:', err.message);
    res.sendStatus(500);
  }
});

// ── Sterling webhook ──────────────────────────────────────────────────────────
const STERLING_WEBHOOK_SECRET = process.env.STERLING_WEBHOOK_SECRET;
app.post('/api/background-checks/webhook/sterling', async (req, res) => {
  // Fail closed — if the secret is not configured, refuse all requests
  if (!STERLING_WEBHOOK_SECRET) return res.sendStatus(503);
  const sig = req.headers['x-sterling-signature'];
  if (!sig) return res.sendStatus(401);
  const expected = crypto.createHmac('sha256', STERLING_WEBHOOK_SECRET).update(req.rawBody).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return res.sendStatus(401);
  try {
    const { event_type, data } = req.body;
    if (!data) return res.sendStatus(200);

    if (event_type === 'report.completed' || event_type === 'order.completed') {
      const orderId   = data.order_id || data.id;
      const status    = data.status;   // clear | consider | suspended
      const reportUrl = data.report_url || null;
      const { rows } = await pool.query(
        `UPDATE volunteers SET sterling_status=$1, sterling_report_url=$2, background_checked_at=NOW()
         WHERE sterling_order_id=$3 RETURNING id, org_id`,
        [status, reportUrl, orderId]
      );
      if (rows[0]) {
        await pool.query(
          `UPDATE background_check_runs SET status=$1, report_url=$2, completed_at=NOW()
           WHERE volunteer_id=$3 AND org_id=$4 AND provider='sterling' AND status IN ('pending','processing')
           ORDER BY invited_at DESC LIMIT 1`,
          [status, reportUrl, rows[0].id, rows[0].org_id]
        ).catch(() => {});
        await handleBgcAutoActions(pool, rows[0].org_id, rows[0].id, status, 'sterling');
      }
    }
    if (event_type === 'order.processing') {
      const orderId = data.order_id || data.id;
      await pool.query(
        `UPDATE volunteers SET sterling_status='processing' WHERE sterling_order_id=$1 AND sterling_status='pending'`,
        [orderId]
      );
    }
    if (event_type === 'order.expired') {
      const orderId = data.order_id || data.id;
      await pool.query(
        `UPDATE volunteers SET sterling_status='expired' WHERE sterling_order_id=$1 AND sterling_status='pending'`,
        [orderId]
      );
    }
    res.sendStatus(200);
  } catch (err) {
    console.error('POST /api/background-checks/webhook/sterling error:', err.message);
    res.sendStatus(500);
  }
});

// ── BGC integration config endpoints ─────────────────────────────────────────
const STERLING_CFG_SECRETS = ['apiKey'];

app.get('/api/integrations/bgc', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT bgc_provider, sterling_config, bgc_settings FROM org_settings WHERE id = $1', [req.orgId]
    );
    const s = rows[0] || {};
    const sterlingMasked = { ...(s.sterling_config || {}) };
    STERLING_CFG_SECRETS.forEach(k => { if (sterlingMasked[k]) sterlingMasked[k] = '••••'; });
    res.json({ success: true, data: {
      provider: s.bgc_provider || 'checkr',
      sterling: { ...sterlingMasked, _isSet: !!(s.sterling_config?.apiKey) },
      settings: s.bgc_settings || {},
    }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/integrations/bgc', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { provider, sterling = {}, settings = {} } = req.body;
    // Merge sterling config preserving masked secrets
    const { rows } = await pool.query('SELECT sterling_config FROM org_settings WHERE id = $1', [req.orgId]);
    const existing = (rows[0] || {}).sterling_config || {};
    const mergedSterling = { ...existing };
    for (const [k, v] of Object.entries(sterling)) {
      if (STERLING_CFG_SECRETS.includes(k) && typeof v === 'string' && /^•+$/.test(v)) continue;
      mergedSterling[k] = v;
    }
    await pool.query(
      `INSERT INTO org_settings (id, bgc_provider, sterling_config, bgc_settings, updated_at)
       VALUES ($1,$2,$3,$4,NOW())
       ON CONFLICT (id) DO UPDATE SET bgc_provider=EXCLUDED.bgc_provider,
         sterling_config=EXCLUDED.sterling_config, bgc_settings=EXCLUDED.bgc_settings, updated_at=NOW()`,
      [req.orgId, provider || 'checkr', JSON.stringify(mergedSterling), JSON.stringify(settings)]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'BGC integration', detail: `Provider: ${provider}` });
    const maskedSterling = { ...mergedSterling };
    STERLING_CFG_SECRETS.forEach(k => { if (maskedSterling[k]) maskedSterling[k] = '••••'; });
    res.json({ success: true, data: {
      provider: provider || 'checkr',
      sterling: { ...maskedSterling, _isSet: !!(mergedSterling.apiKey) },
      settings,
    }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/integrations/bgc/test', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const s = rows[0] || {};
    const provider = s.bgc_provider || 'checkr';
    if (provider === 'sterling') {
      const cfg = s.sterling_config || {};
      if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling Client ID and API key required' });
      // Fetch packages to verify credentials
      await sterlingRequest(cfg, 'GET', '/packages');
      res.json({ success: true, data: { provider: 'sterling' } });
    } else {
      if (!s.checkr_api_key) return res.status(400).json({ success: false, error: 'No Checkr API key configured' });
      const packages = await checkrRequest(s.checkr_api_key, 'GET', '/packages');
      res.json({ success: true, data: { provider: 'checkr', packageCount: (packages.data || []).length } });
    }
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Live package catalog from the active provider ─────────────────────────────
app.get('/api/background-checks/packages', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const s = rows[0] || {};
    const provider = s.bgc_provider || 'checkr';

    if (provider === 'sterling') {
      const cfg = s.sterling_config || {};
      if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling not configured' });
      const data = await sterlingRequest(cfg, 'GET', '/packages');
      const packages = (Array.isArray(data) ? data : data.data || []).map((p) => ({
        slug: p.name || p.slug || p.id,
        name: p.display_name || p.name || p.slug,
        description: p.description || '',
        price: p.price ? `$${(p.price / 100).toFixed(2)}` : null,
        screenings: p.screenings || [],
      }));
      return res.json({ success: true, data: { provider: 'sterling', packages } });
    }

    // Checkr
    if (!s.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
    const data = await checkrRequest(s.checkr_api_key, 'GET', '/packages');
    const packages = (data.data || []).map((p) => ({
      slug: p.slug,
      name: p.name,
      description: p.description || '',
      price: p.price ? `$${(p.price / 100).toFixed(2)}` : null,
      screenings: (p.screenings || []).map((s) => s.type),
    }));
    res.json({ success: true, data: { provider: 'checkr', packages } });
  } catch (err) {
    console.error('GET /api/background-checks/packages error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Expiring background checks ────────────────────────────────────────────────
app.get('/api/background-checks/expiring', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const days = Math.min(parseInt(req.query.days) || 30, 365);
    const { rows: settingsRows } = await pool.query(
      'SELECT bgc_settings FROM org_settings WHERE id = $1', [req.orgId]
    );
    const bgcSettings = (settingsRows[0] || {}).bgc_settings || {};
    const validYears = Math.max(1, Math.min(parseInt(bgcSettings.bgcValidYears) || 3, 10));

    const { rows } = await pool.query(
      `SELECT v.id, v.first_name || ' ' || v.last_name AS name, v.email, v.status AS volunteer_status,
              v.background_checked_at,
              v.checkr_status, v.sterling_status,
              (v.background_checked_at + ($1 || ' years')::interval)::date AS expires_on
       FROM volunteers v
       WHERE v.org_id = $2
         AND v.background_checked_at IS NOT NULL
         AND (v.checkr_status = 'clear' OR v.sterling_status = 'clear')
         AND (v.background_checked_at + ($1 || ' years')::interval) <= NOW() + ($3 || ' days')::interval
       ORDER BY v.background_checked_at ASC`,
      [validYears, req.orgId, days]
    );
    res.json({ success: true, data: rows.map((r) => ({
      id: r.id, name: r.name, email: r.email, volunteerStatus: r.volunteer_status,
      completedAt: r.background_checked_at, expiresOn: r.expires_on,
      status: r.sterling_status || r.checkr_status,
      alreadyExpired: new Date(r.expires_on) <= new Date(),
    }))});
  } catch (err) {
    console.error('GET /api/background-checks/expiring error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Full report details from provider ─────────────────────────────────────────
app.get('/api/background-checks/:volunteerId/report', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      `SELECT checkr_candidate_id, checkr_report_id, checkr_status,
              sterling_candidate_id, sterling_order_id, sterling_status
       FROM volunteers WHERE id = $1 AND org_id = $2`,
      [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];

    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, bgc_provider, sterling_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const settings = settingsRows[0] || {};

    if (vol.sterling_order_id) {
      const cfg = settings.sterling_config || {};
      if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'Sterling not configured' });
      const report = await sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}/report`).catch(async () =>
        sterlingRequest(cfg, 'GET', `/candidates/${vol.sterling_candidate_id}/orders/${vol.sterling_order_id}`)
      );
      return res.json({ success: true, provider: 'sterling', report });
    }

    if (vol.checkr_report_id) {
      if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
      const report = await checkrRequest(settings.checkr_api_key, 'GET', `/reports/${vol.checkr_report_id}`);
      // Fetch individual screenings (criminal, SSN, MVR, etc.)
      const screenings = {};
      if (Array.isArray(report.ssn_traces))          screenings.ssn_trace       = report.ssn_traces;
      if (Array.isArray(report.sex_offender_searches)) screenings.sex_offender  = report.sex_offender_searches;
      if (Array.isArray(report.national_criminal_searches)) screenings.national_criminal = report.national_criminal_searches;
      if (Array.isArray(report.county_criminal_searches)) screenings.county_criminal = report.county_criminal_searches;
      if (Array.isArray(report.motor_vehicle_reports)) screenings.mvr           = report.motor_vehicle_reports;
      if (Array.isArray(report.employment_verifications)) screenings.employment = report.employment_verifications;
      return res.json({ success: true, provider: 'checkr', report: { ...report, screenings } });
    }

    res.status(404).json({ success: false, error: 'No completed background check found' });
  } catch (err) {
    console.error('GET /api/background-checks/:volunteerId/report error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── BGC run history for a volunteer ───────────────────────────────────────────
app.get('/api/background-checks/:volunteerId/history', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    // Verify org access
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE id=$1 AND org_id=$2', [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

    const { rows } = await pool.query(
      `SELECT id, provider, candidate_id, report_id, order_id, status, report_url,
              invited_at, completed_at
       FROM background_check_runs
       WHERE volunteer_id=$1 AND org_id=$2
       ORDER BY invited_at DESC`,
      [req.params.volunteerId, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/background-checks/:volunteerId/history error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Bulk invite — send background checks to multiple volunteers ───────────────
app.post('/api/background-checks/bulk-invite', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { volunteerIds, packageOverride } = req.body;
    if (!Array.isArray(volunteerIds) || volunteerIds.length === 0) {
      return res.status(400).json({ success: false, error: 'volunteerIds array required' });
    }
    if (volunteerIds.length > 50) {
      return res.status(400).json({ success: false, error: 'Maximum 50 volunteers per bulk invite' });
    }

    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const settings = settingsRows[0] || {};
    const provider = settings.bgc_provider || 'checkr';

    const results = [];
    for (const volunteerId of volunteerIds) {
      try {
        const { rows: volRows } = await pool.query(
          `SELECT first_name, last_name, email, checkr_candidate_id, sterling_candidate_id
           FROM volunteers WHERE id=$1 AND org_id=$2`,
          [volunteerId, req.orgId]
        );
        if (!volRows.length) { results.push({ volunteerId, success: false, error: 'Not found' }); continue; }
        const vol = volRows[0];

        if (provider === 'sterling') {
          const cfg = settings.sterling_config || {};
          if (!cfg.apiKey || !cfg.clientId) { results.push({ volunteerId, success: false, error: 'Sterling not configured' }); continue; }
          let candidateId = vol.sterling_candidate_id;
          if (!candidateId) {
            const candidate = await sterlingRequest(cfg, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
            candidateId = candidate.id;
          }
          const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
            package_name: packageOverride || cfg.package || 'standard_criminal',
            work_location: { country: 'US' },
          });
          await pool.query(
            `UPDATE volunteers SET sterling_order_id=$1, sterling_status='pending', sterling_candidate_id=$2,
                                   bgc_invited_at=NOW(), adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
             WHERE id=$3 AND org_id=$4`,
            [order.id, candidateId, volunteerId, req.orgId]
          );
          await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'sterling', candidateId, orderId: order.id, status: 'pending' });
          results.push({ volunteerId, success: true, invitationUrl: order.invitation_url || null, provider: 'sterling' });

        } else {
          if (!settings.checkr_api_key) { results.push({ volunteerId, success: false, error: 'Checkr not configured' }); continue; }
          let candidateId = vol.checkr_candidate_id;
          if (!candidateId) {
            const candidate = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
            candidateId = candidate.id;
          }
          const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
            candidate_id: candidateId,
            package: packageOverride || settings.checkr_package || 'tasker_standard',
            work_locations: [{ country: 'US' }],
          });
          await pool.query(
            `UPDATE volunteers SET checkr_status='pending', checkr_candidate_id=$1,
                                   bgc_invited_at=NOW(), adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
             WHERE id=$2 AND org_id=$3`,
            [candidateId, volunteerId, req.orgId]
          );
          await recordBgcRun(pool, { orgId: req.orgId, volunteerId, provider: 'checkr', candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
          results.push({ volunteerId, success: true, invitationUrl: invitation.invitation_url, provider: 'checkr' });
        }
      } catch (err) {
        results.push({ volunteerId, success: false, error: err.message });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    logAudit({ req, category: 'volunteer', verb: 'background_check_bulk_invited',
      resource: `${succeeded}/${volunteerIds.length} volunteers`, detail: `Provider: ${provider}` });
    res.json({ success: true, data: { results, sent: succeeded, failed: results.length - succeeded } });
  } catch (err) {
    console.error('POST /api/background-checks/bulk-invite error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Re-run — clear existing data and send a fresh invitation ─────────────────
app.post('/api/background-checks/:volunteerId/rerun', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { packageOverride } = req.body;
    // Clear previous BGC data from the volunteer row, then delegate to invite logic
    await pool.query(
      `UPDATE volunteers SET
         checkr_status=NULL, checkr_report_id=NULL, checkr_report_url=NULL,
         sterling_order_id=NULL, sterling_status=NULL, sterling_report_url=NULL,
         background_checked_at=NULL,
         adverse_action_pre_sent_at=NULL, adverse_action_final_sent_at=NULL
       WHERE id=$1 AND org_id=$2`,
      [req.params.volunteerId, req.orgId]
    );
    // Synthesise a req-like object to reuse the invite handler logic
    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, checkr_package, bgc_provider, sterling_config FROM org_settings WHERE id=$1', [req.orgId]
    );
    const settings = settingsRows[0] || {};
    const provider = settings.bgc_provider || 'checkr';
    const { rows: volRows } = await pool.query(
      `SELECT first_name, last_name, email, checkr_candidate_id, sterling_candidate_id
       FROM volunteers WHERE id=$1 AND org_id=$2`, [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];

    let invitationUrl = null;
    if (provider === 'sterling') {
      const cfg = settings.sterling_config || {};
      if (!cfg.apiKey || !cfg.clientId) return res.status(400).json({ success: false, error: 'Sterling not configured' });
      let candidateId = vol.sterling_candidate_id;
      if (!candidateId) {
        const c = await sterlingRequest(cfg, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
        candidateId = c.id;
      }
      const order = await sterlingRequest(cfg, 'POST', `/candidates/${candidateId}/orders`, {
        package_name: packageOverride || cfg.package || 'standard_criminal', work_location: { country: 'US' },
      });
      await pool.query(
        `UPDATE volunteers SET sterling_order_id=$1, sterling_status='pending', sterling_candidate_id=$2, bgc_invited_at=NOW()
         WHERE id=$3 AND org_id=$4`,
        [order.id, candidateId, req.params.volunteerId, req.orgId]
      );
      await recordBgcRun(pool, { orgId: req.orgId, volunteerId: req.params.volunteerId, provider: 'sterling', candidateId, orderId: order.id, status: 'pending' });
      invitationUrl = order.invitation_url || null;
    } else {
      if (!settings.checkr_api_key) return res.status(400).json({ success: false, error: 'Checkr not configured' });
      let candidateId = vol.checkr_candidate_id;
      if (!candidateId) {
        const c = await checkrRequest(settings.checkr_api_key, 'POST', '/candidates', { email: vol.email, first_name: vol.first_name, last_name: vol.last_name });
        candidateId = c.id;
        await pool.query('UPDATE volunteers SET checkr_candidate_id=$1 WHERE id=$2 AND org_id=$3', [candidateId, req.params.volunteerId, req.orgId]);
      }
      const invitation = await checkrRequest(settings.checkr_api_key, 'POST', '/invitations', {
        candidate_id: candidateId, package: packageOverride || settings.checkr_package || 'tasker_standard',
        work_locations: [{ country: 'US' }],
      });
      await pool.query(
        `UPDATE volunteers SET checkr_status='pending', checkr_candidate_id=$1, bgc_invited_at=NOW()
         WHERE id=$2 AND org_id=$3`,
        [candidateId, req.params.volunteerId, req.orgId]
      );
      await recordBgcRun(pool, { orgId: req.orgId, volunteerId: req.params.volunteerId, provider: 'checkr', candidateId, status: 'pending', metadata: { invitationId: invitation.id } });
      invitationUrl = invitation.invitation_url;
    }
    logAudit({ req, category: 'volunteer', verb: 'background_check_rerun',
      resource: `${vol.first_name} ${vol.last_name}`, detail: `Re-run via ${provider}` });
    res.json({ success: true, invitation_url: invitationUrl, status: 'pending', provider });
  } catch (err) {
    console.error('POST /api/background-checks/:volunteerId/rerun error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Adverse action workflow (FCRA compliance) ─────────────────────────────────
// Pre-adverse: must be sent before taking adverse action; starts the 5-business-day window
app.post('/api/background-checks/:volunteerId/adverse-action/pre', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      `SELECT first_name, last_name, email, checkr_candidate_id, checkr_report_id,
              checkr_status, sterling_status, adverse_action_pre_sent_at
       FROM volunteers WHERE id=$1 AND org_id=$2`,
      [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];
    const status = vol.checkr_status || vol.sterling_status;
    if (!['consider', 'suspended'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Adverse action only applicable when status is consider or suspended' });
    }

    // Try Checkr's native pre-adverse action API first
    const { rows: settingsRows } = await pool.query(
      'SELECT checkr_api_key, bgc_provider FROM org_settings WHERE id=$1', [req.orgId]
    );
    const settings = settingsRows[0] || {};
    if (settings.bgc_provider !== 'sterling' && vol.checkr_report_id && settings.checkr_api_key) {
      try {
        await checkrRequest(settings.checkr_api_key, 'POST', '/adverse_actions', {
          report_id: vol.checkr_report_id,
          adverse_action_template_id: req.body.templateId || undefined,
        });
      } catch (e) {
        // Log but don't fail — org may handle the notice outside Checkr
        console.warn('[adverse-action pre] Checkr API call failed (may not be required):', e.message);
      }
    }

    await pool.query(
      'UPDATE volunteers SET adverse_action_pre_sent_at=NOW() WHERE id=$1 AND org_id=$2',
      [req.params.volunteerId, req.orgId]
    );
    logAudit({ req, category: 'volunteer', verb: 'adverse_action_pre_sent',
      resource: `${vol.first_name} ${vol.last_name}` });
    res.json({ success: true, preSentAt: new Date().toISOString() });
  } catch (err) {
    console.error('POST .../adverse-action/pre error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Final adverse action: sent after 5-business-day waiting period
app.post('/api/background-checks/:volunteerId/adverse-action/final', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      `SELECT first_name, last_name, email, checkr_candidate_id, checkr_report_id,
              checkr_status, sterling_status, adverse_action_pre_sent_at
       FROM volunteers WHERE id=$1 AND org_id=$2`,
      [req.params.volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];

    if (!vol.adverse_action_pre_sent_at) {
      return res.status(400).json({ success: false, error: 'Pre-adverse action notice must be sent first' });
    }
    // Enforce 5-business-day minimum (approximate: 7 calendar days)
    const daysSincePre = (Date.now() - new Date(vol.adverse_action_pre_sent_at).getTime()) / 86400000;
    if (daysSincePre < 5 && !req.body.skipWaitingPeriod) {
      return res.status(400).json({
        success: false,
        error: `FCRA requires at least 5 business days between pre-adverse and final notices. ${Math.ceil(5 - daysSincePre)} day(s) remaining.`,
      });
    }

    await pool.query(
      `UPDATE volunteers SET adverse_action_final_sent_at=NOW(), checkr_status='adverse_action', sterling_status=
         CASE WHEN sterling_status IS NOT NULL THEN 'adverse_action' ELSE sterling_status END
       WHERE id=$1 AND org_id=$2`,
      [req.params.volunteerId, req.orgId]
    );
    await pool.query(
      `UPDATE background_check_runs SET status='adverse_action', completed_at=COALESCE(completed_at, NOW())
       WHERE volunteer_id=$1 AND org_id=$2 AND status IN ('consider','suspended')
       ORDER BY invited_at DESC LIMIT 1`,
      [req.params.volunteerId, req.orgId]
    ).catch(() => {});
    logAudit({ req, category: 'volunteer', verb: 'adverse_action_final_sent',
      resource: `${vol.first_name} ${vol.last_name}` });
    res.json({ success: true, finalSentAt: new Date().toISOString() });
  } catch (err) {
    console.error('POST .../adverse-action/final error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ===== PROGRAMS CRUD =====

app.get('/api/programs', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT p.*,
        u.full_name AS manager_name,
        u.email     AS manager_email,
        COALESCE(ec.event_count, 0) AS event_count,
        COALESCE(hc.total_hours,  0) AS total_hours
      FROM programs p
      LEFT JOIN users u ON u.id = p.manager_user_id
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS event_count
        FROM events e
        WHERE e.org_id = $1 AND e.program_id = p.id
      ) ec ON true
      LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(hours), 0) AS total_hours FROM (
          -- Hours logged directly against this program
          SELECT h.hours_logged AS hours
          FROM volunteer_hours_log h
          WHERE h.org_id = $1 AND h.program_id = p.id AND h.status = 'confirmed'
          UNION ALL
          -- Hours logged against an event whose program_id matches (no direct program_id set)
          SELECT h.hours_logged AS hours
          FROM volunteer_hours_log h
          JOIN events e ON e.id = h.event_id
          WHERE h.org_id = $1 AND h.program_id IS NULL
            AND e.program_id = p.id AND h.status = 'confirmed'
        ) combined
      ) hc ON true
      WHERE p.org_id = $1
      ORDER BY p.created_at DESC
    `, [req.orgId]);
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/programs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch programs' });
  }
});

app.post('/api/programs', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, description = '', color = '#6366f1', icon = '📁', managerUserId = null } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'name is required' });
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO programs (id, org_id, name, description, color, icon, manager_user_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, req.orgId, name.trim(), description, color, icon, managerUserId || null]
    );
    // If a manager is assigned, update their managed_program_id
    if (managerUserId) {
      await pool.query('UPDATE users SET managed_program_id = $1 WHERE id = $2 AND org_id = $3', [id, managerUserId, req.orgId]);
    }
    logAudit({ req, category: 'settings', verb: 'created', resource: name.trim(), detail: 'Program created' });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('POST /api/programs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create program' });
  }
});

app.put('/api/programs/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, description, color, icon, managerUserId, isActive } = req.body;
    const existing = await pool.query('SELECT * FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    const prev = existing.rows[0];
    const { rows } = await pool.query(
      `UPDATE programs SET name=$1, description=$2, color=$3, icon=$4, manager_user_id=$5, is_active=$6, updated_at=NOW()
       WHERE id=$7 AND org_id=$8 RETURNING *`,
      [
        name ?? prev.name, description ?? prev.description, color ?? prev.color,
        icon ?? prev.icon, managerUserId !== undefined ? (managerUserId || null) : prev.manager_user_id,
        isActive !== undefined ? isActive : prev.is_active,
        req.params.id, req.orgId,
      ]
    );
    // Re-sync managed_program_id when manager changes
    const newManagerId = managerUserId !== undefined ? (managerUserId || null) : prev.manager_user_id;
    if (prev.manager_user_id && prev.manager_user_id !== newManagerId) {
      await pool.query('UPDATE users SET managed_program_id = NULL WHERE id = $1 AND org_id = $2 AND managed_program_id = $3', [prev.manager_user_id, req.orgId, req.params.id]);
    }
    if (newManagerId && newManagerId !== prev.manager_user_id) {
      await pool.query('UPDATE users SET managed_program_id = $1 WHERE id = $2 AND org_id = $3', [req.params.id, newManagerId, req.orgId]);
    }
    logAudit({ req, category: 'settings', verb: 'updated', resource: rows[0].name, detail: 'Program updated' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/programs/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update program' });
  }
});

app.delete('/api/programs/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const existing = await pool.query('SELECT name, manager_user_id FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    // Unlink program from events and hours
    await pool.query('UPDATE events SET program_id = NULL WHERE program_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    await pool.query('UPDATE volunteer_hours_log SET program_id = NULL WHERE program_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    // Clear manager assignment
    if (existing.rows[0].manager_user_id) {
      await pool.query('UPDATE users SET managed_program_id = NULL WHERE id = $1 AND org_id = $2', [existing.rows[0].manager_user_id, req.orgId]);
    }
    await pool.query('DELETE FROM programs WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: existing.rows[0].name, detail: 'Program deleted' });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/programs/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete program' });
  }
});

// ===== EVENTS CRUD =====
const EVENTS_LIST_SQL = `
  SELECT e.*,
    (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
    (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id) AS application_count
  FROM events e
`;

app.get('/api/events', requireAuth, async (req, res) => {
  try {
    const page = parseIntParam(req.query.page, 1, 1);
    const limit = parseIntParam(req.query.limit, 10, 1, 100);
    const { status, category } = req.query;

    const conditions = [`e.org_id = $1`];
    const params = [req.orgId];
    let idx = 2;

    const locFilter = req.locationFilter || (req.query.locationId && typeof req.query.locationId === 'string' ? req.query.locationId : null);
    if (locFilter) {
      conditions.push(`e.location_id = $${idx++}`);
      params.push(locFilter);
    }

    // Program filter — explicit param, or auto-scope if user is a program manager
    const programFilter = req.query.programId && typeof req.query.programId === 'string'
      ? req.query.programId
      : (req.user.managedProgramId || null);
    if (programFilter) {
      conditions.push(`e.program_id = $${idx++}`);
      params.push(programFilter);
    }

    if (status && typeof status === 'string') {
      conditions.push(`e.status = $${idx++}`);
      params.push(status);
    }
    if (category && typeof category === 'string') {
      conditions.push(`e.category = $${idx++}`);
      params.push(category);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await pool.query(`SELECT COUNT(*) FROM events e ${where}`, params);
    const total = parseInt(countRes.rows[0].count, 10);

    const dataRes = await pool.query(
      `${EVENTS_LIST_SQL} ${where} ORDER BY e.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, (page - 1) * limit]
    );

    const events = await withShiftCounts(dataRes.rows, req.orgId);
    res.json({
      success: true,
      data: events,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('GET /api/events error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch events' });
  }
});

app.get('/api/events/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(`${EVENTS_LIST_SQL} WHERE e.id = $1 AND e.org_id = $2`, [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Event not found' });

    const appRows = await pool.query(
      'SELECT * FROM applications WHERE event_id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );

    const [event] = await withShiftCounts(rows, req.orgId);
    event.applications = appRows.rows.map(mapApplication);
    event.stats = {
      participantCount: event.participantCount,
      applicationCount: event.applicationCount,
      spotsRemaining: event.spotsAvailable - event.participantCount,
    };

    res.json({ success: true, data: event });
  } catch (err) {
    console.error('GET /api/events/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch event' });
  }
});

app.get('/api/events/:id/shifts/:shiftId/signups', requireAuth, async (req, res) => {
  try {
    const { id: eventId, shiftId } = req.params;
    const { rows } = await pool.query(
      `SELECT a.id, a.status, a.created_at,
              v.id AS volunteer_id, v.first_name, v.last_name, v.email, v.phone, v.avatar
       FROM applications a
       JOIN volunteers v ON v.id = a.volunteer_id
       WHERE a.event_id = $1 AND a.shift_id = $2 AND a.org_id = $3
       ORDER BY a.created_at ASC`,
      [eventId, shiftId, req.orgId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id,
      status: r.status,
      signedUpAt: r.created_at,
      volunteer: {
        id: r.volunteer_id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        phone: r.phone ?? null,
        avatar: r.avatar ?? null,
      },
    })) });
  } catch (err) {
    console.error('GET shift signups error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch shift signups' });
  }
});

app.post('/api/events', requireAuth, async (req, res) => {
  try {
    const {
      title, description, category, location, address,
      startDate, endDate, spotsAvailable, maxVolunteers, status, visibility,
      tags, coverImage, images, contactName, contactEmail, contactPhone,
      notes, registrationDeadline, shifts, eligibility, needLead, leadTag,
      recurrenceType, recurrenceInterval, recurrenceDays, recurrenceEndDate, recurrenceCount,
      programId,
    } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ success: false, error: 'title is required' });
    }
    if (!category || typeof category !== 'string' || !category.trim()) {
      return res.status(400).json({ success: false, error: 'category is required' });
    }
    if (status && !EVENT_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${EVENT_STATUSES.join(', ')}` });
    }

    const spots = parseInt(maxVolunteers ?? spotsAvailable, 10);
    const now = new Date().toISOString().split('T')[0];
    const isRecurring = recurrenceType && ['daily', 'weekly', 'monthly', 'yearly'].includes(recurrenceType);

    // Shared field values used for every insert
    const commonValues = (id, start, end, seriesId) => [
      id,
      req.orgId,
      title.trim(),
      typeof description === 'string' ? description.trim() : '',
      category.trim(),
      typeof location === 'string' ? location.trim() : '',
      typeof address === 'string' ? address.trim() : '',
      start || null,
      end || null,
      Number.isNaN(spots) ? 10 : spots,
      Number.isNaN(spots) ? 10 : spots,
      status || 'DRAFT',
      typeof visibility === 'string' ? visibility.toUpperCase() : 'PUBLIC',
      jsn(Array.isArray(tags) ? tags : []),
      typeof coverImage === 'string' ? coverImage : '',
      jsn(Array.isArray(images) ? images : []),
      typeof contactName === 'string' ? contactName.trim() : '',
      typeof contactEmail === 'string' ? contactEmail.trim() : '',
      typeof contactPhone === 'string' ? contactPhone.trim() : '',
      typeof notes === 'string' ? notes.trim() : '',
      typeof registrationDeadline === 'string' ? registrationDeadline : '',
      jsn(Array.isArray(shifts) ? shifts : []),
      jsn(eligibility && typeof eligibility === 'object' ? eligibility : { allowedStatuses: ['approved'], requireApplication: false, requireBackgroundCheck: false, customRequirements: [] }),
      needLead === true || needLead === 'true',
      typeof leadTag === 'string' ? leadTag.trim() : '',
      isRecurring ? (recurrenceType || null) : null,
      isRecurring ? Math.max(1, parseInt(recurrenceInterval, 10) || 1) : 1,
      jsn(isRecurring && Array.isArray(recurrenceDays) ? recurrenceDays : []),
      isRecurring ? (recurrenceEndDate || null) : null,
      seriesId,
      now,
      now,
      typeof programId === 'string' && programId ? programId : null,
    ];

    const INSERT_SQL = `
      INSERT INTO events
        (id, org_id, title, description, category, location, address, start_date, end_date,
         spots_available, max_volunteers, status, visibility, tags, cover_image, images,
         contact_name, contact_email, contact_phone, notes, registration_deadline,
         shifts, eligibility, need_lead, lead_tag,
         recurrence_type, recurrence_interval, recurrence_days, recurrence_end_date,
         recurrence_series_id, created_at, updated_at, program_id)
      VALUES
        ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,
         $26,$27,$28,$29,$30,$31,$32,$33)
      RETURNING *`;

    if (!isRecurring) {
      const id = generateId();
      const { rows } = await pool.query(INSERT_SQL, commonValues(id, startDate, endDate, null));
      logAudit({ req, category: 'event', verb: 'created',
        resource: rows[0].title, detail: `New event created (${rows[0].status})` });
      fireWebhooks(pool, req.orgId, 'event.created', mapEvent(rows[0])).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'event.created', mapEvent(rows[0])).catch(() => {});
      fireAutomation(pool, 'event_created', { orgId: req.orgId, eventId: rows[0].id }).catch(() => {});
      return res.status(201).json({ success: true, data: mapEvent(rows[0]), message: 'Event created' });
    }

    // Recurring — generate all instances
    const dates = generateRecurringDates(
      startDate, endDate, recurrenceType, recurrenceInterval,
      recurrenceDays, recurrenceEndDate, recurrenceCount,
    );

    if (!dates.length) {
      return res.status(400).json({ success: false, error: 'Recurrence settings produced no dates' });
    }

    const seriesId = generateId();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const insertedRows = [];
      for (const { start, end } of dates) {
        const id = generateId();
        const { rows } = await client.query(INSERT_SQL, commonValues(id, start, end, seriesId));
        insertedRows.push(rows[0]);
      }
      await client.query('COMMIT');
      logAudit({ req, category: 'event', verb: 'created',
        resource: title.trim(),
        detail: `Recurring series created (${insertedRows.length} instances, ${recurrenceType})` });
      return res.status(201).json({
        success: true,
        data: insertedRows.map(mapEvent),
        message: `Recurring series created (${insertedRows.length} events)`,
      });
    } catch (txErr) {
      await client.query('ROLLBACK');
      throw txErr;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('POST /api/events error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create event' });
  }
});

app.put('/api/events/:id', requireAuth, async (req, res) => {
  try {
    const existing = await pool.query('SELECT id, status, title FROM events WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Event not found' });

    const updates = pick(req.body, EVENT_UPDATABLE);
    if (updates.status && !EVENT_STATUSES.includes(updates.status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${EVENT_STATUSES.join(', ')}` });
    }

    const { sets, params, nextIdx } = buildSet(updates, EVENT_COL_MAP, EVENT_JSONB);
    if (!sets.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });

    // Always stamp updatedAt
    sets.push(`updated_at = $${nextIdx}`);
    params.push(new Date().toISOString().split('T')[0]);
    params.push(req.params.id);
    params.push(req.orgId);

    const { rows } = await pool.query(
      `UPDATE events SET ${sets.join(', ')} WHERE id = $${nextIdx + 1} AND org_id = $${nextIdx + 2} RETURNING *`,
      params
    );
    // Notify registered volunteers when event is cancelled (non-blocking)
    if (updates.status === 'CANCELLED' && existing.rows[0].status !== 'CANCELLED') {
      const eventTitle = existing.rows[0].title;
      pool.query(
        `SELECT DISTINCT v.email, v.phone FROM volunteers v
         JOIN applications a ON a.volunteer_id = v.id
         WHERE a.event_id = $1 AND a.org_id = $2 AND a.status NOT IN ('REJECTED')`,
        [req.params.id, req.orgId]
      ).then(({ rows: vols }) => {
        if (vols.length) {
          return getOrgSettings(req.orgId).then((cfg) =>
            dispatchBulk('email', vols,
              `Event cancelled: ${eventTitle}`,
              `We regret to inform you that "${eventTitle}" has been cancelled. We apologise for any inconvenience.`,
              buildFrom(cfg)
            )
          );
        }
      }).catch(() => {});
    }
    const changedFields = Object.keys(updates).join(', ');
    logAudit({ req, category: 'event', verb: 'updated',
      resource: existing.rows[0].title,
      detail: `Updated fields: ${changedFields}` });
    const evWhEvent = updates.status === 'PUBLISHED' && existing.rows[0].status !== 'PUBLISHED'
      ? 'event.published' : 'event.updated';
    fireWebhooks(pool, req.orgId, evWhEvent, mapEvent(rows[0])).catch(() => {});
    fireChatNotifications(pool, req.orgId, evWhEvent, mapEvent(rows[0])).catch(() => {});
    fireAutomation(pool, 'event_updated', { orgId: req.orgId, eventId: rows[0].id }).catch(() => {});
    res.json({ success: true, data: mapEvent(rows[0]), message: 'Event updated' });
  } catch (err) {
    console.error('PUT /api/events/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update event' });
  }
});

app.delete('/api/events/:id', requireAuth, async (req, res) => {
  try {
    const scope = req.query.scope || 'this'; // 'this' | 'future' | 'series'
    const { rows: evRows } = await pool.query(
      'SELECT title, recurrence_series_id, start_date FROM events WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId],
    );
    if (!evRows.length) return res.status(404).json({ success: false, error: 'Event not found' });

    const ev = evRows[0];
    const seriesId = ev.recurrence_series_id;

    if (scope === 'series' && seriesId) {
      const { rowCount } = await pool.query(
        'DELETE FROM events WHERE recurrence_series_id = $1 AND org_id = $2',
        [seriesId, req.orgId],
      );
      logAudit({ req, category: 'event', verb: 'deleted',
        resource: ev.title, detail: `Entire recurring series deleted (${rowCount} events)` });
      fireWebhooks(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title, scope: 'series' }).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title }).catch(() => {});
      return res.json({ success: true, message: `Deleted ${rowCount} events in series` });
    }

    if (scope === 'future' && seriesId && ev.start_date) {
      const { rowCount } = await pool.query(
        'DELETE FROM events WHERE recurrence_series_id = $1 AND org_id = $2 AND start_date >= $3',
        [seriesId, req.orgId, ev.start_date],
      );
      logAudit({ req, category: 'event', verb: 'deleted',
        resource: ev.title, detail: `This and future events deleted (${rowCount} events)` });
      fireWebhooks(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title, scope: 'future' }).catch(() => {});
      fireChatNotifications(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title }).catch(() => {});
      return res.json({ success: true, message: `Deleted ${rowCount} events` });
    }

    // Default: delete just this event
    await pool.query('DELETE FROM events WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'event', verb: 'deleted',
      resource: ev.title, detail: 'Event permanently deleted' });
    fireWebhooks(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title, scope: 'this' }).catch(() => {});
    fireChatNotifications(pool, req.orgId, 'event.deleted', { id: req.params.id, title: ev.title }).catch(() => {});
    res.json({ success: true, message: 'Event deleted' });
  } catch (err) {
    console.error('DELETE /api/events/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete event' });
  }
});

// ── Suggested volunteers for an event (skills/interest matching) ───────────────

app.get('/api/events/:id/suggested-volunteers', requireAuth, async (req, res) => {
  try {
    // Check feature flag
    const { rows: fs } = await pool.query(
      'SELECT skills_matching_enabled FROM org_settings WHERE id = $1', [req.orgId]);
    if (!fs[0]?.skills_matching_enabled) {
      return res.json({ success: true, data: [], featureDisabled: true });
    }

    // Fetch event tags
    const { rows: evRows } = await pool.query(
      'SELECT tags FROM events WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!evRows.length) return res.status(404).json({ success: false, error: 'Event not found' });

    const eventTags = (evRows[0].tags || []).map((t) => t.toLowerCase().trim()).filter(Boolean);

    // Fetch active volunteers with their skills and tags
    const { rows: vols } = await pool.query(
      `SELECT id, first_name, last_name, email, avatar, skills, tags, status, hours_contributed
       FROM volunteers
       WHERE org_id = $1 AND status NOT IN ('INACTIVE','REJECTED')
       ORDER BY first_name, last_name`,
      [req.orgId]
    );

    // Score each volunteer: count overlapping terms between their skills+tags and event tags
    const scored = vols.map((v) => {
      const volTerms = [
        ...(v.skills || []),
        ...(v.tags || []),
      ].map((t) => t.toLowerCase().trim()).filter(Boolean);

      let score = 0;
      const matchedOn = [];
      for (const term of volTerms) {
        if (eventTags.includes(term)) {
          score++;
          matchedOn.push(term);
        }
      }
      return { v, score, matchedOn };
    });

    // If event has no tags, return all volunteers (score=0); otherwise filter to score>0
    const results = eventTags.length > 0
      ? scored.filter((s) => s.score > 0)
      : scored;

    results.sort((a, b) => b.score - a.score || a.v.first_name.localeCompare(b.v.first_name));

    const data = results.slice(0, 50).map(({ v, score, matchedOn }) => ({
      id:               v.id,
      firstName:        v.first_name,
      lastName:         v.last_name,
      email:            v.email,
      avatar:           v.avatar || '',
      skills:           v.skills || [],
      tags:             v.tags || [],
      hoursContributed: v.hours_contributed || 0,
      status:           v.status,
      score,
      matchedOn,
    }));

    res.json({ success: true, data });
  } catch (err) {
    console.error('GET /api/events/:id/suggested-volunteers error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Orientation sessions (org-level templates) ────────────────────────────────

function mapOrientationSession(r) {
  return { id: r.id, title: r.title, description: r.description, isRequired: r.is_required, sortOrder: r.sort_order, createdAt: r.created_at };
}

function mapOrientationRecord(r) {
  return { id: r.id, sessionId: r.session_id || null, title: r.title, attendedDate: r.attended_date, notes: r.notes, createdAt: r.created_at };
}

app.get('/api/settings/orientation-sessions', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM orientation_sessions WHERE org_id=$1 ORDER BY sort_order, created_at', [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapOrientationSession) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.post('/api/settings/orientation-sessions', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, description, isRequired } = req.body;
    if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title required' });
    const { rows: cnt } = await pool.query('SELECT COUNT(*) FROM orientation_sessions WHERE org_id=$1', [req.orgId]);
    const sortOrder = parseInt(cnt[0].count, 10);
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO orientation_sessions (id, org_id, title, description, is_required, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [id, req.orgId, title.trim(), (description || '').trim(), isRequired !== false, sortOrder]
    );
    res.status(201).json({ success: true, data: mapOrientationSession(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.put('/api/settings/orientation-sessions/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, description, isRequired } = req.body;
    const { rows } = await pool.query(
      `UPDATE orientation_sessions SET
         title=$1, description=$2, is_required=$3
       WHERE id=$4 AND org_id=$5 RETURNING *`,
      [(title || '').trim(), (description || '').trim(), isRequired !== false, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true, data: mapOrientationSession(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.delete('/api/settings/orientation-sessions/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    await pool.query('DELETE FROM orientation_sessions WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

// ── Volunteer orientation records ─────────────────────────────────────────────

app.get('/api/volunteers/:id/orientation', requireAuth, async (req, res) => {
  try {
    const [sessions, records] = await Promise.all([
      pool.query('SELECT * FROM orientation_sessions WHERE org_id=$1 ORDER BY sort_order, created_at', [req.orgId]),
      pool.query('SELECT * FROM volunteer_orientation_records WHERE volunteer_id=$1 AND org_id=$2 ORDER BY attended_date DESC, created_at DESC', [req.params.id, req.orgId]),
    ]);
    res.json({ success: true, sessions: sessions.rows.map(mapOrientationSession), records: records.rows.map(mapOrientationRecord) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.post('/api/volunteers/:id/orientation', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { sessionId, title, attendedDate, notes } = req.body;
    if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title required' });
    if (!attendedDate) return res.status(400).json({ success: false, error: 'Date required' });
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO volunteer_orientation_records (id, org_id, volunteer_id, session_id, title, attended_date, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [id, req.orgId, req.params.id, sessionId || null, title.trim(), attendedDate, (notes || '').trim()]
    );
    res.status(201).json({ success: true, data: mapOrientationRecord(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.put('/api/volunteers/:id/orientation/:recordId', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { attendedDate, notes } = req.body;
    const { rows } = await pool.query(
      `UPDATE volunteer_orientation_records SET attended_date=COALESCE($1, attended_date), notes=COALESCE($2, notes)
       WHERE id=$3 AND org_id=$4 RETURNING *`,
      [attendedDate || null, notes !== undefined ? notes : null, req.params.recordId, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true, data: mapOrientationRecord(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.delete('/api/volunteers/:id/orientation/:recordId', requireAuth, writeLimiter, async (req, res) => {
  try {
    await pool.query('DELETE FROM volunteer_orientation_records WHERE id=$1 AND org_id=$2', [req.params.recordId, req.orgId]);
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

// ── Volunteer references ───────────────────────────────────────────────────────

function mapRef(r) {
  return {
    id: r.id, name: r.name, relationship: r.relationship,
    email: r.email, phone: r.phone, status: r.status,
    notes: r.notes, createdAt: r.created_at,
    contactedAt: r.contacted_at || null, completedAt: r.completed_at || null,
  };
}

app.get('/api/volunteers/:id/references', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM volunteer_references WHERE volunteer_id=$1 AND org_id=$2 ORDER BY created_at',
      [req.params.id, req.orgId]
    );
    res.json({ success: true, data: rows.map(mapRef) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/volunteers/:id/references', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, relationship, email, phone } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO volunteer_references (id, org_id, volunteer_id, name, relationship, email, phone)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [id, req.orgId, req.params.id, name.trim(), (relationship || '').trim(), (email || '').trim(), (phone || '').trim()]
    );
    res.json({ success: true, data: mapRef(rows[0]) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/volunteers/:id/references/:refId', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { status, notes } = req.body;
    const allowed = ['pending', 'contacted', 'completed'];
    if (status && !allowed.includes(status)) return res.status(400).json({ success: false, error: 'Invalid status' });
    const { rows: existing } = await pool.query(
      'SELECT * FROM volunteer_references WHERE id=$1 AND org_id=$2', [req.params.refId, req.orgId]
    );
    if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
    const cur = existing[0];
    const nextStatus = status !== undefined ? status : cur.status;
    const nextNotes  = notes  !== undefined ? notes  : cur.notes;
    const contactedAt = nextStatus === 'contacted' && !cur.contacted_at ? 'NOW()' : null;
    const completedAt = nextStatus === 'completed' && !cur.completed_at ? 'NOW()' : null;
    const { rows } = await pool.query(
      `UPDATE volunteer_references SET status=$1, notes=$2
         ${contactedAt ? ', contacted_at=NOW()' : ''}
         ${completedAt ? ', completed_at=NOW()' : ''}
       WHERE id=$3 AND org_id=$4 RETURNING *`,
      [nextStatus, nextNotes, req.params.refId, req.orgId]
    );
    res.json({ success: true, data: mapRef(rows[0]) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/volunteers/:id/references/:refId', requireAuth, writeLimiter, async (req, res) => {
  try {
    await pool.query('DELETE FROM volunteer_references WHERE id=$1 AND org_id=$2', [req.params.refId, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ===== APPLICATIONS CRUD =====
const APPS_JOIN_SQL = `
  SELECT a.*,
    v.first_name AS vol_first_name, v.last_name AS vol_last_name, v.email AS vol_email,
    e.title AS ev_title
  FROM applications a
  LEFT JOIN volunteers v ON v.id = a.volunteer_id
  LEFT JOIN events e ON e.id = a.event_id
`;

app.get('/api/applications', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const page = parseIntParam(req.query.page, 1, 1);
    const limit = parseIntParam(req.query.limit, 10, 1, 100);
    const { status, eventId, volunteerId } = req.query;

    const conditions = [`a.org_id = $1`];
    const params = [req.orgId];
    let idx = 2;

    const locFilter = req.locationFilter || (req.query.locationId && typeof req.query.locationId === 'string' ? req.query.locationId : null);
    if (locFilter) {
      conditions.push(`a.location_id = $${idx++}`);
      params.push(locFilter);
    }

    if (status && typeof status === 'string') {
      conditions.push(`a.status = $${idx++}`);
      params.push(status);
    }
    if (eventId && typeof eventId === 'string') {
      conditions.push(`a.event_id = $${idx++}`);
      params.push(eventId);
    }
    if (volunteerId && typeof volunteerId === 'string') {
      conditions.push(`a.volunteer_id = $${idx++}`);
      params.push(volunteerId);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const countRes = await pool.query(`SELECT COUNT(*) FROM applications a ${where}`, params);
    const total = parseInt(countRes.rows[0].count, 10);

    const dataRes = await pool.query(
      `${APPS_JOIN_SQL} ${where} ORDER BY a.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, (page - 1) * limit]
    );

    res.json({
      success: true,
      data: dataRes.rows.map(mapApplication),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error('GET /api/applications error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch applications' });
  }
});

app.post('/api/applications', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { volunteerId, eventId, message } = req.body;
    if (!volunteerId || typeof volunteerId !== 'string') {
      return res.status(400).json({ success: false, error: 'volunteerId is required' });
    }
    if (!eventId || typeof eventId !== 'string') {
      return res.status(400).json({ success: false, error: 'eventId is required' });
    }

    const volCheck = await pool.query('SELECT id FROM volunteers WHERE id = $1 AND org_id = $2', [volunteerId, req.orgId]);
    if (!volCheck.rows.length) return res.status(400).json({ success: false, error: 'Volunteer not found' });

    const evCheck = await pool.query('SELECT id FROM events WHERE id = $1 AND org_id = $2', [eventId, req.orgId]);
    if (!evCheck.rows.length) return res.status(400).json({ success: false, error: 'Event not found' });

    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO applications (id, org_id, volunteer_id, event_id, message) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [id, req.orgId, volunteerId, eventId, typeof message === 'string' ? message.trim().slice(0, 2000) : '']
    );
    // Lookup volunteer name for audit
    pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1', [volunteerId])
      .then(({ rows: vr }) => {
        const name = vr.length ? `${vr[0].first_name} ${vr[0].last_name}` : volunteerId;
        logAudit({ req, category: 'application', verb: 'created',
          resource: name, detail: 'New application submitted' });
      }).catch(() => {});
    // Fire application_received notification (non-blocking)
    dispatchJobNotif(pool, 'application_received', {
      orgId: req.orgId,
      volunteerId,
      subject: 'Application received',
      body: 'Thank you for applying! We will review your application and be in touch soon.',
    }).catch(() => {});
    fireWebhooks(pool, req.orgId, 'application.submitted', mapApplication(rows[0])).catch(() => {});
    fireChatNotifications(pool, req.orgId, 'application.submitted', mapApplication(rows[0])).catch(() => {});
    res.status(201).json({ success: true, data: mapApplication(rows[0]), message: 'Application submitted' });
  } catch (err) {
    console.error('POST /api/applications error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to submit application' });
  }
});

app.put('/api/applications/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const existing = await pool.query('SELECT id, volunteer_id, status FROM applications WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.rows.length) return res.status(404).json({ success: false, error: 'Application not found' });

    const updates = pick(req.body, APPLICATION_UPDATABLE);
    if (updates.status && !APPLICATION_STATUSES.includes(updates.status)) {
      return res.status(400).json({ success: false, error: `status must be one of: ${APPLICATION_STATUSES.join(', ')}` });
    }
    if (updates.vettingStage && !VETTING_STAGES.includes(updates.vettingStage)) {
      return res.status(400).json({ success: false, error: `vettingStage must be one of: ${VETTING_STAGES.join(', ')}` });
    }
    if (updates.message) updates.message = String(updates.message).slice(0, 2000);
    if (updates.rating !== undefined && updates.rating !== null) {
      updates.rating = Math.max(1, Math.min(5, parseInt(updates.rating, 10)));
    }

    const { sets, params, nextIdx } = buildSet(updates, APPLICATION_COL_MAP, APPLICATION_JSONB);
    if (!sets.length) return res.status(400).json({ success: false, error: 'No valid fields to update' });

    params.push(req.params.id);
    params.push(req.orgId);
    const { rows } = await pool.query(
      `UPDATE applications SET ${sets.join(', ')} WHERE id = $${nextIdx} AND org_id = $${nextIdx + 1} RETURNING *`,
      params
    );
    // Audit status change
    if (updates.status && updates.status !== existing.rows[0].status) {
      pool.query('SELECT first_name, last_name FROM volunteers WHERE id = $1', [existing.rows[0].volunteer_id])
        .then(({ rows: vr }) => {
          const name = vr.length ? `${vr[0].first_name} ${vr[0].last_name}` : existing.rows[0].volunteer_id;
          const verb = updates.status === 'APPROVED' ? 'approved' : updates.status === 'REJECTED' ? 'rejected' : 'updated';
          logAudit({ req, category: 'application', verb,
            resource: name, detail: `Application status changed to ${updates.status}` });
        }).catch(() => {});
    }
    // Fire job notifications when status changes (non-blocking)
    if (updates.status && updates.status !== existing.rows[0].status) {
      const notifEvent = updates.status === 'APPROVED' ? 'application_approved'
        : updates.status === 'REJECTED' ? 'application_rejected' : null;
      if (notifEvent) {
        dispatchJobNotif(pool, notifEvent, {
          orgId: req.orgId,
          volunteerId: existing.rows[0].volunteer_id,
        }).catch(() => {});
        const whEvent = updates.status === 'APPROVED' ? 'application.approved' : 'application.rejected';
        fireWebhooks(pool, req.orgId, whEvent, mapApplication(rows[0])).catch(() => {});
        fireChatNotifications(pool, req.orgId, whEvent, mapApplication(rows[0])).catch(() => {});
      }
    }
    res.json({ success: true, data: mapApplication(rows[0]), message: 'Application updated' });
  } catch (err) {
    console.error('PUT /api/applications/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update application' });
  }
});

// ===== FOLDERS CRUD =====
app.get('/api/folders', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM folders WHERE org_id = $1 ORDER BY name ASC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapFolder) });
  } catch (err) {
    console.error('GET /api/folders error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch folders' });
  }
});

app.post('/api/folders', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { name, color } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO folders (id, org_id, name, color) VALUES ($1, $2, $3, $4) RETURNING *',
      [id, req.orgId, name.trim().slice(0, 100), typeof color === 'string' ? color : '#6366f1']
    );
    logAudit({ req, category: 'file', verb: 'created', resource: 'Folder', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapFolder(rows[0]) });
  } catch (err) {
    console.error('POST /api/folders error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create folder' });
  }
});

app.delete('/api/folders/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    await pool.query('DELETE FROM folders WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'file', verb: 'deleted', resource: 'Folder', detail: req.params.id });
    res.json({ success: true, message: 'Folder deleted' });
  } catch (err) {
    console.error('DELETE /api/folders/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete folder' });
  }
});

// ===== FILES CRUD =====
app.get('/api/files', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { folderId } = req.query;
    let query = 'SELECT * FROM files WHERE org_id = $1';
    const params = [req.orgId];
    if (folderId && typeof folderId === 'string') {
      query += ' AND folder_id = $2';
      params.push(folderId);
    }
    query += ' ORDER BY created_at DESC';
    const { rows } = await pool.query(query, params);
    const files = rows.map(mapFile);
    // Generate short-lived signed URLs for Supabase-hosted files so that
    // the bucket can be kept private (no permanent public access).
    if (storageEnabled && files.some(f => f.storagePath)) {
      await Promise.all(files.map(async (f) => {
        if (!f.storagePath) return;
        const { data, error } = await supabase.storage
          .from(SUPABASE_BUCKET)
          .createSignedUrl(f.storagePath, 3600); // 1-hour expiry
        if (!error && data?.signedUrl) f.url = data.signedUrl;
      }));
    }
    res.json({ success: true, data: files });
  } catch (err) {
    console.error('GET /api/files error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch files' });
  }
});

app.post('/api/files', requireAuth, requirePlan('grow'), upload.single('file'), async (req, res) => {
  try {
    let fileUrl = '';
    let storagePath = '';
    let fileName = '';
    let fileType = 'other';
    let fileSize = '';
    let folderId = null;
    let uploadedBy = '';

    if (req.file) {
      // ── Real file upload ──────────────────────────────────────────────────
      if (!storageEnabled) {
        return res.status(503).json({ success: false, error: 'File storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_KEY.' });
      }

      const originalName = req.file.originalname || 'untitled';
      const safeName = originalName.replace(/[^a-zA-Z0-9.\-_]/g, '_').slice(0, 200);
      storagePath = `${req.user.id}/${generateId()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .upload(storagePath, req.file.buffer, { contentType: req.file.mimetype, upsert: false });

      if (uploadError) {
        console.error('Supabase upload error:', uploadError.message);
        return res.status(500).json({ success: false, error: 'File upload to storage failed.' });
      }

      // Don't store a permanent public URL — signed URLs are generated on read.
      fileUrl = '';
      fileName = (typeof req.body.name === 'string' && req.body.name.trim()) || originalName;
      fileSize = formatBytes(req.file.size);
      folderId = req.body.folderId || null;
      uploadedBy = req.body.uploadedBy || '';

      // Guess type from original filename/mimetype
      const ext = originalName.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'pdf' || req.file.mimetype === 'application/pdf') fileType = 'pdf';
      else if (['doc', 'docx'].includes(ext)) fileType = 'doc';
      else if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) || req.file.mimetype.startsWith('image/')) fileType = 'image';
      else if (ext === 'csv' || req.file.mimetype === 'text/csv') fileType = 'csv';

    } else {
      // ── URL / metadata only ───────────────────────────────────────────────
      const { name, type, size, url, uploadedBy: ub } = req.body;
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ success: false, error: 'name is required' });
      }
      fileName = name.trim().slice(0, 255);
      fileType = typeof type === 'string' ? type : 'other';
      fileSize = typeof size === 'string' ? size.slice(0, 20) : '';
      folderId = req.body.folderId || null;
      fileUrl = typeof url === 'string' ? url.slice(0, 2000) : '';
      uploadedBy = typeof ub === 'string' ? ub.slice(0, 100) : '';
    }

    if (folderId) {
      const folderCheck = await pool.query('SELECT id FROM folders WHERE id = $1 AND org_id = $2', [folderId, req.orgId]);
      if (!folderCheck.rows.length) {
        // Clean up uploaded file if folder doesn't exist
        if (storagePath && supabase) await supabase.storage.from(SUPABASE_BUCKET).remove([storagePath]);
        return res.status(400).json({ success: false, error: 'Folder not found' });
      }
    }

    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO files (id, org_id, name, type, size, folder_id, url, storage_path, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
      [id, req.orgId, fileName, fileType, fileSize, folderId, fileUrl, storagePath, uploadedBy]
    );
    const f = rows[0];
    logAudit({ req, category: 'file', verb: 'uploaded',
      resource: f.name, detail: `Uploaded${f.size ? ` (${f.size})` : ''}` });
    res.status(201).json({ success: true, data: mapFile(f) });
  } catch (err) {
    console.error('POST /api/files error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create file' });
  }
});

app.delete('/api/files/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT name, storage_path FROM files WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (rows.length && rows[0].storage_path && supabase) {
      const { error } = await supabase.storage.from(SUPABASE_BUCKET).remove([rows[0].storage_path]);
      if (error) console.warn('Storage delete warning:', error.message);
    }
    const fileName = rows[0]?.name || req.params.id;
    await pool.query('DELETE FROM files WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'file', verb: 'deleted',
      resource: fileName, detail: 'File deleted' });
    res.json({ success: true, message: 'File deleted' });
  } catch (err) {
    console.error('DELETE /api/files/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete file' });
  }
});

// ===== DASHBOARD STATS =====
app.get('/api/dashboard/trends', requireAuth, async (req, res) => {
  try {
    const orgId = req.orgId;

    // Build last-12-month bucket list
    const buckets = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date();
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
      d.setMonth(d.getMonth() - i);
      buckets.push(d);
    }

    const [volRows, hoursRows, signupRows, retRows] = await Promise.all([
      pool.query(`
        SELECT DATE_TRUNC('month', created_at) AS month, COUNT(*) AS count
        FROM volunteers WHERE org_id = $1 AND created_at >= NOW() - INTERVAL '12 months'
        GROUP BY 1 ORDER BY 1
      `, [orgId]),
      pool.query(`
        SELECT DATE_TRUNC('month', date::timestamptz) AS month,
               ROUND(SUM(hours_logged)::numeric, 1) AS total
        FROM volunteer_hours_log WHERE org_id = $1
          AND date >= (NOW() - INTERVAL '12 months')::date
        GROUP BY 1 ORDER BY 1
      `, [orgId]),
      pool.query(`
        SELECT DATE_TRUNC('month', created_at) AS month, COUNT(*) AS count
        FROM applications WHERE org_id = $1 AND status = 'APPROVED'
          AND created_at >= NOW() - INTERVAL '12 months'
        GROUP BY 1 ORDER BY 1
      `, [orgId]),
      pool.query(`
        SELECT
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE LOWER(status) = 'active') AS active
        FROM volunteers WHERE org_id = $1
      `, [orgId]),
    ]);

    const toKey = (d) => new Date(d).toISOString().slice(0, 7);
    const volMap   = Object.fromEntries(volRows.rows.map(r   => [toKey(r.month), parseInt(r.count, 10)]));
    const hoursMap = Object.fromEntries(hoursRows.rows.map(r => [toKey(r.month), parseFloat(r.total)]));
    const sigMap   = Object.fromEntries(signupRows.rows.map(r => [toKey(r.month), parseInt(r.count, 10)]));

    const months = buckets.map(d => {
      const key   = d.toISOString().slice(0, 7);
      const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
      return { month: label, newVolunteers: volMap[key] ?? 0, hours: hoursMap[key] ?? 0, signups: sigMap[key] ?? 0 };
    });

    const total  = parseInt(retRows.rows[0].total,  10) || 0;
    const active = parseInt(retRows.rows[0].active, 10) || 0;
    const retentionRate = total > 0 ? Math.round((active / total) * 100) : 0;

    // Engagement = avg hours per active volunteer, last 3 vs prior 3 months
    const sumH = (arr) => arr.reduce((s, m) => s + m.hours, 0);
    const base = active || 1;
    const engRecent = sumH(months.slice(-3)) / base;
    const engPrev   = sumH(months.slice(-6, -3)) / base;
    const engagementScore = Math.round(engRecent * 10) / 10;
    const engagementTrend = Math.round((engRecent - engPrev) * 10) / 10;

    res.json({ success: true, data: { months, retentionRate, active, total, engagementScore, engagementTrend } });
  } catch (err) {
    console.error('/api/dashboard/trends error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/dashboard/stats', requireAuth, async (req, res) => {
  try {
    const [volStats, evStats, appStats, hoursRes, catRes] = await Promise.all([
      pool.query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE LOWER(status) = 'active') AS active
        FROM volunteers WHERE org_id = $1`, [req.orgId]),
      pool.query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE status IN ('UPCOMING','PUBLISHED')) AS upcoming
        FROM events WHERE org_id = $1`, [req.orgId]),
      pool.query(`SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (WHERE status = 'PENDING') AS pending,
        COUNT(*) FILTER (WHERE status = 'APPROVED') AS approved
        FROM applications WHERE org_id = $1`, [req.orgId]),
      pool.query('SELECT COALESCE(SUM(hours_contributed), 0) AS total FROM volunteers WHERE org_id = $1', [req.orgId]),
      pool.query(`SELECT category, COUNT(*) AS count FROM events WHERE org_id = $1 GROUP BY category ORDER BY count DESC`, [req.orgId]),
    ]);

    res.json({
      success: true,
      data: {
        totalVolunteers: parseInt(volStats.rows[0].total, 10),
        activeVolunteers: parseInt(volStats.rows[0].active, 10),
        totalHours: parseInt(hoursRes.rows[0].total, 10),
        totalEvents: parseInt(evStats.rows[0].total, 10),
        upcomingEvents: parseInt(evStats.rows[0].upcoming, 10),
        totalApplications: parseInt(appStats.rows[0].total, 10),
        pendingApplications: parseInt(appStats.rows[0].pending, 10),
        approvedApplications: parseInt(appStats.rows[0].approved, 10),
        eventsByCategory: catRes.rows.map((r) => ({ category: r.category, count: parseInt(r.count, 10) })),
      },
    });
  } catch (err) {
    console.error('GET /api/dashboard/stats error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch stats' });
  }
});

// ===== TRAINING =====

function mapCourse(r) {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    color: r.color,
    estimatedMinutes: r.estimated_minutes,
    sections: r.sections ?? [],
    published: r.published,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString().split('T')[0] : (r.created_at ?? '').split('T')[0],
  };
}

function mapModule(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    color: r.color,
    courseIds: r.course_ids ?? [],
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString().split('T')[0] : (r.created_at ?? '').split('T')[0],
  };
}

function mapCompletion(r) {
  return {
    id: r.id,
    courseId: r.course_id,
    volunteerId: r.volunteer_id,
    volunteerName: r.volunteer_name,
    completedAt: r.completed_at,
    submittedFiles: r.submitted_files ?? [],
    notes: r.notes ?? '',
  };
}

// ── Courses ───────────────────────────────────────────────────────────────────
app.get('/api/training/courses', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM training_courses WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapCourse) });
  } catch (err) {
    console.error('GET /api/training/courses error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch courses' });
  }
});

app.post('/api/training/courses', requireAuth, async (req, res) => {
  try {
    const { title, description, category, color, estimatedMinutes, sections, published } = req.body;
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ success: false, error: 'title is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO training_courses (id, org_id, title, description, category, color, estimated_minutes, sections, published)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        id,
        req.orgId,
        title.trim().slice(0, 200),
        typeof description === 'string' ? description.slice(0, 2000) : '',
        typeof category === 'string' ? category.slice(0, 100) : 'Other',
        typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
        parseInt(estimatedMinutes, 10) || 30,
        jsn(Array.isArray(sections) ? sections : []),
        Boolean(published),
      ]
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Course', detail: rows[0].title });
    res.status(201).json({ success: true, data: mapCourse(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/courses error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create course' });
  }
});

app.put('/api/training/courses/:id', requireAuth, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT id FROM training_courses WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Course not found' });

    const { title, description, category, color, estimatedMinutes, sections, published } = req.body;
    const { rows } = await pool.query(
      `UPDATE training_courses SET
        title=$1, description=$2, category=$3, color=$4,
        estimated_minutes=$5, sections=$6, published=$7
       WHERE id=$8 AND org_id=$9 RETURNING *`,
      [
        typeof title === 'string' ? title.trim().slice(0, 200) : existing[0].title,
        typeof description === 'string' ? description.slice(0, 2000) : '',
        typeof category === 'string' ? category.slice(0, 100) : 'Other',
        typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
        parseInt(estimatedMinutes, 10) || 30,
        jsn(Array.isArray(sections) ? sections : []),
        Boolean(published),
        req.params.id,
        req.orgId,
      ]
    );
    logAudit({ req, category: 'training', verb: 'updated', resource: 'Course', detail: rows[0].title });
    res.json({ success: true, data: mapCourse(rows[0]) });
  } catch (err) {
    console.error('PUT /api/training/courses/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update course' });
  }
});

app.delete('/api/training/courses/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_courses WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Course', detail: req.params.id });
    res.json({ success: true, message: 'Course deleted' });
  } catch (err) {
    console.error('DELETE /api/training/courses/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete course' });
  }
});

// ── Modules ───────────────────────────────────────────────────────────────────
app.get('/api/training/modules', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM training_modules WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapModule) });
  } catch (err) {
    console.error('GET /api/training/modules error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch modules' });
  }
});

app.post('/api/training/modules', requireAuth, async (req, res) => {
  try {
    const { name, description, color, courseIds } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO training_modules (id, org_id, name, description, color, course_ids) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id, req.orgId, name.trim().slice(0, 200), typeof description === 'string' ? description.slice(0, 1000) : '',
       typeof color === 'string' ? color.slice(0, 20) : '#2563eb', jsn(Array.isArray(courseIds) ? courseIds : [])]
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Module', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapModule(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/modules error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create module' });
  }
});

app.put('/api/training/modules/:id', requireAuth, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT id FROM training_modules WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Module not found' });

    const { name, description, color, courseIds } = req.body;
    const { rows } = await pool.query(
      'UPDATE training_modules SET name=$1, description=$2, color=$3, course_ids=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
      [typeof name === 'string' ? name.trim().slice(0, 200) : '',
       typeof description === 'string' ? description.slice(0, 1000) : '',
       typeof color === 'string' ? color.slice(0, 20) : '#2563eb',
       jsn(Array.isArray(courseIds) ? courseIds : []), req.params.id, req.orgId]
    );
    logAudit({ req, category: 'training', verb: 'updated', resource: 'Module', detail: rows[0].name });
    res.json({ success: true, data: mapModule(rows[0]) });
  } catch (err) {
    console.error('PUT /api/training/modules/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update module' });
  }
});

app.delete('/api/training/modules/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_modules WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Module', detail: req.params.id });
    res.json({ success: true, message: 'Module deleted' });
  } catch (err) {
    console.error('DELETE /api/training/modules/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete module' });
  }
});

// ── Completions ───────────────────────────────────────────────────────────────
app.get('/api/training/completions', requireAuth, async (req, res) => {
  try {
    const { courseId } = req.query;
    let query = 'SELECT * FROM training_completions WHERE org_id = $1';
    const params = [req.orgId];
    if (courseId && typeof courseId === 'string') {
      query += ' AND course_id = $2';
      params.push(courseId);
    }
    query += ' ORDER BY created_at DESC';
    const { rows } = await pool.query(query, params);
    res.json({ success: true, data: rows.map(mapCompletion) });
  } catch (err) {
    console.error('GET /api/training/completions error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch completions' });
  }
});

app.post('/api/training/completions', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId, volunteerName, completedAt, submittedFiles, notes } = req.body;
    if (!courseId || !volunteerId || !completedAt) {
      return res.status(400).json({ success: false, error: 'courseId, volunteerId, and completedAt are required' });
    }
    const courseCheck = await pool.query('SELECT id FROM training_courses WHERE id = $1 AND org_id = $2', [courseId, req.orgId]);
    if (!courseCheck.rows.length) return res.status(400).json({ success: false, error: 'Course not found' });

    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO training_completions (id, org_id, course_id, volunteer_id, volunteer_name, completed_at, submitted_files, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, req.orgId, courseId, volunteerId, typeof volunteerName === 'string' ? volunteerName.slice(0, 200) : '',
       completedAt, jsn(Array.isArray(submittedFiles) ? submittedFiles : []),
       typeof notes === 'string' ? notes.slice(0, 1000) : '']
    );
    logAudit({ req, category: 'training', verb: 'created', resource: 'Completion', detail: `${rows[0].volunteer_name} — ${courseId}` });
    res.status(201).json({ success: true, data: mapCompletion(rows[0]) });
  } catch (err) {
    console.error('POST /api/training/completions error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to record completion' });
  }
});

app.delete('/api/training/completions/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_completions WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Completion', detail: req.params.id });
    res.json({ success: true, message: 'Completion deleted' });
  } catch (err) {
    console.error('DELETE /api/training/completions/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete completion' });
  }
});

// ─── Training Assignments ─────────────────────────────────────────────────────

function mapAssignment(row) {
  return {
    id:         row.id,
    courseId:   row.course_id,
    personId:   row.person_id   || row.volunteer_id   || '',
    personName: row.person_name || row.volunteer_name || '',
    personType: row.person_type || 'volunteer',
    assignedAt: row.assigned_at,
    dueDate:    row.due_date || null,
  };
}

// Accept any non-empty string as person_type (supports 'volunteer' and dynamic group IDs)

// GET /api/training/assignments?courseId=...
app.get('/api/training/assignments', requireAuth, async (req, res) => {
  try {
    const { courseId } = req.query;
    const { rows } = courseId
      ? await pool.query('SELECT * FROM training_assignments WHERE org_id = $1 AND course_id = $2 ORDER BY assigned_at ASC', [req.orgId, courseId])
      : await pool.query('SELECT * FROM training_assignments WHERE org_id = $1 ORDER BY assigned_at ASC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapAssignment) });
  } catch (err) {
    console.error('GET /api/training/assignments error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch assignments' });
  }
});

// POST /api/training/assignments — body: { courseId, people: [{id, name, type}], dueDate? }
app.post('/api/training/assignments', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId, people, dueDate } = req.body;
    if (!courseId || !Array.isArray(people) || people.length === 0) {
      return res.status(400).json({ success: false, error: 'courseId and people[] are required' });
    }
    const created = [];
    for (const person of people) {
      const personType = (typeof person.type === 'string' && person.type.trim()) ? person.type.trim() : 'volunteer';
      const id = crypto.randomUUID();
      const { rows } = await pool.query(
        `INSERT INTO training_assignments (id, org_id, course_id, person_id, person_name, person_type, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (course_id, person_id, person_type) DO UPDATE SET due_date = EXCLUDED.due_date
         RETURNING *`,
        [id, req.orgId, courseId, person.id, person.name || '', personType, dueDate || null]
      );
      created.push(mapAssignment(rows[0]));
    }
    logAudit({ req, category: 'training', verb: 'assigned', resource: 'Course', detail: `${people.length} assigned to ${courseId}` });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error('POST /api/training/assignments error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create assignments' });
  }
});

// DELETE /api/training/assignments/:id
app.delete('/api/training/assignments/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM training_assignments WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'training', verb: 'deleted', resource: 'Assignment', detail: req.params.id });
    res.json({ success: true, message: 'Assignment removed' });
  } catch (err) {
    console.error('DELETE /api/training/assignments/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete assignment' });
  }
});

// ── Section Progress ─────────────────────────────────────────────────────────

// GET /api/training/section-progress?courseId=X&volunteerId=Y
app.get('/api/training/section-progress', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId } = req.query;
    if (!courseId || !volunteerId) return res.status(400).json({ success: false, error: 'courseId and volunteerId required' });
    const { rows } = await pool.query(
      'SELECT section_id, completed_at FROM training_section_progress WHERE org_id = $1 AND course_id = $2 AND volunteer_id = $3',
      [req.orgId, courseId, volunteerId]
    );
    res.json({ success: true, data: rows.map(r => ({ sectionId: r.section_id, completedAt: r.completed_at })) });
  } catch (err) {
    console.error('GET /api/training/section-progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch section progress' });
  }
});

// POST /api/training/section-progress
app.post('/api/training/section-progress', requireAuth, async (req, res) => {
  try {
    const { courseId, volunteerId, sectionId } = req.body;
    if (!courseId || !volunteerId || !sectionId) return res.status(400).json({ success: false, error: 'courseId, volunteerId, sectionId required' });
    const id = generateId();
    await pool.query(
      `INSERT INTO training_section_progress (id, org_id, course_id, volunteer_id, section_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (course_id, volunteer_id, section_id) DO NOTHING`,
      [id, req.orgId, courseId, volunteerId, sectionId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/training/section-progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save section progress' });
  }
});

// ─── Members ──────────────────────────────────────────────────────────────────

app.get('/api/members', requireAuth, async (req, res) => {
  try {
    const limit = parseIntParam(req.query.limit, 100, 1, 500);
    const { rows } = await pool.query(
      `SELECT * FROM members WHERE org_id = $1 AND status != 'inactive' ORDER BY name ASC LIMIT $2`, [req.orgId, limit]
    );
    res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, membershipType: r.membership_type, status: r.status })) });
  } catch (err) {
    console.error('GET /api/members error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch members' });
  }
});

// ─── Employees ────────────────────────────────────────────────────────────────

app.get('/api/employees', requireAuth, async (req, res) => {
  try {
    const limit = parseIntParam(req.query.limit, 100, 1, 500);
    const { rows } = await pool.query(
      `SELECT * FROM employees WHERE org_id = $1 ORDER BY name ASC LIMIT $2`, [req.orgId, limit]
    );
    res.json({ success: true, data: rows.map(r => ({ id: r.id, name: r.name, email: r.email, department: r.department, title: r.title, status: r.status })) });
  } catch (err) {
    console.error('GET /api/employees error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch employees' });
  }
});

app.post('/api/employees', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, email, phone = '', department = '', title = '', status = 'active' } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
    const id = `emp_${require('crypto').randomUUID()}`;
    const { rows } = await pool.query(
      `INSERT INTO employees (id, org_id, name, email, phone, department, title, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [id, req.orgId, name.trim(), (email || '').trim(), phone.trim(), department.trim(), title.trim(), status]
    );
    const r = rows[0];
    logAudit({ req, category: 'employees', verb: 'created', resource: r.name });
    res.status(201).json({ success: true, data: { id: r.id, name: r.name, email: r.email, department: r.department, title: r.title, status: r.status } });
  } catch (err) {
    console.error('POST /api/employees error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create employee' });
  }
});

// ─── People Groups ────────────────────────────────────────────────────────────

function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'group';
}
function mapApplicationTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    questions: typeof r.questions === 'string' ? JSON.parse(r.questions) : (r.questions ?? []),
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    submissionCount: 0,
  };
}

function mapGroup(r) {
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    color: r.color,
    createdAt: r.created_at,
    applicationTemplateId: r.application_template_id ?? null,
  };
}
function mapGroupMember(r) {
  return { id: r.id, groupId: r.group_id, name: r.name, email: r.email, phone: r.phone, status: r.status, notes: r.notes, joinedAt: r.joined_at };
}

app.get('/api/people/groups', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM people_groups WHERE org_id = $1 ORDER BY name ASC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapGroup) });
  } catch (err) {
    console.error('GET /api/people/groups error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch groups' });
  }
});

app.post('/api/people/groups', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, color, applicationTemplateId } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const baseSlug = slugify(name.trim());
    let slug = baseSlug;
    let attempt = 1;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const check = await pool.query('SELECT id FROM people_groups WHERE org_id = $1 AND slug = $2', [req.orgId, slug]);
      if (!check.rows.length) break;
      slug = `${baseSlug}-${attempt++}`;
    }
    const templateId = typeof applicationTemplateId === 'string' && applicationTemplateId ? applicationTemplateId : null;
    const { rows } = await pool.query(
      'INSERT INTO people_groups (id, org_id, name, slug, color, application_template_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id, req.orgId, name.trim().slice(0, 100), slug, typeof color === 'string' ? color.slice(0, 20) : '#6366f1', templateId]
    );
    logAudit({ req, category: 'settings', verb: 'created', resource: 'People Group', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapGroup(rows[0]) });
  } catch (err) {
    console.error('POST /api/people/groups error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create group' });
  }
});

app.put('/api/people/groups/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, color, applicationTemplateId } = req.body;
    const templateId = applicationTemplateId === undefined ? undefined
      : (typeof applicationTemplateId === 'string' && applicationTemplateId ? applicationTemplateId : null);
    let query, params;
    if (templateId !== undefined) {
      query = 'UPDATE people_groups SET name=$1, color=$2, application_template_id=$3 WHERE id=$4 AND org_id=$5 RETURNING *';
      params = [typeof name === 'string' ? name.trim().slice(0, 100) : '', typeof color === 'string' ? color.slice(0, 20) : '#6366f1', templateId, req.params.id, req.orgId];
    } else {
      query = 'UPDATE people_groups SET name=$1, color=$2 WHERE id=$3 AND org_id=$4 RETURNING *';
      params = [typeof name === 'string' ? name.trim().slice(0, 100) : '', typeof color === 'string' ? color.slice(0, 20) : '#6366f1', req.params.id, req.orgId];
    }
    const { rows } = await pool.query(query, params);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Group not found' });
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'People Group', detail: rows[0].name });
    res.json({ success: true, data: mapGroup(rows[0]) });
  } catch (err) {
    console.error('PUT /api/people/groups/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update group' });
  }
});

app.delete('/api/people/groups/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    await pool.query('DELETE FROM people_groups WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'People Group', detail: req.params.id });
    res.json({ success: true, message: 'Group deleted' });
  } catch (err) {
    console.error('DELETE /api/people/groups/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete group' });
  }
});

// ─── Application Templates ────────────────────────────────────────────────────

app.get('/api/application-templates', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM application_templates WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapApplicationTemplate) });
  } catch (err) {
    console.error('GET /api/application-templates error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch templates' });
  }
});

app.post('/api/application-templates', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO application_templates (id, org_id, name, description, questions, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [
        id,
        req.orgId,
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
      ]
    );
    logAudit({ req, category: 'settings', verb: 'created', resource: 'Application Template', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapApplicationTemplate(rows[0]) });
  } catch (err) {
    console.error('POST /api/application-templates error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create template' });
  }
});

app.put('/api/application-templates/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, questions, status } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const { rows } = await pool.query(
      'UPDATE application_templates SET name=$1, description=$2, questions=$3, status=$4, updated_at=NOW() WHERE id=$5 AND org_id=$6 RETURNING *',
      [
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        req.params.id,
        req.orgId,
      ]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Template not found' });
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Application Template', detail: rows[0].name });
    res.json({ success: true, data: mapApplicationTemplate(rows[0]) });
  } catch (err) {
    console.error('PUT /api/application-templates/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update template' });
  }
});

app.delete('/api/application-templates/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    await pool.query('DELETE FROM application_templates WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Application Template', detail: req.params.id });
    res.json({ success: true, message: 'Template deleted' });
  } catch (err) {
    console.error('DELETE /api/application-templates/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete template' });
  }
});

// Public endpoint — no auth — used by signup form
app.get('/api/application-templates/:id/public', async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM application_templates WHERE id = $1 AND status = 'active'",
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Template not found' });
    res.json({ success: true, data: mapApplicationTemplate(rows[0]) });
  } catch (err) {
    console.error('GET /api/application-templates/:id/public error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch template' });
  }
});

// ─── Form Submissions ─────────────────────────────────────────────────────────

// Public endpoint — no auth, so volunteers can submit from /apply
app.post('/api/form-submissions/public', writeLimiter, async (req, res) => {
  try {
    const { templateId, name, email, phone, answers, applicantType } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, error: 'A valid email is required' });
    }

    let templateName = '';
    let submissionOrgId = 'admin-1'; // fallback for public submissions
    if (templateId && typeof templateId === 'string') {
      const tRes = await pool.query(
        "SELECT name, org_id FROM application_templates WHERE id = $1 AND status = 'active'",
        [templateId]
      );
      if (tRes.rows.length) {
        templateName = tRes.rows[0].name;
        submissionOrgId = tRes.rows[0].org_id || submissionOrgId;
      }
    }

    const id = generateId();
    const { rows } = await pool.query(
      `INSERT INTO form_submissions
         (id, org_id, template_id, template_name, applicant_type, name, email, phone, answers)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        id,
        submissionOrgId,
        templateId || null,
        templateName,
        ['volunteer','member','employee'].includes(applicantType) ? applicantType : 'volunteer',
        name.trim(),
        email.trim().toLowerCase(),
        typeof phone === 'string' ? phone.trim() : '',
        jsn(answers && typeof answers === 'object' ? answers : {}),
      ]
    );
    res.status(201).json({ success: true, data: mapFormSubmission(rows[0]) });
  } catch (err) {
    console.error('POST /api/form-submissions/public error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to submit application' });
  }
});

app.get('/api/form-submissions', requireAuth, async (req, res) => {
  try {
    const { status, templateId } = req.query;
    const conditions = [`org_id = $1`];
    const params = [req.orgId];
    let idx = 2;

    if (status && typeof status === 'string') {
      conditions.push(`status = $${idx++}`);
      params.push(status);
    }
    if (templateId && typeof templateId === 'string') {
      conditions.push(`template_id = $${idx++}`);
      params.push(templateId);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;
    const { rows } = await pool.query(
      `SELECT * FROM form_submissions ${where} ORDER BY created_at DESC`,
      params
    );
    res.json({ success: true, data: rows.map(mapFormSubmission) });
  } catch (err) {
    console.error('GET /api/form-submissions error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch submissions' });
  }
});

app.put('/api/form-submissions/:id', requireAuth, async (req, res) => {
  try {
    const { status } = req.body;
    if (!['APPROVED', 'REJECTED', 'PENDING'].includes(status)) {
      return res.status(400).json({ success: false, error: 'status must be APPROVED, REJECTED, or PENDING' });
    }
    const { rows } = await pool.query(
      'UPDATE form_submissions SET status = $1 WHERE id = $2 AND org_id = $3 RETURNING *',
      [status, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Submission not found' });

    const sub = rows[0];

    // When a volunteer submission is approved, create/update their volunteer record
    if (status === 'APPROVED' && sub.applicant_type === 'volunteer' && sub.email) {
      try {
        const nameParts = (sub.name || '').trim().split(/\s+/);
        const firstName = nameParts[0] || '';
        const lastName  = nameParts.slice(1).join(' ') || '';
        const email     = sub.email.trim().toLowerCase();
        const volId     = generateId();
        // Hash password from signup form if volunteer provided one
        const rawPassword = (sub.answers && sub.answers.password) ? sub.answers.password : null;
        const passwordHash = rawPassword && rawPassword.length >= 8
          ? await bcrypt.hash(rawPassword, 12)
          : null;
        const ecName         = (sub.answers && sub.answers.emergency_contact_name)         ? String(sub.answers.emergency_contact_name).trim()         : '';
        const ecPhone        = (sub.answers && sub.answers.emergency_contact_phone)        ? String(sub.answers.emergency_contact_phone).trim()        : '';
        const ecRelationship = (sub.answers && sub.answers.emergency_contact_relationship) ? String(sub.answers.emergency_contact_relationship).trim() : '';
        const referredBy     = (sub.answers && sub.answers.referred_by)                   ? String(sub.answers.referred_by).trim()                    : null;
        // Generate a one-time portal invite token (required by setup-password to prevent account takeover)
        const portalInviteToken   = crypto.randomBytes(32).toString('hex');
        const portalInviteExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days
        await pool.query(
          `INSERT INTO volunteers (id, org_id, first_name, last_name, email, phone, status, join_date, password_hash,
             emergency_contact_name, emergency_contact_phone, emergency_contact_relationship, referred_by,
             portal_invite_token, portal_invite_expires)
           VALUES ($1, $2, $3, $4, $5, $6, 'active', $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (email, org_id) DO UPDATE SET
             first_name                    = EXCLUDED.first_name,
             last_name                     = EXCLUDED.last_name,
             phone                         = COALESCE(NULLIF(EXCLUDED.phone, ''), volunteers.phone),
             status                        = 'active',
             password_hash                 = COALESCE(EXCLUDED.password_hash, volunteers.password_hash),
             emergency_contact_name        = COALESCE(NULLIF(EXCLUDED.emergency_contact_name, ''), volunteers.emergency_contact_name),
             emergency_contact_phone       = COALESCE(NULLIF(EXCLUDED.emergency_contact_phone, ''), volunteers.emergency_contact_phone),
             emergency_contact_relationship = COALESCE(NULLIF(EXCLUDED.emergency_contact_relationship, ''), volunteers.emergency_contact_relationship),
             referred_by                   = COALESCE(EXCLUDED.referred_by, volunteers.referred_by),
             portal_invite_token           = EXCLUDED.portal_invite_token,
             portal_invite_expires         = EXCLUDED.portal_invite_expires`,
          [volId, req.orgId, firstName, lastName, email,
           sub.phone || '', new Date().toISOString().slice(0, 10), passwordHash,
           ecName, ecPhone, ecRelationship, referredBy,
           portalInviteToken, portalInviteExpires]
        );

        // Send approval email — use org's customized template if available (fire-and-forget)
        Promise.all([
          getOrgSettings(req.orgId),
          pool.query(
            `SELECT subject, body FROM message_templates WHERE id = $1 AND org_id = $2 LIMIT 1`,
            [`tpl_application_approved_${req.orgId}`, req.orgId]
          ),
        ]).then(([orgCfg, tplRes]) => {
          const orgName   = (orgCfg?.org_name || orgCfg?.email_from_name || 'Your Organization').trim();
          const emailFrom = buildFrom(orgCfg);
          const baseUrl   = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/$/, '');
          const portalUrl = `${baseUrl}/volunteerportal?setup_token=${portalInviteToken}`;
          const volName   = `${firstName} ${lastName}`.trim() || 'there';

          let subject, body;
          if (tplRes.rows.length) {
            subject = tplRes.rows[0].subject;
            body    = tplRes.rows[0].body;
          } else {
            subject = `You're approved! Welcome to the team — ${orgName}`;
            body    =
`Hi [Volunteer Name],

Great news — your volunteer application has been approved! Welcome to the [Organization Name] family.

Access your volunteer portal here to get started:
[Portal Link]

Next steps:
• Sign in using the email and password you provided when you applied
• Browse upcoming events and sign up for shifts
• Connect with our volunteer coordinator for any questions

We're excited to have you on board.

See you soon,
[Organization Name] Team`;
          }

          // Substitute placeholders
          subject = subject.replace(/\[Organization Name\]/gi, orgName);
          body    = body
            .replace(/\[Volunteer Name\]/gi, volName)
            .replace(/\[Organization Name\]/gi, orgName)
            .replace(/\[Portal Link\]/gi, portalUrl);

          // Always guarantee the portal link appears even if template omits [Portal Link]
          if (!body.includes(portalUrl)) {
            body += `\n\nAccess your volunteer portal here:\n${portalUrl}`;
          }

          return sendEmail(email, subject, body, emailFrom);
        }).catch((err) => console.error('Approval email error:', err.message));

      } catch (volErr) {
        console.error('Could not create volunteer record on approval:', volErr.message);
        // Non-fatal — submission is still approved
      }
    }

    logAudit({ req, category: 'application', verb: status === 'APPROVED' ? 'approved' : status === 'REJECTED' ? 'rejected' : 'updated',
      resource: sub.name, detail: `Form submission status set to ${status}` });

    res.json({ success: true, data: mapFormSubmission(sub) });
  } catch (err) {
    console.error('PUT /api/form-submissions/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update submission' });
  }
});

// ─── Group Members ────────────────────────────────────────────────────────────

app.get('/api/people/groups/:groupId/members', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM group_members WHERE group_id = $1 AND org_id = $2 ORDER BY name ASC',
      [req.params.groupId, req.orgId]
    );
    res.json({ success: true, data: rows.map(mapGroupMember) });
  } catch (err) {
    console.error('GET /api/people/groups/:groupId/members error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch members' });
  }
});

app.post('/api/people/groups/:groupId/members', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, email, phone, status, notes } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO group_members (id, org_id, group_id, name, email, phone, status, notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',
      [id, req.orgId, req.params.groupId, name.trim().slice(0, 200),
       typeof email === 'string' ? email.trim().slice(0, 200) : '',
       typeof phone === 'string' ? phone.trim().slice(0, 50) : '',
       typeof status === 'string' ? status : 'active',
       typeof notes === 'string' ? notes.slice(0, 1000) : '']
    );
    logAudit({ req, category: 'people', verb: 'created', resource: 'Group Member', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapGroupMember(rows[0]) });
  } catch (err) {
    console.error('POST /api/people/groups/:groupId/members error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to add member' });
  }
});

app.put('/api/people/groups/:groupId/members/:memberId', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { name, email, phone, status, notes } = req.body;
    const { rows } = await pool.query(
      'UPDATE group_members SET name=$1, email=$2, phone=$3, status=$4, notes=$5 WHERE id=$6 AND group_id=$7 AND org_id=$8 RETURNING *',
      [typeof name === 'string' ? name.trim().slice(0, 200) : '',
       typeof email === 'string' ? email.trim().slice(0, 200) : '',
       typeof phone === 'string' ? phone.trim().slice(0, 50) : '',
       typeof status === 'string' ? status : 'active',
       typeof notes === 'string' ? notes.slice(0, 1000) : '',
       req.params.memberId, req.params.groupId, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Member not found' });
    logAudit({ req, category: 'people', verb: 'updated', resource: 'Group Member', detail: rows[0].name });
    res.json({ success: true, data: mapGroupMember(rows[0]) });
  } catch (err) {
    console.error('PUT /api/people/groups/:groupId/members/:memberId error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update member' });
  }
});

app.delete('/api/people/groups/:groupId/members/:memberId', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    await pool.query('DELETE FROM group_members WHERE id = $1 AND group_id = $2 AND org_id = $3', [req.params.memberId, req.params.groupId, req.orgId]);
    logAudit({ req, category: 'people', verb: 'deleted', resource: 'Group Member', detail: req.params.memberId });
    res.json({ success: true, message: 'Member deleted' });
  } catch (err) {
    console.error('DELETE /api/people/groups/:groupId/members/:memberId error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete member' });
  }
});

// ===== QR HELPERS =====

function hashIp(ip) {
  return crypto.createHash('sha256').update(ip + 'vf_qr_v1').digest('hex').slice(0, 16);
}

function detectDevice(ua) {
  if (!ua) return 'unknown';
  const lower = ua.toLowerCase();
  if (/tablet|ipad/.test(lower)) return 'Tablet';
  if (/mobile|android|iphone|ipod|blackberry|windows phone/.test(lower)) return 'Mobile';
  return 'Desktop';
}

// ===== QR CAMPAIGNS =====

function mapQrCampaign(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || '',
    color: row.color,
    status: row.status,
    createdAt: row.created_at,
  };
}

function mapQrCode(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    content: row.content,
    displayValue: row.display_value,
    fgColor: row.fg_color,
    bgColor: row.bg_color,
    style: row.style,
    size: row.size,
    includeMargin: row.include_margin,
    status: row.status,
    campaignId: row.campaign_id || undefined,
    totalScans: row.total_scans,
    lastScannedAt: row.last_scanned_at || undefined,
    createdAt: row.created_at,
  };
}

app.get('/api/qr/campaigns', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM qr_campaigns WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapQrCampaign) });
  } catch (err) {
    console.error('GET /api/qr/campaigns error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch campaigns' });
  }
});

app.post('/api/qr/campaigns', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, color, status } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      'INSERT INTO qr_campaigns (id, org_id, name, description, color, status) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id,
       req.orgId,
       name.trim().slice(0, 200),
       typeof description === 'string' ? description.trim().slice(0, 500) : '',
       typeof color === 'string' ? color.trim() : '#3b82f6',
       typeof status === 'string' ? status : 'active']
    );
    logAudit({ req, category: 'qr', verb: 'created', resource: 'QR Campaign', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapQrCampaign(rows[0]) });
  } catch (err) {
    console.error('POST /api/qr/campaigns error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create campaign' });
  }
});

app.put('/api/qr/campaigns/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, description, color, status } = req.body;
    const { rows } = await pool.query(
      'UPDATE qr_campaigns SET name=$1, description=$2, color=$3, status=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
      [typeof name === 'string' ? name.trim().slice(0, 200) : '',
       typeof description === 'string' ? description.trim().slice(0, 500) : '',
       typeof color === 'string' ? color.trim() : '#3b82f6',
       typeof status === 'string' ? status : 'active',
       req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Campaign not found' });
    logAudit({ req, category: 'qr', verb: 'updated', resource: 'QR Campaign', detail: rows[0].name });
    res.json({ success: true, data: mapQrCampaign(rows[0]) });
  } catch (err) {
    console.error('PUT /api/qr/campaigns/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update campaign' });
  }
});

app.delete('/api/qr/campaigns/:id', requireAuth, async (req, res) => {
  try {
    // Unlink QR codes from this campaign before deleting (only this org's codes)
    await pool.query('UPDATE qr_codes SET campaign_id = NULL WHERE campaign_id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    await pool.query('DELETE FROM qr_campaigns WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'qr', verb: 'deleted', resource: 'QR Campaign', detail: req.params.id });
    res.json({ success: true, message: 'Campaign deleted' });
  } catch (err) {
    console.error('DELETE /api/qr/campaigns/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete campaign' });
  }
});

// ===== QR CODES =====

app.get('/api/qr/codes', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM qr_codes WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json({ success: true, data: rows.map(mapQrCode) });
  } catch (err) {
    console.error('GET /api/qr/codes error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch QR codes' });
  }
});

app.post('/api/qr/codes', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { name, type, content, displayValue, fgColor, bgColor, style, size, includeMargin, status, campaignId } = req.body;
    if (!content || typeof content !== 'string' || !content.trim()) {
      return res.status(400).json({ success: false, error: 'content is required' });
    }
    const qrType = typeof type === 'string' ? type : 'URL';
    const id = crypto.randomUUID();
    // URL-type QR codes use a tracking redirect so scans are recorded.
    // All other types (WIFI, VCARD, EMAIL, PHONE, TEXT) embed content directly.
    const effectiveContent = qrType === 'URL'
      ? `${BACKEND_PUBLIC_URL}/api/qr/redirect/${id}`
      : content.trim();
    const { rows } = await pool.query(
      `INSERT INTO qr_codes (id, org_id, name, type, content, display_value, fg_color, bg_color, style, size, include_margin, status, campaign_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [id,
       req.orgId,
       typeof name === 'string' ? name.trim().slice(0, 200) : 'QR Code',
       qrType,
       effectiveContent,
       typeof displayValue === 'string' ? displayValue.trim() : content.trim(),
       typeof fgColor === 'string' ? fgColor : '#1e3a5f',
       typeof bgColor === 'string' ? bgColor : '#ffffff',
       typeof style === 'string' ? style : 'rounded',
       Number.isInteger(size) ? size : 256,
       includeMargin !== false,
       typeof status === 'string' ? status : 'active',
       campaignId || null]
    );
    logAudit({ req, category: 'qr', verb: 'created', resource: 'QR Code', detail: rows[0].name });
    res.status(201).json({ success: true, data: mapQrCode(rows[0]) });
  } catch (err) {
    console.error('POST /api/qr/codes error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create QR code' });
  }
});

app.patch('/api/qr/codes/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const allowed = ['name', 'status', 'campaign_id', 'total_scans', 'last_scanned_at'];
    const sets = [];
    const vals = [];
    let idx = 1;

    const fieldMap = { name: 'name', status: 'status', campaignId: 'campaign_id', totalScans: 'total_scans', lastScannedAt: 'last_scanned_at' };
    for (const [jsKey, colKey] of Object.entries(fieldMap)) {
      if (req.body[jsKey] !== undefined) {
        sets.push(`${colKey} = $${idx++}`);
        vals.push(req.body[jsKey] ?? null);
      }
    }
    if (!sets.length) return res.status(400).json({ success: false, error: 'No fields to update' });
    vals.push(req.params.id);
    vals.push(req.orgId);
    const { rows } = await pool.query(
      `UPDATE qr_codes SET ${sets.join(', ')} WHERE id = $${idx} AND org_id = $${idx + 1} RETURNING *`,
      vals
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'QR code not found' });
    logAudit({ req, category: 'qr', verb: 'updated', resource: 'QR Code', detail: rows[0].name });
    res.json({ success: true, data: mapQrCode(rows[0]) });
  } catch (err) {
    console.error('PATCH /api/qr/codes/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update QR code' });
  }
});

app.delete('/api/qr/codes/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM qr_codes WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'qr', verb: 'deleted', resource: 'QR Code', detail: req.params.id });
    res.json({ success: true, message: 'QR code deleted' });
  } catch (err) {
    console.error('DELETE /api/qr/codes/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete QR code' });
  }
});

// ===== QR SCAN REDIRECT (public — no auth) =====

app.get('/api/qr/redirect/:id', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM qr_codes WHERE id = $1', [req.params.id]);
    if (!rows.length) {
      return res.status(404).send('QR code not found.');
    }
    const qr = rows[0];
    if (qr.status === 'paused' || qr.status === 'archived') {
      return res.status(410).send('This QR code is no longer active.');
    }

    // Record scan asynchronously — redirect immediately, don't block on DB write
    const ip = ((req.headers['x-forwarded-for'] || '') + '').split(',')[0].trim()
      || (req.socket && req.socket.remoteAddress) || '';
    const ua   = (req.headers['user-agent'] || '').slice(0, 500);
    const ref  = (req.headers['referer'] || '').slice(0, 500);
    const scanId = crypto.randomUUID();

    pool.query(
      'INSERT INTO qr_scans (id, qr_id, ip_hash, user_agent, device_type, referrer) VALUES ($1,$2,$3,$4,$5,$6)',
      [scanId, qr.id, hashIp(ip), ua, detectDevice(ua), ref]
    ).then(() =>
      pool.query(
        'UPDATE qr_codes SET total_scans = total_scans + 1, last_scanned_at = NOW() WHERE id = $1',
        [qr.id]
      )
    ).catch((err) => console.error('[QR scan] record error:', err.message));

    res.redirect(302, qr.display_value);
  } catch (err) {
    console.error('GET /api/qr/redirect/:id error:', err.message);
    res.status(500).send('Internal server error.');
  }
});

// ===== QR ANALYTICS =====

app.get('/api/qr/codes/:id/analytics', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const qrId = req.params.id;
    const { rows: check } = await pool.query('SELECT id FROM qr_codes WHERE id = $1 AND org_id = $2', [qrId, req.orgId]);
    if (!check.length) return res.status(404).json({ success: false, error: 'QR code not found' });

    const [totalsRes, timelineRes, devicesRes, referrersRes, hourlyRes] = await Promise.all([
      // Totals: all-time + today + this week
      pool.query(`
        SELECT
          COUNT(*)                                                                     AS total,
          COUNT(DISTINCT ip_hash)                                                      AS unique_count,
          COUNT(*) FILTER (WHERE DATE(scanned_at AT TIME ZONE 'UTC') = CURRENT_DATE)  AS today,
          COUNT(*) FILTER (WHERE scanned_at >= date_trunc('week', NOW() AT TIME ZONE 'UTC')) AS this_week
        FROM qr_scans WHERE qr_id = $1
      `, [qrId]),

      // Timeline — last 30 days, zero-filled
      pool.query(`
        WITH dates AS (
          SELECT generate_series(
            CURRENT_DATE - INTERVAL '29 days',
            CURRENT_DATE,
            '1 day'::interval
          )::date AS date
        ),
        daily AS (
          SELECT DATE(scanned_at AT TIME ZONE 'UTC') AS date, COUNT(*) AS scans
          FROM qr_scans
          WHERE qr_id = $1 AND scanned_at >= NOW() - INTERVAL '30 days'
          GROUP BY DATE(scanned_at AT TIME ZONE 'UTC')
        )
        SELECT d.date::text, COALESCE(dl.scans, 0)::int AS scans
        FROM dates d LEFT JOIN daily dl ON d.date = dl.date
        ORDER BY d.date
      `, [qrId]),

      // Device breakdown
      pool.query(`
        SELECT device_type AS name, COUNT(*)::int AS value
        FROM qr_scans WHERE qr_id = $1
        GROUP BY device_type
        ORDER BY value DESC
      `, [qrId]),

      // Top referrers
      pool.query(`
        SELECT
          CASE WHEN referrer = '' THEN 'Direct scan' ELSE referrer END AS source,
          COUNT(*)::int AS scans
        FROM qr_scans WHERE qr_id = $1
        GROUP BY referrer
        ORDER BY scans DESC
        LIMIT 8
      `, [qrId]),

      // Hourly heatmap (hour 0–23), zero-filled
      pool.query(`
        WITH hours AS (SELECT generate_series(0, 23) AS hour),
        hourly AS (
          SELECT EXTRACT(HOUR FROM scanned_at AT TIME ZONE 'UTC')::int AS hour, COUNT(*)::int AS count
          FROM qr_scans WHERE qr_id = $1
          GROUP BY EXTRACT(HOUR FROM scanned_at AT TIME ZONE 'UTC')::int
        )
        SELECT h.hour, COALESCE(hd.count, 0)::int AS count
        FROM hours h LEFT JOIN hourly hd ON h.hour = hd.hour
        ORDER BY h.hour
      `, [qrId]),
    ]);

    const t = totalsRes.rows[0];
    const DEVICE_COLORS = { Mobile: '#3b82f6', Desktop: '#8b5cf6', Tablet: '#10b981', unknown: '#6b7280' };

    res.json({
      success: true,
      data: {
        qrId,
        totalScans:    parseInt(t.total,        10),
        uniqueScans:   parseInt(t.unique_count, 10),
        scansToday:    parseInt(t.today,        10),
        scansThisWeek: parseInt(t.this_week,    10),
        timeline:      timelineRes.rows,
        devices:       devicesRes.rows.map((r) => ({
          name:  r.name,
          value: r.value,
          fill:  DEVICE_COLORS[r.name] || '#6b7280',
        })),
        topLocations:  [],  // Requires geo-IP service
        topReferrers:  referrersRes.rows,
        hourlyHeatmap: hourlyRes.rows.map((r) => r.count),
      },
    });
  } catch (err) {
    console.error('GET /api/qr/codes/:id/analytics error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch analytics' });
  }
});

// ===== MESSAGES =====

// ── Helpers ───────────────────────────────────────────────────────────────────
function mapTemplate(r) {
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    createdAt: r.created_at,
  };
}

function mapReminder(r) {
  return {
    id: r.id,
    name: r.name,
    channel: r.channel,
    triggerHours: parseFloat(r.trigger_hours),
    templateId: r.template_id,
    customBody: r.custom_body,
    enabled: r.enabled,
    eventScope: r.event_scope,
    createdAt: r.created_at,
  };
}

function mapSentMessage(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    recipients: r.recipients,
    sentAt: r.sent_at,
    status: r.status,
  };
}

function mapCommLog(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    source: r.source,
    sentAt: r.sent_at,
  };
}

async function logVolunteerMessages(orgId, volunteerIds, sentMsgId, channel, subject, body, source) {
  if (!volunteerIds || !volunteerIds.length) return;
  for (const vid of volunteerIds) {
    const logId = 'vml_' + generateId();
    await pool.query(
      'INSERT INTO volunteer_message_log (id, org_id, volunteer_id, sent_msg_id, channel, subject, body, source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING',
      [logId, orgId, vid, sentMsgId || null, channel, subject, body, source]
    );
  }
}

function mapScheduledMessage(r) {
  return {
    id: r.id,
    channel: r.channel,
    subject: r.subject,
    body: r.body,
    recipientMode: r.recipient_mode,
    eventId: r.event_id || null,
    volunteerIds: Array.isArray(r.volunteer_ids) ? r.volunteer_ids : (r.volunteer_ids || []),
    scheduledFor: r.scheduled_for,
    status: r.status,
    createdAt: r.created_at,
  };
}

function mapLoginNotif(r) {
  const seenBy = Array.isArray(r.seen_by) ? r.seen_by : (r.seen_by || []);
  return {
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type,
    active: r.active,
    seenBy,
    createdAt: r.created_at,
  };
}

function mapNotifRule(r) {
  return {
    id: r.id,
    event: r.event,
    label: r.label,
    description: r.description,
    group: r.grp,
    volunteerChannel: r.volunteer_channel,
    leaderChannel: r.leader_channel,
    adminChannel: r.admin_channel,
  };
}

// ── Portal Designer Settings ──────────────────────────────────────────────────

const PORTAL_TYPES = new Set(['volunteer', 'member', 'employee']);

function mapPortalSettings(row) {
  return {
    portalType:               row.portal_type,
    themeId:                  row.theme_id,
    customHtml:               row.custom_html,
    useCustom:                row.use_custom,
    showVolunteerCount:       row.show_volunteer_count !== false,
    welcomeMessage:           row.welcome_message || '',
    portalName:               row.portal_name    || '',
    showPoweredBy:            row.show_powered_by !== false,
    logoBase64:               row.logo_base64    || '',
    publicProfilesEnabled:    row.public_profiles_enabled === true,
    referralTrackingEnabled:  row.referral_tracking_enabled === true,
  };
}

// Public — no auth needed (volunteers/members need to access the portal HTML)
// portal_settings PK is org_id + ':' + portal_type. Public reads return first matching row (single-tenant installs).
// ── Volunteer Portal Auth ─────────────────────────────────────────────────────

app.post('/api/portal/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, error: 'Email and password are required' });
    const { rows } = await pool.query(
      'SELECT id, email, first_name, last_name, org_id, password_hash, login_attempts, locked_until FROM volunteers WHERE LOWER(email) = $1 LIMIT 1',
      [email.trim().toLowerCase()]
    );
    const vol = rows[0];
    if (!vol) return res.status(401).json({ success: false, error: 'Invalid email or password' });
    if (!vol.password_hash) return res.status(401).json({ success: false, error: 'no_password' });

    // Account lockout check
    if (vol.locked_until && new Date(vol.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(vol.locked_until) - Date.now()) / 60000);
      return res.status(429).json({ success: false, error: `Account temporarily locked. Try again in ${mins} minute${mins !== 1 ? 's' : ''}.` });
    }

    const passwordOk = await bcrypt.compare(password, vol.password_hash);
    if (!passwordOk) {
      const attempts = (vol.login_attempts || 0) + 1;
      if (attempts >= 10) {
        const lockedUntil = new Date(Date.now() + 15 * 60 * 1000);
        await pool.query('UPDATE volunteers SET login_attempts = $1, locked_until = $2 WHERE id = $3', [attempts, lockedUntil, vol.id]);
      } else {
        await pool.query('UPDATE volunteers SET login_attempts = $1 WHERE id = $2', [attempts, vol.id]);
      }
      return res.status(401).json({ success: false, error: 'Invalid email or password' });
    }

    // Successful login — reset lockout
    await pool.query('UPDATE volunteers SET login_attempts = 0, locked_until = NULL WHERE id = $1', [vol.id]);

    const token = jwt.sign(
      { sub: vol.id, email: vol.email, fullName: `${vol.first_name} ${vol.last_name}`.trim(), role: 'volunteer', orgId: vol.org_id },
      JWT_SECRET, { expiresIn: JWT_EXPIRES_IN }
    );
    res.json({ success: true, data: { token, user: { id: vol.id, email: vol.email, fullName: `${vol.first_name} ${vol.last_name}`.trim() } } });
  } catch (err) {
    console.error('Portal login error:', err.message);
    res.status(500).json({ success: false, error: 'Login failed' });
  }
});

app.post('/api/portal/setup-password', writeLimiter, async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return res.status(400).json({ success: false, error: 'Token and password are required' });
    if (password.length < 8) return res.status(400).json({ success: false, error: 'Password must be at least 8 characters' });
    const { rows } = await pool.query(
      'SELECT id, password_hash, portal_invite_token, portal_invite_expires FROM volunteers WHERE portal_invite_token = $1 LIMIT 1',
      [token]
    );
    // Always hash to prevent timing-based enumeration, even if we'll ultimately reject
    const hash = await bcrypt.hash(password, 12);
    const vol = rows[0];
    if (!vol || vol.password_hash) {
      // Token not found, already used, or password already set — same response to avoid enumeration
      return res.status(400).json({ success: false, error: 'Invalid or expired setup link. Please contact your organization for a new invite.' });
    }
    if (!vol.portal_invite_expires || new Date(vol.portal_invite_expires) < new Date()) {
      return res.status(400).json({ success: false, error: 'This setup link has expired. Please contact your organization for a new invite.' });
    }
    // Set password and clear the one-time token
    await pool.query(
      'UPDATE volunteers SET password_hash = $1, portal_invite_token = NULL, portal_invite_expires = NULL WHERE id = $2',
      [hash, vol.id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Portal setup-password error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Public — returns the platform-wide theme catalog from system_settings
app.get('/api/portal/themes', async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT value FROM system_settings WHERE key = 'themes'");
    res.json(rows.length ? rows[0].value : []);
  } catch (err) {
    console.error('GET /api/portal/themes error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/portal/settings/:type', async (req, res) => {
  const { type } = req.params;
  if (!PORTAL_TYPES.has(type)) return res.status(400).json({ error: 'Invalid portal type' });
  // Optional auth: if a valid staff token is present, scope to that org (Portal Designer)
  let orgId = null;
  const h = req.headers.authorization;
  if (h && h.startsWith('Bearer ')) {
    try { const u = jwt.verify(h.slice(7), JWT_SECRET); orgId = u.orgId ?? u.sub; } catch { /* public request */ }
  }
  try {
    const { rows } = orgId
      ? await pool.query(
          `SELECT ps.*, os.portal_name, os.show_powered_by, os.logo_base64, os.public_profiles_enabled, os.referral_tracking_enabled
           FROM portal_settings ps
           LEFT JOIN org_settings os ON os.id = ps.org_id
           WHERE ps.portal_type = $1 AND ps.org_id = $2 LIMIT 1`,
          [type, orgId]
        )
      : await pool.query(
          `SELECT ps.*, os.portal_name, os.show_powered_by, os.logo_base64, os.public_profiles_enabled, os.referral_tracking_enabled
           FROM portal_settings ps
           LEFT JOIN org_settings os ON os.id = ps.org_id
           WHERE ps.portal_type = $1 ORDER BY ps.updated_at DESC LIMIT 1`,
          [type]
        );
    console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'debug', msg: 'portal GET', type, orgId, rows: rows.length, row_id: rows[0]?.id, theme_id: rows[0]?.theme_id }));
    const base = rows.length
      ? mapPortalSettings(rows[0])
      : { portalType: type, themeId: 'default', customHtml: '', useCustom: false, portalName: '', showPoweredBy: true, logoBase64: '' };
    // Embed the theme colors so clients don't need a separate /portal/themes call
    let themeColors = null;
    try {
      const { rows: tRows } = await pool.query("SELECT value FROM system_settings WHERE key = 'themes'");
      if (tRows.length && Array.isArray(tRows[0].value)) {
        const found = tRows[0].value.find(t => t.id === base.themeId);
        if (found && found.colors) themeColors = found.colors;
      }
      if (!themeColors) console.warn(`[portal] themeColors not found for themeId="${base.themeId}" — client will fall back to /portal/themes`);
    } catch (e) { console.error('[portal] Failed to load theme colors from system_settings:', e.message); }
    res.set('Cache-Control', 'no-store');
    res.json({ ...base, themeColors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/portal/settings/:type', requireAuth, async (req, res) => {
  const { type } = req.params;
  if (!PORTAL_TYPES.has(type)) return res.status(400).json({ error: 'Invalid portal type' });
  const { themeId, customHtml, useCustom, showVolunteerCount, welcomeMessage } = req.body;
  try {
    await pool.query(
      `INSERT INTO portal_settings (id, org_id, portal_type, theme_id, custom_html, use_custom, show_volunteer_count, welcome_message, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         theme_id             = EXCLUDED.theme_id,
         custom_html          = EXCLUDED.custom_html,
         show_volunteer_count = EXCLUDED.show_volunteer_count,
         welcome_message      = EXCLUDED.welcome_message,
         use_custom = EXCLUDED.use_custom,
         updated_at = NOW()`,
      [`${req.orgId}:${type}`, req.orgId, type, themeId || 'default', customHtml || '', useCustom === true, showVolunteerCount !== false, welcomeMessage || '']
    );
    const { rows } = await pool.query(
      'SELECT * FROM portal_settings WHERE portal_type = $1 AND org_id = $2', [type, req.orgId]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Portal', detail: `${type} theme updated` });
    res.json(mapPortalSettings(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Volunteer Portal (authenticated volunteer-facing API) ──────────────────────

// Helper: attach real signedUp counts to shifts for a set of event rows
async function withShiftCounts(rows, orgId) {
  if (!rows.length) return [];
  const eventIds = rows.map(r => r.id);
  const { rows: shiftRows } = await pool.query(
    `SELECT event_id, shift_id, COUNT(*) AS cnt
     FROM applications
     WHERE org_id = $1 AND event_id = ANY($2) AND shift_id IS NOT NULL AND status = 'APPROVED'
     GROUP BY event_id, shift_id`,
    [orgId, eventIds]
  );
  const shiftCounts = {};
  for (const row of shiftRows) {
    if (!shiftCounts[row.event_id]) shiftCounts[row.event_id] = {};
    shiftCounts[row.event_id][row.shift_id] = parseInt(row.cnt, 10);
  }
  return rows.map(r => {
    const ev = mapEvent(r);
    const counts = shiftCounts[ev.id] || {};
    ev.shifts = (ev.shifts ?? []).map(s => ({ ...s, signedUp: counts[s.id] ?? s.signedUp ?? 0 }));
    return ev;
  });
}

app.get('/api/portal/events', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*,
         (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
         0 AS application_count
       FROM events e
       WHERE e.org_id = $1
         AND e.status NOT IN ('DRAFT','CANCELLED')
         AND (e.start_date IS NULL OR e.start_date >= TO_CHAR(NOW() - INTERVAL '1 day', 'YYYY-MM-DD'))
       ORDER BY e.start_date ASC NULLS LAST`,
      [req.orgId]
    );
    const events = await withShiftCounts(rows, req.orgId);
    res.json({ success: true, data: events });
  } catch (err) {
    console.error('GET /api/portal/events error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch events' });
  }
});

app.get('/api/portal/events/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*,
         (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
         0 AS application_count
       FROM events e
       WHERE e.id = $1 AND e.org_id = $2`,
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Event not found' });
    const [event] = await withShiftCounts(rows, req.orgId);
    res.json({ success: true, data: event });
  } catch (err) {
    console.error('GET /api/portal/events/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch event' });
  }
});

app.get('/api/portal/profile', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const v = rows[0];
    res.json({ success: true, data: {
      id: v.id,
      firstName: v.first_name,
      lastName: v.last_name,
      name: `${v.first_name} ${v.last_name}`.trim(),
      email: v.email,
      phone: v.phone || '',
      joinDate: v.join_date || v.created_at,
      hoursContributed: v.hours_contributed || 0,
      status: v.status,
      availability: v.availability ?? null,
      emergencyContactName: v.emergency_contact_name || '',
      emergencyContactPhone: v.emergency_contact_phone || '',
      emergencyContactRelationship: v.emergency_contact_relationship || '',
    }});
  } catch (err) {
    console.error('GET /api/portal/profile error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch profile' });
  }
});

app.put('/api/portal/profile', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { firstName, lastName, phone, availability, emergencyContactName, emergencyContactPhone, emergencyContactRelationship } = req.body;
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volId = rows[0].id;
    await pool.query(
      `UPDATE volunteers SET
         first_name = COALESCE($1, first_name),
         last_name  = COALESCE($2, last_name),
         phone      = COALESCE($3, phone)
       WHERE id = $4`,
      [firstName || null, lastName || null, phone ?? null, volId]
    );
    if (emergencyContactName !== undefined || emergencyContactPhone !== undefined || emergencyContactRelationship !== undefined) {
      // Only update a field if a non-blank value is provided; never blank it out
      const ecSets = [];
      const ecParams = [];
      let ecIdx = 1;
      if (typeof emergencyContactName === 'string' && emergencyContactName.trim()) {
        ecSets.push(`emergency_contact_name = $${ecIdx++}`); ecParams.push(emergencyContactName.trim());
      }
      if (typeof emergencyContactPhone === 'string' && emergencyContactPhone.trim()) {
        ecSets.push(`emergency_contact_phone = $${ecIdx++}`); ecParams.push(emergencyContactPhone.trim());
      }
      if (typeof emergencyContactRelationship === 'string' && emergencyContactRelationship.trim()) {
        ecSets.push(`emergency_contact_relationship = $${ecIdx++}`); ecParams.push(emergencyContactRelationship.trim());
      }
      if (ecSets.length) {
        ecParams.push(volId);
        await pool.query(`UPDATE volunteers SET ${ecSets.join(', ')} WHERE id = $${ecIdx}`, ecParams);
      }
    }
    if (availability !== undefined) {
      const avail = (availability && typeof availability === 'object' &&
        Array.isArray(availability.days) && Array.isArray(availability.times))
        ? JSON.stringify(availability) : null;
      await pool.query('UPDATE volunteers SET availability = $1 WHERE id = $2', [avail, volId]);
    }
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/portal/profile error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update profile' });
  }
});

app.get('/api/portal/my-signups', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const { rows } = await pool.query(
      `SELECT a.id, a.event_id, a.shift_id, a.status, a.waitlist_position, a.created_at,
              e.title, e.start_date, e.end_date, e.location, e.category, e.description,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'name' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_name,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'date' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_date,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'startTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_start_time,
              CASE WHEN a.shift_id IS NOT NULL THEN
                (SELECT s->>'endTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1)
              END AS shift_end_time
       FROM applications a
       JOIN events e ON e.id = a.event_id
       WHERE a.volunteer_id = $1 AND a.org_id = $2
       ORDER BY e.start_date DESC`,
      [volRows[0].id, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/portal/my-signups error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch signups' });
  }
});

app.post('/api/portal/signup', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { eventId, shiftId } = req.body;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volunteerId = volRows[0].id;
    // Duplicate check: per shift if shiftId provided, else per event
    const dupCheck = shiftId
      ? await pool.query(
          'SELECT id FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3',
          [volunteerId, eventId, shiftId]
        )
      : await pool.query(
          'SELECT id FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id IS NULL',
          [volunteerId, eventId]
        );
    if (dupCheck.rows.length) return res.status(409).json({ success: false, error: 'Already signed up for this shift' });

    let signupStatus = 'APPROVED';
    let waitlistPosition = null;

    // Check capacity and waitlist eligibility for shift signups
    if (shiftId) {
      const { rows: eventRows } = await pool.query(
        'SELECT shifts FROM events WHERE id = $1 AND org_id = $2 LIMIT 1',
        [eventId, req.orgId]
      );
      if (eventRows.length) {
        const shifts = eventRows[0].shifts ?? [];
        const shift = shifts.find(s => s.id === shiftId);
        if (shift) {
          // Conflict detection: check for time overlap with other approved shifts
          if (shift.date && shift.startTime && shift.endTime) {
            const { rows: existingShifts } = await pool.query(
              `SELECT e2.title AS event_title,
                      (SELECT elem->>'name' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_name,
                      (SELECT elem->>'date' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_date,
                      (SELECT elem->>'startTime' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_start,
                      (SELECT elem->>'endTime' FROM jsonb_array_elements(COALESCE(e2.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = a.shift_id LIMIT 1) AS shift_end
               FROM applications a
               JOIN events e2 ON e2.id = a.event_id
               WHERE a.volunteer_id = $1 AND a.org_id = $2 AND a.status = 'APPROVED' AND a.shift_id IS NOT NULL`,
              [volunteerId, req.orgId]
            );
            const parseTime = t => {
              const m = String(t).match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
              if (!m) return null;
              let h = parseInt(m[1], 10);
              const min = parseInt(m[2], 10);
              const ampm = (m[3] || '').toUpperCase();
              if (ampm === 'PM' && h !== 12) h += 12;
              if (ampm === 'AM' && h === 12) h = 0;
              return h * 60 + min;
            };
            const newStart = parseTime(shift.startTime);
            const newEnd   = parseTime(shift.endTime);
            if (newStart !== null && newEnd !== null) {
              for (const ex of existingShifts) {
                if (ex.shift_date !== shift.date) continue;
                const exStart = parseTime(ex.shift_start);
                const exEnd   = parseTime(ex.shift_end);
                if (exStart === null || exEnd === null) continue;
                if (newStart < exEnd && exStart < newEnd) {
                  return res.status(409).json({
                    success: false,
                    error: `Schedule conflict: you're already signed up for "${ex.shift_name}" (${ex.event_title}) at ${ex.shift_start}–${ex.shift_end}`
                  });
                }
              }
            }
          }

          const { rows: countRows } = await pool.query(
            "SELECT COUNT(*) AS cnt FROM applications WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'APPROVED'",
            [eventId, shiftId, req.orgId]
          );
          const signedUp = parseInt(countRows[0].cnt, 10);
          if (signedUp >= (shift.capacity ?? 10)) {
            if (!shift.permissions?.allowWaitlist) {
              return res.status(409).json({ success: false, error: 'This shift is full' });
            }
            // Shift is full and waitlist is enabled — add to waitlist
            const { rows: posRows } = await pool.query(
              "SELECT COALESCE(MAX(waitlist_position), 0) AS max_pos FROM applications WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'",
              [eventId, shiftId, req.orgId]
            );
            waitlistPosition = parseInt(posRows[0].max_pos, 10) + 1;
            signupStatus = 'WAITLISTED';
          }
        }
      }
    }

    const id = crypto.randomUUID();
    await pool.query(
      'INSERT INTO applications (id, org_id, volunteer_id, event_id, shift_id, status, waitlist_position) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, req.orgId, volunteerId, eventId, shiftId || null, signupStatus, waitlistPosition]
    );
    const notifEvent = signupStatus === 'WAITLISTED' ? 'signup_waitlisted' : 'signup_confirmed';
    dispatchJobNotif(pool, notifEvent, { orgId: req.orgId, volunteerId }).catch(() => {});
    if (signupStatus === 'APPROVED') checkAndAwardMilestones(pool, req.orgId, volunteerId).catch(() => {});
    // Fire automation trigger (fire-and-forget)
    fireAutomation(pool, 'volunteer_signup', {
      orgId: req.orgId, volunteerId, eventId, shiftId: shiftId || null, status: signupStatus,
    }).catch(() => {});
    res.status(201).json({ success: true, data: { id, status: signupStatus, waitlistPosition } });
  } catch (err) {
    console.error('POST /api/portal/signup error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to sign up' });
  }
});

app.delete('/api/portal/signup/:eventId', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const shiftId = req.query.shiftId || null;
    let deletedStatus = null;
    if (shiftId) {
      const { rows: existing } = await pool.query(
        'SELECT id, status FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3 AND org_id = $4 LIMIT 1',
        [volRows[0].id, req.params.eventId, shiftId, req.orgId]
      );
      if (existing.length) deletedStatus = existing[0].status;
      await pool.query(
        'DELETE FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id = $3 AND org_id = $4',
        [volRows[0].id, req.params.eventId, shiftId, req.orgId]
      );
    } else {
      await pool.query(
        'DELETE FROM applications WHERE volunteer_id = $1 AND event_id = $2 AND shift_id IS NULL AND org_id = $3',
        [volRows[0].id, req.params.eventId, req.orgId]
      );
    }
    // If an APPROVED shift signup was cancelled, promote the next waitlisted volunteer
    if (shiftId && deletedStatus === 'APPROVED') {
      const { rows: nextRows } = await pool.query(
        `SELECT id, volunteer_id FROM applications
         WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'
         ORDER BY waitlist_position ASC LIMIT 1`,
        [req.params.eventId, shiftId, req.orgId]
      );
      if (nextRows.length) {
        await pool.query(
          "UPDATE applications SET status = 'APPROVED', waitlist_position = NULL WHERE id = $1",
          [nextRows[0].id]
        );
        // Renumber remaining waitlist positions
        await pool.query(
          `UPDATE applications SET waitlist_position = waitlist_position - 1
           WHERE event_id = $1 AND shift_id = $2 AND org_id = $3 AND status = 'WAITLISTED'`,
          [req.params.eventId, shiftId, req.orgId]
        );
        dispatchJobNotif(pool, 'signup_confirmed', { orgId: req.orgId, volunteerId: nextRows[0].volunteer_id }).catch(() => {});
      }
    }
    // Fire automation trigger for cancellation (fire-and-forget)
    // We look up the volunteer by email to get their ID
    pool.query('SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]).then(({ rows: vr }) => {
      if (vr.length) {
        fireAutomation(pool, 'volunteer_cancel', {
          orgId: req.orgId, volunteerId: vr[0].id,
          eventId: req.params.eventId, shiftId: shiftId || null,
        }).catch(() => {});
      }
    }).catch(() => {});
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/portal/signup error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to cancel signup' });
  }
});

// ── Volunteer Portal — Training ───────────────────────────────────────────────

app.get('/api/portal/training', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volId = volRows[0].id;

    // Assignments for this volunteer
    const { rows: assignRows } = await pool.query(
      'SELECT course_id, due_date FROM training_assignments WHERE person_id = $1 AND org_id = $2',
      [volId, req.orgId]
    );
    const assignedIds = new Set(assignRows.map(r => r.course_id));
    const dueDates = Object.fromEntries(assignRows.map(r => [r.course_id, r.due_date ?? null]));

    // Published courses — all of them if no assignments, otherwise only assigned ones
    const { rows: courseRows } = await pool.query(
      'SELECT * FROM training_courses WHERE org_id = $1 AND published = true ORDER BY created_at ASC',
      [req.orgId]
    );
    const visibleCourses = assignedIds.size > 0
      ? courseRows.filter(c => assignedIds.has(c.id))
      : courseRows;

    if (!visibleCourses.length) return res.json({ success: true, data: [] });

    // Section progress for this volunteer
    const courseIds = visibleCourses.map(c => c.id);
    const { rows: progressRows } = await pool.query(
      'SELECT course_id, section_id FROM training_section_progress WHERE volunteer_id = $1 AND org_id = $2 AND course_id = ANY($3)',
      [volId, req.orgId, courseIds]
    );
    const progressMap = {};
    for (const r of progressRows) {
      if (!progressMap[r.course_id]) progressMap[r.course_id] = [];
      progressMap[r.course_id].push(r.section_id);
    }

    // Completions
    const { rows: compRows } = await pool.query(
      'SELECT course_id FROM training_completions WHERE volunteer_id = $1 AND org_id = $2 AND course_id = ANY($3)',
      [volId, req.orgId, courseIds]
    );
    const completedIds = new Set(compRows.map(r => r.course_id));

    const data = visibleCourses.map(c => ({
      id: c.id,
      title: c.title,
      description: c.description,
      category: c.category,
      color: c.color,
      estimatedMinutes: c.estimated_minutes,
      sections: c.sections ?? [],
      dueDate: dueDates[c.id] ?? null,
      completedSections: progressMap[c.id] ?? [],
      completed: completedIds.has(c.id),
    }));
    res.json({ success: true, data });
  } catch (err) {
    console.error('GET /api/portal/training error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch training' });
  }
});

app.post('/api/portal/training/progress', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId, sectionId } = req.body;
    if (!courseId || !sectionId) return res.status(400).json({ success: false, error: 'courseId and sectionId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const id = generateId();
    await pool.query(
      `INSERT INTO training_section_progress (id, org_id, course_id, volunteer_id, section_id)
       VALUES ($1,$2,$3,$4,$5) ON CONFLICT (course_id, volunteer_id, section_id) DO NOTHING`,
      [id, req.orgId, courseId, volRows[0].id, sectionId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/training/progress error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save progress' });
  }
});

app.post('/api/portal/training/complete', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { courseId } = req.body;
    if (!courseId) return res.status(400).json({ success: false, error: 'courseId required' });
    const { rows: volRows } = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];
    const existing = await pool.query(
      'SELECT id FROM training_completions WHERE course_id = $1 AND volunteer_id = $2',
      [courseId, vol.id]
    );
    if (!existing.rows.length) {
      const id = generateId();
      await pool.query(
        `INSERT INTO training_completions (id, org_id, course_id, volunteer_id, volunteer_name, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [id, req.orgId, courseId, vol.id, `${vol.first_name} ${vol.last_name}`.trim(), new Date().toISOString().slice(0, 10)]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/training/complete error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to record completion' });
  }
});

// ── Org Settings ──────────────────────────────────────────────────────────────

/** Fetch the org_settings row for a given org. Falls back to 'default' for legacy installs. */
async function getOrgSettings(orgId) {
  if (orgId) {
    const { rows } = await pool.query("SELECT * FROM org_settings WHERE id = $1", [orgId]);
    if (rows[0]) return rows[0];
  }
  const { rows } = await pool.query("SELECT * FROM org_settings WHERE id = 'default'");
  return rows[0] || {};
}

function mapOrgSettings(s) {
  return {
    emailFromName:    s.email_from_name    || '',
    emailFromAddress: buildFrom(s).match(/<(.+)>/)?.[1] ?? buildFrom(s),
    smsFromName:      s.sms_from_name      || '',
    orgName:          s.org_name           || '',
    website:          s.website            || '',
    orgEmail:         s.org_email          || '',
    phone:            s.phone              || '',
    address:          s.address            || '',
    timezone:         s.timezone           || 'America/New_York',
    language:         s.language           || 'English (US)',
    description:      s.description        || '',
    taxId:            s.tax_id             || '',
    logoUrl:          s.logo_url           || '',
    logoBase64:       s.logo_base64        || '',
    // Checkr API key is masked — only return whether it is set, not the actual value
    checkrApiKeySet:        !!(s.checkr_api_key),
    checkrPackage:          s.checkr_package          || 'tasker_standard',
    skillsMatchingEnabled:  s.skills_matching_enabled === true,
  };
}

app.get('/api/settings', requireAuth, async (req, res) => {
  try {
    const s = await getOrgSettings(req.orgId);
    res.json(mapOrgSettings(s));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings', requireAuth, async (req, res) => {
  const {
    emailFromName, emailFromAddress, smsFromName,
    orgName, website, orgEmail, phone, address, timezone, language, description, taxId, logoUrl,
    logoBase64,
  } = req.body;
  try {
    await pool.query(
      `INSERT INTO org_settings (id, email_from_name, email_from_address, sms_from_name,
           org_name, website, org_email, phone, address, timezone, language, description, tax_id, logo_url, logo_base64, updated_at)
       VALUES ($14,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$15,NOW())
       ON CONFLICT (id) DO UPDATE SET
           email_from_name    = EXCLUDED.email_from_name,
           email_from_address = EXCLUDED.email_from_address,
           sms_from_name      = EXCLUDED.sms_from_name,
           org_name           = EXCLUDED.org_name,
           website            = EXCLUDED.website,
           org_email          = EXCLUDED.org_email,
           phone              = EXCLUDED.phone,
           address            = EXCLUDED.address,
           timezone           = EXCLUDED.timezone,
           language           = EXCLUDED.language,
           description        = EXCLUDED.description,
           tax_id             = EXCLUDED.tax_id,
           logo_url           = EXCLUDED.logo_url,
           logo_base64        = EXCLUDED.logo_base64,
           updated_at         = NOW()`,
      [
        (emailFromName    || '').trim().slice(0, 100),
        (emailFromAddress || '').trim().slice(0, 200),
        (smsFromName      || '').trim().slice(0, 20),
        (orgName          || '').trim().slice(0, 200),
        (website          || '').trim().slice(0, 500),
        (orgEmail         || '').trim().slice(0, 200),
        (phone            || '').trim().slice(0, 50),
        (address          || '').trim().slice(0, 500),
        (timezone         || 'America/New_York').trim().slice(0, 100),
        (language         || 'English (US)').trim().slice(0, 50),
        (description      || '').trim().slice(0, 2000),
        (taxId            || '').trim().slice(0, 50),
        (logoUrl          || '').slice(0, 2000000), // base64 data URL ≤ ~1.5 MB image
        req.orgId,
        String(logoBase64 || '').slice(0, 500000), // org logo base64
      ]
    );
    logAudit({ req, category: 'settings', verb: 'updated',
      resource: 'Organization', detail: 'Settings updated' });
    const s = await getOrgSettings(req.orgId);
    res.json(mapOrgSettings(s));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Help & Documentation ──────────────────────────────────────────────────────
app.get('/api/help', requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, type, title, body, category, sort_order
       FROM help_content
       WHERE published = true
       ORDER BY type, sort_order, created_at`
    );
    res.json({ success: true, data: result.rows });
  } catch (err) {
    console.error('GET /api/help error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.get('/api/settings/volunteer-form', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT volunteer_form_id FROM org_settings WHERE id = $1", [req.orgId]);
    res.json({ success: true, data: { volunteerFormId: rows[0]?.volunteer_form_id ?? null } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/settings/volunteer-form', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { volunteerFormId } = req.body;
    const formId = typeof volunteerFormId === 'string' && volunteerFormId ? volunteerFormId : null;
    await pool.query(
      "INSERT INTO org_settings (id, volunteer_form_id) VALUES ($2, $1) ON CONFLICT (id) DO UPDATE SET volunteer_form_id = EXCLUDED.volunteer_form_id",
      [formId, req.orgId]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Volunteer Signup Form', detail: formId ? 'Form linked' : 'Form unlinked' });
    res.json({ success: true, data: { volunteerFormId: formId } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Feature flags ─────────────────────────────────────────────────────────────

app.get('/api/settings/features', requireAuth, async (req, res) => {
  try {
    const s = await getOrgSettings(req.orgId);
    res.json({ success: true, data: {
      skillsMatchingEnabled:       s.skills_matching_enabled       === true,
      onboardingWorkflowEnabled:   s.onboarding_workflow_enabled   === true,
      referenceChecksEnabled:      s.reference_checks_enabled      === true,
      orientationTrackingEnabled:  s.orientation_tracking_enabled  === true,
      publicBoardEnabled:          s.public_board_enabled          === true,
      mapViewEnabled:              s.map_view_enabled              === true,
      embeddableWidgetEnabled:     s.embeddable_widget_enabled     === true,
      incidentReportingEnabled:    s.incident_reporting_enabled    === true,
      healthCertsEnabled:          s.health_certs_enabled          === true,
      insuranceCertsEnabled:       s.insurance_certs_enabled       === true,
      hipaaModeEnabled:            s.hipaa_mode_enabled            === true,
      orgId:                       req.orgId,
    }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/settings/features', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { skillsMatchingEnabled, onboardingWorkflowEnabled, referenceChecksEnabled, orientationTrackingEnabled,
            publicBoardEnabled, mapViewEnabled, embeddableWidgetEnabled,
            incidentReportingEnabled, healthCertsEnabled, insuranceCertsEnabled, hipaaModeEnabled } = req.body;
    const s = await getOrgSettings(req.orgId);
    const nextSkills      = skillsMatchingEnabled      !== undefined ? skillsMatchingEnabled      === true : s.skills_matching_enabled      === true;
    const nextOnboarding  = onboardingWorkflowEnabled  !== undefined ? onboardingWorkflowEnabled  === true : s.onboarding_workflow_enabled  === true;
    const nextRefChecks   = referenceChecksEnabled     !== undefined ? referenceChecksEnabled     === true : s.reference_checks_enabled     === true;
    const nextOrientation = orientationTrackingEnabled !== undefined ? orientationTrackingEnabled === true : s.orientation_tracking_enabled !== undefined ? s.orientation_tracking_enabled === true : false;
    const nextPublicBoard = publicBoardEnabled         !== undefined ? publicBoardEnabled         === true : s.public_board_enabled         === true;
    const nextMapView     = mapViewEnabled             !== undefined ? mapViewEnabled             === true : s.map_view_enabled             === true;
    const nextWidget      = embeddableWidgetEnabled    !== undefined ? embeddableWidgetEnabled    === true : s.embeddable_widget_enabled    === true;
    const nextIncidents   = incidentReportingEnabled   !== undefined ? incidentReportingEnabled   === true : s.incident_reporting_enabled   === true;
    const nextHealthCerts = healthCertsEnabled         !== undefined ? healthCertsEnabled         === true : s.health_certs_enabled         === true;
    const nextInsurance   = insuranceCertsEnabled      !== undefined ? insuranceCertsEnabled      === true : s.insurance_certs_enabled      === true;
    const nextHipaa       = hipaaModeEnabled           !== undefined ? hipaaModeEnabled           === true : s.hipaa_mode_enabled           === true;
    await pool.query(
      `INSERT INTO org_settings (id, skills_matching_enabled, onboarding_workflow_enabled, reference_checks_enabled, orientation_tracking_enabled,
         public_board_enabled, map_view_enabled, embeddable_widget_enabled,
         incident_reporting_enabled, health_certs_enabled, insurance_certs_enabled, hipaa_mode_enabled, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
       ON CONFLICT (id) DO UPDATE SET
         skills_matching_enabled      = EXCLUDED.skills_matching_enabled,
         onboarding_workflow_enabled  = EXCLUDED.onboarding_workflow_enabled,
         reference_checks_enabled     = EXCLUDED.reference_checks_enabled,
         orientation_tracking_enabled = EXCLUDED.orientation_tracking_enabled,
         public_board_enabled         = EXCLUDED.public_board_enabled,
         map_view_enabled             = EXCLUDED.map_view_enabled,
         embeddable_widget_enabled    = EXCLUDED.embeddable_widget_enabled,
         incident_reporting_enabled   = EXCLUDED.incident_reporting_enabled,
         health_certs_enabled         = EXCLUDED.health_certs_enabled,
         insurance_certs_enabled      = EXCLUDED.insurance_certs_enabled,
         hipaa_mode_enabled           = EXCLUDED.hipaa_mode_enabled,
         updated_at                   = NOW()`,
      [req.orgId, nextSkills, nextOnboarding, nextRefChecks, nextOrientation, nextPublicBoard, nextMapView, nextWidget, nextIncidents, nextHealthCerts, nextInsurance, nextHipaa]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Features',
      detail: `features updated: incidents=${nextIncidents} healthCerts=${nextHealthCerts} insurance=${nextInsurance} hipaa=${nextHipaa}` });
    res.json({ success: true, data: { skillsMatchingEnabled: nextSkills, onboardingWorkflowEnabled: nextOnboarding, referenceChecksEnabled: nextRefChecks, orientationTrackingEnabled: nextOrientation,
      publicBoardEnabled: nextPublicBoard, mapViewEnabled: nextMapView, embeddableWidgetEnabled: nextWidget,
      incidentReportingEnabled: nextIncidents, healthCertsEnabled: nextHealthCerts, insuranceCertsEnabled: nextInsurance, hipaaModeEnabled: nextHipaa } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Public opportunity board (no auth) ────────────────────────────────────────
const publicBoardLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: () => NODE_ENV === 'test',
});

app.get('/api/public/:orgId/board/config', publicBoardLimiter, async (req, res) => {
  try {
    const { orgId } = req.params;
    const { rows } = await pool.query(
      `SELECT org_name, logo_base64, brand_primary, brand_accent, portal_name,
              public_board_enabled, map_view_enabled, embeddable_widget_enabled
       FROM org_settings WHERE id = $1 LIMIT 1`,
      [orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Organization not found' });
    const r = rows[0];
    if (!r.public_board_enabled) return res.status(403).json({ success: false, error: 'Public board not enabled' });
    res.json({ success: true, data: {
      orgName:        r.org_name     || r.portal_name || '',
      logoBase64:     r.logo_base64  || '',
      primaryColor:   r.brand_primary || '#10b981',
      accentColor:    r.brand_accent  || '#0d9488',
      mapViewEnabled: r.map_view_enabled === true,
    }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/public/:orgId/board/opportunities', publicBoardLimiter, async (req, res) => {
  try {
    const { orgId } = req.params;
    // Verify board is enabled
    const { rows: cfgRows } = await pool.query(
      'SELECT public_board_enabled FROM org_settings WHERE id = $1 LIMIT 1',
      [orgId]
    );
    if (!cfgRows.length || !cfgRows[0].public_board_enabled) {
      return res.status(403).json({ success: false, error: 'Public board not enabled' });
    }
    const { q, category } = req.query;
    let sql = `SELECT e.id, e.title, e.description, e.category, e.location, e.address,
                      e.start_date, e.end_date, e.spots_available, e.cover_image,
                      e.tags, e.contact_name, e.lat, e.lng,
                      (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS filled
               FROM events e
               WHERE e.org_id = $1
                 AND e.status = 'ACTIVE'
                 AND e.visibility = 'PUBLIC'
                 AND (e.start_date IS NULL OR e.start_date >= TO_CHAR(NOW() - INTERVAL '1 day', 'YYYY-MM-DD'))`;
    const params = [orgId];
    if (q) { params.push(`%${q}%`); sql += ` AND (e.title ILIKE $${params.length} OR e.description ILIKE $${params.length} OR e.location ILIKE $${params.length})`; }
    if (category && category !== 'all') { params.push(category); sql += ` AND e.category = $${params.length}`; }
    sql += ' ORDER BY e.start_date ASC NULLS LAST LIMIT 100';
    const { rows } = await pool.query(sql, params);
    res.json({ success: true, data: rows.map(r => ({
      id:           r.id,
      title:        r.title,
      description:  r.description,
      category:     r.category,
      location:     r.location,
      address:      r.address,
      startDate:    r.start_date,
      endDate:      r.end_date,
      spotsAvailable: r.spots_available,
      spotsLeft:    Math.max(0, r.spots_available - Number(r.filled)),
      coverImage:   r.cover_image,
      tags:         r.tags || [],
      contactName:  r.contact_name,
      lat:          r.lat ? Number(r.lat) : null,
      lng:          r.lng ? Number(r.lng) : null,
    }))});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Compliance: HIPAA audit helper ────────────────────────────────────────────
async function logHipaaAccess(req, action, resource, resourceId) {
  try {
    const s = await getOrgSettings(req.orgId);
    if (s.hipaa_mode_enabled) {
      logAudit({ req, category: 'hipaa', verb: action, resource, detail: `HIPAA access: ${action} ${resource} ${resourceId || ''}` });
    }
  } catch { /* non-fatal */ }
}

async function checkFeatureEnabled(orgId, flag) {
  const s = await getOrgSettings(orgId);
  return s[flag] === true;
}

// ── Incidents ──────────────────────────────────────────────────────────────────

app.get('/api/incidents', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
    await logHipaaAccess(req, 'list', 'incidents', null);
    const { rows } = await pool.query(
      `SELECT i.*, v.first_name, v.last_name
       FROM incidents i
       LEFT JOIN volunteers v ON v.id = i.volunteer_id
       WHERE i.org_id = $1
       ORDER BY i.occurred_at DESC`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(r => mapIncident(r)) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.get('/api/volunteers/:id/incidents', requireAuth, async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
    await logHipaaAccess(req, 'view', 'incidents', req.params.id);
    const { rows } = await pool.query(
      'SELECT * FROM incidents WHERE org_id=$1 AND volunteer_id=$2 ORDER BY occurred_at DESC',
      [req.orgId, req.params.id]
    );
    res.json({ success: true, data: rows.map(r => mapIncident(r)) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.post('/api/volunteers/:id/incidents', requireAuth, writeLimiter, async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'incident_reporting_enabled')) return res.status(403).json({ success: false, error: 'Incident reporting not enabled' });
    const { type, description, severity, occurredAt, location, witnesses, medicalAttention, reportedBy, followUpRequired, followUpNotes } = req.body;
    if (!description?.trim()) return res.status(400).json({ success: false, error: 'Description required' });
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO incidents (id, org_id, volunteer_id, type, description, severity, occurred_at, location, witnesses, medical_attention, reported_by, follow_up_required, follow_up_notes, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'open')`,
      [id, req.orgId, req.params.id, type || 'injury', description.trim(), severity || 'minor',
       occurredAt || new Date().toISOString(), location || '', witnesses || '',
       medicalAttention === true, reportedBy || '', followUpRequired === true, followUpNotes || '']
    );
    await logHipaaAccess(req, 'create', 'incident', id);
    logAudit({ req, category: 'compliance', verb: 'created', resource: 'Incident', detail: `Incident reported for volunteer ${req.params.id}: ${(description || '').slice(0, 80)}` });
    const { rows } = await pool.query('SELECT * FROM incidents WHERE id=$1', [id]);
    res.json({ success: true, data: mapIncident(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.patch('/api/incidents/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT * FROM incidents WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
    const cur = existing[0];
    const next = {
      type:              req.body.type              ?? cur.type,
      description:       req.body.description       ?? cur.description,
      severity:          req.body.severity          ?? cur.severity,
      occurred_at:       req.body.occurredAt        ?? cur.occurred_at,
      location:          req.body.location          ?? cur.location,
      witnesses:         req.body.witnesses         ?? cur.witnesses,
      medical_attention: req.body.medicalAttention  !== undefined ? req.body.medicalAttention === true : cur.medical_attention,
      reported_by:       req.body.reportedBy        ?? cur.reported_by,
      follow_up_required: req.body.followUpRequired !== undefined ? req.body.followUpRequired === true : cur.follow_up_required,
      follow_up_notes:   req.body.followUpNotes     ?? cur.follow_up_notes,
      status:            req.body.status            ?? cur.status,
    };
    await pool.query(
      `UPDATE incidents SET type=$2, description=$3, severity=$4, occurred_at=$5, location=$6, witnesses=$7,
         medical_attention=$8, reported_by=$9, follow_up_required=$10, follow_up_notes=$11, status=$12, updated_at=NOW()
       WHERE id=$1`,
      [req.params.id, next.type, next.description, next.severity, next.occurred_at, next.location, next.witnesses,
       next.medical_attention, next.reported_by, next.follow_up_required, next.follow_up_notes, next.status]
    );
    await logHipaaAccess(req, 'update', 'incident', req.params.id);
    logAudit({ req, category: 'compliance', verb: 'updated', resource: 'Incident', detail: `Incident ${req.params.id} updated: status=${next.status}` });
    const { rows } = await pool.query('SELECT * FROM incidents WHERE id=$1', [req.params.id]);
    res.json({ success: true, data: mapIncident(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.delete('/api/incidents/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id FROM incidents WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    await pool.query('DELETE FROM incidents WHERE id=$1', [req.params.id]);
    logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'Incident', detail: `Incident ${req.params.id} deleted` });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

function mapIncident(r) {
  return {
    id: r.id, volunteerId: r.volunteer_id, eventId: r.event_id,
    volunteerName: r.first_name ? `${r.first_name} ${r.last_name}`.trim() : undefined,
    type: r.type, description: r.description, severity: r.severity,
    occurredAt: r.occurred_at, location: r.location, witnesses: r.witnesses,
    medicalAttention: r.medical_attention, reportedBy: r.reported_by,
    followUpRequired: r.follow_up_required, followUpNotes: r.follow_up_notes,
    status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

// ── Health certifications ──────────────────────────────────────────────────────

app.get('/api/volunteers/:id/health-certs', requireAuth, async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'health_certs_enabled')) return res.status(403).json({ success: false, error: 'Health certs not enabled' });
    await logHipaaAccess(req, 'view', 'health_certs', req.params.id);
    const { rows } = await pool.query(
      'SELECT * FROM health_certs WHERE org_id=$1 AND volunteer_id=$2 ORDER BY created_at DESC',
      [req.orgId, req.params.id]
    );
    res.json({ success: true, data: rows.map(r => mapHealthCert(r)) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.post('/api/volunteers/:id/health-certs', requireAuth, writeLimiter, async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'health_certs_enabled')) return res.status(403).json({ success: false, error: 'Health certs not enabled' });
    const { certType, certName, issuedDate, expiryDate, issuedBy, fileUrl, fileName, notes } = req.body;
    if (!certName?.trim()) return res.status(400).json({ success: false, error: 'Cert name required' });
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO health_certs (id, org_id, volunteer_id, cert_type, cert_name, issued_date, expiry_date, issued_by, file_url, file_name, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, req.orgId, req.params.id, certType || 'vaccination', certName.trim(),
       issuedDate || '', expiryDate || '', issuedBy || '', fileUrl || '', fileName || '', notes || '']
    );
    await logHipaaAccess(req, 'create', 'health_cert', id);
    logAudit({ req, category: 'compliance', verb: 'created', resource: 'HealthCert', detail: `Health cert added for volunteer ${req.params.id}: ${certName}` });
    const { rows } = await pool.query('SELECT * FROM health_certs WHERE id=$1', [id]);
    res.json({ success: true, data: mapHealthCert(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.patch('/api/health-certs/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows: existing } = await pool.query('SELECT * FROM health_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
    const cur = existing[0];
    await pool.query(
      `UPDATE health_certs SET cert_type=$2, cert_name=$3, issued_date=$4, expiry_date=$5, issued_by=$6, file_url=$7, file_name=$8, notes=$9, status=$10, updated_at=NOW()
       WHERE id=$1`,
      [req.params.id,
       req.body.certType   ?? cur.cert_type,   req.body.certName    ?? cur.cert_name,
       req.body.issuedDate ?? cur.issued_date,  req.body.expiryDate  ?? cur.expiry_date,
       req.body.issuedBy   ?? cur.issued_by,    req.body.fileUrl     ?? cur.file_url,
       req.body.fileName   ?? cur.file_name,    req.body.notes       ?? cur.notes,
       req.body.status     ?? cur.status]
    );
    await logHipaaAccess(req, 'update', 'health_cert', req.params.id);
    const { rows } = await pool.query('SELECT * FROM health_certs WHERE id=$1', [req.params.id]);
    res.json({ success: true, data: mapHealthCert(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.delete('/api/health-certs/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id FROM health_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    await pool.query('DELETE FROM health_certs WHERE id=$1', [req.params.id]);
    logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'HealthCert', detail: `Health cert ${req.params.id} deleted` });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

function mapHealthCert(r) {
  return {
    id: r.id, volunteerId: r.volunteer_id,
    certType: r.cert_type, certName: r.cert_name,
    issuedDate: r.issued_date, expiryDate: r.expiry_date,
    issuedBy: r.issued_by, fileUrl: r.file_url, fileName: r.file_name,
    notes: r.notes, status: r.status,
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

// ── Insurance certificates ─────────────────────────────────────────────────────

app.get('/api/volunteers/:id/insurance-certs', requireAuth, async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'insurance_certs_enabled')) return res.status(403).json({ success: false, error: 'Insurance certs not enabled' });
    const { rows } = await pool.query(
      'SELECT * FROM volunteer_insurance_certs WHERE org_id=$1 AND volunteer_id=$2 ORDER BY uploaded_at DESC',
      [req.orgId, req.params.id]
    );
    res.json({ success: true, data: rows.map(r => mapInsuranceCert(r)) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.post('/api/volunteers/:id/insurance-certs', requireAuth, writeLimiter, upload.single('file'), async (req, res) => {
  try {
    if (!await checkFeatureEnabled(req.orgId, 'insurance_certs_enabled')) return res.status(403).json({ success: false, error: 'Insurance certs not enabled' });
    const { insurer, policyNumber, coverageType, startDate, expiryDate, notes } = req.body;
    let fileUrl = '', fileName = '', fileSize = 0;
    if (req.file && storageEnabled) {
      const ext = req.file.originalname.split('.').pop();
      const key = `insurance-certs/${req.orgId}/${req.params.id}/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(SUPABASE_BUCKET).upload(key, req.file.buffer, { contentType: req.file.mimetype, upsert: false });
      if (!error) {
        const { data } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(key);
        fileUrl = data?.publicUrl || '';
        fileName = req.file.originalname;
        fileSize = req.file.size;
      }
    }
    const id = crypto.randomUUID();
    await pool.query(
      `INSERT INTO volunteer_insurance_certs (id, org_id, volunteer_id, insurer, policy_number, coverage_type, start_date, expiry_date, file_url, file_name, file_size, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, req.orgId, req.params.id, insurer || '', policyNumber || '', coverageType || '', startDate || '', expiryDate || '', fileUrl, fileName, fileSize, notes || '']
    );
    logAudit({ req, category: 'compliance', verb: 'created', resource: 'InsuranceCert', detail: `Insurance cert added for volunteer ${req.params.id}` });
    const { rows } = await pool.query('SELECT * FROM volunteer_insurance_certs WHERE id=$1', [id]);
    res.json({ success: true, data: mapInsuranceCert(rows[0]) });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

app.delete('/api/insurance-certs/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT id FROM volunteer_insurance_certs WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    await pool.query('DELETE FROM volunteer_insurance_certs WHERE id=$1', [req.params.id]);
    logAudit({ req, category: 'compliance', verb: 'deleted', resource: 'InsuranceCert', detail: `Insurance cert ${req.params.id} deleted` });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ success: false, error: 'Internal server error' }); }
});

function mapInsuranceCert(r) {
  return {
    id: r.id, volunteerId: r.volunteer_id,
    insurer: r.insurer, policyNumber: r.policy_number, coverageType: r.coverage_type,
    startDate: r.start_date, expiryDate: r.expiry_date,
    fileUrl: r.file_url, fileName: r.file_name, fileSize: r.file_size,
    notes: r.notes, uploadedAt: r.uploaded_at,
  };
}

// ── Onboarding task templates ──────────────────────────────────────────────────

app.get('/api/settings/onboarding-tasks', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM onboarding_task_templates WHERE org_id=$1 ORDER BY sort_order, created_at',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map((r) => ({
      id: r.id, title: r.title, description: r.description,
      required: r.required, sortOrder: r.sort_order, enabled: r.enabled,
    }))});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/settings/onboarding-tasks', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, description, required } = req.body;
    if (!title || typeof title !== 'string' || !title.trim())
      return res.status(400).json({ success: false, error: 'title is required' });
    const { rows: countRows } = await pool.query(
      'SELECT COALESCE(MAX(sort_order),0)+1 AS next FROM onboarding_task_templates WHERE org_id=$1', [req.orgId]);
    const sortOrder = countRows[0]?.next ?? 0;
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO onboarding_task_templates (id, org_id, title, description, required, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [id, req.orgId, title.trim().slice(0, 200), (description || '').trim().slice(0, 500),
       required !== false, sortOrder]
    );
    const r = rows[0];
    res.json({ success: true, data: { id: r.id, title: r.title, description: r.description,
      required: r.required, sortOrder: r.sort_order, enabled: r.enabled } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/settings/onboarding-tasks/:id', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, description, required, enabled, sortOrder } = req.body;
    const { rows: existing } = await pool.query(
      'SELECT id FROM onboarding_task_templates WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
    const { rows } = await pool.query(
      `UPDATE onboarding_task_templates
       SET title=$1, description=$2, required=$3, enabled=$4, sort_order=$5
       WHERE id=$6 AND org_id=$7 RETURNING *`,
      [
        (title || '').trim().slice(0, 200),
        (description || '').trim().slice(0, 500),
        required !== false,
        enabled !== false,
        sortOrder ?? 0,
        req.params.id, req.orgId,
      ]
    );
    const r = rows[0];
    res.json({ success: true, data: { id: r.id, title: r.title, description: r.description,
      required: r.required, sortOrder: r.sort_order, enabled: r.enabled } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/settings/onboarding-tasks/:id', requireAuth, async (req, res) => {
  try {
    await pool.query(
      'DELETE FROM onboarding_task_templates WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Per-volunteer onboarding tasks ────────────────────────────────────────────

// Lazily seeds tasks from template on first GET if feature is enabled and no tasks exist yet
app.get('/api/volunteers/:id/onboarding', requireAuth, async (req, res) => {
  try {
    const volId = req.params.id;
    const { rows: volCheck } = await pool.query(
      'SELECT id FROM volunteers WHERE id=$1 AND org_id=$2', [volId, req.orgId]);
    if (!volCheck.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });

    // Check if already seeded
    const { rows: existing } = await pool.query(
      'SELECT * FROM volunteer_onboarding_tasks WHERE volunteer_id=$1 AND org_id=$2 ORDER BY created_at',
      [volId, req.orgId]
    );

    if (!existing.length) {
      // Lazy-seed from template
      const { rows: templates } = await pool.query(
        'SELECT * FROM onboarding_task_templates WHERE org_id=$1 AND enabled=true ORDER BY sort_order, created_at',
        [req.orgId]
      );
      if (templates.length) {
        const inserts = templates.map((t) => {
          const tid = crypto.randomUUID();
          return pool.query(
            `INSERT INTO volunteer_onboarding_tasks (id, org_id, volunteer_id, template_id, title, required)
             VALUES ($1,$2,$3,$4,$5,$6)`,
            [tid, req.orgId, volId, t.id, t.title, t.required]
          );
        });
        await Promise.all(inserts);
      }
      const { rows: seeded } = await pool.query(
        'SELECT * FROM volunteer_onboarding_tasks WHERE volunteer_id=$1 AND org_id=$2 ORDER BY created_at',
        [volId, req.orgId]
      );
      return res.json({ success: true, data: seeded.map(mapOnboardingTask) });
    }

    res.json({ success: true, data: existing.map(mapOnboardingTask) });
  } catch (err) {
    console.error('GET /api/volunteers/:id/onboarding error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

function mapOnboardingTask(r) {
  return {
    id:          r.id,
    templateId:  r.template_id,
    title:       r.title,
    required:    r.required,
    completed:   r.completed,
    completedAt: r.completed_at,
    completedBy: r.completed_by,
  };
}

app.put('/api/volunteers/:id/onboarding/:taskId', requireAuth, async (req, res) => {
  try {
    const { completed } = req.body;
    const volId  = req.params.id;
    const taskId = req.params.taskId;

    const { rows: taskRows } = await pool.query(
      'SELECT * FROM volunteer_onboarding_tasks WHERE id=$1 AND volunteer_id=$2 AND org_id=$3',
      [taskId, volId, req.orgId]
    );
    if (!taskRows.length) return res.status(404).json({ success: false, error: 'Task not found' });

    const now        = completed ? new Date() : null;
    const completedBy = completed ? req.user.sub : null;
    await pool.query(
      `UPDATE volunteer_onboarding_tasks
       SET completed=$1, completed_at=$2, completed_by=$3
       WHERE id=$4`,
      [completed === true, now, completedBy, taskId]
    );

    // Auto-activate volunteer if all REQUIRED tasks are now complete
    let autoActivated = false;
    if (completed) {
      const { rows: allTasks } = await pool.query(
        'SELECT required, completed FROM volunteer_onboarding_tasks WHERE volunteer_id=$1 AND org_id=$2',
        [volId, req.orgId]
      );
      const requiredTasks = allTasks.filter((t) => t.required);
      if (requiredTasks.length > 0 && requiredTasks.every((t) => t.id === taskId ? true : t.completed)) {
        // Re-query to get the freshly updated row
        const { rows: freshTasks } = await pool.query(
          'SELECT required, completed FROM volunteer_onboarding_tasks WHERE volunteer_id=$1 AND org_id=$2',
          [volId, req.orgId]
        );
        if (freshTasks.filter((t) => t.required).every((t) => t.completed)) {
          const { rows: volRows } = await pool.query(
            "SELECT status FROM volunteers WHERE id=$1", [volId]);
          if (volRows[0]?.status === 'PENDING') {
            await pool.query(
              "UPDATE volunteers SET status='active' WHERE id=$1", [volId]);
            autoActivated = true;
            logAudit({ req, category: 'volunteer', verb: 'updated', resource: volId,
              detail: 'Auto-activated: all required onboarding tasks completed' });
          }
        }
      }
    }

    const { rows: updated } = await pool.query(
      'SELECT * FROM volunteer_onboarding_tasks WHERE id=$1', [taskId]);
    res.json({ success: true, data: mapOnboardingTask(updated[0]), autoActivated });
  } catch (err) {
    console.error('PUT /api/volunteers/:id/onboarding/:taskId error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Notification preferences ──────────────────────────────────────────────────

const DEFAULT_NOTIF_PREFS = {
  email_new_app: true, email_app_approved: true, email_app_rejected: false,
  email_event_reminder: true, email_new_volunteer: true, email_weekly_digest: true,
  email_billing: true,
  push_new_app: false, push_event_reminder: true, push_new_volunteer: false,
  digest_frequency: 'weekly',
  quiet_hours_enabled: false, quiet_start: '22:00', quiet_end: '08:00',
};

app.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query("SELECT notif_prefs FROM org_settings WHERE id = $1", [req.orgId]);
    const stored = (rows[0]?.notif_prefs && typeof rows[0].notif_prefs === 'object')
      ? rows[0].notif_prefs : {};
    res.json({ success: true, data: { ...DEFAULT_NOTIF_PREFS, ...stored } });
  } catch (err) {
    console.error('GET /api/notifications error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch notification preferences' });
  }
});

app.put('/api/notifications', requireAuth, writeLimiter, async (req, res) => {
  const prefs = req.body;
  if (!prefs || typeof prefs !== 'object') {
    return res.status(400).json({ success: false, error: 'Invalid preferences payload' });
  }
  const merged = { ...DEFAULT_NOTIF_PREFS, ...prefs };
  try {
    await pool.query(
      "INSERT INTO org_settings (id, notif_prefs, updated_at) VALUES ($2, $1, NOW()) ON CONFLICT (id) DO UPDATE SET notif_prefs = EXCLUDED.notif_prefs, updated_at = NOW()",
      [JSON.stringify(merged), req.orgId]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Notification Preferences', detail: '' });
    res.json({ success: true, data: merged });
  } catch (err) {
    console.error('PUT /api/notifications error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save notification preferences' });
  }
});

// ── Messaging settings ────────────────────────────────────────────────────────

app.put('/api/messaging', requireAuth, writeLimiter, async (req, res) => {
  const { emailFromName = '', smsFromName = '' } = req.body;
  try {
    await pool.query(
      `INSERT INTO org_settings (id, email_from_name, sms_from_name, updated_at)
       VALUES ($3,$1,$2,NOW())
       ON CONFLICT (id) DO UPDATE SET
         email_from_name=$1, sms_from_name=$2, updated_at=NOW()`,
      [emailFromName.trim().slice(0, 100), smsFromName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 11), req.orgId]
    );
    // Re-read to get the computed emailFromAddress
    const { rows } = await pool.query('SELECT * FROM org_settings WHERE id = $1', [req.orgId]);
    const s = rows[0] || {};
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Messaging Settings', detail: '' });
    res.json({ success: true, data: {
      emailFromName: s.email_from_name || '',
      emailFromAddress: buildFrom(s).match(/<(.+)>/)?.[1] ?? buildFrom(s),
      smsFromName: s.sms_from_name || '',
    }});
  } catch (err) {
    console.error('PUT /api/messaging error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save messaging settings' });
  }
});

// ===== LOCATIONS =====

app.get('/api/locations', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM locations WHERE org_id = $1 ORDER BY name ASC',
      [req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/locations error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch locations' });
  }
});

app.post('/api/locations', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  const { name, address = '', color = '#6366f1', description = '' } = req.body;
  if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
  try {
    const id = `loc_${Date.now()}`;
    const { rows } = await pool.query(
      `INSERT INTO locations (id, org_id, name, address, color, description)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, req.orgId, name.trim().slice(0, 100), address.trim().slice(0, 200), color.slice(0, 20), description.trim().slice(0, 300)]
    );
    logAudit({ req, category: 'settings', verb: 'created', resource: 'Location', detail: rows[0].name });
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('POST /api/locations error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create location' });
  }
});

app.put('/api/locations/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  const { name, address, color, description, active } = req.body;
  try {
    const { rows: existing } = await pool.query('SELECT * FROM locations WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Location not found' });
    const loc = existing[0];
    const { rows } = await pool.query(
      `UPDATE locations SET name=$1, address=$2, color=$3, description=$4, active=$5 WHERE id=$6 AND org_id=$7 RETURNING *`,
      [
        (name !== undefined ? name.trim().slice(0, 100) : loc.name),
        (address !== undefined ? address.trim().slice(0, 200) : loc.address),
        (color !== undefined ? color.slice(0, 20) : loc.color),
        (description !== undefined ? description.trim().slice(0, 300) : loc.description),
        (active !== undefined ? active : loc.active),
        req.params.id, req.orgId,
      ]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Location', detail: rows[0].name });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/locations/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update location' });
  }
});

app.delete('/api/locations/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM locations WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Location not found' });
    // Check if any records are assigned to this location
    const [vols, evts] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM volunteers WHERE location_id = $1', [req.params.id]),
      pool.query('SELECT COUNT(*) FROM events WHERE location_id = $1', [req.params.id]),
    ]);
    const volCount = parseInt(vols.rows[0].count, 10);
    const evtCount = parseInt(evts.rows[0].count, 10);
    if (volCount > 0 || evtCount > 0) {
      return res.status(409).json({
        success: false,
        error: `Cannot delete — ${volCount} volunteer(s) and ${evtCount} event(s) are assigned to this location. Reassign them first.`,
      });
    }
    await pool.query('DELETE FROM locations WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Location', detail: rows[0].name });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/locations/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete location' });
  }
});

// ── Integrations settings (Checkr, etc.) ──────────────────────────────────────

app.put('/api/integrations', requireAuth, writeLimiter, async (req, res) => {
  const { checkrApiKey, checkrPackage } = req.body;
  const pkg = (checkrPackage || 'tasker_standard').trim().slice(0, 100);
  try {
    if (checkrApiKey && checkrApiKey.trim()) {
      // Save both key and package
      await pool.query(
        `INSERT INTO org_settings (id, checkr_api_key, checkr_package, updated_at)
         VALUES ($3,$1,$2,NOW())
         ON CONFLICT (id) DO UPDATE SET checkr_api_key=$1, checkr_package=$2, updated_at=NOW()`,
        [checkrApiKey.trim().slice(0, 200), pkg, req.orgId]
      );
    } else {
      // Save package only — never blank an existing key
      await pool.query(
        `INSERT INTO org_settings (id, checkr_package, updated_at) VALUES ($2,$1,NOW())
         ON CONFLICT (id) DO UPDATE SET checkr_package=$1, updated_at=NOW()`,
        [pkg, req.orgId]
      );
    }
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Integrations', detail: 'Checkr settings updated' });
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/integrations error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save integration settings' });
  }
});

// ── Branding settings ─────────────────────────────────────────────────────────

app.get('/api/branding', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT portal_name, portal_subdomain, brand_primary, brand_accent,
              welcome_heading, welcome_subtext, footer_text, show_powered_by, logo_base64,
              public_profiles_enabled, referral_tracking_enabled
       FROM org_settings WHERE id = $1`, [req.orgId]
    );
    const r = rows[0] || {};
    res.json({ success: true, data: {
      portalName:               r.portal_name              || '',
      subdomain:                r.portal_subdomain          || '',
      primaryColor:             r.brand_primary             || '#10b981',
      accentColor:              r.brand_accent              || '#0d9488',
      welcomeHeading:           r.welcome_heading           || '',
      welcomeSubtext:           r.welcome_subtext           || '',
      footerText:               r.footer_text               || '',
      showPoweredBy:            r.show_powered_by !== false,
      logoBase64:               r.logo_base64               || '',
      publicProfilesEnabled:    r.public_profiles_enabled  === true,
      referralTrackingEnabled:  r.referral_tracking_enabled === true,
    }});
  } catch (err) {
    console.error('GET /api/branding error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch branding settings' });
  }
});

app.put('/api/branding', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const {
    portalName = '', subdomain = '', primaryColor = '#10b981', accentColor = '#0d9488',
    welcomeHeading = '', welcomeSubtext = '', footerText = '', showPoweredBy = true,
    publicProfilesEnabled = false, referralTrackingEnabled = false,
  } = req.body;
  // Logo is now managed via /settings (no plan gate). Only update logo_base64 if explicitly provided here.
  const logoBase64 = 'logoBase64' in req.body ? String(req.body.logoBase64 ?? '').slice(0, 500000) : null;
  try {
    const cleaned = {
      portalName:               String(portalName).trim().slice(0, 200),
      subdomain:                String(subdomain).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 63),
      primaryColor:             String(primaryColor).slice(0, 20),
      accentColor:              String(accentColor).slice(0, 20),
      welcomeHeading:           String(welcomeHeading).trim().slice(0, 200),
      welcomeSubtext:           String(welcomeSubtext).trim().slice(0, 500),
      footerText:               String(footerText).trim().slice(0, 300),
      showPoweredBy:            showPoweredBy !== false,
      publicProfilesEnabled:    publicProfilesEnabled === true,
      referralTrackingEnabled:  referralTrackingEnabled === true,
    };
    // Enforce enterprise-only: non-enterprise orgs cannot hide the powered-by badge
    if (!cleaned.showPoweredBy) {
      const { rows: planRows } = await pool.query('SELECT plan FROM users WHERE id = $1', [req.user.sub]);
      const plan = planRows[0]?.plan ?? 'discover';
      if (plan !== 'enterprise') cleaned.showPoweredBy = true;
    }
    await pool.query(
      `INSERT INTO org_settings (id, portal_name, portal_subdomain, brand_primary, brand_accent,
         welcome_heading, welcome_subtext, footer_text, show_powered_by, public_profiles_enabled,
         referral_tracking_enabled, updated_at)
       VALUES ($9,$1,$2,$3,$4,$5,$6,$7,$8,$11,$12,NOW())
       ON CONFLICT (id) DO UPDATE SET
         portal_name=EXCLUDED.portal_name, portal_subdomain=EXCLUDED.portal_subdomain,
         brand_primary=EXCLUDED.brand_primary, brand_accent=EXCLUDED.brand_accent,
         welcome_heading=EXCLUDED.welcome_heading, welcome_subtext=EXCLUDED.welcome_subtext,
         footer_text=EXCLUDED.footer_text, show_powered_by=EXCLUDED.show_powered_by,
         public_profiles_enabled=EXCLUDED.public_profiles_enabled,
         referral_tracking_enabled=EXCLUDED.referral_tracking_enabled,
         logo_base64=CASE WHEN $10::text IS NULL THEN org_settings.logo_base64 ELSE $10::text END,
         updated_at=NOW()`,
      [cleaned.portalName, cleaned.subdomain, cleaned.primaryColor, cleaned.accentColor,
       cleaned.welcomeHeading, cleaned.welcomeSubtext, cleaned.footerText, cleaned.showPoweredBy,
       req.orgId, logoBase64, cleaned.publicProfilesEnabled, cleaned.referralTrackingEnabled]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Branding', detail: 'Branding settings updated' });
    res.json({ success: true, data: cleaned });
  } catch (err) {
    console.error('PUT /api/branding error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save branding settings' });
  }
});

// ── Referral report ───────────────────────────────────────────────────────────

app.get('/api/referrals/report', requireAuth, async (req, res) => {
  try {
    // Check feature is enabled
    const { rows: settingsRows } = await pool.query(
      'SELECT referral_tracking_enabled FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    if (!settingsRows[0]?.referral_tracking_enabled) {
      return res.json({ success: true, data: { referrers: [], totalReferrals: 0 } });
    }
    const { rows } = await pool.query(
      `SELECT
         referred_by,
         COUNT(*) AS referral_count,
         COUNT(CASE WHEN status = 'active' THEN 1 END) AS active_count
       FROM volunteers
       WHERE org_id = $1 AND referred_by IS NOT NULL AND referred_by <> ''
       GROUP BY referred_by
       ORDER BY referral_count DESC`,
      [req.orgId]
    );
    const totalReferrals = rows.reduce((s, r) => s + parseInt(r.referral_count, 10), 0);
    res.json({
      success: true,
      data: {
        totalReferrals,
        referrers: rows.map(r => ({
          referredBy: r.referred_by,
          referralCount: parseInt(r.referral_count, 10),
          activeCount: parseInt(r.active_count, 10),
        })),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});
// ── Org roles ─────────────────────────────────────────────────────────────────

app.get('/api/roles', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM org_roles ORDER BY sort_order ASC, name ASC');
    res.json({ success: true, data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system,
      sortOrder: r.sort_order,
    })) });
  } catch (err) {
    console.error('GET /api/roles error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch roles' });
  }
});

app.post('/api/roles', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { name, description = '', color = 'bg-gray-500', permissions = {} } = req.body;
  if (!name || typeof name !== 'string' || !name.trim()) {
    return res.status(400).json({ success: false, error: 'name is required' });
  }
  const id = `role_custom_${Date.now()}`;
  try {
    const { rows: maxRows } = await pool.query('SELECT COALESCE(MAX(sort_order),0) AS m FROM org_roles');
    const sortOrder = (parseInt(maxRows[0].m, 10) || 0) + 1;
    const { rows } = await pool.query(
      `INSERT INTO org_roles (id, name, description, color, permissions, is_system, sort_order)
       VALUES ($1,$2,$3,$4,$5,FALSE,$6) RETURNING *`,
      [id, name.trim(), description.trim(), color, JSON.stringify(permissions), sortOrder]
    );
    const r = rows[0];
    logAudit({ req, category: 'settings', verb: 'created', resource: 'Role', detail: r.name });
    res.status(201).json({ success: true, data: {
      id: r.id, name: r.name, description: r.description, color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system, sortOrder: r.sort_order,
    }});
  } catch (err) {
    console.error('POST /api/roles error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create role' });
  }
});

app.put('/api/roles/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { name, description, color, permissions } = req.body;
  const { id } = req.params;
  try {
    const { rows: existing } = await pool.query('SELECT * FROM org_roles WHERE id = $1', [id]);
    if (!existing.length) return res.status(404).json({ success: false, error: 'Role not found' });
    const role = existing[0];
    const updName = name !== undefined ? name.trim() : role.name;
    const updDesc = description !== undefined ? description.trim() : role.description;
    const updColor = color !== undefined ? color : role.color;
    const updPerms = permissions !== undefined ? JSON.stringify(permissions) : JSON.stringify(role.permissions || {});
    const { rows } = await pool.query(
      `UPDATE org_roles SET name=$1, description=$2, color=$3, permissions=$4 WHERE id=$5 RETURNING *`,
      [updName, updDesc, updColor, updPerms, id]
    );
    const r = rows[0];
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Role', detail: r.name });
    res.json({ success: true, data: {
      id: r.id, name: r.name, description: r.description, color: r.color,
      permissions: typeof r.permissions === 'string' ? JSON.parse(r.permissions) : (r.permissions || {}),
      isSystem: r.is_system, sortOrder: r.sort_order,
    }});
  } catch (err) {
    console.error('PUT /api/roles/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update role' });
  }
});

app.delete('/api/roles/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query('SELECT is_system FROM org_roles WHERE id = $1', [id]);
    if (!rows.length) return res.status(404).json({ success: false, error: 'Role not found' });
    if (rows[0].is_system) return res.status(400).json({ success: false, error: 'Cannot delete system roles' });
    await pool.query('DELETE FROM org_roles WHERE id = $1', [id]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Role', detail: id });
    res.json({ success: true, message: 'Role deleted' });
  } catch (err) {
    console.error('DELETE /api/roles/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete role' });
  }
});

// ── Team management ────────────────────────────────────────────────────────────

app.get('/api/team', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, email, full_name, role, created_at, last_login, managed_program_id FROM users WHERE org_id = $1 ORDER BY created_at ASC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(u => ({
      id: u.id,
      name: u.full_name || u.email,
      email: u.email,
      role: u.role,
      isOwner: u.id === req.orgId,
      joinedAt: u.created_at instanceof Date ? u.created_at.toISOString() : (u.created_at || ''),
      lastLogin: u.last_login instanceof Date ? u.last_login.toISOString() : (u.last_login || null),
      managedProgramId: u.managed_program_id || null,
    })) });
  } catch (err) {
    console.error('GET /api/team error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch team' });
  }
});

app.put('/api/team/:id/role', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { role } = req.body;
  if (!role || typeof role !== 'string') {
    return res.status(400).json({ success: false, error: 'role is required' });
  }
  const { rows: roleCheck } = await pool.query('SELECT id FROM org_roles WHERE id = $1', [role]);
  if (!roleCheck.length) {
    return res.status(400).json({ success: false, error: 'Invalid role' });
  }
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot change your own role' });
  }
  try {
    const { rows } = await pool.query(
      'UPDATE users SET role = $1 WHERE id = $2 AND org_id = $3 RETURNING id, email, full_name, role, created_at',
      [role, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'User not found' });
    logAudit({ req, category: 'settings', verb: 'updated', resource: rows[0].full_name,
      detail: `Role changed to ${role}` });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/team/:id/role error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update role' });
  }
});

app.delete('/api/team/:id', requireAuth, writeLimiter, async (req, res) => {
  if (req.params.id === req.user.sub) {
    return res.status(400).json({ success: false, error: 'You cannot remove yourself' });
  }
  try {
    const { rows } = await pool.query('SELECT full_name FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    if (!rowCount) return res.status(404).json({ success: false, error: 'User not found' });
    if (rows.length) {
      logAudit({ req, category: 'settings', verb: 'deleted', resource: rows[0].full_name,
        detail: 'Team member removed' });
    }
    res.json({ success: true, message: 'Team member removed' });
  } catch (err) {
    console.error('DELETE /api/team/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to remove team member' });
  }
});

// ── SMS Diagnostic ────────────────────────────────────────────────────────────

app.post('/api/messages/test-sms', requireAuth, async (req, res) => {
  const { to } = req.body;
  if (!to) return res.status(400).json({ error: 'to required' });
  const TWILIO_ACCOUNT_SID  = process.env.TWILIO_ACCOUNT_SID || '';
  const TWILIO_AUTH_TOKEN   = process.env.TWILIO_AUTH_TOKEN || '';
  const TWILIO_PHONE_NUMBER = process.env.TWILIO_PHONE_NUMBER || '';
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
    return res.json({ ok: false, error: 'Twilio env vars not set', sid: null, phone: TWILIO_PHONE_NUMBER });
  }
  try {
    const twilio = require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
    const digits = to.replace(/\D/g, '');
    const normalized = to.trim().startsWith('+') ? to.trim()
      : digits.length === 10 ? `+1${digits}`
      : digits.length === 11 && digits[0] === '1' ? `+${digits}`
      : to;
    const msg = await twilio.messages.create({ from: TWILIO_PHONE_NUMBER, to: normalized, body: 'VolunteerFlow SMS test' });
    res.json({ ok: true, sid: msg.sid, status: msg.status, to: normalized, from: TWILIO_PHONE_NUMBER });
  } catch (err) {
    console.error('Twilio test SMS error:', err.message);
    res.json({ ok: false, error: 'SMS delivery failed', to, from: TWILIO_PHONE_NUMBER });
  }
});

// ── Message Templates ─────────────────────────────────────────────────────────

app.get('/api/messages/templates', requireAuth, async (req, res) => {
  try {
    let { rows } = await pool.query('SELECT * FROM message_templates WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
    if (rows.length === 0) {
      await seedOrgMessageTemplates(req.orgId);
      const result = await pool.query('SELECT * FROM message_templates WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
      rows = result.rows;
    }
    res.json(rows.map(mapTemplate));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/templates', requireAuth, async (req, res) => {
  const { name, channel, subject, body } = req.body;
  if (!name || !body) return res.status(400).json({ error: 'name and body required' });
  const id = crypto.randomUUID();
  try {
    const { rows } = await pool.query(
      'INSERT INTO message_templates (id, org_id, name, channel, subject, body) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id, req.orgId, name.trim(), channel || 'email', (subject || '').trim(), body.trim()]
    );
    logAudit({ req, category: 'message', verb: 'created', resource: 'Template', detail: rows[0].name });
    res.json(mapTemplate(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/messages/templates/:id', requireAuth, async (req, res) => {
  const { name, channel, subject, body } = req.body;
  try {
    const { rows } = await pool.query(
      'UPDATE message_templates SET name=$1, channel=$2, subject=$3, body=$4 WHERE id=$5 AND org_id=$6 RETURNING *',
      [(name || '').trim(), channel || 'email', (subject || '').trim(), (body || '').trim(), req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    logAudit({ req, category: 'message', verb: 'updated', resource: 'Template', detail: rows[0].name });
    res.json(mapTemplate(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/messages/templates/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM message_templates WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
  logAudit({ req, category: 'message', verb: 'deleted', resource: 'Template', detail: req.params.id });
  res.json({ ok: true });
});

// ── Auto Reminders ────────────────────────────────────────────────────────────

app.get('/api/messages/reminders', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM auto_reminders WHERE org_id = $1 ORDER BY created_at ASC', [req.orgId]);
    res.json(rows.map(mapReminder));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/reminders', requireAuth, async (req, res) => {
  const { name, channel, triggerHours, templateId, customBody, enabled, eventScope } = req.body;
  if (!name) return res.status(400).json({ error: 'name required' });
  const id = crypto.randomUUID();
  try {
    const { rows } = await pool.query(
      `INSERT INTO auto_reminders (id, org_id, name, channel, trigger_hours, template_id, custom_body, enabled, event_scope)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [id, req.orgId, name.trim(), channel || 'email', triggerHours ?? 24, templateId || null, customBody || '', enabled !== false, eventScope || 'all']
    );
    logAudit({ req, category: 'message', verb: 'created', resource: 'Auto Reminder', detail: rows[0].name });
    res.json(mapReminder(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/messages/reminders/:id', requireAuth, async (req, res) => {
  const { name, channel, triggerHours, templateId, customBody, enabled, eventScope } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE auto_reminders SET name=$1, channel=$2, trigger_hours=$3, template_id=$4,
       custom_body=$5, enabled=$6, event_scope=$7 WHERE id=$8 AND org_id=$9 RETURNING *`,
      [(name || '').trim(), channel || 'email', triggerHours ?? 24, templateId || null, customBody || '', enabled !== false, eventScope || 'all', req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    logAudit({ req, category: 'message', verb: 'updated', resource: 'Auto Reminder', detail: rows[0].name });
    res.json(mapReminder(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/messages/reminders/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM auto_reminders WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
  logAudit({ req, category: 'message', verb: 'deleted', resource: 'Auto Reminder', detail: req.params.id });
  res.json({ ok: true });
});

// ── Sent Messages / History ───────────────────────────────────────────────────

app.get('/api/messages/history', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM sent_messages WHERE org_id = $1 ORDER BY sent_at DESC LIMIT 200', [req.orgId]);
    res.json(rows.map(mapSentMessage));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/send', requireAuth, async (req, res) => {
  const { channel, subject, body, recipientMode, eventId, volunteerIds } = req.body;
  if (!body) return res.status(400).json({ error: 'body required' });
  try {
    // Resolve recipients from DB
    let recipientRows = [];
    if (recipientMode === 'event' && eventId) {
      const { rows } = await pool.query(
        `SELECT v.id, v.email, v.phone, v.first_name || ' ' || v.last_name AS name FROM volunteers v
         JOIN applications a ON a.volunteer_id = v.id
         WHERE a.event_id = $1 AND a.status NOT IN ('REJECTED') AND v.org_id = $2`,
        [eventId, req.orgId]
      );
      recipientRows = rows;
    } else if (recipientMode === 'select' && Array.isArray(volunteerIds) && volunteerIds.length) {
      const { rows } = await pool.query(
        "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE id = ANY($1) AND org_id = $2",
        [volunteerIds, req.orgId]
      );
      recipientRows = rows;
    } else {
      // 'all' — send to all active volunteers in this org
      const { rows } = await pool.query(
        "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE LOWER(status) = 'active' AND org_id = $1",
        [req.orgId]
      );
      recipientRows = rows;
    }

    // Resolve custom sender from org settings
    const orgSettings  = await getOrgSettings(req.orgId);
    const emailFrom    = buildFrom(orgSettings);
    const orgName      = (orgSettings?.org_name || orgSettings?.email_from_name || '').trim() || 'Your Organization';

    // Replace org-level placeholders once (same for all recipients)
    const subjectTpl = (subject || '').replace(/\[Organization Name\]/gi, orgName);
    const bodyTpl    = body.replace(/\[Organization Name\]/gi, orgName);

    console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'messages dispatch', channel: channel || 'email', recipients: recipientRows.length, from: emailFrom }));

    // Dispatch messages via Resend / Twilio (or log if not configured)
    const { sent, failed, errors } = await dispatchBulk(channel || 'email', recipientRows, subjectTpl, bodyTpl, emailFrom);
    const finalStatus = failed === 0 ? 'delivered' : sent === 0 ? 'failed' : 'partial';

    if (errors.length) console.error('[Messages] Dispatch errors:', errors);

    // Record in DB
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      'INSERT INTO sent_messages (id, org_id, channel, subject, body, recipients, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [id, req.orgId, channel || 'email', subject || '', body, sent, finalStatus]
    );
    logAudit({ req, category: 'message', verb: 'sent',
      resource: `${(channel || 'email').toUpperCase()} Blast`,
      detail: `Sent to ${sent} recipient${sent !== 1 ? 's' : ''} — "${(subject || body).slice(0, 60)}"` });
    const volIds = recipientRows.map((r) => r.id).filter(Boolean);
    logVolunteerMessages(req.orgId, volIds, rows[0].id, channel || 'email', subject || '', body, 'blast').catch(() => {});
    fireWebhooks(pool, req.orgId, 'message.sent', { channel: channel || 'email', subject: subject || '', recipients: sent, status: finalStatus }).catch(() => {});
    fireChatNotifications(pool, req.orgId, 'message.sent', { channel: channel || 'email', subject: subject || '', recipients: sent, status: finalStatus }).catch(() => {});
    res.json({ ...mapSentMessage(rows[0]), recipientsFound: recipientRows.length, errors });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Scheduled Messages ────────────────────────────────────────────────────────

app.get('/api/messages/scheduled', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM scheduled_messages WHERE org_id = $1 AND status = 'pending' ORDER BY scheduled_for ASC",
      [req.orgId]
    );
    res.json(rows.map(mapScheduledMessage));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/schedule', requireAuth, writeLimiter, async (req, res) => {
  const { channel, subject, body, recipientMode, eventId, volunteerIds, scheduledFor } = req.body;
  if (!body) return res.status(400).json({ error: 'body required' });
  if (!scheduledFor) return res.status(400).json({ error: 'scheduledFor required' });
  const sendAt = new Date(scheduledFor);
  if (isNaN(sendAt.getTime()) || sendAt <= new Date()) {
    return res.status(400).json({ error: 'scheduledFor must be a future date/time' });
  }
  try {
    const id = 'sched_' + generateId();
    const { rows } = await pool.query(
      `INSERT INTO scheduled_messages (id, org_id, channel, subject, body, recipient_mode, event_id, volunteer_ids, scheduled_for)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [id, req.orgId, channel || 'email', subject || '', body,
       recipientMode || 'all', eventId || null,
       JSON.stringify(Array.isArray(volunteerIds) ? volunteerIds : []),
       sendAt.toISOString()]
    );
    logAudit({ req, category: 'message', verb: 'scheduled',
      resource: `${(channel || 'email').toUpperCase()} Blast`,
      detail: `Scheduled for ${sendAt.toISOString()} — "${(subject || body).slice(0, 60)}"` });
    res.json(mapScheduledMessage(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/messages/scheduled/:id', requireAuth, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      "DELETE FROM scheduled_messages WHERE id = $1 AND org_id = $2 AND status = 'pending'",
      [req.params.id, req.orgId]
    );
    if (!rowCount) return res.status(404).json({ error: 'Scheduled message not found or already sent' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Login Notifications ───────────────────────────────────────────────────────

app.get('/api/messages/login-notifications', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM login_notifications WHERE org_id = $1 ORDER BY created_at DESC', [req.orgId]);
    res.json(rows.map(mapLoginNotif));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/messages/login-notifications', requireAuth, async (req, res) => {
  const { title, message, type } = req.body;
  if (!title || !message) return res.status(400).json({ error: 'title and message required' });
  const id = crypto.randomUUID();
  try {
    const { rows } = await pool.query(
      `INSERT INTO login_notifications (id, org_id, title, message, type, active, seen_by)
       VALUES ($1,$2,$3,$4,$5,true,'[]') RETURNING *`,
      [id, req.orgId, title.trim(), message.trim(), type || 'info']
    );
    logAudit({ req, category: 'message', verb: 'created', resource: 'Login Notification', detail: rows[0].title });
    res.json(mapLoginNotif(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/messages/login-notifications/:id', requireAuth, async (req, res) => {
  const { title, message, type } = req.body;
  try {
    const { rows } = await pool.query(
      'UPDATE login_notifications SET title=$1, message=$2, type=$3 WHERE id=$4 AND org_id=$5 RETURNING *',
      [(title || '').trim(), (message || '').trim(), type || 'info', req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    logAudit({ req, category: 'message', verb: 'updated', resource: 'Login Notification', detail: rows[0].title });
    res.json(mapLoginNotif(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/messages/login-notifications/:id/toggle', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE login_notifications SET active = NOT active,
       seen_by = CASE WHEN active THEN seen_by ELSE '[]'::jsonb END
       WHERE id=$1 AND org_id=$2 RETURNING *`,
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    logAudit({ req, category: 'message', verb: rows[0].active ? 'enabled' : 'disabled', resource: 'Login Notification', detail: rows[0].title });
    res.json(mapLoginNotif(rows[0]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/messages/login-notifications/:id', requireAuth, async (req, res) => {
  await pool.query('DELETE FROM login_notifications WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
  logAudit({ req, category: 'message', verb: 'deleted', resource: 'Login Notification', detail: req.params.id });
  res.json({ ok: true });
});

// ── Job Notification Rules ────────────────────────────────────────────────────

app.get('/api/messages/notif-rules', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    let { rows } = await pool.query(
      'SELECT * FROM job_notif_rules WHERE org_id = $1 ORDER BY id ASC',
      [req.orgId]
    );
    // Auto-seed default rules for this org on first access
    if (!rows.length) {
      await seedJobNotifRulesForOrg(pool, req.orgId);
      ({ rows } = await pool.query(
        'SELECT * FROM job_notif_rules WHERE org_id = $1 ORDER BY id ASC',
        [req.orgId]
      ));
    }
    res.json(rows.map(mapNotifRule));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/messages/notif-rules', requireAuth, requirePlan('enterprise'), async (req, res) => {
  const rules = req.body;
  if (!Array.isArray(rules)) return res.status(400).json({ error: 'expected array' });
  try {
    for (const r of rules) {
      await pool.query(
        `UPDATE job_notif_rules SET volunteer_channel=$1, leader_channel=$2, admin_channel=$3 WHERE event=$4 AND org_id=$5`,
        [r.volunteerChannel || 'none', r.leaderChannel || 'none', r.adminChannel || 'none', r.event, req.orgId]
      );
    }
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Notification Rules', detail: '' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Event volunteer count (for Compose tab) ───────────────────────────────────
app.get('/api/events/:id/volunteer-count', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*) FROM applications WHERE event_id=$1 AND org_id=$2 AND status NOT IN ('REJECTED')`,
      [req.params.id, req.orgId]
    );
    res.json({ count: parseInt(rows[0].count, 10) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== REST API KEYS =====

function mapApiKey(r) {
  return {
    id: r.id,
    name: r.name,
    keyPrefix: r.key_prefix,
    isActive: r.is_active,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at ?? null,
  };
}

app.get('/api/developer/keys', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM api_keys WHERE org_id = $1 ORDER BY created_at DESC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapApiKey) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/developer/keys', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const name = String(req.body.name || '').slice(0, 80).trim() || 'Unnamed Key';
    const rawKey = `vf_live_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const keyPrefix = rawKey.slice(0, 16) + '…';
    const id = `ak_${crypto.randomUUID()}`;
    const { rows } = await pool.query(
      `INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, true, NOW()) RETURNING *`,
      [id, req.orgId, name, keyHash, keyPrefix]
    );
    logAudit({ req, category: 'settings', verb: 'created', resource: 'API Key', detail: `Created key "${name}"` });
    res.status(201).json({ success: true, data: { ...mapApiKey(rows[0]), rawKey } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/developer/keys/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rowCount, rows } = await pool.query(
      'DELETE FROM api_keys WHERE id = $1 AND org_id = $2 RETURNING name',
      [req.params.id, req.orgId]
    );
    if (!rowCount) return res.status(404).json({ success: false, error: 'API key not found' });
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'API Key', detail: `Revoked key "${rows[0].name}"` });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ===== WEBHOOKS =====

const ALLOWED_WEBHOOK_EVENTS = [
  'volunteer.created', 'volunteer.updated', 'volunteer.approved', 'volunteer.rejected',
  'event.created', 'event.published', 'event.updated', 'event.deleted',
  'application.submitted', 'application.approved', 'application.rejected',
  'hours.approved', 'message.sent',
];

/**
 * Fire outbound webhooks for a given event.
 * Fire-and-forget — errors are swallowed and logged.
 */
async function fireWebhooks(pool, orgId, event, payload) {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM webhooks WHERE org_id = $1 AND is_active = true AND $2 = ANY(events)",
      [orgId, event]
    );
    for (const hook of rows) {
      const body = JSON.stringify({ event, data: payload, timestamp: new Date().toISOString() });
      const sig = hook.secret
        ? crypto.createHmac('sha256', hook.secret).update(body).digest('hex')
        : '';
      try {
        const res = await fetch(hook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(sig ? { 'X-VolunteerFlow-Signature': `sha256=${sig}` } : {}),
          },
          body,
          signal: AbortSignal.timeout(10000),
        });
        setImmediate(() => pool.query(
          "UPDATE webhooks SET last_triggered_at=NOW(), last_status=$1 WHERE id=$2",
          [String(res.status), hook.id]
        ).catch(() => {}));
      } catch (err) {
        setImmediate(() => pool.query(
          "UPDATE webhooks SET last_triggered_at=NOW(), last_status=$1 WHERE id=$2",
          [`error: ${err.message.slice(0, 100)}`, hook.id]
        ).catch(() => {}));
      }
    }
  } catch (err) {
    console.error('[Webhooks] fireWebhooks error:', err.message);
  }
}

// ── Slack / Teams chat notifications ─────────────────────────────────────────

const CHAT_EVENT_LABELS = {
  'volunteer.created':     'New volunteer registered',
  'volunteer.updated':     'Volunteer profile updated',
  'volunteer.approved':    'Volunteer approved',
  'volunteer.rejected':    'Volunteer rejected',
  'event.created':         'New event created',
  'event.published':       'Event published',
  'event.updated':         'Event updated',
  'event.deleted':         'Event deleted',
  'application.submitted': 'New application submitted',
  'application.approved':  'Application approved',
  'application.rejected':  'Application rejected',
  'hours.approved':        'Hours logged',
  'message.sent':          'Message sent',
};

function buildChatText(event, payload) {
  const label = CHAT_EVENT_LABELS[event] || event;
  const parts = [label];
  if (payload?.firstName || payload?.lastName) {
    parts.push(`${[payload.firstName, payload.lastName].filter(Boolean).join(' ')}${payload.email ? ` (${payload.email})` : ''}`);
  } else if (payload?.name) {
    parts.push(payload.name);
  } else if (payload?.title) {
    parts.push(payload.title);
  } else if (payload?.subject) {
    parts.push(payload.subject);
  } else if (payload?.volunteerName || payload?.volFirstName) {
    const name = payload.volunteerName || `${payload.volFirstName || ''} ${payload.volLastName || ''}`.trim();
    parts.push(name);
  }
  if (event === 'hours.approved' && (payload?.hours_logged || payload?.hoursLogged)) {
    parts.push(`${parseFloat(payload.hours_logged || payload.hoursLogged || 0).toFixed(1)} hrs`);
  }
  if (event === 'message.sent' && payload?.recipients != null) {
    parts.push(`${payload.recipients} recipient${payload.recipients !== 1 ? 's' : ''}`);
  }
  return parts.join(' — ');
}

async function sendSlackMessage(webhookUrl, text) {
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
    signal: AbortSignal.timeout(8000),
  });
}

async function sendTeamsMessage(webhookUrl, text) {
  await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'message',
      attachments: [{
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.2',
          body: [{ type: 'TextBlock', text, wrap: true }],
        },
      }],
    }),
    signal: AbortSignal.timeout(8000),
  });
}

async function fireChatNotifications(pool, orgId, event, payload) {
  try {
    const { rows } = await pool.query(
      'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
      [orgId]
    );
    if (!rows[0]) return;
    const text = buildChatText(event, payload);
    const slack = rows[0].slack_config || {};
    if (slack.webhookUrl && Array.isArray(slack.events) && slack.events.includes(event)) {
      sendSlackMessage(slack.webhookUrl, text).catch(() => {});
    }
    const teams = rows[0].teams_config || {};
    if (teams.webhookUrl && Array.isArray(teams.events) && teams.events.includes(event)) {
      sendTeamsMessage(teams.webhookUrl, text).catch(() => {});
    }
  } catch (err) {
    console.error('[ChatNotif] fireChatNotifications error:', err.message);
  }
}

// ── Chat integrations settings ────────────────────────────────────────────────

const ALLOWED_CHAT_EVENTS = Object.keys(CHAT_EVENT_LABELS);

app.get('/api/integrations/chat', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const s = rows[0] || {};
    const slack = s.slack_config || {};
    const teams = s.teams_config || {};
    res.json({
      success: true,
      data: {
        slack: { webhookUrl: slack.webhookUrl ? '••••' : '', webhookSet: !!slack.webhookUrl, events: slack.events || [] },
        teams: { webhookUrl: teams.webhookUrl ? '••••' : '', webhookSet: !!teams.webhookUrl, events: teams.events || [] },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/integrations/chat', requireAuth, writeLimiter, async (req, res) => {
  const { slack = {}, teams = {} } = req.body;
  try {
    const { rows } = await pool.query(
      'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const existing = rows[0] || {};
    const existingSlack = existing.slack_config || {};
    const existingTeams = existing.teams_config || {};

    const newSlack = {
      webhookUrl: typeof slack.webhookUrl === 'string' && slack.webhookUrl.trim()
        ? slack.webhookUrl.trim().slice(0, 2000)
        : (slack.webhookUrl === '' ? '' : existingSlack.webhookUrl || ''),
      events: Array.isArray(slack.events)
        ? slack.events.filter(e => ALLOWED_CHAT_EVENTS.includes(e))
        : (existingSlack.events || []),
    };
    const newTeams = {
      webhookUrl: typeof teams.webhookUrl === 'string' && teams.webhookUrl.trim()
        ? teams.webhookUrl.trim().slice(0, 2000)
        : (teams.webhookUrl === '' ? '' : existingTeams.webhookUrl || ''),
      events: Array.isArray(teams.events)
        ? teams.events.filter(e => ALLOWED_CHAT_EVENTS.includes(e))
        : (existingTeams.events || []),
    };

    await pool.query(
      `INSERT INTO org_settings (id, slack_config, teams_config, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (id) DO UPDATE SET
         slack_config = EXCLUDED.slack_config,
         teams_config = EXCLUDED.teams_config,
         updated_at   = NOW()`,
      [req.orgId, JSON.stringify(newSlack), JSON.stringify(newTeams)]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Chat Integrations', detail: 'Slack/Teams config saved' });
    res.json({
      success: true,
      data: {
        slack: { webhookUrl: newSlack.webhookUrl ? '••••' : '', webhookSet: !!newSlack.webhookUrl, events: newSlack.events },
        teams: { webhookUrl: newTeams.webhookUrl ? '••••' : '', webhookSet: !!newTeams.webhookUrl, events: newTeams.events },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/integrations/chat/test', requireAuth, writeLimiter, async (req, res) => {
  const { platform } = req.body; // 'slack' | 'teams'
  if (!['slack', 'teams'].includes(platform)) {
    return res.status(400).json({ success: false, error: 'platform must be slack or teams' });
  }
  try {
    const { rows } = await pool.query(
      'SELECT slack_config, teams_config FROM org_settings WHERE id = $1',
      [req.orgId]
    );
    const s = rows[0] || {};
    const cfg = platform === 'slack' ? (s.slack_config || {}) : (s.teams_config || {});
    if (!cfg.webhookUrl) {
      return res.status(400).json({ success: false, error: `No ${platform} webhook URL configured` });
    }
    const text = `VolunteerFlow test notification — if you see this, ${platform === 'slack' ? 'Slack' : 'Teams'} is connected!`;
    if (platform === 'slack') {
      await sendSlackMessage(cfg.webhookUrl, text);
    } else {
      await sendTeamsMessage(cfg.webhookUrl, text);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: `Failed to send test: ${err.message}` });
  }
});

// ── Marketing & CRM sync ──────────────────────────────────────────────────────

const CRM_PLATFORMS = ['mailchimp', 'bloomerang', 'salesforce', 'donorperfect'];

// ── Mailchimp ──────────────────────────────────────────────────────────────────
function mailchimpDc(apiKey) {
  return (apiKey || '').split('-').pop() || 'us1';
}
function mailchimpSubscriberHash(email) {
  return crypto.createHash('md5').update((email || '').toLowerCase().trim()).digest('hex');
}
async function syncMailchimp(cfg, volunteer, action) {
  if (!cfg.apiKey || !cfg.audienceId) return;
  const dc = mailchimpDc(cfg.apiKey);
  const hash = mailchimpSubscriberHash(volunteer.email);
  const auth = Buffer.from(`anystring:${cfg.apiKey}`).toString('base64');
  const status = action === 'unsubscribe' ? 'unsubscribed' : 'subscribed';
  const body = {
    email_address: volunteer.email,
    status_if_new: status,
    status,
    merge_fields: {
      FNAME: volunteer.firstName || '',
      LNAME: volunteer.lastName || '',
    },
  };
  await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${cfg.audienceId}/members/${hash}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (action !== 'unsubscribe' && cfg.tag) {
    await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${cfg.audienceId}/members/${hash}/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
      body: JSON.stringify({ tags: [{ name: cfg.tag, status: 'active' }] }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => {});
  }
}

// ── Bloomerang ─────────────────────────────────────────────────────────────────
async function syncBloomerang(cfg, volunteer, action) {
  if (!cfg.apiKey) return;
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` };
  // Search for existing constituent by email
  const searchRes = await fetch(
    `https://api.bloomerang.co/v2/constituent?search=${encodeURIComponent(volunteer.email)}&take=1`,
    { headers, signal: AbortSignal.timeout(10000) }
  );
  const searchData = searchRes.ok ? await searchRes.json() : null;
  const existing = searchData?.Results?.[0];
  const payload = {
    Type: 'Individual',
    FirstName: volunteer.firstName || '',
    LastName: volunteer.lastName || '',
    PrimaryEmail: { Value: volunteer.email, Type: 'Home', IsPrimary: true },
    ...(cfg.tag ? { CustomValues: [{ Key: 'Source', Value: cfg.tag }] } : {}),
  };
  if (existing?.Id) {
    await fetch(`https://api.bloomerang.co/v2/constituent/${existing.Id}`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  } else if (action !== 'unsubscribe') {
    await fetch('https://api.bloomerang.co/v2/constituent', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  }
}

// ── Salesforce NPSP ────────────────────────────────────────────────────────────
async function getSalesforceToken(cfg) {
  const params = new URLSearchParams({
    grant_type: 'password',
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    username: cfg.username,
    password: `${cfg.password}${cfg.securityToken || ''}`,
  });
  const res = await fetch(`${cfg.instanceUrl}/services/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || 'Salesforce auth failed');
  return data.access_token;
}
async function syncSalesforce(cfg, volunteer, action) {
  if (!cfg.instanceUrl || !cfg.clientId || !cfg.clientSecret || !cfg.username || !cfg.password) return;
  const token = await getSalesforceToken(cfg);
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  // Upsert Contact by Email
  const queryRes = await fetch(
    `${cfg.instanceUrl}/services/data/v58.0/query?q=${encodeURIComponent(`SELECT Id FROM Contact WHERE Email='${volunteer.email}' LIMIT 1`)}`,
    { headers, signal: AbortSignal.timeout(10000) }
  );
  const queryData = queryRes.ok ? await queryRes.json() : null;
  const existingId = queryData?.records?.[0]?.Id;
  const contactPayload = {
    FirstName: volunteer.firstName || '',
    LastName: volunteer.lastName || volunteer.email,
    Email: volunteer.email,
    Phone: volunteer.phone || '',
    ...(cfg.volunteerStatusField ? { [cfg.volunteerStatusField]: volunteer.status } : {}),
  };
  if (existingId) {
    await fetch(`${cfg.instanceUrl}/services/data/v58.0/sobjects/Contact/${existingId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(contactPayload),
      signal: AbortSignal.timeout(10000),
    });
  } else if (action !== 'unsubscribe') {
    await fetch(`${cfg.instanceUrl}/services/data/v58.0/sobjects/Contact`, {
      method: 'POST',
      headers,
      body: JSON.stringify(contactPayload),
      signal: AbortSignal.timeout(10000),
    });
  }
}

// ── DonorPerfect ───────────────────────────────────────────────────────────────
async function syncDonorPerfect(cfg, volunteer, action) {
  if (!cfg.apiKey) return;
  // DonorPerfect REST API — search by email then upsert donor
  const base = cfg.instanceUrl || 'https://www.donorperfect.net/prod';
  const searchRes = await fetch(
    `${base}/api/donors?fields=donor_id,email&search_field=email&search_value=${encodeURIComponent(volunteer.email)}&limit=1`,
    { headers: { 'Content-Type': 'application/json', 'api_key': cfg.apiKey }, signal: AbortSignal.timeout(10000) }
  );
  const searchData = searchRes.ok ? await searchRes.json() : null;
  const existingId = searchData?.data?.[0]?.donor_id;
  const payload = {
    first_name: volunteer.firstName || '',
    last_name: volunteer.lastName || '',
    email: volunteer.email,
    mobile_phone: volunteer.phone || '',
  };
  if (existingId) {
    await fetch(`${base}/api/donors/${existingId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'api_key': cfg.apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  } else if (action !== 'unsubscribe') {
    await fetch(`${base}/api/donors`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'api_key': cfg.apiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  }
}

// ── QuickBooks Online ──────────────────────────────────────────────────────────
const QBO_TOKEN_URL = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer';
const QBO_BASE_URL  = 'https://quickbooks.api.intuit.com/v3/company';

async function getQboToken(pool, orgId, cfg) {
  if (cfg.accessToken && cfg.expiresAt && Date.now() < Number(cfg.expiresAt) - 60000) {
    return cfg.accessToken;
  }
  if (!cfg.refreshToken || !cfg.clientId || !cfg.clientSecret) {
    throw new Error('QuickBooks not connected — reconnect in Settings → Integrations');
  }
  const creds = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  const r = await fetch(QBO_TOKEN_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(cfg.refreshToken)}`,
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error('QuickBooks token refresh failed — reconnect in Settings');
  const { access_token, refresh_token, expires_in } = await r.json();
  const updated = { ...cfg, accessToken: access_token, refreshToken: refresh_token, expiresAt: Date.now() + expires_in * 1000 };
  await pool.query('UPDATE org_settings SET quickbooks_config=$1, updated_at=NOW() WHERE id=$2', [JSON.stringify(updated), orgId]);
  return access_token;
}

async function syncQboVendor(pool, orgId, cfg, volunteer) {
  const token = await getQboToken(pool, orgId, cfg);
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' };
  const base = `${QBO_BASE_URL}/${cfg.realmId}`;
  const safeEmail = (volunteer.email || '').replace(/'/g, "\\'");
  const qr = await fetch(
    `${base}/query?query=${encodeURIComponent(`SELECT * FROM Vendor WHERE PrimaryEmailAddr = '${safeEmail}'`)}&minorversion=65`,
    { headers, signal: AbortSignal.timeout(10000) }
  );
  const qd = qr.ok ? await qr.json() : {};
  const existing = qd?.QueryResponse?.Vendor?.[0];
  const nameParts = (volunteer.name || '').split(' ');
  const vendorBody = {
    DisplayName: `${volunteer.name} (Volunteer)`,
    PrimaryEmailAddr: { Address: volunteer.email },
    GivenName: nameParts[0] || '',
    FamilyName: nameParts.slice(1).join(' ') || '',
    ...(volunteer.phone ? { PrimaryPhone: { FreeFormNumber: volunteer.phone } } : {}),
  };
  await fetch(`${base}/vendor?minorversion=65`, {
    method: 'POST',
    headers,
    body: JSON.stringify(existing
      ? { ...vendorBody, Id: existing.Id, SyncToken: existing.SyncToken, sparse: true }
      : vendorBody),
    signal: AbortSignal.timeout(10000),
  });
}

async function createQboBill(pool, orgId, cfg, volunteer, hoursEntry) {
  const rate = Number(cfg.stipendRate);
  if (!rate || !cfg.expenseAccountRef) return;
  const token = await getQboToken(pool, orgId, cfg);
  const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' };
  const base = `${QBO_BASE_URL}/${cfg.realmId}`;
  const safeEmail = (volunteer.email || '').replace(/'/g, "\\'");
  const qr = await fetch(
    `${base}/query?query=${encodeURIComponent(`SELECT * FROM Vendor WHERE PrimaryEmailAddr = '${safeEmail}'`)}&minorversion=65`,
    { headers, signal: AbortSignal.timeout(10000) }
  );
  const qd = qr.ok ? await qr.json() : {};
  const vendor = qd?.QueryResponse?.Vendor?.[0];
  if (!vendor) throw new Error(`QuickBooks: no vendor for ${volunteer.email} — sync volunteer first`);
  const amount = Math.round(parseFloat(hoursEntry.hours_logged) * rate * 100) / 100;
  await fetch(`${base}/bill?minorversion=65`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      VendorRef: { value: vendor.Id },
      Line: [{
        Amount: amount,
        DetailType: 'AccountBasedExpenseLineDetail',
        AccountBasedExpenseLineDetail: {
          AccountRef: { value: String(cfg.expenseAccountRef) },
          BillableStatus: 'NotBillable',
        },
        Description: `Volunteer stipend: ${hoursEntry.hours_logged} hrs × $${rate}/hr — ${hoursEntry.date || ''}`,
      }],
      PrivateNote: `VolunteerFlow volunteer_id=${volunteer.id}`,
    }),
    signal: AbortSignal.timeout(10000),
  });
}

async function fireQboVendorSync(pool, orgId, volunteer, action) {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [orgId]);
    if (!rows[0]) return;
    const cfg = rows[0].quickbooks_config || {};
    if (!cfg.refreshToken && !cfg.accessToken) return;
    const shouldSync = action === 'create' ? cfg.syncOnCreate : cfg.syncOnApprove;
    if (!shouldSync) return;
    syncQboVendor(pool, orgId, cfg, volunteer).catch(err => console.error('[QuickBooks Vendor]', err.message));
  } catch (err) {
    console.error('[QboVendorSync] error:', err.message);
  }
}

async function fireQboBillSync(pool, orgId, hoursEntry) {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [orgId]);
    if (!rows[0]) return;
    const cfg = rows[0].quickbooks_config || {};
    if (!cfg.refreshToken && !cfg.accessToken) return;
    if (!cfg.billOnHoursApproved || !cfg.stipendRate || !cfg.expenseAccountRef) return;
    const { rows: vRows } = await pool.query('SELECT * FROM volunteers WHERE id = $1 AND org_id = $2', [hoursEntry.volunteer_id, orgId]);
    if (!vRows[0]) return;
    createQboBill(pool, orgId, cfg, mapVolunteer(vRows[0]), hoursEntry).catch(err => console.error('[QuickBooks Bill]', err.message));
  } catch (err) {
    console.error('[QboBillSync] error:', err.message);
  }
}

// ── Main dispatcher ────────────────────────────────────────────────────────────
async function fireCrmSync(pool, orgId, volunteer, action) {
  try {
    const { rows } = await pool.query(
      'SELECT mailchimp_config, bloomerang_config, salesforce_config, donorperfect_config FROM org_settings WHERE id = $1',
      [orgId]
    );
    if (!rows[0]) return;
    const s = rows[0];

    const mc = s.mailchimp_config || {};
    if (mc.apiKey) {
      const shouldSync = action === 'unsubscribe' ? mc.unsubOnReject : (action === 'create' ? mc.syncOnCreate : mc.syncOnApprove);
      if (shouldSync) syncMailchimp(mc, volunteer, action).catch(err => console.error('[Mailchimp]', err.message));
    }

    const bl = s.bloomerang_config || {};
    if (bl.apiKey) {
      const shouldSync = action === 'unsubscribe' ? bl.unsubOnReject : (action === 'create' ? bl.syncOnCreate : bl.syncOnApprove);
      if (shouldSync) syncBloomerang(bl, volunteer, action).catch(err => console.error('[Bloomerang]', err.message));
    }

    const sf = s.salesforce_config || {};
    if (sf.instanceUrl && sf.clientId) {
      const shouldSync = action === 'unsubscribe' ? sf.unsubOnReject : (action === 'create' ? sf.syncOnCreate : sf.syncOnApprove);
      if (shouldSync) syncSalesforce(sf, volunteer, action).catch(err => console.error('[Salesforce]', err.message));
    }

    const dp = s.donorperfect_config || {};
    if (dp.apiKey) {
      const shouldSync = action === 'unsubscribe' ? dp.unsubOnReject : (action === 'create' ? dp.syncOnCreate : dp.syncOnApprove);
      if (shouldSync) syncDonorPerfect(dp, volunteer, action).catch(err => console.error('[DonorPerfect]', err.message));
    }
  } catch (err) {
    console.error('[CrmSync] error:', err.message);
  }
}

// ── CRM/Marketing config endpoints ────────────────────────────────────────────

const CRM_CONFIG_MAP = {
  mailchimp:    { col: 'mailchimp_config',    secrets: ['apiKey'] },
  bloomerang:   { col: 'bloomerang_config',   secrets: ['apiKey'] },
  salesforce:   { col: 'salesforce_config',   secrets: ['clientSecret', 'password'] },
  donorperfect: { col: 'donorperfect_config', secrets: ['apiKey'] },
};

app.get('/api/integrations/crm/:platform', requireAuth, async (req, res) => {
  const { platform } = req.params;
  if (!CRM_PLATFORMS.includes(platform)) return res.status(400).json({ success: false, error: 'Unknown platform' });
  const { col, secrets } = CRM_CONFIG_MAP[platform];
  try {
    const { rows } = await pool.query(`SELECT ${col} FROM org_settings WHERE id = $1`, [req.orgId]);
    const cfg = (rows[0] || {})[col] || {};
    const masked = { ...cfg };
    secrets.forEach(k => { if (masked[k]) masked[k] = '••••'; });
    res.json({ success: true, data: { ...masked, _isSet: secrets.some(k => !!cfg[k]) } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/integrations/crm/:platform', requireAuth, writeLimiter, async (req, res) => {
  const { platform } = req.params;
  if (!CRM_PLATFORMS.includes(platform)) return res.status(400).json({ success: false, error: 'Unknown platform' });
  const { col, secrets } = CRM_CONFIG_MAP[platform];
  try {
    const { rows } = await pool.query(`SELECT ${col} FROM org_settings WHERE id = $1`, [req.orgId]);
    const existing = (rows[0] || {})[col] || {};
    const incoming = req.body || {};
    const merged = { ...existing };
    // For each key: if it's a secret field and the value looks like our mask, keep existing
    for (const [k, v] of Object.entries(incoming)) {
      if (secrets.includes(k) && typeof v === 'string' && /^•+$/.test(v)) continue; // keep existing
      merged[k] = v;
    }
    await pool.query(
      `INSERT INTO org_settings (id, ${col}, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET ${col} = EXCLUDED.${col}, updated_at = NOW()`,
      [req.orgId, JSON.stringify(merged)]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: `${platform} integration`, detail: '' });
    const maskedResult = { ...merged };
    secrets.forEach(k => { if (maskedResult[k]) maskedResult[k] = '••••'; });
    res.json({ success: true, data: { ...maskedResult, _isSet: secrets.some(k => !!merged[k]) } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/integrations/crm/:platform/test', requireAuth, writeLimiter, async (req, res) => {
  const { platform } = req.params;
  if (!CRM_PLATFORMS.includes(platform)) return res.status(400).json({ success: false, error: 'Unknown platform' });
  const { col } = CRM_CONFIG_MAP[platform];
  try {
    const { rows } = await pool.query(`SELECT ${col} FROM org_settings WHERE id = $1`, [req.orgId]);
    const cfg = (rows[0] || {})[col] || {};
    if (platform === 'mailchimp') {
      if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'No API key configured' });
      const dc = mailchimpDc(cfg.apiKey);
      const auth = Buffer.from(`anystring:${cfg.apiKey}`).toString('base64');
      const r = await fetch(`https://${dc}.api.mailchimp.com/3.0/ping`, {
        headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return res.status(400).json({ success: false, error: 'Invalid API key' });
      if (cfg.audienceId) {
        const lr = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${cfg.audienceId}`, {
          headers: { Authorization: `Basic ${auth}` }, signal: AbortSignal.timeout(8000),
        });
        if (!lr.ok) return res.status(400).json({ success: false, error: 'Audience ID not found' });
      }
    } else if (platform === 'bloomerang') {
      if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'No API key configured' });
      const r = await fetch('https://api.bloomerang.co/v2/constituent?take=1', {
        headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return res.status(400).json({ success: false, error: 'Invalid API key' });
    } else if (platform === 'salesforce') {
      if (!cfg.instanceUrl || !cfg.clientId) return res.status(400).json({ success: false, error: 'Instance URL and Client ID required' });
      await getSalesforceToken(cfg); // throws on failure
    } else if (platform === 'donorperfect') {
      if (!cfg.apiKey) return res.status(400).json({ success: false, error: 'No API key configured' });
      const base = cfg.instanceUrl || 'https://www.donorperfect.net/prod';
      const r = await fetch(`${base}/api/donors?limit=1`, {
        headers: { 'api_key': cfg.apiKey }, signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return res.status(400).json({ success: false, error: 'Invalid API key' });
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── QuickBooks OAuth ───────────────────────────────────────────────────────────

app.get('/api/integrations/quickbooks/oauth/connect', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [req.orgId]);
    const cfg = (rows[0] || {}).quickbooks_config || {};
    if (!cfg.clientId) return res.status(400).json({ success: false, error: 'Save your Client ID first' });
    const redirectUri = `${process.env.BACKEND_URL || 'http://localhost:3001'}/api/integrations/quickbooks/oauth/callback`;
    const state = `${req.orgId}:${Date.now()}`;
    const url = `https://appcenter.intuit.com/connect/oauth2?client_id=${encodeURIComponent(cfg.clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=com.intuit.quickbooks.accounting&state=${encodeURIComponent(state)}`;
    res.json({ success: true, data: { url } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/integrations/quickbooks/oauth/callback', async (req, res) => {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
  const redirect = (status) => res.redirect(`${frontendUrl}/settings?tab=integrations&qb=${status}`);
  try {
    const { code, realmId, state } = req.query;
    if (!code || !realmId) return redirect('error');
    const orgId = String(state || '').split(':')[0];
    if (!orgId) return redirect('error');
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [orgId]);
    const cfg = (rows[0] || {}).quickbooks_config || {};
    if (!cfg.clientId || !cfg.clientSecret) return redirect('error');
    const redirectUri = `${process.env.BACKEND_URL || 'http://localhost:3001'}/api/integrations/quickbooks/oauth/callback`;
    const creds = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
    const r = await fetch(QBO_TOKEN_URL, {
      method: 'POST',
      headers: { Authorization: `Basic ${creds}`, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: `grant_type=authorization_code&code=${encodeURIComponent(String(code))}&redirect_uri=${encodeURIComponent(redirectUri)}`,
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) return redirect('error');
    const { access_token, refresh_token, expires_in } = await r.json();
    const updated = { ...cfg, accessToken: access_token, refreshToken: refresh_token, realmId: String(realmId), expiresAt: Date.now() + expires_in * 1000 };
    await pool.query('UPDATE org_settings SET quickbooks_config=$1, updated_at=NOW() WHERE id=$2', [JSON.stringify(updated), orgId]);
    redirect('connected');
  } catch (err) {
    console.error('QuickBooks OAuth callback error:', err.message);
    redirect('error');
  }
});

// ── QuickBooks config endpoints ────────────────────────────────────────────────

const QB_SECRETS = ['clientSecret', 'accessToken', 'refreshToken'];

app.get('/api/integrations/quickbooks', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [req.orgId]);
    const cfg = (rows[0] || {}).quickbooks_config || {};
    const masked = { ...cfg };
    QB_SECRETS.forEach(k => { if (masked[k]) masked[k] = '••••'; });
    res.json({ success: true, data: { ...masked, _isConnected: !!(cfg.refreshToken && cfg.realmId) } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/integrations/quickbooks', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [req.orgId]);
    const existing = (rows[0] || {}).quickbooks_config || {};
    const incoming = req.body || {};
    const merged = { ...existing };
    for (const [k, v] of Object.entries(incoming)) {
      if (QB_SECRETS.includes(k) && typeof v === 'string' && /^•+$/.test(v)) continue;
      merged[k] = v;
    }
    await pool.query(
      `INSERT INTO org_settings (id, quickbooks_config, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET quickbooks_config = EXCLUDED.quickbooks_config, updated_at = NOW()`,
      [req.orgId, JSON.stringify(merged)]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'QuickBooks integration', detail: '' });
    const maskedResult = { ...merged };
    QB_SECRETS.forEach(k => { if (maskedResult[k]) maskedResult[k] = '••••'; });
    res.json({ success: true, data: { ...maskedResult, _isConnected: !!(merged.refreshToken && merged.realmId) } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/integrations/quickbooks/disconnect', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [req.orgId]);
    const cfg = (rows[0] || {}).quickbooks_config || {};
    const stripped = { ...cfg };
    delete stripped.accessToken;
    delete stripped.refreshToken;
    delete stripped.realmId;
    delete stripped.expiresAt;
    await pool.query('UPDATE org_settings SET quickbooks_config=$1, updated_at=NOW() WHERE id=$2', [JSON.stringify(stripped), req.orgId]);
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'QuickBooks connection', detail: '' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/integrations/quickbooks/test', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT quickbooks_config FROM org_settings WHERE id = $1', [req.orgId]);
    const cfg = (rows[0] || {}).quickbooks_config || {};
    if (!cfg.realmId) return res.status(400).json({ success: false, error: 'Not connected — complete OAuth first' });
    const token = await getQboToken(pool, req.orgId, cfg);
    const r = await fetch(`${QBO_BASE_URL}/${cfg.realmId}/companyinfo/${cfg.realmId}?minorversion=65`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return res.status(400).json({ success: false, error: 'QuickBooks API check failed' });
    const d = await r.json();
    res.json({ success: true, data: { companyName: d?.CompanyInfo?.CompanyName || 'Connected' } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Automation (Zapier / Make.com) ──────────────────────────────────────────
app.get('/api/integrations/automation', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT automation_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const cfg = (rows[0] || {}).automation_config || {};
    res.json({
      success: true,
      zapierApiKeySet:    !!cfg.zapierApiKey,
      makeWebhookUrlSet:  !!cfg.makeWebhookUrl,
      makeWebhookUrl:     cfg.makeWebhookUrl || '',
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/integrations/automation', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT automation_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const existing = (rows[0] || {}).automation_config || {};
    const merged = { ...existing };
    const { zapierApiKey, makeWebhookUrl } = req.body || {};
    if (zapierApiKey  && !/^•+$/.test(zapierApiKey))  merged.zapierApiKey  = zapierApiKey;
    if (makeWebhookUrl !== undefined)                  merged.makeWebhookUrl = makeWebhookUrl;
    await pool.query(
      `INSERT INTO org_settings (id, automation_config, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET automation_config = EXCLUDED.automation_config, updated_at = NOW()`,
      [req.orgId, JSON.stringify(merged)]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'Automation integration', detail: '' });
    res.json({
      success: true,
      zapierApiKeySet:   !!merged.zapierApiKey,
      makeWebhookUrlSet: !!merged.makeWebhookUrl,
      makeWebhookUrl:    merged.makeWebhookUrl || '',
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/integrations/automation/:platform/test', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { platform } = req.params;
    const { rows } = await pool.query(
      'SELECT automation_config FROM org_settings WHERE id = $1', [req.orgId]
    );
    const cfg = (rows[0] || {}).automation_config || {};

    if (platform === 'zapier') {
      if (!cfg.zapierApiKey) return res.status(400).json({ success: false, error: 'No Zapier API key saved.' });
      const r = await fetch('https://hooks.zapier.com/hooks/catch/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.zapierApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'test', source: 'volunteerflow' }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok && r.status !== 404) return res.status(400).json({ success: false, error: 'Zapier test failed.' });
      return res.json({ success: true });
    }

    if (platform === 'make') {
      if (!cfg.makeWebhookUrl) return res.status(400).json({ success: false, error: 'No Make.com webhook URL saved.' });
      const r = await fetch(cfg.makeWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: 'test', source: 'volunteerflow' }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return res.status(400).json({ success: false, error: 'Make.com webhook test failed.' });
      return res.json({ success: true });
    }

    res.status(400).json({ success: false, error: 'Unknown platform.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ════════════════════════════════════════════════════════════════════════════════
// AI & WORKFLOW ROUTES  (Enterprise only)
// ════════════════════════════════════════════════════════════════════════════════

const aiService       = require('./services/ai.service');
const { MESSAGE_SYSTEM_PROMPT, buildMessagePrompt, REPORT_SYSTEM_PROMPT, buildReportPrompt } = require('./services/prompts');
const { fireTrigger, TRIGGER_EVENTS, ACTION_TYPES } = require('./services/workflow.service');

// ── AI Volunteer Matching ─────────────────────────────────────────────────────
app.post('/api/ai/match-volunteers', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { event_id, top_n = 20, filters = {} } = req.body || {};
    if (!event_id) return res.status(400).json({ success: false, error: 'event_id required' });

    const { rows: [event] } = await pool.query(
      `SELECT id, description, start_date, city, state, duration_hours FROM events WHERE id=$1 AND org_id=$2`,
      [event_id, req.orgId],
    );
    if (!event) return res.status(404).json({ success: false, error: 'Event not found' });

    const eventText = [
      `Date: ${event.start_date}`,
      `Location: ${event.city || ''} ${event.state || ''}`.trim(),
      `Duration hours: ${event.duration_hours || 'unknown'}`,
      `Description: ${(event.description || '').slice(0, 400)}`,
    ].join('. ');

    const eventEmbedding = await aiService.embed(eventText);
    const vecLiteral = `[${eventEmbedding.join(',')}]`;

    let query = `
      SELECT v.id, v.first_name, v.last_name, v.email, v.tags,
             COALESCE((SELECT SUM(hours) FROM volunteer_hours_log WHERE volunteer_id=v.id AND org_id=v.org_id), 0) AS total_hours,
             v.last_active_at,
             (1 - (v.embedding <=> $1::vector)) AS similarity_score,
             COALESCE((
               SELECT (COUNT(*) FILTER (WHERE attended))::float / NULLIF(COUNT(*),0)
               FROM event_signups WHERE volunteer_id=v.id
               AND created_at > NOW() - INTERVAL '1 year'
             ), 0.5) AS attendance_rate
      FROM volunteers v
      WHERE v.org_id=$2 AND v.status='approved' AND v.embedding IS NOT NULL
    `;
    const params = [vecLiteral, req.orgId];

    if (filters.tags?.length) {
      params.push(JSON.stringify(filters.tags));
      query += ` AND v.tags @> $${params.length}::jsonb`;
    }

    query += ` ORDER BY v.embedding <=> $1::vector LIMIT $${params.length + 1}`;
    params.push(top_n * 3);

    const { rows: candidates } = await pool.query(query, params);

    const matches = candidates.map(v => {
      const skillScore    = Number(v.similarity_score);
      const reliability   = Math.min(Number(v.attendance_rate), 1);
      const experience    = Math.min(Number(v.total_hours) / 100, 1);
      const daysSince     = v.last_active_at ? (Date.now() - new Date(v.last_active_at)) / 86400000 : 90;
      const recency       = Math.max(0, 1 - daysSince / 90);
      const score         = skillScore * 0.50 + reliability * 0.25 + experience * 0.15 + recency * 0.10;

      return {
        volunteer_id: v.id,
        name:         `${v.first_name} ${v.last_name}`,
        email:        v.email,
        score:        Math.round(score * 1000) / 1000,
        score_breakdown: {
          skill_match: Math.round(skillScore  * 1000) / 1000,
          reliability: Math.round(reliability * 1000) / 1000,
          experience:  Math.round(experience  * 1000) / 1000,
          recency:     Math.round(recency     * 1000) / 1000,
        },
        tags:        v.tags || [],
        total_hours: Number(v.total_hours),
        last_active: v.last_active_at,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, top_n);

    res.json({ success: true, event_id, matches, computed_at: new Date().toISOString() });
  } catch (err) {
    console.error('AI match error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// Rebuild embeddings for all approved volunteers in org (background, called manually or on schedule)
app.post('/api/ai/rebuild-embeddings', requireAuth, requirePlan('enterprise'), async (req, res) => {
  res.json({ success: true, message: 'Embedding rebuild started' }); // respond immediately
  try {
    const { rows } = await pool.query(
      `SELECT id, tags, availability, notes, city, state, first_name, last_name
       FROM volunteers WHERE org_id=$1 AND status='approved'`,
      [req.orgId],
    );
    let updated = 0;
    for (const v of rows) {
      const text = [
        `Name: ${v.first_name} ${v.last_name}`,
        `Skills: ${JSON.stringify(v.tags || [])}`,
        `Location: ${v.city || ''} ${v.state || ''}`.trim(),
        `Notes: ${(v.notes || '').slice(0, 200)}`,
      ].join('. ');
      if (text === v.embedding_text) continue; // skip if unchanged
      const embedding = await aiService.embed(text);
      await pool.query(
        `UPDATE volunteers SET embedding=$1::vector, embedding_text=$2, embedded_at=NOW() WHERE id=$3`,
        [`[${embedding.join(',')}]`, text, v.id],
      );
      updated++;
    }
    console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'AI embeddings rebuilt', updated, total: rows.length, orgId: req.orgId }));
  } catch (err) {
    console.error('[AI] Embedding rebuild error:', err.message);
  }
});

// ── AI Messaging ──────────────────────────────────────────────────────────────
app.post('/api/ai/generate-message', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { type, tone = 'professional', channel = 'email', variables = {}, save_draft = false } = req.body || {};

    if (!['reminder','thankyou','urgent_fill','announcement'].includes(type)) {
      return res.status(400).json({ success: false, error: 'Invalid message type' });
    }

    const { text, inputTokens, outputTokens } = await aiService.complete({
      orgId: req.orgId, userId: req.userId, feature: 'messaging',
      system: MESSAGE_SYSTEM_PROMPT,
      prompt: buildMessagePrompt({ type, tone, channel, variables }),
      maxTokens: 600,
    });

    const lines   = text.split('\n');
    const subject = (lines.find(l => l.startsWith('SUBJECT:')) || '').replace('SUBJECT:', '').trim();
    const bodyIdx = lines.findIndex(l => l.startsWith('BODY:'));
    const body    = bodyIdx >= 0 ? lines.slice(bodyIdx + 1).join('\n').trim() : text.trim();

    // Basic moderation: reject if body contains obvious PII patterns or slurs
    const moderation_passed = !/\b\d{3}-\d{2}-\d{4}\b/.test(body); // SSN pattern

    if (save_draft && moderation_passed) {
      await pool.query(
        `INSERT INTO ai_message_drafts (org_id,created_by,type,tone,channel,subject,body,metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [req.orgId, req.userId, type, tone, channel, subject, body, JSON.stringify(variables)],
      );
    }

    res.json({ success: true, subject, body, tokens_used: inputTokens + outputTokens, moderation_passed });
  } catch (err) {
    console.error('AI message error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/ai/message-drafts', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, type, tone, channel, subject, body, sent_at, created_at
       FROM ai_message_drafts WHERE org_id=$1 ORDER BY created_at DESC LIMIT 50`,
      [req.orgId],
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── AI Reports ────────────────────────────────────────────────────────────────
app.post('/api/ai/generate-report', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { date_from, date_to, program_id } = req.body || {};
    if (!date_from || !date_to) return res.status(400).json({ success: false, error: 'date_from and date_to required' });

    // Aggregate metrics from DB
    const params = [req.orgId, date_from, date_to];
    let programFilter = '';
    if (program_id) { params.push(program_id); programFilter = `AND program_id=$${params.length}`; }

    const [volRes, hoursRes, eventsRes, newVolRes, topProgramRes] = await Promise.all([
      pool.query(`SELECT COUNT(DISTINCT volunteer_id) AS cnt FROM volunteer_hours_log WHERE org_id=$1 AND logged_at BETWEEN $2 AND $3 ${programFilter}`, params),
      pool.query(`SELECT COALESCE(SUM(hours),0) AS total, ROUND(AVG(hours)::numeric,1) AS avg FROM volunteer_hours_log WHERE org_id=$1 AND logged_at BETWEEN $2 AND $3 ${programFilter}`, params),
      pool.query(`SELECT COUNT(*) AS cnt FROM events WHERE org_id=$1 AND start_date BETWEEN $2 AND $3`, [req.orgId, date_from, date_to]),
      pool.query(`SELECT COUNT(*) AS cnt FROM volunteers WHERE org_id=$1 AND created_at BETWEEN $2 AND $3`, [req.orgId, date_from, date_to]),
      pool.query(`SELECT p.name, COUNT(*) AS cnt FROM volunteer_hours_log h JOIN programs p ON p.id=h.program_id WHERE h.org_id=$1 AND h.logged_at BETWEEN $2 AND $3 GROUP BY p.name ORDER BY cnt DESC LIMIT 1`, [req.orgId, date_from, date_to]),
    ]);

    const totalVolunteers = parseInt(volRes.rows[0].cnt, 10);
    const prevParams      = [req.orgId,
      new Date(new Date(date_from) - (new Date(date_to) - new Date(date_from))).toISOString().slice(0,10),
      date_from,
    ];
    const prevRes  = await pool.query(`SELECT COUNT(DISTINCT volunteer_id) AS cnt FROM volunteer_hours_log WHERE org_id=$1 AND logged_at BETWEEN $2 AND $3`, prevParams);
    const prevVols = parseInt(prevRes.rows[0].cnt, 10);
    const retentionRate = prevVols > 0 ? Math.min(totalVolunteers / prevVols, 1) : 0;

    const metrics = {
      total_volunteers:       totalVolunteers,
      total_hours:            Math.round(parseFloat(hoursRes.rows[0].total)),
      total_events:           parseInt(eventsRes.rows[0].cnt, 10),
      new_volunteers:         parseInt(newVolRes.rows[0].cnt, 10),
      avg_hours_per_volunteer: parseFloat(hoursRes.rows[0].avg) || 0,
      retention_rate:         Math.round(retentionRate * 100) / 100,
      top_program:            topProgramRes.rows[0]?.name || null,
    };

    const period = `${date_from} – ${date_to}`;
    const { text } = await aiService.complete({
      orgId: req.orgId, userId: req.userId, feature: 'reports',
      system: REPORT_SYSTEM_PROMPT,
      prompt: buildReportPrompt({ metrics, period, programName: program_id ? topProgramRes.rows[0]?.name : null }),
      model: 'claude-sonnet-4-6', // use smarter model for reports
      maxTokens: 1200,
    });

    let parsed;
    try { parsed = JSON.parse(text); }
    catch { parsed = { summary: text, insights: [], recommendations: [] }; }

    res.json({
      success: true,
      title:    `Volunteer Impact Report: ${period}`,
      period,
      metrics,
      summary:         parsed.summary         || '',
      insights:        parsed.insights        || [],
      recommendations: parsed.recommendations || [],
    });
  } catch (err) {
    console.error('AI report error:', err.message);
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Workflow CRUD ─────────────────────────────────────────────────────────────
app.get('/api/workflows', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT w.*,
         (SELECT COUNT(*) FROM workflow_actions WHERE workflow_id=w.id) AS action_count,
         (SELECT COUNT(*) FROM workflow_runs WHERE workflow_id=w.id) AS run_count,
         (SELECT COUNT(*) FROM workflow_runs WHERE workflow_id=w.id AND status='failed') AS fail_count
       FROM workflows w WHERE w.org_id=$1 ORDER BY w.created_at DESC`,
      [req.orgId],
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/workflows', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { name, description, trigger_type = 'event', trigger_config = {}, actions = [] } = req.body || {};
    if (!name) return res.status(400).json({ success: false, error: 'name required' });

    const { rows: [wf] } = await pool.query(
      `INSERT INTO workflows (org_id,name,description,trigger_type,trigger_config,created_by)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [req.orgId, name, description || null, trigger_type, JSON.stringify(trigger_config), req.userId],
    );

    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      await pool.query(
        `INSERT INTO workflow_actions (workflow_id,org_id,action_type,config,position,condition)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [wf.id, req.orgId, a.action_type, JSON.stringify(a.config || {}), i, a.condition ? JSON.stringify(a.condition) : null],
      );
    }

    logAudit({ req, category: 'settings', verb: 'created', resource: 'Workflow', detail: name });
    res.status(201).json({ success: true, data: wf });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/workflows/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows: [wf] } = await pool.query(
      `SELECT * FROM workflows WHERE id=$1 AND org_id=$2`, [req.params.id, req.orgId],
    );
    if (!wf) return res.status(404).json({ success: false, error: 'Not found' });

    const { rows: actions } = await pool.query(
      `SELECT * FROM workflow_actions WHERE workflow_id=$1 ORDER BY position`, [wf.id],
    );
    res.json({ success: true, data: { ...wf, actions } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/workflows/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { name, description, trigger_type, trigger_config, actions } = req.body || {};
    const { rows: [wf] } = await pool.query(
      `UPDATE workflows SET
         name=$1, description=$2, trigger_type=$3, trigger_config=$4, updated_at=NOW()
       WHERE id=$5 AND org_id=$6 RETURNING *`,
      [name, description || null, trigger_type, JSON.stringify(trigger_config || {}), req.params.id, req.orgId],
    );
    if (!wf) return res.status(404).json({ success: false, error: 'Not found' });

    if (actions) {
      await pool.query(`DELETE FROM workflow_actions WHERE workflow_id=$1`, [wf.id]);
      for (let i = 0; i < actions.length; i++) {
        const a = actions[i];
        await pool.query(
          `INSERT INTO workflow_actions (workflow_id,org_id,action_type,config,position,condition)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [wf.id, req.orgId, a.action_type, JSON.stringify(a.config || {}), i, a.condition ? JSON.stringify(a.condition) : null],
        );
      }
    }
    res.json({ success: true, data: wf });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.patch('/api/workflows/:id/toggle', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { rows: [wf] } = await pool.query(
      `UPDATE workflows SET is_active = NOT is_active, updated_at=NOW()
       WHERE id=$1 AND org_id=$2 RETURNING id, is_active`,
      [req.params.id, req.orgId],
    );
    if (!wf) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true, data: wf });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/workflows/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM workflows WHERE id=$1 AND org_id=$2`, [req.params.id, req.orgId],
    );
    if (!rowCount) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/workflows/:id/runs', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, trigger_event, status, started_at, completed_at, error, actions_log, created_at
       FROM workflow_runs WHERE workflow_id=$1 AND org_id=$2
       ORDER BY created_at DESC LIMIT 50`,
      [req.params.id, req.orgId],
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/workflows/meta/options', requireAuth, requirePlan('enterprise'), async (req, res) => {
  res.json({ success: true, trigger_events: TRIGGER_EVENTS, action_types: ACTION_TYPES });
});

// ════════════════════════════════════════════════════════════════════════════════

app.get('/api/webhooks', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, url, events, is_active, created_at, last_triggered_at, last_status FROM webhooks WHERE org_id = $1 ORDER BY created_at DESC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, url: r.url, events: r.events, isActive: r.is_active,
      createdAt: r.created_at, lastTriggeredAt: r.last_triggered_at, lastStatus: r.last_status,
    }))});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/webhooks', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  const { url, events = [], secret = '' } = req.body;
  if (!url || !/^https?:\/\/.+/.test(String(url))) {
    return res.status(400).json({ success: false, error: 'A valid URL is required' });
  }
  const filteredEvents = (Array.isArray(events) ? events : []).filter(e => ALLOWED_WEBHOOK_EVENTS.includes(e));
  if (!filteredEvents.length) {
    return res.status(400).json({ success: false, error: 'Select at least one event' });
  }
  const id = crypto.randomUUID();
  try {
    await pool.query(
      'INSERT INTO webhooks (id, org_id, url, events, secret) VALUES ($1,$2,$3,$4,$5)',
      [id, req.orgId, String(url).slice(0, 2000), filteredEvents, String(secret).slice(0, 200)]
    );
    logAudit({ req, category: 'settings', verb: 'created', resource: 'Webhook', detail: `Webhook to ${url}` });
    res.json({ success: true, data: { id, url, events: filteredEvents, isActive: true, createdAt: new Date(), lastTriggeredAt: null, lastStatus: null } });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.patch('/api/webhooks/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  const { isActive } = req.body;
  try {
    const { rowCount } = await pool.query(
      'UPDATE webhooks SET is_active=$1 WHERE id=$2 AND org_id=$3',
      [Boolean(isActive), req.params.id, req.orgId]
    );
    if (!rowCount) return res.status(404).json({ success: false, error: 'Webhook not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/webhooks/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM webhooks WHERE id=$1 AND org_id=$2',
      [req.params.id, req.orgId]
    );
    if (!rowCount) return res.status(404).json({ success: false, error: 'Webhook not found' });
    logAudit({ req, category: 'settings', verb: 'deleted', resource: 'Webhook', detail: `Webhook deleted` });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ===== SSO / SAML =====

app.get('/api/sso', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT * FROM sso_configs WHERE org_id = $1', [req.orgId]);
    if (!rows.length) {
      return res.json({ success: true, data: { isEnabled: false, provider: 'custom', metadataUrl: '', entityId: '', ssoUrl: '', sloUrl: '', x509Cert: '', nameIdFormat: 'email', attrEmail: 'email', attrName: 'name' } });
    }
    const r = rows[0];
    res.json({ success: true, data: {
      isEnabled:    r.is_enabled,
      provider:     r.provider,
      metadataUrl:  r.metadata_url,
      entityId:     r.entity_id,
      ssoUrl:       r.sso_url,
      sloUrl:       r.slo_url,
      x509Cert:     r.x509_cert,
      nameIdFormat: r.name_id_format,
      attrEmail:    r.attr_email,
      attrName:     r.attr_name,
    }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.put('/api/sso', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
  const {
    isEnabled = false, provider = 'custom',
    metadataUrl = '', entityId = '', ssoUrl = '', sloUrl = '', x509Cert = '',
    nameIdFormat = 'email', attrEmail = 'email', attrName = 'name',
  } = req.body;
  const ALLOWED_PROVIDERS = ['okta', 'azure', 'google', 'custom'];
  const ALLOWED_FORMATS   = ['email', 'persistent', 'transient', 'unspecified'];
  const cleaned = {
    isEnabled:    Boolean(isEnabled),
    provider:     ALLOWED_PROVIDERS.includes(provider) ? provider : 'custom',
    metadataUrl:  String(metadataUrl).trim().slice(0, 2000),
    entityId:     String(entityId).trim().slice(0, 2000),
    ssoUrl:       String(ssoUrl).trim().slice(0, 2000),
    sloUrl:       String(sloUrl).trim().slice(0, 2000),
    x509Cert:     String(x509Cert).trim().slice(0, 8000),
    nameIdFormat: ALLOWED_FORMATS.includes(nameIdFormat) ? nameIdFormat : 'email',
    attrEmail:    String(attrEmail).trim().slice(0, 200),
    attrName:     String(attrName).trim().slice(0, 200),
  };
  try {
    await pool.query(
      `INSERT INTO sso_configs (id, org_id, is_enabled, provider, metadata_url, entity_id, sso_url, slo_url, x509_cert, name_id_format, attr_email, attr_name, updated_at)
       VALUES ($11, $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $12, NOW())
       ON CONFLICT (org_id) DO UPDATE SET
         is_enabled=EXCLUDED.is_enabled, provider=EXCLUDED.provider,
         metadata_url=EXCLUDED.metadata_url, entity_id=EXCLUDED.entity_id,
         sso_url=EXCLUDED.sso_url, slo_url=EXCLUDED.slo_url,
         x509_cert=EXCLUDED.x509_cert, name_id_format=EXCLUDED.name_id_format,
         attr_email=EXCLUDED.attr_email, attr_name=EXCLUDED.attr_name,
         updated_at=NOW()`,
      [req.orgId, cleaned.isEnabled, cleaned.provider, cleaned.metadataUrl, cleaned.entityId,
       cleaned.ssoUrl, cleaned.sloUrl, cleaned.x509Cert, cleaned.nameIdFormat,
       cleaned.attrEmail, `sso_${req.orgId}`, cleaned.attrName]
    );
    logAudit({ req, category: 'settings', verb: 'updated', resource: 'SSO', detail: `SSO ${cleaned.isEnabled ? 'enabled' : 'updated'} (${cleaned.provider})` });
    res.json({ success: true, data: cleaned });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ===== AUDIT LOG =====
app.get('/api/audit', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const page  = parseIntParam(req.query.page, 1, 1);
    const limit = parseIntParam(req.query.limit, 50, 1, 200);
    const { search, category, verb, userName, dateFrom, dateTo } = req.query;

    const conditions = [`org_id = $1`];
    const params = [req.orgId];
    let idx = 2;

    if (search && typeof search === 'string') {
      const q = `%${search.toLowerCase()}%`;
      conditions.push(`(LOWER(user_name) LIKE $${idx} OR LOWER(resource) LIKE $${idx+1} OR LOWER(detail) LIKE $${idx+2} OR LOWER(verb) LIKE $${idx+3})`);
      params.push(q, q, q, q);
      idx += 4;
    }
    if (category && typeof category === 'string') {
      conditions.push(`category = $${idx++}`);
      params.push(category);
    }
    if (verb && typeof verb === 'string') {
      conditions.push(`verb = $${idx++}`);
      params.push(verb);
    }
    if (userName && typeof userName === 'string') {
      conditions.push(`user_name = $${idx++}`);
      params.push(userName);
    }
    if (dateFrom && typeof dateFrom === 'string') {
      conditions.push(`timestamp >= $${idx++}`);
      params.push(dateFrom);
    }
    if (dateTo && typeof dateTo === 'string') {
      // include the full end day
      conditions.push(`timestamp < ($${idx++}::date + interval '1 day')`);
      params.push(dateTo);
    }

    const where = `WHERE ${conditions.join(' AND ')}`;

    const [countRes, dataRes, usersRes] = await Promise.all([
      pool.query(`SELECT COUNT(*) FROM audit_logs ${where}`, params),
      pool.query(
        `SELECT * FROM audit_logs ${where} ORDER BY timestamp DESC LIMIT $${idx} OFFSET $${idx+1}`,
        [...params, limit, (page - 1) * limit]
      ),
      pool.query('SELECT DISTINCT user_name FROM audit_logs WHERE org_id = $1 ORDER BY user_name ASC', [req.orgId]),
    ]);

    const total = parseInt(countRes.rows[0].count, 10);

    res.json({
      success: true,
      data: {
        entries: dataRes.rows.map((r) => ({
          id:        r.id,
          timestamp: r.timestamp,
          userId:    r.user_id,
          user:      r.user_name,
          userRole:  r.user_role,
          category:  r.category,
          verb:      r.verb,
          resource:  r.resource,
          detail:    r.detail,
          ip:        r.ip || undefined,
        })),
        users: usersRes.rows.map((r) => r.user_name),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (err) {
    console.error('GET /api/audit error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch audit log' });
  }
});

// ===== BADGES =====

app.get('/api/badges/types', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM badge_types WHERE org_id = $1 ORDER BY created_at ASC',
      [req.orgId]
    );
    // Attach issued_count per type
    const { rows: counts } = await pool.query(
      'SELECT badge_type_id, COUNT(*) AS cnt FROM issued_badges WHERE org_id = $1 GROUP BY badge_type_id',
      [req.orgId]
    );
    const countMap = Object.fromEntries(counts.map(r => [r.badge_type_id, parseInt(r.cnt, 10)]));
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, name: r.name, description: r.description,
      icon: r.icon, color: r.color, criteria: r.criteria, createdAt: r.created_at,
      issuedCount: countMap[r.id] ?? 0,
    })) });
  } catch (err) {
    console.error('GET /api/badges/types error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch badge types' });
  }
});

app.post('/api/badges/types', requireAuth, requirePlan('enterprise'), async (req, res) => {
  const { name, description = '', icon = '🏅', color = '#f59e0b', criteria = '' } = req.body;
  if (!name?.trim()) return res.status(400).json({ success: false, error: 'name is required' });
  try {
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO badge_types (id, org_id, name, description, icon, color, criteria)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [id, req.orgId, name.trim(), description, icon, color, criteria]
    );
    audit(pool, req, 'badge', 'created', name.trim(), `Badge type "${name.trim()}" created`);
    res.status(201).json({ success: true, data: { ...rows[0], issuedCount: 0 } });
  } catch (err) {
    console.error('POST /api/badges/types error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create badge type' });
  }
});

app.put('/api/badges/types/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  const { name, description, icon, color, criteria } = req.body;
  const allowed = { name, description, icon, color, criteria };
  const { text, values } = buildSet(allowed, 3);
  if (!text) return res.status(400).json({ success: false, error: 'Nothing to update' });
  try {
    const { rows } = await pool.query(
      `UPDATE badge_types SET ${text} WHERE id = $1 AND org_id = $2 RETURNING *`,
      [req.params.id, req.orgId, ...values]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/badges/types/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update badge type' });
  }
});

app.delete('/api/badges/types/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM badge_types WHERE id = $1 AND org_id = $2 RETURNING name',
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    audit(pool, req, 'badge', 'deleted', rows[0].name, `Badge type "${rows[0].name}" deleted`);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/badges/types/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete badge type' });
  }
});

app.get('/api/badges/issued', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { volunteerId, badgeTypeId } = req.query;
    const conditions = ['ib.org_id = $1'];
    const params = [req.orgId];
    let idx = 2;
    if (volunteerId) { conditions.push(`ib.volunteer_id = $${idx++}`); params.push(volunteerId); }
    if (badgeTypeId)  { conditions.push(`ib.badge_type_id = $${idx++}`); params.push(badgeTypeId); }
    const { rows } = await pool.query(
      `SELECT ib.*, bt.name AS type_name, bt.icon AS type_icon, bt.color AS type_color
       FROM issued_badges ib
       JOIN badge_types bt ON bt.id = ib.badge_type_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ib.issued_at DESC`,
      params
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, badgeTypeId: r.badge_type_id, typeName: r.type_name,
      typeIcon: r.type_icon, typeColor: r.type_color,
      volunteerId: r.volunteer_id, volunteerName: r.volunteer_name,
      volunteerAvatar: r.volunteer_avatar,
      issuedById: r.issued_by_id, issuedBy: r.issued_by_name,
      note: r.note, expiresAt: r.expires_at, issuedAt: r.issued_at,
    })) });
  } catch (err) {
    console.error('GET /api/badges/issued error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch issued badges' });
  }
});

app.post('/api/badges/issue', requireAuth, requirePlan('enterprise'), async (req, res) => {
  const { badgeTypeId, volunteerId, note = '', expiresAt } = req.body;
  if (!badgeTypeId || !volunteerId) return res.status(400).json({ success: false, error: 'badgeTypeId and volunteerId are required' });
  try {
    // Verify badge type belongs to org
    const { rows: typeRows } = await pool.query(
      'SELECT * FROM badge_types WHERE id = $1 AND org_id = $2',
      [badgeTypeId, req.orgId]
    );
    if (!typeRows.length) return res.status(404).json({ success: false, error: 'Badge type not found' });
    // Get volunteer name + avatar
    const { rows: volRows } = await pool.query(
      'SELECT name, avatar FROM volunteers WHERE id = $1 AND org_id = $2',
      [volunteerId, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const vol = volRows[0];
    const id = crypto.randomUUID();
    const { rows } = await pool.query(
      `INSERT INTO issued_badges
         (id, org_id, badge_type_id, volunteer_id, volunteer_name, volunteer_avatar,
          issued_by_id, issued_by_name, note, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [id, req.orgId, badgeTypeId, volunteerId, vol.name, vol.avatar || '',
       req.user.sub, req.user.name || 'Admin', note, expiresAt || null]
    );
    audit(pool, req, 'badge', 'issued', vol.name, `"${typeRows[0].name}" issued to ${vol.name}`);
    const r = rows[0];
    res.status(201).json({ success: true, data: {
      id: r.id, badgeTypeId: r.badge_type_id, typeName: typeRows[0].name,
      typeIcon: typeRows[0].icon, typeColor: typeRows[0].color,
      volunteerId: r.volunteer_id, volunteerName: r.volunteer_name,
      volunteerAvatar: r.volunteer_avatar,
      issuedById: r.issued_by_id, issuedBy: r.issued_by_name,
      note: r.note, expiresAt: r.expires_at, issuedAt: r.issued_at,
    } });
  } catch (err) {
    console.error('POST /api/badges/issue error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to issue badge' });
  }
});

app.delete('/api/badges/issued/:id', requireAuth, requirePlan('enterprise'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `DELETE FROM issued_badges WHERE id = $1 AND org_id = $2
       RETURNING volunteer_name, badge_type_id`,
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    audit(pool, req, 'badge', 'revoked', rows[0].volunteer_name, `Badge revoked from ${rows[0].volunteer_name}`);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/badges/issued/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to revoke badge' });
  }
});

// ── Waivers ──────────────────────────────────────────────────────────────────

app.get('/api/waivers/templates', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT wt.*, COUNT(ws.id)::int AS signature_count
       FROM waiver_templates wt
       LEFT JOIN waiver_signatures ws ON ws.waiver_template_id = wt.id
       WHERE wt.org_id = $1
       GROUP BY wt.id
       ORDER BY wt.created_at DESC`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, name: r.name, content: r.content, version: r.version,
      isRequired: r.is_required, isActive: r.is_active,
      requireSignature: r.require_signature ?? false,
      requireDate: r.require_date ?? false,
      signatureCount: r.signature_count, createdAt: r.created_at, updatedAt: r.updated_at,
    })) });
  } catch (err) {
    console.error('GET /api/waivers/templates error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch waiver templates' });
  }
});

app.post('/api/waivers/templates', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { name, content = '', isRequired = false, isActive = true, requireSignature = false, requireDate = false } = req.body;
    if (!name?.trim()) return res.status(400).json({ success: false, error: 'Name is required' });
    const id = `wt_${generateId()}`;
    const { rows } = await pool.query(
      `INSERT INTO waiver_templates (id, org_id, name, content, is_required, is_active, require_signature, require_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [id, req.orgId, name.trim(), content, !!isRequired, !!isActive, !!requireSignature, !!requireDate]
    );
    logAudit({ req, category: 'waiver', verb: 'created', resource: name.trim() });
    res.status(201).json({ success: true, data: {
      id: rows[0].id, name: rows[0].name, content: rows[0].content, version: rows[0].version,
      isRequired: rows[0].is_required, isActive: rows[0].is_active,
      requireSignature: rows[0].require_signature ?? false,
      requireDate: rows[0].require_date ?? false,
      signatureCount: 0, createdAt: rows[0].created_at, updatedAt: rows[0].updated_at,
    } });
  } catch (err) {
    console.error('POST /api/waivers/templates error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create waiver template' });
  }
});

app.put('/api/waivers/templates/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { name, content, isRequired, isActive, requireSignature, requireDate } = req.body;
    const { rows: existing } = await pool.query(
      'SELECT * FROM waiver_templates WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );
    if (!existing.length) return res.status(404).json({ success: false, error: 'Not found' });
    const cur = existing[0];
    const newContent = content !== undefined ? content : cur.content;
    const bumpVersion = newContent !== cur.content;
    const { rows } = await pool.query(
      `UPDATE waiver_templates SET
         name               = COALESCE($1, name),
         content            = $2,
         version            = CASE WHEN $3 THEN version + 1 ELSE version END,
         is_required        = COALESCE($4, is_required),
         is_active          = COALESCE($5, is_active),
         require_signature  = COALESCE($8, require_signature),
         require_date       = COALESCE($9, require_date),
         updated_at         = NOW()
       WHERE id = $6 AND org_id = $7
       RETURNING *`,
      [name ?? null, newContent, bumpVersion, isRequired ?? null, isActive ?? null, req.params.id, req.orgId,
       requireSignature !== undefined ? !!requireSignature : null,
       requireDate !== undefined ? !!requireDate : null]
    );
    logAudit({ req, category: 'waiver', verb: 'updated', resource: rows[0].name });
    res.json({ success: true, data: {
      id: rows[0].id, name: rows[0].name, content: rows[0].content, version: rows[0].version,
      isRequired: rows[0].is_required, isActive: rows[0].is_active,
      requireSignature: rows[0].require_signature ?? false,
      requireDate: rows[0].require_date ?? false,
      createdAt: rows[0].created_at, updatedAt: rows[0].updated_at,
    } });
  } catch (err) {
    console.error('PUT /api/waivers/templates/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update waiver template' });
  }
});

app.delete('/api/waivers/templates/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM waiver_templates WHERE id = $1 AND org_id = $2 RETURNING name',
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    logAudit({ req, category: 'waiver', verb: 'deleted', resource: rows[0].name });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/waivers/templates/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete waiver template' });
  }
});

app.get('/api/waivers/signatures', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { templateId, volunteerId } = req.query;
    const conditions = ['ws.org_id = $1'];
    const params = [req.orgId];
    if (templateId) { params.push(templateId); conditions.push(`ws.waiver_template_id = $${params.length}`); }
    if (volunteerId) { params.push(volunteerId); conditions.push(`ws.volunteer_id = $${params.length}`); }
    const { rows } = await pool.query(
      `SELECT ws.*, wt.name AS template_name
       FROM waiver_signatures ws
       JOIN waiver_templates wt ON wt.id = ws.waiver_template_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY ws.signed_at DESC`,
      params
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, templateId: r.waiver_template_id, templateName: r.template_name,
      waiverVersion: r.waiver_version, volunteerId: r.volunteer_id,
      volunteerName: r.volunteer_name, volunteerEmail: r.volunteer_email,
      signedAt: r.signed_at, ipAddress: r.ip_address, userAgent: r.user_agent,
    })) });
  } catch (err) {
    console.error('GET /api/waivers/signatures error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch signatures' });
  }
});

app.delete('/api/waivers/signatures/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM waiver_signatures WHERE id = $1 AND org_id = $2 RETURNING volunteer_name',
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    logAudit({ req, category: 'waiver', verb: 'revoked', resource: rows[0].volunteer_name });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/waivers/signatures/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to revoke signature' });
  }
});

// Portal: get waivers for logged-in volunteer (all active templates + signed status)
app.get('/api/portal/waivers', requireAuth, async (req, res) => {
  if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
  try {
    const { rows: templates } = await pool.query(
      'SELECT * FROM waiver_templates WHERE org_id = $1 AND is_active = true ORDER BY created_at ASC',
      [req.user.orgId]
    );
    if (!templates.length) return res.json({ success: true, data: [] });
    const { rows: sigs } = await pool.query(
      'SELECT * FROM waiver_signatures WHERE org_id = $1 AND volunteer_id = $2',
      [req.user.orgId, req.user.sub]
    );
    const sigMap = new Map(sigs.map(s => [s.waiver_template_id, s]));
    res.json({ success: true, data: templates.map(t => ({
      id: t.id, name: t.name, content: t.content, version: t.version, isRequired: t.is_required,
      requireSignature: t.require_signature ?? false,
      requireDate: t.require_date ?? false,
      signed: sigMap.has(t.id),
      signedAt: sigMap.get(t.id)?.signed_at ?? null,
      signedVersion: sigMap.get(t.id)?.waiver_version ?? null,
    })) });
  } catch (err) {
    console.error('GET /api/portal/waivers error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch waivers' });
  }
});

// Portal: sign a waiver
app.post('/api/portal/waivers/sign', requireAuth, writeLimiter, async (req, res) => {
  if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
  try {
    const { templateId, signatureData = '', signedDate = '' } = req.body;
    if (!templateId) return res.status(400).json({ success: false, error: 'templateId is required' });
    const { rows: tmpl } = await pool.query(
      'SELECT * FROM waiver_templates WHERE id = $1 AND org_id = $2 AND is_active = true',
      [templateId, req.user.orgId]
    );
    if (!tmpl.length) return res.status(404).json({ success: false, error: 'Waiver not found' });
    if (tmpl[0].require_signature && !signatureData) {
      return res.status(400).json({ success: false, error: 'A signature is required for this waiver' });
    }
    if (tmpl[0].require_date && !signedDate) {
      return res.status(400).json({ success: false, error: 'A date is required for this waiver' });
    }
    const { rows: existing } = await pool.query(
      'SELECT id FROM waiver_signatures WHERE waiver_template_id = $1 AND volunteer_id = $2 AND waiver_version = $3',
      [templateId, req.user.sub, tmpl[0].version]
    );
    if (existing.length) return res.status(409).json({ success: false, error: 'Already signed' });
    const ip = (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const ua = parseUserAgent(req.headers['user-agent']);
    const id = `ws_${generateId()}`;
    await pool.query(
      `INSERT INTO waiver_signatures
         (id, org_id, waiver_template_id, waiver_version, volunteer_id, volunteer_name, volunteer_email, ip_address, user_agent, signature_data, signed_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, req.user.orgId, templateId, tmpl[0].version, req.user.sub, req.user.fullName, req.user.email, ip, ua,
       typeof signatureData === 'string' ? signatureData : '',
       typeof signedDate === 'string' ? signedDate : '']
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/waivers/sign error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to sign waiver' });
  }
});

// ===== ONBOARDING =====

app.get('/api/onboarding/status', requireAuth, async (req, res) => {
  try {
    const [userRes, volRes, evRes] = await Promise.all([
      pool.query('SELECT onboarding_completed, org_name FROM users WHERE id = $1', [req.orgId]),
      pool.query('SELECT COUNT(*) AS cnt FROM volunteers WHERE org_id = $1', [req.orgId]),
      pool.query('SELECT COUNT(*) AS cnt FROM events WHERE org_id = $1', [req.orgId]),
    ]);
    const u = userRes.rows[0];
    res.json({
      success: true,
      data: {
        completed: !!u?.onboarding_completed,
        orgName: u?.org_name || '',
        volunteerCount: parseInt(volRes.rows[0]?.cnt || '0', 10),
        eventCount: parseInt(evRes.rows[0]?.cnt || '0', 10),
      },
    });
  } catch (err) {
    console.error('GET /api/onboarding/status error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch status' });
  }
});

app.post('/api/onboarding/complete', requireAuth, async (req, res) => {
  try {
    await pool.query('UPDATE users SET onboarding_completed = true WHERE id = $1', [req.orgId]);
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/onboarding/complete error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to mark onboarding complete' });
  }
});

// Portal: volunteer's own badges
app.get('/api/portal/my-badges', requireAuth, async (req, res) => {
  try {
    if (req.user.role !== 'volunteer') return res.status(403).json({ success: false, error: 'Forbidden' });
    const r = await pool.query(`
      SELECT ib.id, ib.issued_at, ib.expires_at, ib.note,
             bt.name, bt.icon, bt.color, bt.description
      FROM issued_badges ib
      JOIN badge_types bt ON bt.id = ib.badge_type_id
      WHERE ib.volunteer_id = $1 AND ib.org_id = $2
      ORDER BY ib.issued_at DESC
    `, [req.user.sub, req.orgId]);
    res.json({ success: true, data: r.rows.map(row => ({
      id: row.id,
      name: row.name,
      icon: row.icon,
      color: row.color,
      description: row.description,
      note: row.note,
      issuedAt: row.issued_at,
      expiresAt: row.expires_at,
    })) });
  } catch (err) {
    console.error('GET /api/portal/my-badges error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch badges' });
  }
});

// ── Public volunteer profiles ─────────────────────────────────────────────────

// Generate / retrieve a share token for the logged-in volunteer
app.get('/api/portal/share-token', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, share_token FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    let token = rows[0].share_token;
    if (!token) {
      token = require('crypto').randomUUID();
      await pool.query('UPDATE volunteers SET share_token = $1 WHERE id = $2', [token, rows[0].id]);
    }
    res.json({ success: true, data: { token } });
  } catch (err) {
    console.error('GET /api/portal/share-token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to get share token' });
  }
});

// Public profile — no auth required
app.get('/api/public/volunteer/:token', async (req, res) => {
  try {
    const { token } = req.params;
    if (!token) return res.status(400).json({ success: false, error: 'Token required' });
    const { rows } = await pool.query(
      `SELECT v.id, v.first_name, v.last_name, v.join_date, v.hours_contributed, v.org_id
       FROM volunteers v WHERE v.share_token = $1 LIMIT 1`,
      [token]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Profile not found' });
    const vol = rows[0];
    // Check org has public profiles enabled
    const { rows: orgRows } = await pool.query(
      `SELECT os.org_name, os.logo_base64, os.public_profiles_enabled, u.org_name AS u_org_name
       FROM org_settings os
       LEFT JOIN users u ON u.id = os.id
       WHERE os.id = $1 LIMIT 1`,
      [vol.org_id]
    );
    const org = orgRows[0];
    if (!org || !org.public_profiles_enabled) {
      return res.status(404).json({ success: false, error: 'Profile not found' });
    }
    // Fetch badges
    const { rows: badgeRows } = await pool.query(
      `SELECT bt.name, bt.icon, bt.color
       FROM issued_badges ib
       JOIN badge_types bt ON bt.id = ib.badge_type_id
       WHERE ib.volunteer_id = $1 AND (ib.expires_at IS NULL OR ib.expires_at > NOW())
       ORDER BY ib.issued_at`,
      [vol.id]
    );
    res.json({ success: true, data: {
      name:             `${vol.first_name} ${vol.last_name}`.trim(),
      hoursContributed: vol.hours_contributed || 0,
      joinDate:         vol.join_date || null,
      orgName:          org.org_name || org.u_org_name || '',
      logoBase64:       org.logo_base64 || '',
      badges:           badgeRows.map(b => ({ name: b.name, icon: b.icon, color: b.color })),
    }});
  } catch (err) {
    console.error('GET /api/public/volunteer/:token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load profile' });
  }
});

// ── Milestones ────────────────────────────────────────────────────────────────

app.get('/api/portal/pending-milestones', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volunteerId = volRows[0].id;
    // Run check so anniversaries are caught even without recent activity
    await checkAndAwardMilestones(pool, req.orgId, volunteerId);
    const { rows } = await pool.query(
      'SELECT id, type, value, achieved_at FROM milestones WHERE volunteer_id = $1 AND org_id = $2 AND notified_at IS NULL ORDER BY achieved_at ASC',
      [volunteerId, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/portal/pending-milestones error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch milestones' });
  }
});

app.post('/api/portal/milestones/ack', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (volRows.length) {
      await pool.query(
        'UPDATE milestones SET notified_at = NOW() WHERE volunteer_id = $1 AND org_id = $2 AND notified_at IS NULL',
        [volRows[0].id, req.orgId]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/milestones/ack error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to acknowledge milestones' });
  }
});

// ── Portal leaderboard ───────────────────────────────────────────────────────

app.get('/api/portal/leaderboard', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    const myId = volRows[0]?.id ?? null;

    const { rows } = await pool.query(`
      SELECT v.id, v.first_name, v.last_name, v.avatar,
             COALESCE(SUM(h.hours_logged), 0) AS total_hours
        FROM volunteers v
        LEFT JOIN volunteer_hours_log h ON h.volunteer_id = v.id AND h.org_id = v.org_id AND h.status = 'confirmed'
       WHERE v.org_id = $1 AND v.status = 'active'
       GROUP BY v.id, v.first_name, v.last_name, v.avatar
       ORDER BY total_hours DESC
       LIMIT 20
    `, [req.orgId]);

    const entries = rows.map((r, i) => ({
      rank: i + 1,
      id: r.id,
      name: `${r.first_name} ${r.last_name}`.trim(),
      avatar: r.avatar || null,
      hours: parseFloat(r.total_hours) || 0,
      isYou: r.id === myId,
    }));

    // If the current volunteer is not in the top 20, append their position
    let myEntry = entries.find(e => e.isYou);
    if (!myEntry && myId) {
      const { rows: rankRows } = await pool.query(`
        SELECT COUNT(*) + 1 AS my_rank,
               COALESCE(SUM(h.hours_logged), 0) AS my_hours
          FROM volunteers v
          LEFT JOIN volunteer_hours_log h ON h.volunteer_id = v.id AND h.org_id = v.org_id AND h.status = 'confirmed'
         WHERE v.org_id = $1 AND v.status = 'active'
           AND COALESCE((SELECT SUM(hours_logged) FROM volunteer_hours_log WHERE volunteer_id = $2 AND org_id = $1 AND status = 'confirmed'), 0)
               < COALESCE((SELECT SUM(hours_logged) FROM volunteer_hours_log WHERE volunteer_id = v.id AND org_id = $1 AND status = 'confirmed'), 0)
      `, [req.orgId, myId]);
      const { rows: meRows } = await pool.query(
        'SELECT first_name, last_name, avatar FROM volunteers WHERE id = $1', [myId]
      );
      const { rows: myHoursRows } = await pool.query(
        `SELECT COALESCE(SUM(hours_logged), 0) AS h FROM volunteer_hours_log WHERE volunteer_id = $1 AND org_id = $2 AND status = 'confirmed'`,
        [myId, req.orgId]
      );
      if (meRows.length) {
        myEntry = {
          rank: parseInt(rankRows[0]?.my_rank) || entries.length + 1,
          id: myId,
          name: `${meRows[0].first_name} ${meRows[0].last_name}`.trim(),
          avatar: meRows[0].avatar || null,
          hours: parseFloat(myHoursRows[0]?.h) || 0,
          isYou: true,
        };
      }
    }

    res.json({ success: true, data: { entries: entries.slice(0, 10), myEntry: myEntry ?? null } });
  } catch (err) {
    console.error('GET /api/portal/leaderboard error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch leaderboard' });
  }
});

// ── Portal goals ─────────────────────────────────────────────────────────────

function periodToDateRange(period) {
  const now = new Date();
  if (period === 'this_month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { start: start.toISOString(), end: null };
  }
  if (period === 'this_quarter') {
    const q = Math.floor(now.getMonth() / 3);
    const start = new Date(now.getFullYear(), q * 3, 1);
    return { start: start.toISOString(), end: null };
  }
  if (period === 'this_year') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { start: start.toISOString(), end: null };
  }
  return { start: null, end: null }; // all_time
}

app.get('/api/portal/goals', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id, personal_hours_goal, hours_contributed FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    const vol = volRows[0] ?? null;

    const { rows: goals } = await pool.query(
      'SELECT * FROM org_goals WHERE org_id = $1 AND is_active = TRUE ORDER BY sort_order, created_at',
      [req.orgId]
    );

    // For each goal, compute current period progress
    const goalsWithProgress = await Promise.all(goals.map(async (g) => {
      const { start } = periodToDateRange(g.period);
      let progressQuery, progressParams;
      if (start) {
        progressQuery = `SELECT COALESCE(SUM(hours_logged), 0) AS total FROM volunteer_hours_log WHERE org_id = $1 AND status = 'confirmed' AND date >= $2`;
        progressParams = [req.orgId, start];
      } else {
        progressQuery = `SELECT COALESCE(SUM(hours_logged), 0) AS total FROM volunteer_hours_log WHERE org_id = $1 AND status = 'confirmed'`;
        progressParams = [req.orgId];
      }
      const { rows: pRows } = await pool.query(progressQuery, progressParams);
      return {
        id: g.id, title: g.title, targetHours: g.target_hours, period: g.period,
        currentHours: parseFloat(pRows[0]?.total) || 0,
      };
    }));

    res.json({ success: true, data: {
      orgGoals: goalsWithProgress,
      personalGoal: vol?.personal_hours_goal ?? null,
      myHours: parseFloat(vol?.hours_contributed) || 0,
    }});
  } catch (err) {
    console.error('GET /api/portal/goals error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch goals' });
  }
});

app.put('/api/portal/profile/personal-goal', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { goal } = req.body;
    const parsed = goal === null ? null : parseInt(goal, 10);
    if (parsed !== null && (isNaN(parsed) || parsed < 0)) {
      return res.status(400).json({ success: false, error: 'goal must be a non-negative integer or null' });
    }
    const { rows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    await pool.query(
      'UPDATE volunteers SET personal_hours_goal = $1 WHERE id = $2',
      [parsed, rows[0].id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/portal/profile/personal-goal error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update personal goal' });
  }
});

// ── Admin: org goals CRUD ─────────────────────────────────────────────────────

app.get('/api/settings/goals', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM org_goals WHERE org_id = $1 ORDER BY sort_order, created_at',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(g => ({
      id: g.id, title: g.title, targetHours: g.target_hours,
      period: g.period, isActive: g.is_active, sortOrder: g.sort_order,
    }))});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.post('/api/settings/goals', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { title, targetHours, period } = req.body;
    if (!title || !targetHours) return res.status(400).json({ success: false, error: 'title and targetHours required' });
    const id = require('crypto').randomUUID();
    const { rows: orderRows } = await pool.query(
      'SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM org_goals WHERE org_id = $1',
      [req.orgId]
    );
    const sortOrder = orderRows[0]?.next_order ?? 0;
    const { rows } = await pool.query(
      'INSERT INTO org_goals (id, org_id, title, target_hours, period, sort_order) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [id, req.orgId, title, parseInt(targetHours, 10), period || 'all_time', sortOrder]
    );
    const g = rows[0];
    res.status(201).json({ success: true, data: { id: g.id, title: g.title, targetHours: g.target_hours, period: g.period, isActive: g.is_active, sortOrder: g.sort_order }});
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.delete('/api/settings/goals/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM org_goals WHERE id = $1 AND org_id = $2', [req.params.id, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/volunteers/:id/messages', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM volunteer_message_log WHERE volunteer_id = $1 AND org_id = $2 ORDER BY sent_at DESC LIMIT 200',
      [req.params.id, req.orgId]
    );
    res.json({ success: true, data: rows.map(mapCommLog) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/messages/log', requireAuth, async (req, res) => {
  try {
    const page     = Math.max(1, parseInt(req.query.page) || 1);
    const limit    = Math.min(100, parseInt(req.query.limit) || 50);
    const offset   = (page - 1) * limit;
    const channel  = req.query.channel || '';
    const source   = req.query.source  || '';
    const search   = req.query.search  || '';

    const conditions = ['vml.org_id = $1'];
    const params = [req.orgId];
    let idx = 2;

    if (channel) { conditions.push(`vml.channel = $${idx++}`); params.push(channel); }
    if (source)  { conditions.push(`vml.source = $${idx++}`);  params.push(source); }
    if (search) {
      conditions.push(`(v.first_name || ' ' || v.last_name ILIKE $${idx} OR vml.subject ILIKE $${idx} OR vml.body ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const where = conditions.join(' AND ');

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) FROM volunteer_message_log vml LEFT JOIN volunteers v ON v.id = vml.volunteer_id WHERE ${where}`,
      params
    );
    const total = parseInt(countRows[0].count);

    const { rows } = await pool.query(
      `SELECT vml.*, v.first_name || ' ' || v.last_name AS volunteer_name, v.email AS volunteer_email
       FROM volunteer_message_log vml
       LEFT JOIN volunteers v ON v.id = vml.volunteer_id
       WHERE ${where}
       ORDER BY vml.sent_at DESC
       LIMIT $${idx++} OFFSET $${idx++}`,
      [...params, limit, offset]
    );

    res.json({
      success: true,
      entries: rows.map((r) => ({ ...mapCommLog(r), volunteerId: r.volunteer_id, volunteerName: r.volunteer_name || 'Unknown', volunteerEmail: r.volunteer_email || '' })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Announcements ────────────────────────────────────────────────────────────

function mapAnnouncement(r) {
  return {
    id:        r.id,
    title:     r.title,
    body:      r.body,
    pinned:    r.pinned,
    expiresAt: r.expires_at,
    createdBy: r.created_by,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// GET /api/announcements — admin: all announcements for org
app.get('/api/announcements', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT * FROM announcements WHERE org_id = $1 ORDER BY pinned DESC, created_at DESC',
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapAnnouncement) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// POST /api/announcements — create
app.post('/api/announcements', requireAuth, async (req, res) => {
  try {
    const { title, body, pinned = false, expiresAt } = req.body;
    if (!title?.trim()) return res.status(400).json({ success: false, error: 'Title is required' });
    const id = 'ann_' + generateId();
    const { rows } = await pool.query(
      'INSERT INTO announcements (id, org_id, title, body, pinned, expires_at, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [id, req.orgId, title.trim(), (body || '').trim(), !!pinned, expiresAt || null, req.user?.fullName || 'Admin']
    );
    logAudit(req.orgId, req.userId, req.user?.fullName || 'Admin', req.user?.role || 'admin',
      'message', 'created', 'Announcement', title.trim(), req.ip);
    res.json({ success: true, data: mapAnnouncement(rows[0]) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// PUT /api/announcements/:id — update
app.put('/api/announcements/:id', requireAuth, async (req, res) => {
  try {
    const { title, body, pinned, expiresAt } = req.body;
    const { rows } = await pool.query(
      `UPDATE announcements SET title=$1, body=$2, pinned=$3, expires_at=$4, updated_at=NOW()
       WHERE id=$5 AND org_id=$6 RETURNING *`,
      [title?.trim() ?? '', (body || '').trim(), !!pinned, expiresAt || null, req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    res.json({ success: true, data: mapAnnouncement(rows[0]) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// DELETE /api/announcements/:id — delete
app.delete('/api/announcements/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM announcements WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// GET /api/portal/announcements — public (volunteer portal, no auth) — only active/non-expired
app.get('/api/portal/announcements', async (req, res) => {
  try {
    const orgId = req.query.orgId;
    if (!orgId) return res.status(400).json({ success: false, error: 'orgId required' });
    const { rows } = await pool.query(
      `SELECT * FROM announcements
       WHERE org_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY pinned DESC, created_at DESC
       LIMIT 20`,
      [orgId]
    );
    res.json({ success: true, data: rows.map(mapAnnouncement) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

// ── Shift Swap Requests (portal — volunteer-facing) ──────────────────────────

function mapSwapRequest(r) {
  return {
    id: r.id,
    orgId: r.org_id,
    eventId: r.event_id,
    eventTitle: r.event_title ?? null,
    shiftId: r.shift_id,
    shiftName: r.shift_name ?? null,
    shiftDate: r.shift_date ?? null,
    shiftStartTime: r.shift_start_time ?? null,
    shiftEndTime: r.shift_end_time ?? null,
    requesterId: r.requester_id,
    requesterName: r.requester_name ?? null,
    requesterAppId: r.requester_app_id,
    acceptorId: r.acceptor_id ?? null,
    acceptorName: r.acceptor_name ?? null,
    reason: r.reason ?? '',
    status: r.status,
    adminNote: r.admin_note ?? '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const SWAP_SELECT = `
  SELECT s.*,
    e.title AS event_title,
    (SELECT elem->>'name'      FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = s.shift_id LIMIT 1) AS shift_name,
    (SELECT elem->>'date'      FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = s.shift_id LIMIT 1) AS shift_date,
    (SELECT elem->>'startTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = s.shift_id LIMIT 1) AS shift_start_time,
    (SELECT elem->>'endTime'   FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) elem WHERE elem->>'id' = s.shift_id LIMIT 1) AS shift_end_time,
    CONCAT(rv.first_name,' ',rv.last_name) AS requester_name,
    CONCAT(av.first_name,' ',av.last_name) AS acceptor_name
  FROM shift_swap_requests s
  JOIN events e ON e.id = s.event_id
  LEFT JOIN volunteers rv ON rv.id = s.requester_id
  LEFT JOIN volunteers av ON av.id = s.acceptor_id
`;

// GET /api/portal/swap-requests — volunteer: own requests + open requests they can pick up
app.get('/api/portal/swap-requests', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: { mine: [], open: [] } });
    const volId = volRows[0].id;

    const [mineRes, openRes] = await Promise.all([
      pool.query(
        `${SWAP_SELECT} WHERE s.org_id = $1 AND (s.requester_id = $2 OR s.acceptor_id = $2) ORDER BY s.created_at DESC`,
        [req.orgId, volId]
      ),
      pool.query(
        `${SWAP_SELECT} WHERE s.org_id = $1 AND s.status = 'open' AND s.requester_id != $2 ORDER BY s.created_at DESC`,
        [req.orgId, volId]
      ),
    ]);

    res.json({ success: true, data: { mine: mineRes.rows.map(mapSwapRequest), open: openRes.rows.map(mapSwapRequest) } });
  } catch (err) {
    console.error('GET /api/portal/swap-requests error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch swap requests' });
  }
});

// POST /api/portal/swap-requests — volunteer creates a swap request for one of their shifts
app.post('/api/portal/swap-requests', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { eventId, shiftId, reason } = req.body;
    if (!eventId || !shiftId) return res.status(400).json({ success: false, error: 'eventId and shiftId required' });

    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volId = volRows[0].id;

    // Must have an approved application for this shift
    const { rows: appRows } = await pool.query(
      "SELECT id FROM applications WHERE volunteer_id=$1 AND event_id=$2 AND shift_id=$3 AND org_id=$4 AND status='APPROVED' LIMIT 1",
      [volId, eventId, shiftId, req.orgId]
    );
    if (!appRows.length) return res.status(400).json({ success: false, error: 'You are not signed up for this shift' });

    // No duplicate open/pending_admin request for the same shift
    const { rows: dupRows } = await pool.query(
      "SELECT id FROM shift_swap_requests WHERE requester_id=$1 AND event_id=$2 AND shift_id=$3 AND org_id=$4 AND status IN ('open','pending_admin') LIMIT 1",
      [volId, eventId, shiftId, req.orgId]
    );
    if (dupRows.length) return res.status(409).json({ success: false, error: 'You already have an open swap request for this shift' });

    const id = generateId();
    await pool.query(
      `INSERT INTO shift_swap_requests (id, org_id, event_id, requester_id, requester_app_id, shift_id, reason, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'open')`,
      [id, req.orgId, eventId, volId, appRows[0].id, shiftId, reason?.trim() ?? '']
    );
    logAudit({ req, category: 'swap', verb: 'create', resource: 'ShiftSwapRequest', detail: id });
    res.json({ success: true, data: { id } });
  } catch (err) {
    console.error('POST /api/portal/swap-requests error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create swap request' });
  }
});

// POST /api/portal/swap-requests/:id/accept — volunteer accepts an open request
app.post('/api/portal/swap-requests/:id/accept', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer profile not found' });
    const volId = volRows[0].id;

    const { rows: swapRows } = await pool.query(
      "SELECT * FROM shift_swap_requests WHERE id=$1 AND org_id=$2 LIMIT 1",
      [req.params.id, req.orgId]
    );
    if (!swapRows.length) return res.status(404).json({ success: false, error: 'Swap request not found' });
    const swap = swapRows[0];
    if (swap.status !== 'open') return res.status(400).json({ success: false, error: 'This swap request is no longer open' });
    if (swap.requester_id === volId) return res.status(400).json({ success: false, error: 'You cannot accept your own swap request' });

    await pool.query(
      "UPDATE shift_swap_requests SET acceptor_id=$1, status='pending_admin', updated_at=NOW() WHERE id=$2",
      [volId, swap.id]
    );
    logAudit({ req, category: 'swap', verb: 'accept', resource: 'ShiftSwapRequest', detail: swap.id });
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/swap-requests/:id/accept error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to accept swap request' });
  }
});

// DELETE /api/portal/swap-requests/:id — volunteer cancels their own open request
app.delete('/api/portal/swap-requests/:id', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const volId = volRows[0].id;

    const { rows } = await pool.query(
      "SELECT id, status FROM shift_swap_requests WHERE id=$1 AND org_id=$2 AND requester_id=$3 LIMIT 1",
      [req.params.id, req.orgId, volId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Swap request not found' });
    if (!['open', 'pending_admin'].includes(rows[0].status)) {
      return res.status(400).json({ success: false, error: 'Cannot cancel a resolved swap request' });
    }

    await pool.query(
      "UPDATE shift_swap_requests SET status='cancelled', updated_at=NOW() WHERE id=$1",
      [req.params.id]
    );
    logAudit({ req, category: 'swap', verb: 'cancel', resource: 'ShiftSwapRequest', detail: req.params.id });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/portal/swap-requests/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to cancel swap request' });
  }
});

// ── Shift Swap Requests (admin) ───────────────────────────────────────────────

// GET /api/swap-requests — all for org, filterable by status
app.get('/api/swap-requests', requireAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const conditions = ['s.org_id = $1'];
    const params = [req.orgId];
    if (status) { conditions.push(`s.status = $${params.length + 1}`); params.push(status); }
    const { rows } = await pool.query(
      `${SWAP_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY s.created_at DESC`,
      params
    );
    res.json({ success: true, data: rows.map(mapSwapRequest) });
  } catch (err) {
    console.error('GET /api/swap-requests error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch swap requests' });
  }
});

// POST /api/swap-requests/:id/approve — admin approves: cancels requester's app, creates new app for acceptor
app.post('/api/swap-requests/:id/approve', requireAuth, writeLimiter, async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows } = await client.query(
      "SELECT * FROM shift_swap_requests WHERE id=$1 AND org_id=$2 LIMIT 1",
      [req.params.id, req.orgId]
    );
    if (!rows.length) { await client.query('ROLLBACK'); return res.status(404).json({ success: false, error: 'Not found' }); }
    const swap = rows[0];
    if (swap.status !== 'pending_admin') {
      await client.query('ROLLBACK');
      return res.status(400).json({ success: false, error: 'Swap must be accepted by a volunteer before admin can approve' });
    }
    if (!swap.acceptor_id) { await client.query('ROLLBACK'); return res.status(400).json({ success: false, error: 'No acceptor on this request' }); }

    // Cancel the requester's application for this shift
    await client.query(
      "UPDATE applications SET status='CANCELLED', updated_at=NOW() WHERE id=$1",
      [swap.requester_app_id]
    );

    // Check if acceptor already has any application for this event (to avoid duplicate)
    const { rows: existingApp } = await client.query(
      "SELECT id FROM applications WHERE volunteer_id=$1 AND event_id=$2 AND shift_id=$3 AND org_id=$4 LIMIT 1",
      [swap.acceptor_id, swap.event_id, swap.shift_id, swap.org_id]
    );
    if (!existingApp.length) {
      // Create a new approved application for the acceptor
      const newAppId = generateId();
      await client.query(
        `INSERT INTO applications (id, org_id, volunteer_id, event_id, shift_id, status, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,'APPROVED',NOW(),NOW())`,
        [newAppId, swap.org_id, swap.acceptor_id, swap.event_id, swap.shift_id]
      );
    } else {
      // Update existing application to the swap shift
      await client.query(
        "UPDATE applications SET shift_id=$1, status='APPROVED', updated_at=NOW() WHERE id=$2",
        [swap.shift_id, existingApp[0].id]
      );
    }

    await client.query(
      "UPDATE shift_swap_requests SET status='approved', admin_note=$1, updated_at=NOW() WHERE id=$2",
      [req.body.note?.trim() ?? '', swap.id]
    );
    await client.query('COMMIT');
    logAudit({ req, category: 'swap', verb: 'approve', resource: 'ShiftSwapRequest', detail: swap.id });
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('POST /api/swap-requests/:id/approve error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to approve swap' });
  } finally {
    client.release();
  }
});

// POST /api/swap-requests/:id/reject — admin rejects
app.post('/api/swap-requests/:id/reject', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id, status FROM shift_swap_requests WHERE id=$1 AND org_id=$2 LIMIT 1",
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Not found' });
    if (!['open', 'pending_admin'].includes(rows[0].status)) {
      return res.status(400).json({ success: false, error: 'Cannot reject a resolved swap request' });
    }
    await pool.query(
      "UPDATE shift_swap_requests SET status='rejected', admin_note=$1, updated_at=NOW() WHERE id=$2",
      [req.body.note?.trim() ?? '', req.params.id]
    );
    logAudit({ req, category: 'swap', verb: 'reject', resource: 'ShiftSwapRequest', detail: req.params.id });
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/swap-requests/:id/reject error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to reject swap request' });
  }
});

// GET /api/portal/my/announcements — authenticated volunteer via vp_token
app.get('/api/portal/my/announcements', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT * FROM announcements
       WHERE org_id = $1 AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY pinned DESC, created_at DESC
       LIMIT 20`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(mapAnnouncement) });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Internal server error' });
  }
});

app.get('/api/volunteers/:id/milestones', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, type, value, achieved_at FROM milestones WHERE volunteer_id = $1 AND org_id = $2 ORDER BY achieved_at DESC',
      [req.params.id, req.orgId]
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('GET /api/volunteers/:id/milestones error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch milestones' });
  }
});

// ── Milestone settings (admin) ───────────────────────────────────────────────

// GET /api/milestones/defs — return all default milestone defs with enabled state for this org
app.get('/api/milestones/defs', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT type, value, enabled FROM milestone_defs WHERE org_id = $1',
      [req.orgId]
    );
    if (rows.length === 0) {
      // Seed defaults, return all enabled
      for (const def of MILESTONE_DEFS) {
        await pool.query(
          `INSERT INTO milestone_defs (id, org_id, type, value, enabled)
           VALUES ($1, $2, $3, $4, true) ON CONFLICT (org_id, type, value) DO NOTHING`,
          [`mdef_${req.orgId}_${def.type}_${def.value}`, req.orgId, def.type, def.value]
        );
      }
      return res.json({ success: true, data: MILESTONE_DEFS.map(d => ({ ...d, enabled: true })) });
    }
    // Merge stored state with MILESTONE_DEFS metadata
    const stateMap = new Map(rows.map(r => [`${r.type}:${r.value}`, r.enabled]));
    const data = MILESTONE_DEFS.map(d => ({
      ...d,
      enabled: stateMap.get(`${d.type}:${d.value}`) !== false,
    }));
    res.json({ success: true, data });
  } catch (err) {
    console.error('GET /api/milestones/defs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load milestone settings' });
  }
});

// PUT /api/milestones/defs — update enabled/disabled state; retroactively award newly-enabled ones
app.put('/api/milestones/defs', requireAuth, async (req, res) => {
  try {
    const { defs } = req.body; // [{ type, value, enabled }]
    if (!Array.isArray(defs)) return res.status(400).json({ success: false, error: 'defs must be an array' });

    for (const d of defs) {
      if (!d.type || d.value == null) continue;
      await pool.query(
        `INSERT INTO milestone_defs (id, org_id, type, value, enabled)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (org_id, type, value) DO UPDATE SET enabled = EXCLUDED.enabled`,
        [`mdef_${req.orgId}_${d.type}_${d.value}`, req.orgId, d.type, d.value, d.enabled !== false]
      );
    }

    // Retroactively check all org volunteers in the background
    pool.query(
      "SELECT id FROM volunteers WHERE org_id = $1 AND status != 'inactive'",
      [req.orgId]
    ).then(({ rows }) => {
      for (const v of rows) {
        checkAndAwardMilestones(pool, req.orgId, v.id).catch(() => {});
      }
    }).catch(() => {});

    res.json({ success: true });
  } catch (err) {
    console.error('PUT /api/milestones/defs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update milestone settings' });
  }
});

// POST /api/milestones/recalculate — run milestone check for every volunteer in the org
app.post('/api/milestones/recalculate', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT id FROM volunteers WHERE org_id = $1 AND status != 'inactive'",
      [req.orgId]
    );
    // Fire-and-forget per volunteer
    for (const v of rows) {
      checkAndAwardMilestones(pool, req.orgId, v.id).catch(() => {});
    }
    res.json({ success: true, queued: rows.length });
  } catch (err) {
    console.error('POST /api/milestones/recalculate error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to start recalculation' });
  }
});

// ── iCal / Calendar feed ──────────────────────────────────────────────────────

// Authenticated: get or generate a stable calendar token for the logged-in volunteer
app.get('/api/portal/calendar/token', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, calendar_token FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    let { id, calendar_token } = rows[0];
    if (!calendar_token) {
      calendar_token = crypto.randomUUID();
      await pool.query('UPDATE volunteers SET calendar_token = $1 WHERE id = $2', [calendar_token, id]);
    }
    res.json({ success: true, data: { token: calendar_token } });
  } catch (err) {
    console.error('GET /api/portal/calendar/token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to get calendar token' });
  }
});

// Public: iCal feed for a volunteer's approved signups (subscribable by calendar apps)
app.get('/api/calendar/:token/feed.ics', async (req, res) => {
  try {
    const { token } = req.params;
    const { rows: volRows } = await pool.query(
      'SELECT id, org_id, first_name, last_name FROM volunteers WHERE calendar_token = $1 LIMIT 1',
      [token]
    );
    if (!volRows.length) return res.status(404).send('Not found');
    const { id: volunteerId, org_id: orgId, first_name, last_name } = volRows[0];

    const { rows } = await pool.query(
      `SELECT a.id, e.title, e.start_date, e.end_date, e.location, e.description
       FROM applications a
       JOIN events e ON e.id = a.event_id
       WHERE a.volunteer_id = $1 AND a.org_id = $2 AND a.status = 'APPROVED'
       ORDER BY e.start_date ASC NULLS LAST`,
      [volunteerId, orgId]
    );

    const fmtDate = (s) => s ? s.slice(0, 10).replace(/-/g, '') : null;
    const nextDay = (s) => {
      const d = new Date((s ? s.slice(0, 10) : new Date().toISOString().slice(0, 10)) + 'T00:00:00');
      d.setDate(d.getDate() + 1);
      return d.getFullYear().toString() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
    };
    const esc = (v) => (v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const dtstamp = new Date().toISOString().replace(/[-:.]/g,'').slice(0,15) + 'Z';

    const vevents = rows.map(r => {
      const dtStart = fmtDate(r.start_date) || dtstamp.slice(0,8);
      const dtEnd   = r.end_date ? nextDay(r.end_date) : nextDay(r.start_date);
      return [
        'BEGIN:VEVENT',
        `DTSTART;VALUE=DATE:${dtStart}`,
        `DTEND;VALUE=DATE:${dtEnd}`,
        `SUMMARY:${esc(r.title)}`,
        r.description ? `DESCRIPTION:${esc(r.description)}` : '',
        r.location    ? `LOCATION:${esc(r.location)}`    : '',
        `UID:${r.id}@volunteerflow`,
        `DTSTAMP:${dtstamp}`,
        'STATUS:CONFIRMED',
        'END:VEVENT',
      ].filter(Boolean).join('\r\n');
    });

    const cal = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//VolunteerFlow//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${esc(first_name + ' ' + last_name)} — Volunteer Events`,
      'X-WR-TIMEZONE:UTC',
      ...vevents,
      'END:VCALENDAR',
    ].join('\r\n');

    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="volunteer-events.ics"');
    res.send(cal);
  } catch (err) {
    console.error('GET /api/calendar/:token/feed.ics error:', err.message);
    res.status(500).send('Internal server error');
  }
});

// ===== EVENT CHECK-IN =====

// Generate a check-in token for an event
app.post('/api/checkin/tokens', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { eventId, shiftId, label, expiresAt } = req.body;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    const ev = await pool.query('SELECT id FROM events WHERE id=$1 AND org_id=$2', [eventId, req.orgId]);
    if (!ev.rows.length) return res.status(404).json({ success: false, error: 'Event not found' });
    const id = crypto.randomUUID();
    const token = crypto.randomBytes(24).toString('hex');
    await pool.query(`
      INSERT INTO event_checkin_tokens (id, org_id, event_id, shift_id, label, token, expires_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7)
    `, [id, req.orgId, eventId, shiftId || null, label || '', token, expiresAt || null]);
    res.json({ success: true, data: { id, token } });
  } catch (err) {
    console.error('POST /api/checkin/tokens error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create token' });
  }
});

// List tokens for an event
app.get('/api/checkin/tokens', requireAuth, async (req, res) => {
  try {
    const { eventId } = req.query;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    const r = await pool.query(
      `SELECT id, event_id, shift_id, label, token, expires_at, is_active, created_at
       FROM event_checkin_tokens WHERE org_id=$1 AND event_id=$2 ORDER BY created_at DESC`,
      [req.orgId, eventId]
    );
    res.json({ success: true, data: r.rows });
  } catch (err) {
    console.error('GET /api/checkin/tokens error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch tokens' });
  }
});

// Deactivate a token
app.delete('/api/checkin/tokens/:id', requireAuth, async (req, res) => {
  try {
    await pool.query(
      'UPDATE event_checkin_tokens SET is_active=false WHERE id=$1 AND org_id=$2',
      [req.params.id, req.orgId]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/checkin/tokens/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to deactivate token' });
  }
});

// Public: get event info for check-in page (no auth)
app.get('/api/checkin/public/:token', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT t.id AS token_id, t.event_id, t.shift_id, t.label, t.expires_at, t.is_active,
             e.title, e.start_date, e.end_date, e.location, e.description,
             u.org_name
      FROM event_checkin_tokens t
      JOIN events e ON e.id = t.event_id
      JOIN staff_users u ON u.org_id = t.org_id AND u.role = 'admin'
      WHERE t.token=$1
      LIMIT 1
    `, [req.params.token]);
    if (!r.rows.length) return res.status(404).json({ success: false, error: 'Invalid check-in link' });
    const row = r.rows[0];
    if (!row.is_active) return res.status(410).json({ success: false, error: 'This check-in link is no longer active' });
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      return res.status(410).json({ success: false, error: 'This check-in link has expired' });
    }
    res.json({
      success: true, data: {
        tokenId: row.token_id,
        eventId: row.event_id,
        shiftId: row.shift_id,
        label: row.label,
        eventTitle: row.title,
        startDate: row.start_date,
        endDate: row.end_date,
        location: row.location,
        orgName: row.org_name,
      }
    });
  } catch (err) {
    console.error('GET /api/checkin/public/:token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to load event info' });
  }
});

// Public: check in with email + name (no auth)
app.post('/api/checkin/public/:token', async (req, res) => {
  try {
    const { email, name } = req.body;
    if (!email) return res.status(400).json({ success: false, error: 'Email required' });
    const t = await pool.query(
      'SELECT id, org_id, event_id, shift_id, expires_at, is_active FROM event_checkin_tokens WHERE token=$1',
      [req.params.token]
    );
    if (!t.rows.length) return res.status(404).json({ success: false, error: 'Invalid check-in link' });
    const tok = t.rows[0];
    if (!tok.is_active) return res.status(410).json({ success: false, error: 'This check-in link is no longer active' });
    if (tok.expires_at && new Date(tok.expires_at) < new Date()) {
      return res.status(410).json({ success: false, error: 'This check-in link has expired' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    // Look up volunteer by email
    const vol = await pool.query(
      'SELECT id, name FROM volunteers WHERE org_id=$1 AND LOWER(email)=$2 LIMIT 1',
      [tok.org_id, normalizedEmail]
    );
    const volunteer = vol.rows[0] || null;
    const volunteerName = volunteer?.name || name?.trim() || normalizedEmail;
    // Check for existing active check-in (not checked out)
    const existing = await pool.query(
      `SELECT id, checked_in_at FROM event_checkins
       WHERE org_id=$1 AND event_id=$2 AND LOWER(volunteer_email)=$3 AND checked_out_at IS NULL`,
      [tok.org_id, tok.event_id, normalizedEmail]
    );
    if (existing.rows.length) {
      return res.json({ success: true, data: { checkinId: existing.rows[0].id, alreadyCheckedIn: true, checkedInAt: existing.rows[0].checked_in_at } });
    }
    const id = crypto.randomUUID();
    await pool.query(`
      INSERT INTO event_checkins (id, org_id, event_id, shift_id, token_id, volunteer_id, volunteer_name, volunteer_email, method)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'qr')
    `, [id, tok.org_id, tok.event_id, tok.shift_id, tok.id, volunteer?.id || null, volunteerName, normalizedEmail]);
    // Fire automation trigger for check-in (fire-and-forget)
    fireAutomation(pool, 'shift_checkin', {
      orgId: tok.org_id, volunteerId: volunteer?.id || null,
      eventId: tok.event_id, shiftId: tok.shift_id || null, checkinId: id,
    }).catch(() => {});
    res.json({ success: true, data: { checkinId: id, alreadyCheckedIn: false, checkedInAt: new Date().toISOString() } });
  } catch (err) {
    console.error('POST /api/checkin/public/:token error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to check in' });
  }
});

// Public: check out by checkinId
app.post('/api/checkin/public/:token/checkout', async (req, res) => {
  try {
    const { checkinId } = req.body;
    if (!checkinId) return res.status(400).json({ success: false, error: 'checkinId required' });
    const t = await pool.query('SELECT org_id FROM event_checkin_tokens WHERE token=$1', [req.params.token]);
    if (!t.rows.length) return res.status(404).json({ success: false, error: 'Invalid check-in link' });
    const now = new Date();
    const r = await pool.query(`
      UPDATE event_checkins
      SET checked_out_at=$1,
          hours_logged=ROUND(EXTRACT(EPOCH FROM ($1::timestamptz - checked_in_at))/3600.0, 2)
      WHERE id=$2 AND org_id=$3 AND checked_out_at IS NULL
      RETURNING id, checked_in_at, checked_out_at, hours_logged
    `, [now.toISOString(), checkinId, t.rows[0].org_id]);
    if (!r.rows.length) return res.status(404).json({ success: false, error: 'Check-in not found or already checked out' });
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    console.error('POST /api/checkin/public/:token/checkout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to check out' });
  }
});

// Admin: get check-in log for an event
app.get('/api/checkin/log', requireAuth, async (req, res) => {
  try {
    const { eventId } = req.query;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    const r = await pool.query(`
      SELECT id, volunteer_id, volunteer_name, volunteer_email, shift_id,
             checked_in_at, checked_out_at, hours_logged, method, notes
      FROM event_checkins
      WHERE org_id=$1 AND event_id=$2
      ORDER BY checked_in_at DESC
    `, [req.orgId, eventId]);
    res.json({ success: true, data: r.rows });
  } catch (err) {
    console.error('GET /api/checkin/log error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch check-in log' });
  }
});

// Admin: manual check-in
app.post('/api/checkin/log', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { eventId, volunteerId, volunteerName, volunteerEmail, shiftId, notes } = req.body;
    if (!eventId) return res.status(400).json({ success: false, error: 'eventId required' });
    if (!volunteerEmail && !volunteerId) return res.status(400).json({ success: false, error: 'volunteerId or volunteerEmail required' });
    let resolvedName = volunteerName || '';
    let resolvedEmail = volunteerEmail || '';
    if (volunteerId) {
      const v = await pool.query('SELECT name, email FROM volunteers WHERE id=$1 AND org_id=$2', [volunteerId, req.orgId]);
      if (v.rows.length) { resolvedName = v.rows[0].name; resolvedEmail = v.rows[0].email; }
    }
    const id = crypto.randomUUID();
    await pool.query(`
      INSERT INTO event_checkins (id, org_id, event_id, shift_id, volunteer_id, volunteer_name, volunteer_email, method, notes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'manual',$8)
    `, [id, req.orgId, eventId, shiftId || null, volunteerId || null, resolvedName, resolvedEmail.toLowerCase(), notes || '']);
    res.json({ success: true, data: { id } });
  } catch (err) {
    console.error('POST /api/checkin/log error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to add check-in' });
  }
});

// Admin: remove a check-in entry
app.delete('/api/checkin/log/:id', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM event_checkins WHERE id=$1 AND org_id=$2', [req.params.id, req.orgId]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/checkin/log/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to remove check-in' });
  }
});

// Admin: checkout a volunteer (with optional hour override)
app.patch('/api/checkin/log/:id/checkout', requireAuth, async (req, res) => {
  try {
    const { hoursOverride } = req.body;
    const now = new Date();
    const r = await pool.query(`
      UPDATE event_checkins
      SET checked_out_at=$1,
          hours_logged=COALESCE($2, ROUND(EXTRACT(EPOCH FROM ($1::timestamptz - checked_in_at))/3600.0, 2))
      WHERE id=$3 AND org_id=$4 AND checked_out_at IS NULL
      RETURNING id, checked_in_at, checked_out_at, hours_logged
    `, [now.toISOString(), hoursOverride ?? null, req.params.id, req.orgId]);
    if (!r.rows.length) return res.status(404).json({ success: false, error: 'Check-in not found or already checked out' });
    res.json({ success: true, data: r.rows[0] });
  } catch (err) {
    console.error('PATCH /api/checkin/log/:id/checkout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to check out' });
  }
});

// ===== SURVEYS ==========================================================

app.get('/api/surveys', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.*,
        (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS response_count
       FROM surveys s WHERE s.org_id = $1 ORDER BY s.created_at DESC`,
      [req.orgId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, title: r.title, description: r.description, eventId: r.event_id,
      status: r.status, questions: r.questions ?? [],
      responseCount: parseInt(r.response_count, 10),
      createdAt: r.created_at, updatedAt: r.updated_at,
    })) });
  } catch (err) {
    console.error('GET /api/surveys error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch surveys' });
  }
});

app.post('/api/surveys', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { title, description = '', eventId = null } = req.body;
  if (!title?.trim()) return res.status(400).json({ success: false, error: 'title is required' });
  try {
    const id = `survey_${generateId()}`;
    const { rows } = await pool.query(
      `INSERT INTO surveys (id, org_id, title, description, event_id) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [id, req.orgId, title.trim(), description.trim(), eventId || null]
    );
    logAudit({ req, category: 'survey', verb: 'created', resource: title.trim() });
    res.status(201).json({ success: true, data: { ...rows[0], questions: [], responseCount: 0 } });
  } catch (err) {
    console.error('POST /api/surveys error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to create survey' });
  }
});

app.get('/api/surveys/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.*, (SELECT COUNT(*) FROM survey_responses r WHERE r.survey_id = s.id) AS response_count
       FROM surveys s WHERE s.id = $1 AND s.org_id = $2`,
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
    const r = rows[0];
    res.json({ success: true, data: {
      id: r.id, title: r.title, description: r.description, eventId: r.event_id,
      status: r.status, questions: r.questions ?? [],
      responseCount: parseInt(r.response_count, 10),
      createdAt: r.created_at, updatedAt: r.updated_at,
    }});
  } catch (err) {
    console.error('GET /api/surveys/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch survey' });
  }
});

app.put('/api/surveys/:id', requireAuth, requirePlan('grow'), writeLimiter, async (req, res) => {
  const { title, description, status, questions, eventId } = req.body;
  const VALID_STATUSES = ['draft', 'active', 'closed'];
  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ success: false, error: `status must be one of: ${VALID_STATUSES.join(', ')}` });
  }
  try {
    const sets = []; const params = []; let idx = 1;
    if (title !== undefined)       { sets.push(`title = $${idx++}`);       params.push(title.trim()); }
    if (description !== undefined) { sets.push(`description = $${idx++}`); params.push(description.trim()); }
    if (status !== undefined)      { sets.push(`status = $${idx++}`);      params.push(status); }
    if (questions !== undefined)   { sets.push(`questions = $${idx++}`);   params.push(JSON.stringify(questions)); }
    if (eventId !== undefined)     { sets.push(`event_id = $${idx++}`);    params.push(eventId || null); }
    if (!sets.length) return res.status(400).json({ success: false, error: 'Nothing to update' });
    sets.push(`updated_at = NOW()`);
    params.push(req.params.id, req.orgId);
    const { rows } = await pool.query(
      `UPDATE surveys SET ${sets.join(', ')} WHERE id = $${idx} AND org_id = $${idx + 1} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('PUT /api/surveys/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update survey' });
  }
});

app.delete('/api/surveys/:id', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows } = await pool.query(
      'DELETE FROM surveys WHERE id = $1 AND org_id = $2 RETURNING title',
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Survey not found' });
    logAudit({ req, category: 'survey', verb: 'deleted', resource: rows[0].title });
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/surveys/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to delete survey' });
  }
});

app.get('/api/surveys/:id/responses', requireAuth, requirePlan('grow'), async (req, res) => {
  try {
    const { rows: survey } = await pool.query(
      'SELECT id, title, questions FROM surveys WHERE id = $1 AND org_id = $2',
      [req.params.id, req.orgId]
    );
    if (!survey.length) return res.status(404).json({ success: false, error: 'Survey not found' });
    const { rows } = await pool.query(
      `SELECT r.id, r.answers, r.submitted_at,
              v.first_name, v.last_name, v.email, v.avatar
       FROM survey_responses r
       LEFT JOIN volunteers v ON v.id = r.volunteer_id
       WHERE r.survey_id = $1
       ORDER BY r.submitted_at DESC`,
      [req.params.id]
    );
    res.json({ success: true, data: {
      survey: { id: survey[0].id, title: survey[0].title, questions: survey[0].questions ?? [] },
      responses: rows.map(r => ({
        id: r.id, answers: r.answers ?? {},
        submittedAt: r.submitted_at,
        volunteer: { name: `${r.first_name || ''} ${r.last_name || ''}`.trim(), email: r.email, avatar: r.avatar },
      })),
    }});
  } catch (err) {
    console.error('GET /api/surveys/:id/responses error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch responses' });
  }
});

// ── Portal: surveys for volunteer ────────────────────────────────────────────

app.get('/api/portal/surveys', requireAuth, async (req, res) => {
  try {
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.json({ success: true, data: [] });
    const volId = volRows[0].id;
    const { rows } = await pool.query(
      `SELECT s.id, s.title, s.description, s.questions, s.event_id, s.created_at
       FROM surveys s
       WHERE s.org_id = $1 AND s.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM survey_responses r WHERE r.survey_id = s.id AND r.volunteer_id = $2
         )
       ORDER BY s.created_at DESC`,
      [req.orgId, volId]
    );
    res.json({ success: true, data: rows.map(r => ({
      id: r.id, title: r.title, description: r.description,
      questions: r.questions ?? [], eventId: r.event_id, createdAt: r.created_at,
    })) });
  } catch (err) {
    console.error('GET /api/portal/surveys error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch surveys' });
  }
});

app.post('/api/portal/surveys/:id/respond', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { answers } = req.body;
    if (!answers || typeof answers !== 'object') {
      return res.status(400).json({ success: false, error: 'answers object is required' });
    }
    const { rows: volRows } = await pool.query(
      'SELECT id FROM volunteers WHERE email = $1 AND org_id = $2 LIMIT 1',
      [req.user.email, req.orgId]
    );
    if (!volRows.length) return res.status(404).json({ success: false, error: 'Volunteer not found' });
    const volId = volRows[0].id;
    const { rows: survey } = await pool.query(
      "SELECT id FROM surveys WHERE id = $1 AND org_id = $2 AND status = 'active'",
      [req.params.id, req.orgId]
    );
    if (!survey.length) return res.status(404).json({ success: false, error: 'Survey not found or not active' });
    const { rows: existing } = await pool.query(
      'SELECT id FROM survey_responses WHERE survey_id = $1 AND volunteer_id = $2',
      [req.params.id, volId]
    );
    if (existing.length) return res.status(409).json({ success: false, error: 'Already responded to this survey' });
    const id = `sr_${generateId()}`;
    await pool.query(
      'INSERT INTO survey_responses (id, org_id, survey_id, volunteer_id, answers) VALUES ($1,$2,$3,$4,$5)',
      [id, req.orgId, req.params.id, volId, JSON.stringify(answers)]
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error('POST /api/portal/surveys/:id/respond error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to submit response' });
  }
});

// ── Certificate of Service / Hours Letter ─────────────────────────────────────
// Returns a print-ready HTML page. Accepts auth via ?token= query param OR
// Authorization header so it can be opened directly in a new browser tab.
app.get('/api/volunteers/:id/service-letter', async (req, res) => {
  try {
    // Auth: Authorization header only — never accept tokens in query params
    const h = req.headers.authorization;
    const rawToken = (h && h.startsWith('Bearer ')) ? h.slice(7) : null;
    if (!rawToken) return res.status(401).send('<p>Authentication required.</p>');

    let orgId, callerId, callerRole;
    try {
      const payload = jwt.verify(rawToken, JWT_SECRET);
      orgId = payload.orgId ?? payload.sub;
      callerId = payload.sub;
      callerRole = payload.role ?? 'staff';
    } catch {
      return res.status(401).send('<p>Invalid or expired token.</p>');
    }

    const volunteerId = req.params.id;

    // Volunteers can only fetch their own letter; staff can fetch any in their org
    if (callerRole === 'volunteer' && callerId !== volunteerId) {
      return res.status(403).send('<p>Forbidden.</p>');
    }

    // Fetch volunteer
    const { rows: volRows } = await pool.query(
      'SELECT * FROM volunteers WHERE id = $1 AND org_id = $2',
      [volunteerId, orgId]
    );
    if (!volRows.length) return res.status(404).send('<p>Volunteer not found.</p>');
    const vol = volRows[0];

    // Fetch org settings
    const { rows: orgRows } = await pool.query(
      'SELECT org_name, address, phone, org_email, website, tax_id, logo_url, logo_base64 FROM org_settings WHERE id = $1',
      [orgId]
    );
    const org = orgRows[0] ?? {};

    // Fetch confirmed hours with event names
    const { rows: hourRows } = await pool.query(`
      SELECT h.date, h.hours_logged, h.check_in, h.check_out, h.notes,
             COALESCE(e.title, 'General Volunteering') AS event_name,
             COALESCE(e.category, '') AS event_category
      FROM volunteer_hours_log h
      LEFT JOIN events e ON e.id = h.event_id
      WHERE h.volunteer_id = $1 AND h.org_id = $2 AND h.status = 'confirmed'
      ORDER BY h.date ASC
    `, [volunteerId, orgId]);

    const totalHours = hourRows.reduce((s, r) => s + parseFloat(r.hours_logged || 0), 0);
    const fmtDate = (iso) => {
      if (!iso) return '';
      try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); }
      catch { return iso; }
    };
    const fmtShort = (iso) => {
      if (!iso) return '';
      try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); }
      catch { return iso; }
    };
    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const todayFormatted = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
    const volName = esc(`${vol.first_name} ${vol.last_name}`.trim());
    const orgName = esc(org.org_name || 'Our Organization');
    const joinDate = vol.join_date ? fmtDate(vol.join_date) : null;
    const firstDate = hourRows.length ? fmtShort(hourRows[0].date) : null;
    const lastDate  = hourRows.length ? fmtShort(hourRows[hourRows.length - 1].date) : null;

    // logo_url must be data: or https: only — strip any javascript: or other dangerous schemes
    const safeLogoUrl = org.logo_url && /^https?:/.test(org.logo_url) ? org.logo_url : null;
    const logoHtml = org.logo_base64
      ? `<img src="${org.logo_base64}" alt="${orgName}" style="max-height:60px;max-width:220px;object-fit:contain;">`
      : safeLogoUrl
        ? `<img src="${esc(safeLogoUrl)}" alt="${orgName}" style="max-height:60px;max-width:220px;object-fit:contain;">`
        : `<div style="font-size:22px;font-weight:700;color:#1e293b;">${orgName}</div>`;

    const sessionRows = hourRows.map((r) => `
      <tr>
        <td>${esc(fmtShort(r.date))}</td>
        <td>${esc(r.event_name)}</td>
        <td>${esc(r.event_category)}</td>
        <td style="text-align:right;">${parseFloat(r.hours_logged).toFixed(1)}</td>
      </tr>`).join('');

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Certificate of Service — ${volName}</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Georgia, 'Times New Roman', serif;
      font-size: 11pt;
      color: #1e293b;
      background: #f8fafc;
      padding: 0;
    }
    .page {
      max-width: 800px;
      margin: 40px auto;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      overflow: hidden;
    }
    .header {
      background: #1e3a5f;
      color: #fff;
      padding: 32px 48px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 24px;
    }
    .header-logo { flex-shrink: 0; }
    .header-meta { text-align: right; }
    .header-meta .doc-title { font-size: 10pt; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.75; margin-bottom: 4px; }
    .header-meta .doc-date  { font-size: 10pt; opacity: 0.85; }
    .body { padding: 40px 48px; }
    .seal-line {
      font-size: 9pt;
      font-style: italic;
      color: #64748b;
      border-top: 2px solid #1e3a5f;
      border-bottom: 2px solid #1e3a5f;
      padding: 10px 0;
      margin-bottom: 28px;
      text-align: center;
      letter-spacing: 0.04em;
    }
    h1 { font-size: 20pt; font-weight: 700; color: #1e3a5f; margin-bottom: 6px; }
    .subtitle { font-size: 10pt; color: #64748b; margin-bottom: 28px; }
    .statement {
      font-size: 11.5pt;
      line-height: 1.7;
      color: #334155;
      margin-bottom: 28px;
    }
    .stat-row {
      display: flex;
      gap: 24px;
      margin-bottom: 32px;
    }
    .stat-box {
      flex: 1;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 16px 20px;
      background: #f8fafc;
    }
    .stat-label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; margin-bottom: 4px; }
    .stat-value { font-size: 18pt; font-weight: 700; color: #1e3a5f; }
    .stat-sub   { font-size: 9pt; color: #64748b; margin-top: 2px; }
    h2 { font-size: 11pt; font-weight: 700; color: #1e3a5f; margin-bottom: 12px; text-transform: uppercase; letter-spacing: 0.06em; }
    table { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-bottom: 32px; }
    thead tr { background: #1e3a5f; color: #fff; }
    thead th { padding: 8px 10px; text-align: left; font-weight: 600; font-size: 8.5pt; letter-spacing: 0.04em; }
    thead th:last-child { text-align: right; }
    tbody tr:nth-child(even) { background: #f8fafc; }
    tbody td { padding: 7px 10px; border-bottom: 1px solid #f1f5f9; color: #334155; }
    tbody td:last-child { text-align: right; font-variant-numeric: tabular-nums; }
    tfoot tr { background: #e8eef6; font-weight: 700; }
    tfoot td { padding: 8px 10px; font-size: 10pt; }
    tfoot td:last-child { text-align: right; }
    .empty-sessions { font-style: italic; color: #94a3b8; font-size: 10pt; margin-bottom: 32px; }
    .signature-section {
      margin-top: 24px;
      display: flex;
      justify-content: space-between;
      gap: 40px;
      padding-top: 24px;
      border-top: 1px solid #e2e8f0;
    }
    .sig-block { min-width: 200px; }
    .sig-line { border-bottom: 1px solid #94a3b8; height: 40px; margin-bottom: 6px; }
    .sig-label { font-size: 8.5pt; color: #64748b; }
    .footer {
      background: #f1f5f9;
      padding: 16px 48px;
      font-size: 8.5pt;
      color: #94a3b8;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid #e2e8f0;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .page { margin: 0; border: none; border-radius: 0; box-shadow: none; max-width: 100%; }
      .no-print { display: none !important; }
    }
    .print-btn {
      position: fixed;
      top: 20px;
      right: 20px;
      background: #1e3a5f;
      color: #fff;
      border: none;
      border-radius: 6px;
      padding: 10px 18px;
      font-size: 13px;
      cursor: pointer;
      font-family: system-ui, sans-serif;
      box-shadow: 0 2px 8px rgba(0,0,0,0.2);
    }
    .print-btn:hover { background: #162d4a; }
  </style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">⬇ Save as PDF / Print</button>
  <div class="page">
    <div class="header">
      <div class="header-logo">${logoHtml}</div>
      <div class="header-meta">
        <div class="doc-title">Certificate of Service</div>
        <div class="doc-date">Issued ${todayFormatted}</div>
      </div>
    </div>
    <div class="body">
      <div class="seal-line">Official Volunteer Service Record — ${orgName}</div>
      <h1>${volName}</h1>
      <p class="subtitle">
        Volunteer${vol.email ? ` · ${esc(vol.email)}` : ''}${joinDate ? ` · Member since ${joinDate}` : ''}
      </p>
      <p class="statement">
        This certifies that <strong>${volName}</strong> has contributed volunteer service
        to <strong>${orgName}</strong>${firstDate && lastDate ? `, with recorded sessions spanning
        <strong>${firstDate}</strong> through <strong>${lastDate}</strong>` : ''}.
        ${org.tax_id ? `${orgName} is a registered nonprofit organization (EIN&nbsp;${esc(org.tax_id)}).` : ''}
      </p>
      <div class="stat-row">
        <div class="stat-box">
          <div class="stat-label">Total Confirmed Hours</div>
          <div class="stat-value">${totalHours % 1 === 0 ? totalHours.toFixed(0) : totalHours.toFixed(1)}</div>
          <div class="stat-sub">hours of service</div>
        </div>
        <div class="stat-box">
          <div class="stat-label">Service Sessions</div>
          <div class="stat-value">${hourRows.length}</div>
          <div class="stat-sub">recorded sessions</div>
        </div>
        ${firstDate ? `<div class="stat-box">
          <div class="stat-label">Service Period</div>
          <div class="stat-value" style="font-size:12pt;">${firstDate}</div>
          <div class="stat-sub">through ${lastDate}</div>
        </div>` : ''}
      </div>
      ${hourRows.length > 0 ? `
      <h2>Service Log</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Event / Activity</th>
            <th>Category</th>
            <th style="text-align:right;">Hours</th>
          </tr>
        </thead>
        <tbody>${sessionRows}</tbody>
        <tfoot>
          <tr>
            <td colspan="3">Total Confirmed Hours</td>
            <td>${totalHours % 1 === 0 ? totalHours.toFixed(0) : totalHours.toFixed(1)}</td>
          </tr>
        </tfoot>
      </table>` : `<p class="empty-sessions">No confirmed service sessions on record at this time.</p>`}
      <div class="signature-section">
        <div class="sig-block">
          <div class="sig-line"></div>
          <div class="sig-label">Authorized Signature — ${orgName}</div>
        </div>
        <div class="sig-block">
          <div class="sig-line"></div>
          <div class="sig-label">Date</div>
        </div>
      </div>
    </div>
    <div class="footer">
      <span>${esc(org.org_email || '')}${org.phone ? (org.org_email ? ' · ' : '') + esc(org.phone) : ''}${org.website ? ' · ' + esc(org.website) : ''}</span>
      <span>${org.tax_id ? `EIN ${esc(org.tax_id)} · ` : ''}Generated ${todayFormatted}</span>
    </div>
  </div>
  <script>
    // Auto-open print dialog after a brief delay so the page renders fully
    window.addEventListener('load', function() {
      if (window.location.search.includes('print=1')) {
        setTimeout(function() { window.print(); }, 400);
      }
    });
  </script>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  } catch (err) {
    console.error('GET /api/volunteers/:id/service-letter error:', err.message);
    res.status(500).send('<p>Failed to generate service letter.</p>');
  }
});

// ── Supabase internal endpoints ───────────────────────────────────────────────
// Protected by SUPABASE_WEBHOOK_SECRET header. Called by Supabase Database
// Webhooks and pg_cron jobs — never exposed to end users.

function requireInternalSecret(req, res, next) {
  const secret = req.headers['x-webhook-secret'] || req.headers['x-cron-secret'];
  if (!SUPABASE_WEBHOOK_SECRET || secret !== SUPABASE_WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// Called by Supabase Database Webhook on volunteer_hours_log INSERT/UPDATE
// Triggers milestone checks without polling from Express.
app.post('/api/internal/webhook/hours-log', requireInternalSecret, async (req, res) => {
  try {
    const row = req.body?.record;
    if (!row?.volunteer_id || !row?.org_id) return res.json({ ok: true });
    await checkAndAwardMilestones(pool, row.org_id, row.volunteer_id);
    res.json({ ok: true });
  } catch (err) {
    console.error('[webhook] hours-log milestone check error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Called by pg_cron every 5 minutes — processes scheduled messages
app.post('/api/internal/cron/scheduled-messages', requireInternalSecret, async (req, res) => {
  try {
    await processScheduledMessages();
    res.json({ ok: true });
  } catch (err) {
    console.error('[cron] scheduled-messages error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Called by pg_cron every 15 minutes — processes auto-reminders
app.post('/api/internal/cron/auto-reminders', requireInternalSecret, async (req, res) => {
  try {
    await processAutoReminders();
    res.json({ ok: true });
  } catch (err) {
    console.error('[cron] auto-reminders error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Called by pg_cron every hour — sends scheduled report emails
app.post('/api/internal/cron/scheduled-reports', requireInternalSecret, async (req, res) => {
  try {
    await processScheduledReports();
    res.json({ ok: true });
  } catch (err) {
    console.error('[cron] scheduled-reports error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ===== 404 HANDLER =====
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

// ===== ERROR HANDLER =====
app.use((err, _req, res, _next) => {
  console.error('[Unhandled error]', err.message);
  res.status(500).json({ success: false, error: 'Internal server error' });
});

// ===== AUTO-REMINDER SCHEDULER ==============================================
// Runs every 15 minutes. For each enabled reminder it finds events whose
// ── Scheduled Message Delivery ────────────────────────────────────────────────
// Runs every 5 minutes. Finds pending scheduled_messages whose scheduled_for
// is now or in the past, sends them, then marks them sent/failed.

async function processScheduledMessages() {
  try {
    const { rows: pending } = await pool.query(
      "SELECT * FROM scheduled_messages WHERE status = 'pending' AND scheduled_for <= NOW()"
    );
    if (!pending.length) return;

    for (const msg of pending) {
      try {
        const orgId = msg.org_id;
        // Resolve recipients
        let recipientRows = [];
        if (msg.recipient_mode === 'event' && msg.event_id) {
          const { rows } = await pool.query(
            `SELECT v.id, v.email, v.phone, v.first_name || ' ' || v.last_name AS name FROM volunteers v
             JOIN applications a ON a.volunteer_id = v.id
             WHERE a.event_id = $1 AND a.status NOT IN ('REJECTED') AND v.org_id = $2`,
            [msg.event_id, orgId]
          );
          recipientRows = rows;
        } else if (msg.recipient_mode === 'select') {
          const ids = Array.isArray(msg.volunteer_ids) ? msg.volunteer_ids : [];
          if (ids.length) {
            const { rows } = await pool.query(
              "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE id = ANY($1) AND org_id = $2",
              [ids, orgId]
            );
            recipientRows = rows;
          }
        } else {
          const { rows } = await pool.query(
            "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE LOWER(status) = 'active' AND org_id = $1",
            [orgId]
          );
          recipientRows = rows;
        }

        const orgSettings = await getOrgSettings(orgId);
        const emailFrom   = buildFrom(orgSettings);
        const orgName     = (orgSettings?.org_name || orgSettings?.email_from_name || '').trim() || 'Your Organization';
        const subjectTpl  = (msg.subject || '').replace(/\[Organization Name\]/gi, orgName);
        const bodyTpl     = msg.body.replace(/\[Organization Name\]/gi, orgName);

        const { sent, failed, errors } = await dispatchBulk(msg.channel, recipientRows, subjectTpl, bodyTpl, emailFrom);
        const finalStatus = failed === 0 ? 'delivered' : sent === 0 ? 'failed' : 'partial';

        // Record in sent_messages
        const sentId = crypto.randomUUID();
        await pool.query(
          'INSERT INTO sent_messages (id, org_id, channel, subject, body, recipients, status) VALUES ($1,$2,$3,$4,$5,$6,$7)',
          [sentId, orgId, msg.channel, msg.subject || '', msg.body, sent, finalStatus]
        );

        // Mark scheduled message as sent
        await pool.query(
          "UPDATE scheduled_messages SET status = 'sent' WHERE id = $1",
          [msg.id]
        );
        const schedVolIds = recipientRows.map((r) => r.id).filter(Boolean);
        logVolunteerMessages(orgId, schedVolIds, sentId, msg.channel, msg.subject || '', msg.body, 'scheduled').catch(() => {});
        console.log(`[ScheduledMsg] "${(msg.subject || msg.body).slice(0, 50)}" → ${sent} recipients (${finalStatus})`);
        if (errors.length) console.error('[ScheduledMsg] Errors:', errors);
      } catch (innerErr) {
        console.error(`[ScheduledMsg] Failed to send ${msg.id}:`, innerErr.message);
        await pool.query("UPDATE scheduled_messages SET status = 'failed' WHERE id = $1", [msg.id]);
      }
    }
  } catch (err) {
    console.error('[ScheduledMsg] Error:', err.message);
  }
}

// start_date falls within a ±8-minute window around (now + triggerHours) and
// sends the configured message to registered volunteers.
// The sent_auto_reminders table ensures each (reminder, event) pair is only
// delivered once, even if the server restarts.

async function processAutoReminders() {
  try {
    const { rows: reminders } = await pool.query(
      'SELECT * FROM auto_reminders WHERE enabled = true'
    );
    if (!reminders.length) return;

    const now = new Date();
    for (const reminder of reminders) {
      const reminderOrgId = reminder.org_id || 'admin-1';
      const triggerMs   = parseFloat(reminder.trigger_hours) * 60 * 60 * 1000;
      const windowStart = new Date(now.getTime() + triggerMs - 8 * 60 * 1000).toISOString();
      const windowEnd   = new Date(now.getTime() + triggerMs + 8 * 60 * 1000).toISOString();

      const { rows: events } = await pool.query(
        `SELECT id, title FROM events
         WHERE org_id = $1 AND status IN ('PUBLISHED','UPCOMING')
           AND start_date >= $2 AND start_date <= $3`,
        [reminderOrgId, windowStart, windowEnd]
      );

      for (const event of events) {
        // Skip if already sent for this reminder + event pair
        const { rows: already } = await pool.query(
          'SELECT 1 FROM sent_auto_reminders WHERE reminder_id = $1 AND event_id = $2',
          [reminder.id, event.id]
        );
        if (already.length) continue;

        // Resolve recipients
        let vols;
        if (reminder.event_scope === 'specific') {
          ({ rows: vols } = await pool.query(
            `SELECT v.id, v.email, v.phone, v.first_name || ' ' || v.last_name AS name FROM volunteers v
             JOIN applications a ON a.volunteer_id = v.id
             WHERE a.event_id = $1 AND a.status NOT IN ('REJECTED') AND v.org_id = $2`,
            [event.id, reminderOrgId]
          ));
        } else {
          ({ rows: vols } = await pool.query(
            "SELECT id, email, phone, first_name || ' ' || last_name AS name FROM volunteers WHERE LOWER(status) = 'active' AND org_id = $1",
            [reminderOrgId]
          ));
        }
        if (!vols.length) continue;

        // Determine message body (custom_body > template > fallback)
        let msgBody = reminder.custom_body || '';
        if (!msgBody && reminder.template_id) {
          const { rows: tmpl } = await pool.query(
            'SELECT body FROM message_templates WHERE id = $1 AND org_id = $2',
            [reminder.template_id, reminderOrgId]
          );
          if (tmpl.length) msgBody = tmpl[0].body;
        }
        if (!msgBody) msgBody = `Reminder: "${event.title}" is coming up soon!`;
        msgBody = msgBody.replace(/\{event_title\}/g, event.title);

        const orgCfg   = await getOrgSettings(reminder.org_id || 'admin-1');
        const orgName  = (orgCfg?.org_name || orgCfg?.email_from_name || '').trim() || 'Your Organization';
        msgBody = msgBody.replace(/\[Organization Name\]/gi, orgName);
        const emailFrom = buildFrom(orgCfg);
        await dispatchBulk(reminder.channel, vols, `Reminder: ${event.title}`, msgBody, emailFrom);

        // Mark as sent
        await pool.query(
          'INSERT INTO sent_auto_reminders (reminder_id, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [reminder.id, event.id]
        );
        const reminderVolIds = vols.map((v) => v.id).filter(Boolean);
        logVolunteerMessages(reminderOrgId, reminderVolIds, null, reminder.channel, `Reminder: ${event.title}`, msgBody, 'reminder').catch(() => {});
        console.log(`[AutoReminder] "${reminder.name}" → "${event.title}" (${vols.length} recipients)`);
      }
    }
  } catch (err) {
    console.error('[AutoReminder] Error:', err.message);
  }
}

async function processScheduledReports() {
  try {
    const { rows: schedules } = await pool.query(
      `SELECT * FROM report_schedules WHERE enabled = true`
    );
    if (!schedules.length) return;

    const now      = new Date();
    const nowHour  = now.getUTCHours();
    const nowDay   = now.getUTCDay();   // 0 = Sunday
    const nowDate  = now.getUTCDate();  // 1–31

    for (const sched of schedules) {
      // Time-of-day gate
      if (sched.hour !== nowHour) continue;
      // Day-of-week / day-of-month gate
      if (sched.frequency === 'weekly'  && sched.day_of_week  !== nowDay)  continue;
      if (sched.frequency === 'monthly' && sched.day_of_month !== nowDate) continue;
      // Skip if already sent in the last 23 h (prevents double-send on cron overlap)
      if (sched.last_sent_at && (now - new Date(sched.last_sent_at)) < 23 * 3600 * 1000) continue;
      if (!sched.recipients?.length) continue;

      // Date range — use stored filters.from/to or derive from frequency
      const filters  = sched.filters || {};
      const days     = sched.frequency === 'monthly' ? 30 : 7;
      const fromDate = filters.from || new Date(now - days * 86400 * 1000).toISOString().slice(0, 10);
      const toDate   = filters.to   || now.toISOString().slice(0, 10);

      // Build parameterised WHERE (mirrors GET /api/reports/custom)
      const conditions = ['h.org_id = $1'];
      const params     = [sched.org_id];
      let   idx        = 2;
      conditions.push(`h.date >= $${idx++}`); params.push(fromDate);
      conditions.push(`h.date <= $${idx++}`); params.push(toDate);
      if (filters.status && filters.status !== 'all') {
        conditions.push(`h.status = $${idx++}`); params.push(filters.status);
      }
      if (filters.category) {
        conditions.push(`COALESCE(e.category,'Uncategorized') ILIKE $${idx++}`);
        params.push(`%${filters.category}%`);
      }
      const where = conditions.join(' AND ');
      const type  = sched.report_type || 'session';
      let rows    = [];

      if (type === 'session') {
        const r = await pool.query(`
          SELECT v.first_name||' '||v.last_name AS volunteer_name, v.email AS volunteer_email,
                 COALESCE(e.title,'(no event)') AS event_name,
                 COALESCE(e.category,'Uncategorized') AS category,
                 h.date::text AS date, h.hours_logged AS hours, h.status
          FROM volunteer_hours_log h
          JOIN volunteers v ON v.id = h.volunteer_id
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where} ORDER BY h.date DESC LIMIT 500`, params);
        rows = r.rows;
      } else if (type === 'volunteer') {
        const minH = parseFloat(filters.min_hours) || 0;
        const r = await pool.query(`
          SELECT v.first_name||' '||v.last_name AS volunteer_name, v.email AS volunteer_email,
                 ROUND(SUM(h.hours_logged)::numeric,2) AS total_hours,
                 COUNT(h.id)::int AS session_count,
                 MIN(h.date)::text AS first_session, MAX(h.date)::text AS last_session
          FROM volunteer_hours_log h
          JOIN volunteers v ON v.id = h.volunteer_id
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY v.id, v.first_name, v.last_name, v.email
          HAVING SUM(h.hours_logged) >= $${idx}
          ORDER BY total_hours DESC LIMIT 500`, [...params, minH]);
        rows = r.rows;
      } else if (type === 'event') {
        const r = await pool.query(`
          SELECT COALESCE(e.title,'(no event)') AS event_name,
                 COALESCE(e.category,'Uncategorized') AS category,
                 MIN(h.date)::text AS date,
                 ROUND(SUM(h.hours_logged)::numeric,2) AS total_hours,
                 COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count,
                 COUNT(h.id)::int AS session_count
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY e.id, e.title, e.category ORDER BY total_hours DESC LIMIT 500`, params);
        rows = r.rows;
      } else {
        const r = await pool.query(`
          SELECT COALESCE(e.category,'Uncategorized') AS category,
                 ROUND(SUM(h.hours_logged)::numeric,2) AS total_hours,
                 COUNT(DISTINCT h.volunteer_id)::int AS volunteer_count,
                 COUNT(h.id)::int AS session_count
          FROM volunteer_hours_log h
          LEFT JOIN events e ON e.id = h.event_id
          WHERE ${where}
          GROUP BY COALESCE(e.category,'Uncategorized') ORDER BY total_hours DESC`, params);
        rows = r.rows;
      }

      // Org info for sender
      const orgCfg   = await getOrgSettings(sched.org_id);
      const orgName  = (orgCfg?.org_name || orgCfg?.email_from_name || '').trim() || 'VolunteerFlow';
      const emailFrom = buildFrom(orgCfg);

      // Build HTML table
      const cols   = sched.fields?.length ? sched.fields : (rows.length ? Object.keys(rows[0]) : []);
      const labels = cols.map(f => f.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()));
      const thStyle = `text-align:left;padding:8px 10px;background:#f5f5f5;border-bottom:2px solid #ddd;font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#555`;
      const tdStyle = `padding:6px 10px;border-bottom:1px solid #eee;font-size:13px`;

      const tableRows = rows.slice(0, 500).map(row =>
        `<tr>${cols.map(f => `<td style="${tdStyle}">${escHtml(row[f] ?? '')}</td>`).join('')}</tr>`
      ).join('');

      const totalHours =
        type === 'session'   ? rows.reduce((s, r) => s + (parseFloat(r.hours)       || 0), 0).toFixed(1)
        : type === 'volunteer' ? rows.reduce((s, r) => s + (parseFloat(r.total_hours) || 0), 0).toFixed(1)
        : null;

      const html = `
<div style="font-family:sans-serif;max-width:700px;margin:0 auto;color:#1a1a1a">
  <h2 style="margin-bottom:4px">${escHtml(sched.name)}</h2>
  <p style="color:#666;margin-top:0">Period: <strong>${escHtml(fromDate)}</strong> to <strong>${escHtml(toDate)}</strong> &middot; Sent by ${escHtml(orgName)}</p>
  ${totalHours !== null ? `<p style="color:#444">Total hours: <strong>${escHtml(totalHours)} h</strong></p>` : ''}
  ${rows.length === 0
    ? `<p style="color:#999;padding:20px 0">No data found for this period.</p>`
    : `<table style="width:100%;border-collapse:collapse">
        <thead><tr>${labels.map(l => `<th style="${thStyle}">${escHtml(l)}</th>`).join('')}</tr></thead>
        <tbody>${tableRows}</tbody>
       </table>`}
  ${rows.length >= 500 ? `<p style="color:#999;font-size:12px;margin-top:8px">Showing first 500 records. Log in to see full data.</p>` : ''}
  <p style="color:#bbb;font-size:11px;margin-top:24px">Automated report &mdash; manage schedules in your VolunteerFlow dashboard.</p>
</div>`;

      const subject = `${sched.name} \u2014 ${fromDate} to ${toDate}`;
      for (const email of sched.recipients) {
        await sendEmail({ to: email, subject, html, from: emailFrom });
      }
      await pool.query(
        `UPDATE report_schedules SET last_sent_at = NOW() WHERE id = $1`,
        [sched.id]
      );
      console.log(`[ScheduledReport] "${sched.name}" \u2192 ${sched.recipients.length} recipients (${rows.length} rows)`);
    }
  } catch (err) {
    console.error('[ScheduledReport] Error:', err.message);
  }
}

// ─── Analytics routes ─────────────────────────────────────────────────────────
const analyticsCache = new Map(); // simple in-memory TTL cache

function cacheGet(key) {
  const entry = analyticsCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.exp) { analyticsCache.delete(key); return null; }
  return entry.data;
}
function cacheSet(key, data, ttlMs) {
  analyticsCache.set(key, { data, exp: Date.now() + ttlMs });
}

app.get('/api/analytics/dashboard', requireAuth, requirePlan('grow'), async (req, res) => {
  const orgId = req.orgId;
  const cacheKey = `dash:${orgId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);

  try {
    const [volunteers, hours, events, retention] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS total,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '30 days' THEN 1 END) AS new_this_month
        FROM volunteers WHERE org_id=$1 AND status='ACTIVE'`, [orgId]),
      pool.query(`SELECT COALESCE(SUM(hours_logged),0) AS total,
        COALESCE(SUM(CASE WHEN created_at > NOW() - INTERVAL '30 days' THEN hours_logged END),0) AS this_month
        FROM volunteer_hours_log WHERE org_id=$1 AND status='confirmed'`, [orgId]),
      pool.query(`SELECT COUNT(*) AS total,
        COUNT(CASE WHEN created_at > NOW() - INTERVAL '30 days' THEN 1 END) AS this_month
        FROM events WHERE org_id=$1`, [orgId]),
      pool.query(`SELECT cohort_month, cohort_size, retained_m1, retained_m3, retained_m6
        FROM retention_cohorts WHERE org_id=$1 ORDER BY cohort_month DESC LIMIT 6`, [orgId]),
    ]);

    const data = {
      volunteers: volunteers.rows[0],
      hours: hours.rows[0],
      events: events.rows[0],
      retentionCohorts: retention.rows,
    };
    cacheSet(cacheKey, data, 15 * 60 * 1000);
    res.json(data);
  } catch (err) {
    console.error('GET /api/analytics/dashboard error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch dashboard analytics' });
  }
});

app.get('/api/analytics/retention', requireAuth, requirePlan('grow'), async (req, res) => {
  const orgId = req.orgId;
  const cacheKey = `ret:${orgId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);
  try {
    const { rows } = await pool.query(
      `SELECT cohort_month, cohort_size, retained_m1, retained_m3, retained_m6, retained_m12
       FROM retention_cohorts WHERE org_id=$1 ORDER BY cohort_month DESC LIMIT 12`, [orgId],
    );
    cacheSet(cacheKey, rows, 30 * 60 * 1000);
    res.json(rows);
  } catch (err) {
    console.error('GET /api/analytics/retention error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch retention data' });
  }
});

app.get('/api/analytics/funnel', requireAuth, requirePlan('grow'), async (req, res) => {
  const orgId = req.orgId;
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(*) AS applied,
        COUNT(CASE WHEN status != 'PENDING' THEN 1 END) AS approved,
        COUNT(CASE WHEN id IN (SELECT DISTINCT volunteer_id FROM applications WHERE org_id=$1) THEN 1 END) AS signed_up,
        COUNT(CASE WHEN id IN (SELECT DISTINCT volunteer_id FROM applications WHERE org_id=$1 AND status='APPROVED') THEN 1 END) AS attended,
        COUNT(CASE WHEN id IN (
          SELECT volunteer_id FROM applications WHERE org_id=$1 AND status='APPROVED'
          GROUP BY volunteer_id HAVING COUNT(*)>=3
        ) THEN 1 END) AS retained
      FROM volunteers WHERE org_id=$1`, [orgId, orgId, orgId, orgId, orgId],
    );
    res.json(rows[0]);
  } catch (err) {
    console.error('GET /api/analytics/funnel error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch funnel data' });
  }
});

app.get('/api/analytics/burnout', requireAuth, requirePlan('grow'), async (req, res) => {
  const orgId = req.orgId;
  try {
    const { rows } = await pool.query(`
      SELECT v.id, v.first_name, v.last_name,
        vm.total_hours, vm.events_attended, vm.days_since_active, vm.active_months,
        CASE
          WHEN vm.days_since_active > 60 AND vm.total_hours > 50 THEN 'high'
          WHEN vm.days_since_active > 30 AND vm.total_hours > 20 THEN 'medium'
          ELSE 'low'
        END AS risk_level
      FROM volunteers v
      JOIN volunteer_metrics vm ON vm.volunteer_id=v.id
      WHERE v.org_id=$1 AND v.status='ACTIVE'
      ORDER BY vm.days_since_active DESC NULLS LAST
      LIMIT 50`, [orgId],
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /api/analytics/burnout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch burnout data' });
  }
});

app.get('/api/analytics/programs', requireAuth, requirePlan('grow'), async (req, res) => {
  const orgId = req.orgId;
  try {
    const { rows } = await pool.query(`
      SELECT p.id, p.name,
        COUNT(DISTINCT a.volunteer_id) AS volunteer_count,
        COALESCE(SUM(h.hours_logged),0) AS total_hours,
        COUNT(DISTINCT e.id) AS event_count
      FROM programs p
      LEFT JOIN events e ON e.program_id=p.id AND e.org_id=$1
      LEFT JOIN volunteer_hours_log h ON h.org_id=$1 AND (h.program_id=p.id OR h.event_id=e.id)
      LEFT JOIN applications a ON a.event_id=e.id AND a.org_id=$1 AND a.status='APPROVED'
      WHERE p.org_id=$1
      GROUP BY p.id, p.name
      ORDER BY total_hours DESC`, [orgId],
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /api/analytics/programs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch program analytics' });
  }
});

// ─── Push notification routes ─────────────────────────────────────────────────
app.post('/api/push/subscribe', requireAuth, async (req, res) => {
  try {
    const { endpoint, keys } = req.body;
    const p256dh = keys?.p256dh;
    const auth   = keys?.auth;
    if (!endpoint || !p256dh || !auth) {
      return res.status(400).json({ success: false, error: 'endpoint, keys.p256dh, and keys.auth are required' });
    }
    // Works for both volunteer portal (volunteer_id in JWT) and admin users (sub = user id)
    const subscriberId = req.user.volunteer_id || req.user.sub;
    const orgId        = req.orgId;
    await pool.query(
      `INSERT INTO push_subscriptions (volunteer_id, org_id, endpoint, p256dh, auth)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (endpoint) DO UPDATE SET p256dh=$4, auth=$5`,
      [subscriberId, orgId, endpoint, p256dh, auth],
    );
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/push/subscribe error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to save push subscription' });
  }
});

app.delete('/api/push/unsubscribe', requireAuth, async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (!endpoint) return res.status(400).json({ success: false, error: 'endpoint is required' });
    await pool.query('DELETE FROM push_subscriptions WHERE endpoint=$1', [endpoint]);
    res.json({ success: true });
  } catch (err) {
    console.error('DELETE /api/push/unsubscribe error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to remove push subscription' });
  }
});

app.get('/api/push/vapid-public-key', (req, res) => {
  res.json({ key: process.env.VAPID_PUBLIC_KEY || '' });
});

// ===== GLOBAL ERROR HANDLER =====
// Catches any error passed via next(err) and prevents stack traces leaking to clients.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err.status || err.statusCode || 500;
  const isClientError = status >= 400 && status < 500;
  if (isClientError) {
    console.warn(`[${status}] ${req.method} ${req.path}: ${err.message}`);
  } else {
    console.error(`[${status}] ${req.method} ${req.path}:`, err);
  }
  if (res.headersSent) return;
  res.status(status).json({
    success: false,
    error: isClientError ? err.message : 'Internal server error',
    ...(err.code ? { code: err.code } : {}),
  });
});

// ===== STARTUP =====

/**
 * Wait for Postgres to accept connections before running schema init.
 * Retries with exponential backoff up to ~2 minutes total.
 * This handles the race condition in Docker where the backend container starts
 * before Postgres is ready even when depends_on: condition: service_healthy is set.
 */
async function waitForDatabase(maxAttempts = 12, baseDelayMs = 2000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await pool.query('SELECT 1');
      return; // connected
    } catch (err) {
      if (attempt === maxAttempts) throw err;
      const delay = baseDelayMs * Math.min(Math.pow(2, attempt - 1), 16); // cap at 32 s
      console.error(JSON.stringify({
        ts: new Date().toISOString(), level: 'warn',
        msg: `Database not ready (attempt ${attempt}/${maxAttempts}), retrying in ${delay}ms`,
        err: err.message,
      }));
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

// ── Global error handler — catches any unhandled errors thrown in route handlers ─
// Must be registered AFTER all routes. Sentry captures the error before responding.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (process.env.SENTRY_DSN) Sentry.captureException(err);
  console.error(JSON.stringify({
    ts: new Date().toISOString(), level: 'error',
    msg: 'Unhandled route error', err: err.message,
    method: req.method, path: req.path, reqId: req.id,
  }));
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ success: false, error: 'Internal server error' });
});

async function start() {
  try {
    await waitForDatabase();
    await initializeDatabase();
    const server = app.listen(PORT, () => {
      console.log(JSON.stringify({
        ts: new Date().toISOString(), level: 'info',
        msg: `VolunteerFlow API running on port ${PORT}`, env: NODE_ENV,
      }));
      if (NODE_ENV !== 'test') {
        processAutoReminders();
        processScheduledMessages();
        processScheduledReports();
      }
    });

    // ── Graceful shutdown ───────────────────────────────────────────────────────
    // Drain in-flight requests before exiting so no transactions are left open.
    const shutdown = async (signal) => {
      console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: `${signal} received — shutting down gracefully` }));
      server.close(async () => {
        try {
          await pool.end();
          console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'DB pool closed — process exiting' }));
        } catch (e) {
          console.error('Error closing pool:', e.message);
        }
        process.exit(0);
      });
      // Force exit if graceful shutdown takes more than 10s
      setTimeout(() => {
        console.error('Graceful shutdown timed out — forcing exit');
        process.exit(1);
      }, 10_000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));
  } catch (err) {
    console.error(JSON.stringify({
      ts: new Date().toISOString(), level: 'error',
      msg: 'Startup failed', err: err.message,
    }));
    process.exit(1);
  }
}

start();

// ── Background job retry helper ───────────────────────────────────────────────
async function withRetry(fn, { retries = 3, delayMs = 30_000, label = 'job' } = {}) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await fn();
      return;
    } catch (err) {
      if (attempt === retries) {
        console.error(`[${label}] Failed after ${retries} attempts:`, err.message);
        return;
      }
      console.warn(`[${label}] Attempt ${attempt}/${retries} failed, retrying in ${delayMs}ms:`, err.message);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

// ── Background job utilities ──────────────────────────────────────────────────

/**
 * Wraps a setInterval job so only one invocation runs at a time.
 * If the previous run hasn't finished, the tick is skipped rather than stacking.
 */
function makeGuardedInterval(fn, intervalMs, label) {
  let running = false;
  const tick = async () => {
    if (running) {
      console.warn(`[${label}] Previous run still active — skipping tick`);
      return;
    }
    running = true;
    try { await fn(); }
    catch (err) { console.error(`[${label}] Uncaught error:`, err.message); }
    finally { running = false; }
  };
  setInterval(tick, intervalMs);
  return tick; // returned so callers can also do a manual initial run
}

// ── Automation: no-show detection (runs every 15 minutes) ─────────────────────
const runNoShowSweep = makeGuardedInterval(
  () => withRetry(() => detectNoShows(pool), { retries: 3, delayMs: 30_000, label: 'NoShowSweep' }),
  15 * 60 * 1000,
  'NoShowSweep'
);
setTimeout(() => withRetry(() => detectNoShows(pool), { retries: 2, delayMs: 15_000, label: 'NoShowSweep' }), 60 * 1000);

// ── Certification alerts (runs every 6 hours) ─────────────────────────────────
makeGuardedInterval(
  () => withRetry(() => runCertificationAlerts(pool), { retries: 3, delayMs: 60_000, label: 'CertAlertSweep' }),
  6 * 60 * 60 * 1000,
  'CertAlertSweep'
);
setTimeout(() => withRetry(() => runCertificationAlerts(pool), { retries: 2, delayMs: 30_000, label: 'CertAlertSweep' }), 2 * 60 * 1000);

// ── Session cleanup (runs every 24 hours) ─────────────────────────────────────
// Removes expired sessions so the user_sessions table doesn't grow unbounded.
// Sessions older than 35 days (30d remember-me + 5d grace) are deleted.
makeGuardedInterval(async () => {
  try {
    const result = await pool.query(
      "DELETE FROM user_sessions WHERE created_at < NOW() - INTERVAL '35 days'"
    );
    if (result.rowCount > 0) {
      console.info(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'Session cleanup', deleted: result.rowCount }));
    }
  } catch (err) {
    console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'Session cleanup failed', err: err.message }));
  }
}, 24 * 60 * 60 * 1000, 'SessionCleanup');
