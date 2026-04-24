'use strict';
/**
 * Rules-based content moderation.
 *
 * Stateless pure functions — no DB, no network calls, no side effects.
 * Fast enough to run synchronously on every submit before the AI layer.
 *
 * Returns a structured ModerationResult that the orchestrator merges with AI output.
 */

// ─── Pattern library ─────────────────────────────────────────────────────────

const PROFANITY = [
  /\bfuck\b/i, /\bshit\b/i, /\bass(?:hole)?\b/i, /\bbitch\b/i, /\bcunt\b/i,
  /\bpiss\b/i, /\bdick\b/i, /\bcock\b/i, /\bwhore\b/i, /\bslut\b/i,
  /\bn[i1]gg[ae3]r\b/i, /\bf[a4]gg[o0]t\b/i, /\bretard\b/i,
];

const SPAM_PHRASES = [
  /\bmake\s+money\s+fast\b/i,
  /\bwork\s+from\s+home\s+\$\d/i,
  /\bcasino\b.*\bbonus\b/i,
  /\b(click|tap)\s+here\s+to\s+claim\b/i,
  /\blimited\s+time\s+offer\b/i,
  /\b100%\s+free\b/i,
  /\bno\s+credit\s+card\s+required\b/i,
  /\bbuy\s+(followers|likes|views)\b/i,
  /\bwhatsapp\s+me\b/i,
  /\bsend\s+me\s+a\s+dm\b/i,
  /\bcrypto(?:currency)?\s+investment\b/i,
  /\bbitcoin\s+(profit|earn|invest)\b/i,
  /\bpyramid\s+scheme\b/i,
  /\bmlm\b.*\bjoin\b/i,
];

const HARASSMENT = [
  /\bkill\s+your(self)?\b/i,
  /\bgo\s+die\b/i,
  /\bkys\b/i,
  /\bi\s+will\s+(find|hurt|kill)\s+you\b/i,
  /\byou\s+(are|re)\s+a\s+(piece\s+of\s+shit|worthless|garbage)\b/i,
  /\bdie\s+in\s+a\s+(fire|hole)\b/i,
];

// Patterns that hint at someone sharing another person's personal info
const DOXXING = [
  /\bhome\s+address\b/i,
  /\bssn\b|\bsocial\s+security\s+number\b/i,
  /\bphone\s+number\b.*\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/i,
  /\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b.*\bphone\s+number\b/i,
  /\bip\s+address\b.*\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/i,
];

// URL regex — simple but reliable for this purpose
const URL_PATTERN = /https?:\/\/[^\s)>\]"']+/gi;

// Repeated character sequence (e.g. "aaaaaaa" or "hahaha" 5+ times)
const REPEATED_CHARS = /(.)\1{7,}/;

// Repeated word (e.g. "the the the the")
const REPEATED_WORDS = /\b(\w+)(?:\s+\1){4,}\b/i;

// All-caps ratio threshold
const CAPS_RATIO_THRESHOLD = 0.7;
const CAPS_MIN_LENGTH = 30; // don't penalise short exclamations

// ─── Helpers ──────────────────────────────────────────────────────────────────

function countUrls(text) {
  return (text.match(URL_PATTERN) || []).length;
}

function capsRatio(text) {
  const letters = text.replace(/[^a-z]/gi, '');
  if (letters.length < CAPS_MIN_LENGTH) return 0;
  const upper = text.replace(/[^A-Z]/g, '');
  return upper.length / letters.length;
}

function testPatterns(text, patterns) {
  return patterns.some(p => p.test(text));
}

// ─── Main export ─────────────────────────────────────────────────────────────

/**
 * @typedef {Object} RulesResult
 * @property {'allow'|'flag'|'reject'} decision
 * @property {string[]} categories
 * @property {string} rationale
 * @property {'approve'|'pending_review'|'reject'} recommended_action
 */

/**
 * Run all rules against the provided text.
 *
 * @param {string} text           - The content to check (title + body combined by caller)
 * @param {{ postType?: string }} [meta]
 * @returns {RulesResult}
 */
function runRulesModeration(text, meta = {}) {
  const categories = [];
  const notes = [];

  // ── Profanity ────────────────────────────────────────────────────────────
  if (testPatterns(text, PROFANITY)) {
    categories.push('profanity');
    notes.push('contains profanity');
  }

  // ── Excessive links ───────────────────────────────────────────────────────
  const linkCount = countUrls(text);
  if (linkCount > 5) {
    categories.push('excessive_links');
    notes.push(`contains ${linkCount} URLs`);
  }

  // ── Spam / scam phrases ───────────────────────────────────────────────────
  if (testPatterns(text, SPAM_PHRASES)) {
    categories.push('spam');
    notes.push('matches spam/scam phrase patterns');
  }

  // ── Harassment ────────────────────────────────────────────────────────────
  if (testPatterns(text, HARASSMENT)) {
    categories.push('harassment');
    notes.push('contains harassment indicators');
  }

  // ── Doxxing hints ─────────────────────────────────────────────────────────
  if (testPatterns(text, DOXXING)) {
    categories.push('doxxing');
    notes.push('may contain personal identifying information');
  }

  // ── Repetitive / nonsense text ────────────────────────────────────────────
  if (REPEATED_CHARS.test(text) || REPEATED_WORDS.test(text)) {
    categories.push('repetitive_text');
    notes.push('contains repetitive or nonsense text');
  }

  // ── Excessive caps ────────────────────────────────────────────────────────
  if (capsRatio(text) >= CAPS_RATIO_THRESHOLD) {
    categories.push('excessive_caps');
    notes.push('excessive use of uppercase');
  }

  // ── Decision logic ────────────────────────────────────────────────────────
  const hardViolations = categories.filter(c =>
    ['harassment', 'doxxing', 'spam'].includes(c)
  );
  const softViolations = categories.filter(c =>
    ['profanity', 'excessive_links', 'repetitive_text', 'excessive_caps'].includes(c)
  );

  let decision, recommended_action;

  if (hardViolations.length > 0) {
    // Hard violations → flag for review rather than auto-reject (per product rule:
    // borderline content prefers pending_review over hard rejection)
    decision = 'flag';
    recommended_action = 'pending_review';
  } else if (softViolations.length >= 2) {
    // Multiple soft violations together suggest low-quality content
    decision = 'flag';
    recommended_action = 'pending_review';
  } else if (softViolations.length === 1) {
    decision = 'flag';
    recommended_action = 'pending_review';
  } else {
    decision = 'allow';
    recommended_action = 'approve';
  }

  const rationale = notes.length
    ? `Rules check flagged: ${notes.join('; ')}.`
    : 'No rule violations detected.';

  return { decision, categories, rationale, recommended_action };
}

module.exports = { runRulesModeration };
