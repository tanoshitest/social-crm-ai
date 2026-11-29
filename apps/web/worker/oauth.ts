import {
  OAuthAuthorizationServer,
  OAuthError,
  type AuthRequest,
} from '@cloudflare/workers-oauth-provider';
import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { AppError, digest } from '@crm/domain';
import { machineClient, TrustedMachineRepository } from '@crm/domain/trusted-machine-repository';
import { databaseError } from '@crm/domain/database';
import { JobsRepository, dispatchJobs } from '@crm/domain/jobs-repository';
import { mcpHandler } from './mcp';
import type { Env, Variables } from './env';
import type { Scope } from '@crm/contracts';

export const oauthScopes = [
  'cases:read',
  'cases:write',
  'signals:write',
  'content:draft',
  'jobs:create',
  'jobs:read',
] as const;
type C = Context<{ Bindings: Env; Variables: Variables }>;
type Grant = {
  id: string;
  user_id: string;
  workspace_id: string;
  bot_account_id: string;
  key_id: string;
  client_id: string;
  scopes: Scope[];
};
const providerContext = (c: C) =>
  c.executionCtx as Parameters<OAuthAuthorizationServer<Env>['fetch']>[2];
function environment(c: C) {
  if (
    !c.env.APP_ORIGIN ||
    !c.env.OAUTH_KV ||
    !c.env.SUPABASE_SERVICE_ROLE_KEY ||
    !c.env.SUPABASE_URL
  )
    throw new AppError(503, 'setup_required', 'Chưa cấu hình OAuth.');
  if (new URL(c.req.url).origin !== c.env.APP_ORIGIN)
    throw new AppError(403, 'origin_denied', 'Dùng domain chính của ứng dụng.');
  return c.env as Required<Env>;
}
export function authorizationServer(origin: string) {
  return new OAuthAuthorizationServer<Env>({
    issuer: origin,
    authorizeEndpoint: '/oauth/authorize',
    tokenEndpoint: '/oauth/token',
    clientRegistrationEndpoint: '/oauth/register',
    resources: [origin + '/mcp'],
    scopesSupported: [...oauthScopes],
    accessTokenTTL: 3600,
    refreshTokenTTL: 7 * 86400,
    clientRegistrationTTL: 30 * 86400,
    clientIdMetadataDocumentEnabled: false,
    tokenExchangeCallback: async ({ env, props, clientId, userId, resource }) => {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !props?.grant_id)
        throw new OAuthError('invalid_grant', { description: 'Grant unavailable' });
      const { error } = await machineClient(env as Required<Env>).rpc('trusted_oauth', {
        p_action: 'access',
        p_id: props.grant_id,
        p_payload: { resource, client_id: clientId, user_id: userId },
      });
      if (error) throw new OAuthError('invalid_grant', { description: 'Grant unavailable' });
    },
  });
}
async function trusted(c: C, action: string, id: string, payload: unknown = {}) {
  const { data, error } = await machineClient(environment(c)).rpc('trusted_oauth', {
    p_action: action,
    p_id: id,
    p_payload: payload,
  });
  databaseError(error);
  return data;
}
function human(c: C) {
  if (c.get('context')?.actorType !== 'user')
    throw new AppError(403, 'permission_denied', 'Cần đăng nhập người dùng.');
  return c.get('db');
}
export function mountOAuthPublic(app: Hono<{ Bindings: Env; Variables: Variables }>) {
  app.get('/oauth/authorize', async (c) => {
    const env = environment(c),
      provider = authorizationServer(env.APP_ORIGIN),
      api = provider.getOAuthApi(env);
    const request = await api.parseAuthRequest(c.req.raw);
    if (
      request.resource !== env.APP_ORIGIN + '/mcp' ||
      !request.codeChallenge ||
      request.codeChallengeMethod !== 'S256' ||
      request.scope.length === 0 ||
      request.scope.some((s) => !oauthScopes.includes(s as (typeof oauthScopes)[number]))
    )
      throw new AppError(
        422,
        'invalid_authorization',
        'Cần resource MCP chính xác, PKCE S256 và scopes được hỗ trợ.',
      );
    const client = await api.lookupClient(request.clientId);
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('');
    await trusted(c, 'request.create', await digest(nonce), {
      request,
      client_name: client?.clientName ?? request.clientId,
      ip_digest: await digest(c.req.header('CF-Connecting-IP') ?? 'local'),
    });
    c.header('Cache-Control', 'private, no-store');
    c.header('Referrer-Policy', 'no-referrer');
    return c.redirect('/oauth/consent?request=' + nonce, 302);
  });
  app.all('/oauth/token', (c) =>
    authorizationServer(environment(c).APP_ORIGIN).fetch(c.req.raw, c.env, providerContext(c)),
  );
  app.all('/oauth/register', (c) =>
    authorizationServer(environment(c).APP_ORIGIN).fetch(c.req.raw, c.env, providerContext(c)),
  );
  app.get('/.well-known/oauth-authorization-server', (c) =>
    authorizationServer(environment(c).APP_ORIGIN).fetch(c.req.raw, c.env, providerContext(c)),
  );
  for (const path of [
    '/.well-known/oauth-protected-resource',
    '/.well-known/oauth-protected-resource/mcp',
  ])
    app.get(path, (c) => {
      const env = environment(c);
      return c.json({
        resource: env.APP_ORIGIN + '/mcp',
        authorization_servers: [env.APP_ORIGIN],
        scopes_supported: oauthScopes,
      });
    });
  app.all('/mcp', async (c) => {
    const env = environment(c),
      resource = env.APP_ORIGIN + '/mcp';
    const token = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1];
    const auth = token
      ? await authorizationServer(env.APP_ORIGIN).validateToken<{ grant_id: string }>(
          resource,
          token,
          env,
        )
      : null;
    if (!auth || auth.audience !== resource || !auth.props.grant_id) {
      c.header(
        'WWW-Authenticate',
        `Bearer resource_metadata="${env.APP_ORIGIN}/.well-known/oauth-protected-resource/mcp"`,
      );
      throw new AppError(401, 'unauthorized', 'Cần OAuth token dành cho MCP.');
    }
    const g: Grant = await trusted(c, 'access', z.uuid().parse(auth.props.grant_id), {
      resource,
      client_id: auth.clientId,
      user_id: auth.userId,
    });
    const repo = new TrustedMachineRepository(machineClient(env), {
      workspaceId: g.workspace_id,
      actorId: g.bot_account_id,
      actorType: 'bot',
      keyId: g.key_id,
      effectiveScopes: g.scopes.filter((s) => auth.scope.includes(s)),
      requestId: c.get('requestId'),
    });
    const handler = mcpHandler(repo, () => {
      if (env.JOB_QUEUE)
        c.executionCtx.waitUntil(
          dispatchJobs(new JobsRepository(env), env.JOB_QUEUE).catch(() => {}),
        );
    });
    return handler.fetch(c.req.raw);
  });
}
export function mountOAuthAuthenticated(app: Hono<{ Bindings: Env; Variables: Variables }>) {
  app.get('/api/v1/oauth/requests/:nonce', async (c) => {
    human(c);
    const nonce = z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(c.req.param('nonce'));
    return c.json(await trusted(c, 'request.read', await digest(nonce)));
  });
  app.post('/api/v1/oauth/consent', async (c) => {
    const db = human(c),
      env = environment(c);
    if (c.req.header('Origin') !== env.APP_ORIGIN)
      throw new AppError(403, 'origin_denied', 'Consent cần cùng origin.');
    const body = z
      .object({
        nonce: z.string().regex(/^[a-f0-9]{64}$/),
        approve: z.boolean(),
        scopes: z.array(z.enum(oauthScopes)).max(6),
      })
      .strict()
      .parse(await c.req.json());
    const { data, error } = await db.rpc('oauth_consent', {
      p_digest: await digest(body.nonce),
      p_workspace: c.get('context').workspaceId,
      p_scopes: body.scopes,
      p_approve: body.approve,
    });
    databaseError(error);
    if (data.denied) return c.json({ denied: true });
    const g = data.grant as Grant,
      request = data.request as AuthRequest;
    const result = await authorizationServer(env.APP_ORIGIN)
      .getOAuthApi(env)
      .completeAuthorization({
        request,
        userId: g.user_id,
        scope: g.scopes,
        metadata: { local_grant_id: g.id, workspace_id: g.workspace_id },
        props: { grant_id: g.id },
        revokeExistingGrants: false,
      });
    await trusted(c, 'activate', g.id);
    return c.json({ redirect: result.redirectTo });
  });
  app.get('/api/v1/oauth/grants', async (c) => {
    const { data, error } = await human(c)
      .from('oauth_grants')
      .select('id,client_id,client_name,scopes,status,expires_at,last_used_at,created_at')
      .eq('workspace_id', c.get('context').workspaceId)
      .order('created_at', { ascending: false })
      .limit(100);
    databaseError(error);
    return c.json({ data: data ?? [] });
  });
  app.post('/api/v1/oauth/grants/:id/revoke', async (c) => {
    const db = human(c),
      id = z.uuid().parse(c.req.param('id'));
    const { error } = await db.rpc('oauth_revoke', { p_id: id });
    databaseError(error);
    // Postgres revocation is authoritative and blocks tools immediately, including already issued tokens.
    return c.json({ revoked: true });
  });
}
