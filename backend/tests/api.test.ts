import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockQuery = vi.fn();

vi.mock('../src/config/supabase', () => ({
  getSupabaseAdmin: () => ({
    auth: {
      getUser: mockGetUser,
      admin: { listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }) },
    },
    storage: {
      listBuckets: vi.fn().mockResolvedValue({ data: [], error: null }),
    },
  }),
  requireSupabaseAdmin: () => ({
    auth: {
      getUser: mockGetUser,
      admin: { listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }) },
    },
    storage: {
      listBuckets: vi.fn().mockResolvedValue({ data: [], error: null }),
    },
  }),
}));

vi.mock('../src/config/db', () => ({
  getDbPool: () => ({ query: mockQuery }),
  requireDbPool: () => ({ query: mockQuery }),
  query: (...args: unknown[]) => mockQuery(...args),
  withTransaction: async (fn: (client: { query: typeof mockQuery }) => Promise<unknown>) =>
    fn({ query: mockQuery }),
  closeDbPool: vi.fn(),
}));

import { createApp } from '../src/app';

describe('AssetSphere REST API (Direct Administrator Access)', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const adminRow = {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'admin@assetsphere.local',
    full_name: 'Administrator',
    role: 'administrator',
    department_id: null,
    department_name: null,
    job_title: 'System Administrator',
    is_active: true,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  };

  it('returns public health metadata from GET /api/v1/health without exposing secrets', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });

    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.service).toBe('assetsphere-api');
    expect(res.body.stateless).toBe(true);
    expect(res.body.database.connected).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('service_role');
  });

  it('returns default administrator profile and permissions from GET /api/v1/auth/me without login', async () => {
    mockQuery.mockResolvedValueOnce({ rows: [adminRow] });

    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('administrator');
    expect(res.body.user.email).toBe('admin@assetsphere.local');
    expect(res.body.permissions.canManageUsers).toBe(true);
    expect(res.body.permissions.canTriggerBackup).toBe(true);
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it('allows direct access to GET /api/v1/assets without an Authorization header', async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [adminRow] })
      .mockResolvedValueOnce({ rows: [] });

    const res = await request(app).get('/api/v1/assets');
    expect(res.status).toBe(200);
    expect(res.body.assets).toEqual([]);
  });
});
