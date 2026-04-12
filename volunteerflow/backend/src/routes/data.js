const express = require('express');
const crypto = require('crypto');
const { createAlert } = require('../staff/alertService');

module.exports = function createDataRouter({ pool, requireAuth, requireAdmin, generateId, logAudit, io }) {
  const router = express.Router();

  // ===== DATA ROUTES =====

  router.post('/feedback', requireAuth, async (req, res) => {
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
      // Fire staff alert: feedback submitted
      createAlert(pool, io, {
        type: 'negative_feedback',
        orgId: req.orgId,
        orgName: orgName,
        message: `${orgName} submitted ${type}: "${message.trim().slice(0, 80)}${message.trim().length > 80 ? '…' : ''}"`,
        metadata: { type, message_preview: message.trim().slice(0, 200) },
      }).catch(() => {});
      res.json({ success: true });
    } catch (err) {
      console.error('[POST /feedback]', err.message);
      res.status(500).json({ success: false, error: 'Server error' });
    }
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

  router.get('/export', requireAuth, async (req, res) => {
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
      console.error('GET /export error:', err.message);
      res.status(500).json({ success: false, error: 'Export failed' });
    }
  });

  router.get('/retention', requireAuth, async (req, res) => {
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
      console.error('GET /retention error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to load retention settings' });
    }
  });

  router.put('/retention', requireAuth, async (req, res) => {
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
      console.error('PUT /retention error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to save retention settings' });
    }
  });

  // Danger zone: wipe all application records
  router.delete('/applications', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { rowCount } = await pool.query('DELETE FROM applications WHERE org_id = $1', [req.orgId]);
      logAudit({ req, category: 'data', verb: 'delete', resource: 'Applications', detail: `${rowCount} records wiped` });
      res.json({ success: true, deleted: rowCount });
    } catch (err) {
      console.error('DELETE /applications error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to reset applications' });
    }
  });

  // Danger zone: wipe entire org data
  router.delete('/account', requireAuth, requireAdmin, async (req, res) => {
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
      await client.query(`UPDATE users SET plan = 'launch', billing_cycle = 'monthly', plan_updated_at = NOW(),
        stripe_subscription_id = NULL, paypal_subscription_id = NULL, subscription_status = NULL, billing_provider = NULL
        WHERE id = $1`, [req.user.sub]);
      await client.query(`UPDATE org_settings SET org_name='', org_email='', phone='', address='', description='',
        logo_url='', logo_base64='', tax_id='', portal_name='', portal_subdomain='', welcome_heading='', welcome_subtext='', footer_text='' WHERE id=$1`, [req.orgId]);
      await client.query('COMMIT');
      logAudit({ req, category: 'data', verb: 'delete', resource: 'Organization', detail: 'Full org wipe' });
      res.json({ success: true });
    } catch (err) {
      await client.query('ROLLBACK');
      console.error('DELETE /account error:', err.message);
      res.status(500).json({ success: false, error: 'Failed to delete organization data' });
    } finally {
      client.release();
    }
  });

  return router;
};
