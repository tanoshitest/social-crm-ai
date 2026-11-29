import { createClient } from '@supabase/supabase-js';
import type { Env } from './env';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@crm/domain';
import { databaseError } from '@crm/domain/database';
export async function requirePlatformAdmin(db: SupabaseClient, userId: string, aal: string) {
  const { data, error } = await db
    .from('platform_admins')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  databaseError(error);
  if (!data || aal !== 'aal2')
    throw new AppError(403, 'admin_mfa_required', 'Quyền quản trị nền tảng và MFA là bắt buộc.');
}
export async function inviteUser(
  env: Env,
  actor: string,
  input: { email: string; workspace_id: string; role: string },
) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_URL || !env.APP_ORIGIN)
    throw new AppError(503, 'setup_required', 'Chưa cấu hình lời mời và redirect.');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: workspace } = await db
    .from('workspaces')
    .select('id,status')
    .eq('id', input.workspace_id)
    .maybeSingle();
  if (workspace?.status !== 'active')
    throw new AppError(422, 'workspace_unavailable', 'Workspace không hoạt động.');
  const { data, error } = await db.auth.admin.inviteUserByEmail(input.email, {
    redirectTo: env.APP_ORIGIN + '/auth/callback',
  });
  if (error || !data.user)
    throw new AppError(
      422,
      'invite_failed',
      'Không thể gửi lời mời. Kiểm tra email, SMTP và trạng thái tài khoản.',
    );
  const { error: membershipError } = await db
    .from('memberships')
    .insert({ workspace_id: input.workspace_id, user_id: data.user.id, role: input.role });
  const { error: auditError } = await db.from('audit_events').insert({
    workspace_id: input.workspace_id,
    actor_id: actor,
    actor_type: 'user',
    action: 'admin.invite',
    object_id: data.user.id,
    outcome: membershipError ? 'membership_pending' : 'success',
  });
  if (membershipError || auditError)
    throw new AppError(
      503,
      'invite_reconciliation_required',
      'Lời mời đã gửi; cần quản trị viên đối soát membership và audit trước khi gửi lại.',
    );
  return { user_id: data.user.id, status: 'invited' };
}
