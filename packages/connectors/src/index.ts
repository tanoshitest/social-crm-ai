import Papa from 'papaparse';
import { signalInput, type SignalInput } from '@crm/contracts';
export interface ConnectorManifest {
  connector_key: string;
  version: number;
  capabilities: string[];
  required_permissions: string[];
  allowed_hosts: string[];
  supported_fields: string[];
  auth_type: string;
  rate_limit_policy: string;
  retention_policy: string;
  status: 'DISCONNECTED' | 'UNVERIFIED' | 'VERIFIED';
}
export const manifests: ConnectorManifest[] = [
  {
    connector_key: 'csv',
    version: 1,
    capabilities: ['import'],
    required_permissions: ['signals:write'],
    allowed_hosts: [],
    supported_fields: ['text', 'external_id', 'source_url', 'observed_at'],
    auth_type: 'session',
    rate_limit_policy: '100 rows/request',
    retention_policy: 'workspace',
    status: 'UNVERIFIED',
  },
  {
    connector_key: 'bot',
    version: 1,
    capabilities: ['import'],
    required_permissions: ['signals:write'],
    allowed_hosts: [],
    supported_fields: ['text', 'external_id', 'source_url', 'observed_at'],
    auth_type: 'api_key',
    rate_limit_policy: 'workspace quota',
    retention_policy: 'workspace',
    status: 'UNVERIFIED',
  },
  {
    connector_key: 'meta_pages',
    version: 1,
    capabilities: [],
    required_permissions: ['pages_read_engagement'],
    allowed_hosts: ['graph.facebook.com'],
    supported_fields: [],
    auth_type: 'oauth',
    rate_limit_policy: 'provider',
    retention_policy: 'provider',
    status: 'DISCONNECTED',
  },
];
export function previewCsv(csv: string, mapping: Record<string, string>, namespace: string) {
  if (new TextEncoder().encode(csv).length > 262144)
    throw new Error('CSV tối đa 256 KB; chia nhỏ file.');
  const parsed = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: 'greedy',
  });
  if (parsed.data.length > 100) throw new Error('Tối đa 100 dòng mỗi lần import.');
  const seen = new Set<string>();
  return {
    headers: parsed.meta.fields ?? [],
    parseErrors: parsed.errors.map((e) => ({ row: e.row, message: e.message })),
    rows: parsed.data.map((raw, index) => {
      const candidate = {
        connector_key: 'csv',
        external_namespace: namespace,
        external_id: raw[mapping.external_id],
        text: raw[mapping.text],
        source_url: raw[mapping.source_url] || null,
        observed_at: raw[mapping.observed_at],
        declared_source: 'user_csv',
      };
      const result = signalInput.safeParse(candidate);
      const duplicate = result.success && seen.has(result.data.external_id);
      if (result.success) seen.add(result.data.external_id);
      return {
        row: index + 2,
        data: result.success ? result.data : null,
        duplicate,
        errors: result.success
          ? []
          : result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`),
      };
    }),
  };
}
export function normalizeSignal(input: SignalInput) {
  return {
    ...input,
    text: input.text.trim(),
    verification_status: 'declared' as const,
    collected_at: new Date().toISOString(),
  };
}
export function csvCell(input: unknown) {
  const v = String(input ?? '');
  const safe = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  return '"' + safe.replaceAll('"', '""') + '"';
}
