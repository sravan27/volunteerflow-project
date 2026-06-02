'use strict';
/**
 * Shared helpers, row mappers, and domain constants.
 * Extracted from index.js — pass `pool` to functions that need DB access.
 */
const crypto = require('crypto');

// ── Milestone definitions ──────────────────────────────────────────────────────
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

async function getEnabledMilestoneDefs(pool, orgId) {
  const { rows: existing } = await pool.query(
    'SELECT type, value, enabled FROM milestone_defs WHERE org_id = $1',
    [orgId]
  );
  if (existing.length === 0) {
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

    const crypto = require('crypto');
    for (const def of newMilestones) {
      await pool.query(
        `INSERT INTO milestones (id, org_id, volunteer_id, type, value)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (org_id, volunteer_id, type, value) DO NOTHING`,
        [crypto.randomUUID(), orgId, volunteerId, def.type, def.value]
      );
      const badgeTypeId = `sys_${orgId}_${def.type}_${def.value}`;
      await pool.query(
        `INSERT INTO badge_types (id, org_id, name, description, icon, color, criteria)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
        [badgeTypeId, orgId, def.name, def.description, def.icon, def.color, `system:milestone:${def.type}:${def.value}`]
      );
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

// ── Utility helpers ────────────────────────────────────────────────────────────
function jsn(v) {
  return v === undefined || v === null ? null : JSON.stringify(v);
}

function parseIntParam(value, fallback, min = 1, max = Infinity) {
  const n = parseInt(value, 10);
  if (Number.isNaN(n) || n < min || n > max) return fallback;
  return n;
}

function generateId() {
  return crypto.randomUUID();
}

function pick(obj, keys) {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => keys.includes(k)));
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ── Audit logger ───────────────────────────────────────────────────────────────
function logAudit(pool, { req, category, verb, resource, detail = '' }) {
  const userId   = req?.user?.sub      || '';
  const userName = req?.user?.fullName || 'System';
  const userRole = req?.user?.role     || 'system';
  const orgId    = req?.orgId          || req?.user?.sub || '';
  const ip       = req
    ? (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim()
    : '';

  // If this request came through staff impersonation, prefix the detail with attribution.
  // Guard on supportSessionId — if it is missing the note is omitted rather than logging "session=null".
  // Budget the prefix first so it is never silently truncated; String() coercion handles non-string detail.
  const impersonationNote = req?.isImpersonation && req?.supportSessionId
    ? `[staff_support session=${req.supportSessionId}] `
    : '';
  const detailBudget = 500 - impersonationNote.length;
  const finalDetail  = impersonationNote + String(detail).slice(0, detailBudget);

  const id = crypto.randomUUID();
  pool.query(
    `INSERT INTO audit_logs (id, org_id, user_id, user_name, user_role, category, verb, resource, detail, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [id, orgId, userId, userName, userRole, category, verb, resource, finalDetail, ip]
  ).catch((err) => console.error('[audit] write error:', err.message));
}

// ── Row mappers ────────────────────────────────────────────────────────────────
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
    base.volunteer = { id: r.volunteer_id, firstName: r.vol_first_name, lastName: r.vol_last_name, email: r.vol_email };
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

// ── Field allowlists ───────────────────────────────────────────────────────────
const VOLUNTEER_UPDATABLE = ['firstName', 'lastName', 'email', 'phone', 'location', 'joinDate', 'avatar', 'skills', 'tags', 'status', 'hoursContributed', 'emergencyContactName', 'emergencyContactPhone', 'emergencyContactRelationship', 'referredBy'];
const VOLUNTEER_COL_MAP = {
  firstName: 'first_name', lastName: 'last_name', email: 'email',
  phone: 'phone', location: 'location', joinDate: 'join_date',
  avatar: 'avatar', skills: 'skills', tags: 'tags', hoursContributed: 'hours_contributed', status: 'status',
  emergencyContactName: 'emergency_contact_name', emergencyContactPhone: 'emergency_contact_phone',
  emergencyContactRelationship: 'emergency_contact_relationship', referredBy: 'referred_by',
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

// ── Recurring-event date generator ────────────────────────────────────────────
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

module.exports = {
  MILESTONE_DEFS, getEnabledMilestoneDefs, checkAndAwardMilestones,
  jsn, parseIntParam, generateId, pick, formatBytes, logAudit, buildSet,
  mapVolunteer, mapEvent, mapApplication, mapFolder, mapFormSubmission, mapFile,
  generateRecurringDates,
  VOLUNTEER_UPDATABLE, VOLUNTEER_COL_MAP, VOLUNTEER_JSONB,
  EVENT_UPDATABLE, EVENT_COL_MAP, EVENT_JSONB,
  APPLICATION_UPDATABLE, APPLICATION_COL_MAP, APPLICATION_JSONB,
  APPLICATION_STATUSES, VETTING_STAGES, VOLUNTEER_STATUSES, EVENT_STATUSES,
};
