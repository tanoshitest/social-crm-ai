import { z } from 'zod';
import { uuid } from '@crm/contracts';
import { AppError, cursorDecode, cursorEncode } from '@crm/domain';
const sortSchema = z.enum(['id', 'title', 'updated_at']);
export type CaseSort = z.infer<typeof sortSchema>;
const cursorSchema = z.object({ sort: sortSchema, id: uuid, value: z.string().max(500) }).strict();
export function caseCursorDecode(value: string | undefined, sort: CaseSort) {
  if (!value) return null;
  if (sort === 'id') {
    const id = cursorDecode(value);
    return { sort, id, value: id };
  }
  try {
    if (value.length > 4096) throw new Error('invalid');
    const bytes = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
    const result = cursorSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    if (result.sort !== sort) throw new Error('invalid');
    if (sort === 'updated_at' && !Number.isFinite(Date.parse(result.value)))
      throw new Error('invalid');
    return result;
  } catch {
    throw new AppError(422, 'invalid_cursor', 'Trang không hợp lệ. Hãy quay về trang đầu.');
  }
}
export function caseCursorEncode(cursor: { sort: CaseSort; id: string; value: string } | null) {
  if (!cursor) return null;
  return cursor.sort === 'id'
    ? cursorEncode(cursor.id)
    : btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(cursor))));
}
export function caseSort(value: string | undefined) {
  return sortSchema.parse(value ?? 'id');
}
