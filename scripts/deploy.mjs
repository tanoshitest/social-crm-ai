import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const target = process.argv[2];
if (!['production', 'staging'].includes(target)) throw new Error('Explicit environment required');
if (process.env.DEPLOY_ENV !== target || process.env.GITHUB_ACTIONS !== 'true')
  throw new Error('Deploy only through target GitHub Actions environment');
const resources = JSON.parse(await readFile('deploy/resources.json', 'utf8'))[target];
// Resource names come only from the reviewed environment map.
const queueBase = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/queues`;
async function queueRequest(path, body) {
  const response = await fetch(queueBase + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.CLOUDFLARE_API_TOKEN,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok || !data.success)
    throw new Error(
      'Cloudflare Queues provisioning failed: HTTP ' +
        response.status +
        ', codes ' +
        (data.errors ?? []).map((e) => e.code).join(',') +
        '. Check account Queues Write permission and availability.',
    );
  return data;
}
function run(args, { cwd = process.cwd(), input } = {}) {
  return new Promise((yes, no) => {
    const p = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', args, {
      cwd,
      stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'],
      shell: process.platform === 'win32',
    });
    if (input) p.stdin.end(input);
    p.on('exit', (code) => (code === 0 ? yes() : no(new Error('Deployment command failed'))));
    p.on('error', no);
  });
}
const existingQueues = [];
for (let page = 1; ; page++) {
  const data = await queueRequest('?per_page=100&page=' + page);
  existingQueues.push(...data.result);
  if (data.result.length < 100) break;
}
for (const queue_name of [resources.queue, resources.dlq]) {
  if (!existingQueues.some((q) => q.queue_name === queue_name))
    await queueRequest('', { queue_name });
}
const producers = [{ binding: 'JOB_QUEUE', queue: resources.queue }];
const accountBase = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}`;
async function accountRequest(path, body) {
  const r = await fetch(accountBase + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + process.env.CLOUDFLARE_API_TOKEN,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  if (!r.ok || !data.success)
    throw new Error(
      'Cloudflare resource provisioning failed: ' +
        path +
        ', HTTP ' +
        r.status +
        ', codes ' +
        (data.errors ?? []).map((e) => e.code).join(','),
    );
  return data;
}
const buckets = await accountRequest('/r2/buckets');
if (!buckets.result.buckets.some((b) => b.name === resources.r2))
  await accountRequest('/r2/buckets', { name: resources.r2 });
const r2_buckets = [{ binding: 'MEDIA_BUCKET', bucket_name: resources.r2 }];
const namespaces = [];
for (let page = 1; ; page++) {
  const result = await accountRequest('/storage/kv/namespaces?per_page=100&page=' + page);
  namespaces.push(...result.result);
  if (result.result.length < 100) break;
}
const kvTitle = resources.oauth_kv_title;
if (!kvTitle) throw new Error('Missing environment-specific OAuth KV mapping');
let oauthKv = namespaces.find((n) => n.title === kvTitle);
if (!oauthKv) oauthKv = (await accountRequest('/storage/kv/namespaces', { title: kvTitle })).result;
const workflowName = resources.workflow ?? resources.worker + '-marketing';
const jobsConfig = {
  name: resources.jobs_worker,
  main: './src/index.ts',
  compatibility_date: '2025-11-28',
  compatibility_flags: ['nodejs_compat'],
  workers_dev: true,
  preview_urls: false,
  r2_buckets,
  workflows: [{ binding: 'MARKETING_FLOW', name: workflowName, class_name: 'MarketingWorkflow' }],
  observability: { enabled: true },
  vars: {
    APP_ENV: target,
    RELEASE_SHA: process.env.RELEASE_SHA,
    SUPABASE_URL: process.env.SUPABASE_URL,
  },
  queues: {
    producers,
    consumers: [
      {
        queue: resources.queue,
        max_batch_size: 1,
        max_batch_timeout: 1,
        max_retries: 10,
        max_concurrency: 3,
        retry_delay: 30,
        dead_letter_queue: resources.dlq,
      },
    ],
  },
  triggers: { crons: ['* * * * *'] },
};
const jobsPath = resolve('apps/jobs/.wrangler-deploy.json');
await writeFile(jobsPath, JSON.stringify(jobsConfig));
const jobsSecrets = JSON.stringify(
  Object.fromEntries(
    ['SUPABASE_SERVICE_ROLE_KEY', 'VAULT_KEYS'].map((name) => [name, process.env[name]]),
  ),
);
await run(
  ['--filter', '@crm/jobs', 'exec', 'wrangler', 'secret', 'bulk', '--name', resources.jobs_worker],
  { input: jobsSecrets },
);
await run(['--filter', '@crm/jobs', 'exec', 'wrangler', 'deploy', '--config', jobsPath]);
// Vite emits the artifact config; derive runtime config without changing the reviewed source.
const builtConfig = JSON.parse(
  await readFile('apps/web/dist/social_crm_ai_local/wrangler.json', 'utf8'),
);
builtConfig.name = resources.worker;
builtConfig.queues = { producers };
builtConfig.r2_buckets = r2_buckets;
builtConfig.kv_namespaces = [{ binding: 'OAUTH_KV', id: oauthKv.id }];
builtConfig.workflows = [
  {
    binding: 'MARKETING_FLOW',
    name: workflowName,
    class_name: 'MarketingWorkflow',
    script_name: resources.jobs_worker,
  },
];
builtConfig.vars = {
  APP_ENV: target,
  RELEASE_SHA: process.env.RELEASE_SHA,
  APP_ORIGIN: process.env.APP_ORIGIN,
  SUPABASE_URL: process.env.SUPABASE_URL,
  SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
};
delete builtConfig.env;
const configPath = resolve('apps/web/dist/social_crm_ai_local/deploy.json');
await writeFile(configPath, JSON.stringify(builtConfig));
const secrets = JSON.stringify(
  Object.fromEntries(
    ['SUPABASE_SERVICE_ROLE_KEY', 'VAULT_KEYS', 'VAULT_ACTIVE_VERSION'].map((name) => [
      name,
      process.env[name],
    ]),
  ),
);
// Secret values travel through stdin; Wrangler output contains names only.
await run(
  ['--filter', '@crm/web', 'exec', 'wrangler', 'secret', 'bulk', '--name', resources.worker],
  { input: secrets },
);
await run(['--filter', '@crm/web', 'exec', 'wrangler', 'deploy', '--config', configPath]);
console.log('App deployed from reviewed build at ' + process.env.RELEASE_SHA);
await run(['smoke']);
if (target === 'staging') {
  await run(['exec', 'playwright', 'install', '--with-deps', 'chromium']);
  await run(['exec', 'node', 'tests/live/supabase.mjs']);
}
await run(['exec', 'node', 'scripts/verify-jobs.mjs']);
