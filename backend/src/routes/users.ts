import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';

const router = Router();

const updateUserSchema = z.object({
  full_name: z.string().trim().min(2).max(150).optional(),
  role: z.enum(['administrator', 'asset_manager', 'employee']).optional(),
  department_id: z.string().uuid().nullable().optional(),
  job_title: z.string().trim().max(120).nullable().optional(),
  is_active: z.boolean().optional(),
});

router.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT u.id, u.email, u.full_name, u.role, u.department_id,
              d.name AS department_name, u.job_title, u.is_active,
              u.created_at, u.updated_at,
              COUNT(a.id) FILTER (WHERE a.status != 'archived')::int AS assigned_assets_count
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN assets a ON a.assigned_user_id = u.id
       GROUP BY u.id, d.name
       ORDER BY u.created_at ASC`
    );
    res.json({ users: result.rows });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const body = updateUserSchema.parse(req.body);
    const actor = req.user!;

    if (req.params.id === actor.id && (body.role !== undefined && body.role !== 'administrator')) {
      throw new AppError('Administrators cannot demote their own active role.', 400, 'SELF_ROLE_LOCK');
    }
    if (req.params.id === actor.id && body.is_active === false) {
      throw new AppError('Administrators cannot deactivate their own account.', 400, 'SELF_DISABLE_LOCK');
    }

    const result = await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           role = COALESCE($2, role),
           department_id = CASE WHEN $3::boolean THEN $4 ELSE department_id END,
           job_title = CASE WHEN $5::boolean THEN $6 ELSE job_title END,
           is_active = COALESCE($7, is_active)
       WHERE id = $8
       RETURNING id, email, full_name, role, department_id, job_title, is_active, created_at, updated_at`,
      [
        body.full_name ?? null,
        body.role ?? null,
        body.department_id !== undefined,
        body.department_id ?? null,
        body.job_title !== undefined,
        body.job_title ?? null,
        body.is_active ?? null,
        req.params.id,
      ]
    );

    if (!result.rows[0]) {
      throw new AppError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: body.role ? 'user.role_updated' : 'user.updated',
      resourceType: 'user',
      resourceId: result.rows[0].id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { updatedFields: Object.keys(body), targetEmail: result.rows[0].email },
    });

    res.json({ user: result.rows[0] });
  })
);

export default router;
