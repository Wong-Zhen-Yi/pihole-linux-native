const profile = [
  52, 47, 60, 71, 64, 80, 59, 45, 40, 36, 45, 31,
  39, 33, 29, 35, 52, 72, 110, 123, 103, 143, 115, 95,
  111, 91, 104, 83, 140, 166, 120, 130, 102, 112, 94, 123,
  151, 134, 116, 183, 160, 137, 108, 123, 93, 117, 98, 110
];

export function demoSnapshot() {
  const end = new Date(2026, 11, 4, 17).getTime() / 1000;
  const history = profile.flatMap((height, halfHour) => [0.86, 1.13, 1].map((variation, third) => {
    const total = Math.round(height * variation * 1.7);
    return {
      timestamp: end - (144 - halfHour * 3 - third) * 600,
      total,
      blocked: Math.round(total * (0.18 + ((halfHour * 7 + third * 5) % 13) / 100))
    };
  }));
  const total = history.reduce((sum, point) => sum + point.total, 0);
  const blocked = history.reduce((sum, point) => sum + point.blocked, 0);
  return {
    blocking: { state: "enabled", timer: null },
    stats: {
      total, blocked, percent: blocked / total * 100, activeClients: 12,
      cached: 7_401, forwarded: 8_925, uniqueDomains: 1_438, blocklist: 189_246
    },
    history,
    receivedAt: end * 1000
  };
}
