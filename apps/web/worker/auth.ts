import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createMiddleware } from 'hono/factory';
import type { Env, Variables } from './env';
import { AppError } from '@crm/domain';
import { scopes, type Role, type Scope } from '@crm/contracts';
import { userDatabase, databaseError } from '@crm/domain/database';
import { TrustedMachineRepository } from '@crm/domain/trusted-machine-repository';
const jwks = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export const authenticate = createMiddleware<{ Bindings: Env; Variables: Variables }>(
  async (c, next) => {
    const url = c.env.SUPABASE_URL,
      key = c.env.SUPABASE_ANON_KEY;
    if (!url || !key)
      throw new AppError(503, 'setup_required', 'Môi trường chưa cấu hình Supabase.');
  const token = /^Bearer (\S+)$/.exec(c.req.header('Authorization') ?? '')?.[1];
    if (!token) throw new AppError(401, 'unauthorized', 'Vui lòng đăng nhập.');
    if (token.startsWith('crm_')) {
      if (!c.env.SUPABASE_SERVICE_ROLE_KEY)
        throw new AppError(503, 'setup_required', 'Chưa cấu hình xác thực BOT.');
      const repo = await TrustedMachineRepository.authenticate(
        { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: c.env.SUPABASE_SERVICE_ROLE_KEY },
        token,
        c.get('requestId'),
      );
      c.set('context', repo.context);
      c.set('machine', repo);
      await next();
      return;
    }
    let userId: string, aal: string;
    try {
      const issuer = url.replace(/\/$/, '') + '/auth/v1';
      let remote = jwks.get(issuer);
      if (!remote) {
        remote = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'));
        jwks.set(issuer, remote);
      }
      const { payload } = await jwtVerify(token, remote, {
        issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256'],
      });
      if (!payload.sub || payload.role !== 'authenticated') throw new Error();
      userId = payload.sub;
      aal = String(payload.aal ?? 'aal1');
    } catch {
      throw new AppError(401, 'unauthorized', 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
    }
    c.set('jwt', token);
    c.set('userId', userId);
    c.set('aal', aal);
    const db = userDatabase({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key }, token);
    c.set('db', db);
    // /workspaces and /admin are membership-independent, but still require a verified JWT.
    if (c.req.path === '/api/v1/workspaces' || c.req.path.startsWith('/api/admin/')) {
      await next();
      return;
    }
    const workspace = c.req.header('X-Workspace-Id');
    if (!workspace || !/^[0-9a-f-]{36}$/i.test(workspace))
      throw new AppError(422, 'workspace_required', 'Vui lòng chọn workspace.');
    const { data, error } = await db
      .from('memberships')
      .select('role,status,workspaces!inner(status)')
      .eq('workspace_id', workspace)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    databaseError(error);
    if (!data)
      throw new AppError(403, 'permission_denied', 'Bạn không thuộc workspace đang hoạt động.');
    const role = data.role as Role;
    const blocked: Scope[] =
      role === 'operator' ? ['content:approve', 'contacts:export', 'settings:write'] : [];
    const effectiveScopes: Scope[] =
      role === 'viewer'
        ? ['cases:read', 'content:read', 'jobs:read']
        : scopes.filter((s) => !blocked.includes(s));
    c.set('context', {
      workspaceId: workspace,
      actorId: userId,
      actorType: 'user',
      role,
      effectiveScopes,
      requestId: c.get('requestId'),
    });
    await next();
  },
);
