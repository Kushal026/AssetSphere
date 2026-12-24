import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../config/db';
import { authenticate, requireRoles } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/errorHandler';
import { extractRequestMeta, logActivity } from '../services/activityLogger';
import { calculateStraightLineDepreciation } from '../services/depreciation';

const router = Router();

const createAssetSchema = z.object({
  asset_tag: z.string().trim().min(2).max(64),
  name: z.string().trim().min(2).max(180),
  category: z.string().trim().min(2).max(64),
  model: z.string().trim().min(1).max(120),
  manufacturer: z.string().trim().min(1).max(120),
  serial_number: z.string().trim().min(1).max(120),
  purchase_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  purchase_cost: z.coerce.number().min(0),
  vendor_name: z.string().trim().max(150).nullable().optional(),
  vendor_contact: z.string().trim().max(150).nullable().optional(),
  warranty_expiry: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
    .nullable()
    .optional(),
  useful_life_years: z.coerce.number().int().min(1).max(50).default(5),
  residual_value: z.coerce.number().min(0).default(0),
  status: z.enum(['active', 'in_maintenance', 'retired', 'archived']).default('active'),
  location: z.string().trim().max(150).nullable().optional(),
  assigned_user_id: z.string().uuid().nullable().optional(),
  department_id: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

const updateAssetSchema = createAssetSchema.partial();

const transferAssetSchema = z.object({
  assigned_user_id: z.string().uuid().nullable().optional(),
  department_id: z.string().uuid().nullable().optional(),
  location: z.string().trim().max(150).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
});

const archiveAssetSchema = z.object({
  status: z.enum(['retired', 'archived', 'active']).default('archived'),
  notes: z.string().trim().max(1000).optional(),
});

const reportBreakdownSchema = z.object({
  title: z.string().trim().min(3).max(180),
  notes: z.string().trim().max(2000).nullable().optional(),
  cost: z.coerce.number().min(0).default(0),
  vendor: z.string().trim().max(150).nullable().optional(),
});

interface AssetRow {
  id: string;
  asset_tag: string;
  name: string;
  category: string;
  model: string;
  manufacturer: string;
  serial_number: string;
  purchase_date: string;
  purchase_cost: string;
  vendor_name: string | null;
  vendor_contact: string | null;
  warranty_expiry: string | null;
  useful_life_years: number;
  residual_value: string;
  status: 'active' | 'in_maintenance' | 'retired' | 'archived';
  location: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
  assigned_user_email: string | null;
  department_id: string | null;
  department_name: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function enrichAsset(row: AssetRow) {
  const purchaseCost = Number(row.purchase_cost);
  const residualValue = Number(row.residual_value);
  const depreciation = calculateStraightLineDepreciation({
    purchaseCost,
    residualValue,
    usefulLifeYears: row.useful_life_years,
    purchaseDate: row.purchase_date,
  });
  return {
    ...row,
    purchase_cost: purchaseCost,
    residual_value: residualValue,
    depreciation,
  };
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const departmentId = typeof req.query.department_id === 'string' ? req.query.department_id.trim() : '';
    const assignedUserId =
      typeof req.query.assigned_user_id === 'string' ? req.query.assigned_user_id.trim() : '';
    const includeArchived = req.query.include_archived === 'true';

    const sortMap: Record<string, string> = {
      asset_tag: 'a.asset_tag',
      name: 'a.name',
      category: 'a.category',
      purchase_date: 'a.purchase_date',
      purchase_cost: 'a.purchase_cost',
      status: 'a.status',
      created_at: 'a.created_at',
    };
    const sortBy = sortMap[String(req.query.sort_by || '')] || 'a.created_at';
    const sortDir = req.query.sort_dir === 'asc' ? 'ASC' : 'DESC';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      params.push(`%${q}%`);
      const idx = params.length;
      conditions.push(
        `(a.asset_tag ILIKE $${idx} OR a.name ILIKE $${idx} OR a.serial_number ILIKE $${idx} OR a.model ILIKE $${idx} OR a.manufacturer ILIKE $${idx})`
      );
    }

    if (category) {
      params.push(category);
      conditions.push(`a.category = $${params.length}`);
    }

    if (status) {
      params.push(status);
      conditions.push(`a.status = $${params.length}`);
    } else if (!includeArchived) {
      conditions.push(`a.status != 'archived'`);
    }

    if (departmentId) {
      params.push(departmentId);
      conditions.push(`a.department_id = $${params.length}`);
    }

    if (assignedUserId) {
      params.push(assignedUserId);
      conditions.push(`a.assigned_user_id = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await query<AssetRow>(
      `SELECT a.*, a.purchase_date::text, a.warranty_expiry::text,
              a.purchase_cost::text, a.residual_value::text,
              u.full_name AS assigned_user_name, u.email AS assigned_user_email,
              d.name AS department_name
       FROM assets a
       LEFT JOIN users u ON u.id = a.assigned_user_id
       LEFT JOIN departments d ON d.id = a.department_id
       ${whereClause}
       ORDER BY ${sortBy} ${sortDir}`,
      params
    );

    res.json({
      assets: result.rows.map(enrichAsset),
      total: result.rows.length,
    });
  })
);

router.get(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const assetRes = await query<AssetRow>(
      `SELECT a.*, a.purchase_date::text, a.warranty_expiry::text,
              a.purchase_cost::text, a.residual_value::text,
              u.full_name AS assigned_user_name, u.email AS assigned_user_email,
              d.name AS department_name
       FROM assets a
       LEFT JOIN users u ON u.id = a.assigned_user_id
       LEFT JOIN departments d ON d.id = a.department_id
       WHERE a.id = $1`,
      [req.params.id]
    );

    const row = assetRes.rows[0];
    if (!row) {
      throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
    }

    const [lifecycleRes, maintenanceRes, documentsRes] = await Promise.all([
      query(
        `SELECT e.*,
                fu.full_name AS from_user_name, tu.full_name AS to_user_name,
                fd.name AS from_department_name, td.name AS to_department_name,
                pu.full_name AS performed_by_name, pu.email AS performed_by_email
         FROM asset_lifecycle_events e
         LEFT JOIN users fu ON fu.id = e.from_user_id
         LEFT JOIN users tu ON tu.id = e.to_user_id
         LEFT JOIN departments fd ON fd.id = e.from_department_id
         LEFT JOIN departments td ON td.id = e.to_department_id
         LEFT JOIN users pu ON pu.id = e.performed_by
         WHERE e.asset_id = $1
         ORDER BY e.created_at DESC`,
        [row.id]
      ),
      query(
        `SELECT m.*, m.scheduled_date::text, m.completed_date::text, m.cost::float8,
                (m.status IN ('scheduled', 'in_progress') AND m.scheduled_date < CURRENT_DATE) AS is_overdue
         FROM maintenance_records m
         WHERE m.asset_id = $1
         ORDER BY m.scheduled_date DESC`,
        [row.id]
      ),
      query(
        `SELECT doc.*, u.full_name AS uploaded_by_name
         FROM asset_documents doc
         LEFT JOIN users u ON u.id = doc.uploaded_by
         WHERE doc.asset_id = $1
         ORDER BY doc.created_at DESC`,
        [row.id]
      ),
    ]);

    res.json({
      asset: enrichAsset(row),
      lifecycleEvents: lifecycleRes.rows,
      maintenanceRecords: maintenanceRes.rows,
      documents: documentsRes.rows,
    });
  })
);

router.post(
  '/',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = createAssetSchema.parse(req.body);
    if (body.residual_value > body.purchase_cost) {
      throw new AppError('Residual value cannot exceed purchase cost.', 400, 'VALIDATION_ERROR');
    }

    const actor = req.user!;
    const created = await withTransaction(async (client) => {
      const insertRes = await client.query<AssetRow>(
        `INSERT INTO assets (
          asset_tag, name, category, model, manufacturer, serial_number,
          purchase_date, purchase_cost, vendor_name, vendor_contact, warranty_expiry,
          useful_life_years, residual_value, status, location, assigned_user_id,
          department_id, notes, created_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
        RETURNING *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text`,
        [
          body.asset_tag,
          body.name,
          body.category,
          body.model,
          body.manufacturer,
          body.serial_number,
          body.purchase_date,
          body.purchase_cost,
          body.vendor_name ?? null,
          body.vendor_contact ?? null,
          body.warranty_expiry ?? null,
          body.useful_life_years,
          body.residual_value,
          body.status,
          body.location ?? null,
          body.assigned_user_id ?? null,
          body.department_id ?? null,
          body.notes ?? null,
          actor.id,
        ]
      );
      const asset = insertRes.rows[0];

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, to_user_id, to_department_id, new_status, notes, performed_by
        ) VALUES ($1, 'registered', $2, $3, $4, $5, $6)`,
        [
          asset.id,
          asset.assigned_user_id,
          asset.department_id,
          asset.status,
          'Initial asset registration in AssetSphere cloud registry',
          actor.id,
        ]
      );

      return asset;
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'asset.created',
      resourceType: 'asset',
      resourceId: created.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { assetTag: created.asset_tag, category: created.category },
    });

    res.status(201).json({ asset: enrichAsset(created) });
  })
);

router.patch(
  '/:id',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = updateAssetSchema.parse(req.body);
    const actor = req.user!;

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<AssetRow>(
        `SELECT *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text
         FROM assets WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
      }

      const nextPurchaseCost = body.purchase_cost ?? Number(existing.purchase_cost);
      const nextResidualValue = body.residual_value ?? Number(existing.residual_value);
      if (nextResidualValue > nextPurchaseCost) {
        throw new AppError('Residual value cannot exceed purchase cost.', 400, 'VALIDATION_ERROR');
      }

      const updateRes = await client.query<AssetRow>(
        `UPDATE assets
         SET asset_tag = COALESCE($1, asset_tag),
             name = COALESCE($2, name),
             category = COALESCE($3, category),
             model = COALESCE($4, model),
             manufacturer = COALESCE($5, manufacturer),
             serial_number = COALESCE($6, serial_number),
             purchase_date = COALESCE($7, purchase_date),
             purchase_cost = COALESCE($8, purchase_cost),
             vendor_name = CASE WHEN $9::boolean THEN $10 ELSE vendor_name END,
             vendor_contact = CASE WHEN $11::boolean THEN $12 ELSE vendor_contact END,
             warranty_expiry = CASE WHEN $13::boolean THEN $14 ELSE warranty_expiry END,
             useful_life_years = COALESCE($15, useful_life_years),
             residual_value = COALESCE($16, residual_value),
             status = COALESCE($17, status),
             location = CASE WHEN $18::boolean THEN $19 ELSE location END,
             assigned_user_id = CASE WHEN $20::boolean THEN $21 ELSE assigned_user_id END,
             department_id = CASE WHEN $22::boolean THEN $23 ELSE department_id END,
             notes = CASE WHEN $24::boolean THEN $25 ELSE notes END
         WHERE id = $26
         RETURNING *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text`,
        [
          body.asset_tag ?? null,
          body.name ?? null,
          body.category ?? null,
          body.model ?? null,
          body.manufacturer ?? null,
          body.serial_number ?? null,
          body.purchase_date ?? null,
          body.purchase_cost ?? null,
          body.vendor_name !== undefined,
          body.vendor_name ?? null,
          body.vendor_contact !== undefined,
          body.vendor_contact ?? null,
          body.warranty_expiry !== undefined,
          body.warranty_expiry ?? null,
          body.useful_life_years ?? null,
          body.residual_value ?? null,
          body.status ?? null,
          body.location !== undefined,
          body.location ?? null,
          body.assigned_user_id !== undefined,
          body.assigned_user_id ?? null,
          body.department_id !== undefined,
          body.department_id ?? null,
          body.notes !== undefined,
          body.notes ?? null,
          req.params.id,
        ]
      );
      const next = updateRes.rows[0];

      const assignmentChanged =
        existing.assigned_user_id !== next.assigned_user_id ||
        existing.department_id !== next.department_id;
      const statusChanged = existing.status !== next.status;

      const eventType = assignmentChanged
        ? 'transferred'
        : next.status === 'in_maintenance' && statusChanged
          ? 'maintenance_started'
          : next.status === 'retired' && statusChanged
            ? 'retired'
            : next.status === 'archived' && statusChanged
              ? 'archived'
              : 'updated';

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, from_user_id, to_user_id, from_department_id,
          to_department_id, previous_status, new_status, notes, performed_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          next.id,
          eventType,
          existing.assigned_user_id,
          next.assigned_user_id,
          existing.department_id,
          next.department_id,
          existing.status,
          next.status,
          'Asset attributes updated',
          actor.id,
        ]
      );

      return next;
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'asset.updated',
      resourceType: 'asset',
      resourceId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { assetTag: updated.asset_tag },
    });

    res.json({ asset: enrichAsset(updated) });
  })
);

router.post(
  '/:id/transfer',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = transferAssetSchema.parse(req.body);
    const actor = req.user!;

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<AssetRow>(
        `SELECT *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text
         FROM assets WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
      }

      const nextUserId =
        body.assigned_user_id !== undefined ? body.assigned_user_id : existing.assigned_user_id;
      const nextDeptId =
        body.department_id !== undefined ? body.department_id : existing.department_id;
      const nextLocation = body.location !== undefined ? body.location : existing.location;

      const updateRes = await client.query<AssetRow>(
        `UPDATE assets
         SET assigned_user_id = $1, department_id = $2, location = $3
         WHERE id = $4
         RETURNING *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text`,
        [nextUserId, nextDeptId, nextLocation, existing.id]
      );
      const next = updateRes.rows[0];

      const eventType = !existing.assigned_user_id && next.assigned_user_id ? 'assigned' : 'transferred';
      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, from_user_id, to_user_id, from_department_id,
          to_department_id, previous_status, new_status, notes, performed_by
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          next.id,
          eventType,
          existing.assigned_user_id,
          next.assigned_user_id,
          existing.department_id,
          next.department_id,
          existing.status,
          next.status,
          body.notes || 'Ownership / department transfer recorded',
          actor.id,
        ]
      );

      return next;
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'asset.transferred',
      resourceType: 'asset',
      resourceId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        assetTag: updated.asset_tag,
        toUserId: updated.assigned_user_id,
        toDepartmentId: updated.department_id,
      },
    });

    res.json({ asset: enrichAsset(updated) });
  })
);

router.post(
  '/:id/archive',
  authenticate,
  requireRoles('administrator', 'asset_manager'),
  asyncHandler(async (req, res) => {
    const body = archiveAssetSchema.parse(req.body);
    const actor = req.user!;

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<AssetRow>(
        `SELECT *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text
         FROM assets WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
      }

      const updateRes = await client.query<AssetRow>(
        `UPDATE assets SET status = $1 WHERE id = $2
         RETURNING *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text`,
        [body.status, existing.id]
      );
      const next = updateRes.rows[0];

      const eventType =
        body.status === 'retired' ? 'retired' : body.status === 'archived' ? 'archived' : 'restored';

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, previous_status, new_status, notes, performed_by
        ) VALUES ($1,$2,$3,$4,$5,$6)`,
        [
          next.id,
          eventType,
          existing.status,
          next.status,
          body.notes || `Asset status changed to ${body.status}`,
          actor.id,
        ]
      );

      return next;
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: `asset.${body.status}`,
      resourceType: 'asset',
      resourceId: updated.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { assetTag: updated.asset_tag },
    });

    res.json({ asset: enrichAsset(updated) });
  })
);

/**
 * Immediate / sudden breakdown triage:
 * Transitions an active asset into 'in_maintenance', creates a corrective
 * 'in_progress' maintenance ticket for today, and records a lifecycle event.
 * Administrators and Asset Managers may trigger this for any non-retired/archived
 * asset; Employees may report a sudden breakdown only for assets assigned to them.
 */
router.post(
  '/:id/report-breakdown',
  authenticate,
  asyncHandler(async (req, res) => {
    const body = reportBreakdownSchema.parse(req.body);
    const actor = req.user!;
    const assetId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const isManagerOrAdmin = actor.role === 'administrator' || actor.role === 'asset_manager';

    const result = await withTransaction(async (client) => {
      const existingRes = await client.query<AssetRow>(
        `SELECT *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text
         FROM assets WHERE id = $1 FOR UPDATE`,
        [assetId]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        throw new AppError('Asset not found.', 404, 'ASSET_NOT_FOUND');
      }

      if (!isManagerOrAdmin && existing.assigned_user_id !== actor.id) {
        const meta = extractRequestMeta(req);
        await logActivity({
          actorUserId: actor.id,
          actorEmail: actor.email,
          actorRole: actor.role,
          action: 'access.denied',
          resourceType: 'asset',
          resourceId: existing.id,
          status: 'denied',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: 'Employee attempted breakdown report on unassigned asset' },
        });
        throw new AppError(
          'Employees may only report sudden breakdowns on assets currently assigned to them.',
          403,
          'FORBIDDEN'
        );
      }

      if (existing.status === 'retired' || existing.status === 'archived') {
        throw new AppError(
          `Cannot send a ${existing.status} asset to maintenance.`,
          400,
          'INVALID_ASSET_STATUS'
        );
      }

      const updateRes = await client.query<AssetRow>(
        `UPDATE assets SET status = 'in_maintenance' WHERE id = $1
         RETURNING *, purchase_date::text, warranty_expiry::text, purchase_cost::text, residual_value::text`,
        [existing.id]
      );
      const updated = updateRes.rows[0];

      const effectiveCost = isManagerOrAdmin ? body.cost : 0;
      const effectiveVendor = isManagerOrAdmin ? body.vendor ?? null : null;
      const today = new Date().toISOString().slice(0, 10);

      const maintRes = await client.query(
        `INSERT INTO maintenance_records (
          asset_id, title, maintenance_type, scheduled_date, cost, vendor, status, notes, created_by
        ) VALUES ($1, $2, 'corrective', $3, $4, $5, 'in_progress', $6, $7)
        RETURNING *, scheduled_date::text, completed_date::text, cost::float8`,
        [
          existing.id,
          body.title,
          today,
          effectiveCost,
          effectiveVendor,
          body.notes ?? 'Sudden breakdown / unscheduled repair reported',
          actor.id,
        ]
      );

      await client.query(
        `INSERT INTO asset_lifecycle_events (
          asset_id, event_type, previous_status, new_status, notes, performed_by
        ) VALUES ($1, 'maintenance_started', $2, 'in_maintenance', $3, $4)`,
        [
          existing.id,
          existing.status,
          `Sudden breakdown reported: ${body.title}`,
          actor.id,
        ]
      );

      return { asset: updated, maintenanceRecord: maintRes.rows[0] };
    });

    const meta = extractRequestMeta(req);
    await logActivity({
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'asset.breakdown_reported',
      resourceType: 'asset',
      resourceId: result.asset.id,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: {
        assetTag: result.asset.asset_tag,
        maintenanceId: result.maintenanceRecord.id,
        title: body.title,
      },
    });

    res.status(201).json({
      asset: enrichAsset(result.asset),
      maintenanceRecord: result.maintenanceRecord,
    });
  })
);

export default router;
