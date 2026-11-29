// datetime-local contains wall-clock time in the workspace timezone, not the browser timezone.
export function zonedInputToUtc(input: string, timeZone: string): string {
  const target = Date.parse(input + ':00Z');
  if (!Number.isFinite(target)) throw new Error('Ngày giờ không hợp lệ.');
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let candidate = target;
  const wall = (value: number) => {
    const parts = Object.fromEntries(format.formatToParts(value).map((p) => [p.type, p.value]));
    return Date.parse(
      `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
    );
  };
  for (let i = 0; i < 3; i++) candidate += target - wall(candidate);
  if (wall(candidate) !== target)
    throw new Error('Thời gian không tồn tại trong múi giờ workspace.');
  return new Date(candidate).toISOString();
}
