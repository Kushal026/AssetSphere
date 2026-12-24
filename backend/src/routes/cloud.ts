import { Router } from 'express';
import { getDbPool } from '../config/db';
import { env, getMissingCredentials } from '../config/env';
import { getSupabaseAdmin } from '../config/supabase';
import { authenticate } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';

const router = Router();

/**
 * Lightweight unauthenticated health probe for load balancers & Render health checks.
 */
router.get(
  '/health',
  asyncHandler(async (_req, res) => {
    const pool = getDbPool();
    let databaseConnected = false;
    let databaseLatencyMs: number | null = null;
    let databaseError: string | null = null;

    if (pool) {
      const start = Date.now();
      try {
        await pool.query('SELECT 1');
        databaseConnected = true;
        databaseLatencyMs = Date.now() - start;
      } catch (err) {
        databaseError = err instanceof Error ? err.message : 'Database unreachable';
      }
    } else {
      databaseError = 'DATABASE_URL not configured';
    }

    res.status(200).json({
      status: databaseConnected ? 'healthy' : 'degraded',
      service: 'assetsphere-api',
      timestamp: new Date().toISOString(),
      stateless: true,
      database: {
        connected: databaseConnected,
        latencyMs: databaseLatencyMs,
        error: databaseError,
      },
      missingCredentials: getMissingCredentials(),
    });
  })
);

/**
 * Live cloud infrastructure connectivity probes and safe database table counts.
 * Never fabricates CPU, RAM, host uptime, or provider storage quotas.
 */
router.get(
  '/cloud/status',
  authenticate,
  asyncHandler(async (req, res) => {
    const checkedAt = new Date().toISOString();
    const pool = getDbPool();

    let dbStatus: {
      status: 'connected' | 'disconnected' | 'unconfigured';
      latencyMs: number | null;
      serverVersion: string | null;
      lastCheckedAt: string;
      error: string | null;
    } = {
      status: 'unconfigured',
      latencyMs: null,
      serverVersion: null,
      lastCheckedAt: checkedAt,
      error: 'DATABASE_URL is not configured',
    };

    let tableCounts: {
      assets: number;
      users: number;
      departments: number;
      maintenance_records: number;
      asset_lifecycle_events: number;
      asset_documents: number;
      activity_logs: number;
      backup_records: number;
    } | null = null;

    if (pool) {
      const start = Date.now();
      try {
        const probe = await pool.query<{ server_version: string }>(
          `SELECT current_setting('server_version') AS server_version`
        );
        dbStatus = {
          status: 'connected',
          latencyMs: Date.now() - start,
          serverVersion: probe.rows[0]?.server_version ?? null,
          lastCheckedAt: new Date().toISOString(),
          error: null,
        };

        const countsRes = await pool.query<{
          assets: number;
          users: number;
          departments: number;
          maintenance_records: number;
          asset_lifecycle_events: number;
          asset_documents: number;
          activity_logs: number;
          backup_records: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM assets) AS assets,
             (SELECT COUNT(*)::int FROM users) AS users,
             (SELECT COUNT(*)::int FROM departments) AS departments,
             (SELECT COUNT(*)::int FROM maintenance_records) AS maintenance_records,
             (SELECT COUNT(*)::int FROM asset_lifecycle_events) AS asset_lifecycle_events,
             (SELECT COUNT(*)::int FROM asset_documents) AS asset_documents,
             (SELECT COUNT(*)::int FROM activity_logs) AS activity_logs,
             (SELECT COUNT(*)::int FROM backup_records) AS backup_records`
        );
        tableCounts = countsRes.rows[0] ?? null;
      } catch (err) {
        dbStatus = {
          status: 'disconnected',
          latencyMs: null,
          serverVersion: null,
          lastCheckedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : 'Database connection failed',
        };
      }
    }

    // Live Cloud Storage probe + tracked PostgreSQL object counts
    const supabase = getSupabaseAdmin();
    let storageStatus: {
      provider: string;
      status: 'connected' | 'degraded' | 'unconfigured';
      latencyMs: number | null;
      lastCheckedAt: string;
      documentsBucket: string;
      backupsBucket: string;
      availableBuckets: string[];
      trackedDocumentsCount: number;
      trackedDocumentsBytes: number;
      trackedBackupsCount: number;
      trackedBackupsBytes: number;
      error: string | null;
    } = {
      provider: 'Supabase Storage',
      status: 'unconfigured',
      latencyMs: null,
      lastCheckedAt: checkedAt,
      documentsBucket: env.documentsBucket,
      backupsBucket: env.backupsBucket,
      availableBuckets: [],
      trackedDocumentsCount: 0,
      trackedDocumentsBytes: 0,
      trackedBackupsCount: 0,
      trackedBackupsBytes: 0,
      error: env.supabaseUrl ? null : 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured',
    };

    if (pool && dbStatus.status === 'connected') {
      const [docTotals, bkpTotals] = await Promise.all([
        pool.query<{ count: number; bytes: string }>(
          `SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::text AS bytes FROM asset_documents`
        ),
        pool.query<{ count: number; bytes: string }>(
          `SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::text AS bytes
           FROM backup_records WHERE status = 'completed'`
        ),
      ]);
      storageStatus.trackedDocumentsCount = docTotals.rows[0]?.count ?? 0;
      storageStatus.trackedDocumentsBytes = Number(docTotals.rows[0]?.bytes ?? 0);
      storageStatus.trackedBackupsCount = bkpTotals.rows[0]?.count ?? 0;
      storageStatus.trackedBackupsBytes = Number(bkpTotals.rows[0]?.bytes ?? 0);
    }

    if (supabase) {
      const start = Date.now();
      try {
        const { data, error } = await supabase.storage.listBuckets();
        storageStatus = {
          ...storageStatus,
          status: error ? 'degraded' : 'connected',
          latencyMs: Date.now() - start,
          lastCheckedAt: new Date().toISOString(),
          availableBuckets: (data || []).map((b) => b.name),
          error: error?.message ?? null,
        };
      } catch (err) {
        storageStatus = {
          ...storageStatus,
          status: 'degraded',
          latencyMs: null,
          lastCheckedAt: new Date().toISOString(),
          availableBuckets: [],
          error: err instanceof Error ? err.message : 'Storage probe failed',
        };
      }
    }

    // Live Auth Service probe
    let authStatus: {
      provider: string;
      status: 'connected' | 'degraded' | 'unconfigured';
      projectUrl: string | null;
      latencyMs: number | null;
      lastCheckedAt: string;
      error: string | null;
    } = {
      provider: 'Supabase Auth',
      status: 'unconfigured',
      projectUrl: env.supabaseUrl ?? null,
      latencyMs: null,
      lastCheckedAt: checkedAt,
      error: env.supabaseUrl ? null : 'SUPABASE_URL not configured',
    };

    if (supabase && env.supabaseUrl) {
      const start = Date.now();
      try {
        const { error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1 });
        authStatus = {
          provider: 'Supabase Auth',
          status: error ? 'degraded' : 'connected',
          projectUrl: env.supabaseUrl,
          latencyMs: Date.now() - start,
          lastCheckedAt: new Date().toISOString(),
          error: error?.message ?? null,
        };
      } catch (err) {
        authStatus = {
          provider: 'Supabase Auth',
          status: 'degraded',
          projectUrl: env.supabaseUrl,
          latencyMs: null,
          lastCheckedAt: new Date().toISOString(),
          error: err instanceof Error ? err.message : 'Auth probe failed',
        };
      }
    }

    // Real Backup History from PostgreSQL
    let backupTelemetry: {
      lastSuccessfulBackupAt: string | null;
      totalCompleted: number;
      totalFailed: number;
      schedulerEnabled: boolean;
      cronScheduleUtc: string;
      recentBackups: unknown[];
    } = {
      lastSuccessfulBackupAt: null,
      totalCompleted: 0,
      totalFailed: 0,
      schedulerEnabled: env.enableBackupScheduler,
      cronScheduleUtc: env.backupCronSchedule,
      recentBackups: [],
    };

    if (pool && dbStatus.status === 'connected') {
      const [statsRes, recentRes] = await Promise.all([
        pool.query<{
          last_success: string | null;
          completed_count: number;
          failed_count: number;
        }>(
          `SELECT
             MAX(completed_at) FILTER (WHERE status = 'completed')::text AS last_success,
             COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_count,
             COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_count
           FROM backup_records`
        ),
        pool.query(
          `SELECT id, backup_type, status, storage_bucket, storage_path, size_bytes,
                  checksum_sha256, row_counts, error_message, created_at, completed_at
           FROM backup_records
           ORDER BY created_at DESC
           LIMIT 10`
        ),
      ]);
      const st = statsRes.rows[0];
      backupTelemetry = {
        ...backupTelemetry,
        lastSuccessfulBackupAt: st?.last_success ?? null,
        totalCompleted: st?.completed_count ?? 0,
        totalFailed: st?.failed_count ?? 0,
        recentBackups: recentRes.rows,
      };
    }

    res.json({
      timestamp: new Date().toISOString(),
      telemetryNote:
        'Free-tier managed cloud providers (Vercel, Render, Supabase) do not expose underlying host CPU, RAM, or OS uptime via public APIs. Metrics shown reflect live connectivity, measured request latency, and actual database/storage state.',
      frontend: {
        configuredPublicUrl: env.frontendPublicUrl ?? null,
        requestOrigin: req.headers.origin ?? null,
        allowedCorsOrigins: env.corsOrigins,
      },
      backend: {
        status: 'connected',
        provider: env.cloudProviderName,
        serviceName: env.renderServiceName ?? 'assetsphere-api',
        region: env.renderRegion ?? null,
        gitCommit: env.renderGitCommit ?? null,
        nodeVersion: process.version,
        environment: env.nodeEnv,
        stateless: true,
        lastCheckedAt: new Date().toISOString(),
      },
      database: dbStatus,
      tableCounts,
      storage: storageStatus,
      authentication: authStatus,
      backups: backupTelemetry,
      missingCredentials: getMissingCredentials(),
    });
  })
);

export default router;
