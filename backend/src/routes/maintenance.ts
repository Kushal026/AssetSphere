import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';

const router = Router();

const createMaintenanceSchema = z.object({
  asset_id: z.string().uuid(),
  title: z.string().trim().min(2).max(180),
  maintenance_type: z.enum(['preventive', 'corrective', 'inspection', 'upgrade']),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  completed_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  cost: z.coerce.number().min(0).default(0),
  vendor: z.string().trim().max(150).nullable().optional(),
  status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).default('scheduled'),
  notes: z.string().trim().max(2000).nullable().optional(),
  set_asset_in_maintenance: z.boolean().optional(),
});

const updateMaintenanceSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  maintenance_type: z.enum(['preventive', 'corrective', 'inspection', 'upgrade']).optional(),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  completed_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  cost: z.coerce.number().min(0).optional(),
  vendor: z.string().trim().max(150).nullable().optional(),
  status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const assetId = typeof req.query.asset_id === 'string' ? req.query.asset_id.trim() : '';
    const filter = typeof req.query.filter === 'string' ? req.query.filter.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (status) {
      params.push(status);
      conditions.push(`m.status = $${params.length}`);
    }
    if (assetId) {
      params.push(assetId);
      conditions.push(`m.asset_id = $${params.length}`);
    }
    if (filter === 'overdue') {
      conditions.push(`m.status IN ('scheduled', 'in_progress') AND m.scheduled_date < CURRENT_DATE`);
    } else if (filter === 'upcoming') {
      conditions.push(
        `m.status IN ('scheduled', 'in_progress') AND m.scheduled_date >= CURRENT_DATE AND m.scheduled_date <= CURRENT_DATE + INTERVAL '30 days'`
      );
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [recordsRes, summaryRes] = await Promise.all([
      query(
        `SELECT m.*, m.scheduled_date::text, m.completed_date::text, m.cost::float8,
                (m.status IN ('scheduled', 'in_progress') AND m.scheduled_date < CURRENT_DATE) AS is_overdue,
                a.asset_tag, a.name AS asset_name, a.category AS asset_category, a.status AS asset_status,
                u.full_name AS created_by_name
         FROM maintenance_records m
         JOIN assets a ON a.id = m.asset_id
         LEFT JOIN users u ON u.id = m.created_by
         ${where}
         ORDER BY
           CASE WHEN m.status IN ('scheduled', 'in_progress') AND m.scheduled_date < CURRENT_DATE THEN 0 ELSE 1 END,
           m.scheduled_date ASC`,
        params
      ),
      query<{ total_cost: string; upcoming_count: number; overdue_count: number; completed_count: number }>(
        `SELECT
           COALESCE(SUM(cost), 0)::text AS total_cost,
           COUNT(*) FILTER (
             WHERE status IN ('scheduled', 'in_progress')
               AND scheduled_date >= CURRENT_DATE
               AND scheduled_date <= CURRENT_DATE + INTERVAL '30 days'
           )::int AS upcoming_count,
           COUNT(*) FILTER (
             WHERE status IN ('scheduled', 'in_progress') AND scheduled_date < CURRENT_DATE
           )::int AS overdue_count,
           COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_count
         FROM maintenance_records`
      ),
    ]);

    const summary = summaryRes.rows[0];
    res.json({
      records: recordsRes.rows,
      summary: {
        totalCost: Number(summary?.total_cost ?? 0),
        upcomingCount: summary?.upcoming_count ?? 0,
        overdueCount: summary?.overdue_count ?? 0,
        completedCount: summary?.completed_count ?? 0,
      },
    });
  })
);

router.post(
  '/',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = createMaintenanceSchema.parse(req.body);
    const actor = req.user!;

    const created = await withTransaction(async (client) => {
      const assetRes = await client.query<{ id: string; status: string; asset_tag: string }>(
        'SELECT id, status, asset_tag FROM assets WHERE id = $1 FOR UPDATE',
        [body.asset_id]
      );
      const asset = assetRes.rows[0];
      if (!asset) {
        throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
      }

      const completedDate =
        body.status === 'completed'
          ? body.completed_date || new Date().toISOString().slice(0, 10)
          : body.completed_date ?? null;

      const insertRes = await client.query(
        `INSERT INTO maintenance_records (
          asset_id, title, maintenance_type, scheduled_date, completed_date,
          cost, vendor, status, notes, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        RETURNING *, scheduled_date::text, completed_date::text, cost::float8`,
        [
          body.asset_id,
          body.title,
          body.maintenance_type,
          body.scheduled_date,
          completedDate,
          body.cost,
          body.vendor ?? null,
          body.status,
          body.notes ?? null,
          actor.id,
        ]
      );

      let nextAssetStatus = asset.status;
      if ((body.status === 'in_progress' || body.set_asset_in_maintenance) && asset.status === 'active') {
        nextAssetStatus = 'in_maintenance';
        await client.query(`UPDATE assets SET status = 'in_maintenance' WHERE id = $1`, [asset.id]);
      }

      const eventType =
        body.status === 'completed'
          ? 'maintenance_completed'
          : body.status === 'in_progress'
            ? 'maintenance_started'
            : 'maintenance_scheduled';

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, previous_status, new_status, notes, performed_by
        ) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          asset.id,
          eventType,
          asset.status,
          nextAssetStatus,
          `Maintenance (${body.maintenance_type}): ${body.title}`,
          actor.id,
        ]
      );

      return { record: insertRes.rows[0], assetTag: asset.asset_tag };
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'maintenance.created',
      resourceType: 'maintenance',
      resourceId: created.record.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { assetTag: created.assetTag, status: created.record.status },
    });

    res.status(201).json({ record: created.record });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = updateMaintenanceSchema.parse(req.body);
    const actor = req.user!;

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<{
        id: string;
        asset_id: string;
        title: string;
        status: string;
      }>('SELECT id, asset_id, title, status FROM maintenance_records WHERE id = $1 FOR UPDATE', [
        req.params.id,
      ]);
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError('Maintenance record not found.', 404, 'MAINTENANCE_NOT_FOUND');
      }

      const nextStatus = body.status ?? existing.status;
      const completedDate =
        nextStatus === 'completed' && body.completed_date === undefined
          ? new Date().toISOString().slice(0, 10)
          : body.completed_date;

      const updateRes = await client.query(
        `UPDATE maintenance_records
         SET title = COALESCE($1, title),
             maintenance_type = COALESCE($2, maintenance_type),
             scheduled_date = COALESCE($3, scheduled_date),
             completed_date = CASE WHEN $4::boolean THEN $5 ELSE completed_date END,
             cost = COALESCE($6, cost),
             vendor = CASE WHEN $7::boolean THEN $8 ELSE vendor END,
             status = COALESCE($9, status),
             notes = CASE WHEN $10::boolean THEN $11 ELSE notes END
         WHERE id = $12
         RETURNING *, scheduled_date::text, completed_date::text, cost::float8`,
        [
          body.title ?? null,
          body.maintenance_type ?? null,
          body.scheduled_date ?? null,
          completedDate !== undefined,
          completedDate ?? null,
          body.cost ?? null,
          body.vendor !== undefined,
          body.vendor ?? null,
          body.status ?? null,
          body.notes !== undefined,
          body.notes ?? null,
          req.params.id,
        ]
      );

      if (body.status && body.status !== existing.status) {
        const assetRes = await client.query<{ status: string }>(
          'SELECT status FROM assets WHERE id = $1 FOR UPDATE',
          [existing.asset_id]
        );
        const currentAssetStatus = assetRes.rows[0]?.status;
        let nextAssetStatus = currentAssetStatus;

        if (body.status === 'in_progress' && currentAssetStatus === 'active') {
          nextAssetStatus = 'in_maintenance';
          await client.query(`UPDATE assets SET status = 'in_maintenance' WHERE id = $1`, [existing.asset_id]);
        } else if (body.status === 'completed' && currentAssetStatus === 'in_maintenance') {
          nextAssetStatus = 'active';
          await client.query(`UPDATE assets SET status = 'active' WHERE id = $1`, [existing.asset_id]);
        }

        if (body.status === 'in_progress' || body.status === 'completed') {
          await client.query(
            `INSERT INTO asset_lifecycle_events (
              asset_id, event_type, previous_status, new_status, notes, performed_by
            ) VALUES ($1,$2,$3,$4,$5,$6)`,
            [
              existing.asset_id,
              body.status === 'completed' ? 'maintenance_completed' : 'maintenance_started',
              currentAssetStatus,
              nextAssetStatus,
              `Maintenance "${updateRes.rows[0].title}" marked ${body.status}`,
              actor.id,
            ]
          );
        }
      }

      return updateRes.rows[0];
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'maintenance.updated',
      resourceType: 'maintenance',
      resourceId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { status: updated.status },
    });

    res.json({ record: updated });
  })
);

export default router;
