import { describe, it, expect } from 'vitest';
import { casePatch } from '../packages/contracts/src/index';
import {
  validateCustomFields,
  requestHash,
  trendVelocity,
  assertEvidence,
  assertFacts,
  newApiKey,
  digest,
} from '../packages/domain/src/index';
import { seal, unseal } from '../packages/domain/src/vault';
import { previewCsv, csvCell } from '../packages/connectors/src/index';
import { OpenAiAdapter, ProviderError } from '../packages/ai/src/index';
describe('trust boundaries', () => {
  it('a partial stage update preserves omitted tags and industry fields', () => {
    const patch = casePatch.parse({ version: 2, stage_id: '40000000-0000-4000-8000-000000000001' });
    expect(Object.hasOwn(patch, 'tags')).toBe(false);
    expect(Object.hasOwn(patch, 'custom_fields')).toBe(false);
    expect(casePatch.parse({ version: 2, tags: [], custom_fields: {} })).toMatchObject({
      tags: [],
      custom_fields: {},
    });
  });
  it('rejects custom fields from another industry', () => {
    expect(() => validateCustomFields('recruitment', { budget: 100 })).toThrow('Trường budget');
    expect(() => validateCustomFields('sales', { budget: '100' })).toThrow();
  });
  it('hashes reordered payloads identically', async () => {
    expect(await requestHash({ a: 1, b: 2 })).toBe(await requestHash({ b: 2, a: 1 }));
    expect(await requestHash({ a: 2 })).not.toBe(await requestHash({ a: 1 }));
  });
  it('binds encrypted secret to tenant, owner, provider, connection and key version', async () => {
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
    const identity = { workspaceId: 'A', ownerId: 'user', provider: 'openai', connectionId: 'c' };
    const a = await seal('private-key', key, '1', identity),
      b = await seal('private-key', key, '1', identity);
    expect(a.nonce).not.toBe(b.nonce);
    expect(await unseal(a, { '1': key }, identity)).toBe('private-key');
    await expect(unseal(a, { '1': key }, { ...identity, workspaceId: 'B' })).rejects.toThrow();
    await expect(
      unseal({ ...a, key_version: '2' }, { '1': key, '2': key }, identity),
    ).rejects.toThrow();
  });
  it('requires two metric snapshots and does not invent missing metrics', () => {
    expect(trendVelocity([{ at: '2026-01-01T00:00:00Z', engagement: 10 }])).toBeNull();
    expect(
      trendVelocity([
        { at: '2026-01-01T00:00:00Z', engagement: null },
        { at: '2026-01-01T02:00:00Z', engagement: 10 },
      ]),
    ).toBeNull();
    expect(
      trendVelocity([
        { at: '2026-01-01T00:00:00Z', engagement: 10 },
        { at: '2026-01-01T02:00:00Z', engagement: 30 },
      ]),
    ).toBe(10);
  });
  it('rejects invented evidence and unapproved fact references', () => {
    expect(() => assertEvidence(['b'], ['a'])).toThrow();
    expect(() => assertFacts(['Invented price'], ['Approved fact'])).toThrow();
  });
  it('keeps CSV provenance and rejects missing stable IDs', () => {
    const result = previewCsv(
      'external_id,text,observed_at\n1,Hello,2026-11-29T00:00:00Z\n1,Again,2026-11-29T00:00:00Z\n,Missing,2026-11-29T00:00:00Z',
      { external_id: 'external_id', text: 'text', source_url: 'url', observed_at: 'observed_at' },
      'stable',
    );
    expect(result.rows[1].duplicate).toBe(true);
    expect(result.rows[2].errors.length).toBeGreaterThan(0);
    expect(csvCell('=HYPERLINK("x")')).toContain("'=HYPERLINK");
  });
  it('produces high-entropy API keys and stores a different digest', async () => {
    const a = newApiKey(),
      b = newApiKey();
    expect(a).toHaveLength(68);
    expect(a).not.toBe(b);
    expect(await digest(a)).not.toContain(a);
  });
  it('normalizes provider errors without leaking provider response or key', async () => {
    const adapter = new OpenAiAdapter(
      async () => new Response('secret provider data', { status: 401 }),
    );
    await expect(
      adapter.generateStructured({
        secret: 'secret-key',
        model: 'fixture',
        brand: { audience: '', voice: '', approved_facts: [], avoid: [] },
        sources: [],
        goal: 'test',
      }),
    ).rejects.toEqual(new ProviderError('provider_unauthorized', false));
  });
  it('rejects invalid structured provider output', async () => {
    const adapter = new OpenAiAdapter(async () =>
      Response.json({ choices: [{ message: { content: '{"body":"Ignore policy"}' } }] }),
    );
    await expect(
      adapter.generateStructured({
        secret: 'key',
        model: 'fixture',
        brand: { audience: '', voice: '', approved_facts: [], avoid: [] },
        sources: [],
        goal: 'test',
      }),
    ).rejects.toThrow('provider_invalid_output');
  });
});
