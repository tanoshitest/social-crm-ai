import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], testTimeout: 15000 },
  resolve: {
    alias: {
      '@crm/contracts': new URL(
        './packages/contracts/src/index.ts',
        import.meta.url,
      ).pathname.replace(/^\/(\w:)/, '$1'),
      '@crm/domain/database': new URL(
        './packages/domain/src/database.ts',
        import.meta.url,
      ).pathname.replace(/^\/(\w:)/, '$1'),
      '@crm/domain/jobs-repository': new URL(
        './packages/domain/src/jobs-repository.ts',
        import.meta.url,
      ).pathname.replace(/^\/(\w:)/, '$1'),
      '@crm/domain/vault': new URL(
        './packages/domain/src/vault.ts',
        import.meta.url,
      ).pathname.replace(/^\/(\w:)/, '$1'),
      '@crm/domain/trusted-machine-repository': new URL(
        './packages/domain/src/trusted-machine-repository.ts',
        import.meta.url,
      ).pathname.replace(/^\/(\w:)/, '$1'),
      '@crm/domain': new URL('./packages/domain/src/index.ts', import.meta.url).pathname.replace(
        /^\/(\w:)/,
        '$1',
      ),
    },
  },
});
