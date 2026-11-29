import { describe, it, expect } from 'vitest';
import { app } from '../apps/web/worker/index';
const env = {
  APP_ENV: 'test',
  RELEASE_SHA: 'fixture-sha',
  ASSETS: { fetch: async () => new Response('<html>SPA</html>') },
};
describe('HTTP routing and setup gates', () => {
  it('returns SHA and no secret configuration', async () => {
    const response = await app.request('/api/health', {}, env);
    expect(response.status).toBe(200);
    const json = (await response.json()) as { sha: string; release_ready: boolean };
    expect(json.sha).toBe('fixture-sha');
    expect(json.release_ready).toBe(false);
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it('fails closed when auth is not configured', async () => {
    const response = await app.request('/api/v1/cases', {}, env);
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'setup_required',
    );
  });
  it('never falls back API routes to SPA HTML', async () => {
    const response = await app.request('/api/missing', {}, env);
    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toContain('json');
  });
  it('rejects foreign origins', async () => {
    const response = await app.request(
      '/api/health',
      { headers: { Origin: 'https://evil.invalid' } },
      env,
    );
    expect(response.status).toBe(403);
  });
  it('does not claim unverified MCP connectivity', async () => {
    const response = await app.request('/mcp', { method: 'POST' }, env);
    expect(response.status).toBe(503);
  });
});
