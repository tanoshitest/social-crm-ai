import type { AppContext } from '@crm/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { TrustedMachineRepository } from '@crm/domain/trusted-machine-repository';
export interface Env {
  ASSETS: Fetcher;
  APP_ENV: string;
  RELEASE_SHA?: string;
  APP_ORIGIN?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  VAULT_KEYS?: string;
  VAULT_ACTIVE_VERSION?: string;
  JOB_QUEUE?: Queue<{ job_id: string }>;
  MEDIA_BUCKET?: R2Bucket;
  OAUTH_KV?: KVNamespace;
  MARKETING_FLOW?: Workflow<{ workspace_id: string; actor_id: string; plan_id: string }>;
}
export type Variables = {
  requestId: string;
  context: AppContext;
  db: SupabaseClient;
  machine?: TrustedMachineRepository;
  jwt: string;
  userId: string;
  aal: string;
};
