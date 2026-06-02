'use strict';
const {
  sendApprovalInvite,
  upsertVolunteerFromSubmission,
  approveVolunteerSubmission,
} = require('../lib/approvalInvite');

// Mock pool whose query dispatches by a substring of the SQL.
function makePool(handlers) {
  return {
    query: jest.fn(async (sql) => {
      for (const h of handlers) {
        if (sql.includes(h.match)) return h.result;
      }
      return { rows: [] };
    }),
  };
}

const baseHandlers = (volRow) => [
  { match: 'FROM volunteers', result: { rows: volRow ? [volRow] : [] } },
  { match: 'UPDATE volunteers', result: { rows: [] } },
  { match: 'FROM org_settings', result: { rows: [{ id: 'admin-1', org_name: 'Helping Hands' }] } },
  { match: 'FROM message_templates', result: { rows: [] } },
];

describe('sendApprovalInvite', () => {
  const deps = () => ({
    sendEmail: jest.fn(async () => ({ ok: true })),
    buildFrom: jest.fn(() => 'Helping Hands <no-reply@x.org>'),
    genToken: () => 'TESTTOKEN123',
  });

  test('generates a portal invite token and emails the setup link to the volunteer', async () => {
    const d = deps();
    const pool = makePool(baseHandlers({ email: 'vol@x.com', first_name: 'Pat', last_name: 'Lee' }));

    const out = await sendApprovalInvite({
      pool, orgId: 'admin-1', volunteerId: 'v1',
      baseUrl: 'https://app.test', deps: d,
    });

    expect(out.sent).toBe(true);

    // Token persisted on the volunteer row.
    const updateCall = pool.query.mock.calls.find(([sql]) => sql.includes('UPDATE volunteers'));
    expect(updateCall).toBeTruthy();
    expect(updateCall[1]).toContain('TESTTOKEN123');

    // Email sent to the volunteer with a setup_token portal link.
    expect(d.sendEmail).toHaveBeenCalledTimes(1);
    const [to, subject, body] = d.sendEmail.mock.calls[0];
    expect(to).toBe('vol@x.com');
    expect(subject).toContain('Helping Hands');
    expect(body).toContain('https://app.test/volunteerportal?setup_token=TESTTOKEN123');
  });

  test('skips silently when the volunteer has no email', async () => {
    const d = deps();
    const pool = makePool(baseHandlers({ email: '', first_name: 'No', last_name: 'Mail' }));

    const out = await sendApprovalInvite({
      pool, orgId: 'admin-1', volunteerId: 'v2',
      baseUrl: 'https://app.test', deps: d,
    });

    expect(out.sent).toBe(false);
    expect(d.sendEmail).not.toHaveBeenCalled();
  });

  test('uses a configured approval template, substituting placeholders', async () => {
    const d = deps();
    const handlers = baseHandlers({ email: 'vol@x.com', first_name: 'Pat', last_name: 'Lee' })
      .map((h) => h.match === 'FROM message_templates'
        ? { match: h.match, result: { rows: [{
            subject: 'Welcome to [Organization Name]',
            body: 'Hi [Volunteer Name], set up here: [Portal Link]',
          }] } }
        : h);
    const pool = makePool(handlers);

    await sendApprovalInvite({ pool, orgId: 'admin-1', volunteerId: 'v1', baseUrl: 'https://app.test', deps: d });

    const [, subject, body] = d.sendEmail.mock.calls[0];
    expect(subject).toBe('Welcome to Helping Hands');
    expect(body).toContain('Hi Pat Lee');
    expect(body).toContain('https://app.test/volunteerportal?setup_token=TESTTOKEN123');
  });
});

describe('upsertVolunteerFromSubmission', () => {
  const submission = {
    id: 'sub-1', name: 'Pat Lee', email: 'Pat@X.com ', phone: '555',
    answers: { password: 'longenough', referred_by: 'Sam' },
  };

  test("inserts the volunteer with canonical UPPERCASE 'ACTIVE' status (regression: lowercase violated chk_vol_status)", async () => {
    const pool = makePool([
      { match: 'INSERT INTO volunteers', result: { rows: [{ id: 'vol-new' }] } },
      { match: 'UPDATE form_submissions', result: { rows: [] } },
    ]);

    const volId = await upsertVolunteerFromSubmission({
      pool, orgId: 'admin-1', submission,
      deps: { genId: () => 'vol-gen', hashPassword: async () => 'HASH' },
    });
    expect(volId).toBe('vol-new');

    const insert = pool.query.mock.calls.find(([sql]) => sql.includes('INSERT INTO volunteers'));
    expect(insert[0]).toContain("'ACTIVE'");
    expect(insert[0]).not.toContain("'active'");
    // email lowercased + trimmed; hashed password passed through
    expect(insert[1]).toContain('pat@x.com');
    expect(insert[1]).toContain('HASH');

    // submission linked back to the (possibly pre-existing) volunteer id
    const link = pool.query.mock.calls.find(([sql]) => sql.includes('UPDATE form_submissions'));
    expect(link[1]).toEqual(['vol-new', 'sub-1', 'admin-1']);
  });
});

describe('approveVolunteerSubmission', () => {
  test('creates the volunteer and sends the invite end-to-end', async () => {
    const sendEmail = jest.fn(async () => ({ ok: true }));
    const pool = makePool([
      { match: 'INSERT INTO volunteers', result: { rows: [{ id: 'vol-new' }] } },
      { match: 'UPDATE form_submissions', result: { rows: [] } },
      { match: 'UPDATE volunteers', result: { rows: [] } },
      { match: 'FROM volunteers', result: { rows: [{ email: 'vol@x.com', first_name: 'Pat', last_name: 'Lee' }] } },
      { match: 'FROM org_settings', result: { rows: [{ id: 'admin-1', org_name: 'Helping Hands' }] } },
      { match: 'FROM message_templates', result: { rows: [] } },
    ]);

    const out = await approveVolunteerSubmission({
      pool, orgId: 'admin-1', baseUrl: 'https://app.test',
      submission: { id: 'sub-1', name: 'Pat Lee', email: 'vol@x.com', answers: {} },
      deps: {
        genId: () => 'vol-gen',
        hashPassword: async () => 'HASH',
        genToken: () => 'TESTTOKEN123',
        sendEmail,
        buildFrom: () => 'Helping Hands <no-reply@x.org>',
      },
    });

    expect(out.ok).toBe(true);
    expect(out.volunteerId).toBe('vol-new');
    expect(sendEmail).toHaveBeenCalledTimes(1);
    const [to, , body] = sendEmail.mock.calls[0];
    expect(to).toBe('vol@x.com');
    expect(body).toContain('https://app.test/volunteerportal?setup_token=TESTTOKEN123');
  });
});
