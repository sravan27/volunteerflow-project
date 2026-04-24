'use strict';
/**
 * Forum query helpers.
 *
 * Small, composable functions that encapsulate SQL for common forum reads.
 * All accept `pool` as the first argument, consistent with helpers.js conventions.
 *
 * Author identity fields returned in every query:
 *   author_name, author_type, author_org_id, org_name, is_verified_org
 *
 * "is_verified_org" is derived from the owner's plan (flow/impact = verified).
 */

// ─── Author identity sub-select ────────────────────────────────────────────────
// Reused across post and comment queries to keep the JOIN logic consistent.
// Columns reused by both post and comment queries (u/ou aliases are the same)
const AUTHOR_COLS = `
  u.full_name                                                        AS author_name,
  u.role                                                             AS author_role,
  CASE WHEN ou.id IS NOT NULL THEN ou.org_name ELSE NULL END         AS org_name,
  CASE WHEN ou.plan IN ('flow', 'impact') THEN true ELSE false END   AS is_verified_org
`.trim();

// Join for queries where the post table alias is "fp"
const POST_AUTHOR_JOIN = `
  JOIN      users u  ON u.id  = fp.author_user_id
  LEFT JOIN users ou ON ou.id = fp.author_org_id
`.trim();

// Join for queries where the comment table alias is "fc"
const COMMENT_AUTHOR_JOIN = `
  JOIN      users u  ON u.id  = fc.author_user_id
  LEFT JOIN users ou ON ou.id = fc.author_org_id
`.trim();

// ─── Communities ──────────────────────────────────────────────────────────────

/**
 * List all active communities the user's role is permitted to see.
 *
 * @param {import('pg').Pool} pool
 * @param {string} userRole  - users.role value
 * @returns {Promise<object[]>}
 */
async function fetchCommunities(pool, userRole) {
  const { rows } = await pool.query(
    `SELECT id, name, slug, description, icon, visibility, allowed_roles, rules, is_active, created_at, updated_at
     FROM   communities
     WHERE  is_active = true
       AND  $1 = ANY(allowed_roles)
     ORDER  BY name ASC`,
    [userRole]
  );
  return rows;
}

/**
 * Fetch a single community by slug (must be active and allow the user's role).
 *
 * @param {import('pg').Pool} pool
 * @param {string} slug
 * @param {string} userRole
 * @returns {Promise<object|null>}
 */
async function fetchCommunityBySlug(pool, slug, userRole) {
  const { rows } = await pool.query(
    `SELECT id, name, slug, description, icon, visibility, allowed_roles, rules, is_active, created_at, updated_at
     FROM   communities
     WHERE  slug = $1
       AND  is_active = true
       AND  $2 = ANY(allowed_roles)
     LIMIT  1`,
    [slug, userRole]
  );
  return rows[0] ?? null;
}

// ─── Posts ────────────────────────────────────────────────────────────────────

/**
 * Fetch active posts in a community.
 *
 * @param {import('pg').Pool} pool
 * @param {string} communityId
 * @param {{ limit?: number, offset?: number, tag?: string, sort?: 'newest'|'top' }} [opts]
 * @returns {Promise<object[]>}
 */
async function fetchCommunityPosts(pool, communityId, opts = {}) {
  const limit  = Math.min(opts.limit  ?? 25, 100);
  const offset = opts.offset ?? 0;
  const orderBy = opts.sort === 'top'
    ? 'fp.vote_score DESC, fp.created_at DESC'
    : 'fp.created_at DESC';

  // Optional tag filter — uses the GIN index on tags[]
  const tagClause = opts.tag ? `AND $4 = ANY(fp.tags)` : '';
  const params = opts.tag
    ? [communityId, limit, offset, opts.tag]
    : [communityId, limit, offset];

  const { rows } = await pool.query(
    `SELECT
       fp.id, fp.community_id, fp.author_user_id, fp.author_org_id,
       fp.author_type, fp.title, fp.body, fp.post_type, fp.status,
       fp.vote_score, fp.comment_count, fp.tags, fp.external_link,
       fp.related_event_id, fp.created_at, fp.updated_at,
       ${AUTHOR_COLS}
     FROM   forum_posts fp
     ${POST_AUTHOR_JOIN}
     WHERE  fp.community_id = $1
       AND  fp.status IN ('active', 'locked')
       ${tagClause}
     ORDER  BY ${orderBy}
     LIMIT  $2 OFFSET $3`,
    params
  );
  return rows;
}

/**
 * Fetch a single post by ID along with its active top-level comments (threaded).
 * Returns null if the post does not exist or is not publicly visible.
 *
 * @param {import('pg').Pool} pool
 * @param {string} postId  - UUID
 * @returns {Promise<{ post: object, comments: object[] }|null>}
 */
async function fetchPostWithComments(pool, postId) {
  const [postResult, commentsResult] = await Promise.all([
    pool.query(
      `SELECT
         fp.id, fp.community_id, fp.author_user_id, fp.author_org_id,
         fp.author_type, fp.title, fp.body, fp.post_type, fp.status,
         fp.vote_score, fp.comment_count, fp.tags, fp.external_link,
         fp.related_event_id, fp.moderation_reason, fp.created_at, fp.updated_at,
         ${AUTHOR_COLS}
       FROM   forum_posts fp
       ${POST_AUTHOR_JOIN}
       WHERE  fp.id = $1
         AND  fp.status IN ('active', 'locked')
       LIMIT  1`,
      [postId]
    ),
    pool.query(
      `SELECT
         fc.id, fc.post_id, fc.parent_comment_id,
         fc.author_user_id, fc.author_org_id, fc.author_type,
         fc.body, fc.status, fc.vote_score, fc.created_at, fc.updated_at,
         u.full_name   AS author_name,
         u.role        AS author_role,
         CASE WHEN ou.id IS NOT NULL THEN ou.org_name ELSE NULL END AS org_name,
         CASE WHEN ou.plan IN ('flow', 'impact') THEN true ELSE false END AS is_verified_org
       FROM   forum_comments fc
       ${COMMENT_AUTHOR_JOIN}
       WHERE  fc.post_id = $1
         AND  fc.status = 'active'
       ORDER  BY fc.created_at ASC`,
      [postId]
    ),
  ]);

  const post = postResult.rows[0] ?? null;
  if (!post) return null;

  return { post, comments: commentsResult.rows };
}

// ─── Moderation queue ────────────────────────────────────────────────────────

/**
 * Fetch content awaiting moderation review (posts and comments in pending_review).
 * Intended for staff moderation pages only — do not expose to regular users.
 *
 * @param {import('pg').Pool} pool
 * @param {{ limit?: number, offset?: number }} [opts]
 * @returns {Promise<{ posts: object[], comments: object[] }>}
 */
async function fetchModerationQueue(pool, opts = {}) {
  const limit  = Math.min(opts.limit  ?? 50, 200);
  const offset = opts.offset ?? 0;

  const [postsResult, commentsResult] = await Promise.all([
    pool.query(
      `SELECT
         fp.id, fp.community_id, fp.author_user_id, fp.author_org_id,
         fp.author_type, fp.title, fp.body, fp.post_type, fp.status,
         fp.moderation_reason,
         fp.automated_moderation_result, fp.ai_moderation_result,
         fp.created_at,
         c.name AS community_name,
         ${AUTHOR_COLS}
       FROM   forum_posts fp
       ${POST_AUTHOR_JOIN}
       JOIN   communities c ON c.id = fp.community_id
       WHERE  fp.status = 'pending_review'
       ORDER  BY fp.created_at ASC
       LIMIT  $1 OFFSET $2`,
      [limit, offset]
    ),
    pool.query(
      `SELECT
         fc.id, fc.post_id, fc.parent_comment_id,
         fc.author_user_id, fc.author_org_id, fc.author_type,
         fc.body, fc.status, fc.moderation_reason,
         fc.automated_moderation_result, fc.ai_moderation_result,
         fc.created_at,
         fp.title AS post_title,
         c.name   AS community_name,
         u.full_name AS author_name,
         u.role      AS author_role,
         CASE WHEN ou.id IS NOT NULL THEN ou.org_name ELSE NULL END AS org_name,
         CASE WHEN ou.plan IN ('flow', 'impact') THEN true ELSE false END AS is_verified_org
       FROM   forum_comments fc
       JOIN   forum_posts    fp ON fp.id = fc.post_id
       JOIN   communities    c  ON c.id  = fp.community_id
       ${COMMENT_AUTHOR_JOIN}
       WHERE  fc.status = 'pending_review'
       ORDER  BY fc.created_at ASC
       LIMIT  $1 OFFSET $2`,
      [limit, offset]
    ),
  ]);

  return {
    posts    : postsResult.rows,
    comments : commentsResult.rows,
  };
}

/**
 * Fetch pending user reports (for the staff moderation dashboard).
 *
 * @param {import('pg').Pool} pool
 * @param {{ status?: string, limit?: number, offset?: number }} [opts]
 */
async function fetchReports(pool, opts = {}) {
  const status = opts.status ?? 'pending';
  const limit  = Math.min(opts.limit ?? 50, 200);
  const offset = opts.offset ?? 0;

  const { rows } = await pool.query(
    `SELECT
       r.id, r.reporter_user_id, r.post_id, r.comment_id,
       r.reason, r.details, r.status,
       r.created_at, r.reviewed_at, r.reviewed_by,
       rep.full_name AS reporter_name,
       COALESCE(fp.title, fc.body) AS content_preview
     FROM   forum_reports    r
     LEFT JOIN users         rep ON rep.id = r.reporter_user_id
     LEFT JOIN forum_posts   fp  ON fp.id  = r.post_id
     LEFT JOIN forum_comments fc ON fc.id  = r.comment_id
     WHERE  r.status = $1
     ORDER  BY r.created_at ASC
     LIMIT  $2 OFFSET $3`,
    [status, limit, offset]
  );
  return rows;
}

module.exports = {
  fetchCommunities,
  fetchCommunityBySlug,
  fetchCommunityPosts,
  fetchPostWithComments,
  fetchModerationQueue,
  fetchReports,
};
