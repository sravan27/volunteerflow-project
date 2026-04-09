'use strict';

const express = require('express');
const PDFDocument = require('pdfkit');
const { requireStaffAuth, requirePermission } = require('./middleware');
const { queryMetrics, VALID_RANGES } = require('./metrics');

// ── PDF helpers (module-private) ──────────────────────────────────────────────

/**
 * Format an ISO date string as "Apr 9, 2026".
 * Returns '—' for falsy input.
 */
function fmtDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short', day: 'numeric', year: 'numeric',
    });
  } catch {
    return String(iso);
  }
}

/**
 * Format cents as "$4,850". currency param is accepted but unused
 * (always USD formatting for now).
 */
function fmtMoney(cents) {
  return '$' + (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
}

/**
 * Write a page header line: "VolunteerFlow Staff Report" left + pageLabel right.
 * Uses natural doc flow; call at the start of each page.
 */
function addPageHeader(doc, pageLabel) {
  doc
    .font('Helvetica')
    .fontSize(9)
    .fillColor('#9ca3af')
    .text('VolunteerFlow Staff Report', { continued: true })
    .text(pageLabel, { align: 'right' })
    .moveDown(1);
}

/**
 * Write an amber section heading in Helvetica-Bold 13pt.
 */
function addSectionHeading(doc, title) {
  doc
    .font('Helvetica-Bold')
    .fontSize(13)
    .fillColor('#f59e0b')
    .text(title)
    .moveDown(0.4);
}

/**
 * Write a simple text-based table with fixed column widths.
 *
 * Uses explicit x/y positioning with lineBreak:false so columns stay aligned.
 * doc.y is advanced manually by ROW_H points per row — PDFKit does not
 * auto-paginate within this function, which is acceptable given LIMIT 10
 * on all data queries (max ~180px per 10-row section on an A4 page).
 */
function addTable(doc, headers, rows) {
  const MARGIN = 50;
  const ROW_H = 18; // points per row
  const colCount = headers.length;
  const colWidth = (doc.page.width - MARGIN * 2) / colCount;

  function writeRow(cells, bold) {
    const y = doc.y;
    doc
      .font(bold ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(10)
      .fillColor(bold ? '#374151' : '#111827');
    cells.forEach((cell, i) => {
      doc.text(String(cell ?? '—'), MARGIN + i * colWidth, y, {
        width: colWidth,
        lineBreak: false,
      });
    });
    doc.y = y + ROW_H;
  }

  writeRow(headers, true);
  rows.forEach(row => writeRow(row, false));
  doc.moveDown(0.5);
}

// ── Router ────────────────────────────────────────────────────────────────────

module.exports = function createReportsRouter(pool) {
  const router = express.Router();
  const auth = requireStaffAuth(pool);

  // GET /api/staff/reports/metrics?range=30d|90d|12m
  router.get('/metrics', auth, requirePermission('metrics.view', pool), async (req, res) => {
    const range = req.query.range || '30d';
    if (!VALID_RANGES.includes(range)) {
      return res.status(400).json({ error: 'Invalid range. Must be one of: 30d, 90d, 12m' });
    }

    let data;
    try {
      data = await queryMetrics(pool, range);
    } catch (err) {
      console.error('[reports/metrics] query error:', err.message);
      return res.status(500).json({ error: 'Internal server error' });
    }

    const RANGE_LABEL = { '30d': '30 Days', '90d': '90 Days', '12m': '12 Months' };
    const today = new Date().toISOString().slice(0, 10);
    const filename = `metrics-report-${range}-${today}.pdf`;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    const doc = new PDFDocument({ size: 'A4', margins: { top: 50, bottom: 50, left: 50, right: 50 } });
    doc.pipe(res);

    // Page header — first page manually; subsequent pages via event
    let pageNum = 1;
    addPageHeader(doc, `Page ${pageNum}`);
    doc.on('pageAdded', () => {
      pageNum++;
      addPageHeader(doc, `Page ${pageNum}`);
    });

    // Title block
    doc.font('Helvetica-Bold').fontSize(22).fillColor('#111827')
      .text('Metrics Report')
      .moveDown(0.3);
    doc.font('Helvetica').fontSize(11).fillColor('#6b7280')
      .text(`Range: ${RANGE_LABEL[range]} | Generated: ${fmtDate(new Date().toISOString())}`)
      .moveDown(1);

    // Key Performance Indicators
    addSectionHeading(doc, 'Key Performance Indicators');
    addTable(doc, ['Metric', 'Value'], [
      ['Active Orgs',            String(data.snapshot.total_active)],
      ['Active Trials',          String(data.snapshot.total_trials)],
      [`New Signups (${range})`, String(data.snapshot.new_signups)],
      [`Churned (${range})`,     String(data.snapshot.churned)],
      ['MRR (this month)',       fmtMoney(data.snapshot.mrr_cents)],
      ['Avg Activity Score',     String(data.snapshot.avg_activity_score)],
    ]);

    // Org Health Snapshot
    addSectionHeading(doc, 'Org Health Snapshot');
    addTable(doc, ['Active', 'Trial', 'Suspended', 'Cancelled'], [
      [
        String(data.org_health.active),
        String(data.org_health.trial),
        String(data.org_health.suspended),
        String(data.org_health.cancelled),
      ],
    ]);

    // Signups over time
    addSectionHeading(doc, 'Signups over Time');
    if (data.series.signups.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'Signups'],
        data.series.signups.map(s => [s.period, String(s.value)]));
    }

    // MRR Trend
    addSectionHeading(doc, 'MRR Trend');
    if (data.series.mrr_trend.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'MRR ($)'],
        data.series.mrr_trend.map(m => [m.period, fmtMoney(m.value)]));
    }

    // Plan Distribution
    addSectionHeading(doc, 'Plan Distribution');
    if (data.series.plan_distribution.length === 0) {
      doc.font('Helvetica').fontSize(10).fillColor('#6b7280').text('No data').moveDown(0.5);
    } else {
      addTable(doc, ['Period', 'Discover', 'Grow'],
        data.series.plan_distribution.map(p => [p.period, String(p.discover), String(p.grow)]));
    }

    doc.end();
  });

  return router;
};
