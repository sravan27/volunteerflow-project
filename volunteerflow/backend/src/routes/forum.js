'use strict';
/**
 * Forum write routes — create posts, comments, votes, reports, and moderation actions.
 * Read helpers live in src/forum/queries.js and will be used by a dedicated read router.
 *
 * Route prefix: /api/forum (wired in index.js)
 */
const express = require('express');
const { validate, schemas }              = require('../middleware/validate');
const { requireForumAccess, resolveAuthorIdentity } = require('../forum/permissions');
const { runModeration }                  = require('../forum/moderation/orchestrator');
const {
  fetchCommunityBySlug,
  fetchCommunityPosts,
  fetchPostWithComments,
  fetchModerationQueue,
  fetchReports,
} = require('../forum/queries');
// Note: fetchCommunities is not used here — /communities and /admin/communities
// query inline to support JOIN aggregates not in the shared helper.

// ─── Row mappers ─────────────────────────────────────────────────────────────
// Keep mappers here so write responses are consistent with read responses.

function mapPost(r) {
  return {
    id             : r.id,
    communityId    : r.community_id,
    authorUserId   : r.author_user_id,
    authorOrgId    : r.author_org_id    ?? null,
    authorType     : r.author_type,
    authorName     : r.author_name      ?? null,
    authorRole     : r.author_role      ?? null,
    orgName        : r.org_name         ?? null,
    isVerifiedOrg  : r.is_verified_org  ?? false,
    title          : r.title,
    body           : r.body,
    postType       : r.post_type,
    status         : r.status,
    voteScore      : r.vote_score,
    commentCount   : r.comment_count,
    tags           : r.tags             ?? [],
    externalLink   : r.external_link    ?? null,
    relatedEventId : r.related_event_id ?? null,
    moderationReason: r.moderation_reason ?? null,
    createdAt      : r.created_at,
    updatedAt      : r.updated_at,
  };
}

function mapComment(r) {
  return {
    id              : r.id,
    postId          : r.post_id,
    parentCommentId : r.parent_comment_id ?? null,
    authorUserId    : r.author_user_id,
    authorOrgId     : r.author_org_id     ?? null,
    authorType      : r.author_type,
    authorName      : r.author_name       ?? null,
    authorRole      : r.author_role       ?? null,
    orgName         : r.org_name          ?? null,
    isVerifiedOrg   : r.is_verified_org   ?? false,
    body            : r.body,
    status          : r.status,
    voteScore       : r.vote_score,
    moderationReason: r.moderation_reason ?? null,
    createdAt       : r.created_at,
    updatedAt       : r.updated_at,
  };
}

// ─── Route factory ────────────────────────────────────────────────────────────

module.exports = function createForumRouter({
  pool,
  requireAuth,
  requireAdmin,
  writeLimiter,
  logAudit,
}) {
  const router = express.Router();

  // ── Shared helpers ────────────────────────────────────────────────────────

  /** Verify a community exists, is active, and allows this user's role. */
  async function requireCommunityAccess(communityId, userRole) {
    const { rows } = await pool.query(
      'SELECT id, name, is_active, allowed_roles FROM communities WHERE id = $1',
      [communityId]
    );
    const community = rows[0];
    if (!community || !community.is_active) return { error: 'Community not found', status: 404 };
    if (!community.allowed_roles.includes(userRole))  return { error: 'Your account type is not allowed in this community', status: 403 };
    return { community };
  }

  /** Resolve the vote target column/id and validate the target exists and is voteable. */
  async function resolveVoteTarget(postId, commentId) {
    if (postId) {
      const { rows } = await pool.query('SELECT id, status FROM forum_posts WHERE id = $1', [postId]);
      if (!rows.length) return { error: 'Post not found', status: 404 };
      if (!['active', 'locked'].includes(rows[0].status)) return { error: 'Post is not available for voting', status: 403 };
      return { col: 'post_id', targetId: postId };
    }
    const { rows } = await pool.query('SELECT id, status FROM forum_comments WHERE id = $1', [commentId]);
    if (!rows.length) return { error: 'Comment not found', status: 404 };
    if (rows[0].status !== 'active') return { error: 'Comment is not available for voting', status: 403 };
    return { col: 'comment_id', targetId: commentId };
  }

  // ── POST /api/forum/posts ─────────────────────────────────────────────────
  // Create a forum post. Runs the full moderation pipeline before persisting.

  router.post('/posts',
    requireAuth, requireForumAccess, writeLimiter,
    validate(schemas.forum.createPost),
    async (req, res) => {
      try {
        const { community_id, title, body, post_type, tags, external_link, related_event_id } = req.body;

        const { community, error, status } = await requireCommunityAccess(community_id, req.user.role);
        if (error) return res.status(status).json({ success: false, error });

        const identity  = await resolveAuthorIdentity(req.user, req.orgId);
        const modResult = await runModeration(`${title}\n${body}`, 'post', {
          community_name : community.name,
          user_id        : req.user.sub,
        });

        const { rows } = await pool.query(
          `INSERT INTO forum_posts (
             community_id, author_user_id, author_org_id, author_type,
             title, body, post_type, status, tags, external_link, related_event_id,
             moderation_reason, automated_moderation_result, ai_moderation_result
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
           RETURNING *`,
          [
            community_id,
            req.user.sub,
            identity.author_org_id,
            identity.author_type,
            title,
            body,
            post_type,
            modResult.status,
            tags,
            external_link  || null,
            related_event_id || null,
            modResult.categories.length ? modResult.rationale : null,
            JSON.stringify(modResult.rules_result),
            JSON.stringify(modResult.ai_result),
          ]
        );

        // Augment with author identity for the immediate response
        const row = rows[0];
        row.author_name    = req.user.fullName || '';
        row.author_role    = req.user.role;
        row.org_name       = identity.org_name;
        row.is_verified_org = identity.is_verified_org;

        logAudit({ req, category: 'forum', verb: 'created', resource: 'post', detail: title.slice(0, 100) });

        res.status(201).json({
          success    : true,
          data       : mapPost(row),
          moderation : { status: modResult.status, final_decision: modResult.final_decision },
        });
      } catch (err) {
        console.error('[forum] POST /posts:', err.message);
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  );

  // ── POST /api/forum/comments ──────────────────────────────────────────────
  // Create a top-level comment or a nested reply (via parent_comment_id).

  router.post('/comments',
    requireAuth, requireForumAccess, writeLimiter,
    validate(schemas.forum.createComment),
    async (req, res) => {
      try {
        const { post_id, body, parent_comment_id } = req.body;

        // Verify the post exists and accepts new comments
        const { rows: postRows } = await pool.query(
          'SELECT id, status, community_id FROM forum_posts WHERE id = $1',
          [post_id]
        );
        const post = postRows[0];
        if (!post)                        return res.status(404).json({ success: false, error: 'Post not found' });
        if (post.status === 'removed')    return res.status(403).json({ success: false, error: 'Post is not available' });
        if (post.status === 'locked')     return res.status(403).json({ success: false, error: 'Post is locked and not accepting comments' });
        if (post.status === 'pending_review') return res.status(403).json({ success: false, error: 'Post is under review' });

        // Verify community access
        const { error, status } = await requireCommunityAccess(post.community_id, req.user.role);
        if (error) return res.status(status).json({ success: false, error });

        // Validate parent comment belongs to the same post
        if (parent_comment_id) {
          const { rows: parentRows } = await pool.query(
            'SELECT id, post_id, status FROM forum_comments WHERE id = $1',
            [parent_comment_id]
          );
          if (!parentRows.length || parentRows[0].post_id !== post_id) {
            return res.status(400).json({ success: false, error: 'Invalid parent comment' });
          }
          if (parentRows[0].status === 'removed') {
            return res.status(403).json({ success: false, error: 'Cannot reply to a removed comment' });
          }
        }

        const identity  = await resolveAuthorIdentity(req.user, req.orgId);
        const modResult = await runModeration(body, 'comment', { user_id: req.user.sub });

        const { rows } = await pool.query(
          `INSERT INTO forum_comments (
             post_id, parent_comment_id, author_user_id, author_org_id, author_type,
             body, status, moderation_reason, automated_moderation_result, ai_moderation_result
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING *`,
          [
            post_id,
            parent_comment_id || null,
            req.user.sub,
            identity.author_org_id,
            identity.author_type,
            body,
            modResult.status,
            modResult.categories.length ? modResult.rationale : null,
            JSON.stringify(modResult.rules_result),
            JSON.stringify(modResult.ai_result),
          ]
        );

        const row = rows[0];
        row.author_name     = req.user.fullName || '';
        row.author_role     = req.user.role;
        row.org_name        = identity.org_name;
        row.is_verified_org = identity.is_verified_org;

        logAudit({ req, category: 'forum', verb: 'created', resource: 'comment', detail: post_id });

        res.status(201).json({
          success    : true,
          data       : mapComment(row),
          moderation : { status: modResult.status, final_decision: modResult.final_decision },
        });
      } catch (err) {
        console.error('[forum] POST /comments:', err.message);
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  );

  // ── POST /api/forum/votes ─────────────────────────────────────────────────
  // Vote on a post or comment.
  // Toggle behaviour: same value → remove vote; different value → update vote.

  router.post('/votes',
    requireAuth, requireForumAccess,
    validate(schemas.forum.vote),
    async (req, res) => {
      try {
        const { post_id, comment_id, value } = req.body;
        const userId = req.user.sub;

        const { col, targetId, error, status } = await resolveVoteTarget(post_id, comment_id);
        if (error) return res.status(status).json({ success: false, error });

        // Check for an existing vote from this user on this target
        const { rows: existing } = await pool.query(
          `SELECT id, value FROM forum_votes WHERE user_id = $1 AND ${col} = $2`,
          [userId, targetId]
        );

        let voteAction;
        if (existing.length && existing[0].value === value) {
          // Same value — remove (toggle off)
          await pool.query('DELETE FROM forum_votes WHERE id = $1', [existing[0].id]);
          voteAction = 'removed';
        } else if (existing.length) {
          // Different value — change direction
          await pool.query(
            'UPDATE forum_votes SET value = $1, updated_at = NOW() WHERE id = $2',
            [value, existing[0].id]
          );
          voteAction = 'changed';
        } else {
          // New vote
          await pool.query(
            `INSERT INTO forum_votes (user_id, ${col}, value) VALUES ($1, $2, $3)`,
            [userId, targetId, value]
          );
          voteAction = 'added';
        }

        // Re-read score from DB (trigger has already updated it)
        const scoreTable = post_id ? 'forum_posts' : 'forum_comments';
        const { rows: scoreRows } = await pool.query(
          `SELECT vote_score FROM ${scoreTable} WHERE id = $1`,
          [targetId]
        );

        res.json({
          success : true,
          data    : { action: voteAction, newScore: scoreRows[0]?.vote_score ?? 0 },
        });
      } catch (err) {
        console.error('[forum] POST /votes:', err.message);
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  );

  // ── POST /api/forum/reports ───────────────────────────────────────────────
  // Report a post or comment for moderation review.
  // One active report per user per target is enforced.

  router.post('/reports',
    requireAuth, requireForumAccess, writeLimiter,
    validate(schemas.forum.report),
    async (req, res) => {
      try {
        const { post_id, comment_id, reason, details } = req.body;
        const reporterId = req.user.sub;
        const col        = post_id ? 'post_id' : 'comment_id';
        const targetId   = post_id ?? comment_id;

        // Prevent duplicate pending/reviewed reports from the same user
        const { rows: existing } = await pool.query(
          `SELECT id FROM forum_reports
           WHERE reporter_user_id = $1 AND ${col} = $2 AND status IN ('pending', 'reviewed')`,
          [reporterId, targetId]
        );
        if (existing.length) {
          return res.status(409).json({ success: false, error: 'You have already reported this content' });
        }

        await pool.query(
          `INSERT INTO forum_reports (reporter_user_id, post_id, comment_id, reason, details)
           VALUES ($1, $2, $3, $4, $5)`,
          [reporterId, post_id ?? null, comment_id ?? null, reason, details ?? null]
        );

        res.status(201).json({ success: true, message: 'Report submitted. Thank you.' });
      } catch (err) {
        console.error('[forum] POST /reports:', err.message);
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  );

  // ── POST /api/forum/moderate ──────────────────────────────────────────────
  // Apply a moderation action to a post or comment.
  // Restricted to org admins (requireAdmin). Full staff moderation is in the staff API.
  //
  // Action → status mapping:
  //   approve / restore / unlock → active
  //   remove                     → removed
  //   lock                       → locked (posts only; not applicable to comments)
  //   pending_review             → pending_review
  //   warn                       → no status change (logs only)

  router.post('/moderate',
    requireAuth, requireAdmin, writeLimiter,
    validate(schemas.forum.moderationAction),
    async (req, res) => {
      try {
        const { post_id, comment_id, action, reason, source } = req.body;

        const STATUS_MAP = {
          approve        : 'active',
          restore        : 'active',
          unlock         : 'active',
          remove         : 'removed',
          lock           : 'locked',
          pending_review : 'pending_review',
          warn           : null,  // warn logs the action but does not change status
        };

        const newStatus = STATUS_MAP[action];

        if (post_id) {
          if (newStatus !== null) {
            const { rowCount } = await pool.query(
              `UPDATE forum_posts
               SET status = $1, moderation_reason = $2, updated_at = NOW()
               WHERE id = $3`,
              [newStatus, reason ?? null, post_id]
            );
            if (!rowCount) return res.status(404).json({ success: false, error: 'Post not found' });
          }
        } else {
          if (newStatus !== null) {
            // Comments do not support 'locked' status — treat lock as remove
            const commentStatus = action === 'lock' ? 'removed' : newStatus;
            const { rowCount } = await pool.query(
              `UPDATE forum_comments
               SET status = $1, moderation_reason = $2, updated_at = NOW()
               WHERE id = $3`,
              [commentStatus, reason ?? null, comment_id]
            );
            if (!rowCount) return res.status(404).json({ success: false, error: 'Comment not found' });
          }
        }

        // Persist the moderation action log
        // 'restore' is not in the DB check constraint — store as 'approve' to satisfy constraint
        // while the reason field communicates the intent.
        const dbAction = action === 'restore' ? 'approve' : action;
        await pool.query(
          `INSERT INTO forum_moderation_actions
             (moderator_user_id, post_id, comment_id, action, reason, source)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [req.user.sub, post_id ?? null, comment_id ?? null, dbAction, reason ?? null, source]
        );

        logAudit({
          req,
          category : 'forum',
          verb     : action,
          resource : post_id ? 'post' : 'comment',
          detail   : (post_id ?? comment_id).toString(),
        });

        res.json({ success: true, message: `Moderation action '${action}' applied` });
      } catch (err) {
        console.error('[forum] POST /moderate:', err.message);
        res.status(500).json({ success: false, error: 'Internal server error' });
      }
    }
  );

  // ── GET /api/forum/communities ───────────────────────────────────────────────
  // List all active communities the user's role may access, with post counts.

  router.get('/communities', requireAuth, requireForumAccess, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT c.id, c.name, c.slug, c.description, c.icon,
                c.visibility, c.allowed_roles, c.rules, c.is_active,
                c.created_at, c.updated_at,
                COUNT(fp.id) FILTER (WHERE fp.status IN ('active','locked'))::int AS post_count
         FROM   communities c
         LEFT   JOIN forum_posts fp ON fp.community_id = c.id
         WHERE  c.is_active = true AND $1 = ANY(c.allowed_roles)
         GROUP  BY c.id
         ORDER  BY c.name ASC`,
        [req.user.role]
      );
      const data = rows.map((r) => ({
        id          : r.id,
        name        : r.name,
        slug        : r.slug,
        description : r.description  ?? null,
        icon        : r.icon         ?? null,
        visibility  : r.visibility,
        allowedRoles: r.allowed_roles,
        rules       : r.rules        ?? null,
        isActive    : r.is_active,
        postCount   : r.post_count   ?? 0,
        createdAt   : r.created_at,
        updatedAt   : r.updated_at,
      }));
      res.json({ success: true, data });
    } catch (err) {
      console.error('[forum] GET /communities:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/communities/:slug ─────────────────────────────────────────

  router.get('/communities/:slug', requireAuth, requireForumAccess, async (req, res) => {
    try {
      const raw = await fetchCommunityBySlug(pool, req.params.slug, req.user.role);
      if (!raw) return res.status(404).json({ success: false, error: 'Community not found' });
      const community = {
        id          : raw.id,
        name        : raw.name,
        slug        : raw.slug,
        description : raw.description  ?? null,
        icon        : raw.icon         ?? null,
        visibility  : raw.visibility,
        allowedRoles: raw.allowed_roles,
        rules       : raw.rules        ?? null,
        isActive    : raw.is_active,
        postCount   : 0,
        createdAt   : raw.created_at,
        updatedAt   : raw.updated_at,
      };
      res.json({ success: true, data: community });
    } catch (err) {
      console.error('[forum] GET /communities/:slug:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/communities/:slug/posts ────────────────────────────────────
  // Supports ?sort=newest|top and ?limit=&offset= pagination.

  router.get('/communities/:slug/posts', requireAuth, requireForumAccess, async (req, res) => {
    try {
      const community = await fetchCommunityBySlug(pool, req.params.slug, req.user.role);
      if (!community) return res.status(404).json({ success: false, error: 'Community not found' });

      const sort   = req.query.sort === 'top' ? 'top' : 'newest';
      const limit  = Math.min(parseInt(req.query.limit)  || 25, 100);
      const offset = Math.max(parseInt(req.query.offset) || 0,  0);
      const tag    = typeof req.query.tag === 'string' ? req.query.tag : undefined;

      const rawPosts = await fetchCommunityPosts(pool, community.id, { sort, limit, offset, tag });
      // Fetch this user's votes for all returned posts in one query
      const postIds = rawPosts.map((p) => p.id);
      let votesMap = {};
      if (postIds.length) {
        const { rows: voteRows } = await pool.query(
          `SELECT post_id, value FROM forum_votes
           WHERE  user_id = $1 AND post_id = ANY($2) AND post_id IS NOT NULL`,
          [req.user.sub, postIds]
        );
        voteRows.forEach((v) => { votesMap[v.post_id] = v.value; });
      }
      res.json({ success: true, data: { posts: rawPosts.map(mapPost), userVotes: votesMap } });
    } catch (err) {
      console.error('[forum] GET /communities/:slug/posts:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/posts/:postId ──────────────────────────────────────────────
  // Returns post + comments + the current user's vote states for the thread.

  router.get('/posts/:postId', requireAuth, requireForumAccess, async (req, res) => {
    try {
      const result = await fetchPostWithComments(pool, req.params.postId);
      if (!result) return res.status(404).json({ success: false, error: 'Post not found' });

      // Fetch this user's votes on the post and all visible comments in one query
      const commentIds = result.comments.map((c) => c.id);
      const { rows: userVotes } = await pool.query(
        `SELECT post_id, comment_id, value FROM forum_votes
         WHERE  user_id = $1
           AND  (post_id = $2 OR (comment_id = ANY($3) AND comment_id IS NOT NULL))`,
        [req.user.sub, req.params.postId, commentIds.length ? commentIds : [null]]
      );

      // Convert userVotes array → { [targetId]: value } map
      const votesMap = {};
      userVotes.forEach((v) => {
        if (v.post_id)    votesMap[v.post_id]    = v.value;
        if (v.comment_id) votesMap[v.comment_id] = v.value;
      });

      res.json({
        success: true,
        data: {
          post     : mapPost(result.post),
          comments : result.comments.map(mapComment),
          userVotes: votesMap,
        },
      });
    } catch (err) {
      console.error('[forum] GET /posts/:postId:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ─── Admin routes (requireAdmin) ──────────────────────────────────────────
  // ══════════════════════════════════════════════════════════════════════════

  // ── GET /api/forum/admin/stats ────────────────────────────────────────────
  // Dashboard summary counts.

  router.get('/admin/stats', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT
          (SELECT COUNT(*) FROM communities  WHERE is_active = true)::int                               AS total_communities,
          (SELECT COUNT(*) FROM forum_posts   WHERE status NOT IN ('removed'))::int                     AS total_posts,
          (SELECT COUNT(*) FROM forum_comments WHERE status NOT IN ('removed'))::int                    AS total_comments,
          (SELECT COUNT(*) FROM forum_posts   WHERE status = 'pending_review')::int                     AS pending_posts,
          (SELECT COUNT(*) FROM forum_comments WHERE status = 'pending_review')::int                    AS pending_comments,
          (SELECT COUNT(*) FROM forum_reports  WHERE status = 'pending')::int                           AS open_reports,
          (SELECT COUNT(*) FROM forum_posts
             WHERE ai_moderation_result IS NOT NULL
               AND (ai_moderation_result->>'decision') IN ('flag','reject')
               AND status NOT IN ('removed'))::int                                                      AS ai_flagged_posts,
          (SELECT COUNT(*) FROM forum_comments
             WHERE ai_moderation_result IS NOT NULL
               AND (ai_moderation_result->>'decision') IN ('flag','reject')
               AND status NOT IN ('removed'))::int                                                      AS ai_flagged_comments
      `);
      const r = rows[0];
      res.json({
        success: true,
        data: {
          totalCommunities  : r.total_communities,
          totalPosts        : r.total_posts,
          totalComments     : r.total_comments,
          pendingReview     : r.pending_posts + r.pending_comments,
          openReports       : r.open_reports,
          aiFlagged         : r.ai_flagged_posts + r.ai_flagged_comments,
        },
      });
    } catch (err) {
      console.error('[forum] GET /admin/stats:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/admin/communities ─────────────────────────────────────
  // All communities (admin sees everything, no role filter).

  router.get('/admin/communities', requireAuth, requireAdmin, async (req, res) => {
    try {
      const { rows } = await pool.query(`
        SELECT c.id, c.name, c.slug, c.description, c.icon,
               c.visibility, c.allowed_roles, c.rules, c.is_active,
               c.created_at, c.updated_at,
               COUNT(fp.id) FILTER (WHERE fp.status IN ('active','locked'))::int AS post_count
        FROM   communities c
        LEFT   JOIN forum_posts fp ON fp.community_id = c.id
        GROUP  BY c.id
        ORDER  BY c.name ASC
      `);
      const data = rows.map((r) => ({
        id          : r.id,
        name        : r.name,
        slug        : r.slug,
        description : r.description  ?? null,
        icon        : r.icon         ?? null,
        visibility  : r.visibility,
        allowedRoles: r.allowed_roles,
        rules       : r.rules        ?? null,
        isActive    : r.is_active,
        postCount   : r.post_count   ?? 0,
        createdAt   : r.created_at,
        updatedAt   : r.updated_at,
      }));
      res.json({ success: true, data });
    } catch (err) {
      console.error('[forum] GET /admin/communities:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── POST /api/forum/admin/communities ────────────────────────────────────
  // Create a new community.

  router.post('/admin/communities', requireAuth, requireAdmin, writeLimiter, async (req, res) => {
    try {
      const { name, slug, description, icon, visibility, allowed_roles, rules, is_active } = req.body;
      if (!name || !slug) {
        return res.status(400).json({ success: false, error: 'name and slug are required' });
      }
      const slugClean = slug.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
      const { rows } = await pool.query(
        `INSERT INTO communities (name, slug, description, icon, visibility, allowed_roles, rules, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          name,
          slugClean,
          description ?? null,
          icon ?? null,
          visibility ?? 'members_only',
          allowed_roles ?? ['admin', 'volunteer', 'member', 'employee', 'leader'],
          rules ?? null,
          is_active !== false,
        ]
      );
      const r = rows[0];
      res.status(201).json({ success: true, data: { id: r.id, name: r.name, slug: r.slug } });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ success: false, error: 'A community with that slug already exists.' });
      }
      console.error('[forum] POST /admin/communities:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── PUT /api/forum/admin/communities/:id ─────────────────────────────────
  // Update an existing community.

  router.put('/admin/communities/:id', requireAuth, requireAdmin, writeLimiter, async (req, res) => {
    try {
      const { name, description, icon, visibility, allowed_roles, rules, is_active } = req.body;
      const { rowCount, rows } = await pool.query(
        `UPDATE communities
         SET    name         = COALESCE($1, name),
                description  = COALESCE($2, description),
                icon         = COALESCE($3, icon),
                visibility   = COALESCE($4, visibility),
                allowed_roles= COALESCE($5, allowed_roles),
                rules        = COALESCE($6, rules),
                is_active    = COALESCE($7, is_active),
                updated_at   = NOW()
         WHERE  id = $8
         RETURNING id, name, slug, is_active`,
        [name ?? null, description ?? null, icon ?? null, visibility ?? null,
         allowed_roles ?? null, rules ?? null, is_active ?? null, req.params.id]
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Community not found' });
      res.json({ success: true, data: rows[0] });
    } catch (err) {
      console.error('[forum] PUT /admin/communities/:id:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/admin/moderation ──────────────────────────────────────
  // Pending-review content for the moderation queue.

  router.get('/admin/moderation', requireAuth, requireAdmin, async (req, res) => {
    try {
      const limit  = Math.min(parseInt(req.query.limit)  || 50, 200);
      const offset = Math.max(parseInt(req.query.offset) || 0,  0);
      const queue  = await fetchModerationQueue(pool, { limit, offset });
      res.json({
        success: true,
        data: {
          posts: queue.posts.map((r) => ({
            ...mapPost(r),
            communityName             : r.community_name                ?? null,
            automatedModerationResult : r.automated_moderation_result   ?? null,
            aiModerationResult        : r.ai_moderation_result          ?? null,
          })),
          comments: queue.comments.map((r) => ({
            ...mapComment(r),
            postTitle                 : r.post_title                    ?? null,
            communityName             : r.community_name                ?? null,
            automatedModerationResult : r.automated_moderation_result   ?? null,
            aiModerationResult        : r.ai_moderation_result          ?? null,
          })),
        },
      });
    } catch (err) {
      console.error('[forum] GET /admin/moderation:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── GET /api/forum/admin/reports ─────────────────────────────────────────
  // User-submitted reports.

  router.get('/admin/reports', requireAuth, requireAdmin, async (req, res) => {
    try {
      const status = req.query.status ?? 'pending';
      const limit  = Math.min(parseInt(req.query.limit)  || 50, 200);
      const offset = Math.max(parseInt(req.query.offset) || 0,  0);
      const rows   = await fetchReports(pool, { status, limit, offset });
      const data = rows.map((r) => ({
        id             : r.id,
        reporterUserId : r.reporter_user_id,
        reporterName   : r.reporter_name   ?? null,
        postId         : r.post_id         ?? null,
        commentId      : r.comment_id      ?? null,
        reason         : r.reason,
        details        : r.details         ?? null,
        status         : r.status,
        contentPreview : r.content_preview ?? null,
        createdAt      : r.created_at,
        reviewedAt     : r.reviewed_at     ?? null,
        reviewedBy     : r.reviewed_by     ?? null,
      }));
      res.json({ success: true, data });
    } catch (err) {
      console.error('[forum] GET /admin/reports:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  // ── POST /api/forum/admin/reports/:id/review ─────────────────────────────
  // Mark a report as reviewed.

  router.post('/admin/reports/:id/review', requireAuth, requireAdmin, writeLimiter, async (req, res) => {
    try {
      const { status, notes } = req.body;
      const allowedStatuses = ['reviewed', 'dismissed', 'actioned'];
      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({ success: false, error: 'Invalid status' });
      }
      // reviewed_by references staff_users; org admin reviews leave it NULL
      const { rowCount } = await pool.query(
        `UPDATE forum_reports
         SET    status = $1, reviewed_at = NOW(), details = COALESCE($2, details)
         WHERE  id = $3`,
        [status, notes ?? null, req.params.id]
      );
      if (!rowCount) return res.status(404).json({ success: false, error: 'Report not found' });
      res.json({ success: true });
    } catch (err) {
      console.error('[forum] POST /admin/reports/:id/review:', err.message);
      res.status(500).json({ success: false, error: 'Internal server error' });
    }
  });

  return router;
};
