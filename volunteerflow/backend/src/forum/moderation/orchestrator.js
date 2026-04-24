'use strict';
/**
 * Forum moderation orchestrator.
 *
 * Pipeline: rules → AI → merge → final decision
 *
 * Decision priority (product rules):
 *   - Clearly safe content → allow
 *   - Borderline → pending_review (preferred over hard reject)
 *   - Content with flags but not clearly harmful → allow_but_flag
 *   - Clearly harmful (both layers agree, high severity) → reject
 *   - AI unavailable → rules-only result (safe fallback)
 */

const { runRulesModeration } = require('./rules');
const { moderateWithAi }     = require('./ai');

/**
 * @typedef {'allow'|'allow_but_flag'|'pending_review'|'reject'} FinalDecision
 *
 * @typedef {Object} OrchestratorResult
 * @property {FinalDecision}  final_decision
 * @property {string}         status          - maps to forum_posts/comments.status value
 * @property {string[]}       categories      - merged unique categories from both layers
 * @property {string}         rationale
 * @property {Object}         rules_result    - raw RulesResult (store in automated_moderation_result)
 * @property {Object}         ai_result       - raw AiModerationResult (store in ai_moderation_result)
 */

// ─── Decision merger ──────────────────────────────────────────────────────────

/**
 * Merge rules + AI results into a single final_decision.
 *
 * Tiers (in evaluation order):
 *   1. Both say allow → allow
 *   2. AI fallback (no real AI) + rules allow → allow
 *   3. Hard harassment/doxxing hit → pending_review (not reject, per policy)
 *   4. Either flags, AI severity is low → allow_but_flag (visible, logged)
 *   5. Either flags, AI severity is medium/null → pending_review
 *   6. Both reject AND AI says high severity → reject
 *   7. Default → pending_review (safe)
 */
function mergeDecisions(rulesResult, aiResult) {
  const rulesOk = rulesResult.decision === 'allow';
  const aiOk    = aiResult.decision === 'allow';
  const bothAllow = rulesOk && aiOk;

  const hardCategories = ['harassment', 'doxxing', 'hate_speech'];
  const hasHard = [...rulesResult.categories, ...aiResult.categories]
    .some(c => hardCategories.includes(c));

  const bothReject = rulesResult.decision === 'reject' && aiResult.decision === 'reject';
  const aiHighConf = aiResult.severity === 'high' && (aiResult.confidence ?? 0) >= 0.8;

  if (bothAllow) return 'allow';

  if (hasHard) {
    // Hard violations: human review required — never auto-reject
    return 'pending_review';
  }

  if (bothReject && aiHighConf) {
    return 'reject';
  }

  const eitherFlags = !rulesOk || !aiOk;
  if (eitherFlags) {
    if (aiResult.severity === 'low') return 'allow_but_flag';
    return 'pending_review';
  }

  return 'pending_review'; // safe default
}

// Maps final_decision → the DB status value for the content row
const DECISION_TO_STATUS = {
  allow          : 'active',
  allow_but_flag : 'active',   // visible but flagged in the moderation log
  pending_review : 'pending_review',
  reject         : 'removed',
};

// ─── Main export ─────────────────────────────────────────────────────────────

/**
 * Run the full moderation pipeline for a piece of content.
 *
 * @param {string} text           - Combined text to evaluate (title + '\n' + body for posts)
 * @param {'post'|'comment'} contentType
 * @param {{ community_name?: string, user_id?: string, post_type?: string }} [meta]
 * @returns {Promise<OrchestratorResult>}
 */
async function runModeration(text, contentType = 'post', meta = {}) {
  // Rules run synchronously first — cheap, fast
  const rulesResult = runRulesModeration(text, meta);

  // AI runs in parallel only if rules didn't already catch a hard violation.
  // This avoids burning AI tokens on obvious spam/harassment.
  const skipAi = rulesResult.categories.some(c =>
    ['spam', 'harassment', 'doxxing'].includes(c)
  );

  const aiResult = skipAi
    ? {
        decision   : rulesResult.decision,
        severity   : 'medium',
        confidence : null,
        categories : rulesResult.categories,
        rationale  : 'AI skipped — rules detected hard violation.',
        source     : 'fallback',
      }
    : await moderateWithAi(text, contentType, meta);

  const finalDecision = mergeDecisions(rulesResult, aiResult);
  const status        = DECISION_TO_STATUS[finalDecision] ?? 'pending_review';

  // Merge categories, deduplicate
  const categories = [...new Set([...rulesResult.categories, ...aiResult.categories])];

  const rationale = [
    `Rules: ${rulesResult.rationale}`,
    `AI (${aiResult.source}): ${aiResult.rationale}`,
  ].join(' | ');

  return {
    final_decision : finalDecision,
    status,
    categories,
    rationale,
    rules_result   : rulesResult,
    ai_result      : aiResult,
  };
}

module.exports = { runModeration, DECISION_TO_STATUS };
