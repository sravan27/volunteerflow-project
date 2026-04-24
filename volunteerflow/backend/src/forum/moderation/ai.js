'use strict';
/**
 * AI moderation abstraction — provider-agnostic wrapper around the existing AIService.
 *
 * Design goals:
 *   - Single call surface: moderateContent(text, contentType, meta)
 *   - Returns a typed AiModerationResult regardless of provider
 *   - Fails safely: if AI is unavailable or returns unparseable output,
 *     returns a fallback result derived from the rules layer
 *   - Prompts are centralised here, not scattered across callers
 *   - No secrets exposed; all API calls go through the existing aiService singleton
 */

const aiService = require('../../services/ai.service');
const { runRulesModeration } = require('./rules');

// ─── Prompt ───────────────────────────────────────────────────────────────────

const MODERATION_SYSTEM_PROMPT = `You are a content moderation assistant for a nonprofit volunteer community platform.
Your job is to assess whether a post or comment is appropriate for this professional community.

Community context: volunteers and nonprofit organization members share ideas, ask questions, and discuss volunteering topics.
Inappropriate content includes: harassment, hate speech, spam/scams, doxxing (sharing others' personal info), clearly off-topic commercial promotion, explicit/adult content, or dangerous misinformation.
Borderline content (mildly impolite, minor profanity, off-topic but harmless) should be flagged for review, not rejected outright.

Respond with a single JSON object only. No markdown, no explanation outside the JSON.
Schema:
{
  "decision": "allow" | "flag" | "reject",
  "severity": "low" | "medium" | "high" | null,
  "confidence": <number 0-1>,
  "categories": [<strings from: profanity, spam, harassment, doxxing, hate_speech, misinformation, excessive_links, off_topic, other>],
  "rationale": "<one sentence explanation>"
}

Rules:
- "allow": clearly fine content
- "flag": borderline — needs human review but don't remove
- "reject": clearly harmful, dangerous, or violates community standards (high bar)
- Prefer "flag" over "reject" when uncertain
- "confidence" reflects how certain you are of the decision (1.0 = very certain)`;

function buildModerationPrompt(text, contentType, meta) {
  const typeLabel = contentType === 'comment' ? 'comment' : 'post';
  const contextNote = meta?.community_name
    ? `Community: "${meta.community_name}"`
    : '';

  return `Assess this forum ${typeLabel} for community guideline violations.
${contextNote}

Content:
"""
${text.slice(0, 4000)}
"""

Return JSON only.`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * @typedef {Object} AiModerationResult
 * @property {'allow'|'flag'|'reject'} decision
 * @property {'low'|'medium'|'high'|null} severity
 * @property {number|null} confidence
 * @property {string[]} categories
 * @property {string} rationale
 * @property {'ai'|'fallback'} source   - 'fallback' when AI was unavailable
 */

// ─── Fallback builder ─────────────────────────────────────────────────────────

/**
 * When AI is unavailable, synthesise an AiModerationResult from the rules output
 * so the orchestrator always has both slots filled.
 */
function buildFallback(text) {
  const rules = runRulesModeration(text);
  return {
    decision   : rules.decision,
    severity   : rules.categories.length === 0 ? null
               : rules.categories.some(c => ['harassment', 'doxxing'].includes(c)) ? 'high'
               : rules.categories.length >= 2 ? 'medium'
               : 'low',
    confidence : null,
    categories : rules.categories,
    rationale  : `AI unavailable. Rules fallback: ${rules.rationale}`,
    source     : 'fallback',
  };
}

// ─── Parse helper ─────────────────────────────────────────────────────────────

function parseAiResponse(text) {
  // Strip any accidental markdown code fences
  const cleaned = text.replace(/```(?:json)?/gi, '').trim();
  const parsed = JSON.parse(cleaned);

  const VALID_DECISIONS  = ['allow', 'flag', 'reject'];
  const VALID_SEVERITIES = ['low', 'medium', 'high', null];

  if (!VALID_DECISIONS.includes(parsed.decision)) {
    throw new Error(`Unexpected decision value: ${parsed.decision}`);
  }
  if (parsed.severity !== undefined && !VALID_SEVERITIES.includes(parsed.severity)) {
    parsed.severity = null;
  }

  return {
    decision   : parsed.decision,
    severity   : parsed.severity ?? null,
    confidence : typeof parsed.confidence === 'number'
                   ? Math.min(1, Math.max(0, parsed.confidence))
                   : null,
    categories : Array.isArray(parsed.categories) ? parsed.categories.map(String) : [],
    rationale  : typeof parsed.rationale === 'string' ? parsed.rationale : '',
    source     : 'ai',
  };
}

// ─── Main export ─────────────────────────────────────────────────────────────

/**
 * Run AI moderation on a piece of content.
 *
 * @param {string} text                    - Combined text to moderate
 * @param {'post'|'comment'} contentType
 * @param {{ community_name?: string, user_id?: string }} [meta]
 * @returns {Promise<AiModerationResult>}  - Never rejects; falls back on error
 */
async function moderateWithAi(text, contentType = 'post', meta = {}) {
  try {
    const { text: raw } = await aiService.complete({
      orgId     : 'forum',    // forum is cross-org; use sentinel for usage log
      userId    : meta.user_id ?? null,
      feature   : 'forum_moderation',
      system    : MODERATION_SYSTEM_PROMPT,
      prompt    : buildModerationPrompt(text, contentType, meta),
      maxTokens : 256,        // response is a small JSON blob
    });

    return parseAiResponse(raw);
  } catch (err) {
    // Log but do not rethrow — moderation must never block a submit
    console.error(JSON.stringify({
      ts: new Date().toISOString(), level: 'warn',
      msg: 'AI forum moderation failed, using rules fallback',
      error: err.message,
    }));
    return buildFallback(text);
  }
}

module.exports = { moderateWithAi };
