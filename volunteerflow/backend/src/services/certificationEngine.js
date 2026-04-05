'use strict';

/**
 * Certification Alert Engine
 *
 * Runs on a periodic interval (every 6 hours by default).
 * Checks volunteer_certifications for upcoming/expired certs and fires
 * email + SMS alerts at configured day thresholds, deduplicating via
 * certification_alerts_sent.
 *
 * Also exports helpers used by routes (status calculation, etc.)
 */

const { sendEmail, sendSms } = require('../mailer');

// ── Status helpers ────────────────────────────────────────────────────────────

/**
 * Returns 'active' | 'expiring_soon' | 'expired' | 'no_expiry'
 * @param {string|null} expiryDate  ISO date string or null
 * @param {number[]}    alertDays   thresholds from cert type
 */
function certStatus(expiryDate, alertDays = [30, 14, 7]) {
  if (!expiryDate) return 'no_expiry';
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const expiry = new Date(expiryDate);
  expiry.setHours(0, 0, 0, 0);

  const diffMs   = expiry - now;
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0)                          return 'expired';
  const maxThreshold = Math.max(...alertDays, 0);
  if (diffDays <= maxThreshold)              return 'expiring_soon';
  return 'active';
}

/**
 * Compute expiry date from issue date + validity_days.
 * Returns ISO date string or null if no expiry.
 */
function computeExpiry(issueDateStr, validityDays) {
  if (!validityDays) return null;
  const d = new Date(issueDateStr);
  d.setDate(d.getDate() + validityDays);
  return d.toISOString().split('T')[0];
}

// ── Alert sweep ───────────────────────────────────────────────────────────────

async function runCertificationAlerts(pool) {
  const client = await pool.connect();
  let locked = false;
  try {
    // Distributed lock — ensures only one instance runs this sweep when horizontally scaled.
    // The lock key is a stable integer derived from the job name.
    const { rows: lockRows } = await client.query(
      `SELECT pg_try_advisory_lock(hashtext('cert_alert_sweep')) AS locked`,
    );
    if (!lockRows[0].locked) return; // another instance is already running this sweep
    locked = true;

    // Fetch all certs that have an expiry date and are not yet expired
    const { rows: certs } = await client.query(`
      SELECT
        vc.id,
        vc.org_id,
        vc.volunteer_id,
        vc.expiry_date,
        ct.name          AS cert_name,
        ct.alert_days,
        v.email          AS volunteer_email,
        v.phone          AS volunteer_phone,
        COALESCE(v.first_name || ' ' || v.last_name, v.email) AS volunteer_name,
        os.org_name
      FROM volunteer_certifications vc
      JOIN certification_types ct ON ct.id = vc.cert_type_id
      JOIN volunteers v            ON v.id  = vc.volunteer_id
      JOIN org_settings os         ON os.id = vc.org_id
      WHERE vc.expiry_date IS NOT NULL
        AND vc.expiry_date >= CURRENT_DATE
    `);

    let alertsFired = 0;

    for (const cert of certs) {
      const expiry  = new Date(cert.expiry_date);
      const now     = new Date();
      now.setHours(0, 0, 0, 0);
      const diffDays = Math.floor((expiry - now) / (1000 * 60 * 60 * 24));

      const thresholds = Array.isArray(cert.alert_days) ? cert.alert_days : [30, 14, 7];

      for (const threshold of thresholds) {
        if (diffDays > threshold) continue; // not within window yet

        // --- Email alert ---
        try {
          await client.query(
            `INSERT INTO certification_alerts_sent (id, cert_id, alert_days, channel)
             VALUES (gen_random_uuid()::TEXT, $1, $2, 'email')
             ON CONFLICT DO NOTHING`,
            [cert.id, threshold],
          );
          // Only send if this was actually a new insert (not a conflict)
          // We use RETURNING to check
        } catch { /* swallow */ }

        const { rowCount: emailNew } = await client.query(
          `INSERT INTO certification_alerts_sent (id, cert_id, alert_days, channel)
           VALUES (gen_random_uuid()::TEXT, $1, $2, 'email')
           ON CONFLICT (cert_id, alert_days, channel) DO NOTHING`,
          [cert.id, threshold],
        );

        if (emailNew > 0 && cert.volunteer_email) {
          const subject = `Reminder: ${cert.cert_name} expires in ${diffDays} day${diffDays !== 1 ? 's' : ''}`;
          const body    = [
            `Hi ${cert.volunteer_name},`,
            '',
            `Your ${cert.cert_name} certification for ${cert.org_name} is expiring in ${diffDays} day${diffDays !== 1 ? 's' : ''} (${cert.expiry_date}).`,
            '',
            'Please renew your certification and upload the updated document to keep your volunteer profile compliant.',
            '',
            `Organisation: ${cert.org_name}`,
          ].join('\n');

          await sendEmail(cert.volunteer_email, subject, body).catch((e) =>
            console.error(`[CertAlerts] email failed for cert ${cert.id}:`, e.message),
          );
          alertsFired++;
        }

        // --- SMS alert (only when Twilio is configured) ---
        if (process.env.TWILIO_ACCOUNT_SID && cert.volunteer_phone) {
          const { rowCount: smsNew } = await client.query(
            `INSERT INTO certification_alerts_sent (id, cert_id, alert_days, channel)
             VALUES (gen_random_uuid()::TEXT, $1, $2, 'sms')
             ON CONFLICT (cert_id, alert_days, channel) DO NOTHING`,
            [cert.id, threshold],
          );

          if (smsNew > 0) {
            const smsBody = `[${cert.org_name}] Reminder: your ${cert.cert_name} expires in ${diffDays} days (${cert.expiry_date}). Please renew.`;
            await sendSms(cert.volunteer_phone, smsBody).catch((e) =>
              console.error(`[CertAlerts] SMS failed for cert ${cert.id}:`, e.message),
            );
            alertsFired++;
          }
        }
      }
    }

    if (alertsFired > 0) {
      console.log(`[CertAlerts] Sweep complete — ${alertsFired} alert(s) sent`);
    }
  } catch (err) {
    console.error('[CertAlerts] Sweep error:', err.message);
  } finally {
    if (locked) {
      await client.query(`SELECT pg_advisory_unlock(hashtext('cert_alert_sweep'))`).catch(() => {});
    }
    client.release();
  }
}

// ── Compliance summary ────────────────────────────────────────────────────────

/**
 * Returns per-volunteer compliance summary for an org.
 * Used by the dashboard endpoint.
 */
async function getComplianceSummary(pool, orgId) {
  const { rows } = await pool.query(`
    SELECT
      ct.id              AS type_id,
      ct.name            AS type_name,
      ct.is_mandatory,
      COUNT(DISTINCT v.id)                                                    AS total_volunteers,
      COUNT(DISTINCT vc.volunteer_id)                                         AS has_cert,
      COUNT(DISTINCT vc.volunteer_id) FILTER (
        WHERE vc.expiry_date IS NOT NULL AND vc.expiry_date < CURRENT_DATE
      )                                                                       AS expired_count,
      COUNT(DISTINCT vc.volunteer_id) FILTER (
        WHERE vc.expiry_date IS NOT NULL
          AND vc.expiry_date >= CURRENT_DATE
          AND vc.expiry_date <= CURRENT_DATE + INTERVAL '30 days'
      )                                                                       AS expiring_soon_count
    FROM certification_types ct
    CROSS JOIN volunteers v
    LEFT JOIN volunteer_certifications vc
           ON vc.cert_type_id = ct.id AND vc.volunteer_id = v.id
    WHERE ct.org_id = $1
      AND ct.is_active = TRUE
      AND v.org_id    = $1
      AND v.status   != 'deleted'
    GROUP BY ct.id, ct.name, ct.is_mandatory
    ORDER BY ct.is_mandatory DESC, ct.name
  `, [orgId]);
  return rows;
}

module.exports = { runCertificationAlerts, getComplianceSummary, certStatus, computeExpiry };
