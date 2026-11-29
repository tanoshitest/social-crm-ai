import type { Hono, Context } from 'hono';
import { z } from 'zod';
import { channelInput, marketingCommand, signalBatch, uuid } from '@crm/contracts';
import { AppError } from '@crm/domain';
import { databaseError } from '@crm/domain/database';
import { MarketingRepository } from '@crm/domain/marketing-repository';
import { JobsRepository, dispatchJobs } from '@crm/domain/jobs-repository';
import { nextSchedule } from '@crm/domain/editorial';
import { seal, unseal } from '@crm/domain/vault';
import { verifyWebhook } from '@crm/connectors/marketing';
import type { Env, Variables } from './env';
type C = Context<{ Bindings: Env; Variables: Variables }>;
function config(c: C) {
  if (
    !c.env.SUPABASE_URL ||
    !c.env.SUPABASE_SERVICE_ROLE_KEY ||
    !c.env.VAULT_KEYS ||
    !c.env.VAULT_ACTIVE_VERSION
  )
    throw new AppError(503, 'setup_required', 'Chưa cấu hình marketing backend.');
  return c.env as Required<Env>;
}
function human(c: C) {
  if (c.get('context').actorType !== 'user')
    throw new AppError(403, 'permission_denied', 'Cần tài khoản người dùng.');
  return c.get('db');
}
const idem = (c: C) => {
  const k = c.req.header('Idempotency-Key');
  if (!k || k.length < 8 || k.length > 200)
    throw new AppError(422, 'idempotency_required', 'Cần Idempotency-Key 8–200 ký tự.');
  return k;
};
function dispatch(c: C) {
  if (c.env.JOB_QUEUE)
    c.executionCtx.waitUntil(
      dispatchJobs(new JobsRepository(config(c)), c.env.JOB_QUEUE).catch(() => {}),
    );
}
export function mountMarketing(app: Hono<{ Bindings: Env; Variables: Variables }>) {
  app.get('/api/v1/marketing', async (c) => {
    const db = human(c),
      w = c.get('context').workspaceId;
    const tables = [
      'channel_connections',
      'marketing_plans',
      'media_assets',
      'source_watches',
      'marketing_schedules',
      'marketing_approvals',
      'content_measurements',
      'trend_evaluations',
      'jobs',
    ] as const;
    const result = await Promise.all(
      tables.map(async (table) => {
        let q = db
          .from(table)
          .select(
            table === 'jobs'
              ? 'id,type,status,attempt,error_code,created_at,finished_at,external_id,input'
              : '*',
          )
          .eq('workspace_id', w)
          .order('created_at', { ascending: false })
          .limit(100);
        if (table === 'jobs') q = q.like('type', 'marketing.%');
        const { data, error } = await q;
        databaseError(error);
        const rows =
          table === 'jobs'
            ? (data ?? []).map((row) => {
                const raw = row as unknown as Record<string, unknown>,
                  input = raw.input as Record<string, unknown> | null;
                return {
                  ...raw,
                  input: {
                    plan_id: input?.plan_id,
                    task: input?.task,
                    schedule_id: input?.schedule_id,
                    kind: input?.kind,
                    channel_id: input?.channel_id,
                  },
                };
              })
            : data;
        return [table, rows] as const;
      }),
    );
    return c.json(Object.fromEntries(result));
  });
  app.post('/api/v1/marketing/commands', async (c) => {
    const db = human(c),
      raw = marketingCommand.parse(await c.req.json());
    let payload: Record<string, unknown> = 'input' in raw ? { ...raw.input } : { ...raw };
    if (raw.action === 'schedule.create' && 'input' in raw && 'timezone' in raw.input) {
      const s = raw.input;
      payload = {
        ...s,
        next_run_at: nextSchedule(new Date(), s.timezone, s.interval_minutes, s.daily_at),
      };
    }
    const { data, error } = await db.rpc('marketing_mutate', {
      p_workspace: c.get('context').workspaceId,
      p_action: raw.action,
      p_payload: payload,
      p_key: idem(c),
    });
    databaseError(error);
    if (raw.action === 'plan.approve_topic' && c.env.MARKETING_FLOW) {
      const flow = c.env.MARKETING_FLOW;
      c.executionCtx.waitUntil(
        flow
          .get('marketing-' + raw.id)
          .then((i) => i.sendEvent({ type: 'topic-approved', payload: { version: raw.version } }))
          .catch(() => {}),
      );
    }
    dispatch(c);
    return c.json(data, 200);
  });
  app.get('/api/v1/marketing/plans/:id', async (c) => {
    const db = human(c),
      w = c.get('context').workspaceId,
      id = uuid.parse(c.req.param('id'));
    const { data: plan, error } = await db
      .from('marketing_plans')
      .select('*')
      .eq('workspace_id', w)
      .eq('id', id)
      .maybeSingle();
    databaseError(error);
    if (!plan) throw new AppError(404, 'not_found', 'Không tìm thấy kế hoạch.');
    const { data: versions, error: ve } = plan.content_item_id
      ? await db
          .from('content_versions')
          .select('*')
          .eq('workspace_id', w)
          .eq('content_item_id', plan.content_item_id)
          .order('version', { ascending: false })
      : { data: [], error: null };
    databaseError(ve);
    const { data: sources, error: se } = await db
      .from('source_items')
      .select('id,text,source_url,observed_at,verification_status')
      .eq('workspace_id', w)
      .in('id', plan.source_ids);
    databaseError(se);
    return c.json({ plan, versions, sources });
  });
  app.post('/api/v1/marketing/channels', async (c) => {
    human(c);
    const input = channelInput.parse(await c.req.json()),
      env = config(c),
      ctx = c.get('context'),
      id = input.id ?? crypto.randomUUID();
    const encrypted = await seal(
      input.secret,
      JSON.parse(env.VAULT_KEYS)[env.VAULT_ACTIVE_VERSION],
      env.VAULT_ACTIVE_VERSION,
      {
        workspaceId: ctx.workspaceId,
        ownerId: ctx.actorId,
        provider: input.kind,
        connectionId: id,
      },
    );
    const result = await new MarketingRepository(env).call('channel.save', id, {
      workspace_id: ctx.workspaceId,
      actor_id: ctx.actorId,
      label: input.label,
      kind: input.kind,
      config: input.config,
      masked_key: '••••' + input.secret.slice(-4),
      ...encrypted,
    });
    return c.json(result, 201);
  });
  app.post('/api/v1/marketing/channels/:id/:action', async (c) => {
    human(c);
    const action = z.enum(['test', 'disable']).parse(c.req.param('action')),
      ctx = c.get('context');
    const result = await new MarketingRepository(config(c)).call(
      'channel.' + action,
      uuid.parse(c.req.param('id')),
      { workspace_id: ctx.workspaceId, actor_id: ctx.actorId, request_key: idem(c) },
    );
    dispatch(c);
    return c.json(result);
  });
  app.post('/api/v1/marketing/assets', async (c) => {
    human(c);
    const env = config(c);
    if (!env.MEDIA_BUCKET) throw new AppError(503, 'setup_required', 'Chưa cấu hình kho media R2.');
    if (c.get('context').role === 'viewer')
      throw new AppError(403, 'permission_denied', 'Bạn không có quyền tải media.');
    const form = await c.req.formData(),
      file = form.get('file');
    if (!(file instanceof File) || file.size < 1 || file.size > 8 * 1024 * 1024)
      throw new AppError(422, 'invalid_media', 'Ảnh tối đa 8 MB.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectImage(bytes);
    if (!mime) throw new AppError(422, 'invalid_media', 'Chỉ nhận PNG, JPEG hoặc WebP hợp lệ.');
    const ctx = c.get('context'),
      id = crypto.randomUUID(),
      key = ctx.workspaceId + '/uploads/' + id;
    await env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType: mime } });
    const checksum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('');
    try {
      const result = await new MarketingRepository(env).call('asset.save', id, {
        workspace_id: ctx.workspaceId,
        actor_id: ctx.actorId,
        name: file.name.slice(0, 200),
        mime_type: mime,
        size: bytes.length,
        object_key: key,
        checksum,
      });
      return c.json(result, 201);
    } catch (e) {
      await env.MEDIA_BUCKET.delete(key);
      throw e;
    }
  });
  app.get('/api/v1/marketing/assets/:id', async (c) => {
    const db = human(c),
      ctx = c.get('context');
    const { data, error } = await db
      .from('media_assets')
      .select('*')
      .eq('workspace_id', ctx.workspaceId)
      .eq('id', uuid.parse(c.req.param('id')))
      .maybeSingle();
    databaseError(error);
    if (!data || !c.env.MEDIA_BUCKET) throw new AppError(404, 'not_found', 'Không tìm thấy media.');
    const obj = await c.env.MEDIA_BUCKET.get(data.object_key);
    if (!obj) throw new AppError(404, 'not_found', 'Không tìm thấy file.');
    return new Response(obj.body, {
      headers: {
        'Content-Type': data.mime_type,
        'Content-Disposition': 'inline',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}
export function detectImage(b: Uint8Array) {
  if (b.length < 12) return null;
  if (
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 13 &&
    b[5] === 10 &&
    b[6] === 26 &&
    b[7] === 10
  )
    return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    new TextDecoder().decode(b.slice(0, 4)) === 'RIFF' &&
    new TextDecoder().decode(b.slice(8, 12)) === 'WEBP'
  )
    return 'image/webp';
  return null;
}
export function mountMarketingWebhook(app: Hono<{ Bindings: Env; Variables: Variables }>) {
  app.post('/api/hooks/:id', async (c) => {
    const env = config(c),
      id = uuid.parse(c.req.param('id')),
      repo = new MarketingRepository(env);
    const ctx = await repo.call<{
      workspace_id: string;
      owner_user_id: string;
      kind: string;
      envelope: Parameters<typeof unseal>[0];
    }>('webhook.context', id);
    const secret = await unseal(ctx.envelope, JSON.parse(env.VAULT_KEYS), {
      workspaceId: ctx.workspace_id,
      ownerId: ctx.owner_user_id,
      provider: 'webhook',
      connectionId: id,
    });
    const raw = await c.req.text();
    if (
      !(await verifyWebhook(
        secret,
        c.req.header('X-CRM-Timestamp') ?? '',
        raw,
        c.req.header('X-CRM-Signature') ?? '',
      ))
    )
      throw new AppError(401, 'unauthorized', 'Chữ ký webhook không hợp lệ hoặc hết hạn.');
    const input = z
      .object({
        event_id: z.string().regex(/^[a-zA-Z0-9_:-]{8,100}$/),
        items: signalBatch.shape.items,
      })
      .strict()
      .parse(JSON.parse(raw));
    const batch = {
      items: input.items.map((item) => ({ ...item, connector_key: 'webhook' as const })),
    };
    return c.json(await repo.call('webhook.ingest', id, { event_id: input.event_id, batch }), 201);
  });
}
