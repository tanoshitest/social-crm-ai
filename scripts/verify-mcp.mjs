// Real SDK + deployed OAuth/KV/domain verification, synthetic workspace only.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
export async function verifyMcp({ origin, session, workspace, db }) {
  async function json(path, options = {}) {
    const response = await fetch(origin + path, { ...options, signal: AbortSignal.timeout(20000) });
    assert.ok(response.ok, 'MCP gate HTTP ' + response.status + ' at ' + path.split('?')[0]);
    return response.json();
  }
  const metadata = await json('/.well-known/oauth-authorization-server');
  assert.equal(metadata.issuer, origin);
  assert.equal((await json('/.well-known/oauth-protected-resource/mcp')).resource, origin + '/mcp');
  const registered = await json('/oauth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'CI synthetic SDK gate',
      redirect_uris: ['https://fixture.example.test/callback'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }),
  });
  const verifier = randomBytes(48).toString('base64url');
  const params = new URLSearchParams({
    client_id: registered.client_id,
    redirect_uri: registered.redirect_uris[0],
    response_type: 'code',
    resource: origin + '/mcp',
    scope: 'cases:read content:draft',
    state: randomUUID(),
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  const auth = await fetch(origin + '/oauth/authorize?' + params, { redirect: 'manual' });
  assert.equal(auth.status, 302, 'OAuth authorization starts local consent');
  const consentUrl = new URL(auth.headers.get('location'), origin);
  assert.equal(consentUrl.origin, origin);
  const nonce = consentUrl.searchParams.get('request');
  const userHeaders = {
    Authorization: 'Bearer ' + session.access_token,
    'X-Workspace-Id': workspace,
    Origin: origin,
    'Content-Type': 'application/json',
  };
  const request = await json('/api/v1/oauth/requests/' + nonce, { headers: userHeaders });
  assert.equal(request.resource, origin + '/mcp');
  const approval = await json('/api/v1/oauth/consent', {
    method: 'POST',
    headers: userHeaders,
    body: JSON.stringify({ nonce, approve: true, scopes: ['cases:read', 'content:draft'] }),
  });
  const code = new URL(approval.redirect).searchParams.get('code');
  const token = await json('/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: registered.client_id,
      redirect_uri: registered.redirect_uris[0],
      code,
      code_verifier: verifier,
      resource: origin + '/mcp',
    }),
  });
  assert.ok(token.access_token, 'OAuth access token issued');
  const client = new Client({ name: 'crm-live-gate', version: '1.0.0' });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + token.access_token } },
      }),
    );
    assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
      'create_content_draft',
      'search_cases',
    ]);
    const found = await client.callTool({
      name: 'search_cases',
      arguments: { query: 'Synthetic' },
    });
    assert.notEqual(found.isError, true);
    const key = randomUUID(),
      args = {
        input: {
          title: 'MCP synthetic draft',
          body: 'Synthetic SDK fixture; no provider call.',
          source_ids: [],
        },
        idempotency_key: key,
      };
    const saved = await client.callTool({ name: 'create_content_draft', arguments: args });
    assert.notEqual(saved.isError, true);
    const replay = await client.callTool({ name: 'create_content_draft', arguments: args });
    assert.deepEqual(replay.content, saved.content, 'MCP domain idempotent replay');
    assert.equal((await db('/rest/v1/content_items?workspace_id=eq.' + workspace)).length, 1);
    const grants = await json('/api/v1/oauth/grants', { headers: userHeaders });
    assert.equal(grants.data.length, 1);
    await json('/api/v1/oauth/grants/' + grants.data[0].id + '/revoke', {
      method: 'POST',
      headers: userHeaders,
      body: '{}',
    });
    const denied = await fetch(origin + '/mcp', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + token.access_token,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(denied.status, 401, 'Revoked consent blocks an issued MCP token immediately');
    const refresh = await fetch(origin + '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: registered.client_id,
        refresh_token: token.refresh_token,
        resource: origin + '/mcp',
      }),
    });
    assert.equal(refresh.status, 400, 'Revoked consent blocks token refresh');
  } finally {
    await client.close();
  }
  console.log('PASS real MCP SDK connect/read/write/replay/revoke and OAuth refresh denial');
}
