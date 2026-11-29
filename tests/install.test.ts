import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { execFileSync } from 'node:child_process';
const script = resolve('scripts/configure.mjs');
describe('Customer installation deployment isolation', () => {
  it('writes only the customer mapping and refuses identical staging/production projects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'crm-install-fixture-'));
    // Recursive cleanup is restricted to this freshly allocated test directory.
    if (!resolve(root).startsWith(resolve(tmpdir()) + sep + 'crm-install-fixture-'))
      throw Error('Unexpected fixture location');
    try {
      await mkdir(join(root, 'deploy'));
      const input = {
        repository: 'fixture/customer',
        cloudflare_account_id: '0'.repeat(32),
        workers_subdomain: 'fixture',
        app_prefix: 'fixture-crm',
        staging: {
          supabase_ref: 'a'.repeat(20),
          origin: 'https://fixture-crm-staging.fixture.workers.dev',
        },
        production: {
          supabase_ref: 'b'.repeat(20),
          origin: 'https://fixture-crm.fixture.workers.dev',
        },
      };
      const file = join(root, 'customer.json');
      await writeFile(file, JSON.stringify(input));
      execFileSync(process.execPath, [script, file], { cwd: root, stdio: 'pipe' });
      const result = JSON.parse(await readFile(join(root, 'deploy/resources.json'), 'utf8'));
      expect(result._installation.repository).toBe('fixture/customer');
      expect(result.production.worker).toBe('fixture-crm');
      expect(result.production.jobs_origin).toBe('https://fixture-crm-jobs.fixture.workers.dev');
      expect(result.staging.supabase_ref).not.toBe(result.production.supabase_ref);
      const original = await readFile(join(root, 'deploy/resources.json'), 'utf8');
      input.production.supabase_ref = input.staging.supabase_ref;
      await writeFile(file, JSON.stringify(input));
      expect(() =>
        execFileSync(process.execPath, [script, file], { cwd: root, stdio: 'pipe' }),
      ).toThrow();
      expect(await readFile(join(root, 'deploy/resources.json'), 'utf8')).toBe(original);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
