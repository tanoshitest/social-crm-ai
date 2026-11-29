// Server adapters. Fixed provider hosts; secrets never travel in URLs or log messages.
import { SignJWT, importPKCS8 } from 'jose';
import type { ChannelConfig, SignalInput } from '@crm/contracts';
import { webhookSignature } from '@crm/contracts';
export class ConnectorError extends Error {
  constructor(
    public code: string,
    public retryable = false,
    public unknownOutcome = false,
  ) {
    super(code);
  }
}
export async function providerRequest(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit = {},
  sideEffect = false,
  timeout = 25000,
): Promise<Response> {
  let r: Response;
  try {
    r = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new ConnectorError('provider_timeout', !sideEffect, sideEffect);
  }
  if (!r.ok) {
    await r.body?.cancel();
    throw new ConnectorError(
      r.status === 401 || r.status === 403
        ? 'provider_unauthorized'
        : r.status === 429
          ? 'provider_rate_limited'
          : 'provider_unavailable',
      r.status === 429 || (!sideEffect && r.status >= 500),
      sideEffect && r.status >= 500,
    );
  }
  return r;
}
const metaBase = (c: ChannelConfig) => {
  if (!/^v\d+\.\d+$/.test(c.graph_version ?? '') || !/^\d{1,40}$/.test(c.page_id ?? ''))
    throw new ConnectorError('connection_unverified');
  return 'https://graph.facebook.com/' + c.graph_version + '/';
};
const bearer = (token: string) => ({ Authorization: 'Bearer ' + token });
export function keywordMatch(value: string, keywords: string[], mode: 'any' | 'all' = 'any') {
  const normalize = (s: string) =>
    s.normalize('NFKC').toLocaleLowerCase('vi').replace(/\s+/g, ' ').trim();
  const text = normalize(value),
    matches = keywords.map((k) => text.includes(normalize(k)));
  return mode === 'all' ? matches.every(Boolean) : matches.some(Boolean);
}
export class MetaPageAdapter {
  constructor(private fetcher: typeof fetch = fetch) {}
  async test(config: ChannelConfig, secret: string) {
    const r = await providerRequest(
      this.fetcher,
      metaBase(config) + config.page_id + '?fields=id,name',
      { headers: bearer(secret) },
    );
    const data = (await r.json()) as { id?: string };
    if (data.id !== config.page_id) throw new ConnectorError('provider_unauthorized');
    return { verified: true };
  }
  async collect(
    config: ChannelConfig,
    secret: string,
    watch: { keywords: string[]; match: 'any' | 'all'; cursor?: string | null },
  ) {
    const query = new URLSearchParams({
      fields:
        'id,message,permalink_url,created_time,reactions.limit(0).summary(true),comments.limit(0).summary(true),shares',
      limit: '100',
    });
    if (watch.cursor) query.set('after', watch.cursor);
    const r = await providerRequest(
      this.fetcher,
      metaBase(config) + config.page_id + '/feed?' + query,
      { headers: bearer(secret) },
    );
    const data = (await r.json()) as {
      data?: {
        id: string;
        message?: string;
        permalink_url?: string;
        created_time: string;
        reactions?: { summary?: { total_count?: number } };
        comments?: { summary?: { total_count?: number } };
        shares?: { count?: number };
      }[];
      paging?: { cursors?: { after?: string }; next?: string };
    };
    if (!Array.isArray(data.data)) throw new ConnectorError('provider_invalid_output');
    const observedAt = new Date().toISOString();
    const matched = data.data.filter(
      (p) => p.message && keywordMatch(p.message, watch.keywords, watch.match),
    );
    const items: SignalInput[] = matched.map((p) => ({
      connector_key: 'bot',
      external_namespace: 'meta-page:' + config.page_id,
      external_id: p.id,
      item_type: 'post',
      text: p.message!.slice(0, 20000),
      source_url: p.permalink_url ?? 'https://www.facebook.com/' + encodeURIComponent(p.id),
      observed_at: observedAt,
      declared_source: 'Meta Page API',
    }));
    // Never follow paging.next: it may contain a token or an untrusted URL.
    return {
      items,
      snapshots: matched.map((p) => {
        const counts = [
          p.reactions?.summary?.total_count,
          p.comments?.summary?.total_count,
          p.shares?.count,
        ];
        return {
          external_namespace: 'meta-page:' + config.page_id,
          external_id: p.id,
          observed_at: observedAt,
          engagement: counts.every((c) => typeof c === 'number' && Number.isFinite(c) && c >= 0)
            ? counts.reduce<number>((a, b) => a + b!, 0)
            : null,
          reach: null,
          raw_metrics: {
            reactions: counts[0] ?? null,
            comments: counts[1] ?? null,
            shares: counts[2] ?? null,
            posted_at: p.created_time,
          },
        };
      }),
      cursor: data.paging?.next ? (data.paging.cursors?.after ?? null) : null,
      scanned: data.data.length,
    };
  }
  async publish(
    config: ChannelConfig,
    secret: string,
    body: string,
    media?: { bytes: Uint8Array; mime: string; kind: 'image' | 'video' },
  ) {
    const base = metaBase(config);
    let path = config.page_id + '/feed';
    let data: BodyInit;
    let headers: Record<string, string> = bearer(secret);
    if (media) {
      const form = new FormData();
      form.set(
        'source',
        new Blob([media.bytes as BlobPart], { type: media.mime }),
        media.kind === 'video' ? 'video.mp4' : 'image.png',
      );
      form.set(media.kind === 'video' ? 'description' : 'caption', body);
      data = form;
      path = config.page_id + (media.kind === 'video' ? '/videos' : '/photos');
    } else {
      data = JSON.stringify({ message: body });
      headers = { ...headers, 'Content-Type': 'application/json' };
    }
    const r = await providerRequest(
      this.fetcher,
      base + path,
      { method: 'POST', headers, body: data },
      true,
      120000,
    );
    let raw: { id?: string; post_id?: string };
    try {
      raw = (await r.json()) as typeof raw;
    } catch {
      throw new ConnectorError('provider_invalid_output', false, true);
    }
    const id = raw.post_id ?? raw.id;
    if (!id || !/^[a-zA-Z0-9_]+$/.test(id))
      throw new ConnectorError('provider_invalid_output', false, true);
    return {
      remote_id: id,
      remote_url: 'https://www.facebook.com/' + id,
      pending: media?.kind === 'video',
    };
  }
  async videoReady(config: ChannelConfig, secret: string, id: string) {
    if (!/^[a-zA-Z0-9_]{1,150}$/.test(id)) throw new ConnectorError('provider_invalid_output');
    const r = await providerRequest(this.fetcher, metaBase(config) + id + '?fields=status', {
      headers: bearer(secret),
    });
    const d = (await r.json()) as {
      status?: { video_status?: string; publishing_phase?: { status?: string } };
    };
    if (d.status?.video_status === 'error')
      throw new ConnectorError('provider_unavailable', false, true);
    return (
      d.status?.video_status === 'ready' &&
      (!d.status.publishing_phase || d.status.publishing_phase.status === 'complete')
    );
  }
  async metrics(config: ChannelConfig, secret: string, postId: string) {
    if (!/^[a-zA-Z0-9_]{1,150}$/.test(postId) || !config.metrics?.length)
      throw new ConnectorError('connection_unverified');
    const q = new URLSearchParams({ metric: config.metrics.join(',') });
    const r = await providerRequest(this.fetcher, metaBase(config) + postId + '/insights?' + q, {
      headers: bearer(secret),
    });
    const raw = (await r.json()) as { data?: { name: string; values?: { value: unknown }[] }[] };
    if (!Array.isArray(raw.data)) throw new ConnectorError('provider_invalid_output');
    const values = Object.fromEntries(
      raw.data.map((d) => [d.name, d.values?.at(-1)?.value ?? null]),
    );
    const number = (name: string | undefined) =>
      name &&
      typeof values[name] === 'number' &&
      Number.isFinite(values[name]) &&
      Number(values[name]) >= 0
        ? Number(values[name])
        : null;
    return {
      raw_metrics: values,
      reach: number(config.reach_metric),
      engagement: number(config.engagement_metric),
    };
  }
}
export class SheetsAdapter {
  constructor(private fetcher: typeof fetch = fetch) {}
  private async token(secret: string) {
    let account: { client_email: string; private_key: string; type: string };
    try {
      account = JSON.parse(secret);
    } catch {
      throw new ConnectorError('provider_unauthorized');
    }
    if (account.type !== 'service_account') throw new ConnectorError('provider_unauthorized');
    const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/spreadsheets' })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.client_email)
      .setAudience('https://oauth2.googleapis.com/token')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(await importPKCS8(account.private_key, 'RS256'));
    const r = await providerRequest(this.fetcher, 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    const raw = (await r.json()) as { access_token?: string };
    if (!raw.access_token) throw new ConnectorError('provider_unauthorized');
    return raw.access_token;
  }
  async test(config: ChannelConfig, secret: string) {
    const token = await this.token(secret);
    await providerRequest(
      this.fetcher,
      'https://sheets.googleapis.com/v4/spreadsheets/' +
        encodeURIComponent(config.spreadsheet_id!) +
        '?fields=spreadsheetId',
      { headers: bearer(token) },
    );
    return { verified: true };
  }
  async write(config: ChannelConfig, secret: string, start: number, rows: unknown[][]) {
    if (!Number.isInteger(start) || start < 2 || !rows.length || rows.length > 100 || !config.sheet)
      throw new ConnectorError('provider_invalid_output');
    const token = await this.token(secret),
      range = "'" + config.sheet + "'!A" + start + ':F' + (start + rows.length - 1);
    const r = await providerRequest(
      this.fetcher,
      'https://sheets.googleapis.com/v4/spreadsheets/' +
        encodeURIComponent(config.spreadsheet_id!) +
        '/values/' +
        encodeURIComponent(range) +
        '?valueInputOption=RAW',
      {
        method: 'PUT',
        headers: { ...bearer(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ range, majorDimension: 'ROWS', values: rows }),
      },
      false,
    );
    // PUT to a reserved exact range is idempotent; RAW prevents formula execution.
    const raw = (await r.json()) as { updatedRange?: string; updatedRows?: number };
    return { range: raw.updatedRange ?? range, rows: raw.updatedRows ?? rows.length };
  }
}
export class ReplicateAdapter {
  constructor(private fetcher: typeof fetch = fetch) {}
  async test(config: ChannelConfig, secret: string) {
    const r = await providerRequest(this.fetcher, 'https://api.replicate.com/v1/account', {
      headers: bearer(secret),
    });
    await r.body?.cancel();
    if (!/^[a-f0-9]{64}$/.test(config.video_version ?? ''))
      throw new ConnectorError('connection_unverified');
    return { verified: true };
  }
  async create(config: ChannelConfig, secret: string, prompt: string, reference: string) {
    if (!/^[a-f0-9]{64}$/.test(config.video_version ?? '') || !config.reference_field)
      throw new ConnectorError('connection_unverified');
    const r = await providerRequest(
      this.fetcher,
      'https://api.replicate.com/v1/predictions',
      {
        method: 'POST',
        headers: { ...bearer(secret), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version: config.video_version,
          input: { ...config.video_parameters, prompt, [config.reference_field]: reference },
        }),
      },
      true,
    );
    let d: { id?: string };
    try {
      d = (await r.json()) as typeof d;
    } catch {
      throw new ConnectorError('provider_invalid_output', false, true);
    }
    if (!d.id || !/^[a-zA-Z0-9_-]{1,150}$/.test(d.id))
      throw new ConnectorError('provider_invalid_output', false, true);
    return d.id;
  }
  async poll(secret: string, id: string) {
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(id)) throw new ConnectorError('provider_invalid_output');
    const r = await providerRequest(
      this.fetcher,
      'https://api.replicate.com/v1/predictions/' + id,
      { headers: bearer(secret) },
    );
    const d = (await r.json()) as { status?: string; output?: unknown };
    if (d.status === 'failed' || d.status === 'canceled')
      throw new ConnectorError('provider_unavailable', false, true);
    if (d.status !== 'succeeded') return null;
    const output = Array.isArray(d.output) ? d.output[0] : d.output;
    if (typeof output !== 'string')
      throw new ConnectorError('provider_invalid_output', false, true);
    const u = new URL(output);
    if (
      u.protocol !== 'https:' ||
      !(u.hostname === 'replicate.delivery' || u.hostname.endsWith('.replicate.delivery'))
    )
      throw new ConnectorError('provider_invalid_output', false, true);
    return providerRequest(this.fetcher, u.toString(), {}, false, 120000);
  }
}
export async function verifyWebhook(
  secret: string,
  timestamp: string,
  body: string,
  signature: string,
  now = Date.now(),
) {
  if (
    !/^\d{10}$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300 ||
    !webhookSignature.safeParse(signature).success
  )
    return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, bytes, new TextEncoder().encode(timestamp + '.' + body));
}
