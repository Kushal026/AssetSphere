import crypto from 'crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { query } from '../config/db';
import { env } from '../config/env';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';
import {
  createSignedDownloadUrl,
  deleteObjectFromStorage,
  uploadBufferToStorage,
} from '../services/storageService';

const router = Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

// Strictly in-memory upload buffering: files never touch application server local disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new AppError(`Unsupported file type: ${file.mimetype}`, 400, 'UNSUPPORTED_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

const uploadMetaSchema = z.object({
  asset_id: z.string().uuid(),
  document_type: z.enum(['invoice', 'warranty', 'maintenance_report', 'image', 'other']).default('other'),
  title: z.string().trim().min(2).max(180),
});

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const assetId = typeof req.query.asset_id === 'string' ? req.query.asset_id.trim() : '';
    const documentType = typeof req.query.document_type === 'string' ? req.query.document_type.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (assetId) {
      params.push(assetId);
      conditions.push(`doc.asset_id = $${params.length}`);
    }
    if (documentType) {
      params.push(documentType);
      conditions.push(`doc.document_type = $${params.length}`);
    }

    // Employees may only view documents belonging to assets assigned to them or their department
    if (user.role === 'employee') {
      params.push(user.id);
      const userIdx = params.length;
      if (user.department_id) {
        params.push(user.department_id);
        const deptIdx = params.length;
        conditions.push(`(a.assigned_user_id = $${userIdx} OR a.department_id = $${deptIdx})`);
      } else {
        conditions.push(`a.assigned_user_id = $${userIdx}`);
      }
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT doc.*, a.asset_tag, a.name AS asset_name, u.full_name AS uploaded_by_name
       FROM asset_documents doc
       JOIN assets a ON a.id = doc.asset_id
       LEFT JOIN users u ON u.id = doc.uploaded_by
       ${where}
       ORDER BY doc.created_at DESC`,
      params
    );

    res.json({ documents: result.rows });
  })
);

router.post(
  '/',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('No file provided in multipart upload.', 400, 'FILE_REQUIRED');
    }

    const body = uploadMetaSchema.parse(req.body);
    const actor = req.user!;

    const assetRes = await query<{ id: string; asset_tag: string }>(
      'SELECT id, asset_tag FROM assets WHERE id = $1',
      [body.asset_id]
    );
    const asset = assetRes.rows[0];
    if (!asset) {
      throw new AppError('Target asset not found.', 404, 'ASSET_NOT_FOUND');
    }

    const safeName = sanitizeFileName(req.file.originalname);
    const objectPath = `assets/${asset.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeName}`;

    await uploadBufferToStorage({
      bucket: env.documentsBucket,
      path: objectPath,
      buffer: req.file.buffer,
      contentType: req.file.mimetype,
    });

    const insertRes = await query(
      `INSERT INTO asset_documents (
        asset_id, document_type, title, file_name, mime_type,
        size_bytes, storage_bucket, storage_path, uploaded_by
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *`,
      [
        asset.id,
        body.document_type,
        body.title,
        req.file.originalname,
        req.file.mimetype,
        req.file.size,
        env.documentsBucket,
        objectPath,
        actor.id,
      ]
    );

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'document.uploaded',
      resourceType: 'document',
      resourceId: insertRes.rows[0].id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        assetTag: asset.asset_tag,
        documentType: body.document_type,
        storageBucket: env.documentsBucket,
        storagePath: objectPath,
        sizeBytes: req.file.size,
      },
    });

    res.status(201).json({ document: insertRes.rows[0] });
  })
);

router.get(
  '/:id/download',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const docRes = await query<{
      id: string;
      file_name: string;
      mime_type: string;
      storage_bucket: string;
      storage_path: string;
      assigned_user_id: string | null;
      department_id: string | null;
    }>(
      `SELECT doc.*, a.assigned_user_id, a.department_id
       FROM asset_documents doc
       JOIN assets a ON a.id = doc.asset_id
       WHERE doc.id = $1`,
      [req.params.id]
    );

    const doc = docRes.rows[0];
    if (!doc) {
      throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
    }

    if (user.role === 'employee') {
      const ownsAsset = doc.assigned_user_id === user.id;
      const sameDepartment = Boolean(user.department_id && doc.department_id === user.department_id);
      if (!ownsAsset && !sameDepartment) {
        throw new AppError('You do not have permission to access this asset document.', 403, 'FORBIDDEN');
      }
    }

    const expiresInSeconds = 120;
    const signedUrl = await createSignedDownloadUrl(doc.storage_bucket, doc.storage_path, expiresInSeconds);

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'document.downloaded',
      resourceType: 'document',
      resourceId: doc.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { fileName: doc.file_name },
    });

    res.json({
      signedUrl,
      expiresInSeconds,
      fileName: doc.file_name,
      mimeType: doc.mime_type,
    });
  })
);

router.delete(
  '/:id',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const docRes = await query<{ id: string; storage_bucket: string; storage_path: string; file_name: string }>(
      'SELECT id, storage_bucket, storage_path, file_name FROM asset_documents WHERE id = $1',
      [req.params.id]
    );
    const doc = docRes.rows[0];
    if (!doc) {
      throw new AppError('Document not found.', 404, 'DOCUMENT_NOT_FOUND');
    }

    await deleteObjectFromStorage(doc.storage_bucket, doc.storage_path);
    await query('DELETE FROM asset_documents WHERE id = $1', [doc.id]);

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'document.deleted',
      resourceType: 'document',
      resourceId: doc.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { fileName: doc.file_name, storagePath: doc.storage_path },
    });

    res.json({ deleted: true });
  })
);

export default router;
