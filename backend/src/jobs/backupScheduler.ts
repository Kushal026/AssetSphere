import cron, { ScheduledTask } from 'node-cron';
import { getDbPool } from '../config/db';
import { env } from '../config/env';
import { getSupabaseAdmin } from '../config/supabase';
import { executeCloudBackup } from '../services/backupService';

let scheduledTask: ScheduledTask | null = null;

export function startBackupScheduler(): void {
  if (!env.enableBackupScheduler || env.nodeEnv === 'test') {
    return;
  }

  if (!getDbPool() || !getSupabaseAdmin()) {
    console.info(
      '[BackupScheduler] Scheduler standby: DATABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set to run automated cloud backups.'
    );
    return;
  }

  if (!cron.validate(env.backupCronSchedule)) {
    console.warn(`[BackupScheduler] Invalid cron expression "${env.backupCronSchedule}". Scheduler disabled.`);
    return;
  }

  scheduledTask = cron.schedule(
    env.backupCronSchedule,
    async () => {
      console.info('[BackupScheduler] Running scheduled cloud backup...');
      try {
        const record = await executeCloudBackup({ backupType: 'scheduled' });
        console.info(
          `[BackupScheduler] Completed backup ${record.id} (${record.size_bytes ?? 0} bytes) -> ${record.storage_path}`
        );
      } catch (err) {
        console.error('[BackupScheduler] Scheduled backup failed:', err instanceof Error ? err.message : err);
      }
    },
    { timezone: 'UTC' }
  );

  console.info(`[BackupScheduler] Armed with UTC schedule "${env.backupCronSchedule}".`);
}

export function stopBackupScheduler(): void {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
}
