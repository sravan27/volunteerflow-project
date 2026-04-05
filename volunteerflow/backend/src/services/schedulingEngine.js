'use strict';

/**
 * AI Scheduling Engine
 *
 * Scores every active volunteer for each shift in an event, detects
 * conflicts, and (optionally) calls the AI service for natural-language
 * reasoning.  All heavy lifting is in-process PostgreSQL + JavaScript so
 * suggestions are fast even without an AI API key.
 *
 * Scoring weights (total = 100 pts):
 *   skills / role match      30
 *   availability match        20
 *   certification compliance  20
 *   participation history     15
 *   hours balance (fairness)  10
 *   tag / interest match       5
 */

const aiService = require('./ai.service');

// ── Availability helpers ──────────────────────────────────────────────────────

const DAY_MAP = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/** Convert "HH:MM" → minutes since midnight */
function toMinutes(timeStr) {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

/**
 * Check whether a volunteer's stored availability covers a shift slot.
 * Returns score 0-20.
 */
function availabilityScore(availability, shiftDate, startTime, endTime) {
  if (!availability || (!availability.days?.length && !availability.times?.length)) {
    return 10; // No constraints = assume available (partial credit)
  }

  let score = 0;

  // Day match
  if (availability.days?.length) {
    const dayNum = new Date(shiftDate + 'T12:00:00').getDay(); // 0-6
    const matchKey = Object.entries(DAY_MAP).find(([, n]) => n === dayNum)?.[0];
    if (matchKey && availability.days.includes(matchKey)) score += 10;
  } else {
    score += 10;
  }

  // Time overlap
  if (availability.times?.length && startTime && endTime) {
    const shiftStart = toMinutes(startTime);
    const shiftEnd   = toMinutes(endTime);
    const hasOverlap = availability.times.some((slot) => {
      const [s, e] = slot.split('-').map(toMinutes);
      return s <= shiftStart && shiftEnd <= e;
    });
    if (hasOverlap) score += 10;
  } else {
    score += 10;
  }

  return Math.min(score, 20);
}

/** Normalise a skill string for fuzzy comparison */
function normSkill(s) { return String(s ?? '').toLowerCase().trim().replace(/[^a-z0-9]/g, ''); }

/**
 * Skills / role score (0-30).
 * Compares volunteer skills to shift.role and any required_skills on the event.
 */
function skillScore(volunteerSkills = [], shiftRole = '', requiredSkills = []) {
  const volNorm = (volunteerSkills || []).map(normSkill);
  let score = 0;

  // Role exact/partial match (up to 20)
  const roleNorm = normSkill(shiftRole);
  if (roleNorm && volNorm.some((s) => s === roleNorm || s.includes(roleNorm) || roleNorm.includes(s))) {
    score += 20;
  } else if (roleNorm && volNorm.some((s) => s.length > 3 && roleNorm.includes(s.slice(0, 3)))) {
    score += 8; // prefix match
  }

  // Required skills match (up to 10)
  if (requiredSkills.length > 0) {
    const matched = requiredSkills.filter((rs) => {
      const rsn = normSkill(rs);
      return volNorm.some((vs) => vs === rsn || vs.includes(rsn) || rsn.includes(vs));
    }).length;
    score += Math.round((matched / requiredSkills.length) * 10);
  } else {
    score += 5; // no skill requirements = partial credit
  }

  return Math.min(score, 30);
}

/** Certification compliance score (0-20). */
function certScore(volunteerCertIds = [], requiredCertTypeIds = []) {
  if (!requiredCertTypeIds.length) return 20; // No requirements = full score
  const matched = requiredCertTypeIds.filter((id) => volunteerCertIds.includes(id)).length;
  return Math.round((matched / requiredCertTypeIds.length) * 20);
}

/** Missing cert IDs (for conflict reporting). */
function missingCerts(volunteerCertIds, requiredCertTypeIds) {
  return requiredCertTypeIds.filter((id) => !volunteerCertIds.includes(id));
}

/**
 * History score (0-15).
 * Counts how many times the volunteer has previously been APPROVED to this org's events.
 */
function historyScore(pastApproved = 0) {
  // 1 approved = 5, 2-4 = 10, 5+ = 15
  if (pastApproved <= 0) return 0;
  if (pastApproved === 1) return 5;
  if (pastApproved < 5)  return 10;
  return 15;
}

/**
 * Hours balance / fairness score (0-10).
 * Favours volunteers with fewer recent hours (equitable distribution).
 */
function hoursBalanceScore(recentHours = 0, maxHoursInCohort = 1) {
  if (maxHoursInCohort === 0) return 10;
  const ratio = recentHours / maxHoursInCohort;
  // Lower ratio = higher score (fairness)
  return Math.round((1 - Math.min(ratio, 1)) * 10);
}

/** Tag/interest match (0-5). */
function tagScore(volunteerTags = [], shiftTags = []) {
  if (!shiftTags.length) return 5;
  const vt = (volunteerTags || []).map(normSkill);
  const st = shiftTags.map(normSkill);
  const matched = st.filter((t) => vt.includes(t)).length;
  return Math.min(Math.round((matched / st.length) * 5), 5);
}

// ── Conflict detection ────────────────────────────────────────────────────────

/**
 * Check if a volunteer is already approved for another overlapping shift.
 * Returns array of conflict descriptors.
 */
function detectConflicts(volunteer, shift, existingAssignments) {
  const conflicts = [];
  const shiftDay   = shift.date;
  const shiftStart = toMinutes(shift.startTime);
  const shiftEnd   = toMinutes(shift.endTime);

  for (const a of existingAssignments) {
    if (a.volunteerId !== volunteer.id) continue;
    if (a.eventId === shift.eventId && a.shiftId === shift.id) continue; // same slot
    if (a.date !== shiftDay) continue;

    const aStart = toMinutes(a.startTime);
    const aEnd   = toMinutes(a.endTime);

    // Overlap check: two ranges overlap if start1 < end2 && start2 < end1
    if (shiftStart < aEnd && aStart < shiftEnd) {
      conflicts.push({
        type:        'double_booking',
        description: `Already assigned to "${a.shiftName}" (${a.eventTitle}) on ${shiftDay} ${a.startTime}–${a.endTime}`,
      });
    }
  }

  if (!volunteer.availability) return conflicts;

  const avail = volunteer.availability;
  // Day not in availability
  if (avail.days?.length) {
    const dayNum  = new Date(shiftDay + 'T12:00:00').getDay();
    const dayKey  = Object.entries(DAY_MAP).find(([, n]) => n === dayNum)?.[0];
    if (dayKey && !avail.days.includes(dayKey)) {
      conflicts.push({ type: 'availability_mismatch', description: `Not available on ${shiftDay}` });
    }
  }

  return conflicts;
}

// ── Main engine ───────────────────────────────────────────────────────────────

/**
 * Generate AI scheduling suggestions for all shifts in an event.
 *
 * @param {object} pool - pg Pool
 * @param {string} orgId
 * @param {string} eventId
 * @param {object} options - { maxPerShift, useAI, userId }
 * @returns {Promise<Suggestion[]>}
 */
async function generateSuggestions(pool, orgId, eventId, options = {}) {
  const { maxPerShift = 5, useAI = true, userId = null } = options;

  // ── Fetch event + shifts ────────────────────────────────────────────────────
  const { rows: [event] } = await pool.query(
    `SELECT id, title, shifts, tags, category FROM events WHERE id = $1 AND org_id = $2`,
    [eventId, orgId],
  );
  if (!event) throw new Error('Event not found');

  const shifts = (event.shifts || []).map((s) => ({ ...s, eventId, eventTitle: event.title }));
  if (!shifts.length) return [];

  // ── Fetch active volunteers ─────────────────────────────────────────────────
  const { rows: volunteers } = await pool.query(
    `SELECT id, first_name, last_name, email, skills, tags, hours_contributed, availability, status
     FROM volunteers
     WHERE org_id = $1 AND status IN ('ACTIVE','active','approved')
     ORDER BY first_name`,
    [orgId],
  );

  // ── Fetch past approved applications (history) ──────────────────────────────
  const { rows: pastApps } = await pool.query(
    `SELECT volunteer_id, COUNT(*) AS cnt
     FROM applications
     WHERE org_id = $1 AND status = 'APPROVED'
     GROUP BY volunteer_id`,
    [orgId],
  );
  const historyMap = {};
  for (const r of pastApps) historyMap[r.volunteer_id] = parseInt(r.cnt, 10);

  // ── Fetch existing approved shift assignments (conflict check) ──────────────
  const { rows: approvedAssignments } = await pool.query(
    `SELECT
       a.volunteer_id AS "volunteerId",
       a.event_id     AS "eventId",
       a.shift_id     AS "shiftId",
       e.title        AS "eventTitle",
       (SELECT s->>'name'      FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1) AS "shiftName",
       (SELECT s->>'date'      FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1) AS "date",
       (SELECT s->>'startTime' FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1) AS "startTime",
       (SELECT s->>'endTime'   FROM jsonb_array_elements(COALESCE(e.shifts,'[]'::jsonb)) s WHERE s->>'id' = a.shift_id LIMIT 1) AS "endTime"
     FROM applications a
     JOIN events e ON e.id = a.event_id
     WHERE a.org_id = $1 AND a.status = 'APPROVED' AND a.shift_id IS NOT NULL`,
    [orgId],
  );

  // ── Fetch valid volunteer certifications ────────────────────────────────────
  const { rows: certRows } = await pool.query(
    `SELECT volunteer_id, cert_type_id
     FROM volunteer_certifications
     WHERE org_id = $1
       AND (expiry_date IS NULL OR expiry_date >= CURRENT_DATE)`,
    [orgId],
  );
  const certMap = {};
  for (const r of certRows) {
    if (!certMap[r.volunteer_id]) certMap[r.volunteer_id] = [];
    certMap[r.volunteer_id].push(r.cert_type_id);
  }

  // ── Compute max recent hours for fairness normalisation ─────────────────────
  const maxHours = volunteers.reduce((m, v) => Math.max(m, v.hours_contributed || 0), 1);

  // ── Score all volunteers for each shift ─────────────────────────────────────
  const allSuggestions = [];

  for (const shift of shifts) {
    // Currently assigned volunteers to this shift (skip in suggestions)
    const alreadyAssigned = new Set(
      approvedAssignments
        .filter((a) => a.eventId === eventId && a.shiftId === shift.id)
        .map((a) => a.volunteerId),
    );

    const scored = [];

    for (const vol of volunteers) {
      if (alreadyAssigned.has(vol.id)) continue;

      const avail    = typeof vol.availability === 'string' ? JSON.parse(vol.availability) : (vol.availability || null);
      const volSkills = Array.isArray(vol.skills) ? vol.skills : (typeof vol.skills === 'string' ? JSON.parse(vol.skills) : []);
      const volTags   = Array.isArray(vol.tags)   ? vol.tags   : (typeof vol.tags   === 'string' ? JSON.parse(vol.tags)   : []);
      const volCerts  = certMap[vol.id] || [];

      const scores = {
        skill:        skillScore(volSkills, shift.role || '', []),
        availability: availabilityScore(avail, shift.date, shift.startTime, shift.endTime),
        certification: certScore(volCerts, []),           // No required certs on shift level by default
        history:      historyScore(historyMap[vol.id] || 0),
        hoursBalance: hoursBalanceScore(vol.hours_contributed || 0, maxHours),
        tag:          tagScore(volTags, event.tags || []),
      };

      const total = Object.values(scores).reduce((a, b) => a + b, 0);

      const conflicts = detectConflicts(
        { id: vol.id, availability: avail },
        { ...shift, eventId },
        approvedAssignments,
      );

      scored.push({
        volunteerId:   vol.id,
        volunteerName: `${vol.first_name} ${vol.last_name}`,
        email:         vol.email,
        confidence:    parseFloat(total.toFixed(2)),
        scoreBreakdown: scores,
        conflicts,
        hasConflict:   conflicts.some((c) => c.type === 'double_booking'),
      });
    }

    // Sort: no-conflict first, then by score desc
    scored.sort((a, b) => {
      if (a.hasConflict !== b.hasConflict) return a.hasConflict ? 1 : -1;
      return b.confidence - a.confidence;
    });

    const top = scored.slice(0, maxPerShift);

    for (const s of top) {
      allSuggestions.push({
        eventId,
        shiftId:    shift.id,
        shiftName:  shift.name,
        shiftDate:  shift.date,
        shiftStart: shift.startTime,
        shiftEnd:   shift.endTime,
        shiftRole:  shift.role,
        capacity:   shift.capacity,
        signedUp:   shift.signedUp || 0,
        ...s,
      });
    }
  }

  // ── Optional: AI reasoning for top suggestion per shift ─────────────────────
  if (useAI && (process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY)) {
    // Group by shift, get top-1 per shift
    const topByShift = {};
    for (const s of allSuggestions) {
      if (!topByShift[s.shiftId] && !s.hasConflict) topByShift[s.shiftId] = s;
    }

    const reasoningPromises = Object.values(topByShift).map(async (s) => {
      try {
        const { text } = await aiService.complete({
          orgId,
          userId,
          feature: 'scheduling_reasoning',
          system:  'You are a scheduling assistant. Write a single concise sentence (max 25 words) explaining why this volunteer is a good fit for this shift.',
          prompt:  `Event: "${event.title}" | Shift: "${s.shiftName}" (${s.shiftRole || 'general'}) | Volunteer: "${s.volunteerName}" | Confidence: ${s.confidence}/100 | Scores: skills=${s.scoreBreakdown.skill}/30, availability=${s.scoreBreakdown.availability}/20, history=${s.scoreBreakdown.history}/15`,
          maxTokens: 60,
        });
        s.reasoning = text?.trim();
      } catch { /* reasoning is optional */ }
    });

    await Promise.allSettled(reasoningPromises);
  }

  return allSuggestions;
}

/**
 * Persist suggestions to the DB, expiring any previous pending suggestions for the same event.
 */
async function saveSuggestions(pool, orgId, suggestions) {
  if (!suggestions.length) return [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Expire old pending suggestions for affected shifts
    const shiftIds = [...new Set(suggestions.map((s) => s.shiftId))];
    await client.query(
      `UPDATE ai_schedule_suggestions SET status = 'expired'
       WHERE org_id = $1 AND shift_id = ANY($2::text[]) AND status = 'pending'`,
      [orgId, shiftIds],
    );

    const saved = [];
    for (const s of suggestions) {
      const { rows: [row] } = await client.query(
        `INSERT INTO ai_schedule_suggestions
           (org_id, event_id, shift_id, volunteer_id, confidence, score_breakdown, conflicts, reasoning)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         RETURNING *`,
        [orgId, s.eventId, s.shiftId, s.volunteerId,
         s.confidence, JSON.stringify(s.scoreBreakdown),
         JSON.stringify(s.conflicts), s.reasoning || null],
      );
      saved.push({ ...s, id: row.id, status: row.status, generatedAt: row.generated_at });
    }

    await client.query('COMMIT');
    return saved;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Accept a suggestion: create an application (or update existing) to APPROVED.
 */
async function acceptSuggestion(pool, orgId, suggestionId, actedOnBy) {
  const { rows: [sug] } = await pool.query(
    `SELECT * FROM ai_schedule_suggestions WHERE id = $1 AND org_id = $2`,
    [suggestionId, orgId],
  );
  if (!sug) throw new Error('Suggestion not found');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Upsert application
    const { rows: [existing] } = await client.query(
      `SELECT id FROM applications
       WHERE org_id = $1 AND volunteer_id = $2 AND event_id = $3 AND shift_id = $4`,
      [orgId, sug.volunteer_id, sug.event_id, sug.shift_id],
    );

    if (existing) {
      await client.query(
        `UPDATE applications SET status = 'APPROVED', updated_at = NOW() WHERE id = $1`,
        [existing.id],
      );
    } else {
      await client.query(
        `INSERT INTO applications (org_id, volunteer_id, event_id, shift_id, status, message, created_at)
         VALUES ($1,$2,$3,$4,'APPROVED','AI assignment',NOW())`,
        [orgId, sug.volunteer_id, sug.event_id, sug.shift_id],
      );
    }

    // Mark suggestion accepted
    await client.query(
      `UPDATE ai_schedule_suggestions
       SET status = 'accepted', acted_on_at = NOW(), acted_on_by = $2
       WHERE id = $1`,
      [suggestionId, actedOnBy],
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Reject a suggestion.
 */
async function rejectSuggestion(pool, orgId, suggestionId, actedOnBy, feedback = null) {
  await pool.query(
    `UPDATE ai_schedule_suggestions
     SET status = 'rejected', acted_on_at = NOW(), acted_on_by = $3, feedback = $4
     WHERE id = $1 AND org_id = $2`,
    [suggestionId, orgId, actedOnBy, feedback],
  );
}

/**
 * Load current suggestions for an event from DB.
 */
async function getSuggestions(pool, orgId, eventId) {
  const { rows } = await pool.query(
    `SELECT
       s.*,
       v.first_name || ' ' || v.last_name AS volunteer_name,
       v.email, v.phone, v.avatar, v.skills, v.tags, v.hours_contributed
     FROM ai_schedule_suggestions s
     JOIN volunteers v ON v.id = s.volunteer_id
     WHERE s.org_id = $1 AND s.event_id = $2
     ORDER BY s.confidence DESC`,
    [orgId, eventId],
  );
  return rows.map(mapSuggestion);
}

function mapSuggestion(row) {
  return {
    id:             row.id,
    eventId:        row.event_id,
    shiftId:        row.shift_id,
    volunteerId:    row.volunteer_id,
    volunteerName:  row.volunteer_name,
    email:          row.email,
    phone:          row.phone,
    avatar:         row.avatar,
    skills:         row.skills || [],
    tags:           row.tags   || [],
    hoursContributed: row.hours_contributed,
    confidence:     parseFloat(row.confidence),
    scoreBreakdown: row.score_breakdown || {},
    conflicts:      row.conflicts || [],
    reasoning:      row.reasoning,
    status:         row.status,
    generatedAt:    row.generated_at,
    actedOnAt:      row.acted_on_at,
    feedback:       row.feedback,
  };
}

/**
 * Compute a fill-rate summary for all events in an org.
 */
async function getSchedulingStats(pool, orgId) {
  const { rows } = await pool.query(
    `SELECT
       e.id,
       e.title,
       e.start_date,
       e.shifts,
       COUNT(DISTINCT a.id) FILTER (WHERE a.status = 'APPROVED') AS assigned,
       COUNT(DISTINCT CASE WHEN s.status = 'pending' THEN s.id END) AS pending_suggestions,
       COUNT(DISTINCT CASE WHEN s.status = 'accepted' THEN s.id END) AS accepted_suggestions
     FROM events e
     LEFT JOIN applications a ON a.event_id = e.id AND a.org_id = e.org_id
     LEFT JOIN ai_schedule_suggestions s ON s.event_id = e.id AND s.org_id = e.org_id
     WHERE e.org_id = $1
       AND e.status NOT IN ('cancelled','CANCELLED')
       AND (e.start_date IS NULL OR e.start_date::date >= CURRENT_DATE - INTERVAL '1 day')
     GROUP BY e.id, e.title, e.start_date, e.shifts
     ORDER BY e.start_date ASC NULLS LAST
     LIMIT 50`,
    [orgId],
  );

  return rows.map((r) => {
    const shifts = r.shifts || [];
    const totalCapacity = shifts.reduce((sum, s) => sum + (s.capacity || 0), 0);
    const assigned = parseInt(r.assigned, 10) || 0;
    const fillRate  = totalCapacity > 0 ? Math.round((assigned / totalCapacity) * 100) : 0;
    return {
      eventId:            r.id,
      title:              r.title,
      startDate:          r.start_date,
      shiftCount:         shifts.length,
      totalCapacity,
      assigned,
      fillRate,
      pendingSuggestions: parseInt(r.pending_suggestions, 10) || 0,
      acceptedSuggestions: parseInt(r.accepted_suggestions, 10) || 0,
    };
  });
}

module.exports = {
  generateSuggestions,
  saveSuggestions,
  acceptSuggestion,
  rejectSuggestion,
  getSuggestions,
  getSchedulingStats,
};
