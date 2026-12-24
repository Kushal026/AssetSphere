import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from './env';

let pool: Pool | null = null;

export function getDbPool(): Pool | null {
  if (!env.databaseUrl) {
    return null;
  }
  if (!pool) {
    const isServerless = Boolean(process.env.VERCEL);
    pool = new Pool({
      connectionString: env.databaseUrl,
      ssl: env.databaseSsl ? { rejectUnauthorized: false } : false,
      max: isServerless ? 2 : 10,
      idleTimeoutMillis: isServerless ? 5000 : 30000,
      connectionTimeoutMillis: 8000,
    });

    pool.on('error', (err) => {
      console.error('[PostgreSQL Pool Error]', err.message);
    });
  }
  return pool;
}

export function requireDbPool(): Pool {
  const dbPool = getDbPool();
  if (!dbPool) {
    const err = new Error(
      'Cloud database is not configured. Missing required environment variable: DATABASE_URL'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return dbPool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const dbPool = requireDbPool();
  return dbPool.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const dbPool = requireDbPool();
  const client = await dbPool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDbPool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
