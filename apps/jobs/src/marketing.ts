import { MarketingRepository } from '@crm/domain/marketing-repository';
import { unseal } from '@crm/domain/vault';
import { assertEvidence, assertFacts, digest } from '@crm/domain';
import { contentChecks, nextSchedule, trendScore } from '@crm/domain/editorial';
import { EditorialAdapter } from '@crm/ai/editorial';
import { ProviderError } from '@crm/ai';
import {
  MetaPageAdapter,
  SheetsAdapter,
  ReplicateAdapter,
  ConnectorError,
} from '@crm/connectors/marketing';
import type { ChannelConfig } from '@crm/contracts';
import { boundedBytes } from '@crm/connectors/streams';
export type MarketingEnv = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  VAULT_KEYS: string;
  MEDIA_BUCKET?: R2Bucket;
  MARKETING_FLOW?: Workflow<{ workspace_id: string; actor_id: string; plan_id: string }>;
};
type Envelope = Parameters<typeof unseal>[0];
type Asset = {
  id: string;
  object_key: string;
  mime_type: string;
  kind: 'image' | 'video' | 'upload';
  approved: boolean;
  checksum: string;
};
type Plan = {
  id: string;
  actor_id: string;
  provider_connection_id: string;
  brand_profile_id: string;
  title: string;
  goal: string;
  source_ids: string[];
  version: number;
  status: string;
  topic: unknown;
  content_item_id: string;
  remote_id: string;
};
type Work = {
  id: string;
  created_at: string;
  workspace_id: string;
  actor_id: string;
  type: string;
  lease_token: string;
  external_id: string | null;
  skip?: boolean;
  retry_after?: number;
  input: Record<string, unknown>;
  plan: Plan;
  channel: { id: string; kind: string; owner_user_id: string; config: ChannelConfig };
  channel_envelope: Envelope;
  provider: { id: string; model: string; owner_user_id: string };
  provider_envelope: Envelope;
  brand: { audience: string; voice: string; approved_facts: string[]; avoid: string[] };
  sources: { id: string; text: string; source_url: string | null }[];
  content: { body: string } | null;
  assets: Asset[];
  reference?: Asset;
  watch: { keywords: string[]; match: 'any' | 'all'; cursor: string | null };
};
async function secret(env: MarketingEnv, work: Work, channel = false) {
  const c = channel ? work.channel : work.provider;
  return unseal(
    channel ? work.channel_envelope : work.provider_envelope,
    JSON.parse(env.VAULT_KEYS),
    {
      workspaceId: work.workspace_id,
      ownerId: c.owner_user_id,
      provider: channel ? work.channel.kind : 'openai',
      connectionId: c.id,
    },
  );
}
async function object(env: MarketingEnv, asset: Asset | undefined) {
  if (!env.MEDIA_BUCKET || !asset) throw new ConnectorError('missing_media');
  const file = await env.MEDIA_BUCKET.get(asset.object_key);
  if (!file) throw new ConnectorError('missing_media');
  return { bytes: new Uint8Array(await file.arrayBuffer()), mime: asset.mime_type };
}
async function store(
  env: MarketingEnv,
  w: Work,
  bytes: Uint8Array,
  mime: string,
  kind: 'image' | 'video',
) {
  if (!env.MEDIA_BUCKET || bytes.length === 0 || bytes.length > 24 * 1024 * 1024)
    throw new ConnectorError('missing_media', false, true);
  const checksum = Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)),
  )
    .map((x) => x.toString(16).padStart(2, '0'))
    .join('');
  const id = crypto.randomUUID(),
    key = w.workspace_id + '/' + w.id + '/' + checksum;
  await env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType: mime } });
  return {
    id,
    name: kind + '-' + w.id + (kind === 'video' ? '.mp4' : '.png'),
    object_key: key,
    mime_type: mime,
    size: bytes.length,
    checksum,
  };
}
export async function executeMarketing(
  env: MarketingEnv,
  jobId: string,
  repo = new MarketingRepository(env),
) {
  const peek = await repo.call<{ type: string } | null>('peek', jobId);
  if (!peek) return null;
  const w = await repo.call<Work>('acquire', jobId);
  if (w.skip) return 0;
  if (w.retry_after) return w.retry_after;
  if (w.input._snapshot) {
    const s = w.input._snapshot as {
      brand: Work['brand'];
      sources: Work['sources'];
      topic: unknown;
      body: string | null;
    };
    w.brand = s.brand;
    w.sources = s.sources;
    w.plan.topic = s.topic;
    w.content = s.body ? { body: s.body } : null;
  }
  const done = (data: Record<string, unknown>) =>
    repo.call('finish', jobId, { lease: w.lease_token, ...data });
  const start = () => repo.call('start', jobId, { lease: w.lease_token });
  try {
    if (w.type === 'marketing.connection_test') {
      const key = await secret(env, w, true);
      if (w.channel.kind === 'meta_page') await new MetaPageAdapter().test(w.channel.config, key);
      else if (w.channel.kind === 'google_sheets')
        await new SheetsAdapter().test(w.channel.config, key);
      else if (w.channel.kind === 'replicate')
        await new ReplicateAdapter().test(w.channel.config, key);
      else throw new ConnectorError('connection_unverified');
      await done({ output: { verified: true } });
    } else if (w.type === 'marketing.source') {
      const result = await new MetaPageAdapter().collect(
        w.channel.config,
        await secret(env, w, true),
        w.watch,
      );
      if (result.items.length)
        await done({
          batch: { items: result.items },
          snapshots: result.snapshots,
          cursor: result.cursor,
          output: { received: result.items.length, scanned: result.scanned },
        });
      else
        await done({
          batch: { items: [] },
          cursor: result.cursor,
          output: { received: 0, scanned: result.scanned },
        });
    } else if (w.type === 'marketing.trends') {
      const ids = w.input.source_ids as string[];
      const { data, error } = await repo.db
        .from('metric_snapshots')
        .select('source_item_id,observed_at,engagement,reach')
        .eq('workspace_id', w.workspace_id)
        .in('source_item_id', ids)
        .order('observed_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      const scores = ids.map((id) => ({
        source_id: id,
        ...trendScore((data ?? []).filter((s) => s.source_item_id === id)),
      }));
      const valid = scores.filter((s) => s.score !== null),
        times = (data ?? []).map((s) => s.observed_at).sort(),
        now = new Date().toISOString();
      await done({
        output: {
          score: valid.length ? valid.reduce((n, s) => n + s.score!, 0) / valid.length : null,
          completeness: valid.length / ids.length,
          window_start: times[0] ?? now,
          window_end: times.at(-1) ?? now,
          reasons: {
            scope: 'observed workspace sources only',
            algorithm: 'engagement-velocity-v1',
            sources: scores,
            retained_snapshots: (data ?? []).length,
            limit: 1000,
          },
        },
      });
    } else if (w.type === 'marketing.sheets') {
      const result = await new SheetsAdapter().write(
        w.channel.config,
        await secret(env, w, true),
        Number(w.input.row_start),
        w.input.rows as unknown[][],
      );
      await done({ output: result });
    } else if (w.type === 'marketing.publish') {
      if (!w.content) throw new ConnectorError('invalid_evidence');
      const adapter = new MetaPageAdapter(),
        token = await secret(env, w, true);
      if (w.external_id) {
        if (!(await adapter.videoReady(w.channel.config, token, w.external_id))) {
          await repo.call('external', jobId, { lease: w.lease_token, external_id: w.external_id });
          return 20;
        }
        await done({
          remote_id: w.external_id,
          remote_url: 'https://www.facebook.com/' + w.external_id,
        });
        return 0;
      }
      if (w.assets.length > 1) throw new ConnectorError('unsupported_media');
      const media = w.assets[0]
        ? { ...(await object(env, w.assets[0])), kind: w.assets[0].kind as 'image' | 'video' }
        : undefined;
      const key = await secret(env, w, true);
      await start();
      const result = await new MetaPageAdapter().publish(
        w.channel.config,
        key,
        w.plan.title + '\n\n' + w.content.body,
        media,
      );
      if (result.pending) {
        await repo.call('external', jobId, { lease: w.lease_token, external_id: result.remote_id });
        return 20;
      }
      await done(result);
    } else if (w.type === 'marketing.metrics') {
      const result = await new MetaPageAdapter().metrics(
        w.channel.config,
        await secret(env, w, true),
        w.plan.remote_id,
      );
      await done({ ...result, output: result });
    } else if (w.type === 'marketing.automation') {
      await automation(env, repo, w);
      await done({ output: { completed: true, template: w.input.template } });
    } else if (w.type === 'marketing.plan') {
      const ai = new EditorialAdapter(),
        key = w.input.task === 'plan.media' && w.input.kind === 'video' ? '' : await secret(env, w),
        input = {
          brand: w.brand,
          sources: w.sources,
          goal: w.plan.goal,
          topic: w.plan.topic,
          body: w.content?.body,
        };
      if (w.input.task === 'plan.media') {
        if (w.input.kind === 'image') {
          const ref = await object(env, w.reference);
          if (!w.input.image_model) throw new ConnectorError('connection_unverified');
          await start();
          const result = await ai.image(
            key,
            String(w.input.image_model),
            String(w.input.prompt),
            ref,
          );
          const asset = await store(env, w, result.bytes, 'image/png', 'image');
          await done({
            asset,
            model: String(w.input.image_model),
            input_tokens: result.input_tokens,
            output_tokens: result.output_tokens,
          });
        } else {
          const adapter = new ReplicateAdapter(),
            token = await secret(env, w, true);
          if (!w.external_id) {
            const ref = await object(env, w.reference);
            const base64 = Buffer.from(ref.bytes).toString('base64');
            await start();
            const id = await adapter.create(
              w.channel.config,
              token,
              String(w.input.prompt),
              'data:' + ref.mime + ';base64,' + base64,
            );
            await repo.call('external', jobId, { lease: w.lease_token, external_id: id });
            return 20;
          }
          const result = await adapter.poll(token, w.external_id);
          if (!result) {
            await repo.call('external', jobId, {
              lease: w.lease_token,
              external_id: w.external_id,
            });
            return 20;
          }
          const bytes = await boundedBytes(result);
          const mime = result.headers.get('content-type')?.split(';')[0];
          if (mime !== 'video/mp4') throw new ConnectorError('unsupported_media', false, true);
          const asset = await store(env, w, bytes, mime, 'video');
          await done({ asset });
        }
      } else {
        await start();
        if (w.input.task === 'plan.research') {
          const result = await ai.research(key, w.provider.model, input);
          assertEvidence(
            result.output.evidence.map((e) => e.source_id),
            w.plan.source_ids,
          );
          for (const e of result.output.evidence) {
            const source = w.sources.find((s) => s.id === e.source_id);
            if (!source?.text.includes(e.quote))
              throw new ConnectorError('invalid_evidence', false, true);
          }
          await done(result);
        } else if (w.input.task === 'plan.write') {
          const result = await ai.write(key, w.provider.model, input);
          assertEvidence(result.output.source_ids, w.plan.source_ids);
          assertFacts(result.output.fact_references, w.brand.approved_facts);
          await done({
            ...result,
            output: {
              ...result.output,
              body: [result.output.hook, result.output.body, result.output.cta]
                .filter(Boolean)
                .join('\n\n'),
            },
          });
        } else if (w.input.task === 'plan.check') {
          if (!w.content) throw new ConnectorError('invalid_evidence');
          const { data, error } = await repo.db
            .from('content_versions')
            .select('content_item_id,body')
            .eq('workspace_id', w.workspace_id)
            .neq('content_item_id', w.plan.content_item_id)
            .order('created_at', { ascending: false })
            .limit(100);
          if (error) throw new Error('corpus_unavailable');
          const deterministic = contentChecks(
            w.content.body,
            (data ?? []).map((c) => ({ id: c.content_item_id, body: c.body })),
            w.brand.approved_facts,
            w.brand.avoid,
          );
          const result = await ai.check(key, w.provider.model, input);
          await done({
            ...result,
            output: {
              ...result.output,
              deterministic,
              body_checksum: await digest(w.content.body),
              checked_at: new Date().toISOString(),
            },
          });
        } else throw new ConnectorError('provider_invalid_output');
      }
    }
  } catch (error) {
    const known = error instanceof ProviderError || error instanceof ConnectorError;
    await repo.call('error', jobId, {
      lease: w.lease_token,
      code: known ? error.code : 'execution_failed',
      retryable: known && error.retryable,
      unknown: known && error.unknownOutcome,
    });
  }
  return 0;
}
async function automation(env: MarketingEnv, repo: MarketingRepository, w: Work) {
  const cfg = w.input.config as {
    watch_id?: string;
    brand_profile_id?: string;
    provider_connection_id?: string;
    goal?: string;
    pipeline_id?: string;
    stage_id?: string;
    keyword?: string;
    stale_days: number;
    max_items: number;
  };
  const query = repo.db;
  const key = (suffix: string) => 'automation:' + w.id + ':' + suffix;
  if (w.input.template === 'source_sync') {
    await repo.command(w.workspace_id, w.actor_id, 'watch.sync', { id: cfg.watch_id }, key('sync'));
    return;
  }
  if (w.input.template === 'daily_content') {
    // Reuse the committed plan after a consumer crash, even if newer sources arrived.
    const { data: previous, error: previousError } = await query
      .from('idempotency_records')
      .select('response')
      .eq('workspace_id', w.workspace_id)
      .eq('key', key('plan'))
      .eq('actor_id', w.actor_id)
      .eq('action', 'marketing.command.plan.create')
      .maybeSingle();
    if (previousError) throw previousError;
    const { data, error } = await query
      .from('source_items')
      .select('id')
      .eq('workspace_id', w.workspace_id)
      .order('created_at', { ascending: false })
      .limit(Math.min(10, cfg.max_items ?? 5));
    if (error) throw error;
    if (!data?.length && !previous?.response) return;
    const plan = previous?.response
      ? (previous.response as unknown as Plan)
      : await repo.command<Plan>(
          w.workspace_id,
          w.actor_id,
          'plan.create',
          {
            title: 'Nội dung ' + w.created_at.slice(0, 10),
            goal: cfg.goal,
            brand_profile_id: cfg.brand_profile_id,
            provider_connection_id: cfg.provider_connection_id,
            source_ids: (data ?? []).map((s) => s.id),
          },
          key('plan'),
        );
    if (env.MARKETING_FLOW) {
      try {
        await env.MARKETING_FLOW.create({
          id: 'marketing-' + plan.id,
          params: { plan_id: plan.id, workspace_id: w.workspace_id, actor_id: w.actor_id },
        });
      } catch {
        const instance = await env.MARKETING_FLOW.get('marketing-' + plan.id);
        await instance.status();
      }
    } else
      await repo.command(
        w.workspace_id,
        w.actor_id,
        'plan.research',
        { id: plan.id, version: plan.version },
        key('research'),
      );
  } else if (w.input.template === 'stale_followup') {
    const { data, error } = await query
      .from('crm_cases')
      .select('id')
      .eq('workspace_id', w.workspace_id)
      .is('deleted_at', null)
      .is('closed_at', null)
      .lt(
        'updated_at',
        new Date(Date.parse(w.created_at) - (cfg.stale_days ?? 7) * 86400000).toISOString(),
      )
      .order('updated_at')
      .limit(Math.min(10, cfg.max_items ?? 5));
    if (error) throw error;
    for (const row of data ?? []) {
      const { data: existing, error: e } = await query
        .from('activities')
        .select('id')
        .eq('workspace_id', w.workspace_id)
        .eq('case_id', row.id)
        .is('completed_at', null)
        .limit(1);
      if (e) throw e;
      if (existing?.length) continue;
      const { error: failure } = await query.rpc('crm_mutate', {
        p_workspace: w.workspace_id,
        p_actor: w.actor_id,
        p_actor_type: 'user',
        p_key_id: null,
        p_action: 'activity.create',
        p_payload: {
          case_id: row.id,
          title: 'Chăm sóc hồ sơ chưa cập nhật',
          due_at: w.created_at,
        },
        p_idempotency_key: key(row.id),
        p_hash: 'a'.repeat(64),
      });
      if (failure) throw failure;
    }
  } else if (w.input.template === 'source_to_case') {
    const { data, error } = await query
      .from('signals')
      .select('id,source_items!inner(text)')
      .eq('workspace_id', w.workspace_id)
      .is('case_id', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    const { data: ws, error: wsError } = await query
      .from('workspaces')
      .select('pack_key')
      .eq('id', w.workspace_id)
      .single();
    if (wsError) throw wsError;
    let count = 0;
    for (const signal of data ?? []) {
      const source = signal.source_items as unknown as { text: string };
      if (
        !source.text.toLocaleLowerCase('vi').includes((cfg.keyword ?? '').toLocaleLowerCase('vi'))
      )
        continue;
      const { error: e } = await query.rpc('crm_mutate', {
        p_workspace: w.workspace_id,
        p_actor: w.actor_id,
        p_actor_type: 'user',
        p_key_id: null,
        p_action: 'signal.convert',
        p_payload: {
          signal_id: signal.id,
          title: source.text.slice(0, 150),
          case_type: ws.pack_key,
          pipeline_id: cfg.pipeline_id,
          stage_id: cfg.stage_id,
        },
        p_idempotency_key: key(signal.id),
        p_hash: 'a'.repeat(64),
      });
      if (e) throw e;
      if (++count >= (cfg.max_items ?? 5)) break;
    }
  }
}
export async function tickMarketing(env: MarketingEnv) {
  const repo = new MarketingRepository(env);
  const schedules = await repo.call<
    {
      id: string;
      lease: string;
      timezone: string;
      interval_minutes: number;
      daily_at: string | null;
    }[]
  >('schedule.claim');
  for (const row of schedules)
    await repo.call('schedule.enqueue', row.id, {
      lease: row.lease,
      next_run_at: nextSchedule(new Date(), row.timezone, row.interval_minutes, row.daily_at),
    });
}
