import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';

let adminClient: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the service_role key.
 * Never expose this client or key to frontend bundles.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!env.supabaseUrl || !env.supabaseServiceRoleKey) {
    return null;
  }
  if (!adminClient) {
    adminClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
}

export function requireSupabaseAdmin(): SupabaseClient {
  const client = getSupabaseAdmin();
  if (!client) {
    const missing: string[] = [];
    if (!env.supabaseUrl) missing.push('SUPABASE_URL');
    if (!env.supabaseServiceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    const err = new Error(
      `Supabase cloud services are not configured. Missing environment variable(s): ${missing.join(', ')}`
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }
  return client;
}
