import { readdir, readFile } from 'node:fs/promises';
async function walk(dir) {
  return (
    await Promise.all(
      (await readdir(dir, { withFileTypes: true }))
        .filter((e) => !['node_modules', 'dist', '.wrangler'].includes(e.name))
        .map((e) => (e.isDirectory() ? walk(dir + '/' + e.name) : [dir + '/' + e.name])),
    )
  ).flat();
}
for (const file of [...(await walk('apps/web/src')), ...(await walk('packages/ui'))]) {
  if (!/\.[jt]sx?$/.test(file)) continue;
  const source = await readFile(file, 'utf8');
  if (
    /SUPABASE_SERVICE_ROLE_KEY|VAULT_KEYS|trusted-machine-repository|\/vault|worker\/|@crm\/ai|@crm\/domain/.test(
      source,
    )
  )
    throw new Error('Server boundary violation: ' + file);
}
console.log('Browser/server import boundary: PASS');
