'use strict';
/**
 * Removing a completion record from the admin org page must also reset the
 * volunteer's section progress for that course.
 *
 * The volunteer portal derives "completed" from TWO stores: training_completions
 * (course.completed flag) AND training_section_progress (progress bar + green
 * section checks + allRequiredDone). Deleting only the completion left every
 * section marked done, so the volunteer portal still showed the course as
 * completed. Regression guard: DELETE /completions/:id clears section progress
 * for that volunteer+course too.
 */
process.env.JWT_SECRET = 'test-secret-at-least-32-chars-long-xx';

const express = require('express');
const request = require('supertest');
const createTrainingRouter = require('../routes/training');

function buildApp(pool) {
  const requireAuth = (req, _res, next) => {
    req.orgId = 'org-1';
    req.user = { email: 'admin@example.com', orgId: 'org-1' };
    next();
  };
  const router = createTrainingRouter({
    pool,
    requireAuth,
    writeLimiter: (_req, _res, next) => next(),
    generateId: () => 'gen-id',
    logAudit: () => {},
    jsn: (v) => JSON.stringify(v),
  });
  const app = express();
  app.use(express.json());
  app.use('/api/training', router);
  return app;
}

describe('DELETE /api/training/completions/:id', () => {
  test('also deletes the volunteer\'s section progress for the course', async () => {
    const calls = [];
    const pool = {
      query: jest.fn(async (sql, params) => {
        calls.push({ sql, params });
        // The lookup that resolves the completion's course/volunteer.
        if (/SELECT .*FROM training_completions/i.test(sql)) {
          return { rows: [{ course_id: 'course-1', volunteer_id: 'vol-1' }] };
        }
        return { rows: [] };
      }),
    };
    const app = buildApp(pool);

    const res = await request(app).delete('/api/training/completions/comp-1');
    expect(res.status).toBe(200);

    const progressDelete = calls.find(
      (c) => /DELETE FROM training_section_progress/i.test(c.sql)
    );
    expect(progressDelete).toBeDefined(); // regression: was never issued
    expect(progressDelete.params).toEqual(
      expect.arrayContaining(['org-1', 'course-1', 'vol-1'])
    );
  });
});
