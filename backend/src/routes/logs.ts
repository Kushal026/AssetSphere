import { Router } from 'express';
import { query } from '../config/db';
import { authenticate, requireRoles } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

router.get(
  '/',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const resourceType = typeof req.query.resource_type === 'string' ? req.query.resource_type.trim() : '';
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(`(actor_email ILIKE $${idx} OR action ILIKE $${idx} OR resource_id ILIKE $${idx})`);
    }
    if (status) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    if (resourceType) {
      params.push(resourceType);
      conditions.push(`resource_type = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit);

    const result = await query(
      `SELECT * FROM activity_logs ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );

    res.json({ logs: result.rows });
  })
);

export default router;
