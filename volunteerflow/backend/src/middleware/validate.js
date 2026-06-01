'use strict';
/**
 * Zod-based request validation middleware factory.
 *
 * Usage:
 *   const { validate, schemas } = require('../middleware/validate');
 *   router.post('/login', validate(schemas.auth.login), async (req, res) => { ... });
 *
 * On failure returns:  { success: false, error: 'Validation failed', details: [...] }
 * On success:          req.body is replaced with the parsed (and coerced) Zod output.
 */

const { z } = require('zod');

// ─── Helper: turn ZodError into a flat, readable array ───────────────────────
function flattenZodError(err) {
  // Zod v4 uses .issues; Zod v3 uses .errors — support both
  const issues = err.issues ?? err.errors ?? [];
  return issues.map(e => ({
    field: e.path.join('.') || 'root',
    message: e.message,
  }));
}

// ─── Middleware factory ───────────────────────────────────────────────────────
function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: flattenZodError(result.error),
      });
    }
    req.body = result.data; // replace with coerced/stripped output
    next();
  };
}

// ─── Reusable primitives ─────────────────────────────────────────────────────
const email    = z.string().email('Must be a valid email address').max(254).transform(s => s.trim().toLowerCase());
const password = z.string().min(8, 'Password must be at least 8 characters').max(128);
// nonEmpty is a factory — call with max length: nonEmpty(100) → required trimmed string, max 100 chars
const nonEmpty = (maxLen = 1000, msg = 'This field is required') =>
  z.string().min(1, msg).max(maxLen).transform(s => s.trim());
const phone    = z.string().regex(/^[+\d\s\-().]{7,20}$/, 'Invalid phone number').optional().or(z.literal(''));
const uuid     = z.string().uuid('Must be a valid UUID');
const isoDate  = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.Z+-]+)?$/, 'Must be a valid ISO date').optional();

// ─── Auth schemas ─────────────────────────────────────────────────────────────
const authSchemas = {
  register: z.object({
    fullName     : nonEmpty(100),
    email,
    password,
    orgName      : nonEmpty(150),
    plan         : z.enum(['launch', 'flow', 'impact']).optional().default('launch'),
    billingCycle : z.enum(['monthly', 'yearly']).optional().default('monthly'),
    referralSource: z.string().max(100).optional().default(''),
  }),

  login: z.object({
    email,
    password : z.string().min(1, 'Password is required').max(128),
    remember : z.boolean().optional().default(false),
  }),

  changePassword: z.object({
    currentPassword : z.string().min(1, 'Current password is required').max(128),
    newPassword     : password,
  }),

  forgotPassword: z.object({
    email,
  }),

  resetPassword: z.object({
    token    : z.string().min(1, 'Reset token is required'),
    password,
  }),

  acceptInvite: z.object({
    token    : z.string().min(1, 'Invite token is required'),
    password,
    fullName : nonEmpty(120),
    phone    : z.string().regex(/^[+\d\s\-().]{7,20}$/, 'A valid phone number is required'),
    avatar   : z.string()
      .regex(/^data:image\/(png|jpe?g|webp);base64,/, 'A profile photo is required')
      .max(800_000, 'Photo is too large — please choose a smaller image'),
  }),

  updatePreferences: z.object({
    twoFactorEnabled : z.boolean().optional(),
    sessionTimeout   : z.number().int().min(300).max(86400).optional(), // 5 min – 24 hr in seconds
  }),

  verifyTotp: z.object({
    token: z.string().regex(/^\d{6}$|^\d{3}\s\d{3}$/, 'Token must be 6 digits'),
  }),
};

// ─── Volunteer schemas ────────────────────────────────────────────────────────
const VOLUNTEER_STATUSES = ['ACTIVE', 'PENDING', 'INACTIVE'];

const volunteerSchemas = {
  create: z.object({
    firstName   : nonEmpty(100),
    lastName    : nonEmpty(100),
    email       : email.optional().or(z.literal('')),
    phone       : phone,
    location    : z.string().max(200).optional(),
    joinDate    : isoDate,
    skills      : z.array(z.string().max(100)).max(50).optional(),
    tags        : z.array(z.string().max(100)).max(50).optional(),
    status      : z.enum(VOLUNTEER_STATUSES).optional().default('ACTIVE'),
    referredBy  : z.string().max(200).optional(),
    emergencyContactName         : z.string().max(100).optional(),
    emergencyContactPhone        : phone,
    emergencyContactRelationship : z.string().max(100).optional(),
  }),

  update: z.object({
    firstName   : z.string().min(1).max(100).transform(s => s.trim()).optional(),
    lastName    : z.string().min(1).max(100).transform(s => s.trim()).optional(),
    email       : z.string().email().max(254).transform(s => s.trim().toLowerCase()).optional().or(z.literal('')),
    phone       : phone,
    location    : z.string().max(200).optional(),
    joinDate    : isoDate,
    skills      : z.array(z.string().max(100)).max(50).optional(),
    tags        : z.array(z.string().max(100)).max(50).optional(),
    status      : z.enum(VOLUNTEER_STATUSES).optional(),
    hoursContributed : z.number().min(0).max(1_000_000).optional(),
    emergencyContactName         : z.string().max(100).optional(),
    emergencyContactPhone        : phone,
    emergencyContactRelationship : z.string().max(100).optional(),
    referredBy  : z.string().max(200).optional(),
    avatar      : z.string().url().max(500).optional().or(z.literal('')),
  }).strict(),

  setLeader: z.object({
    isLeader: z.boolean(),
  }),
};

// ─── Event schemas ────────────────────────────────────────────────────────────
const EVENT_STATUSES     = ['DRAFT', 'PUBLISHED', 'UPCOMING', 'ONGOING', 'COMPLETED', 'CANCELLED'];
const EVENT_VISIBILITY   = ['public', 'private', 'members'];
const RECURRENCE_TYPES   = ['daily', 'weekly', 'monthly', 'yearly'];

// Treat '' and null as "not provided" for optional fields the UI sends as empty.
const emptyToUndefined = (v) => (v === '' || v === null ? undefined : v);
const isoDateOpt = z.preprocess(emptyToUndefined,
  z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.Z+-]+)?$/, 'Must be a valid ISO date').optional());
const eventVisibilityOpt = z.preprocess(
  (v) => (typeof v === 'string' ? v.toLowerCase() : v),
  z.enum(EVENT_VISIBILITY).optional());
const recurrenceTypeOpt = z.preprocess(emptyToUndefined, z.enum(RECURRENCE_TYPES).optional());
const uuidOrEmptyOpt = z.preprocess((v) => (v === null ? '' : v), uuid.optional().or(z.literal('')));
// eligibility can be a stringified blob or an object; route normalizes either form.
const eligibilityOpt = z.union([
  z.string().max(2000),
  z.object({}).passthrough(),
]).optional();

// Shift times may be a plain time (HH:MM or HH:MM:SS) OR a full ISO date.
// Frontend EventBuilder uses <input type="time"> which yields HH:MM.
const shiftTimeOpt = z.preprocess(emptyToUndefined,
  z.string().regex(
    /^(\d{2}:\d{2}(:\d{2})?|\d{4}-\d{2}-\d{2}(T[\d:.Z+-]+)?)$/,
    'Enter a valid time (e.g. 14:30)'
  ).optional());

const shiftSchema = z.object({
  name          : z.string().max(200).optional(),
  startTime     : shiftTimeOpt,
  endTime       : shiftTimeOpt,
  maxVolunteers : z.number().int().min(0).max(100_000).optional(),
});

const eventSchemas = {
  create: z.object({
    title                 : nonEmpty(200),
    description           : z.string().max(10_000).optional().default(''),
    category              : nonEmpty(100),
    location              : z.string().max(300).optional().default(''),
    address               : z.string().max(500).optional().default(''),
    startDate             : isoDateOpt,
    endDate               : isoDateOpt,
    spotsAvailable        : z.number().int().min(0).max(100_000).optional(),
    maxVolunteers         : z.number().int().min(0).max(100_000).optional(),
    status                : z.enum(EVENT_STATUSES).optional().default('DRAFT'),
    visibility            : eventVisibilityOpt.default('public'),
    tags                  : z.array(z.string().max(100)).max(50).optional(),
    coverImage            : z.string().url().max(500).optional().or(z.literal('')),
    images                : z.array(z.string().url().max(500)).max(20).optional(),
    contactName           : z.string().max(100).optional(),
    contactEmail          : z.string().email().max(254).optional().or(z.literal('')),
    contactPhone          : phone,
    notes                 : z.string().max(5000).optional(),
    registrationDeadline  : isoDateOpt,
    shifts                : z.array(shiftSchema).max(50).optional(),
    eligibility           : eligibilityOpt,
    needLead              : z.boolean().optional().default(false),
    leadTag               : z.string().max(100).optional(),
    recurrenceType        : recurrenceTypeOpt,
    recurrenceInterval    : z.number().int().min(1).max(365).optional(),
    recurrenceDays        : z.array(z.number().int().min(0).max(6)).max(7).optional(),
    recurrenceEndDate     : isoDateOpt,
    recurrenceCount       : z.number().int().min(1).max(365).optional(),
    programId             : uuidOrEmptyOpt,
  }),

  update: z.object({
    title                 : z.string().min(1).max(200).transform(s => s.trim()).optional(),
    description           : z.string().max(10_000).optional(),
    category              : z.string().min(1).max(100).transform(s => s.trim()).optional(),
    location              : z.string().max(300).optional(),
    address               : z.string().max(500).optional(),
    startDate             : isoDateOpt,
    endDate               : isoDateOpt,
    maxVolunteers         : z.number().int().min(0).max(100_000).optional(),
    status                : z.enum(EVENT_STATUSES).optional(),
    visibility            : eventVisibilityOpt,
    tags                  : z.array(z.string().max(100)).max(50).optional(),
    coverImage            : z.string().url().max(500).optional().or(z.literal('')),
    contactName           : z.string().max(100).optional(),
    contactEmail          : z.string().email().max(254).optional().or(z.literal('')),
    contactPhone          : phone,
    notes                 : z.string().max(5000).optional(),
    registrationDeadline  : isoDateOpt,
    programId             : uuidOrEmptyOpt,
  }),
};

// ─── Portal schemas ──────────────────────────────────────────────────────────
const portalSchemas = {
  login: z.object({
    email,
    password : z.string().min(1, 'Password is required').max(128),
  }),

  setupPassword: z.object({
    token    : z.string().min(1, 'Setup token is required'),
    password,
  }),

  forgotPassword: z.object({
    email,
  }),

  resetPassword: z.object({
    token    : z.string().min(1, 'Reset token is required'),
    password,
  }),

  updateProfile: z.object({
    firstName                    : z.string().min(1).max(100).transform(s => s.trim()).optional(),
    lastName                     : z.string().min(1).max(100).transform(s => s.trim()).optional(),
    phone                        : phone,
    availability                 : z.string().max(1000).optional(),
    emergencyContactName         : z.string().max(100).optional(),
    emergencyContactPhone        : phone,
    emergencyContactRelationship : z.string().max(100).optional(),
  }),

  signup: z.object({
    eventId  : uuid,
    shiftId  : uuid.optional().or(z.literal('').optional()),
  }),
};

// ─── Forum schemas ────────────────────────────────────────────────────────────
const FORUM_POST_TYPES     = ['discussion', 'question', 'announcement', 'resource'];
const FORUM_REPORT_REASONS = ['spam', 'harassment', 'hate_speech', 'misinformation', 'doxxing', 'off_topic', 'inappropriate', 'other'];
const MODERATION_ACTIONS   = ['approve', 'restore', 'remove', 'lock', 'unlock', 'warn', 'pending_review'];
const MODERATION_SOURCES   = ['manual', 'automated', 'ai'];

const forumSchemas = {
  createPost: z.object({
    community_id   : uuid,
    title          : nonEmpty(300),
    body           : nonEmpty(50_000),
    post_type      : z.enum(FORUM_POST_TYPES).optional().default('discussion'),
    tags           : z.array(z.string().max(50)).max(20).optional().default([]),
    external_link  : z.string().url('Must be a valid URL').max(2000).optional().or(z.literal('')),
    related_event_id: z.string().max(100).optional(),
  }),

  updatePost: z.object({
    title          : z.string().min(1).max(300).transform(s => s.trim()).optional(),
    body           : z.string().min(1).max(50_000).transform(s => s.trim()).optional(),
    tags           : z.array(z.string().max(50)).max(20).optional(),
    external_link  : z.string().url().max(2000).optional().or(z.literal('')),
  }),

  createComment: z.object({
    post_id           : uuid,
    body              : nonEmpty(10_000),
    parent_comment_id : uuid.optional(),
  }),

  updateComment: z.object({
    body: z.string().min(1).max(10_000).transform(s => s.trim()),
  }),

  vote: z.object({
    // Exactly one target
    post_id    : uuid.optional(),
    comment_id : uuid.optional(),
    value      : z.union([z.literal(1), z.literal(-1)]),
  }).refine(
    d => (d.post_id != null) !== (d.comment_id != null),
    { message: 'Exactly one of post_id or comment_id must be provided' }
  ),

  report: z.object({
    post_id    : uuid.optional(),
    comment_id : uuid.optional(),
    reason     : z.enum(FORUM_REPORT_REASONS),
    details    : z.string().max(2000).optional(),
  }).refine(
    d => (d.post_id != null) !== (d.comment_id != null),
    { message: 'Exactly one of post_id or comment_id must be provided' }
  ),

  moderationAction: z.object({
    post_id    : uuid.optional(),
    comment_id : uuid.optional(),
    action     : z.enum(MODERATION_ACTIONS),
    reason     : z.string().max(2000).optional(),
    source     : z.enum(MODERATION_SOURCES).optional().default('manual'),
  }).refine(
    d => (d.post_id != null) !== (d.comment_id != null),
    { message: 'Exactly one of post_id or comment_id must be provided' }
  ),
};

// ─── Exports ─────────────────────────────────────────────────────────────────
module.exports = {
  validate,
  schemas: {
    auth      : authSchemas,
    volunteer : volunteerSchemas,
    event     : eventSchemas,
    portal    : portalSchemas,
    forum     : forumSchemas,
  },
  z, // re-export for ad-hoc schemas in individual routes
};
