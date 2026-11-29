// CI gate: no email, external provider call or customer data. Synthetic fixtures only.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import resources from '../deploy/resources.json' with { type: 'json' };
const env = process.env.DEPLOY_ENV,
  target = resources[env];
if (
  process.env.GITHUB_ACTIONS !== 'true' ||
  !target ||
  process.env.SUPABASE_URL !== `https://${target.supabase_ref}.supabase.co`
)
  throw new Error('Explicit CI environment required');
const origin = process.env.APP_ORIGIN,
  url = process.env.SUPABASE_URL,
  service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const jobsOrigin = new URL(
  target.jobs_origin ?? origin.replace(target.worker + '.', target.jobs_worker + '.'),
);
async function request(base, path, token, method = 'GET', body, extra = {}) {
  const r = await fetch(base + path, {
    method,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(base === url ? { apikey: service } : {}),
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...extra,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const data = await r.json();
  assert.ok(
    r.ok,
    'Queue gate HTTP ' + r.status + ': ' + (data.error?.code ?? data.code ?? 'unknown'),
  );
  return data;
}
const db = (path, method, body) => request(url, path, service, method, body);
const rpc = (action, payload = {}) =>
  db('/rest/v1/rpc/trusted_jobs', 'POST', { p_action: action, p_id: null, p_payload: payload });
let workspace,
  user,
  passed = false,
  cleanupFailed;
try {
  if (env === 'production') {
    const staging = await fetch(
      (resources.staging.origin ??
        origin.replace(target.worker + '.', resources.staging.worker + '.')) + '/api/version',
    ).then((r) => r.json());
    assert.equal(staging.sha, process.env.RELEASE_SHA, 'Promote the exact staging-tested SHA');
  }
  let healthy = false;
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const health = await fetch(new URL('/health', jobsOrigin), {
        signal: AbortSignal.timeout(10000),
      }).then((r) => r.json());
      healthy = health.sha === process.env.RELEASE_SHA && health.environment === env;
      if (healthy) break;
    } catch {
      /* Worker propagation */
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.ok(healthy, 'Jobs worker exact release health');
  await rpc('activate', { enabled: true });
  const password = randomBytes(32).toString('base64url');
  const account = await db('/auth/v1/admin/users', 'POST', {
    email: 'queue-gate-' + randomUUID() + '@example.test',
    password,
    email_confirm: true,
  });
  user = account.id;
  const session = await db('/auth/v1/token?grant_type=password', 'POST', {
    email: account.email,
    password,
  });
  workspace = (
    await db('/rest/v1/workspaces', 'POST', {
      name: 'Queue gate fixture ' + randomUUID(),
      pack_key: 'sales',
    })
  )[0].id;
  await db('/rest/v1/memberships', 'POST', {
    workspace_id: workspace,
    user_id: user,
    role: 'owner',
  });
  const pipeline = (
    await db('/rest/v1/pipelines', 'POST', {
      workspace_id: workspace,
      name: 'Queue gate',
      case_type: 'sales',
    })
  )[0].id;
  const stage = (
    await db('/rest/v1/stages', 'POST', {
      workspace_id: workspace,
      pipeline_id: pipeline,
      name: 'New',
      position: 0,
    })
  )[0].id;
  const record = (
    await db('/rest/v1/crm_cases', 'POST', {
      workspace_id: workspace,
      pipeline_id: pipeline,
      stage_id: stage,
      case_type: 'sales',
      title: 'Synthetic queue gate',
    })
  )[0].id;
  const app = (path, method, body, key = randomUUID(), token = session.access_token) =>
    request(origin, '/api/v1' + path, token, method, body, {
      'X-Workspace-Id': workspace,
      'Idempotency-Key': key,
    });
  const issued = await app('/bot-keys', 'POST', {
    name: 'Queue gate',
    scopes: ['cases:write', 'jobs:create', 'jobs:read', 'signals:write'],
    expires_at: new Date(Date.now() + 3600000).toISOString(),
  });
  const batch = {
    items: [
      {
        connector_key: 'bot',
        external_namespace: 'queue-gate',
        external_id: 'one',
        item_type: 'record',
        text: 'Synthetic ingestion test; no customer data.',
        observed_at: new Date().toISOString(),
        declared_source: 'CI fixture',
      },
    ],
  };
  const importKey = randomUUID();
  const imported = await app('/signals/batch', 'POST', batch, importKey, issued.api_key);
  const replay = await app('/signals/batch', 'POST', batch, importKey, issued.api_key);
  assert.deepEqual(replay, imported);
  assert.equal(imported.processing.status, 'disabled');
  assert.equal((await db('/rest/v1/source_items?workspace_id=eq.' + workspace)).length, 1);
  const body = {
      type: 'crm.create_activity',
      schema_version: 1,
      input: {
        case_id: record,
        title: 'Exactly once queue fixture',
        due_at: new Date().toISOString(),
      },
    },
    key = randomUUID();
  const job = await app('/jobs', 'POST', body, key, issued.api_key);
  assert.equal((await app('/jobs', 'POST', body, key, issued.api_key)).job_id, job.job_id);
  let completed;
  for (let attempt = 0; attempt < 40; attempt++) {
    completed = await app('/jobs/' + job.job_id, 'GET', undefined, randomUUID(), issued.api_key);
    if (completed.status === 'succeeded') break;
    assert.ok(
      ['queued', 'running', 'retry_scheduled'].includes(completed.status),
      'Unexpected queue outcome: ' + completed.status,
    );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.equal(completed.status, 'succeeded', 'Actual Cloudflare Queue consumption');
  assert.equal((await db('/rest/v1/activities?workspace_id=eq.' + workspace)).length, 1);
  assert.equal((await db('/rest/v1/job_steps?job_id=eq.' + job.job_id))[0].status, 'succeeded');
  await app('/bot-keys/' + issued.id + '/revoke', 'POST', {});
  const denied = await fetch(origin + '/api/v1/me', {
    headers: { Authorization: 'Bearer ' + issued.api_key },
  });
  assert.equal(denied.status, 401);
  passed = true;
  console.log(
    'PASS real queue execution, Muse REST ingestion, idempotent replay, one activity, revoked key (' +
      env +
      ')',
  );
} catch (error) {
  console.error('Queue gate failed: ' + error.message);
  throw error;
} finally {
  const cleanup = await Promise.allSettled([
    ...(!passed ? [rpc('activate', { enabled: false })] : []),
    ...(workspace
      ? [db('/rest/v1/workspaces?id=eq.' + workspace, 'PATCH', { status: 'suspended' })]
      : []),
    ...(user ? [db('/auth/v1/admin/users/' + user, 'PUT', { ban_duration: '876000h' })] : []),
  ]);
  const failures = cleanup.filter((result) => result.status === 'rejected');
  for (const failure of failures)
    console.error('Queue gate cleanup failed: ' + failure.reason.message);
  cleanupFailed = failures.length > 0;
}
if (cleanupFailed) throw new Error('Queue fixture cleanup failed');
