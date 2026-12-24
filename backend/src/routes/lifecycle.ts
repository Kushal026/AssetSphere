import { Router } from 'express';
import { query } from '../config/db';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const assetId = typeof req.query.asset_id === 'string' ? req.query.asset_id.trim() : '';
    const eventType = typeof req.query.event_type === 'string' ? req.query.event_type.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (assetId) {
      params.push(assetId);
      conditions.push(`e.asset_id = $${params.length}`);
    }
    if (eventType) {
      params.push(eventType);
      conditions.push(`e.event_type = $${params.length}`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query(
      `SELECT e.*,
              a.asset_tag, a.name AS asset_name, a.category AS asset_category,
              fu.full_name AS from_user_name, tu.full_name AS to_user_name,
              fd.name AS from_department_name, td.name AS to_department_name,
              pu.full_name AS performed_by_name, pu.email AS performed_by_email
       FROM asset_lifecycle_events e
       JOIN assets a ON a.id = e.asset_id
       LEFT JOIN users fu ON fu.id = e.from_user_id
       LEFT JOIN users tu ON tu.id = e.to_user_id
       LEFT JOIN departments fd ON fd.id = e.from_department_id
       LEFT JOIN departments td ON td.id = e.to_department_id
       LEFT JOIN users pu ON pu.id = e.performed_by
       ${where}
       ORDER BY e.created_at DESC
       LIMIT 200`,
      params
    );

    res.json({ events: result.rows });
  })
);

export default router;
