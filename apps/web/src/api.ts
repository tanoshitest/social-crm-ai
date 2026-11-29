import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
export type AppConfig = {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  environment: string;
  releaseReady: boolean;
};
export type Row = { id: string; [key: string]: unknown };
export let auth: SupabaseClient | null = null;
export function setupAuth(config: AppConfig) {
  if (config.supabaseUrl && config.supabaseAnonKey && !auth)
    auth = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { flowType: 'pkce', detectSessionInUrl: true },
    });
  return auth;
}
export async function api<T>(
  path: string,
  {
    session,
    workspace,
    method = 'GET',
    data,
    idempotencyKey,
  }: {
    session?: Session | null;
    workspace?: string | { id: string };
    method?: string;
    data?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const response = await fetch('/api' + path, {
    method,
    headers: {
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
      ...(workspace
        ? { 'X-Workspace-Id': typeof workspace === 'string' ? workspace : workspace.id }
        : {}),
      ...(data
        ? {
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey ?? crypto.randomUUID(),
          }
        : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = (await response.json()) as T & { error?: { message: string; code: string } };
  if (!response.ok)
    throw new Error(result.error?.message ?? `Yêu cầu thất bại (${response.status})`);
  return result;
}
export const text = (row: Row, key: string, fallback = '—') =>
  row[key] === null || row[key] === undefined || row[key] === '' ? fallback : String(row[key]);
export const date = (value: unknown, timezone = 'Asia/Ho_Chi_Minh') =>
  typeof value === 'string'
    ? new Intl.DateTimeFormat('vi-VN', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: timezone,
      }).format(new Date(value))
    : '—';
