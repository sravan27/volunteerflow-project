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

const http         = require('http');
const express      = require('express');
const cors         = require('cors');
const helmet       = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const crypto = require('crypto');
const { Server: SocketIOServer } = require('socket.io');
const { generateSecret, generateURI, verifySync } = require('./services/totp');
const Stripe = require('stripe');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const { pool, initializeDatabase, seedOrgMessageTemplates, seedJobNotifRulesForOrg } = require('./db');
const { dispatchBulk, dispatchJobNotif, buildFrom, sendEmail, sendSms } = require('./mailer');
const { normalizeNotifyEmails, resolveNotifyRecipients } = require('./lib/notifyRecipients');
const { buildVettingPatch } = require('./lib/vettingPatch');
const createStaffRouter = require('./staff/index');
const createAuthRouter       = require('./routes/auth');
const createNonprofitRouter  = require('./routes/nonprofit');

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
      // Always warn — never fatal. Webhook handlers reject bad signatures at
      // call time; failing startup just blocks every deploy without adding security.
      console.warn(`WARNING: ${key} is still set to the placeholder value from .env.example — ${feature} will not work.`);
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

const AVATAR_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (AVATAR_MIME_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('Only JPEG, PNG, and WebP images are allowed'));
  },
});

// ── Supabase internal secret (webhooks + pg_cron HTTP calls) ──────────────────
const SUPABASE_WEBHOOK_SECRET = process.env.SUPABASE_WEBHOOK_SECRET || '';

// ── Stripe ────────────────────────────────────────────────────────────────────
const STRIPE_SECRET_KEY      = process.env.STRIPE_SECRET_KEY || '';
const STRIPE_WEBHOOK_SECRET  = process.env.STRIPE_WEBHOOK_SECRET || '';
const stripe = STRIPE_SECRET_KEY ? new Stripe(STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' }) : null;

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

const app        = express();
const httpServer = http.createServer(app);
const io         = new SocketIOServer(httpServer, {
  cors: {
    // EXACT_ORIGINS and ORIGIN_PATTERNS are defined below at startup;
    // by the time any connection arrives all sync init has completed.
    origin(origin, cb) {
      if (!origin) return cb(null, true);
      if (EXACT_ORIGINS.includes(origin)) return cb(null, true);
      if (ORIGIN_PATTERNS.some(p => p.test(origin))) return cb(null, true);
      cb(new Error(`CORS: origin '${origin}' not allowed`));
    },
    credentials: true,
  },
  // Prefer WebSocket; fall back to long-polling only if needed
  transports: ['websocket', 'polling'],
});
const PORT     = process.env.PORT || 3001;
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

// CORS_ORIGIN may be a single origin or a comma-separated list of allowed origins.
// Entries may include a leading '*' wildcard for subdomain matching.
// e.g. CORS_ORIGIN=https://volunteerflow.us,https://*.vercel.app,http://localhost:3000
if (!process.env.CORS_ORIGIN) {
  if (NODE_ENV === 'production') {
    console.error('FATAL: CORS_ORIGIN must be set in production.');
    process.exit(1);
  } else {
    console.warn('WARNING: CORS_ORIGIN not set, defaulting to http://localhost:3000 (development only)');
  }
}
const _rawOrigins = (process.env.CORS_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);
// Split into exact origins and wildcard patterns (entries containing *)
const EXACT_ORIGINS = _rawOrigins.filter(o => !o.includes('*'));
const ORIGIN_PATTERNS = _rawOrigins
  .filter(o => o.includes('*'))
  // Escape regex special chars except *, then replace * with .+ (matches any subdomain/path segment)
  .map(o => new RegExp('^' + o.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.+') + '$'));
// CORS_ALLOW_VERCEL_PREVIEW=true allows all *.vercel.app origins without editing CORS_ORIGIN
const ALLOW_VERCEL_PREVIEW = process.env.CORS_ALLOW_VERCEL_PREVIEW === 'true';
console.log(`[CORS] Allowed origins: ${EXACT_ORIGINS.join(', ')||'(none)'}${ORIGIN_PATTERNS.length ? ` + ${ORIGIN_PATTERNS.length} pattern(s)` : ''}${ALLOW_VERCEL_PREVIEW ? ' + *.vercel.app (CORS_ALLOW_VERCEL_PREVIEW)' : ''}`);

app.use(cors({
  origin(origin, callback) {
    // Allow requests with no Origin header (server-to-server, curl, Postman)
    if (!origin) return callback(null, true);
    if (EXACT_ORIGINS.includes(origin)) return callback(null, true);
    if (ORIGIN_PATTERNS.some(p => p.test(origin))) return callback(null, true);
    if (ALLOW_VERCEL_PREVIEW && origin.endsWith('.vercel.app')) return callback(null, true);
    const err = new Error(`CORS: origin '${origin}' not allowed`);
    err.status = 403;
    callback(err);
  },
  credentials: true,
}));
app.use(cookieParser());

// QR branding templates may include a base64-inlined logo data URL up to ~2MB
// (see staff/qrBranding.js — `logoUrl` is clamped to 2,000,000 chars).
// Mount a larger parser for this path BEFORE the global one; body-parser
// skips re-parsing once req._body is set, so the global limit becomes a no-op
// here. Webhooks live on other paths and still get the global parser's verify
// hook (rawBody) intact.
app.use('/api/staff/qr-branding', express.json({ limit: '4mb' }));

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
// Tighter limiter for dashboard read endpoints (each request runs 5 SQL queries)
const dashboardLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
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
const { requireAuth, requireAdmin, requirePlan, requireOrgContext, requireActiveSubscription } = createMiddleware(pool);
const createApprovalsRouter    = require('./routes/approvals');
const createSecurityRouter     = require('./routes/security');
const { createAutomationsRouter } = require('./routes/automations');
const { fireAutomation, detectNoShows } = require('./services/automationEngine');
const { createCertificationsRouter } = require('./routes/certifications');
const { runCertificationAlerts } = require('./services/certificationEngine');
const { checkAndFireOverdueSteps, checkAndRequestTestimonials } = require('./services/onboardingDrip');
const { createSchedulingRouter } = require('./routes/scheduling');
const createDashboardRouter    = require('./routes/dashboard');
const createOnboardingRouter   = require('./routes/onboarding');
const createReportsRouter      = require('./routes/reports');
const createApplicationsRouter = require('./routes/applications');
const createFilesRouter        = require('./routes/files');
const createBillingRouter      = require('./routes/billing');
const billingService           = require('./services/billing.service');
const createMessagesRouter     = require('./routes/messages');
const { createChatRouter, createPortalChatRouter, setupChatSocket } = require('./routes/chat');
const createPortalRouter             = require('./routes/portal');
const createTeamRouter               = require('./routes/team');
const createRolesRouter              = require('./routes/roles');
const createLocationsRouter          = require('./routes/locations');
const createTrainingRouter           = require('./routes/training');
const createPeopleRouter             = require('./routes/people');
const createDataRouter               = require('./routes/data');
const createVolunteersRouter         = require('./routes/volunteers');
const createHoursRouter              = require('./routes/hours');
const createProgramsRouter           = require('./routes/programs');
const createBackgroundChecksRouter   = require('./routes/background-checks');
const createEventsRouter             = require('./routes/events');
const createSettingsRouter           = require('./routes/settings');
const createQrRouter                 = require('./routes/qr');
const createOrgSettingsRouter        = require('./routes/org-settings');
const createIncidentsRouter          = require('./routes/incidents');
const createBadgesRouter             = require('./routes/badges');
const createWaiversRouter            = require('./routes/waivers');
const createAnnouncementsRouter      = require('./routes/announcements');
const createForumRouter              = require('./routes/forum');
const createSwapRequestsRouter       = require('./routes/swap-requests');
const createMilestonesRouter         = require('./routes/milestones');
const createPushRouter               = require('./routes/push');
const createInternalRouter           = require('./routes/internal');
const createEventAddonsRouter        = require('./routes/event-addons');
const { ADDON_PRICES }               = require('./config/addons');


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
    hoursContributed: r.hours_contributed ?? 0,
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
    chatEnabled: r.chat_enabled ?? false,
    chatArchiveHours: r.chat_archive_hours ?? 24,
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
    vettingStage: r.vetting_stage ?? 'applied',
    rating: r.rating ?? null,
    flagged: r.flagged ?? false,
    notes: Array.isArray(r.notes) ? r.notes : [],
    volunteerId: r.volunteer_id ?? null,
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
  'chatEnabled','chatArchiveHours',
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
  chatEnabled: 'chat_enabled', chatArchiveHours: 'chat_archive_hours',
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

// ── Staff alert socket namespace ───────────────────────────────────────────────
// Separate namespace avoids conflict with the chat socket middleware.
// Declared BEFORE createAuthRouter so staffNs is defined when passed as io: staffNs.
const staffNs = io.of('/staff');
staffNs.use((socket, next) => {
  const cookieHeader = socket.handshake.headers.cookie || '';
  const match = /vf_staff_token=([^;]+)/.exec(cookieHeader);
  const rawToken = match?.[1];
  let token = null;
  try { token = rawToken ? decodeURIComponent(rawToken) : null; } catch { token = rawToken; }
  if (!token) return next(new Error('Staff authentication required'));
  try {
    const payload = jwt.verify(token, process.env.STAFF_JWT_SECRET);
    socket.staffId = payload.staffId;
    socket.permissions = payload.permissions || [];
    next();
  } catch {
    next(new Error('Invalid or expired staff token'));
  }
});
staffNs.on('connection', (socket) => {
  socket.join('staff');
});

// Block expired-trial users from all data routes. Auth/billing/onboarding are exempt.
// NOTE: mounted at /api, so req.path is relative — '/auth/...' not '/api/auth/...'
app.use('/api', (req, res, next) => {
  const exempt = ['/auth', '/billing', '/onboarding', '/portal', '/public', '/push', '/staff'];
  if (exempt.some(p => req.path.startsWith(p))) return next();
  requireActiveSubscription(req, res, next);
});

// ===== AUTH ROUTES (mounted via routes/auth.js) =====
app.use('/api/auth', createAuthRouter({ pool, requireAuth, writeLimiter, seedOrgMessageTemplates, io: staffNs, stripe }));
app.use('/api', createNonprofitRouter({ pool, supabase, SUPABASE_BUCKET }));

// ===== CHAT REST + SOCKET.IO =====
app.use('/api/chat',        createChatRouter({ pool, requireAuth }));
app.use('/api/portal/chat', createPortalChatRouter({ pool, requireAuth }));
setupChatSocket(io, pool);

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

// ===== ROUTE-FILE MOUNTS =====
app.use('/api/billing',      createBillingRouter({ pool, requireAuth, stripe, STRIPE_WEBHOOK_SECRET, PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, getPayPalAccessToken, verifyPayPalSubscription, PAYPAL_API_BASE, io: staffNs, billingService, supabase, SUPABASE_BUCKET, sendEmail }));
app.use('/api',              createReportsRouter({ pool, requireAuth, parseIntParam }));
app.use('/api/applications', createApplicationsRouter({ pool, requireAuth, requirePlan, dispatchJobNotif, fireWebhooks, fireChatNotifications }));
app.use('/api',              createFilesRouter({ pool, requireAuth, requirePlan, upload, supabase, SUPABASE_BUCKET, storageEnabled }));
app.use('/api/dashboard',    dashboardLimiter, createDashboardRouter({ pool, requireAuth }));
app.use('/api/onboarding',   createOnboardingRouter({ pool, requireAuth }));
app.use('/api/messages',     createMessagesRouter({ pool, requireAuth, requirePlan, writeLimiter, dispatchBulk, buildFrom, sendEmail, getOrgSettings, logVolunteerMessages, fireWebhooks, fireChatNotifications, seedOrgMessageTemplates, seedJobNotifRulesForOrg }));
app.use('/api/tickets',          require('./routes/tickets')({ pool, requireAuth }));
app.use('/api/training',         createTrainingRouter({ pool, requireAuth, writeLimiter, generateId, logAudit, jsn }));
app.use('/api',                  createPeopleRouter({ pool, requireAuth, requirePlan, writeLimiter, logAudit }));
app.use('/api',                  createDataRouter({ pool, requireAuth, requireAdmin, generateId, logAudit, io: staffNs }));
app.use('/api/volunteers',       createVolunteersRouter({ pool, requireAuth, requirePlan, writeLimiter, parseIntParam, generateId, mapVolunteer, logAudit, fireWebhooks, fireChatNotifications, fireCrmSync, fireQboVendorSync, jsn, pick, buildSet, storageEnabled, supabase, SUPABASE_BUCKET, VOLUNTEER_STATUSES, VOLUNTEER_UPDATABLE, VOLUNTEER_COL_MAP, VOLUNTEER_JSONB, sendEmail, buildFrom, getOrgSettings }));
app.use('/api/hours',            createHoursRouter({ pool, requireAuth, requirePlan, checkAndAwardMilestones, fireWebhooks, fireChatNotifications, fireQboBillSync }));
app.use('/api/programs',         createProgramsRouter({ pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit }));
app.use('/api',                  createBackgroundChecksRouter({ pool, requireAuth, requirePlan, writeLimiter, logAudit, getOrgSettings, buildFrom, sendEmail, escHtml }));
app.use('/api/events',           createEventsRouter({ pool, requireAuth, parseIntParam, generateId, mapEvent, mapApplication, logAudit, fireWebhooks, fireChatNotifications, fireAutomation, getOrgSettings, buildFrom, dispatchBulk, jsn, pick, buildSet, writeLimiter, EVENT_STATUSES, EVENT_UPDATABLE, EVENT_COL_MAP, EVENT_JSONB, withShiftCounts, generateRecurringDates }));
app.use('/api',                  createSettingsRouter({ pool, requireAuth, writeLimiter }));
app.use('/api/qr',               createQrRouter({ pool, requireAuth, writeLimiter, requirePlan, logAudit, BACKEND_PUBLIC_URL }));
app.use('/api',                  createOrgSettingsRouter({ pool, requireAuth, writeLimiter, logAudit, getOrgSettings, buildFrom, NODE_ENV: process.env.NODE_ENV }));
app.use('/api',                  createIncidentsRouter({ pool, requireAuth, requirePlan, writeLimiter, logAudit, getOrgSettings, upload, storageEnabled, supabase, SUPABASE_BUCKET }));
app.use('/api/badges',           createBadgesRouter({ pool, requireAuth, requirePlan, logAudit, buildSet }));
app.use('/api/waivers',          createWaiversRouter({ pool, requireAuth, requirePlan, generateId, logAudit }));
app.use('/api/audit',            require('./routes/audit')({ pool, requireAuth, requirePlan }));
app.use('/api/announcements',    createAnnouncementsRouter({ pool, requireAuth, generateId, logAudit, mapAnnouncement }));
app.use('/api/forum',            createForumRouter({ pool, requireAuth, requireAdmin, writeLimiter, logAudit }));
app.use('/api/swap-requests',    createSwapRequestsRouter({ pool, requireAuth, generateId, logAudit, writeLimiter }));
app.use('/api/surveys',          require('./routes/surveys')({ pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit }));
app.use('/api',                  createMilestonesRouter({ pool, requireAuth, MILESTONE_DEFS, checkAndAwardMilestones }));
app.use('/api/push',             createPushRouter({ pool, requireAuth }));
app.use('/api/internal',         createInternalRouter({ pool, requireInternalSecret, checkAndAwardMilestones, processScheduledMessages, processAutoReminders, processScheduledReports }));
app.use('/api/event-addons',     createEventAddonsRouter({ pool, requireAuth, generateId, ADDON_PRICES, stripe, ADDON_STRIPE_WEBHOOK_SECRET: process.env.ADDON_STRIPE_WEBHOOK_SECRET || '', getPayPalAccessToken, PAYPAL_API_BASE, logAudit, jsn }));

// Settings sub-page stubs — empty 200s for endpoints whose backends are not
// yet implemented, so the Settings tabs render cleanly instead of 404'ing in
// the browser console. See routes/settings-stubs.js for scope and rationale.
app.use('/api',                  require('./routes/settings-stubs')({ requireAuth }));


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




// Danger zone: wipe all application records

// Danger zone: wipe entire org data

// ===== STAFF ROUTER =====
app.use('/api/staff', createStaffRouter(pool, staffNs));

// ===== NEWLY EXTRACTED ROUTERS (Phase Final) =====
app.use('/api/portal', createPortalRouter({ pool, requireAuth, writeLimiter, generateId, supabase, SUPABASE_BUCKET, upload, sendEmail, buildFrom, getOrgSettings, fireWebhooks, fireChatNotifications, dispatchJobNotif, logAudit, jsn, escHtml, MILESTONE_DEFS, avatarUpload, loginLimiter }));
app.use('/api/team', createTeamRouter({ pool, requireAuth, requireAdmin, requirePlan, writeLimiter, generateId, logAudit, sendEmail, buildFrom, getOrgSettings }));
app.use('/api/roles', createRolesRouter({ pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit }));
app.use('/api/locations', createLocationsRouter({ pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit }));

// ===== VOLUNTEERS CRUD =====

// Returns all unique tags used by this org's volunteers (for autocomplete/filtering)







// ===== HOURS LOG =====


const HOURS_STATUSES = ['pending', 'confirmed', 'rejected'];




// Grant report — aggregated hours summary for a date range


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

// ── Initiate a background check invite (Checkr or Sterling) ──────────────────

// ── Get background check status for a volunteer ───────────────────────────────

// ── On-demand refresh — pull latest from provider API ────────────────────────

// ── Checkr webhook — receives status updates from Checkr ─────────────────────
const CHECKR_WEBHOOK_SECRET = process.env.CHECKR_WEBHOOK_SECRET;

// ── Sterling webhook ──────────────────────────────────────────────────────────
const STERLING_WEBHOOK_SECRET = process.env.STERLING_WEBHOOK_SECRET;

// ── BGC integration config endpoints ─────────────────────────────────────────
const STERLING_CFG_SECRETS = ['apiKey'];




// ── Live package catalog from the active provider ─────────────────────────────

// ── Expiring background checks ────────────────────────────────────────────────

// ── Full report details from provider ─────────────────────────────────────────

// ── BGC run history for a volunteer ───────────────────────────────────────────

// ── Bulk invite — send background checks to multiple volunteers ───────────────

// ── Re-run — clear existing data and send a fresh invitation ─────────────────

// ── Adverse action workflow (FCRA compliance) ─────────────────────────────────
// Pre-adverse: must be sent before taking adverse action; starts the 5-business-day window

// Final adverse action: sent after 5-business-day waiting period

// ===== PROGRAMS CRUD =====





// ===== EVENTS CRUD =====
const EVENTS_LIST_SQL = `
  SELECT e.*,
    (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
    (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id) AS application_count
  FROM events e
`;







// ── Suggested volunteers for an event (skills/interest matching) ───────────────


// ── Orientation sessions (org-level templates) ────────────────────────────────

function mapOrientationSession(r) {
  return { id: r.id, title: r.title, description: r.description, isRequired: r.is_required, sortOrder: r.sort_order, createdAt: r.created_at };
}

function mapOrientationRecord(r) {
  return { id: r.id, sessionId: r.session_id || null, title: r.title, attendedDate: r.attended_date, notes: r.notes, createdAt: r.created_at };
}





// ── Volunteer orientation records ─────────────────────────────────────────────





// ── Volunteer references ───────────────────────────────────────────────────────

function mapRef(r) {
  return {
    id: r.id, name: r.name, relationship: r.relationship,
    email: r.email, phone: r.phone, status: r.status,
    notes: r.notes, createdAt: r.created_at,
    contactedAt: r.contacted_at || null, completedAt: r.completed_at || null,
  };
}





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




// ── Modules ───────────────────────────────────────────────────────────────────




// ── Completions ───────────────────────────────────────────────────────────────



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

// POST /api/training/assignments — body: { courseId, people: [{id, name, type}], dueDate? }

// DELETE /api/training/assignments/:id

// ── Section Progress ─────────────────────────────────────────────────────────

// GET /api/training/section-progress?courseId=X&volunteerId=Y

// POST /api/training/section-progress

// ─── Members ──────────────────────────────────────────────────────────────────


// ─── Employees ────────────────────────────────────────────────────────────────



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
    notifyEmails: typeof r.notify_emails === 'string' ? JSON.parse(r.notify_emails) : (r.notify_emails ?? []),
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
    const { name, description, questions, status, notifyEmails } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const notify = normalizeNotifyEmails(notifyEmails);
    if (notify.hadInvalid) {
      return res.status(400).json({ success: false, error: 'notifyEmails contains an invalid email address' });
    }
    const id = generateId();
    const { rows } = await pool.query(
      'INSERT INTO application_templates (id, org_id, name, description, questions, status, notify_emails) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *',
      [
        id,
        req.orgId,
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        JSON.stringify(notify.emails),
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
    const { name, description, questions, status, notifyEmails } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ success: false, error: 'name is required' });
    }
    const notify = normalizeNotifyEmails(notifyEmails);
    if (notify.hadInvalid) {
      return res.status(400).json({ success: false, error: 'notifyEmails contains an invalid email address' });
    }
    const { rows } = await pool.query(
      'UPDATE application_templates SET name=$1, description=$2, questions=$3, status=$4, notify_emails=$5, updated_at=NOW() WHERE id=$6 AND org_id=$7 RETURNING *',
      [
        name.trim().slice(0, 200),
        typeof description === 'string' ? description.trim().slice(0, 1000) : '',
        JSON.stringify(Array.isArray(questions) ? questions : []),
        ['active', 'draft', 'archived'].includes(status) ? status : 'active',
        JSON.stringify(notify.emails),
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

// POST /api/application-templates/:id/invite — email an application link to an external address
app.post('/api/application-templates/:id/invite', requireAuth, writeLimiter, async (req, res) => {
  try {
    const { to, message } = req.body;
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(400).json({ success: false, error: 'A valid recipient email is required' });
    }
    const { rows } = await pool.query(
      "SELECT id, name FROM application_templates WHERE id = $1 AND org_id = $2 AND status = 'active'",
      [req.params.id, req.orgId]
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Template not found' });

    const tmpl = rows[0];
    const appUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/apply?id=${tmpl.id}`;
    const orgRow = await pool.query('SELECT org_name, email_from, email_from_name FROM users WHERE id = $1', [req.user.sub]);
    const org = orgRow.rows[0] || {};
    const from = buildFrom({ org_name: org.org_name, email_from: org.email_from, email_from_name: org.email_from_name });
    const subject = `You're invited to apply: ${tmpl.name}`;
    const body = `${message ? message + '\n\n' : ''}Apply here: ${appUrl}`;

    await sendEmail(to, subject, body, from);
    logAudit({ req, category: 'application', verb: 'invited',
      resource: tmpl.name, detail: `Invite sent to ${to}` });
    res.json({ success: true });
  } catch (err) {
    console.error('POST /api/application-templates/:id/invite error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to send invite' });
  }
});

// ─── Form Submissions ─────────────────────────────────────────────────────────

// Public endpoint — no auth, so volunteers can submit from /apply
// Resolve recipients (form list, else org owner) and email each on a new application.
async function notifyOnApplication(orgId, templateName, submission, notifyEmails) {
  try {
    let ownerEmail = '';
    const ownerRes = await pool.query('SELECT email FROM users WHERE id = $1', [orgId]);
    if (ownerRes.rows.length) ownerEmail = ownerRes.rows[0].email || '';

    const recipients = resolveNotifyRecipients(
      Array.isArray(notifyEmails) ? notifyEmails : [],
      ownerEmail
    );
    if (!recipients.length) return;

    const settingsRes = await pool.query('SELECT * FROM org_settings WHERE id = $1', [orgId]);
    const emailFrom = buildFrom(settingsRes.rows[0] || null);

    const formLabel = templateName || 'application form';
    const subject = `New application: ${submission.name}`;
    const body =
      `A new application was submitted via "${formLabel}".\n\n` +
      `Name:  ${submission.name}\n` +
      `Email: ${submission.email}\n` +
      `Phone: ${submission.phone || '—'}\n\n` +
      `Review it in VolunteerFlow under Applications → Submissions.`;

    for (const to of recipients) {
      try {
        await sendEmail(to, subject, body, emailFrom);
      } catch (err) {
        console.error(`[Notify] failed to email ${to}:`, err.message);
      }
    }
  } catch (err) {
    console.error('[Notify] notifyOnApplication error:', err.message);
  }
}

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
    let templateNotifyEmails = [];
    if (templateId && typeof templateId === 'string') {
      const tRes = await pool.query(
        "SELECT name, org_id, notify_emails FROM application_templates WHERE id = $1 AND status = 'active'",
        [templateId]
      );
      if (tRes.rows.length) {
        templateName = tRes.rows[0].name;
        submissionOrgId = tRes.rows[0].org_id || submissionOrgId;
        const rawNotify = tRes.rows[0].notify_emails;
        templateNotifyEmails = typeof rawNotify === 'string' ? JSON.parse(rawNotify) : (rawNotify ?? []);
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

    // Notify configured recipients (fall back to org owner). Fire-and-forget —
    // a mail failure must never affect the applicant's submission response.
    notifyOnApplication(submissionOrgId, templateName, rows[0], templateNotifyEmails)
      .catch((e) => console.error('[Notify] application notify failed:', e.message));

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
    const { columns, error } = buildVettingPatch(req.body);
    if (error) return res.status(400).json({ success: false, error });
    if (!Object.keys(columns).length) {
      return res.status(400).json({ success: false, error: 'No valid fields to update' });
    }

    const cols = Object.keys(columns);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`);
    const params = cols.map((c) => columns[c]);
    params.push(req.params.id);   // id
    params.push(req.orgId);       // org
    const { rows } = await pool.query(
      `UPDATE form_submissions SET ${sets.join(', ')}
         WHERE id = $${cols.length + 1} AND org_id = $${cols.length + 2} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ success: false, error: 'Submission not found' });

    const sub = rows[0];
    const status = columns.status; // undefined for vetting-only patches

    // When a volunteer submission is approved, create/update their volunteer record
    if (status === 'APPROVED' && sub.applicant_type === 'volunteer' && sub.email) {
      try {
        const nameParts = (sub.name || '').trim().split(/\s+/);
        const firstName = nameParts[0] || '';
        const lastName  = nameParts.slice(1).join(' ') || '';
        const email     = sub.email.trim().toLowerCase();
        const volId     = generateId();
        const rawPassword = (sub.answers && sub.answers.password) ? sub.answers.password : null;
        const passwordHash = rawPassword && rawPassword.length >= 8
          ? await bcrypt.hash(rawPassword, 12)
          : null;
        const ecName         = (sub.answers && sub.answers.emergency_contact_name)         ? String(sub.answers.emergency_contact_name).trim()         : '';
        const ecPhone        = (sub.answers && sub.answers.emergency_contact_phone)        ? String(sub.answers.emergency_contact_phone).trim()        : '';
        const ecRelationship = (sub.answers && sub.answers.emergency_contact_relationship) ? String(sub.answers.emergency_contact_relationship).trim() : '';
        const referredBy     = (sub.answers && sub.answers.referred_by)                   ? String(sub.answers.referred_by).trim()                    : null;
        const portalInviteToken   = crypto.randomBytes(32).toString('hex');
        const portalInviteExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
        const upsertRes = await pool.query(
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
             portal_invite_expires         = EXCLUDED.portal_invite_expires
           RETURNING id`,
          [volId, req.orgId, firstName, lastName, email,
           sub.phone || '', new Date().toISOString().slice(0, 10), passwordHash,
           ecName, ecPhone, ecRelationship, referredBy,
           portalInviteToken, portalInviteExpires]
        );
        const realVolId = (upsertRes.rows[0] && upsertRes.rows[0].id) || volId;
        await pool.query(
          'UPDATE form_submissions SET volunteer_id = $1 WHERE id = $2 AND org_id = $3',
          [realVolId, sub.id, req.orgId]
        );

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

          subject = subject.replace(/\[Organization Name\]/gi, orgName);
          body    = body
            .replace(/\[Volunteer Name\]/gi, volName)
            .replace(/\[Organization Name\]/gi, orgName)
            .replace(/\[Portal Link\]/gi, portalUrl);

          if (!body.includes(portalUrl)) {
            body += `\n\nAccess your volunteer portal here:\n${portalUrl}`;
          }

          return sendEmail(email, subject, body, emailFrom);
        }).catch((err) => console.error('Approval email error:', err.message));

      } catch (volErr) {
        console.error('Could not create volunteer record on approval:', volErr.message);
      }
    }

    if (status) {
      logAudit({ req, category: 'application', verb: status === 'APPROVED' ? 'approved' : status === 'REJECTED' ? 'rejected' : 'updated',
        resource: sub.name, detail: `Form submission status set to ${status}` });
    } else {
      logAudit({ req, category: 'application', verb: 'updated',
        resource: sub.name, detail: `Vetting updated${columns.vetting_stage ? ` (stage: ${columns.vetting_stage})` : ''}` });
    }

    res.json({ success: true, data: mapFormSubmission(sub) });
  } catch (err) {
    console.error('PUT /api/form-submissions/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to update submission' });
  }
});

// ─── Group Members ────────────────────────────────────────────────────────────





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





// ===== QR CODES =====





// ===== QR SCAN REDIRECT (public — no auth) =====


// ===== QR ANALYTICS =====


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



// POST /api/portal/forgot-password

// POST /api/portal/reset-password

// Public — returns the platform-wide theme catalog from system_settings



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









// ── Volunteer Portal — Training ───────────────────────────────────────────────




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



// ── Help & Documentation ──────────────────────────────────────────────────────



// ── Feature flags ─────────────────────────────────────────────────────────────



// ── Public opportunity board (no auth) ────────────────────────────────────────
const publicBoardLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: 'Too many requests, please try again later.' },
  skip: () => NODE_ENV === 'test',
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





// ── Per-volunteer onboarding tasks ────────────────────────────────────────────

// Lazily seeds tasks from template on first GET if feature is enabled and no tasks exist yet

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


// ── Notification preferences ──────────────────────────────────────────────────

const DEFAULT_NOTIF_PREFS = {
  email_new_app: true, email_app_approved: true, email_app_rejected: false,
  email_event_reminder: true, email_new_volunteer: true, email_weekly_digest: true,
  email_billing: true,
  push_new_app: false, push_event_reminder: true, push_new_volunteer: false,
  digest_frequency: 'weekly',
  quiet_hours_enabled: false, quiet_start: '22:00', quiet_end: '08:00',
};



// ── Messaging settings ────────────────────────────────────────────────────────


// ===== LOCATIONS =====





// ── Integrations settings (Checkr, etc.) ──────────────────────────────────────


// ── Branding settings ─────────────────────────────────────────────────────────



// ── Referral report ───────────────────────────────────────────────────────────

// ── Org roles ─────────────────────────────────────────────────────────────────





// ── Team management ────────────────────────────────────────────────────────────




// ── SMS Diagnostic ────────────────────────────────────────────────────────────


// ── Message Templates ─────────────────────────────────────────────────────────





// ── Auto Reminders ────────────────────────────────────────────────────────────





// ── Sent Messages / History ───────────────────────────────────────────────────



// ── Scheduled Messages ────────────────────────────────────────────────────────




// ── Login Notifications ───────────────────────────────────────────────────────






// ── Job Notification Rules ────────────────────────────────────────────────────



// ── Event volunteer count (for Compose tab) ───────────────────────────────────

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




// ── QuickBooks OAuth ───────────────────────────────────────────────────────────



// ── QuickBooks config endpoints ────────────────────────────────────────────────

const QB_SECRETS = ['clientSecret', 'accessToken', 'refreshToken'];





// ── Automation (Zapier / Make.com) ──────────────────────────────────────────



// ════════════════════════════════════════════════════════════════════════════════
// AI & WORKFLOW ROUTES  (Enterprise only)
// ════════════════════════════════════════════════════════════════════════════════

const aiService       = require('./services/ai.service');
const { MESSAGE_SYSTEM_PROMPT, buildMessagePrompt, REPORT_SYSTEM_PROMPT, buildReportPrompt } = require('./services/prompts');
const { fireTrigger, TRIGGER_EVENTS, ACTION_TYPES } = require('./services/workflow.service');

// ── AI Volunteer Matching ─────────────────────────────────────────────────────

// Rebuild embeddings for all approved volunteers in org (background, called manually or on schedule)

// ── AI Messaging ──────────────────────────────────────────────────────────────


// ── AI Reports ────────────────────────────────────────────────────────────────

// ── Workflow CRUD ─────────────────────────────────────────────────────────────








// ════════════════════════════════════════════════════════════════════════════════





// ===== SSO / SAML =====



// ===== AUDIT LOG =====

// ===== BADGES =====








// ── Waivers ──────────────────────────────────────────────────────────────────







// Portal: get waivers for logged-in volunteer (all active templates + signed status)

// Portal: sign a waiver

// ===== ONBOARDING =====



// Portal: volunteer's own badges

// ── Public volunteer profiles ─────────────────────────────────────────────────

// Generate / retrieve a share token for the logged-in volunteer

// Public profile — no auth required

// ── Milestones ────────────────────────────────────────────────────────────────



// ── Portal leaderboard ───────────────────────────────────────────────────────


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



// ── Admin: org goals CRUD ─────────────────────────────────────────────────────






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

// POST /api/announcements — create

// PUT /api/announcements/:id — update

// DELETE /api/announcements/:id — delete

// GET /api/portal/announcements — public (volunteer portal, no auth) — only active/non-expired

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

// POST /api/portal/swap-requests — volunteer creates a swap request for one of their shifts

// POST /api/portal/swap-requests/:id/accept — volunteer accepts an open request

// DELETE /api/portal/swap-requests/:id — volunteer cancels their own open request!

// ── Shift Swap Requests (admin) ───────────────────────────────────────────────

// GET /api/swap-requests — all for org, filterable by status

// POST /api/swap-requests/:id/approve — admin approves: cancels requester's app, creates new app for acceptor

// POST /api/swap-requests/:id/reject — admin rejects

// GET /api/portal/my/announcements — authenticated volunteer via vp_token


// ── Milestone settings (admin) ───────────────────────────────────────────────

// GET /api/milestones/defs — return all default milestone defs with enabled state for this org

// PUT /api/milestones/defs — update enabled/disabled state; retroactively award newly-enabled ones

// POST /api/milestones/recalculate — run milestone check for every volunteer in the org

// ── iCal / Calendar feed ──────────────────────────────────────────────────────

// Authenticated: get or generate a stable calendar token for the logged-in volunteer

// Public: iCal feed for a volunteer's approved signups (subscribable by calendar apps)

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

// Public: get event info for check-in page (no auth)
app.get('/api/checkin/public/:token', async (req, res) => {
  try {
    const r = await pool.query(`
      SELECT t.id AS token_id, t.org_id, t.event_id, t.shift_id, t.label, t.expires_at, t.is_active,
             e.title, e.start_date, e.end_date, e.location, e.description,
             COALESCE(NULLIF(os.org_name,''), u.org_name, '') AS org_name
      FROM event_checkin_tokens t
      JOIN events e        ON e.id = t.event_id
      LEFT JOIN users u        ON u.id = t.org_id
      LEFT JOIN org_settings os ON os.id = t.org_id
      WHERE t.token=$1
      LIMIT 1
    `, [req.params.token]);
    if (!r.rows.length) return res.status(404).json({ success: false, error: 'Invalid check-in link' });
    const row = r.rows[0];
    if (!row.is_active) return res.status(410).json({ success: false, error: 'This check-in link is no longer active' });
    if (row.expires_at && new Date(row.expires_at) < new Date()) {
      return res.status(410).json({ success: false, error: 'This check-in link has expired' });
    }

    // Fetch Square connection state + signup mode for this org
    let squareConnected = false;
    let terminalDeviceConfigured = false;
    let signupMode = 'apply';
    try {
      const { rows: settingsRows } = await pool.query(
        'SELECT square_access_token, square_terminal_device_id, kiosk_signup_mode FROM org_settings WHERE id = $1',
        [row.org_id]
      );
      const s = settingsRows[0];
      if (s) {
        squareConnected = !!s.square_access_token;
        terminalDeviceConfigured = !!s.square_terminal_device_id;
        signupMode = s.kiosk_signup_mode || 'apply';
      }
    } catch (_) { /* non-fatal */ }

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
        orgId: row.org_id,
        squareConnected,
        terminalDeviceConfigured,
        signupMode,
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
      'SELECT id, first_name, last_name FROM volunteers WHERE org_id=$1 AND LOWER(email)=$2 LIMIT 1',
      [tok.org_id, normalizedEmail]
    );
    const volunteer = vol.rows[0] || null;
    const volunteerName = volunteer
      ? `${volunteer.first_name} ${volunteer.last_name}`.trim()
      : (name?.trim() || normalizedEmail);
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

// ── Kiosk: search volunteers by name/email/phone (public, scoped to token's org) ──
app.get('/api/checkin/public/:token/search', async (req, res) => {
  try {
    const t = await pool.query(
      'SELECT org_id, event_id, is_active, expires_at FROM event_checkin_tokens WHERE token=$1',
      [req.params.token]
    );
    if (!t.rows.length) return res.status(404).json({ success: false, error: 'Invalid kiosk link' });
    const tok = t.rows[0];
    if (!tok.is_active) return res.status(410).json({ success: false, error: 'This kiosk link is no longer active' });
    if (tok.expires_at && new Date(tok.expires_at) < new Date()) {
      return res.status(410).json({ success: false, error: 'This kiosk link has expired' });
    }
    const q = (req.query.q || '').toString().trim();
    if (!q || q.length < 2) return res.json({ success: true, data: [] });

    const pattern = `%${q.toLowerCase()}%`;
    const rows = await pool.query(`
      SELECT id, first_name, last_name, email, phone, avatar,
             (SELECT checked_in_at FROM event_checkins
              WHERE volunteer_id=v.id AND event_id=$2 AND checked_out_at IS NULL
              LIMIT 1) AS active_checkin_at,
             (SELECT id FROM event_checkins
              WHERE volunteer_id=v.id AND event_id=$2 AND checked_out_at IS NULL
              LIMIT 1) AS active_checkin_id
      FROM volunteers v
      WHERE org_id=$1
        AND status NOT IN ('INACTIVE','REJECTED')
        AND (
          LOWER(first_name||' '||last_name) LIKE $3
          OR LOWER(email) LIKE $3
          OR LOWER(phone) LIKE $3
        )
      ORDER BY first_name, last_name
      LIMIT 10
    `, [tok.org_id, tok.event_id, pattern]);

    res.json({ success: true, data: rows.rows.map(r => ({
      id: r.id,
      firstName: r.first_name,
      lastName: r.last_name,
      email: r.email,
      phone: r.phone,
      avatar: r.avatar || null,
      checkedIn: !!r.active_checkin_at,
      checkinId: r.active_checkin_id || null,
      checkedInAt: r.active_checkin_at || null,
    })) });
  } catch (err) {
    console.error('GET /api/checkin/public/:token/search error:', err.message);
    res.status(500).json({ success: false, error: 'Search failed' });
  }
});

// ── Kiosk: register a new volunteer then immediately check them in ──
app.post('/api/checkin/public/:token/register', async (req, res) => {
  try {
    const t = await pool.query(
      'SELECT id, org_id, event_id, shift_id, is_active, expires_at FROM event_checkin_tokens WHERE token=$1',
      [req.params.token]
    );
    if (!t.rows.length) return res.status(404).json({ success: false, error: 'Invalid kiosk link' });
    const tok = t.rows[0];
    if (!tok.is_active) return res.status(410).json({ success: false, error: 'This kiosk link is no longer active' });
    if (tok.expires_at && new Date(tok.expires_at) < new Date()) {
      return res.status(410).json({ success: false, error: 'This kiosk link has expired' });
    }

    const { firstName, lastName, email, phone } = req.body;
    if (!firstName?.trim()) return res.status(400).json({ success: false, error: 'First name required' });
    if (!lastName?.trim())  return res.status(400).json({ success: false, error: 'Last name required' });
    if (!email?.trim())     return res.status(400).json({ success: false, error: 'Email required' });

    const normalizedEmail = email.trim().toLowerCase();

    // Check if volunteer already exists — if so, just check them in instead
    const existing = await pool.query(
      'SELECT id, first_name, last_name FROM volunteers WHERE org_id=$1 AND LOWER(email)=$2 LIMIT 1',
      [tok.org_id, normalizedEmail]
    );

    let volunteerId, volunteerName;
    if (existing.rows.length) {
      volunteerId  = existing.rows[0].id;
      volunteerName = `${existing.rows[0].first_name} ${existing.rows[0].last_name}`;
    } else {
      // Create new volunteer record
      volunteerId  = crypto.randomUUID();
      volunteerName = `${firstName.trim()} ${lastName.trim()}`;
      await pool.query(`
        INSERT INTO volunteers (id, org_id, first_name, last_name, email, phone, status, join_date)
        VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7)
      `, [
        volunteerId, tok.org_id,
        firstName.trim(), lastName.trim(),
        normalizedEmail,
        (phone || '').trim(),
        new Date().toISOString().slice(0, 10),
      ]);
    }

    // Guard against duplicate active check-in
    const dup = await pool.query(
      `SELECT id, checked_in_at FROM event_checkins
       WHERE org_id=$1 AND event_id=$2 AND volunteer_id=$3 AND checked_out_at IS NULL`,
      [tok.org_id, tok.event_id, volunteerId]
    );
    if (dup.rows.length) {
      return res.json({ success: true, data: {
        checkinId: dup.rows[0].id,
        alreadyCheckedIn: true,
        checkedInAt: dup.rows[0].checked_in_at,
        volunteerId,
        volunteerName,
      }});
    }

    const checkinId = crypto.randomUUID();
    await pool.query(`
      INSERT INTO event_checkins
        (id, org_id, event_id, shift_id, token_id, volunteer_id, volunteer_name, volunteer_email, method)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'kiosk')
    `, [checkinId, tok.org_id, tok.event_id, tok.shift_id, tok.id, volunteerId, volunteerName, normalizedEmail]);

    fireAutomation(pool, 'shift_checkin', {
      orgId: tok.org_id, volunteerId, eventId: tok.event_id,
      shiftId: tok.shift_id || null, checkinId,
    }).catch(() => {});

    res.json({ success: true, data: {
      checkinId,
      alreadyCheckedIn: false,
      checkedInAt: new Date().toISOString(),
      volunteerId,
      volunteerName,
    }});
  } catch (err) {
    console.error('POST /api/checkin/public/:token/register error:', err.message);
    if (err.code === '23505') return res.status(409).json({ success: false, error: 'A volunteer with that email already exists' });
    res.status(500).json({ success: false, error: 'Registration failed' });
  }
});

// ── Kiosk: list enabled products for sale (public, scoped to token's org) ──────
app.get('/api/checkin/public/:token/products', async (req, res) => {
  try {
    const { token } = req.params;
    // Resolve org from token — use the same query pattern as the existing public checkin handler
    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [token]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid token' });
    const orgId = tokenRows[0].org_id;

    const { rows } = await pool.query(
      `SELECT id, name, description, price_cents, sort_order FROM kiosk_products
       WHERE org_id = $1 AND enabled = true ORDER BY sort_order ASC, created_at ASC`,
      [orgId]
    );
    res.json({
      success: true,
      data: rows.map(r => ({
        id: r.id,
        name: r.name,
        description: r.description || '',
        priceCents: r.price_cents,
        sortOrder: r.sort_order,
      })),
    });
  } catch (err) {
    console.error('GET /checkin/public/:token/products error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch products' });
  }
});

// ── Kiosk: process Square payment (public, authenticated by kiosk token) ────────
app.post('/api/kiosk/payment', async (req, res) => {
  try {
    const { kioskToken, cardNonce, amountCents, items, eventId } = req.body || {};

    // Validate inputs
    if (!kioskToken || typeof kioskToken !== 'string') {
      return res.status(400).json({ success: false, error: 'kioskToken is required' });
    }
    if (typeof amountCents !== 'number' || !Number.isInteger(amountCents) || amountCents <= 0) {
      return res.status(400).json({ success: false, error: 'amountCents must be a positive integer' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'items must be a non-empty array' });
    }
    if (!cardNonce || typeof cardNonce !== 'string') {
      return res.status(400).json({ success: false, error: 'cardNonce is required' });
    }

    // Resolve org from token — use the same table/column as existing kiosk endpoints
    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    // Fetch Square credentials
    const { rows: settingsRows } = await pool.query(
      'SELECT square_access_token, square_location_id FROM org_settings WHERE id = $1',
      [orgId]
    );
    const settings = settingsRows[0];
    if (!settings?.square_access_token) {
      return res.status(400).json({ success: false, error: 'Square not connected for this organization' });
    }

    const { decryptField } = require('./services/encryption');
    const accessToken = decryptField(orgId, settings.square_access_token);
    const locationId = settings.square_location_id;

    const squareBase = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

    // Create payment via Square API
    const paymentBody = {
      source_id: cardNonce,
      idempotency_key: crypto.randomUUID(),
      amount_money: { amount: amountCents, currency: 'USD' },
      location_id: locationId,
    };

    const payRes = await fetch(`${squareBase}/v2/payments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': '2024-01-18',
      },
      body: JSON.stringify(paymentBody),
      signal: AbortSignal.timeout(15000),
    });

    const payData = await payRes.json();
    if (!payRes.ok || payData.errors) {
      const errMsg = payData.errors?.[0]?.detail || 'Payment failed';
      console.error('Square payment error:', errMsg);
      return res.status(402).json({ success: false, error: errMsg });
    }

    const squarePaymentId = payData.payment?.id;

    // Record transaction
    const txId = crypto.randomUUID();
    await pool.query(
      `INSERT INTO kiosk_transactions (id, org_id, event_id, square_payment_id, amount_cents, items_json)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [txId, orgId, eventId || null, squarePaymentId, amountCents, JSON.stringify(items)]
    );

    res.json({ success: true, data: { transactionId: txId, squarePaymentId, amountCents } });
  } catch (err) {
    console.error('POST /api/kiosk/payment error:', err.message);
    res.status(500).json({ success: false, error: 'Payment processing failed' });
  }
});

// Helper: resolve an online Square Terminal device for an org.
// Order of precedence: 1) stored override; 2) first PAIRED device from /v2/devices.
async function resolveSquareDeviceId(orgId, accessToken, squareBase) {
  const { rows } = await pool.query(
    'SELECT square_terminal_device_id FROM org_settings WHERE id = $1',
    [orgId]
  );
  if (rows[0]?.square_terminal_device_id) return rows[0].square_terminal_device_id;

  // Fallback: ask Square which devices are paired
  const r = await fetch(`${squareBase}/v2/devices?limit=10`, {
    headers: { Authorization: `Bearer ${accessToken}`, 'Square-Version': '2024-01-18' },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) return null;
  const json = await r.json().catch(() => ({}));
  const devices = Array.isArray(json.devices) ? json.devices : [];
  // Prefer a paired/available device
  const online = devices.find(d => (d.status?.category === 'AVAILABLE') || d.attributes?.is_paired);
  return online?.id || devices[0]?.id || null;
}

// ── Kiosk: Square Terminal Checkout (card-present, hardware reader) ─────────────
// Public route, authenticated by kioskToken. Triggers a checkout on the org's
// connected Square Terminal device — auto-detected from /v2/devices.
app.post('/api/kiosk/terminal/checkout', async (req, res) => {
  try {
    const { kioskToken, amountCents, items, eventId, note } = req.body || {};
    if (!kioskToken || typeof kioskToken !== 'string') {
      return res.status(400).json({ success: false, error: 'kioskToken is required' });
    }
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      return res.status(400).json({ success: false, error: 'amountCents must be a positive integer' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'items must be a non-empty array' });
    }

    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    const { rows: settingsRows } = await pool.query(
      'SELECT square_access_token FROM org_settings WHERE id = $1',
      [orgId]
    );
    const settings = settingsRows[0];
    if (!settings?.square_access_token) {
      return res.status(400).json({ success: false, error: 'Square not connected for this org' });
    }

    const { decryptField } = require('./services/encryption');
    const accessToken = decryptField(orgId, settings.square_access_token);

    const squareBase = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

    const deviceId = await resolveSquareDeviceId(orgId, accessToken, squareBase);
    if (!deviceId) {
      return res.status(400).json({ success: false, error: 'No Square card reader detected. Make sure your Square Terminal is signed in to the same account.' });
    }

    const body = {
      idempotency_key: crypto.randomUUID(),
      checkout: {
        amount_money: { amount: amountCents, currency: 'USD' },
        device_options: { device_id: deviceId },
        note: note || `VolunteerFlow Kiosk · ${items.length} item${items.length !== 1 ? 's' : ''}`,
      },
    };

    const r = await fetch(`${squareBase}/v2/terminal/checkouts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'Square-Version': '2024-01-18',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || json.errors) {
      const errMsg = json.errors?.[0]?.detail || 'Terminal checkout failed';
      console.error('Square terminal checkout error:', errMsg);
      return res.status(502).json({ success: false, error: errMsg });
    }

    // Stash pending checkout (record finalised on poll success)
    res.json({
      success: true,
      data: {
        checkoutId: json.checkout?.id,
        status: json.checkout?.status,                  // PENDING | IN_PROGRESS | CANCEL_REQUESTED | CANCELED | COMPLETED
        deviceId: json.checkout?.device_options?.device_id,
        amountCents,
        // Items kept by frontend; backend records on completion poll
        eventId: eventId || null,
      },
    });
  } catch (err) {
    console.error('POST /api/kiosk/terminal/checkout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to start terminal checkout' });
  }
});

// Poll a terminal checkout's status. Records the transaction once COMPLETED.
app.get('/api/kiosk/terminal/checkout/:id', async (req, res) => {
  try {
    const kioskToken = String(req.query.kioskToken || '');
    if (!kioskToken) return res.status(400).json({ success: false, error: 'kioskToken is required' });

    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    const { rows: settingsRows } = await pool.query(
      'SELECT square_access_token FROM org_settings WHERE id = $1',
      [orgId]
    );
    const accessTokenEnc = settingsRows[0]?.square_access_token;
    if (!accessTokenEnc) return res.status(400).json({ success: false, error: 'Square not connected for this org' });
    const { decryptField } = require('./services/encryption');
    const accessToken = decryptField(orgId, accessTokenEnc);

    const squareBase = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

    const r = await fetch(`${squareBase}/v2/terminal/checkouts/${encodeURIComponent(req.params.id)}`, {
      headers: { Authorization: `Bearer ${accessToken}`, 'Square-Version': '2024-01-18' },
      signal: AbortSignal.timeout(8000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok || json.errors) {
      const errMsg = json.errors?.[0]?.detail || 'Failed to fetch checkout status';
      return res.status(502).json({ success: false, error: errMsg });
    }
    const checkout = json.checkout || {};
    res.json({
      success: true,
      data: {
        id: checkout.id,
        status: checkout.status,
        amountCents: checkout.amount_money?.amount ?? null,
        paymentIds: checkout.payment_ids || [],
        cancelReason: checkout.cancel_reason || null,
      },
    });
  } catch (err) {
    console.error('GET /api/kiosk/terminal/checkout/:id error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch checkout status' });
  }
});

// Public: send a sales receipt by email or SMS after a kiosk sale.
app.post('/api/kiosk/sales/receipt', async (req, res) => {
  try {
    const { kioskToken, method, destination, amountCents, items, eventTitle } = req.body || {};
    if (!kioskToken) return res.status(400).json({ success: false, error: 'kioskToken is required' });
    if (method !== 'email' && method !== 'sms') {
      return res.status(400).json({ success: false, error: 'method must be email or sms' });
    }
    if (!destination || typeof destination !== 'string') {
      return res.status(400).json({ success: false, error: 'destination is required' });
    }
    if (!Number.isInteger(amountCents) || amountCents <= 0) {
      return res.status(400).json({ success: false, error: 'amountCents must be a positive integer' });
    }
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, error: 'items must be an array' });
    }

    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    // Resolve org name + reply-to from users + org_settings
    const { rows: orgRows } = await pool.query(
      `SELECT COALESCE(NULLIF(os.org_name,''), u.org_name, '') AS org_name,
              os.email_from_name, os.email_from_address
       FROM users u
       LEFT JOIN org_settings os ON os.id = u.id
       WHERE u.id = $1 LIMIT 1`,
      [orgId]
    );
    const orgName = orgRows[0]?.org_name || 'VolunteerFlow';
    const fromName = orgRows[0]?.email_from_name || orgName;
    const fromEmail = orgRows[0]?.email_from_address || process.env.RESEND_FROM || 'noreply@volunteerflow.us';

    const total = `$${(amountCents / 100).toFixed(2)}`;
    const date = new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
    const itemLines = items.map(i =>
      `${i.qty}× ${i.name}  ${'$'+((i.priceCents * i.qty) / 100).toFixed(2)}`
    );

    if (method === 'email') {
      // Basic email regex
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) {
        return res.status(400).json({ success: false, error: 'Invalid email address' });
      }
      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a">
          <div style="font-size:22px;font-weight:800;margin-bottom:4px">${escapeHtml(orgName)}</div>
          <div style="font-size:13px;color:#64748b;margin-bottom:24px">Receipt · ${escapeHtml(date)}${eventTitle ? ` · ${escapeHtml(String(eventTitle))}` : ''}</div>
          <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
            ${items.map(i => `
              <tr>
                <td style="padding:6px 0;font-size:14px">${escapeHtml(String(i.qty))}× ${escapeHtml(String(i.name))}</td>
                <td style="padding:6px 0;font-size:14px;text-align:right">$${((i.priceCents * i.qty)/100).toFixed(2)}</td>
              </tr>`).join('')}
          </table>
          <div style="border-top:2px solid #0f172a;padding-top:12px;display:flex;justify-content:space-between;font-size:18px;font-weight:800">
            <span>Total</span><span>${total}</span>
          </div>
          <div style="margin-top:24px;font-size:12px;color:#94a3b8">Thanks for supporting ${escapeHtml(orgName)}.</div>
        </div>`;
      const text = `${orgName}\nReceipt · ${date}\n\n${itemLines.join('\n')}\n\nTotal: ${total}\n\nThanks for supporting ${orgName}.`;
      await sendEmail(
        destination,
        `Receipt from ${orgName} — ${total}`,
        text,
        buildFrom(fromName, fromEmail),
        html,
      );
      return res.json({ success: true, data: { sent: 'email' } });
    }

    // SMS
    if (!process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN || !process.env.TWILIO_PHONE_NUMBER) {
      return res.status(503).json({ success: false, error: 'SMS not configured on this VolunteerFlow instance.' });
    }
    const body = `${orgName} receipt · ${total} (${items.reduce((s,i)=>s+i.qty,0)} item${items.length!==1?'s':''}) · ${date}. Thanks!`;
    try {
      await sendSms(destination, body.slice(0, 320));
    } catch (smsErr) {
      console.error('Twilio send error:', smsErr?.message, smsErr?.code);
      // Surface Twilio's actual error so the user can fix it (e.g. trial-mode unverified number)
      const msg = smsErr?.message || 'Twilio rejected the SMS';
      return res.status(502).json({ success: false, error: msg });
    }
    res.json({ success: true, data: { sent: 'sms' } });
  } catch (err) {
    console.error('POST /api/kiosk/sales/receipt error:', err.message);
    res.status(500).json({ success: false, error: err.message || 'Failed to send receipt' });
  }
});

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Public: is there a card reader currently online for this org?
app.get('/api/kiosk/terminal/reader-status', async (req, res) => {
  try {
    const kioskToken = String(req.query.kioskToken || '');
    if (!kioskToken) return res.status(400).json({ success: false, error: 'kioskToken is required' });

    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    const { rows: settingsRows } = await pool.query(
      'SELECT square_access_token FROM org_settings WHERE id = $1',
      [orgId]
    );
    if (!settingsRows[0]?.square_access_token) return res.json({ success: true, data: { connected: false } });
    const { decryptField } = require('./services/encryption');
    const accessToken = decryptField(orgId, settingsRows[0].square_access_token);

    const squareBase = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

    const deviceId = await resolveSquareDeviceId(orgId, accessToken, squareBase);
    res.json({ success: true, data: { connected: !!deviceId } });
  } catch (err) {
    console.error('GET /api/kiosk/terminal/reader-status error:', err.message);
    res.json({ success: true, data: { connected: false } });
  }
});

// Cancel a pending terminal checkout (e.g. user backs out before swipe).
app.post('/api/kiosk/terminal/checkout/:id/cancel', async (req, res) => {
  try {
    const { kioskToken } = req.body || {};
    if (!kioskToken) return res.status(400).json({ success: false, error: 'kioskToken is required' });

    const { rows: tokenRows } = await pool.query(
      `SELECT t.org_id FROM event_checkin_tokens t WHERE t.token = $1 AND t.is_active = true LIMIT 1`,
      [kioskToken]
    );
    if (!tokenRows[0]) return res.status(404).json({ success: false, error: 'Invalid kiosk token' });
    const orgId = tokenRows[0].org_id;

    const { rows: settingsRows } = await pool.query(
      'SELECT square_access_token FROM org_settings WHERE id = $1',
      [orgId]
    );
    const accessTokenEnc = settingsRows[0]?.square_access_token;
    if (!accessTokenEnc) return res.status(400).json({ success: false, error: 'Square not connected for this org' });
    const { decryptField } = require('./services/encryption');
    const accessToken = decryptField(orgId, accessTokenEnc);

    const squareBase = (process.env.SQUARE_ENVIRONMENT || '').toLowerCase() === 'production'
      ? 'https://connect.squareup.com'
      : 'https://connect.squareupsandbox.com';

    const r = await fetch(`${squareBase}/v2/terminal/checkouts/${encodeURIComponent(req.params.id)}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Square-Version': '2024-01-18' },
      signal: AbortSignal.timeout(8000),
    });
    const json = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ success: false, error: json.errors?.[0]?.detail || 'Cancel failed' });
    res.json({ success: true, data: { status: json.checkout?.status } });
  } catch (err) {
    console.error('POST /api/kiosk/terminal/checkout/:id/cancel error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to cancel checkout' });
  }
});

// ── Kiosk: search volunteers by name/email/phone (public, scoped to token's org) ──

// ── Kiosk: register a new volunteer then immediately check them in ──

// Admin: get check-in log for an event

// Admin: manual check-in

// Admin: remove a check-in entry

// Admin: checkout a volunteer (with optional hour override)

// ===== SURVEYS ==========================================================







// ── Portal: surveys for volunteer ────────────────────────────────────────────



// ── Certificate of Service / Hours Letter ─────────────────────────────────────
// Returns a print-ready HTML page. Accepts auth via ?token= query param OR
// Authorization header so it can be opened directly in a new browser tab.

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

// Called by pg_cron every 5 minutes — processes scheduled messages

// Called by pg_cron every 15 minutes — processes auto-reminders

// Called by pg_cron every hour — sends scheduled report emails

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






// GET /api/analytics/sales?from=&to= — sales analytics for the org
app.get('/api/analytics/sales', requireAuth, async (req, res) => {
  try {
    const orgId = req.orgId;
    const cacheKey = `sales:${orgId}:${req.query.from || ''}:${req.query.to || ''}`;
    const cached = cacheGet(cacheKey);
    if (cached) return res.json({ success: true, data: cached });

    const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const to   = req.query.to   ? new Date(req.query.to)   : new Date();

    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      return res.status(400).json({ success: false, error: 'Invalid date range' });
    }

    // Summary stats
    const { rows: summaryRows } = await pool.query(
      `SELECT
         COUNT(*)::int                         AS transaction_count,
         COALESCE(SUM(amount_cents), 0)::int   AS total_cents,
         COALESCE(AVG(amount_cents), 0)::int   AS avg_cents
       FROM kiosk_transactions
       WHERE org_id = $1 AND created_at >= $2 AND created_at <= $3`,
      [orgId, from, to]
    );
    const summary = summaryRows[0];

    // Sales over time (daily)
    const { rows: timelineRows } = await pool.query(
      `SELECT
         DATE_TRUNC('day', created_at)::date  AS day,
         COUNT(*)::int                         AS count,
         COALESCE(SUM(amount_cents), 0)::int  AS total_cents
       FROM kiosk_transactions
       WHERE org_id = $1 AND created_at >= $2 AND created_at <= $3
       GROUP BY 1 ORDER BY 1 ASC`,
      [orgId, from, to]
    );

    // Top products by revenue (from items_json JSONB)
    const { rows: productRows } = await pool.query(
      `SELECT
         item->>'id'   AS product_id,
         item->>'name' AS product_name,
         SUM((item->>'qty')::int * (item->>'priceCents')::int)::int AS revenue_cents,
         SUM((item->>'qty')::int)::int AS units_sold
       FROM kiosk_transactions,
            jsonb_array_elements(items_json) AS item
       WHERE org_id = $1 AND created_at >= $2 AND created_at <= $3
       GROUP BY 1, 2
       ORDER BY revenue_cents DESC
       LIMIT 10`,
      [orgId, from, to]
    );

    // Per-event breakdown
    const { rows: eventRows } = await pool.query(
      `SELECT
         t.event_id,
         e.title                               AS event_title,
         COUNT(t.id)::int                      AS transaction_count,
         COALESCE(SUM(t.amount_cents), 0)::int AS total_cents
       FROM kiosk_transactions t
       LEFT JOIN events e ON e.id = t.event_id
       WHERE t.org_id = $1 AND t.created_at >= $2 AND t.created_at <= $3
       GROUP BY t.event_id, e.title
       ORDER BY total_cents DESC`,
      [orgId, from, to]
    );

    const data = {
      transactionCount:  summary.transaction_count,
      totalCents:        summary.total_cents,
      avgTransactionCents: summary.avg_cents,
      timeline:  timelineRows.map(r => ({ day: r.day, count: r.count, totalCents: r.total_cents })),
      topProducts: productRows.map(r => ({ productId: r.product_id, name: r.product_name, revenueCents: r.revenue_cents, unitsSold: r.units_sold })),
      byEvent: eventRows.map(r => ({ eventId: r.event_id, eventTitle: r.event_title || 'Unknown event', transactionCount: r.transaction_count, totalCents: r.total_cents })),
    };

    cacheSet(cacheKey, data, 2 * 60 * 1000); // 2 min TTL
    res.json({ success: true, data });
  } catch (err) {
    console.error('GET /api/analytics/sales error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch sales analytics' });
  }
});

// GET /api/analytics/dashboard — volunteer / hours / event KPIs + retention cohorts
app.get('/api/analytics/dashboard', requireAuth, async (req, res) => {
  try {
    const orgId = req.orgId;
    const cacheKey = `analytics:dashboard:${orgId}`;
    const cached = cacheGet(cacheKey);
    if (cached) return res.json(cached);

    const now = new Date();
    const firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

    const [volTotals, hourTotals, eventTotals, cohortRows] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE created_at >= $2)::text AS new_this_month
         FROM volunteers WHERE org_id = $1 AND status != 'archived'`,
        [orgId, firstOfMonth]
      ),
      pool.query(
        `SELECT COALESCE(SUM(hours_logged), 0)::text AS total,
                COALESCE(SUM(hours_logged) FILTER (WHERE date >= $2::date), 0)::text AS this_month
         FROM volunteer_hours_log WHERE org_id = $1 AND status = 'confirmed'`,
        [orgId, firstOfMonth]
      ),
      pool.query(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE created_at >= $2)::text AS this_month
         FROM events WHERE org_id = $1`,
        [orgId, firstOfMonth]
      ),
      pool.query(
        `SELECT TO_CHAR(DATE_TRUNC('month', v.created_at), 'YYYY-MM-DD') AS cohort_month,
                COUNT(DISTINCT v.id)::int AS cohort_size,
                COUNT(DISTINCT h1.volunteer_id)::int AS retained_m1,
                COUNT(DISTINCT h3.volunteer_id)::int AS retained_m3,
                COUNT(DISTINCT h6.volunteer_id)::int AS retained_m6
         FROM volunteers v
         LEFT JOIN volunteer_hours_log h1 ON h1.volunteer_id = v.id
           AND h1.date >= DATE_TRUNC('month', v.created_at) + INTERVAL '1 month'
           AND h1.date <  DATE_TRUNC('month', v.created_at) + INTERVAL '2 months'
         LEFT JOIN volunteer_hours_log h3 ON h3.volunteer_id = v.id
           AND h3.date >= DATE_TRUNC('month', v.created_at) + INTERVAL '3 months'
           AND h3.date <  DATE_TRUNC('month', v.created_at) + INTERVAL '4 months'
         LEFT JOIN volunteer_hours_log h6 ON h6.volunteer_id = v.id
           AND h6.date >= DATE_TRUNC('month', v.created_at) + INTERVAL '6 months'
           AND h6.date <  DATE_TRUNC('month', v.created_at) + INTERVAL '7 months'
         WHERE v.org_id = $1 AND v.created_at >= NOW() - INTERVAL '12 months'
         GROUP BY cohort_month
         ORDER BY cohort_month`,
        [orgId]
      ),
    ]);

    const result = {
      volunteers: volTotals.rows[0],
      hours:      hourTotals.rows[0],
      events:     eventTotals.rows[0],
      retentionCohorts: cohortRows.rows,
    };
    cacheSet(cacheKey, result, 5 * 60 * 1000);
    res.json(result);
  } catch (err) {
    console.error('GET /api/analytics/dashboard error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch analytics dashboard' });
  }
});

// GET /api/analytics/programs — per-program volunteer / hours / event breakdown
app.get('/api/analytics/programs', requireAuth, async (req, res) => {
  try {
    const orgId = req.orgId;
    const cacheKey = `analytics:programs:${orgId}`;
    const cached = cacheGet(cacheKey);
    if (cached) return res.json(cached);

    const { rows } = await pool.query(
      `SELECT p.id, p.name,
              COUNT(DISTINCT ev.id)::int            AS event_count,
              COUNT(DISTINCT h.volunteer_id)::int   AS volunteer_count,
              COALESCE(SUM(h.hours_logged), 0)::float AS total_hours
       FROM programs p
       LEFT JOIN events ev ON ev.program_id = p.id AND ev.org_id = $1
       LEFT JOIN volunteer_hours_log h ON h.program_id = p.id AND h.org_id = $1
         AND h.status = 'confirmed'
       WHERE p.org_id = $1 AND p.is_active = TRUE
       GROUP BY p.id, p.name
       ORDER BY total_hours DESC`,
      [orgId]
    );

    cacheSet(cacheKey, { data: rows }, 5 * 60 * 1000);
    res.json({ data: rows });
  } catch (err) {
    console.error('GET /api/analytics/programs error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch program analytics' });
  }
});

// GET /api/analytics/retention — monthly cohort retention (M1/M3/M6/M12)
app.get('/api/analytics/retention', requireAuth, async (req, res) => {
  const orgId = req.orgId;
  try {
    const { rows } = await pool.query(
      `SELECT cohort_month, cohort_size, retained_m1, retained_m3, retained_m6, retained_m12
         FROM (
           SELECT org_id,
                  DATE_TRUNC('month', first_active) AS cohort_month,
                  COUNT(DISTINCT volunteer_id) AS cohort_size,
                  COUNT(DISTINCT CASE WHEN months_active >= 1  THEN volunteer_id END) AS retained_m1,
                  COUNT(DISTINCT CASE WHEN months_active >= 3  THEN volunteer_id END) AS retained_m3,
                  COUNT(DISTINCT CASE WHEN months_active >= 6  THEN volunteer_id END) AS retained_m6,
                  COUNT(DISTINCT CASE WHEN months_active >= 12 THEN volunteer_id END) AS retained_m12
             FROM (
               SELECT v.id AS volunteer_id, v.org_id,
                      MIN(DATE_TRUNC('month', a.created_at)) AS first_active,
                      COUNT(DISTINCT DATE_TRUNC('month', a.created_at)) AS months_active
                 FROM volunteers v
                 JOIN applications a ON a.volunteer_id = v.id
                GROUP BY v.id, v.org_id
             ) sub
            GROUP BY org_id, cohort_month
         ) rc
        WHERE org_id = $1
        ORDER BY cohort_month DESC
        LIMIT 12`,
      [orgId]
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /api/analytics/retention error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch retention data' });
  }
});

// GET /api/analytics/burnout — active volunteers ranked by inactivity + contribution load
app.get('/api/analytics/burnout', requireAuth, async (req, res) => {
  const orgId = req.orgId;
  try {
    const { rows } = await pool.query(
      `SELECT v.id, v.first_name, v.last_name,
              vm.total_hours, vm.events_attended, vm.days_since_active, vm.active_months,
              CASE
                WHEN vm.days_since_active > 60 AND vm.total_hours > 50 THEN 'high'
                WHEN vm.days_since_active > 30 AND vm.total_hours > 20 THEN 'medium'
                ELSE 'low'
              END AS risk_level
         FROM volunteers v
         JOIN (
           SELECT v2.id AS volunteer_id,
                  COUNT(DISTINCT a.event_id) AS events_attended,
                  COALESCE(SUM(h.hours_logged), 0) AS total_hours,
                  EXTRACT(day FROM NOW() - MAX(a.created_at)) AS days_since_active,
                  COUNT(DISTINCT DATE_TRUNC('month', a.created_at)) AS active_months
             FROM volunteers v2
             LEFT JOIN applications a ON a.volunteer_id = v2.id AND a.status = 'APPROVED'
             LEFT JOIN volunteer_hours_log h ON h.volunteer_id = v2.id AND h.status = 'confirmed'
            WHERE v2.org_id = $1
            GROUP BY v2.id
         ) vm ON vm.volunteer_id = v.id
        WHERE v.org_id = $1 AND v.status = 'ACTIVE'
        ORDER BY vm.days_since_active DESC NULLS LAST
        LIMIT 50`,
      [orgId]
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /api/analytics/burnout error:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch burnout data' });
  }
});

// ─── Push notification routes ─────────────────────────────────────────────────



// ===== 404 HANDLER =====
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Route not found' });
});

// ===== ERROR HANDLER =====
// 5xx responses keep a generic body so internal details don't leak to clients,
// but 4xx responses pass through err.message so callers (e.g. CORS rejections,
// payload-too-large, validation) get an actionable error string.
app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  console.error('[Unhandled error]', err.message);
  const body = status >= 500
    ? { success: false, error: 'Internal server error' }
    : { success: false, error: err.message || 'Request failed' };
  res.status(status).json(body);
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

/**
 * Archive expired event chat rooms.
 * Runs hourly. Marks rooms as inactive (read-only) when archive_at has passed.
 * Also auto-computes archive_at for EVENT rooms whose event has ended but no archive_at is set.
 */
async function processChatArchive() {
  try {
    // 1. Mark rooms whose archive_at has passed as inactive
    await pool.query(`
      UPDATE chat_rooms
      SET    is_active = FALSE
      WHERE  is_active = TRUE
        AND  archive_at IS NOT NULL
        AND  archive_at <= NOW()
    `);

    // 2. For EVENT rooms without archive_at, compute it from the event's end_date + chat_archive_hours
    const { rows: pending } = await pool.query(`
      SELECT cr.id, cr.event_id, e.end_date, e.chat_archive_hours
      FROM   chat_rooms cr
      JOIN   events e ON e.id = cr.event_id
      WHERE  cr.type = 'EVENT'
        AND  cr.is_active = TRUE
        AND  cr.archive_at IS NULL
        AND  e.end_date IS NOT NULL
        AND  e.end_date <> ''
        AND  e.end_date::timestamptz <= NOW()
    `);
    for (const row of pending) {
      const hours     = row.chat_archive_hours ?? 24;
      const archiveAt = new Date(new Date(row.end_date).getTime() + hours * 3600_000);
      await pool.query(
        `UPDATE chat_rooms SET archive_at = $1 WHERE id = $2`,
        [archiveAt, row.id],
      );
    }
  } catch (err) {
    console.error('[ChatArchive] error:', err.message);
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
  // Start listening immediately so the /health endpoint is reachable during
  // DB initialisation. Railway's health check will get 503 (DB not yet ready)
  // until the pool is up, then 200 — without this, connection-refused caused
  // health check failures when initDb() took longer than the retry window.
  const server = httpServer.listen(PORT, () => {
    console.log(JSON.stringify({
      ts: new Date().toISOString(), level: 'info',
      msg: `VolunteerFlow API listening on port ${PORT}`, env: NODE_ENV,
    }));
  });

  // ── Graceful shutdown ─────────────────────────────────────────────────────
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
    setTimeout(() => {
      console.error('Graceful shutdown timed out — forcing exit');
      process.exit(1);
    }, 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  try {
    await waitForDatabase();
    await initializeDatabase();
    if (NODE_ENV !== 'test') {
      processAutoReminders();
      processScheduledMessages();
      processScheduledReports();
      processChatArchive();
    }
    console.log(JSON.stringify({
      ts: new Date().toISOString(), level: 'info',
      msg: 'VolunteerFlow API ready', env: NODE_ENV,
    }));
  } catch (err) {
    console.error('[STARTUP ERROR]', err.message);
    console.error(err.stack);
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

// ── Onboarding: overdue step emails (runs every hour) ─────────────────────────
makeGuardedInterval(
  () => withRetry(() => checkAndFireOverdueSteps(pool), { retries: 2, delayMs: 30_000, label: 'OnboardingOverdue' }),
  60 * 60 * 1000,
  'OnboardingOverdue'
);

// ── Onboarding: testimonial requests (runs every 24 hours) ────────────────────
makeGuardedInterval(
  () => withRetry(() => checkAndRequestTestimonials(pool), { retries: 2, delayMs: 60_000, label: 'TestimonialRequests' }),
  24 * 60 * 60 * 1000,
  'TestimonialRequests'
);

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
