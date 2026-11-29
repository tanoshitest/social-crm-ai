import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
const ref = process.env.DB_TYPES_PROJECT;
if (!ref || !(/^[a-z]{20}$/.test(ref) || ref === 'local'))
  throw new Error('Set DB_TYPES_PROJECT to an explicit project ref or local');
const args = [
  '--yes',
  'supabase@3.4.0',
  'gen',
  'types',
  '--lang=typescript',
  '--schema=public',
  ...(ref === 'local' ? [] : ['--remote=' + ref]),
];
const result = await new Promise((yes, no) => {
  const child = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
    shell: process.platform === 'win32',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let output = '';
  child.stdout.on('data', (d) => (output += d));
  child.on('exit', (code) =>
    code === 0 ? yes(output) : no(new Error('Schema type generation failed')),
  );
});
if (!result.includes('export type Database'))
  throw new Error('No generated database types received');
await writeFile('packages/contracts/src/database.generated.ts', result);
console.log('Generated public schema types from explicitly selected database.');
