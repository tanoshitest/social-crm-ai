import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const run = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
if (run('status', '--porcelain'))
  throw new Error(
    'Commit reviewed source before packaging; the archive must match a clean commit.',
  );
const files = run('ls-files').split(/\r?\n/);
for (const file of files) {
  if (
    /(^|\/)(\.env(?:\.|$)|\.dev.vars|node_modules|\.git\/|test-results|playwright-report)/.test(
      file,
    ) &&
    !file.endsWith('.example')
  )
    throw new Error('Sensitive or generated path is tracked: ' + file);
  if (/\.(?:xml|pem|pfx|key)$/.test(file))
    throw new Error('Credential-like file must not ship: ' + file);
}
const sha = run('rev-parse', 'HEAD');
await mkdir('artifacts', { recursive: true });
const archive = 'artifacts/social-crm-ai-' + sha.slice(0, 12) + '.zip';
run('archive', '--format=zip', '--output=' + archive, 'HEAD');
const hash = createHash('sha256')
  .update(await readFile(archive))
  .digest('hex');
await writeFile(archive + '.sha256', hash + '  ' + archive.split('/').at(-1) + '\n');
await writeFile(
  'artifacts/HANDOFF.json',
  JSON.stringify(
    {
      commit: sha,
      archive: archive.split('/').at(-1),
      sha256: hash,
      source_files: files.length,
      install: 'docs/INSTALLATION.md',
      configuration: 'install/customer.example.json',
      verification: 'docs/ACCEPTANCE.md',
      external_credentials_included: false,
    },
    null,
    2,
  ) + '\n',
);
console.log(
  'Created ' +
    archive +
    ' and SHA-256 manifest. The archive contains tracked source only, without Git history, local secrets or customer data.',
);
