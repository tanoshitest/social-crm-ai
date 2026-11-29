const required = [
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_ACCOUNT_ID',
  'DATABASE_URL',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'VAULT_KEYS',
  'VAULT_ACTIVE_VERSION',
  'APP_ORIGIN',
];
const missing = required.filter((name) => !process.env[name]);
if (missing.length) {
  console.error('Missing deployment configuration: ' + missing.join(', '));
  process.exit(1);
}
const expected = process.env.DEPLOY_ENV;
if (!['staging', 'production'].includes(expected))
  throw new Error('DEPLOY_ENV must explicitly select staging or production');
const resources = await import('../deploy/resources.json', { with: { type: 'json' } });
const target = resources.default[expected];
const installation = resources.default._installation;
if (
  !installation ||
  process.env.GITHUB_REPOSITORY !== installation.repository ||
  process.env.CLOUDFLARE_ACCOUNT_ID !== installation.cloudflare_account_id
)
  throw new Error(
    'Installation identity mismatch. In a customer fork run pnpm setup:configure before deploying; never reuse another installation mapping.',
  );
if (target.origin && new URL(process.env.APP_ORIGIN).origin !== target.origin)
  throw new Error('APP_ORIGIN does not match environment mapping');
if (new URL(process.env.SUPABASE_URL).hostname !== target.supabase_ref + '.supabase.co')
  throw new Error('Supabase project does not match target environment');
if (!process.env.DATABASE_URL.includes(target.supabase_ref))
  throw new Error('Database target does not match target environment');
if (!process.env.GITHUB_ACTIONS)
  throw new Error('Production/staging deployments must run through GitHub Actions (DEC-008)');
JSON.parse(process.env.VAULT_KEYS);
if (expected === 'production') {
  const origin = resources.default.staging.origin;
  const [version, receipt] = await Promise.all(
    ['/api/version', '/api/release'].map(async (path) => {
      const response = await fetch(origin + path, {
        signal: AbortSignal.timeout(20000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('Staging release attestation unavailable');
      return response.json();
    }),
  );
  if (
    !process.env.RELEASE_SHA ||
    version.sha !== process.env.RELEASE_SHA ||
    !receipt.verified ||
    receipt.environment !== 'staging' ||
    receipt.sha !== process.env.RELEASE_SHA
  )
    throw new Error(
      'Production requires the exact SHA with a successful staging release receipt before any migration/deployment',
    );
}
console.log('Deployment configuration present; environment resource mapping: PASS');
