import { Router } from 'express';
import { z } from 'zod';
import { query } from '../config/db';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';

const router = Router();

const departmentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().min(2).max(32).toUpperCase(),
  cost_center: z.string().trim().max(64).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
});

router.get(
  '/',
  authenticate,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT d.*,
              COUNT(DISTINCT a.id) FILTER (WHERE a.status != 'archived')::int AS asset_count,
              COALESCE(SUM(a.purchase_cost) FILTER (WHERE a.status != 'archived'), 0)::float8 AS total_asset_cost,
              COUNT(DISTINCT u.id) FILTER (WHERE u.is_active)::int AS member_count
       FROM departments d
       LEFT JOIN assets a ON a.department_id = d.id
       LEFT JOIN users u ON u.department_id = d.id
       GROUP BY d.id
       ORDER BY d.name ASC`
    );
    res.json({ departments: result.rows });
  })
);

router.post(
  '/',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const body = departmentSchema.parse(req.body);
    const actor = req.user!;

    const result = await query(
      `INSERT INTO departments (name, code, cost_center, description)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [body.name, body.code, body.cost_center ?? null, body.description ?? null]
    );

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'department.created',
      resourceType: 'department',
      resourceId: result.rows[0].id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { code: result.rows[0].code, name: result.rows[0].name },
    });

    res.status(201).json({ department: result.rows[0] });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const body = departmentSchema.partial().parse(req.body);
    const actor = req.user!;

    const result = await query(
      `UPDATE departments
       SET name = COALESCE($1, name),
           code = COALESCE($2, code),
           cost_center = CASE WHEN $3::boolean THEN $4 ELSE cost_center END,
           description = CASE WHEN $5::boolean THEN $6 ELSE description END
       WHERE id = $7
       RETURNING *`,
      [
        body.name ?? null,
        body.code ?? null,
        body.cost_center !== undefined,
        body.cost_center ?? null,
        body.description !== undefined,
        body.description ?? null,
        req.params.id,
      ]
    );

    if (!result.rows[0]) {
      throw new AppError('Department not found.', 404, 'DEPARTMENT_NOT_FOUND');
    }

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'department.updated',
      resourceType: 'department',
      resourceId: result.rows[0].id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    res.json({ department: result.rows[0] });
  })
);

router.delete(
  '/:id',
  authenticate,
  requireRoles('administrator'),
  asyncHandler(async (req, res) => {
    const actor = req.user!;
    const departmentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const result = await query('DELETE FROM departments WHERE id = $1 RETURNING id, name', [departmentId]);
    if (!result.rows[0]) {
      throw new AppError('Department not found.', 404, 'DEPARTMENT_NOT_FOUND');
    }

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'department.deleted',
      resourceType: 'department',
      resourceId: departmentId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { name: result.rows[0].name },
    });

    res.json({ deleted: true });
  })
);

export default router;
