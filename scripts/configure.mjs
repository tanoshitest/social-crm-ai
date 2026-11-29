import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const path = process.argv[2];
if (!path) {
  console.log(
    'Usage: pnpm setup:configure install/customer.json\nCopy install/customer.example.json, replace all placeholders. No secrets belong in this file.',
  );
  process.exit(0);
}
const input = JSON.parse(await readFile(path, 'utf8'));
function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}
requireValue(
  /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(input.repository),
  'repository must be owner/name',
);
requireValue(
  /^[a-f0-9]{32}$/.test(input.cloudflare_account_id),
  'Cloudflare account ID must be 32 hex characters',
);
requireValue(
  /^[a-z0-9][a-z0-9-]{1,50}$/.test(input.app_prefix),
  'app_prefix must contain lowercase letters, digits and hyphens',
);
requireValue(
  /^[a-z0-9][a-z0-9-]{1,60}$/.test(input.workers_subdomain),
  'workers_subdomain is invalid',
);
requireValue(
  input.staging?.supabase_ref !== input.production?.supabase_ref,
  'Staging and production must use different Supabase projects',
);
const resources = {
  _installation: {
    repository: input.repository,
    cloudflare_account_id: input.cloudflare_account_id,
  },
};
for (const env of ['staging', 'production']) {
  const settings = input[env];
  requireValue(
    /^[a-z]{20}$/.test(settings?.supabase_ref),
    'Replace ' + env + ' supabase_ref with an actual 20 character project ref',
  );
  const origin = new URL(settings.origin);
  requireValue(
    origin.protocol === 'https:' &&
      !origin.username &&
      !origin.password &&
      origin.pathname === '/' &&
      !origin.search &&
      !origin.hash,
    env + ' origin must be an HTTPS origin',
  );
  const worker = input.app_prefix + (env === 'staging' ? '-staging' : '');
  resources[env] = {
    supabase_ref: settings.supabase_ref,
    worker,
    jobs_worker: input.app_prefix + '-jobs' + (env === 'staging' ? '-staging' : ''),
    queue: input.app_prefix + '-' + env,
    dlq: input.app_prefix + '-' + env + '-dlq',
    r2: input.app_prefix + '-' + env + '-media',
    origin: origin.origin,
    jobs_origin:
      'https://' +
      input.app_prefix +
      '-jobs' +
      (env === 'staging' ? '-staging' : '') +
      '.' +
      input.workers_subdomain +
      '.workers.dev',
    workflow: input.app_prefix + '-' + env + '-marketing',
    oauth_kv_title: input.app_prefix + '-' + env + '-oauth',
  };
}
requireValue(
  resources.staging.origin !== resources.production.origin,
  'Staging and production origins must differ',
);
await writeFile(resolve('deploy/resources.json'), JSON.stringify(resources, null, 2) + '\n');
console.log(
  'Configured deploy/resources.json for ' +
    input.repository +
    '. Commit this non-secret file in your fork. Original installations are not used by the new mapping.',
);
