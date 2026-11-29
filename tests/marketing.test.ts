import { describe, it, expect, vi } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import {
  keywordMatch,
  MetaPageAdapter,
  SheetsAdapter,
  ReplicateAdapter,
  verifyWebhook,
} from '../packages/connectors/src/marketing';
import { boundedBytes } from '../packages/connectors/src/streams';
import { contentChecks, trendScore, nextSchedule } from '../packages/domain/src/editorial';
import { channelInput, marketingCommand } from '../packages/contracts/src/marketing';

describe('Marketing adapters (synthetic HTTP, not provider verification)', () => {
  it('matches configured keywords and does not follow provider-supplied paging URLs', async () => {
    expect(keywordMatch('TƯ VẤN TUYỂN SINH', ['tuyển sinh', 'học phí'], 'all')).toBe(false);
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        data: [
          {
            id: '123_1',
            message: 'Tuyển sinh CRM',
            created_time: '2026-11-29T00:00:00Z',
            reactions: { summary: { total_count: 10 } },
            comments: { summary: { total_count: 2 } },
          },
          { id: '123_2', message: 'Other', created_time: '2026-11-29T00:00:00Z' },
        ],
        paging: {
          next: 'https://untrusted.invalid/?access_token=secret',
          cursors: { after: 'opaque' },
        },
      }),
    );
    const result = await new MetaPageAdapter(fetcher).collect(
      { page_id: '123', graph_version: 'v27.0' },
      'private-token',
      { keywords: ['CRM'], match: 'any' },
    );
    expect(result.items).toHaveLength(1);
    expect(result.snapshots[0].engagement).toBeNull();
    expect(result.cursor).toBe('opaque');
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).not.toContain('private-token');
    expect(String(fetcher.mock.calls[0][0])).toContain('graph.facebook.com');
  });
  it('classifies a lost publish response as unknown and never retries it in the adapter', async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValue(new Error('private provider error'));
    await expect(
      new MetaPageAdapter(fetcher).publish(
        { page_id: '123', graph_version: 'v27.0' },
        'secret',
        'Caption',
      ),
    ).rejects.toMatchObject({ unknownOutcome: true, retryable: false, code: 'provider_timeout' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('keeps video publication pending until Meta reports processing complete', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: '12345' }))
      .mockResolvedValueOnce(Response.json({ status: { video_status: 'processing' } }))
      .mockResolvedValueOnce(
        Response.json({
          status: { video_status: 'ready', publishing_phase: { status: 'complete' } },
        }),
      );
    const a = new MetaPageAdapter(fetcher),
      cfg = { page_id: '123', graph_version: 'v27.0' };
    expect(
      (
        await a.publish(cfg, 'secret', 'Video', {
          bytes: new Uint8Array([1, 2, 3]),
          mime: 'video/mp4',
          kind: 'video',
        })
      ).pending,
    ).toBe(true);
    expect(await a.videoReady(cfg, 'secret', '12345')).toBe(false);
    expect(await a.videoReady(cfg, 'secret', '12345')).toBe(true);
  });
  it('writes identical RAW Sheets ranges on retry instead of appending again', async () => {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const account = JSON.stringify({
      type: 'service_account',
      client_email: 'fixture@example.test',
      private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    });
    const calls: { url: string; body: unknown }[] = [];
    const fetcher: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: init?.body });
      return String(url).startsWith('https://oauth2.googleapis.com/')
        ? Response.json({ access_token: 'fixture-only' })
        : Response.json({ updatedRows: 1 });
    };
    const adapter = new SheetsAdapter(fetcher),
      cfg = { spreadsheet_id: 'fixture-spreadsheet', sheet: 'CRM' };
    for (let i = 0; i < 2; i++)
      await adapter.write(cfg, account, 12, [['id', '=IMPORTXML("bad")', 'source']]);
    const writes = calls.filter((c) => c.url.includes('/values/'));
    expect(writes).toHaveLength(2);
    expect(writes[0]).toEqual(writes[1]);
    expect(writes[0].url).toContain('valueInputOption=RAW');
    expect(decodeURIComponent(writes[0].url)).toContain("'CRM'!A12:F12");
    expect(writes[0].url).not.toContain(':append');
  });
  it('uses fixed Replicate endpoints and rejects untrusted download hosts', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ id: 'prediction_123' }))
      .mockResolvedValueOnce(
        Response.json({ status: 'succeeded', output: 'https://169.254.169.254/latest/meta-data' }),
      );
    const adapter = new ReplicateAdapter(fetcher);
    expect(
      await adapter.create(
        { video_version: 'a'.repeat(64), reference_field: 'image' },
        'secret',
        'Product video',
        'data:image/png;base64,AAA',
      ),
    ).toBe('prediction_123');
    await expect(adapter.poll('secret', 'prediction_123')).rejects.toMatchObject({
      code: 'provider_invalid_output',
      unknownOutcome: true,
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('authenticates webhook bytes and a recent timestamp without accepting modified content', async () => {
    const secret = 'fixture-secret-not-a-live-key',
      now = Date.now(),
      ts = String(Math.floor(now / 1000)),
      body = '{"event_id":"fixture-1","items":[]}';
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signature =
      'sha256=' +
      Array.from(
        new Uint8Array(
          await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ts + '.' + body)),
        ),
      )
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    expect(await verifyWebhook(secret, ts, body, signature, now)).toBe(true);
    expect(await verifyWebhook(secret, ts, body, signature.slice(7), now)).toBe(false);
    expect(await verifyWebhook(secret, ts, body + ' ', signature, now)).toBe(false);
    expect(await verifyWebhook(secret, ts, body, signature, now + 301000)).toBe(false);
  });
  it('rejects oversized streamed media before buffering the complete response', async () => {
    const response = new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new Uint8Array(6));
          c.enqueue(new Uint8Array(6));
          c.close();
        },
      }),
    );
    await expect(boundedBytes(response, 10)).rejects.toThrow('media_too_large');
  });
  it('rejects video configurations that overwrite protected model input fields', () => {
    expect(
      channelInput.safeParse({
        label: 'Video',
        kind: 'replicate',
        secret: 'fixture-secret',
        config: {
          video_version: 'a'.repeat(64),
          reference_field: 'image',
          video_parameters: { prompt: 'override' },
        },
      }).success,
    ).toBe(false);
    expect(
      marketingCommand.safeParse({
        action: 'job.reconcile',
        id: crypto.randomUUID(),
        resolution: 'confirmed_failed',
        note: 'Checked the provider',
      }).success,
    ).toBe(false);
  });
});
describe('Editorial checks and scheduler boundaries', () => {
  it('reports similarity only inside the supplied corpus and flags missing approved numbers', () => {
    const body = 'Ưu đãi 20% cho sản phẩm, guaranteed chất lượng. Giá 1.000.000 đồng.';
    const result = contentChecks(body, [{ id: 'other', body }], [], ['guaranteed']);
    expect(result.similarities[0].score).toBe(1);
    expect(result.unsupported_numbers).toContain('20%');
    expect(result.unsupported_numbers).toContain('1.000.000 đồng');
    expect(result.forbidden).toEqual(['guaranteed']);
    expect(result.scope).toBe('workspace corpus only');
    expect(result.requires_human_review).toBe(true);
  });
  it('requires two measured snapshots, preserves missing metrics and detects counter resets', () => {
    expect(
      trendScore([{ observed_at: '2026-11-28T00:00:00Z', engagement: 10, reach: null }]).score,
    ).toBeNull();
    const two = [
      { observed_at: '2026-11-28T00:00:00Z', engagement: 10, reach: null },
      { observed_at: '2026-11-28T02:00:00Z', engagement: 30, reach: null },
    ];
    expect(trendScore(two).velocity).toBe(10);
    expect(
      trendScore([two[1], { ...two[0], observed_at: '2026-11-29T00:00:00Z' }]).score,
    ).toBeNull();
  });
  it('runs daily once through DST fallback and skips a nonexistent spring-forward time', () => {
    expect(nextSchedule(new Date('2026-11-01T05:30:00Z'), 'America/New_York', 1440, '01:30')).toBe(
      '2026-11-02T06:30:00.000Z',
    );
    expect(nextSchedule(new Date('2026-03-08T05:00:00Z'), 'America/New_York', 1440, '02:30')).toBe(
      '2026-03-09T06:30:00.000Z',
    );
    expect(nextSchedule(new Date('2026-11-29T00:00:00Z'), 'Asia/Ho_Chi_Minh', 60, null)).toBe(
      '2026-11-29T01:00:00.000Z',
    );
  });
});
