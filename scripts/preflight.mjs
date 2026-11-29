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
if (new URL(process.env.SUPABASE_URL).hostname !== target.supabase_ref + '.supabase.co')
  throw new Error('Supabase project does not match target environment');
if (!process.env.DATABASE_URL.includes(target.supabase_ref))
  throw new Error('Database target does not match target environment');
if (!process.env.GITHUB_ACTIONS)
  throw new Error('Production/staging deployments must run through GitHub Actions (DEC-008)');
JSON.parse(process.env.VAULT_KEYS);
console.log('Deployment configuration present; environment resource mapping: PASS');
