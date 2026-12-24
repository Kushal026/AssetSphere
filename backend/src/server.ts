import app from './app';
import { closeDbPool } from './config/db';
import { env, getMissingCredentials } from './config/env';
import { startBackupScheduler, stopBackupScheduler } from './jobs/backupScheduler';

// In Vercel serverless / `vercel dev`, export the Express app without binding a port
// or starting background cron intervals. Standalone Node/Render runs the HTTP listener.
if (!process.env.VERCEL) {
  const server = app.listen(env.port, () => {
    const missing = getMissingCredentials();
    console.info(`[AssetSphere API] Listening on port ${env.port} (${env.nodeEnv})`);
    if (missing.length > 0) {
      console.warn(
        `[AssetSphere API] Missing cloud credentials: ${missing.join(', ')}. Database/Storage routes will return 503 until configured.`
      );
    }
    startBackupScheduler();
  });

  async function shutdown(signal: string) {
    console.info(`[AssetSphere API] Received ${signal}. Closing gracefully...`);
    stopBackupScheduler();
    server.close(async () => {
      await closeDbPool();
      process.exit(0);
    });
  }

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

export default app;
