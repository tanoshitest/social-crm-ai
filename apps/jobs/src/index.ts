// Queue execution stays fail-closed until P05 live runtime gates are verified.
// This consumer never acknowledges an accepted job without persisting its outcome.
interface Env {
  APP_ENV: string;
  RELEASE_SHA?: string;
}
export default {
  async fetch(_request: Request, env: Env) {
    return Response.json(
      {
        service: 'social-crm-ai-jobs',
        sha: env.RELEASE_SHA ?? 'local',
        environment: env.APP_ENV,
        status: 'not_enabled',
      },
      { status: 503 },
    );
  },
  async queue(batch: MessageBatch<{ job_id: string }>) {
    for (const message of batch.messages) message.retry({ delaySeconds: 300 });
  },
} satisfies ExportedHandler<Env, { job_id: string }>;
