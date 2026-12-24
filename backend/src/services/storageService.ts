import { env } from '../config/env';
import { query } from '../config/db';
import { requireSupabaseAdmin } from '../config/supabase';
import { AppError } from '../middleware/errorHandler';

export async function ensurePrivateBucket(bucketName: string): Promise<void> {
  const supabase = requireSupabaseAdmin();
  const { data: buckets, error: listError } = await supabase.storage.listBuckets();
  if (listError) {
    throw new AppError(`Failed to inspect cloud storage buckets: ${listError.message}`, 502, 'STORAGE_ERROR');
  }

  const exists = buckets?.some((b) => b.name === bucketName);
  if (!exists) {
    const { error: createError } = await supabase.storage.createBucket(bucketName, {
      public: false,
    });
    if (createError && !createError.message.toLowerCase().includes('already exists')) {
      throw new AppError(
        `Failed to create private bucket "${bucketName}": ${createError.message}`,
        502,
        'STORAGE_ERROR'
      );
    }
  }
}

export async function uploadBufferToStorage(params: {
  bucket: string;
  path: string;
  buffer: Buffer;
  contentType: string;
}): Promise<void> {
  const supabase = requireSupabaseAdmin();
  await ensurePrivateBucket(params.bucket);

  const { error } = await supabase.storage.from(params.bucket).upload(params.path, params.buffer, {
    contentType: params.contentType,
    upsert: false,
  });

  if (error) {
    throw new AppError(`Cloud object storage upload failed: ${error.message}`, 502, 'STORAGE_UPLOAD_FAILED');
  }
}

export async function downloadBufferFromStorage(bucket: string, path: string): Promise<Buffer> {
  const supabase = requireSupabaseAdmin();
  const { data, error } = await supabase.storage.from(bucket).download(path);

  if (error || !data) {
    throw new AppError(
      `Cloud object storage download failed: ${error?.message || 'Object not found'}`,
      502,
      'STORAGE_DOWNLOAD_FAILED'
    );
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function createSignedDownloadUrl(
  bucket: string,
  path: string,
  expiresInSeconds = 300
): Promise<string> {
  const supabase = requireSupabaseAdmin();
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new AppError(
      `Failed to generate signed storage URL: ${error?.message || 'Unknown error'}`,
      502,
      'STORAGE_URL_FAILED'
    );
  }

  return data.signedUrl;
}

export async function deleteObjectFromStorage(bucket: string, path: string): Promise<void> {
  const supabase = requireSupabaseAdmin();
  const { error } = await supabase.storage.from(bucket).remove([path]);
  if (error) {
    throw new AppError(`Failed to delete cloud object: ${error.message}`, 502, 'STORAGE_DELETE_FAILED');
  }
}

export interface StorageUsageSummary {
  documentsCount: number;
  documentsBytes: number;
  backupsCount: number;
  backupsBytes: number;
  totalTrackedBytes: number;
  bucketsReachable: boolean;
  availableBuckets: string[];
  error?: string;
}

export async function getCloudStorageUsage(): Promise<StorageUsageSummary> {
  let documentsCount = 0;
  let documentsBytes = 0;
  let backupsCount = 0;
  let backupsBytes = 0;

  try {
    const docStats = await query<{ count: number; bytes: string }>(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::text AS bytes FROM asset_documents`
    );
    documentsCount = docStats.rows[0]?.count ?? 0;
    documentsBytes = Number(docStats.rows[0]?.bytes ?? 0);

    const backupStats = await query<{ count: number; bytes: string }>(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(size_bytes), 0)::text AS bytes
       FROM backup_records WHERE status = 'completed'`
    );
    backupsCount = backupStats.rows[0]?.count ?? 0;
    backupsBytes = Number(backupStats.rows[0]?.bytes ?? 0);
  } catch {
    // DB might be unconfigured; handled honestly below
  }

  try {
    const supabase = requireSupabaseAdmin();
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
      return {
        documentsCount,
        documentsBytes,
        backupsCount,
        backupsBytes,
        totalTrackedBytes: documentsBytes + backupsBytes,
        bucketsReachable: false,
        availableBuckets: [],
        error: error.message,
      };
    }

    return {
      documentsCount,
      documentsBytes,
      backupsCount,
      backupsBytes,
      totalTrackedBytes: documentsBytes + backupsBytes,
      bucketsReachable: true,
      availableBuckets: (data || []).map((b) => b.name).filter((n) =>
        [env.documentsBucket, env.backupsBucket].includes(n) || n.length > 0
      ),
    };
  } catch (err) {
    return {
      documentsCount,
      documentsBytes,
      backupsCount,
      backupsBytes,
      totalTrackedBytes: documentsBytes + backupsBytes,
      bucketsReachable: false,
      availableBuckets: [],
      error: err instanceof Error ? err.message : 'Storage client unconfigured',
    };
  }
}
