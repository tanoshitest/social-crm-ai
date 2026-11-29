import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
const target = process.argv[2];
if (!['production', 'staging'].includes(target)) throw new Error('Explicit environment required');
if (process.env.DEPLOY_ENV !== target || process.env.GITHUB_ACTIONS !== 'true')
  throw new Error('Deploy only through target GitHub Actions environment');
const resources = JSON.parse(await readFile('deploy/resources.json', 'utf8'))[target];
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
// Vite emits the artifact config; derive runtime config without changing the reviewed source.
const builtConfig = JSON.parse(
  await readFile('apps/web/dist/social_crm_ai_local/wrangler.json', 'utf8'),
);
builtConfig.name = resources.worker;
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
// Jobs Worker is deliberately excluded until P05 runtime/consumer gates are verified.
