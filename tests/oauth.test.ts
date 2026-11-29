import { describe, it, expect, vi } from 'vitest';
import { OAuthAuthorizationServer } from '../apps/web/node_modules/@cloudflare/workers-oauth-provider';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { mcpHandler } from '../apps/web/worker/mcp';
import type { TrustedMachineRepository } from '../packages/domain/src/trusted-machine-repository';
import { AppError } from '../packages/domain/src/index';

// KV storage emulator, not a replacement for live Cloudflare deployment evidence.
class MemoryKV {
  rows = new Map<string, { value: string; metadata?: unknown; expiry?: number }>();
  async get(key: string, options?: string | { type?: string }) {
    const row = this.rows.get(key);
    if (!row || (row.expiry && row.expiry < Date.now() / 1000)) return null;
    return (typeof options === 'string' ? options : options?.type) === 'json'
      ? JSON.parse(row.value)
      : row.value;
  }
  async put(
    key: string,
    value: string,
    options?: { metadata?: unknown; expirationTtl?: number; expiration?: number },
  ) {
    this.rows.set(key, {
      value,
      metadata: options?.metadata,
      expiry:
        options?.expiration ??
        (options?.expirationTtl ? Date.now() / 1000 + options.expirationTtl : undefined),
    });
  }
  async delete(key: string) {
    this.rows.delete(key);
  }
  async list(options: { prefix?: string } = {}) {
    return {
      keys: [...this.rows]
        .filter(([key]) => key.startsWith(options.prefix ?? ''))
        .map(([name, row]) => ({ name, metadata: row.metadata })),
      list_complete: true,
      cacheStatus: null,
    };
  }
}
describe('OAuth library and MCP transport (emulated storage, real SDK)', () => {
  it('exchanges PKCE, binds audience, refreshes, revokes and rejects an expired access token', async () => {
    const env = { OAUTH_KV: new MemoryKV() },
      origin = 'https://crm.example.test',
      resource = origin + '/mcp';
    const server = new OAuthAuthorizationServer<typeof env>({
      issuer: origin,
      resources: [resource, origin + '/other'],
      authorizeEndpoint: '/oauth/authorize',
      tokenEndpoint: '/oauth/token',
      scopesSupported: ['cases:read'],
      accessTokenTTL: 3600,
      refreshTokenTTL: 604800,
    });
    const helper = server.getOAuthApi(env);
    const client = await helper.createClient({
      clientName: 'SDK fixture',
      redirectUris: ['https://client.example.test/callback'],
      tokenEndpointAuthMethod: 'none',
      grantTypes: ['authorization_code', 'refresh_token'],
      responseTypes: ['code'],
    });
    const verifier = 'v'.repeat(64),
      challenge = Buffer.from(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)),
      ).toString('base64url');
    const params = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: client.redirectUris[0],
      response_type: 'code',
      scope: 'cases:read',
      state: 'fixture-state',
      resource,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    });
    const request = await helper.parseAuthRequest(
      new Request(origin + '/oauth/authorize?' + params),
    );
    const completed = await helper.completeAuthorization({
      request,
      userId: 'fixture-user',
      metadata: {},
      scope: ['cases:read'],
      props: { grant_id: 'fixture' },
    });
    const code = new URL(completed.redirectTo).searchParams.get('code')!;
    expect(new URL(completed.redirectTo).searchParams.get('state')).toBe('fixture-state');
    const ctx = { waitUntil: () => {} } as unknown as ExecutionContext;
    const exchange = (body: Record<string, string>) =>
      server.fetch(
        new Request(origin + '/oauth/token', { method: 'POST', body: new URLSearchParams(body) }),
        env,
        ctx,
      );
    const body = {
      grant_type: 'authorization_code',
      client_id: client.clientId,
      redirect_uri: client.redirectUris[0],
      code,
      resource,
      code_verifier: verifier,
    };
    const issued = await exchange(body);
    expect(issued.status).toBe(200);
    const token = (await issued.json()) as { access_token: string; refresh_token: string };
    expect((await server.validateToken(resource, token.access_token, env))?.scope).toEqual([
      'cases:read',
    ]);
    expect(await server.validateToken(origin + '/other', token.access_token, env)).toBeNull();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date(Date.now() + 2 * 3600000));
      expect(await server.validateToken(resource, token.access_token, env)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
    const refreshed = await exchange({
      grant_type: 'refresh_token',
      refresh_token: token.refresh_token,
      client_id: client.clientId,
      resource,
    });
    expect(refreshed.status).toBe(200);
    const next = (await refreshed.json()) as { access_token: string };
    const grants = await helper.listUserGrants('fixture-user');
    await helper.revokeGrant(grants.items[0].id, 'fixture-user');
    expect(await server.validateToken(resource, next.access_token, env)).toBeNull();
    expect((await exchange(body)).status).toBe(400); // code is never reusable
    expect(
      (
        await exchange({
          grant_type: 'refresh_token',
          refresh_token: token.refresh_token,
          client_id: client.clientId,
          resource,
        })
      ).status,
    ).toBe(400);
  });
  it('uses the real MCP client, advertises only scoped tools and delegates writes to the existing domain', async () => {
    let revoked = false;
    const mutate = vi.fn(async (action: string) => {
      if (revoked) throw new AppError(401, 'unauthorized', 'Revoked');
      return { action, id: 'fixture' };
    });
    const repo = {
      context: {
        workspaceId: 'fixture',
        actorId: 'bot',
        actorType: 'bot',
        effectiveScopes: ['content:draft'],
        requestId: 'fixture',
      },
      mutate,
    } as unknown as TrustedMachineRepository;
    const handler = mcpHandler(repo, () => {}),
      client = new Client({ name: 'crm-sdk-fixture', version: '1.0.0' });
    const fetcher: typeof fetch = async (input, init) => handler.fetch(new Request(input, init));
    const transport = new StreamableHTTPClientTransport(new URL('https://crm.example.test/mcp'), {
      fetch: fetcher,
    });
    await client.connect(transport);
    expect((await client.listTools()).tools.map((t) => t.name)).toEqual(['create_content_draft']);
    const args = {
      input: { title: 'Fixture', body: 'Fixture body', source_ids: [] },
      idempotency_key: 'fixture-key-123',
    };
    expect(
      (await client.callTool({ name: 'create_content_draft', arguments: args })).isError,
    ).not.toBe(true);
    expect(mutate).toHaveBeenCalledWith(
      'draft.create',
      expect.objectContaining({ title: 'Fixture', checksum: expect.any(String) }),
      'fixture-key-123',
    );
    revoked = true;
    expect((await client.callTool({ name: 'create_content_draft', arguments: args })).isError).toBe(
      true,
    );
    await client.close();
    await handler.close();
  });
});
