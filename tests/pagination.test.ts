import { describe, expect, it } from 'vitest';
import { caseCursorDecode, caseCursorEncode } from '../apps/web/worker/pagination';
describe('CRM page cursors', () => {
  const id = '50000000-0000-4000-8000-000000000001';
  it('supports Vietnamese sort keys and rejects a cursor used with a different sort', () => {
    const cursor = { id, sort: 'title' as const, value: 'Ưu tiên tháng 12' };
    expect(caseCursorDecode(caseCursorEncode(cursor)!, 'title')).toEqual(cursor);
    expect(() => caseCursorDecode(caseCursorEncode(cursor)!, 'updated_at')).toThrow(
      'Trang không hợp lệ',
    );
  });
  it('retains the existing opaque UUID cursor contract for default ordering', () => {
    expect(caseCursorDecode(caseCursorEncode({ id, sort: 'id', value: id })!, 'id')).toEqual({
      id,
      sort: 'id',
      value: id,
    });
    expect(() => caseCursorDecode('malformed', 'title')).toThrow('Trang không hợp lệ');
  });
});
