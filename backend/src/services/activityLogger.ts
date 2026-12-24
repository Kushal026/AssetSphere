import { Request } from 'express';
import { getDbPool } from '../config/db';
import { UserRole } from '../types';

export interface ActivityLogInput {
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorRole?: UserRole | string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  status?: 'success' | 'failure' | 'denied';
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export function extractRequestMeta(req: Request): { ipAddress: string | null; userAgent: string | null } {
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0].trim()
      : Array.isArray(forwarded)
        ? forwarded[0]
        : req.ip || req.socket.remoteAddress || null;
  const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;
  return { ipAddress: ip, userAgent };
}

/**
 * Persists an audit entry in PostgreSQL activity_logs.
 * Never throws so audit failures do not crash primary operations,
 * while logging persistence failures to stderr for infrastructure visibility.
 */
export async function logActivity(entry: ActivityLogInput): Promise<void> {
  const pool = getDbPool();
  if (!pool) return;

  try {
    await pool.query(
      `INSERT INTO activity_logs (
        actor_user_id, actor_email, actor_role, action, resource_type,
        resource_id, status, ip_address, user_agent, metadata
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        entry.actorUserId ?? null,
        entry.actorEmail ?? null,
        entry.actorRole ?? null,
        entry.action,
        entry.resourceType,
        entry.resourceId ?? null,
        entry.status ?? 'success',
        entry.ipAddress ?? null,
        entry.userAgent ?? null,
        JSON.stringify(entry.metadata ?? {}),
      ]
    );
  } catch (err) {
    console.error('[ActivityLogger Error]', err instanceof Error ? err.message : err);
  }
}
