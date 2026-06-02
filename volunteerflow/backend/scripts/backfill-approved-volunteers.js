'use strict';
/**
 * Backfill volunteers + portal-setup invites for already-APPROVED form
 * submissions that never got a volunteer record.
 *
 * Why this exists: approvals inserted volunteers with status 'active' (lowercase),
 * which violated the volunteers.chk_vol_status CHECK constraint. The INSERT threw
 * and the error was swallowed, so APPROVED volunteer submissions were left with
 * volunteer_id = NULL and no invite email ever went out. The casing is now fixed
 * (status 'ACTIVE'); this script repairs the rows approved while it was broken.
 *
 * Usage:
 *   node scripts/backfill-approved-volunteers.js            # dry run (lists, sends nothing)
 *   node scripts/backfill-approved-volunteers.js --commit   # create volunteers + send invites
 */

require('dotenv').config();
const { Pool } = require('pg');
const { approveVolunteerSubmission } = require('../src/lib/approvalInvite');

const COMMIT = process.argv.includes('--commit');

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL && process.env.DATABASE_URL.includes('localhost')
      ? false
      : { rejectUnauthorized: false },
  });

  try {
    const { rows } = await pool.query(
      `SELECT * FROM form_submissions
         WHERE status = 'APPROVED'
           AND applicant_type = 'volunteer'
           AND COALESCE(NULLIF(TRIM(email), ''), NULL) IS NOT NULL
           AND volunteer_id IS NULL
         ORDER BY created_at ASC`
    );

    console.log(`Found ${rows.length} orphaned APPROVED volunteer submission(s).`);
    if (!rows.length) return;

    if (!COMMIT) {
      console.log('\nDRY RUN — pass --commit to create volunteers and send invites.\n');
      for (const s of rows) {
        console.log(`  • ${s.email}  (org ${s.org_id}, submission ${s.id}, ${s.name || 'no name'})`);
      }
      return;
    }

    let ok = 0, failed = 0;
    for (const s of rows) {
      const res = await approveVolunteerSubmission({ pool, orgId: s.org_id, submission: s });
      if (res.ok) {
        ok++;
        console.log(`  ✓ ${s.email} → volunteer ${res.volunteerId}, invite sent`);
      } else {
        failed++;
        console.log(`  ✗ ${s.email} → ${res.reason || 'failed'} (volunteer ${res.volunteerId || 'not created'})`);
      }
    }
    console.log(`\nDone. ${ok} succeeded, ${failed} failed.`);
    if (failed) {
      console.log('Failures with reason "no-email"/"error": check the volunteer email and the Resend domain (buildFrom uses @volunteerflow.us — it must be a verified Resend sending domain).');
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Backfill error:', err.message);
  process.exit(1);
});
