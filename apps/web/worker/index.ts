import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import {
  AppError,
  requireScope,
  digest,
  validateCustomFields,
  cursorDecode,
  cursorEncode,
} from '@crm/domain';
import { databaseError, mutate } from '@crm/domain/database';
import { machineClient } from '@crm/domain/trusted-machine-repository';
import { manifests, csvCell } from '@crm/connectors';
import {
  caseInput,
  analysisInput,
  processingInput,
  channelInput,
  marketingCommand,
  webhookSignature,
  casePatch,
  contactInput,
  contactPatch,
  bulkCaseInput,
  savedViewInput,
  signalBatch,
  draftInput,
  jobInput,
  providerInput,
  activityInput,
  activityCompletion,
  domainInput,
  catalogSchemas,
  brandInput,
  workflowInput,
  apiKeyInput,
  workspaceInput,
  inviteInput,
  adminMemberInput,
  adminLimitsInput,
  uuid,
} from '@crm/contracts';
import { authenticate } from './auth';
import { mountMarketing, mountMarketingWebhook } from './marketing';
import { mountOAuthPublic, mountOAuthAuthenticated } from './oauth';
import { JobsRepository, dispatchJobs } from '@crm/domain/jobs-repository';
import { caseSort, caseCursorDecode, caseCursorEncode } from './pagination';
import { requirePlatformAdmin, inviteUser, activationLink } from './auth-admin';
import type { Env, Variables } from './env';
import {
  createProvider,
  disableProvider,
  testProvider,
  createBotKey,
  revokeBotKey,
} from './integrations';
type C = Context<{ Bindings: Env; Variables: Variables }>;
async function body<T>(c: C, schema: z.ZodType<T>) {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new AppError(400, 'invalid_json', 'Nội dung JSON không hợp lệ.');
  }
  const result = schema.safeParse(raw);
  if (!result.success)
    throw new AppError(
      422,
      'validation_error',
      result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    );
  return result.data;
}
function key(c: C) {
  const value = c.req.header('Idempotency-Key');
  if (!value || value.length < 8 || value.length > 200)
    throw new AppError(422, 'idempotency_required', 'Cần Idempotency-Key từ 8–200 ký tự.');
  return value;
}
async function write(c: C, action: string, payload: unknown) {
  const machine = c.get('machine');
  return machine
    ? machine.mutate(action, payload, key(c))
    : mutate(c.get('db'), c.get('context'), action, payload, key(c));
}
function human(c: C) {
  if (c.get('context')?.actorType !== 'user')
    throw new AppError(403, 'permission_denied', 'Thao tác này yêu cầu tài khoản người dùng.');
  return c.get('db');
}
export const app = new Hono<{ Bindings: Env; Variables: Variables }>();
app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID());
  c.header('X-Request-Id', c.get('requestId'));
  if (c.req.path.startsWith('/api') || c.req.path === '/mcp') {
    c.header('Cache-Control', 'private, no-store');
    const origin = c.req.header('Origin');
    if (origin && origin !== new URL(c.req.url).origin && origin !== c.env.APP_ORIGIN)
      throw new AppError(403, 'origin_denied', 'Origin không được phép.');
  }
  await next();
});
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      mediaSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'", 'https://*.supabase.co', 'wss://*.supabase.co'],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
    },
    crossOriginEmbedderPolicy: false,
  }),
);
app.use('/api/*', (c, next) =>
  bodyLimit({
    maxSize: c.req.path === '/api/v1/marketing/assets' ? 9 * 1024 * 1024 : 262144,
    onError: () => {
      throw new AppError(413, 'body_too_large', 'Request tối đa 256 KB.');
    },
  })(c, next),
);
app.get('/api/health', (c) =>
  c.json({
    status: 'ok',
    environment: c.env.APP_ENV ?? 'local',
    sha: c.env.RELEASE_SHA ?? 'local',
    dependencies: {
      supabase: c.env.SUPABASE_URL && c.env.SUPABASE_ANON_KEY ? 'configured' : 'not_configured',
    },
    release_ready: false,
  }),
);
app.get('/api/version', (c) =>
  c.json({ sha: c.env.RELEASE_SHA ?? 'local', environment: c.env.APP_ENV ?? 'local' }),
);
app.get('/api/config', (c) =>
  c.json({
    supabaseUrl: c.env.SUPABASE_URL ?? null,
    supabaseAnonKey: c.env.SUPABASE_ANON_KEY ?? null,
    environment: c.env.APP_ENV ?? 'local',
    releaseReady: false,
  }),
);
app.get('/api/release', async (c) => {
  if (!c.env.SUPABASE_URL || !c.env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ verified: false });
  const { data, error } = await machineClient(c.env as Required<Env>)
    .from('release_receipts')
    .select('sha,run_id,verified_at')
    .eq('environment', c.env.APP_ENV)
    .maybeSingle();
  databaseError(error);
  return c.json({
    verified: !!data && data.sha === c.env.RELEASE_SHA,
    environment: c.env.APP_ENV,
    ...data,
  });
});
app.get('/api/v1/openapi.json', (c) => c.json(openapi));
mountOAuthPublic(app);
app.use('/api/v1/*', authenticate);
mountOAuthAuthenticated(app);
mountMarketing(app);
mountMarketingWebhook(app);
app.use('/api/admin/*', authenticate);
app.get('/api/v1/workspaces', async (c) => {
  if (c.get('machine'))
    throw new AppError(403, 'permission_denied', 'BOT có một workspace cố định.');
  const { data, error } = await c
    .get('db')
    .from('memberships')
    .select('workspace_id,role,workspaces(*)')
    .eq('user_id', c.get('userId'))
    .eq('status', 'active');
  databaseError(error);
  const { data: platformRole, error: platformError } = await c
    .get('db')
    .from('platform_admins')
    .select('user_id')
    .eq('user_id', c.get('userId'))
    .maybeSingle();
  databaseError(platformError);
  return c.json({ data, platform_admin: !!platformRole });
});
app.get('/api/v1/me', (c) => c.json(c.get('context')));
app.get('/api/v1/capabilities', async (c) => {
  const machine = c.get('machine');
  const status = machine ? null : await c.get('db').rpc('job_runtime_available');
  if (status) databaseError(status.error);
  const enabled = machine ? await machine.runtimeAvailable() : status?.data === true;
  return c.json({
    scopes: c.get('context').effectiveScopes,
    connectors: manifests,
    job_types: enabled ? ['source.analyze', 'crm.create_activity'] : [],
    jobs: { enabled, reason: enabled ? null : 'Chờ kích hoạt runtime' },
    mcp: {
      status: 'UNVERIFIED',
      enabled: !!c.env.OAUTH_KV,
      auth: 'oauth2-pkce',
      client_verification_required: true,
    },
    automation: {
      enabled,
      workflows_bound: !!c.env.MARKETING_FLOW,
      api: '/api/v1/marketing/commands',
      human_approval_required: true,
    },
    publishing: {
      enabled,
      account_verification_required: true,
      manual_groups_only: true,
      media_storage_bound: !!c.env.MEDIA_BUCKET,
    },
  });
});
app.get('/api/v1/cases', async (c) => {
  requireScope(c.get('context'), 'cases:read');
  const machine = c.get('machine');
  if (machine) {
    const { data, error } = await machine.listCases();
    databaseError(error);
    return c.json({ data, next_cursor: null });
  }
  const limit = Math.min(100, Math.max(1, Number(c.req.query('limit') ?? 50) || 50));
  const sort = caseSort(c.req.query('sort')),
    after = caseCursorDecode(c.req.query('cursor'), sort);
  const filters = {
    q: c.req.query('q')?.trim().slice(0, 200) ?? '',
    stage: c.req.query('stage') ? uuid.parse(c.req.query('stage')) : '',
    owner:
      c.req.query('owner') === 'unassigned'
        ? 'unassigned'
        : c.req.query('owner')
          ? uuid.parse(c.req.query('owner'))
          : '',
    tag: c.req.query('tag')?.slice(0, 50) ?? '',
    outcome: c.req.query('outcome')?.slice(0, 60) ?? '',
  };
  const { data, error } = await c.get('db').rpc('list_crm_cases', {
    p_workspace: c.get('context').workspaceId,
    p_filters: filters,
    p_limit: Math.floor(limit),
    p_sort: sort,
    p_after: after,
  });
  databaseError(error);
  const ids = [
    ...new Set(
      (data.data as { contact_id: string | null }[]).flatMap((row) =>
        row.contact_id ? [row.contact_id] : [],
      ),
    ),
  ];
  const contacts = ids.length
    ? await c
        .get('db')
        .from('contacts')
        .select('id,name')
        .eq('workspace_id', c.get('context').workspaceId)
        .in('id', ids)
    : { data: [], error: null };
  databaseError(contacts.error);
  return c.json({
    ...data,
    data: data.data.map((row: { contact_id: string | null }) => ({
      ...row,
      contact_name: contacts.data?.find((contact) => contact.id === row.contact_id)?.name ?? null,
    })),
    next_cursor: caseCursorEncode(data.next_cursor),
  });
});
app.post('/api/v1/cases', async (c) => {
  requireScope(c.get('context'), 'cases:write');
  const input = await body(c, caseInput);
  validateCustomFields(input.case_type, input.custom_fields);
  return c.json(await write(c, 'case.create', input), 201);
});
app.post('/api/v1/cases/bulk', async (c) => {
  const db = human(c),
    input = await body(c, bulkCaseInput);
  requireScope(c.get('context'), 'cases:write');
  const { data, error } = await db.rpc('bulk_update_cases', {
    p_workspace: c.get('context').workspaceId,
    p_records: input.records,
    p_changes: input.changes,
    p_key: key(c),
  });
  databaseError(error);
  return c.json(data);
});
app.get('/api/v1/team', async (c) => {
  const { data, error } = await human(c).rpc('workspace_team', {
    p_workspace: c.get('context').workspaceId,
  });
  databaseError(error);
  return c.json({ data });
});
app.get('/api/v1/cases/:id', async (c) => {
  const db = human(c),
    w = c.get('context').workspaceId,
    id = uuid.parse(c.req.param('id'));
  const record = await db
    .from('crm_cases')
    .select('*')
    .eq('workspace_id', w)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  databaseError(record.error);
  if (!record.data) throw new AppError(404, 'not_found', 'Không tìm thấy hồ sơ.');
  const tables = [
    'notes',
    'activities',
    'stage_history',
    'applications',
    'enrollment_details',
    'opportunity_details',
  ] as const;
  const results = await Promise.all(
    tables.map((table) =>
      db
        .from(table)
        .select('*')
        .eq('workspace_id', w)
        .eq('case_id', id)
        .order('created_at', { ascending: false })
        .limit(100),
    ),
  );
  results.forEach((result) => databaseError(result.error));
  const contact = record.data.contact_id
    ? await db
        .from('contacts')
        .select('*')
        .eq('workspace_id', w)
        .eq('id', record.data.contact_id)
        .maybeSingle()
    : { data: null, error: null };
  databaseError(contact.error);
  return c.json({
    record: record.data,
    contact: contact.data,
    ...Object.fromEntries(tables.map((table, i) => [table, results[i].data])),
  });
});
app.patch('/api/v1/cases/:id', async (c) => {
  requireScope(c.get('context'), 'cases:write');
  const input = await body(c, casePatch);
  const match = c.req.header('If-Match');
  if (match && match.replaceAll('"', '') !== String(input.version))
    throw new AppError(409, 'version_conflict', 'If-Match và version không khớp.');
  return c.json(await write(c, 'case.patch', { ...input, id: uuid.parse(c.req.param('id')) }));
});
app.post('/api/v1/signals/batch', async (c) => {
  requireScope(c.get('context'), 'signals:write');
  const result = await write(c, 'signals.import', await body(c, signalBatch));
  if (c.env.JOB_QUEUE)
    c.executionCtx.waitUntil(
      dispatchJobs(new JobsRepository(c.env as Required<Env>), c.env.JOB_QUEUE).catch(() => {}),
    );
  return c.json(result, 201);
});
app.post('/api/v1/analyses', async (c) => {
  const result = await write(c, 'source.analyze', await body(c, analysisInput));
  if (c.env.JOB_QUEUE)
    c.executionCtx.waitUntil(
      dispatchJobs(
        new JobsRepository(c.env as Required<Env>),
        c.env.JOB_QUEUE,
        result.job_id,
      ).catch(() => {}),
    );
  return c.json(result, 202);
});
app.put('/api/v1/processing-policy', async (c) => {
  const { data, error } = await human(c).rpc('set_processing_policy', {
    p_workspace: c.get('context').workspaceId,
    p_payload: await body(c, processingInput),
  });
  databaseError(error);
  return c.json(data);
});
app.get('/api/v1/analyses/:id', async (c) => {
  const id = uuid.parse(c.req.param('id')),
    machine = c.get('machine');
  if (machine) {
    requireScope(c.get('context'), 'jobs:read');
    return c.json(await machine.getAnalysis(id));
  }
  const { data, error } = await human(c)
    .from('source_analyses')
    .select('*')
    .eq('workspace_id', c.get('context').workspaceId)
    .eq('id', id)
    .maybeSingle();
  databaseError(error);
  if (!data) throw new AppError(404, 'not_found', 'Không tìm thấy phân tích.');
  return c.json(data);
});
app.post('/api/v1/signals/:id/convert', async (c) => {
  requireScope(c.get('context'), 'cases:write');
  return c.json(
    await write(c, 'signal.convert', {
      ...(await body(c, caseInput)),
      signal_id: uuid.parse(c.req.param('id')),
    }),
    201,
  );
});
app.post('/api/v1/content/drafts', async (c) => {
  requireScope(c.get('context'), 'content:draft');
  const input = await body(c, draftInput);
  return c.json(
    await write(c, 'draft.create', { ...input, checksum: await digest(input.body) }),
    201,
  );
});
app.patch('/api/v1/content/:id', async (c) => {
  const input = await body(
    c,
    z.object({ body: z.string().min(1).max(30000), version: z.number().int().positive() }).strict(),
  );
  return c.json(
    await write(c, 'draft.edit', {
      ...input,
      id: uuid.parse(c.req.param('id')),
      checksum: await digest(input.body),
    }),
  );
});
app.post('/api/v1/content/:id/:action', async (c) => {
  const action = c.req.param('action');
  if (!['review', 'approve'].includes(action))
    throw new AppError(404, 'not_found', 'Không tìm thấy thao tác.');
  return c.json(
    await write(c, 'draft.' + action, {
      ...(await body(c, z.object({ version: z.number().int().positive() }).strict())),
      id: uuid.parse(c.req.param('id')),
    }),
  );
});
app.post('/api/v1/jobs', async (c) => {
  requireScope(c.get('context'), 'jobs:create');
  const input = await body(c, jobInput);
  if (input.type !== 'crm.create_activity')
    throw new AppError(
      422,
      'capability_unavailable',
      'Dùng endpoint phân tích nguồn để xử lý dữ liệu.',
    );
  const result = await write(c, 'job.create', input);
  if (c.env.JOB_QUEUE)
    c.executionCtx.waitUntil(
      dispatchJobs(
        new JobsRepository(c.env as Required<Env>),
        c.env.JOB_QUEUE,
        result.job_id,
      ).catch(() => {}),
    );
  return c.json(result, 202);
});
app.get('/api/v1/jobs/:id', async (c) => {
  requireScope(c.get('context'), 'jobs:read');
  const id = uuid.parse(c.req.param('id')),
    machine = c.get('machine');
  if (machine) return c.json(await machine.getJob(id));
  const { data, error } = await c
    .get('db')
    .from('jobs')
    .select('id,type,status,attempt,created_at,finished_at,error_code,result')
    .eq('workspace_id', c.get('context').workspaceId)
    .eq('actor_id', c.get('context').actorId)
    .eq('actor_type', 'user')
    .eq('id', id)
    .maybeSingle();
  databaseError(error);
  if (!data) throw new AppError(404, 'not_found', 'Không tìm thấy job.');
  return c.json(data);
});
app.get('/api/v1/records/:table', async (c) => {
  const table = c.req.param('table');
  const allowed = [
    'crm_cases',
    'contacts',
    'pipelines',
    'stages',
    'activities',
    'notes',
    'source_items',
    'source_analyses',
    'processing_policies',
    'signals',
    'content_items',
    'content_versions',
    'brand_profiles',
    'provider_connections',
    'bot_accounts',
    'jobs',
    'schedules',
    'workflow_versions',
    'saved_views',
    'vacancies',
    'applications',
    'courses',
    'cohorts',
    'learners',
    'enrollment_details',
    'opportunity_details',
    'audit_events',
    'usage_events',
    'approvals',
    'ingestion_runs',
    'metric_snapshots',
    'trend_evaluations',
  ];
  if (!allowed.includes(table)) throw new AppError(404, 'not_found', 'Không tìm thấy tài nguyên.');
  const db = human(c);
  const { data, error } = await db
    .from(table)
    .select('*')
    .eq('workspace_id', c.get('context').workspaceId)
    .order('created_at', { ascending: false })
    .limit(100);
  databaseError(error);
  return c.json({ data });
});
app.post('/api/v1/contacts', async (c) => {
  const db = human(c);
  requireScope(c.get('context'), 'cases:write');
  const input = await body(c, contactInput);
  const { data, error } = await db
    .from('contacts')
    .insert({
      ...input,
      email: input.email?.trim().toLowerCase() ?? null,
      workspace_id: c.get('context').workspaceId,
    })
    .select()
    .single();
  databaseError(error);
  return c.json(data, 201);
});
app.get('/api/v1/contacts', async (c) => {
  const db = human(c),
    after = cursorDecode(c.req.query('cursor')),
    search = c.req.query('q')?.trim().slice(0, 200);
  requireScope(c.get('context'), 'cases:read');
  let query = db
    .from('contacts')
    .select('*')
    .eq('workspace_id', c.get('context').workspaceId)
    .is('deleted_at', null)
    .order('id')
    .limit(51);
  if (after) query = query.gt('id', after);
  if (search) query = query.ilike('name', '%' + search.replace(/[%_\\]/g, '\\$&') + '%');
  const { data, error } = await query;
  databaseError(error);
  const rows = data ?? [];
  return c.json({
    data: rows.slice(0, 50),
    next_cursor: rows.length > 50 ? cursorEncode(rows[49].id) : null,
  });
});
app.patch('/api/v1/contacts/:id', async (c) => {
  const db = human(c),
    input = await body(c, contactPatch);
  requireScope(c.get('context'), 'cases:write');
  const { version, ...changes } = input;
  const { data, error } = await db
    .from('contacts')
    .update({
      ...changes,
      ...(changes.email !== undefined
        ? { email: changes.email?.trim().toLowerCase() ?? null }
        : {}),
    })
    .eq('workspace_id', c.get('context').workspaceId)
    .eq('id', uuid.parse(c.req.param('id')))
    .eq('version', version)
    .is('deleted_at', null)
    .select()
    .maybeSingle();
  databaseError(error);
  if (!data)
    throw new AppError(
      409,
      'version_conflict',
      'Liên hệ đã thay đổi hoặc không còn truy cập được. Hãy tải lại.',
    );
  return c.json(data);
});
app.patch('/api/v1/activities/:id', async (c) => {
  const db = human(c),
    input = await body(c, activityCompletion);
  requireScope(c.get('context'), 'cases:write');
  const { data, error } = await db.rpc('complete_activity', {
    p_workspace: c.get('context').workspaceId,
    p_id: uuid.parse(c.req.param('id')),
    p_completed: input.completed,
  });
  databaseError(error);
  return c.json(data);
});
app.post('/api/v1/saved-views', async (c) => {
  const db = human(c),
    input = await body(c, savedViewInput);
  const { data, error } = await db
    .from('saved_views')
    .insert({ ...input, workspace_id: c.get('context').workspaceId, user_id: c.get('userId') })
    .select()
    .single();
  databaseError(error);
  return c.json(data, 201);
});
app.delete('/api/v1/saved-views/:id', async (c) => {
  const { error } = await human(c)
    .from('saved_views')
    .delete()
    .eq('workspace_id', c.get('context').workspaceId)
    .eq('user_id', c.get('userId'))
    .eq('id', uuid.parse(c.req.param('id')));
  databaseError(error);
  return c.json({ deleted: true });
});
app.post('/api/v1/activities', async (c) =>
  c.json(await write(c, 'activity.create', await body(c, activityInput)), 201),
);
app.post('/api/v1/notes', async (c) =>
  c.json(
    await write(
      c,
      'note.create',
      await body(c, z.object({ case_id: uuid, body: z.string().min(1).max(10000) }).strict()),
    ),
    201,
  ),
);
app.post('/api/v1/brands', async (c) =>
  c.json(await write(c, 'brand.create', await body(c, brandInput)), 201),
);
app.post('/api/v1/domain', async (c) =>
  c.json(await write(c, 'domain.create', await body(c, domainInput)), 201),
);
app.post('/api/v1/catalog/:table', async (c) => {
  const db = human(c);
  requireScope(c.get('context'), 'cases:write');
  const table = c.req.param('table');
  const schemas = catalogSchemas;
  if (!(table in schemas)) throw new AppError(404, 'not_found', 'Không tìm thấy tài nguyên.');
  const input = await body<unknown>(c, schemas[table as keyof typeof schemas]);
  const { data, error } = await db
    .from(table)
    .insert({ ...(input as Record<string, unknown>), workspace_id: c.get('context').workspaceId })
    .select()
    .single();
  databaseError(error);
  return c.json(data, 201);
});
app.post('/api/v1/workflows', async (c) =>
  c.json(await write(c, 'workflow.create', await body(c, workflowInput)), 201),
);
app.post('/api/v1/providers', async (c) => {
  human(c);
  return c.json(await createProvider(c.env, c.get('context'), await body(c, providerInput)), 201);
});
app.post('/api/v1/providers/:id/test', async (c) => {
  human(c);
  return c.json(await testProvider(c.env, c.get('context'), uuid.parse(c.req.param('id'))));
});
app.post('/api/v1/providers/:id/disable', async (c) => {
  human(c);
  return c.json(await disableProvider(c.env, c.get('context'), uuid.parse(c.req.param('id'))));
});
app.post('/api/v1/bot-keys', async (c) => {
  human(c);
  requireScope(c.get('context'), 'settings:write');
  return c.json(await createBotKey(c.env, c.get('context'), await body(c, apiKeyInput)), 201);
});
app.post('/api/v1/bot-keys/:id/revoke', async (c) => {
  human(c);
  requireScope(c.get('context'), 'settings:write');
  return c.json(await revokeBotKey(c.env, c.get('context'), uuid.parse(c.req.param('id'))));
});
app.get('/api/v1/bot-keys', async (c) => {
  const { data, error } = await human(c)
    .from('api_keys')
    .select(
      'id,workspace_id,bot_account_id,prefix,scopes,expires_at,revoked_at,last_used_at,created_at',
    )
    .eq('workspace_id', c.get('context').workspaceId)
    .limit(100);
  databaseError(error);
  return c.json({ data });
});
app.get('/api/v1/export/contacts', async (c) => {
  requireScope(c.get('context'), 'contacts:export');
  const { data, error, count } = await human(c)
    .from('contacts')
    .select('name,email,phone', { count: 'exact' })
    .eq('workspace_id', c.get('context').workspaceId)
    .is('deleted_at', null)
    .order('id')
    .limit(1000);
  databaseError(error);
  // PostgREST may cap the returned rows at 1,000 independently of the requested limit.
  if (count === null)
    throw new AppError(
      503,
      'export_count_unavailable',
      'Không xác nhận được số lượng liên hệ. Hãy thử lại.',
    );
  if (count > 1000)
    throw new AppError(
      422,
      'export_too_large',
      'Export trực tiếp hỗ trợ tối đa 1.000 liên hệ. Dữ liệu không bị cắt bớt.',
    );
  if ((data?.length ?? 0) !== count)
    throw new AppError(503, 'export_incomplete', 'Dữ liệu export chưa đầy đủ. Hãy thử lại.');
  const audit = await human(c).rpc('audit_contact_export', {
    p_workspace: c.get('context').workspaceId,
  });
  databaseError(audit.error);
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header('Content-Disposition', 'attachment; filename="contacts.csv"');
  return c.body(
    '\uFEFFname,email,phone\r\n' +
      (data ?? [])
        .map((row) => [row.name, row.email, row.phone].map(csvCell).join(','))
        .join('\r\n'),
  );
});
app.use('/api/admin/*', async (c, next) => {
  if (c.get('machine'))
    throw new AppError(403, 'permission_denied', 'BOT không có quyền quản trị.');
  await requirePlatformAdmin(c.get('db'), c.get('userId'), c.get('aal'));
  await next();
});
app.get('/api/admin/workspaces', async (c) => {
  const { data, error } = await c.get('db').rpc('admin_workspaces');
  databaseError(error);
  return c.json({ data });
});
app.post('/api/admin/workspaces', async (c) => {
  const input = await body(c, workspaceInput);
  const { data, error } = await c.get('db').rpc('admin_create_workspace', { p_payload: input });
  databaseError(error);
  return c.json(data, 201);
});
app.patch('/api/admin/workspaces/:id', async (c) => {
  const input = await body(c, adminLimitsInput);
  const { data, error } = await c.get('db').rpc('admin_workspace_limits', {
    p_workspace: uuid.parse(c.req.param('id')),
    p_payload: input,
  });
  databaseError(error);
  return c.json(data);
});
app.post('/api/admin/invites', async (c) =>
  c.json(
    await inviteUser(c.env, c.get('db'), c.get('userId'), await body(c, inviteInput), key(c)),
    201,
  ),
);
app.get('/api/admin/workspaces/:id', async (c) => {
  const { data, error } = await c
    .get('db')
    .rpc('admin_workspace_detail', { p_workspace: uuid.parse(c.req.param('id')) });
  databaseError(error);
  return c.json(data);
});
app.put('/api/admin/workspaces/:id/members', async (c) => {
  const { data, error } = await c.get('db').rpc('admin_set_membership', {
    p_workspace: uuid.parse(c.req.param('id')),
    p_payload: await body(c, adminMemberInput),
  });
  databaseError(error);
  return c.json(data);
});
app.post('/api/admin/workspaces/:id/members/:userId/activation', async (c) =>
  c.json(
    await activationLink(
      c.env,
      c.get('db'),
      uuid.parse(c.req.param('id')),
      uuid.parse(c.req.param('userId')),
    ),
  ),
);
app.all('/api/*', () => {
  throw new AppError(404, 'not_found', 'API không tồn tại.');
});
app.all('/.well-known/*', () => {
  throw new AppError(404, 'not_found', 'Chưa cấu hình discovery.');
});
app.get('*', (c) => c.env.ASSETS.fetch(c.req.raw));
app.onError((error, c) => {
  const e =
    error instanceof AppError
      ? error
      : error instanceof z.ZodError
        ? new AppError(422, 'validation_error', 'Dữ liệu đầu vào không hợp lệ.')
        : new AppError(500, 'internal_error', 'Không thể xử lý yêu cầu.');
  return c.json(
    {
      error: {
        code: e.code,
        message: e.message,
        request_id: c.get('requestId'),
        retryable: e.retryable,
      },
    },
    e.status as 400,
  );
});
const openapi = {
  openapi: '3.1.0',
  info: { title: 'Social CRM AI', version: '0.1.0' },
  servers: [{ url: '/api/v1' }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } },
    schemas: {
      CaseInput: z.toJSONSchema(caseInput),
      CasePatch: z.toJSONSchema(casePatch),
      BulkCaseInput: z.toJSONSchema(bulkCaseInput),
      ContactInput: z.toJSONSchema(contactInput),
      ContactPatch: z.toJSONSchema(contactPatch),
      ActivityInput: z.toJSONSchema(activityInput),
      ActivityCompletion: z.toJSONSchema(activityCompletion),
      SavedViewInput: z.toJSONSchema(savedViewInput),
      DomainInput: z.toJSONSchema(domainInput),
      CatalogInput: { oneOf: Object.values(catalogSchemas).map((s) => z.toJSONSchema(s)) },
      SignalBatch: z.toJSONSchema(signalBatch),
      DraftInput: z.toJSONSchema(draftInput),
      JobInput: z.toJSONSchema(jobInput),
      AnalysisInput: z.toJSONSchema(analysisInput),
      ProcessingInput: z.toJSONSchema(processingInput),
      ChannelInput: z.toJSONSchema(channelInput),
      MarketingCommand: z.toJSONSchema(marketingCommand),
      WorkspaceInput: z.toJSONSchema(workspaceInput),
      InviteInput: z.toJSONSchema(inviteInput),
      AdminMemberInput: z.toJSONSchema(adminMemberInput),
      AdminLimitsInput: z.toJSONSchema(adminLimitsInput),
    },
  },
  paths: buildOpenApiPaths(),
};
function buildOpenApiPaths() {
  const result: Record<string, Record<string, unknown>> = {};
  const routes: [string, string, string | null][] = [
    ['/me', 'get', null],
    ['/capabilities', 'get', null],
    ['/marketing', 'get', null],
    ['/marketing/commands', 'post', 'MarketingCommand'],
    ['/marketing/plans/{id}', 'get', null],
    ['/marketing/channels', 'post', 'ChannelInput'],
    ['/marketing/channels/{id}/{action}', 'post', null],
    ['/marketing/assets/{id}', 'get', null],
    ['/cases', 'get', null],
    ['/cases', 'post', 'CaseInput'],
    ['/cases/{id}', 'patch', 'CasePatch'],
    ['/cases/{id}', 'get', null],
    ['/cases/bulk', 'post', 'BulkCaseInput'],
    ['/team', 'get', null],
    ['/contacts', 'post', 'ContactInput'],
    ['/contacts', 'get', null],
    ['/contacts/{id}', 'patch', 'ContactPatch'],
    ['/activities', 'post', 'ActivityInput'],
    ['/activities/{id}', 'patch', 'ActivityCompletion'],
    ['/saved-views', 'post', 'SavedViewInput'],
    ['/saved-views/{id}', 'delete', null],
    ['/domain', 'post', 'DomainInput'],
    ['/catalog/{table}', 'post', 'CatalogInput'],
    ['/signals/batch', 'post', 'SignalBatch'],
    ['/content/drafts', 'post', 'DraftInput'],
    ['/jobs', 'post', 'JobInput'],
    ['/analyses', 'post', 'AnalysisInput'],
    ['/analyses/{id}', 'get', null],
    ['/processing-policy', 'put', 'ProcessingInput'],
    ['/jobs/{id}', 'get', null],
    ['/admin/workspaces', 'get', null],
    ['/admin/workspaces', 'post', 'WorkspaceInput'],
    ['/admin/workspaces/{id}', 'get', null],
    ['/admin/workspaces/{id}', 'patch', 'AdminLimitsInput'],
    ['/admin/workspaces/{id}/members', 'put', 'AdminMemberInput'],
    ['/admin/workspaces/{id}/members/{userId}/activation', 'post', null],
    ['/admin/invites', 'post', 'InviteInput'],
  ];
  for (const [path, method, schema] of routes) {
    const parameters: unknown[] = [];
    if (path.includes('{id}'))
      parameters.push({
        name: 'id',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      });
    if (path.includes('{userId}'))
      parameters.push({
        name: 'userId',
        in: 'path',
        required: true,
        schema: { type: 'string', format: 'uuid' },
      });
    if (path.includes('{table}'))
      parameters.push({
        name: 'table',
        in: 'path',
        required: true,
        schema: { type: 'string', enum: Object.keys(catalogSchemas) },
      });
    if (path.includes('{action}'))
      parameters.push({
        name: 'action',
        in: 'path',
        required: true,
        schema: { type: 'string', enum: ['test', 'disable'] },
      });
    if (
      schema &&
      [
        'CaseInput',
        'CasePatch',
        'BulkCaseInput',
        'SignalBatch',
        'DraftInput',
        'JobInput',
        'InviteInput',
        'DomainInput',
        'ActivityInput',
        'AnalysisInput',
        'MarketingCommand',
      ].includes(schema)
    )
      parameters.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: true,
        schema: { type: 'string', minLength: 8, maxLength: 200 },
      });
    result[path] ??= {};
    if (path.startsWith('/admin/')) result[path].servers = [{ url: '/api' }];
    result[path][method] = {
      parameters,
      ...(schema
        ? {
            requestBody: {
              required: true,
              content: {
                'application/json': { schema: { $ref: '#/components/schemas/' + schema } },
              },
            },
          }
        : {}),
      responses: Object.fromEntries(
        [
          ['200', 'Success'],
          ['201', 'Created'],
          ['202', 'Accepted when runtime enabled'],
          ['401', 'Invalid credential'],
          ['403', 'Permission denied'],
          ['409', 'Version/idempotency conflict'],
          ['422', 'Validation error or capability unavailable'],
          ['429', 'Quota exceeded'],
        ].map(([code, description]) => [code, { description }]),
      ),
    };
  }
  result['/marketing/assets'] = {
    post: {
      parameters: [
        {
          name: 'X-Workspace-Id',
          in: 'header',
          required: true,
          schema: { type: 'string', format: 'uuid' },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              required: ['file'],
              properties: {
                file: {
                  type: 'string',
                  format: 'binary',
                  description: 'PNG/JPEG/WebP, maximum 8 MiB',
                },
              },
            },
          },
        },
      },
      responses: { '201': { description: 'Private asset metadata; unapproved until reviewed' } },
    },
  };
  result['/hooks/{id}'] = {
    servers: [{ url: '/api' }],
    post: {
      security: [],
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        {
          name: 'X-CRM-Timestamp',
          in: 'header',
          required: true,
          schema: { type: 'string', description: 'Unix seconds; five-minute acceptance window' },
        },
        {
          name: 'X-CRM-Signature',
          in: 'header',
          required: true,
          schema: {
            ...z.toJSONSchema(webhookSignature),
            description:
              'sha256= followed by hex HMAC-SHA256 of timestamp + dot + exact UTF-8 body',
          },
        },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['event_id', 'items'],
              properties: {
                event_id: { type: 'string', pattern: '^[a-zA-Z0-9_:-]{8,100}$' },
                items: z.toJSONSchema(signalBatch.shape.items),
              },
            },
          },
        },
      },
      responses: {
        '201': { description: 'Imported or duplicate event' },
        '401': { description: 'Invalid signature' },
        '429': { description: 'Rate limited' },
      },
    },
  };
  return result;
}
export default app;
