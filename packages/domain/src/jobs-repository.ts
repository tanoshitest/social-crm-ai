// System-only runtime repository; never imported by browser modules.
import { machineClient } from './trusted-machine-repository';
import { databaseError } from './database';
export class JobsRepository {
  private db;
  constructor(config: { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string }) {
    this.db = machineClient(config);
  }
  async call<T = Record<string, unknown>>(
    action: string,
    id: string | null = null,
    payload: unknown = {},
  ): Promise<T> {
    const { data, error } = await this.db.rpc('trusted_jobs', {
      p_action: action,
      p_id: id,
      p_payload: payload,
    });
    databaseError(error);
    return data as T;
  }
}
export async function dispatchJobs(
  repo: JobsRepository,
  queue: Queue<{ job_id: string }>,
  jobId: string | null = null,
) {
  const rows = await repo.call<{ id: string; job_id: string; lease: string }[]>(
    'outbox.claim',
    jobId,
  );
  for (const row of rows) {
    await queue.send({ job_id: row.job_id });
    await repo.call('outbox.sent', row.id, { lease: row.lease });
  }
}
