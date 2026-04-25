'use strict';

const PDFDocument = require('pdfkit');

// ── Plan cache ────────────────────────────────────────────────────────────────
// 60-second TTL — avoids a DB round-trip on every checkout while staying fresh
// enough for staff edits to propagate without a deploy.
let _plansCache    = null;
let _plansCacheExp = 0;

async function getPlans(pool) {
  if (_plansCache && Date.now() < _plansCacheExp) return _plansCache;
  const { rows } = await pool.query(
    'SELECT * FROM plans WHERE active = true ORDER BY sort_order'
  );
  _plansCache    = rows;
  _plansCacheExp = Date.now() + 60_000;
  return rows;
}

function invalidatePlansCache() {
  _plansCache    = null;
  _plansCacheExp = 0;
}

async function resolveStripePrice(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.stripe_price_ids?.[cycle];
  return id || null;
}

async function resolvePayPalPlanId(pool, planId, cycle) {
  const plans = await getPlans(pool);
  const plan  = plans.find(p => p.id === planId);
  const id    = plan?.paypal_plan_ids?.[cycle];
  return id || null;
}

/**
 * Idempotently create-or-fetch a Stripe customer for an org.
 * Uses an atomic UPDATE with AND stripe_customer_id IS NULL to prevent
 * duplicate customers under concurrent requests.
 * Returns the stripe_customer_id string.
 */
async function ensureStripeCustomer(stripe, pool, orgId) {
  const { rows } = await pool.query(
    'SELECT stripe_customer_id, email, full_name, tax_exempt FROM users WHERE id = $1',
    [orgId]
  );
  if (!rows.length) throw new Error(`ensureStripeCustomer: org ${orgId} not found`);
  const user = rows[0];
  if (user.stripe_customer_id) return user.stripe_customer_id;

  const customer = await stripe.customers.create({
    email: user.email,
    name:  user.full_name,
    ...(user.tax_exempt ? { tax_exempt: 'exempt' } : {}),
  });

  const claim = await pool.query(
    'UPDATE users SET stripe_customer_id = $1 WHERE id = $2 AND stripe_customer_id IS NULL RETURNING stripe_customer_id',
    [customer.id, orgId]
  );
  if (claim.rowCount === 0) {
    // Concurrent request claimed the slot first — use whatever is in DB now
    const { rows: refetch } = await pool.query(
      'SELECT stripe_customer_id FROM users WHERE id = $1', [orgId]
    );
    return refetch[0]?.stripe_customer_id ?? customer.id;
  }
  return customer.id;
}

async function generateInvoicePdf({ invoice, orgName, orgEmail }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('end',  () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header — company name
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827')
       .text('VolunteerFlow', 50, 50);
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280')
       .text('billing@volunteerflow.us', 50, 76);

    // Invoice label + short ID (right-aligned)
    const shortId = invoice.id.startsWith('in_')
      ? invoice.id.slice(0, 14).toUpperCase()
      : `#${invoice.id.slice(0, 8).toUpperCase()}`;
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#111827')
       .text('INVOICE', 0, 50, { align: 'right' });
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280')
       .text(shortId, 0, 76, { align: 'right' });
    doc.text(
      new Date(invoice.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
      0, 90, { align: 'right' }
    );

    // Divider
    doc.moveTo(50, 115).lineTo(545, 115).strokeColor('#e5e7eb').lineWidth(1).stroke();

    // Bill To
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6b7280').text('BILL TO', 50, 130);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827').text(orgName, 50, 145);
    doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text(orgEmail || '', 50, 161);

    // Line item table
    const tableTop = 220;
    const currency = (invoice.currency || 'usd').toUpperCase();
    const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency })
      .format(invoice.amount_cents / 100);

    doc.font('Helvetica-Bold').fontSize(9).fillColor('#6b7280');
    doc.text('DESCRIPTION', 50, tableTop);
    doc.text('AMOUNT', 0, tableTop, { align: 'right' });
    doc.moveTo(50, tableTop + 14).lineTo(545, tableTop + 14).strokeColor('#e5e7eb').lineWidth(0.5).stroke();

    const rowY = tableTop + 24;
    doc.font('Helvetica').fontSize(10).fillColor('#111827')
       .text(invoice.description || 'VolunteerFlow subscription', 50, rowY, { width: 380 });
    doc.text(amount, 0, rowY, { align: 'right' });

    // Total
    const totalY = rowY + 50;
    doc.moveTo(350, totalY - 6).lineTo(545, totalY - 6).strokeColor('#e5e7eb').lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#111827').text('Total', 350, totalY);
    doc.text(amount, 0, totalY, { align: 'right' });

    // Footer
    doc.font('Helvetica').fontSize(8).fillColor('#9ca3af').text(
      'Thank you for your business. Questions? Contact billing@volunteerflow.us',
      50, 720, { align: 'center', width: 495 }
    );

    doc.end();
  });
}

const BILLING_FROM = 'VolunteerFlow Billing <billing@volunteerflow.us>';

async function uploadInvoicePdf(supabase, bucket, buffer, invoiceId) {
  const path = `invoices/${invoiceId}.pdf`;
  const storageRef = supabase.storage.from(bucket);
  const { error } = await storageRef.upload(path, buffer, {
    contentType: 'application/pdf',
    upsert: true,
  });
  if (error) throw new Error(`Supabase upload failed: ${error.message}`);
  const { data } = storageRef.getPublicUrl(path);
  return data.publicUrl;
}

async function sendReceiptEmail({ sendEmail, orgEmail, orgName, invoice, pdfUrl }) {
  const currency = (invoice.currency || 'usd').toUpperCase();
  const amount   = new Intl.NumberFormat('en-US', { style: 'currency', currency })
    .format(invoice.amount_cents / 100);
  const subject  = `Your VolunteerFlow receipt — ${amount}`;
  const invoiceLink = pdfUrl || invoice.invoice_url || '';
  const text = [
    `Hi ${orgName},`,
    '',
    `Thank you for your payment of ${amount}. Your VolunteerFlow subscription is active.`,
    invoiceLink ? `View your invoice: ${invoiceLink}` : '',
    '',
    'Questions? Reply to this email or contact billing@volunteerflow.us',
    '',
    'The VolunteerFlow Team',
  ].join('\n');
  const html = `<p>Hi <strong>${orgName}</strong>,</p>
<p>Thank you for your payment of <strong>${amount}</strong>. Your VolunteerFlow subscription is active.</p>
${invoiceLink ? `<p><a href="${invoiceLink}">Download your invoice (PDF)</a></p>` : ''}
<p>Questions? Contact <a href="mailto:billing@volunteerflow.us">billing@volunteerflow.us</a></p>
<p>The VolunteerFlow Team</p>`;
  await sendEmail(orgEmail, subject, text, BILLING_FROM, html);
}

async function sendPaymentFailedEmail({ sendEmail, orgEmail, orgName }) {
  const subject = 'Action required: VolunteerFlow payment failed';
  const text = [
    `Hi ${orgName},`,
    '',
    'We were unable to process your most recent VolunteerFlow payment.',
    'Please update your payment method to keep your subscription active.',
    '',
    'Contact billing@volunteerflow.us if you need help.',
    '',
    'The VolunteerFlow Team',
  ].join('\n');
  const html = `<p>Hi <strong>${orgName}</strong>,</p>
<p>We were unable to process your most recent VolunteerFlow payment. Please update your payment method to keep your subscription active.</p>
<p>Contact <a href="mailto:billing@volunteerflow.us">billing@volunteerflow.us</a> if you need help.</p>
<p>The VolunteerFlow Team</p>`;
  await sendEmail(orgEmail, subject, text, BILLING_FROM, html);
}

async function sendTrialEndingEmail({ sendEmail, orgEmail, orgName, trialEndDate }) {
  const dateStr = new Date(trialEndDate).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const subject = `Your VolunteerFlow trial ends on ${dateStr}`;
  const text = [
    `Hi ${orgName},`,
    '',
    `Your VolunteerFlow free trial ends on ${dateStr}.`,
    'Add a payment method to keep access to all features without interruption.',
    '',
    'Questions? Contact billing@volunteerflow.us',
    '',
    'The VolunteerFlow Team',
  ].join('\n');
  const html = `<p>Hi <strong>${orgName}</strong>,</p>
<p>Your VolunteerFlow free trial ends on <strong>${dateStr}</strong>. Add a payment method to keep access to all features without interruption.</p>
<p>Questions? Contact <a href="mailto:billing@volunteerflow.us">billing@volunteerflow.us</a></p>
<p>The VolunteerFlow Team</p>`;
  await sendEmail(orgEmail, subject, text, BILLING_FROM, html);
}

module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
  ensureStripeCustomer,
  generateInvoicePdf,
  uploadInvoicePdf,
  sendReceiptEmail,
  sendPaymentFailedEmail,
  sendTrialEndingEmail,
};
