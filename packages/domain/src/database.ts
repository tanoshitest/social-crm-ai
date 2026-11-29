import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AppContext } from '@crm/contracts';
import { AppError, requestHash } from './index';
export type DatabaseConfig = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string };
export function userDatabase(config: DatabaseConfig, jwt: string) {
  return createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export function databaseError(error: { message: string; code?: string } | null) {
  if (!error) return;
  const codes: Record<string, [number, string]> = {
    permission_denied: [403, 'Bạn chưa có quyền thực hiện thao tác này.'],
    unauthorized: [401, 'Phiên hoặc API key không còn hiệu lực.'],
    not_found: [404, 'Không tìm thấy bản ghi.'],
    version_conflict: [409, 'Bản ghi đã thay đổi. Vui lòng tải lại.'],
    version_required: [422, 'Cần phiên bản hợp lệ để sửa bản ghi.'],
    invalid_pack: [422, 'Không thể đổi bộ cấu hình ngành của hồ sơ.'],
    idempotency_conflict: [409, 'Idempotency key đã dùng cho nội dung khác.'],
    budget_exceeded: [429, 'Đã hết hạn mức sử dụng của ứng dụng.'],
    rate_limited: [429, 'Kết nối đã đạt giới hạn yêu cầu trong phút này. Hãy thử lại sau.'],
    capability_unavailable: [422, 'Khả năng này chưa được bật.'],
    connection_unverified: [422, 'Kết nối AI chưa được kiểm chứng.'],
    application_required: [422, 'Cần liên kết ứng viên và vị trí trước khi chuyển bước.'],
    enrollment_required: [422, 'Cần liên kết học viên và khóa học.'],
    invalid_custom_field: [422, 'Trường riêng không đúng bộ cấu hình ngành.'],
    invalid_outcome: [422, 'Kết quả không phù hợp ngành.'],
    invalid_guardian: [422, 'Học viên không thuộc người liên hệ này.'],
    invalid_assignee: [422, 'Người phụ trách phải là thành viên đang hoạt động trong workspace.'],
    invalid_bot_scopes: [422, 'Key Muse cần quyền signals:write, jobs:create và jobs:read.'],
    lease_conflict: [409, 'Tác vụ đã chuyển sang phiên xử lý khác.'],
    invalid_batch: [422, 'Danh sách cập nhật không hợp lệ.'],
    invalid_changes: [422, 'Chọn trường cần cập nhật.'],
    invalid_evidence: [422, 'Nguồn không thuộc workspace hiện tại.'],
    required_field_missing: [422, 'Thiếu trường bắt buộc cho bước này.'],
    account_not_found: [422, 'Chưa có tài khoản với email này. Hãy tạo lời mời cho người mới.'],
    membership_exists: [409, 'Người này đã thuộc workspace. Hãy cập nhật thành viên hiện có.'],
    invitation_pending: [409, 'Lời mời đang được xử lý. Kiểm tra lịch sử trước khi thử lại.'],
    workspace_unavailable: [422, 'Workspace đang bị khóa hoặc không tồn tại.'],
    invalid_invitation_state: [409, 'Lời mời đã thay đổi trạng thái. Hãy tải lại.'],
  };
  const match = Object.keys(codes).find((c) => error.message === c);
  if (match) {
    const [status, message] = codes[match];
    throw new AppError(status, match, message);
  }
  if (
    error.code === '23503' ||
    error.code === '23505' ||
    error.code === '23514' ||
    error.code === '22P02'
  )
    throw new AppError(422, 'invalid_relation', 'Dữ liệu hoặc liên kết không hợp lệ.');
  if (error.code === '42501')
    throw new AppError(403, 'permission_denied', 'Bạn chưa có quyền thực hiện thao tác này.');
  throw new AppError(
    503,
    'database_unavailable',
    'Không thể xử lý dữ liệu. Vui lòng thử lại.',
    true,
  );
}
export async function mutate(
  db: SupabaseClient,
  context: AppContext,
  action: string,
  payload: unknown,
  key: string,
) {
  const { data, error } = await db.rpc('crm_mutate', {
    p_workspace: context.workspaceId,
    p_actor: context.actorId,
    p_actor_type: context.actorType,
    p_key_id: context.keyId ?? null,
    p_action: action,
    p_payload: payload,
    p_idempotency_key: key,
    p_hash: await requestHash(payload),
  });
  databaseError(error);
  return data;
}
