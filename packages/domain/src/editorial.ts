// Deterministic checks are independent of model assessments. Neither certifies global originality.
export function contentChecks(
  body: string,
  corpus: { id: string; body: string }[],
  facts: string[],
  avoid: string[],
) {
  const normalize = (s: string) =>
    s
      .normalize('NFKC')
      .toLocaleLowerCase('vi')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const grams = (s: string) => {
    const words = normalize(s).split(' ');
    return new Set(words.slice(0, -3).map((_, i) => words.slice(i, i + 4).join(' ')));
  };
  const a = grams(body);
  const similarities = corpus
    .map((c) => {
      const b = grams(c.body),
        union = new Set([...a, ...b]);
      return {
        content_id: c.id,
        score: union.size ? [...a].filter((g) => b.has(g)).length / union.size : 0,
      };
    })
    .filter((x) => x.score >= 0.25)
    .sort((x, y) => y.score - x.score)
    .slice(0, 10);
  const forbidden = avoid.filter((x) => normalize(x) && normalize(body).includes(normalize(x)));
  const unsupportedNumbers = [
    ...new Set(
      body.match(
        /\d[\d.,]*\s*(?:%|đồng|vnd|usd|triệu|tỷ|nghìn|ngàn|tháng|năm|đ)(?=$|[\s.,;:!?])/giu,
      ) ?? [],
    ),
  ].filter((s) => !facts.some((f) => normalize(f).includes(normalize(s))));
  return {
    algorithm: 'local-4gram-jaccard-v1',
    corpus_size: corpus.length,
    similarities,
    forbidden,
    unsupported_numbers: unsupportedNumbers,
    requires_human_review: true,
    scope: 'workspace corpus only',
  };
}
export function trendScore(
  snapshots: { observed_at: string; engagement: number | null; reach: number | null }[],
) {
  const valid = snapshots
    .filter((s) => s.engagement !== null && Number.isFinite(s.engagement))
    .sort((a, b) => Date.parse(a.observed_at) - Date.parse(b.observed_at));
  if (valid.length < 2)
    return {
      score: null,
      velocity: null,
      completeness: valid.length / 2,
      version: 'engagement-velocity-v1',
      reason: 'At least two measured snapshots required',
    };
  const first = valid[0],
    last = valid.at(-1)!,
    hours = (Date.parse(last.observed_at) - Date.parse(first.observed_at)) / 3600000;
  if (hours <= 0 || last.engagement! < first.engagement!)
    return {
      score: null,
      velocity: null,
      completeness: 0,
      version: 'engagement-velocity-v1',
      reason: 'Invalid or reset measurement window',
    };
  const velocity = (last.engagement! - first.engagement!) / hours;
  return {
    score: Math.min(100, Math.log1p(velocity) * 15),
    velocity,
    completeness: Math.min(1, valid.length / 4),
    version: 'engagement-velocity-v1',
    reason: 'Observed source set only; not a Facebook-wide trend',
    window_start: first.observed_at,
    window_end: last.observed_at,
  };
}
export function nextSchedule(
  now: Date,
  timezone: string,
  intervalMinutes: number,
  dailyAt: string | null,
) {
  if (!dailyAt) return new Date(now.getTime() + intervalMinutes * 60000).toISOString();
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const current = Object.fromEntries(formatter.formatToParts(now).map((x) => [x.type, x.value]));
  const day = (p: Record<string, string>) => p.year + '-' + p.month + '-' + p.day;
  const tomorrow = current.hour + ':' + current.minute >= dailyAt;
  // Search real instants: DST gaps are skipped, repeated hours fire only at the next matching instant.
  for (let minutes = 1; minutes <= 2880; minutes++) {
    const candidate = new Date(Math.floor(now.getTime() / 60000) * 60000 + minutes * 60000);
    const p = Object.fromEntries(formatter.formatToParts(candidate).map((x) => [x.type, x.value]));
    if (p.hour + ':' + p.minute === dailyAt && (!tomorrow || day(p) > day(current)))
      return candidate.toISOString();
  }
  throw new Error('Invalid schedule');
}
