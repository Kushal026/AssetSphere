import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';
import { UserProfile } from '../types';

const router = Router();

const updateSelfSchema = z.object({
  full_name: z.string().trim().min(2).max(150).optional(),
  job_title: z.string().trim().max(120).nullable().optional(),
});

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    res.json({
      user,
      permissions: {
        canManageAssets: user.role === 'administrator' || user.role === 'asset_manager',
        canManageMaintenance: user.role === 'administrator' || user.role === 'asset_manager',
        canUploadDocuments: user.role === 'administrator' || user.role === 'asset_manager',
        canViewLogs: user.role === 'administrator' || user.role === 'asset_manager',
        canManageUsers: user.role === 'administrator',
        canManageDepartments: user.role === 'administrator',
        canTriggerBackup: user.role === 'administrator',
        canRestoreBackup: user.role === 'administrator',
      },
    });
  })
);

router.post(
  '/login-event',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'user.login',
      resourceType: 'session',
      resourceId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { role: user.role },
    });
    res.status(201).json({ recorded: true });
  })
);

router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = updateSelfSchema.parse(req.body);
    const user = req.user!;

    if (body.full_name === undefined && body.job_title === undefined) {
      throw new AppError('No updatable profile fields provided.', 400, 'VALIDATION_ERROR');
    }

    const result = await query<UserProfile>(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           job_title = CASE WHEN $2::boolean THEN $3 ELSE job_title END
       WHERE id = $4
       RETURNING id, email, full_name, role, department_id, job_title, is_active, created_at, updated_at`,
      [body.full_name ?? null, body.job_title !== undefined, body.job_title ?? null, user.id]
    );

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'user.profile_updated',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    res.json({ user: result.rows[0] });
  })
);

export default router;
