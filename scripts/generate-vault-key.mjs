import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
const path = process.argv[2];
if (!path || !/(?:^|[\\/])\.env\.[a-zA-Z0-9_.-]+$/.test(path))
  throw new Error(
    'Usage: pnpm setup:vault .env.vault-staging.local (a new, gitignored .env.* file)',
  );
await writeFile(
  path,
  'VAULT_ACTIVE_VERSION=v1\nVAULT_KEYS=' +
    JSON.stringify({ v1: randomBytes(32).toString('base64') }) +
    '\n',
  { flag: 'wx', mode: 0o600 },
);
console.log(
  'Generated a new vault key in ' +
    path +
    '. Values are not printed. Generate a different file for production; save both in your secret manager.',
);
