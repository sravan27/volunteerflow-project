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

module.exports = {
  getPlans,
  invalidatePlansCache,
  resolveStripePrice,
  resolvePayPalPlanId,
  generateInvoicePdf,
};
