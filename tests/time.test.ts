import { describe, expect, it } from 'vitest';
import { zonedInputToUtc } from '../apps/web/src/time';
describe('workspace follow-up time', () => {
  it('uses workspace timezone independently of browser timezone', () => {
    expect(zonedInputToUtc('2026-12-01T09:30', 'Asia/Ho_Chi_Minh')).toBe(
      '2026-12-01T02:30:00.000Z',
    );
    expect(zonedInputToUtc('2026-12-01T09:30', 'America/New_York')).toBe(
      '2026-12-01T14:30:00.000Z',
    );
  });
  it('rejects nonexistent daylight-saving time instead of silently moving the follow-up', () => {
    expect(() => zonedInputToUtc('2026-03-08T02:30', 'America/New_York')).toThrow('không tồn tại');
  });
});
