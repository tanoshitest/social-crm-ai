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
  userDb: SupabaseClient,
  actor: string,
  input: { email: string; workspace_id: string; role: string; delivery: 'manual' | 'email' },
  requestKey: string,
) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_URL || !env.APP_ORIGIN)
    throw new AppError(503, 'setup_required', 'Chưa cấu hình lời mời và redirect.');
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // userDb carries the verified human JWT: PostgreSQL independently rechecks AAL2.
  const { data: begin, error: beginError } = await userDb.rpc('admin_invitation_begin', {
    p_workspace: input.workspace_id,
    p_payload: input,
    p_key: requestKey,
  });
  databaseError(beginError);
  const pending = begin as {
    id: string;
    status: string;
    created: boolean;
    target_user_id: string | null;
  };
  if (!pending.created)
    return { id: pending.id, status: pending.status, replayed: true, activation_url: null };
  let userId = pending.target_user_id;
  let activationUrl: string | null = null;
  let emailSent = false;
  let authCompleted = false;
  try {
    if (input.delivery === 'manual') {
      const { data, error } = await db.auth.admin.generateLink({
        type: userId ? 'recovery' : 'invite',
        email: input.email,
        options: { redirectTo: env.APP_ORIGIN + '/auth/callback' },
      });
      if (error || !data.user || !data.properties?.hashed_token)
        throw new AppError(
          422,
          'invite_failed',
          'Không thể tạo lời mời. Hãy kiểm tra tài khoản và thử lại.',
        );
      userId = data.user.id;
      authCompleted = true;
      activationUrl =
        env.APP_ORIGIN +
        '/auth/callback#' +
        new URLSearchParams({
          token_hash: data.properties.hashed_token,
          type: pending.target_user_id ? 'recovery' : 'invite',
        });
    } else if (!userId) {
      const { data, error } = await db.auth.admin.inviteUserByEmail(input.email, {
        redirectTo: env.APP_ORIGIN + '/auth/callback',
      });
      if (error || !data.user)
        throw new AppError(
          422,
          'invite_failed',
          'Không thể gửi email. Kiểm tra SMTP hoặc chọn tạo link kích hoạt.',
        );
      userId = data.user.id;
      emailSent = true;
      authCompleted = true;
    }
    const { data: result, error: finishError } = await userDb.rpc('admin_invitation_finish', {
      p_id: pending.id,
      p_user_id: userId,
      p_status: emailSent ? 'sent' : 'ready',
    });
    databaseError(finishError);
    return { ...result, activation_url: activationUrl, email_sent: emailSent, actor_id: actor };
  } catch (error) {
    await userDb.rpc('admin_invitation_fail', {
      p_id: pending.id,
      p_code: authCompleted ? 'membership_reconciliation_required' : 'auth_invite_failed',
    });
    if (authCompleted)
      throw new AppError(
        503,
        'invite_reconciliation_required',
        'Tài khoản đã tạo; cần đối soát quyền workspace. Không gửi lại email. Có thể thêm tài khoản hiện có bằng email.',
      );
    throw error;
  }
}
export async function activationLink(
  env: Env,
  userDb: SupabaseClient,
  workspaceId: string,
  userId: string,
) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.APP_ORIGIN)
    throw new AppError(503, 'setup_required', 'Chưa cấu hình backend kích hoạt.');
  const { data: email, error: auditError } = await userDb.rpc('admin_activation_audit', {
    p_workspace: workspaceId,
    p_user_id: userId,
  });
  databaseError(auditError);
  const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await db.auth.admin.generateLink({
    type: 'recovery',
    email: String(email),
    options: { redirectTo: env.APP_ORIGIN + '/auth/reset' },
  });
  if (error || !data.properties?.hashed_token)
    throw new AppError(422, 'activation_failed', 'Không thể tạo link kích hoạt. Hãy thử lại.');
  return {
    activation_url:
      env.APP_ORIGIN +
      '/auth/reset#' +
      new URLSearchParams({ token_hash: data.properties.hashed_token, type: 'recovery' }),
  };
}
