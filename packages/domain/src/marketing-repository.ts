import { machineClient } from './trusted-machine-repository';
import { databaseError } from './database';
export class MarketingRepository {
  readonly db;
  constructor(env: { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string }) {
    this.db = machineClient(env);
  }
  async call<T = Record<string, unknown>>(
    action: string,
    id: string | null = null,
    payload: unknown = {},
  ): Promise<T> {
    const { data, error } = await this.db.rpc('trusted_marketing', {
      p_action: action,
      p_id: id,
      p_payload: payload,
    });
    databaseError(error);
    return data as T;
  }
  async command<T = Record<string, unknown>>(
    workspace: string,
    actor: string,
    action: string,
    payload: unknown,
    key: string,
  ): Promise<T> {
    const { data, error } = await this.db.rpc('marketing_mutate', {
      p_workspace: workspace,
      p_actor: actor,
      p_action: action,
      p_payload: payload,
      p_key: key,
    });
    databaseError(error);
    return data as T;
  }
}
