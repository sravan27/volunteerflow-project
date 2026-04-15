'use strict';
const express = require('express');
const crypto = require('crypto');
const { validate, schemas } = require('../middleware/validate');
const { trackEvent } = require('../services/analyticsTracker');

module.exports = function createEventsRouter({
  pool,
  requireAuth,
  parseIntParam,
  generateId,
  mapEvent,
  logAudit,
  fireWebhooks,
  fireChatNotifications,
  fireAutomation,
  getOrgSettings,
  buildFrom,
  dispatchBulk,
  jsn,
  pick,
  buildSet,
  EVENT_STATUSES,
  EVENT_UPDATABLE,
  EVENT_COL_MAP,
  EVENT_JSONB,
  withShiftCounts,
  generateRecurringDates,
  mapApplication,
  writeLimiter,
}) {
  const router = express.Router();

  const EVENTS_LIST_SQL = `
    SELECT e.*,
      (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id AND a.status = 'APPROVED') AS participant_count,
      (SELECT COUNT(*) FROM applications a WHERE a.event_id = e.id) AS application_count
    FROM events e
  `;

  router.get('/', requireAuth, async (req, res) => {
    try {
      const page = parseIntParam(req.query.page, 1, 1);
      const limit = parseIntParam(req.query.limit, 10, 1, 500);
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
        const statuses = status.split(',').map(s => s.trim()).filter(Boolean);
        if (statuses.length === 1) {
          conditions.push(`e.status = $${idx++}`);
          params.push(statuses[0]);
        } else if (statuses.length > 1) {
          conditions.push(`e.status = ANY($${idx++}::text[])`);
          params.push(statuses);
        }
      }
      if (category && typeof category === 'string') {
        conditions.push(`e.category = $${idx++}`);
        params.push(category);
      }

      const where = `WHERE ${conditions.join(' AND ')}`;
      const countRes = await pool.query(`SELECT COUNT(*) FROM events e ${where}`, params);
      const total = parseInt(countRes.rows[0].count, 10);

      const sortParam = req.query.sort;
      const orderBy = sortParam === 'start_date_asc'
        ? 'e.start_date ASC NULLS LAST'
        : sortParam === 'start_date_desc'
        ? 'e.start_date DESC NULLS LAST'
        : 'e.created_at DESC';

      const dataRes = await pool.query(
        `${EVENTS_LIST_SQL} ${where} ORDER BY ${orderBy} LIMIT $${idx} OFFSET $${idx + 1}`,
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

  router.get('/:id', requireAuth, async (req, res) => {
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

  router.get('/:id/shifts/:shiftId/signups', requireAuth, async (req, res) => {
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

  router.post('/', requireAuth, validate(schemas.event.create), async (req, res) => {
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
        trackEvent(pool, req.orgId, req.user.sub, 'event_created', { eventId: rows[0].id });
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

  router.put('/:id', requireAuth, validate(schemas.event.update), async (req, res) => {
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

  router.delete('/:id', requireAuth, async (req, res) => {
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
  router.get('/:id/suggested-volunteers', requireAuth, async (req, res) => {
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

  // ── Event volunteer count (for Compose tab) ───────────────────────────────────
  router.get('/:id/volunteer-count', requireAuth, async (req, res) => {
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

  return router;
};
