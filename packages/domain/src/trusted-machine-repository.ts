// Service role is intentionally isolated here and in auth-admin. Never import into browser code.
import { createClient } from '@supabase/supabase-js';
import { databaseError, mutate } from './database';
import { AppError, digest } from './index';
import type { AppContext, Scope } from '@crm/contracts';
export function machineClient(config: { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string }) {
  return createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export class TrustedMachineRepository {
  constructor(
    private db: ReturnType<typeof machineClient>,
    readonly context: AppContext,
  ) {}
  static async authenticate(
    config: Parameters<typeof machineClient>[0],
    token: string,
    requestId: string,
  ) {
    const db = machineClient(config);
    const { data, error } = await db
      .from('api_keys')
      .select('id,workspace_id,bot_account_id,scopes,created_by,expires_at,revoked_at')
      .eq('digest', await digest(token))
      .maybeSingle();
    databaseError(error);
    if (!data || data.revoked_at || Date.parse(data.expires_at) <= Date.now())
      throw new AppError(401, 'unauthorized', 'API key không còn hiệu lực.');
    const [{ data: bot }, { data: workspace }, { data: member }] = await Promise.all([
      db
        .from('bot_accounts')
        .select('id,status')
        .eq('workspace_id', data.workspace_id)
        .eq('id', data.bot_account_id)
        .maybeSingle(),
      db.from('workspaces').select('status').eq('id', data.workspace_id).maybeSingle(),
      db
        .from('memberships')
        .select('status,role')
        .eq('workspace_id', data.workspace_id)
        .eq('user_id', data.created_by)
        .maybeSingle(),
    ]);
    if (
      bot?.status !== 'active' ||
      workspace?.status !== 'active' ||
      member?.status !== 'active' ||
      !['owner', 'admin', 'operator'].includes(member.role)
    )
      throw new AppError(401, 'unauthorized', 'BOT hoặc workspace đã bị khóa.');
    await db
      .from('api_keys')
      .update({ last_used_at: new Date().toISOString() })
      .eq('workspace_id', data.workspace_id)
      .eq('id', data.id);
    return new TrustedMachineRepository(db, {
      workspaceId: data.workspace_id,
      actorId: data.bot_account_id,
      actorType: 'bot',
      keyId: data.id,
      effectiveScopes: data.scopes as Scope[],
      requestId,
    });
  }
  listCases(query = '') {
    let request = this.db
      .from('crm_cases')
      .select('*')
      .eq('workspace_id', this.context.workspaceId)
      .is('deleted_at', null)
      .order('id')
      .limit(50);
    if (query) request = request.ilike('title', '%' + query.replace(/[\\%_]/g, '\\$&') + '%');
    return request;
  }
  async runtimeAvailable() {
    const { data, error } = await this.db.rpc('job_runtime_available');
    databaseError(error);
    return data === true;
  }
  async getAnalysis(id: string) {
    const { data, error } = await this.db
      .from('source_analyses')
      .select('*')
      .eq('workspace_id', this.context.workspaceId)
      .eq('actor_id', this.context.actorId)
      .eq('actor_type', 'bot')
      .eq('id', id)
      .maybeSingle();
    databaseError(error);
    if (!data) throw new AppError(404, 'not_found', 'Không tìm thấy phân tích.');
    return data;
  }
  async getJob(id: string) {
    const { data, error } = await this.db
      .from('jobs')
      .select('id,type,status,attempt,created_at,finished_at,error_code,result,actor_id,actor_type')
      .eq('workspace_id', this.context.workspaceId)
      .eq('id', id)
      .eq('actor_type', 'bot')
      .eq('actor_id', this.context.actorId)
      .maybeSingle();
    databaseError(error);
    if (!data) throw new AppError(404, 'not_found', 'Không tìm thấy job.');
    return data;
  }
  mutate(action: string, payload: unknown, key: string) {
    return mutate(this.db, this.context, action, payload, key);
  }
}
