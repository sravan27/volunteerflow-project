import { createAuthApi } from '../api/auth';
import { createVolunteersApi } from '../api/volunteers';
import { createDashboardApi } from '../api/dashboard';
import { createEventsApi } from '../api/events';
import { createHoursApi } from '../api/hours';
import { createSchedulingApi } from '../api/scheduling';
import type { Fetcher } from '../types/fetcher';

function mockFetcher(): jest.Mocked<Fetcher> {
  return {
    get:    jest.fn(),
    post:   jest.fn(),
    put:    jest.fn(),
    patch:  jest.fn(),
    delete: jest.fn(),
  };
}

beforeEach(() => jest.clearAllMocks());

describe('createAuthApi', () => {
  it('login calls POST /auth/login with credentials', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({ token: 'tok', user: {} });
    await createAuthApi(f).login('a@b.com', 'pw');
    expect(f.post).toHaveBeenCalledWith('/auth/login', { email: 'a@b.com', password: 'pw' });
  });

  it('portalLogin calls POST /portal/login', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({ token: 'tok', user: {} });
    await createAuthApi(f).portalLogin('v@b.com', 'pw');
    expect(f.post).toHaveBeenCalledWith('/portal/login', { email: 'v@b.com', password: 'pw' });
  });
});

describe('createDashboardApi', () => {
  it('getStats calls GET /dashboard/stats', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue({});
    await createDashboardApi(f).getStats();
    expect(f.get).toHaveBeenCalledWith('/dashboard/stats');
  });
});

describe('createVolunteersApi', () => {
  it('list calls GET /volunteers with no args', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createVolunteersApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/volunteers');
  });

  it('list appends query string for filters', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createVolunteersApi(f).list({ status: 'active', search: 'jane' });
    const calledUrl = (f.get.mock.calls[0][0] as string);
    expect(calledUrl).toContain('/volunteers?');
    expect(calledUrl).toContain('status=active');
    expect(calledUrl).toContain('search=jane');
  });

  it('getById calls GET /volunteers/:id', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue({});
    await createVolunteersApi(f).getById('123');
    expect(f.get).toHaveBeenCalledWith('/volunteers/123');
  });

  it('create calls POST /volunteers', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({});
    await createVolunteersApi(f).create({ firstName: 'Jane', email: 'j@example.com' });
    expect(f.post).toHaveBeenCalledWith('/volunteers', { firstName: 'Jane', email: 'j@example.com' });
  });

  it('remove calls DELETE /volunteers/:id', async () => {
    const f = mockFetcher();
    f.delete.mockResolvedValue(undefined);
    await createVolunteersApi(f).remove('456');
    expect(f.delete).toHaveBeenCalledWith('/volunteers/456');
  });
});

describe('createEventsApi', () => {
  it('list calls GET /events', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createEventsApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/events');
  });

  it('list with status filter appends query string', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createEventsApi(f).list({ status: 'published' });
    expect(f.get).toHaveBeenCalledWith('/events?status=published');
  });
});

describe('createHoursApi', () => {
  it('list calls GET /hours', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createHoursApi(f).list();
    expect(f.get).toHaveBeenCalledWith('/hours');
  });

  it('approve calls PUT /hours/:id/approve', async () => {
    const f = mockFetcher();
    f.put.mockResolvedValue({});
    await createHoursApi(f).approve('789');
    expect(f.put).toHaveBeenCalledWith('/hours/789/approve', {});
  });

  it('reject calls PUT /hours/:id/reject', async () => {
    const f = mockFetcher();
    f.put.mockResolvedValue({});
    await createHoursApi(f).reject('789');
    expect(f.put).toHaveBeenCalledWith('/hours/789/reject', {});
  });
});

describe('createSchedulingApi', () => {
  it('getShiftAssignments calls GET /events/:eventId/shifts/:shiftId/assignments', async () => {
    const f = mockFetcher();
    f.get.mockResolvedValue([]);
    await createSchedulingApi(f).getShiftAssignments('e1', 's1');
    expect(f.get).toHaveBeenCalledWith('/events/e1/shifts/s1/assignments');
  });

  it('assign calls POST with volunteerId body', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue({});
    await createSchedulingApi(f).assign('e1', 's1', 'v1');
    expect(f.post).toHaveBeenCalledWith('/events/e1/shifts/s1/assignments', { volunteerId: 'v1' });
  });

  it('portalSignup calls POST /portal/shifts/:shiftId/signup', async () => {
    const f = mockFetcher();
    f.post.mockResolvedValue(undefined);
    await createSchedulingApi(f).portalSignup('s1');
    expect(f.post).toHaveBeenCalledWith('/portal/shifts/s1/signup', {});
  });

  it('portalWithdraw calls DELETE /portal/shifts/:shiftId/signup', async () => {
    const f = mockFetcher();
    f.delete.mockResolvedValue(undefined);
    await createSchedulingApi(f).portalWithdraw('s1');
    expect(f.delete).toHaveBeenCalledWith('/portal/shifts/s1/signup');
  });
});
