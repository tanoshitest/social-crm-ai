import { industryPacks, type AppContext, type Scope } from '@crm/contracts';
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
  }
}
export function requireScope(context: AppContext, scope: Scope) {
  if (!context.effectiveScopes.includes(scope))
    throw new AppError(403, 'permission_denied', 'Bạn chưa được cấp quyền thực hiện thao tác này.');
}
export function validateCustomFields(packKey: string, fields: Record<string, unknown>) {
  const pack = industryPacks.find((p) => p.key === packKey);
  if (!pack) throw new AppError(422, 'invalid_pack', 'Bộ cấu hình ngành không hợp lệ.');
  for (const [key, value] of Object.entries(fields)) {
    if (!Object.hasOwn(pack.fields, key) || (value !== null && typeof value !== pack.fields[key]))
      throw new AppError(422, 'invalid_custom_field', `Trường ${key} không hợp lệ.`);
  }
}
export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
export function normalizePhone(phone: string) {
  const v = phone.replace(/[\s().-]/g, '');
  return v.startsWith('00') ? '+' + v.slice(2) : v;
}
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))),
  )
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');
}
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return (
    '{' +
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
      .join(',') +
    '}'
  );
}
export async function requestHash(value: unknown) {
  return digest(canonical(value));
}
export function newApiKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return (
    'crm_' +
    Array.from(bytes)
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}
export function cursorEncode(id: string) {
  return btoa(id);
}
export function cursorDecode(cursor: string | undefined) {
  if (!cursor) return undefined;
  try {
    const v = atob(cursor);
    if (!/^[0-9a-f-]{36}$/i.test(v)) throw new Error();
    return v;
  } catch {
    throw new AppError(422, 'invalid_cursor', 'Cursor không hợp lệ.');
  }
}
export function trendVelocity(snapshots: { at: string; engagement: number | null }[]) {
  const valid = snapshots
    .filter((s) => s.engagement !== null)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  if (valid.length < 2) return null;
  const a = valid[0],
    b = valid[valid.length - 1];
  const hours = (Date.parse(b.at) - Date.parse(a.at)) / 3600000;
  return hours > 0 ? Math.max(0, (b.engagement! - a.engagement!) / hours) : null;
}
export const retryDelay = (attempt: number, random = Math.random) =>
  Math.min(3600, 2 ** Math.min(attempt, 10) * 5) + Math.floor(random() * 10);
export function assertEvidence(ids: string[], allowed: string[]) {
  if (ids.some((id) => !allowed.includes(id)))
    throw new AppError(422, 'invalid_evidence', 'AI trả về nguồn không nằm trong tập đầu vào.');
}
export function assertFacts(references: string[], approved: string[]) {
  if (references.some((f) => !approved.includes(f)))
    throw new AppError(
      422,
      'invalid_facts',
      'AI tham chiếu thông tin thương hiệu chưa được duyệt.',
    );
}
