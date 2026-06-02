'use strict';

const { APPLICATION_STATUSES, VETTING_STAGES } = require('../helpers');

const MAX_NOTES = 200;

/**
 * Validate + normalize a Submissions/Vetting patch into a column->value map for
 * form_submissions. Applies the stage->status coupling:
 *   vettingStage 'approved'  => status 'APPROVED'
 *   vettingStage 'rejected'  => status 'REJECTED'
 * Any field may be omitted (partial patch). Returns { columns } on success or
 * { error } on the first validation failure.
 *
 * @param {object} body  raw req.body
 * @returns {{ columns?: Record<string, any>, error?: string }}
 */
function buildVettingPatch(body = {}) {
  const columns = {};

  if (body.vettingStage !== undefined) {
    if (!VETTING_STAGES.includes(body.vettingStage)) {
      return { error: `vettingStage must be one of: ${VETTING_STAGES.join(', ')}` };
    }
    columns.vetting_stage = body.vettingStage;
    if (body.vettingStage === 'approved') columns.status = 'APPROVED';
    else if (body.vettingStage === 'rejected') columns.status = 'REJECTED';
  }

  if (body.status !== undefined) {
    if (!APPLICATION_STATUSES.includes(body.status)) {
      return { error: `status must be one of: ${APPLICATION_STATUSES.join(', ')}` };
    }
    columns.status = body.status; // explicit status wins over the coupled default
  }

  if (body.rating !== undefined) {
    if (body.rating === null) {
      columns.rating = null;
    } else {
      const n = parseInt(body.rating, 10);
      if (Number.isNaN(n)) return { error: 'rating must be an integer 1-5 or null' };
      columns.rating = Math.max(1, Math.min(5, n));
    }
  }

  if (body.flagged !== undefined) {
    columns.flagged = Boolean(body.flagged);
  }

  if (body.notes !== undefined) {
    if (!Array.isArray(body.notes)) return { error: 'notes must be an array' };
    columns.notes = JSON.stringify(body.notes.slice(0, MAX_NOTES));
  }

  return { columns };
}

module.exports = { buildVettingPatch, MAX_NOTES };
