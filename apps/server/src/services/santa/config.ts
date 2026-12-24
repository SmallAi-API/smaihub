// Never make global config depend on a network operation or a valid campaign deployment.
export function santaMode(now = Date.now()) {
  if (!process.env.SANTA_DATABASE_URL) return;
  if (process.env.SANTA_MODE === 'archive') return 'archive';
  if (process.env.SANTA_MODE !== 'live') return;
  const start = Date.parse(process.env.SANTA_START_AT || '2026-12-24T00:00:00+08:00');
  const end = Date.parse(process.env.SANTA_END_AT || '2026-12-27T00:00:00+08:00');
  if (!(start < end && now >= start)) return;
  if (now >= end) return 'archive';
  if (process.env.SANTA_API_KEY?.trim()) return 'live';
}
