// Muse can run this in its VM. Credentials must come from its secure credential store.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
if (!process.argv[2] || process.argv[2] === '--help') {
  console.log(
    'Usage: CRM_API_KEY=<secure credential> node examples/muse-bridge.mjs sources.json\nOptional: CRM_BASE_URL=https://social-crm-ai.tanomorivietnam.workers.dev',
  );
  process.exit(0);
}
const base = new URL(
  process.env.CRM_BASE_URL ?? 'https://social-crm-ai.tanomorivietnam.workers.dev',
);
if (base.protocol !== 'https:' || base.username || base.password || base.pathname !== '/')
  throw new Error('CRM_BASE_URL must be an HTTPS origin');
if (!process.env.CRM_API_KEY?.startsWith('crm_'))
  throw new Error('CRM_API_KEY must come from the secure credential store');
const input = JSON.parse(await readFile(process.argv[2], 'utf8'));
const items = Array.isArray(input) ? input : input.items;
if (!Array.isArray(items) || !items.length)
  throw new Error('Expected source items JSON array or {items: [...]}');
async function request(path, method = 'GET', body, key) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(new URL(path, base), {
        method,
        headers: {
          Authorization: 'Bearer ' + process.env.CRM_API_KEY,
          'Content-Type': 'application/json',
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
      const data = await response.json();
      if (response.ok) return data;
      const error = new Error(
        'CRM HTTP ' + response.status + ': ' + (data.error?.code ?? 'request_failed'),
      );
      if (response.status !== 429 && response.status < 500)
        throw Object.assign(error, { permanent: true });
      lastError = error;
    } catch (error) {
      if (error.permanent) throw error;
      lastError = new Error(
        'CRM request unavailable; retry with the same source file and batch key.',
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
  }
  throw lastError;
}
const identity = await request('/api/v1/me');
console.log('Authenticated workspace ' + identity.workspaceId);
for (let offset = 0; offset < items.length; offset += 10) {
  const batch = { items: items.slice(offset, offset + 10) };
  const key = 'muse:' + createHash('sha256').update(JSON.stringify(batch)).digest('hex');
  const result = await request('/api/v1/signals/batch', 'POST', batch, key);
  console.log(
    'Batch saved: ' +
      batch.items.length +
      '; processing=' +
      (result.processing?.status ?? 'disabled'),
  );
  if (result.processing?.error_code)
    console.log('Processing blocked: ' + result.processing.error_code + '; source data retained.');
  for (const queued of result.processing?.jobs ?? []) {
    console.log('Job ' + queued.job_id);
    for (let attempt = 0; attempt < 30; attempt++) {
      const job = await request('/api/v1/jobs/' + encodeURIComponent(queued.job_id));
      if (job.status === 'succeeded') {
        console.log('Analysis available: ' + job.result?.analysis_id + '; review in CRM Sources.');
        break;
      }
      if (!['queued', 'running', 'retry_scheduled'].includes(job.status)) {
        console.log(
          'Job status=' +
            job.status +
            '; code=' +
            (job.error_code ?? 'none') +
            '. Do not automatically resubmit paid analysis.',
        );
        break;
      }
      if (attempt === 29)
        console.log('Still processing; poll GET /api/v1/jobs/' + queued.job_id + '.');
      else await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}
