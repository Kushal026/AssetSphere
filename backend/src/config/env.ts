import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

export interface EnvConfig {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  databaseUrl: string | undefined;
  databaseSsl: boolean;
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
  supabaseServiceRoleKey: string | undefined;
  documentsBucket: string;
  backupsBucket: string;
  bootstrapAdminEmail: string | undefined;
  enableBackupScheduler: boolean;
  backupCronSchedule: string;
  cloudProviderName: string;
  frontendPublicUrl: string | undefined;
  renderServiceName: string | undefined;
  renderRegion: string | undefined;
  renderInstanceId: string | undefined;
  renderGitCommit: string | undefined;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  return value.toLowerCase() === 'true';
}

export function loadEnv(): EnvConfig {
  const databaseUrl = process.env.DATABASE_URL?.trim() || undefined;
  const corsRaw = process.env.CORS_ORIGIN || 'http://localhost:5173';
  const vercelOrigins = [
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : undefined,
  ].filter((v): v is string => Boolean(v));

  const configuredOrigins = corsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: Number(process.env.PORT) || 4000,
    nodeEnv: process.env.NODE_ENV || 'development',
    corsOrigins: Array.from(new Set([...configuredOrigins, ...vercelOrigins])),
    databaseUrl,
    databaseSsl: parseBoolean(
      process.env.DATABASE_SSL,
      Boolean(databaseUrl && !databaseUrl.includes('localhost') && !databaseUrl.includes('127.0.0.1'))
    ),
    supabaseUrl: process.env.SUPABASE_URL?.trim() || undefined,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY?.trim() || undefined,
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || undefined,
    documentsBucket: process.env.SUPABASE_DOCUMENTS_BUCKET?.trim() || 'asset-documents',
    backupsBucket: process.env.SUPABASE_BACKUPS_BUCKET?.trim() || 'asset-backups',
    bootstrapAdminEmail: process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || undefined,
    enableBackupScheduler: parseBoolean(process.env.ENABLE_BACKUP_SCHEDULER, !process.env.VERCEL),
    backupCronSchedule: process.env.BACKUP_CRON_SCHEDULE?.trim() || '0 2 * * *',
    cloudProviderName: process.env.VERCEL
      ? 'Vercel'
      : process.env.RENDER_SERVICE_NAME
        ? 'Render'
        : process.env.CLOUD_PROVIDER_NAME?.trim() || 'Self-Hosted / Local',
    frontendPublicUrl:
      process.env.FRONTEND_PUBLIC_URL?.trim() ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
        : undefined),
    renderServiceName: process.env.RENDER_SERVICE_NAME?.trim() || undefined,
    renderRegion: process.env.VERCEL_REGION?.trim() || process.env.RENDER_REGION?.trim() || undefined,
    renderInstanceId: process.env.RENDER_INSTANCE_ID?.trim() || undefined,
    renderGitCommit:
      process.env.VERCEL_GIT_COMMIT_SHA?.trim() || process.env.RENDER_GIT_COMMIT?.trim() || undefined,
  };
}

export const env = loadEnv();

export function getMissingCredentials(): string[] {
  const missing: string[] = [];
  if (!env.databaseUrl) missing.push('DATABASE_URL');
  if (!env.supabaseUrl) missing.push('SUPABASE_URL');
  if (!env.supabaseServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  return missing;
}
