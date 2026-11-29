import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
export type AppConfig = {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  environment: string;
  releaseReady: boolean;
};
export type Row = { id: string; [key: string]: unknown };
export let auth: SupabaseClient | null = null;
let authInitialization: Promise<void> = Promise.resolve();
export function setupAuth(config: AppConfig) {
  if (config.supabaseUrl && config.supabaseAnonKey && !auth) {
    const callback = new URL(location.href);
    const fragment = new URLSearchParams(callback.hash.slice(1));
    const callbackType = callback.searchParams.get('type') ?? fragment.get('type');
    const isEmailCallback =
      callback.pathname.startsWith('/auth/') &&
      (callbackType === 'invite' || callbackType === 'recovery');
    const tokenHash = isEmailCallback
      ? (callback.searchParams.get('token_hash') ?? fragment.get('token_hash'))
      : null;
    const accessToken = isEmailCallback ? fragment.get('access_token') : null;
    const refreshToken = isEmailCallback ? fragment.get('refresh_token') : null;
    const explicitCallback = !!tokenHash || !!(accessToken && refreshToken);
    if (explicitCallback) {
      callback.searchParams.delete('token_hash');
      callback.searchParams.delete('type');
      callback.hash = '';
      history.replaceState({}, '', callback.pathname + callback.search);
    }
    auth = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { flowType: 'pkce', detectSessionInUrl: !explicitCallback },
    });
    const client = auth;
    authInitialization = (async () => {
      if (tokenHash && (callbackType === 'invite' || callbackType === 'recovery')) {
        const { error } = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: callbackType,
        });
        if (error) throw new Error('Đường dẫn kích hoạt không hợp lệ hoặc đã hết hạn.');
      } else if (accessToken && refreshToken) {
        const { error } = await client.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) throw new Error('Phiên kích hoạt không hợp lệ hoặc đã hết hạn.');
      }
    })();
  }
  return auth;
}
export async function initialSession() {
  await authInitialization;
  if (!auth) return null;
  const { data, error } = await auth.auth.getSession();
  if (error) throw new Error('Không thể khởi tạo phiên đăng nhập. Vui lòng thử lại.');
  return data.session;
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
