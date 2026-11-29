import type { Env } from './env';
import type { AppContext } from '@crm/contracts';
import {
  AppError,
  requireScope,
  newApiKey,
  digest,
  assertEvidence,
  assertFacts,
} from '@crm/domain';
import { machineClient } from '@crm/domain/trusted-machine-repository';
import { databaseError } from '@crm/domain/database';
import { seal, unseal } from '@crm/domain/vault';
import { OpenAiAdapter, ProviderError } from '@crm/ai';
function config(env: Env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY)
    throw new AppError(503, 'setup_required', 'Chưa cấu hình backend tích hợp.');
  return {
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: env.SUPABASE_SERVICE_ROLE_KEY,
  };
}
async function call(env: Env, ctx: AppContext, action: string, payload: unknown) {
  if (ctx.actorType !== 'user')
    throw new AppError(403, 'permission_denied', 'Yêu cầu human session.');
  const { data, error } = await machineClient(config(env)).rpc('trusted_integration', {
    p_workspace: ctx.workspaceId,
    p_actor: ctx.actorId,
    p_action: action,
    p_payload: payload,
  });
  databaseError(error);
  return data;
}
function vaultConfig(env: Env) {
  if (!env.VAULT_KEYS || !env.VAULT_ACTIVE_VERSION)
    throw new AppError(503, 'setup_required', 'Chưa cấu hình khóa mã hóa.');
  const keys = JSON.parse(env.VAULT_KEYS) as Record<string, string>;
  if (!keys[env.VAULT_ACTIVE_VERSION])
    throw new AppError(503, 'setup_required', 'Thiếu phiên bản khóa mã hóa.');
  return { keys, version: env.VAULT_ACTIVE_VERSION };
}
export async function createProvider(
  env: Env,
  ctx: AppContext,
  input: { label: string; provider: 'openai'; model: string; secret: string },
) {
  requireScope(ctx, 'content:draft');
  const vault = vaultConfig(env),
    id = crypto.randomUUID();
  const encrypted = await seal(input.secret, vault.keys[vault.version], vault.version, {
    workspaceId: ctx.workspaceId,
    ownerId: ctx.actorId,
    provider: input.provider,
    connectionId: id,
  });
  return call(env, ctx, 'provider.create', {
    connection_id: id,
    label: input.label,
    model: input.model,
    masked_key: '••••' + input.secret.slice(-4),
    ...encrypted,
  });
}
export async function disableProvider(env: Env, ctx: AppContext, id: string) {
  return call(env, ctx, 'provider.disable', { connection_id: id });
}
export async function testProvider(env: Env, ctx: AppContext, id: string) {
  requireScope(ctx, 'content:draft');
  const vault = vaultConfig(env);
  const envelope = (await call(env, ctx, 'provider.test', { connection_id: id })) as {
    ciphertext: string;
    nonce: string;
    key_version: string;
    reservation_id: string;
    model: string;
  };
  let usage: { input_tokens: number | null; output_tokens: number | null } | undefined;
  try {
    const secret = await unseal(envelope, vault.keys, {
      workspaceId: ctx.workspaceId,
      ownerId: ctx.actorId,
      provider: 'openai',
      connectionId: id,
    });
    const testSourceId = crypto.randomUUID();
    const result = await new OpenAiAdapter().analyzeSources({
      secret,
      model: envelope.model,
      pack: 'sales',
      maxTokens: 512,
      brand: {
        audience: 'Người dùng kiểm tra kết nối',
        voice: 'Ngắn gọn',
        approved_facts: ['Đây là bài kiểm tra kết nối.'],
        avoid: [],
      },
      sources: [{ id: testSourceId, text: 'Đây là bài kiểm tra kết nối.' }],
      goal: 'Kiểm tra kết nối: summary chỉ một câu, trả leads/topics/drafts là mảng rỗng.',
    });
    usage = result.usage;
    assertEvidence(
      [
        ...result.analysis.leads.map((x) => x.source_id),
        ...result.analysis.topics.flatMap((x) => x.source_ids),
        ...result.analysis.drafts.flatMap((x) => x.source_ids),
      ],
      [testSourceId],
    );
    for (const draft of result.analysis.drafts)
      assertFacts(draft.fact_references, ['Đây là bài kiểm tra kết nối.']);
    await call(env, ctx, 'provider.settle', {
      connection_id: id,
      reservation_id: envelope.reservation_id,
      outcome: 'success',
      ...usage,
    });
    return { status: 'VERIFIED', usage, latency_ms: result.latencyMs };
  } catch (error) {
    await call(env, ctx, 'provider.settle', {
      connection_id: id,
      reservation_id: envelope.reservation_id,
      outcome: usage
        ? 'unknown'
        : error instanceof ProviderError && error.unknownOutcome
          ? 'unknown'
          : 'failed',
    });
    if (error instanceof AppError) throw error;
    throw new AppError(
      422,
      error instanceof ProviderError ? error.code : 'provider_test_failed',
      'Kiểm tra kết nối thất bại. Hãy kiểm tra key, model và quota.',
    );
  }
}
export async function createBotKey(
  env: Env,
  ctx: AppContext,
  input: { name: string; scopes: string[]; expires_at: string },
) {
  requireScope(ctx, 'settings:write');
  const raw = newApiKey();
  const result = await call(env, ctx, 'key.create', {
    ...input,
    prefix: raw.slice(0, 12),
    digest: await digest(raw),
  });
  return { ...result, api_key: raw };
}
export async function revokeBotKey(env: Env, ctx: AppContext, id: string) {
  return call(env, ctx, 'key.revoke', { id });
}
