import { Router } from 'express';
import { query } from '../config/db';
import { env } from '../config/env';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';
import { executeCloudBackup, restoreFromCloudBackup, verifyBackupAndTestRestore } from '../services/backupService';
import { createSignedDownloadUrl } from '../services/storageService';

const router = Router();

router.get(
  '/',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT b.*, u.email AS triggered_by_email, u.full_name AS triggered_by_name
       FROM backup_records b
       LEFT JOIN users u ON u.id = b.triggered_by
       ORDER BY b.created_at DESC
       LIMIT 50`
    );

    res.json({
      backups: result.rows,
      scheduler: {
        enabled: env.enableBackupScheduler,
        cronScheduleUtc: env.backupCronSchedule,
        backupsBucket: env.backupsBucket,
      },
    });
  })
);

router.post(
  '/trigger',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const record = await executeCloudBackup({
      backupType: 'manual',
      triggeredBy: actor.id,
      triggeredByEmail: actor.email,
    });
    res.status(201).json({ backup: record });
  })
);

router.post(
  '/:id/verify',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const backupId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const verification = await verifyBackupAndTestRestore({
      backupId,
      verifiedBy: actor.id,
      verifiedByEmail: actor.email,
      verifiedByRole: actor.role,
    });
    res.json({ verification });
  })
);

router.get(
  '/:id/download',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const backupId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await query<{
      id: string;
      status: string;
      storage_bucket: string | null;
      storage_path: string | null;
    }>('SELECT id, status, storage_bucket, storage_path FROM backup_records WHERE id = $1', [backupId]);

    const record = result.rows[0];
    if (!record) {
      throw new AppError('Backup record not found.', 404, 'BACKUP_NOT_FOUND');
    }
    if (record.status !== 'completed' || !record.storage_bucket || !record.storage_path) {
      throw new AppError('Only completed backups with cloud storage artifacts can be downloaded.', 400, 'BACKUP_NOT_DOWNLOADABLE');
    }

    const expiresInSeconds = 120;
    const signedUrl = await createSignedDownloadUrl(record.storage_bucket, record.storage_path, expiresInSeconds);

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'backup.downloaded',
      resourceType: 'backup',
      resourceId: record.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { storagePath: record.storage_path },
    });

    res.json({ signedUrl, expiresInSeconds });
  })
);

router.post(
  '/:id/restore',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const backupId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const summary = await restoreFromCloudBackup({
      backupId,
      restoredBy: actor.id,
      restoredByEmail: actor.email,
    });
    res.json({ restored: true, ...summary });
  })
);

export default router;
