// CI gate: no email, external provider call or customer data. Synthetic fixtures only.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, createHmac } from 'node:crypto';
import resources from '../deploy/resources.json' with { type: 'json' };
import { verifyMcp } from './verify-mcp.mjs';
import { verifyPrivateMedia } from '../tests/live/media.mjs';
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
  // Exercise the new consumer path without AI, posting or customer records.
  const command = (body, key = randomUUID()) => app('/marketing/commands', 'POST', body, key);
  const schedule = await command({
    action: 'schedule.create',
    input: {
      name: 'Queue gate paused schedule',
      template: 'source_to_case',
      timezone: 'Asia/Ho_Chi_Minh',
      interval_minutes: 1440,
      enabled: false,
      config: { pipeline_id: pipeline, stage_id: stage, keyword: 'Synthetic', max_items: 5 },
    },
  });
  const manualKey = randomUUID(),
    runBody = { action: 'schedule.run', id: schedule.id };
  const marketing = await command(runBody, manualKey);
  assert.equal((await command(runBody, manualKey)).job_id, marketing.job_id);
  let marketingJob;
  for (let attempt = 0; attempt < 40; attempt++) {
    marketingJob = (await db('/rest/v1/jobs?id=eq.' + marketing.job_id))[0];
    if (marketingJob.status === 'succeeded') break;
    assert.ok(
      ['queued', 'running', 'retry_scheduled'].includes(marketingJob.status),
      'Unexpected marketing outcome: ' + marketingJob.status + ':' + marketingJob.error_code,
    );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.equal(marketingJob.status, 'succeeded', 'Actual marketing consumer and paused run-now');
  assert.equal((await db('/rest/v1/crm_cases?workspace_id=eq.' + workspace)).length, 2);
  assert.equal((await command(runBody, manualKey)).job_id, marketing.job_id);
  assert.equal((await db('/rest/v1/crm_cases?workspace_id=eq.' + workspace)).length, 2);
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1sAAAAASUVORK5CYII=',
    'base64',
  );
  const form = new FormData();
  form.set('file', new Blob([image], { type: 'image/png' }), 'synthetic.png');
  const upload = await fetch(origin + '/api/v1/marketing/assets', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'X-Workspace-Id': workspace },
    body: form,
  });
  assert.equal(upload.status, 201, 'Private R2 upload');
  const asset = await upload.json();
  const assetUrl = origin + '/api/v1/marketing/assets/' + asset.id;
  assert.equal((await fetch(assetUrl)).status, 401, 'Private R2 rejects anonymous access');
  const download = await fetch(assetUrl, {
    headers: { Authorization: 'Bearer ' + session.access_token, 'X-Workspace-Id': workspace },
  });
  assert.equal(download.status, 200);
  assert.match(download.headers.get('cache-control'), /no-store/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), image);
  if (env === 'staging') await verifyPrivateMedia(origin, session, workspace);
  // A due schedule must be picked up by Cloudflare Cron with no browser or run-now call.
  await db('/rest/v1/marketing_schedules?id=eq.' + schedule.id, 'PATCH', {
    enabled: true,
    next_run_at: new Date(Date.now() - 60000).toISOString(),
  });
  let cronJob;
  for (let attempt = 0; attempt < 65; attempt++) {
    const runs = await db(
      '/rest/v1/jobs?workspace_id=eq.' +
        workspace +
        '&type=eq.marketing.automation&order=created_at.desc',
    );
    cronJob = runs.find(
      (row) => row.id !== marketing.job_id && row.input.schedule_id === schedule.id,
    );
    if (cronJob?.status === 'succeeded') break;
    if (cronJob)
      assert.ok(
        ['queued', 'running', 'retry_scheduled'].includes(cronJob.status),
        'Cron job unexpected state',
      );
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  assert.equal(cronJob?.status, 'succeeded', 'Real offline Cron schedule execution');
  await command({ action: 'schedule.pause', id: schedule.id });
  assert.equal(
    (await db('/rest/v1/crm_cases?workspace_id=eq.' + workspace)).length,
    2,
    'Cron does not convert the same source twice',
  );
  await verifyMcp({ origin, session, workspace, db });
  const hookSecret = randomBytes(32).toString('base64url');
  const hook = await app('/marketing/channels', 'POST', {
    kind: 'webhook',
    label: 'Synthetic signed hook',
    secret: hookSecret,
    config: {},
  });
  const raw = JSON.stringify({
    event_id: randomUUID(),
    items: [{ ...batch.items[0], external_namespace: 'signed-hook-gate', external_id: 'hook-one' }],
  });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', hookSecret)
    .update(timestamp + '.' + raw)
    .digest('hex');
  const sendHook = (sig = signature) =>
    fetch(origin + '/api/hooks/' + hook.id, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CRM-Timestamp': timestamp,
        'X-CRM-Signature': 'sha256=' + sig,
      },
      body: raw,
      signal: AbortSignal.timeout(20000),
    });
  assert.equal((await sendHook('0'.repeat(64))).status, 401, 'Signed webhook rejects forgery');
  assert.equal((await sendHook()).status, 201, 'Signed webhook imports authorized fixture');
  const duplicateHook = await sendHook();
  assert.equal(duplicateHook.status, 201);
  assert.equal((await duplicateHook.json()).duplicate, true);
  assert.equal((await db('/rest/v1/source_items?workspace_id=eq.' + workspace)).length, 2);
  await app('/marketing/channels/' + hook.id + '/disable', 'POST', {});
  assert.ok((await sendHook()).status >= 400, 'Disabled webhook rejects further input');
  await app('/bot-keys/' + issued.id + '/revoke', 'POST', {});
  const denied = await fetch(origin + '/api/v1/me', {
    headers: { Authorization: 'Bearer ' + issued.api_key },
  });
  assert.equal(denied.status, 401);
  passed = true;
  console.log(
    'PASS real queue execution, Muse REST, marketing run-now/replay, private R2, revoked key (' +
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
if (passed) {
  assert.match(process.env.RELEASE_SHA, /^[a-f0-9]{40}$/);
  assert.match(process.env.GITHUB_RUN_ID, /^[0-9]+$/);
  const response = await fetch(url + '/rest/v1/release_receipts?on_conflict=environment', {
    method: 'POST',
    headers: {
      apikey: service,
      Authorization: 'Bearer ' + service,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      environment: env,
      sha: process.env.RELEASE_SHA,
      run_id: process.env.GITHUB_RUN_ID,
      verified_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(20000),
  });
  assert.ok(response.ok, 'Record successful release receipt');
  console.log('Release attestation recorded after all gates and fixture cleanup passed');
}
