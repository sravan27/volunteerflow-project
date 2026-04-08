// ===== LOCATIONS ROUTES =====

module.exports = function createLocationsRouter({
  pool, requireAuth, requirePlan, writeLimiter, generateId, logAudit
}) {
  const express = require('express');
  const router = express.Router();

router.get('/', requireAuth, requirePlan('enterprise'), async (req, res) => {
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

router.post('/', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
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

router.put('/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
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

router.delete('/:id', requireAuth, requirePlan('enterprise'), writeLimiter, async (req, res) => {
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


  return router;
};
