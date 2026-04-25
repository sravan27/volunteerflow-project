/**
 * Backfill Stripe customers for orgs with NULL stripe_customer_id.
 *
 * Usage (from volunteerflow/backend):
 *   node scripts/backfill-stripe-customers.js
 *   node scripts/backfill-stripe-customers.js --dry-run   # prints plan, no API calls
 *
 * Requires DATABASE_URL and STRIPE_SECRET_KEY in .env (or environment).
 * Safe to re-run — skips rows that already have a stripe_customer_id.
 */

'use strict';

require('dotenv').config();
const { Pool } = require('pg');
const Stripe   = require('stripe');

const DRY_RUN = process.argv.includes('--dry-run');

const pool   = new Pool({ connectionString: process.env.DATABASE_URL });
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });

async function main() {
  // org_id = id selects only org owner rows (team members have org_id = owner's id)
  const { rows } = await pool.query(
    `SELECT id, email, full_name, tax_exempt, plan
     FROM users
     WHERE stripe_customer_id IS NULL
       AND org_id = id
     ORDER BY created_at ASC`
  );

  if (rows.length === 0) {
    console.log('No orgs missing a Stripe customer. Nothing to do.');
    await pool.end();
    return;
  }

  console.log(`Found ${rows.length} org(s) without a Stripe customer${DRY_RUN ? ' (DRY RUN)' : ''}:`);
  rows.forEach(r => console.log(`  - ${r.id} | ${r.email} | plan=${r.plan}`));

  if (DRY_RUN) {
    console.log('\nDry run complete — no Stripe API calls made.');
    await pool.end();
    return;
  }

  let created = 0;
  let skipped = 0;
  let errors  = 0;

  for (const row of rows) {
    try {
      const customer = await stripe.customers.create({
        email:    row.email,
        name:     row.full_name,
        metadata: { orgId: row.id },
        ...(row.tax_exempt ? { tax_exempt: 'exempt' } : {}),
      });

      const claim = await pool.query(
        'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING id',
        [customer.id, row.id]
      );

      if (claim.rowCount === 0) {
        console.log(`  SKIP  ${row.id} — stripe_customer_id set by concurrent process, Stripe customer ${customer.id} may be orphaned`);
        skipped++;
      } else {
        console.log(`  OK    ${row.id} → ${customer.id}`);
        created++;
      }
    } catch (err) {
      console.error(`  ERROR ${row.id}: ${err.message}`);
      errors++;
    }
  }

  console.log(`\nDone: ${created} created, ${skipped} skipped, ${errors} errors.`);
  await pool.end();
}

main().catch(async err => {
  console.error('Fatal:', err.message);
  await pool.end();
  process.exit(1);
});
