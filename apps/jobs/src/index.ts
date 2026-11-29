import { JobsRepository, dispatchJobs } from '@crm/domain/jobs-repository';
import { executeJob } from './execute';
import { executeMarketing, tickMarketing } from './marketing';
export { MarketingWorkflow } from './workflow';
interface Env {
  APP_ENV: string;
  RELEASE_SHA?: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  VAULT_KEYS: string;
  JOB_QUEUE: Queue<{ job_id: string }>;
  MEDIA_BUCKET?: R2Bucket;
  MARKETING_FLOW?: Workflow<{ workspace_id: string; actor_id: string; plan_id: string }>;
}
const repository = (env: Env) => new JobsRepository(env);
export default {
  async fetch(_request: Request, env: Env) {
    if (new URL(_request.url).pathname !== '/health')
      return new Response('Not found', { status: 404 });
    const status = await repository(env).call('heartbeat', null, { sha: env.RELEASE_SHA });
    return Response.json(
      {
        service: 'social-crm-ai-jobs',
        sha: env.RELEASE_SHA,
        environment: env.APP_ENV,
        status: status.enabled ? 'ready' : 'installed',
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        const repo = repository(env);
        await repo.call('heartbeat', null, { sha: env.RELEASE_SHA });
        await tickMarketing(env);
        await dispatchJobs(repo, env.JOB_QUEUE);
      })(),
    );
  },
  async queue(batch: MessageBatch<{ job_id: string }>, env: Env) {
    const repo = repository(env);
    for (const message of batch.messages) {
      if (!/^[0-9a-f-]{36}$/i.test(message.body?.job_id ?? '')) {
        message.ack();
        continue;
      }
      try {
        const marketing = await executeMarketing(env, message.body.job_id);
        const retry =
          marketing ?? (await executeJob(repo, message.body.job_id, JSON.parse(env.VAULT_KEYS)));
        if (retry) message.retry({ delaySeconds: retry });
        else message.ack();
      } catch {
        message.retry({ delaySeconds: 30 });
      }
    }
  },
} satisfies ExportedHandler<Env, { job_id: string }>;
