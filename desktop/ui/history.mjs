export function groupHistory(history, hours) {
  // Pi-hole timestamps each reported interval in seconds.
  const end = Math.max(...history.map(point => point.timestamp));
  const interval = hours === 6 ? 600 : 1_800;
  const limit = end + 600;
  const start = limit - hours * 3_600;
  const buckets = Array(hours * 3_600 / interval).fill(null);
  for (const point of history) {
    const index = Math.floor((point.timestamp - start) / interval);
    if (index < 0 || index >= buckets.length) continue;
    const bucket = buckets[index] ??= { total: 0, blocked: 0 };
    bucket.total += point.total;
    bucket.blocked += point.blocked;
  }
  return { start, end: limit, interval, buckets };
}
