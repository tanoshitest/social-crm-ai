import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).trim().split(/\r?\n/);
for (const file of files) {
  if (/(^|\/)(?:\.dev.vars(?:$|\.)|\.env(?:$|\.))/.test(file) && !file.endsWith('.example'))
    throw Error('Tracked secret file: ' + file);
  if (!/\.(?:[cm]?js|tsx?|json|md|toml|ya?ml|example)$/.test(file)) continue;
  const content = await readFile(file, 'utf8');
  if (
    /(?:gh[pousr]_[a-zA-Z0-9]{30,}|sk-(?:proj-)?[a-zA-Z0-9_-]{40,}|-----BEGIN (?:RSA |EC )?PRIVATE KEY-----\s+[A-Za-z0-9+/]{40})/.test(
      content,
    )
  )
    throw Error(
      'Possible embedded secret in ' + file + '; replace it with a placeholder before handoff.',
    );
}
for (const file of [
  'docs/INSTALLATION.md',
  'docs/CUSTOMER_GUIDE.md',
  'docs/ACCEPTANCE.md',
  'install/customer.example.json',
])
  await readFile(file);
console.log('Handoff source paths, documentation and embedded secret scan: PASS');
