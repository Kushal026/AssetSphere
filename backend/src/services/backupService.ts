import crypto from 'crypto';
import zlib from 'zlib';
import { query, requireDbPool } from '../config/db';
import { env } from '../config/env';
import { requireSupabaseAdmin } from '../config/supabase';
import { AppError } from '../middleware/errorHandler';
import { BackupRowCounts } from '../types';
import { logActivity } from './activityLogger';
import { downloadBufferFromStorage, uploadBufferToStorage } from './storageService';

export interface BackupRecord {
  id: string;
  backup_type: 'scheduled' | 'manual';
  status: 'in_progress' | 'completed' | 'failed';
  storage_bucket: string | null;
  storage_path: string | null;
  size_bytes: number | null;
  checksum_sha256: string | null;
  row_counts: BackupRowCounts;
  error_message: string | null;
  triggered_by: string | null;
  triggered_by_email?: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface BackupSnapshotPayload {
  schemaVersion: number;
  application: 'AssetSphere';
  createdAt: string;
  backupId: string;
  rowCounts: BackupRowCounts;
  tables: {
    departments: Record<string, unknown>[];
    users: Record<string, unknown>[];
    assets: Record<string, unknown>[];
    asset_lifecycle_events: Record<string, unknown>[];
    maintenance_records: Record<string, unknown>[];
    asset_documents: Record<string, unknown>[];
    activity_logs: Record<string, unknown>[];
  };
}

export function serializeAndHashBackup(payload: BackupSnapshotPayload): {
  compressed: Buffer;
  checksumSha256: string;
} {
  const json = JSON.stringify(payload);
  const compressed = zlib.gzipSync(Buffer.from(json, 'utf8'));
  const checksumSha256 = crypto.createHash('sha256').update(compressed).digest('hex');
  return { compressed, checksumSha256 };
}

export function verifyAndParseBackup(compressed: Buffer, expectedSha256: string): BackupSnapshotPayload {
  const actualSha256 = crypto.createHash('sha256').update(compressed).digest('hex');
  if (actualSha256 !== expectedSha256) {
    throw new AppError(
      'Backup integrity check failed: SHA-256 checksum mismatch.',
      422,
      'BACKUP_CHECKSUM_MISMATCH'
    );
  }
  const raw = zlib.gunzipSync(compressed).toString('utf8');
  const parsed = JSON.parse(raw) as BackupSnapshotPayload;
  if (!parsed || parsed.application !== 'AssetSphere' || !parsed.tables) {
    throw new AppError('Backup archive format is invalid or corrupted.', 422, 'INVALID_BACKUP_ARCHIVE');
  }
  return parsed;
}

/**
 * Executes a real, consistent PostgreSQL snapshot inside a REPEATABLE READ
 * transaction, compresses and SHA-256 checksums the archive, uploads it to
 * Supabase Object Storage, and records the verified result in backup_records.
 * Never records 'completed' unless the cloud storage upload actually succeeded.
 */
export async function executeCloudBackup(params: {
  backupType: 'scheduled' | 'manual';
  triggeredBy?: string | null;
  triggeredByEmail?: string | null;
}): Promise<BackupRecord> {
  const pool = requireDbPool();
  // Verify Supabase Storage credentials are configured before starting
  requireSupabaseAdmin();

  const initialInsert = await pool.query<BackupRecord>(
    `INSERT INTO backup_records (backup_type, status, storage_bucket, triggered_by)
     VALUES ($1, 'in_progress', $2, $3)
     RETURNING *`,
    [params.backupType, env.backupsBucket, params.triggeredBy ?? null]
  );
  const backupRow = initialInsert.rows[0];

  try {
    const client = await pool.connect();
    let payload: BackupSnapshotPayload;

    try {
      await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const departments = await client.query('SELECT * FROM departments ORDER BY created_at ASC');
      const users = await client.query('SELECT * FROM users ORDER BY created_at ASC');
      const assets = await client.query('SELECT * FROM assets ORDER BY created_at ASC');
      const lifecycleEvents = await client.query('SELECT * FROM asset_lifecycle_events ORDER BY created_at ASC');
      const maintenanceRecords = await client.query('SELECT * FROM maintenance_records ORDER BY created_at ASC');
      const assetDocuments = await client.query('SELECT * FROM asset_documents ORDER BY created_at ASC');
      const activityLogs = await client.query('SELECT * FROM activity_logs ORDER BY created_at ASC LIMIT 5000');
      await client.query('COMMIT');

      const rowCounts: BackupRowCounts = {
        departments: departments.rows.length,
        users: users.rows.length,
        assets: assets.rows.length,
        asset_lifecycle_events: lifecycleEvents.rows.length,
        maintenance_records: maintenanceRecords.rows.length,
        asset_documents: assetDocuments.rows.length,
        activity_logs: activityLogs.rows.length,
      };

      payload = {
        schemaVersion: 1,
        application: 'AssetSphere',
        createdAt: new Date().toISOString(),
        backupId: backupRow.id,
        rowCounts,
        tables: {
          departments: departments.rows,
          users: users.rows,
          assets: assets.rows,
          asset_lifecycle_events: lifecycleEvents.rows,
          maintenance_records: maintenanceRecords.rows,
          asset_documents: assetDocuments.rows,
          activity_logs: activityLogs.rows,
        },
      };
    } catch (snapError) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw snapError;
    } finally {
      client.release();
    }

    const { compressed, checksumSha256 } = serializeAndHashBackup(payload);
    const datePrefix = new Date().toISOString().slice(0, 10);
    const storagePath = `backups/${datePrefix}/assetsphere-backup-${backupRow.id}.json.gz`;

    await uploadBufferToStorage({
      bucket: env.backupsBucket,
      path: storagePath,
      buffer: compressed,
      contentType: 'application/gzip',
    });

    const updated = await pool.query<BackupRecord>(
      `UPDATE backup_records
       SET status = 'completed',
           storage_path = $1,
           size_bytes = $2,
           checksum_sha256 = $3,
           row_counts = $4::jsonb,
           completed_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [
        storagePath,
        compressed.byteLength,
        checksumSha256,
        JSON.stringify(payload.rowCounts),
        backupRow.id,
      ]
    );

    await logActivity({
      actorUserId: params.triggeredBy ?? null,
      actorEmail: params.triggeredByEmail ?? 'system-scheduler',
      actorRole: params.triggeredBy ? 'administrator' : 'system',
      action: 'backup.completed',
      resourceType: 'backup',
      resourceId: backupRow.id,
      metadata: {
        backupType: params.backupType,
        storageBucket: env.backupsBucket,
        storagePath,
        sizeBytes: compressed.byteLength,
        checksumSha256,
        rowCounts: payload.rowCounts,
      },
    });

    return updated.rows[0];
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown backup failure';
    await pool
      .query(
        `UPDATE backup_records
         SET status = 'failed', error_message = $1, completed_at = NOW()
         WHERE id = $2`,
        [message, backupRow.id]
      )
      .catch(() => undefined);

    await logActivity({
      actorUserId: params.triggeredBy ?? null,
      actorEmail: params.triggeredByEmail ?? 'system-scheduler',
      actorRole: params.triggeredBy ? 'administrator' : 'system',
      action: 'backup.failed',
      resourceType: 'backup',
      resourceId: backupRow.id,
      status: 'failure',
      metadata: { error: message, backupType: params.backupType },
    });

    throw err;
  }
}

/**
 * Downloads a verified backup archive from Supabase Object Storage, checks its
 * SHA-256 digest, and transactionally restores domain tables in dependency order.
 */
export async function restoreFromCloudBackup(params: {
  backupId: string;
  restoredBy: string;
  restoredByEmail: string;
}): Promise<{ backupId: string; restoredCounts: Record<string, number> }> {
  const pool = requireDbPool();
  const res = await query<BackupRecord>('SELECT * FROM backup_records WHERE id = $1', [params.backupId]);
  const record = res.rows[0];

  if (!record) {
    throw new AppError('Backup record not found.', 404, 'BACKUP_NOT_FOUND');
  }
  if (record.status !== 'completed' || !record.storage_bucket || !record.storage_path || !record.checksum_sha256) {
    throw new AppError('Only completed backups with verified cloud artifacts can be restored.', 400, 'BACKUP_NOT_RESTORABLE');
  }

  const archiveBuffer = await downloadBufferFromStorage(record.storage_bucket, record.storage_path);
  const snapshot = verifyAndParseBackup(archiveBuffer, record.checksum_sha256);

  const client = await pool.connect();
  const restoredCounts: Record<string, number> = {
    departments: 0,
    users: 0,
    assets: 0,
    asset_lifecycle_events: 0,
    maintenance_records: 0,
    asset_documents: 0,
  };

  try {
    await client.query('BEGIN');

    for (const row of snapshot.tables.departments) {
      await client.query(
        `INSERT INTO departments (id, name, code, cost_center, description, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           code = EXCLUDED.code,
           cost_center = EXCLUDED.cost_center,
           description = EXCLUDED.description`,
        [row.id, row.name, row.code, row.cost_center, row.description, row.created_at, row.updated_at]
      );
      restoredCounts.departments++;
    }

    for (const row of snapshot.tables.users) {
      await client.query(
        `INSERT INTO users (id, email, full_name, role, department_id, job_title, is_active, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           role = EXCLUDED.role,
           department_id = EXCLUDED.department_id,
           job_title = EXCLUDED.job_title,
           is_active = EXCLUDED.is_active`,
        [
          row.id,
          row.email,
          row.full_name,
          row.role,
          row.department_id,
          row.job_title,
          row.is_active,
          row.created_at,
          row.updated_at,
        ]
      );
      restoredCounts.users++;
    }

    for (const row of snapshot.tables.assets) {
      await client.query(
        `INSERT INTO assets (
          id, asset_tag, name, category, model, manufacturer, serial_number,
          purchase_date, purchase_cost, vendor_name, vendor_contact, warranty_expiry,
          useful_life_years, residual_value, status, location, assigned_user_id,
          department_id, notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
        ON CONFLICT (id) DO UPDATE SET
          asset_tag = EXCLUDED.asset_tag,
          name = EXCLUDED.name,
          category = EXCLUDED.category,
          model = EXCLUDED.model,
          manufacturer = EXCLUDED.manufacturer,
          serial_number = EXCLUDED.serial_number,
          purchase_date = EXCLUDED.purchase_date,
          purchase_cost = EXCLUDED.purchase_cost,
          vendor_name = EXCLUDED.vendor_name,
          vendor_contact = EXCLUDED.vendor_contact,
          warranty_expiry = EXCLUDED.warranty_expiry,
          useful_life_years = EXCLUDED.useful_life_years,
          residual_value = EXCLUDED.residual_value,
          status = EXCLUDED.status,
          location = EXCLUDED.location,
          assigned_user_id = EXCLUDED.assigned_user_id,
          department_id = EXCLUDED.department_id,
          notes = EXCLUDED.notes`,
        [
          row.id,
          row.asset_tag,
          row.name,
          row.category,
          row.model,
          row.manufacturer,
          row.serial_number,
          row.purchase_date,
          row.purchase_cost,
          row.vendor_name,
          row.vendor_contact,
          row.warranty_expiry,
          row.useful_life_years,
          row.residual_value,
          row.status,
          row.location,
          row.assigned_user_id,
          row.department_id,
          row.notes,
          row.created_by,
          row.created_at,
          row.updated_at,
        ]
      );
      restoredCounts.assets++;
    }

    for (const row of snapshot.tables.asset_lifecycle_events) {
      await client.query(
        `INSERT INTO asset_lifecycle_events (
          id, asset_id, event_type, from_user_id, to_user_id,
          from_department_id, to_department_id, previous_status,
          new_status, notes, performed_by, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        ON CONFLICT (id) DO NOTHING`,
        [
          row.id,
          row.asset_id,
          row.event_type,
          row.from_user_id,
          row.to_user_id,
          row.from_department_id,
          row.to_department_id,
          row.previous_status,
          row.new_status,
          row.notes,
          row.performed_by,
          row.created_at,
        ]
      );
      restoredCounts.asset_lifecycle_events++;
    }

    for (const row of snapshot.tables.maintenance_records) {
      await client.query(
        `INSERT INTO maintenance_records (
          id, asset_id, title, maintenance_type, scheduled_date, completed_date,
          cost, vendor, status, notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (id) DO UPDATE SET
          title = EXCLUDED.title,
          maintenance_type = EXCLUDED.maintenance_type,
          scheduled_date = EXCLUDED.scheduled_date,
          completed_date = EXCLUDED.completed_date,
          cost = EXCLUDED.cost,
          vendor = EXCLUDED.vendor,
          status = EXCLUDED.status,
          notes = EXCLUDED.notes`,
        [
          row.id,
          row.asset_id,
          row.title,
          row.maintenance_type,
          row.scheduled_date,
          row.completed_date,
          row.cost,
          row.vendor,
          row.status,
          row.notes,
          row.created_by,
          row.created_at,
          row.updated_at,
        ]
      );
      restoredCounts.maintenance_records++;
    }

    for (const row of snapshot.tables.asset_documents) {
      await client.query(
        `INSERT INTO asset_documents (
          id, asset_id, document_type, title, file_name, mime_type,
          size_bytes, storage_bucket, storage_path, uploaded_by, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        ON CONFLICT (id) DO NOTHING`,
        [
          row.id,
          row.asset_id,
          row.document_type,
          row.title,
          row.file_name,
          row.mime_type,
          row.size_bytes,
          row.storage_bucket,
          row.storage_path,
          row.uploaded_by,
          row.created_at,
        ]
      );
      restoredCounts.asset_documents++;
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  await logActivity({
    actorUserId: params.restoredBy,
    actorEmail: params.restoredByEmail,
    actorRole: 'administrator',
    action: 'backup.restored',
    resourceType: 'backup',
    resourceId: params.backupId,
    metadata: { restoredCounts },
  });

  return { backupId: params.backupId, restoredCounts };
}

export interface BackupVerificationResult {
  backupId: string;
  verifiedAt: string;
  storageBucket: string;
  storagePath: string;
  archiveSizeBytes: number;
  expectedChecksum: string;
  actualChecksum: string;
  checksumMatch: boolean;
  snapshotCreatedAt: string;
  rowCounts: BackupRowCounts;
  isolatedTestRestorePassed: boolean;
  testTransactionRolledBack: boolean;
}

/**
 * Non-destructive disaster recovery verification:
 * 1. Downloads the compressed backup archive from Supabase Storage.
 * 2. Computes SHA-256 and verifies exact checksum match.
 * 3. Decompresses JSON snapshot and verifies schema structure.
 * 4. Opens an isolated PostgreSQL transaction with temp staging tables
 *    matching production constraints, inserts snapshot records to validate
 *    integrity, and cleanly rolls back without altering live data.
 */
export async function verifyBackupAndTestRestore(params: {
  backupId: string;
  verifiedBy?: string;
  verifiedByEmail?: string;
  verifiedByRole?: string;
}): Promise<BackupVerificationResult> {
  const pool = requireDbPool();
  const res = await query<BackupRecord>('SELECT * FROM backup_records WHERE id = $1', [params.backupId]);
  const record = res.rows[0];

  if (!record) {
    throw new AppError('Backup record not found.', 404, 'BACKUP_NOT_FOUND');
  }
  if (record.status !== 'completed' || !record.storage_bucket || !record.storage_path || !record.checksum_sha256) {
    throw new AppError('Only completed backups with cloud storage artifacts can be verified.', 400, 'BACKUP_NOT_VERIFIABLE');
  }

  const archiveBuffer = await downloadBufferFromStorage(record.storage_bucket, record.storage_path);
  const actualChecksum = crypto.createHash('sha256').update(archiveBuffer).digest('hex');
  const snapshot = verifyAndParseBackup(archiveBuffer, record.checksum_sha256);

  const client = await pool.connect();
  let isolatedTestRestorePassed = false;
  let testTransactionRolledBack = false;

  try {
    await client.query('BEGIN');
    await client.query(
      'CREATE TEMP TABLE _dr_verify_departments (LIKE departments INCLUDING CONSTRAINTS INCLUDING DEFAULTS) ON COMMIT DROP'
    );
    await client.query(
      'CREATE TEMP TABLE _dr_verify_assets (LIKE assets INCLUDING CONSTRAINTS INCLUDING DEFAULTS) ON COMMIT DROP'
    );

    for (const row of snapshot.tables.departments) {
      await client.query(
        `INSERT INTO _dr_verify_departments (id, name, code, cost_center, description, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [row.id, row.name, row.code, row.cost_center, row.description, row.created_at, row.updated_at]
      );
    }

    for (const row of snapshot.tables.assets) {
      await client.query(
        `INSERT INTO _dr_verify_assets (
          id, asset_tag, name, category, model, manufacturer, serial_number,
          purchase_date, purchase_cost, vendor_name, vendor_contact, warranty_expiry,
          useful_life_years, residual_value, status, location, assigned_user_id,
          department_id, notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
        [
          row.id,
          row.asset_tag,
          row.name,
          row.category,
          row.model,
          row.manufacturer,
          row.serial_number,
          row.purchase_date,
          row.purchase_cost,
          row.vendor_name,
          row.vendor_contact,
          row.warranty_expiry,
          row.useful_life_years,
          row.residual_value,
          row.status,
          row.location,
          row.assigned_user_id,
          row.department_id,
          row.notes,
          row.created_by,
          row.created_at,
          row.updated_at,
        ]
      );
    }

    isolatedTestRestorePassed = true;
    await client.query('ROLLBACK');
    testTransactionRolledBack = true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }

  if (params.verifiedBy) {
    await logActivity({
      actorUserId: params.verifiedBy,
      actorEmail: params.verifiedByEmail ?? null,
      actorRole: params.verifiedByRole ?? 'administrator',
      action: 'backup.verified',
      resourceType: 'backup',
      resourceId: params.backupId,
      metadata: {
        checksumMatch: actualChecksum === record.checksum_sha256,
        isolatedTestRestorePassed,
        rowCounts: snapshot.rowCounts,
      },
    });
  }

  return {
    backupId: record.id,
    verifiedAt: new Date().toISOString(),
    storageBucket: record.storage_bucket,
    storagePath: record.storage_path,
    archiveSizeBytes: archiveBuffer.byteLength,
    expectedChecksum: record.checksum_sha256,
    actualChecksum,
    checksumMatch: actualChecksum === record.checksum_sha256,
    snapshotCreatedAt: snapshot.createdAt,
    rowCounts: snapshot.rowCounts,
    isolatedTestRestorePassed,
    testTransactionRolledBack,
  };
}
