'use strict';
const express = require('express');

module.exports = function createSwapRequestsRouter({
  pool,
  requireAuth,
  generateId,
  logAudit,
  writeLimiter,
}) {
  const router = express.Router();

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

  // GET /api/swap-requests (staff view)
  router.get('/', requireAuth, async (req, res) => {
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

  // POST /api/swap-requests/:id/approve (staff approve)
  router.post('/:id/approve', requireAuth, writeLimiter, async (req, res) => {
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

      // Check if acceptor already has any application for this event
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

  // POST /api/swap-requests/:id/reject (staff reject)
  router.post('/:id/reject', requireAuth, writeLimiter, async (req, res) => {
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

  return router;
};
