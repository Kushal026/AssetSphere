import { NextFunction, Request, Response } from 'express';
import { query, withTransaction } from '../config/db';
import { extractRequestMeta, logActivity } from '../services/activityLogger';
import { UserProfile, UserRole } from '../types';
import { AppError } from './errorHandler';

const DEFAULT_ADMIN_ID = '00000000-0000-0000-0000-000000000001';
const DEFAULT_ADMIN_EMAIL = 'admin@assetsphere.local';
const DEFAULT_ADMIN_NAME = 'Administrator';

declare global {
  namespace Express {
    interface Request {
      user?: UserProfile;
    }
  }
}

async function fetchDefaultAdminProfile(): Promise<UserProfile | null> {
  const result = await query<UserProfile>(
    `SELECT u.id, u.email, u.full_name, u.role, u.department_id,
            d.name AS department_name, u.job_title, u.is_active,
            u.created_at, u.updated_at
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE u.id = $1 OR u.email = $2
     ORDER BY (u.id = $1) DESC
     LIMIT 1`,
    [DEFAULT_ADMIN_ID, DEFAULT_ADMIN_EMAIL]
  );
  return result.rows[0] ?? null;
}

/**
 * Resolves the default Administrator profile without requiring login or a Bearer JWT.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    let profile = await fetchDefaultAdminProfile();

    if (!profile) {
      profile = await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO users (id, email, full_name, role, job_title, is_active)
           VALUES ($1, $2, $3, 'administrator', 'System Administrator', TRUE)
           ON CONFLICT DO NOTHING`,
          [DEFAULT_ADMIN_ID, DEFAULT_ADMIN_EMAIL, DEFAULT_ADMIN_NAME]
        );

        const created = await client.query<UserProfile>(
          `SELECT u.id, u.email, u.full_name, u.role, u.department_id,
                  d.name AS department_name, u.job_title, u.is_active,
                  u.created_at, u.updated_at
           FROM users u
           LEFT JOIN departments d ON d.id = u.department_id
           WHERE u.id = $1 OR u.email = $2
           ORDER BY (u.id = $1) DESC
           LIMIT 1`,
          [DEFAULT_ADMIN_ID, DEFAULT_ADMIN_EMAIL]
        );
        return created.rows[0] ?? null;
      });
    }

    if (!profile) {
      throw new AppError('Failed to initialize default administrator profile.', 500, 'ADMIN_INIT_FAILED');
    }

    req.user = profile;
    next();
  } catch (err) {
    next(err);
  }
}

/**
 * Enforces backend Role-Based Access Control (RBAC) for protected endpoints.
 */
export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      const meta = extractRequestMeta(req);
      void logActivity({
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        actorRole: req.user.role,
        action: 'access.denied',
        resourceType: 'endpoint',
        resourceId: `${req.method} ${req.baseUrl}${req.path}`,
        status: 'denied',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { requiredRoles: allowedRoles },
      });

      next(
        new AppError(
          `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
          403,
          'FORBIDDEN'
        )
      );
      return;
    }

    next();
  };
}
