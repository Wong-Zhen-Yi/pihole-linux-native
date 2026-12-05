import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import { DashboardConnection, originalDashboard } from "../desktop/connection.mjs";
import { groupHistory } from "../desktop/ui/history.mjs";

async function mockPiHole(t) {
  const calls = [];
  const responses = new Map([
    ["POST /api/auth", { session: { valid: true, sid: "mock-session" } }],
    ["GET /api/dns/blocking", { blocking: "disabled", timer: 42 }],
    ["GET /api/stats/summary", {
      queries: { total: 11, blocked: 3, percent_blocked: 27.27, cached: 0, forwarded: 7 },
      clients: { active: 2 }, gravity: { domains_being_blocked: 100 }
    }],
    ["GET /api/history", { history: [{ timestamp: 1796400000, total: 11, blocked: 3 }] }]
  ]);
  const server = createServer(async (request, response) => {
    const key = `${request.method} ${request.url}`;
    let body = "";
    for await (const chunk of request) body += chunk;
    calls.push({ key, body, sid: request.headers["x-ftl-sid"] });
    const value = responses.get(key);
    if (key === "DELETE /api/auth") return response.writeHead(204).end();
    if (typeof value === "number" || value === undefined) return response.writeHead(value ?? 404).end();
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  return { server: `http://127.0.0.1:${server.address().port}`, calls, responses };
}

test("the original dashboard uses the same validated address and its admin path", () => {
  assert.equal(originalDashboard("https://pi.hole:8443/admin/"), "https://pi.hole:8443/admin/");
  assert.throws(() => originalDashboard("file:///example"));
  assert.throws(() => originalDashboard("https://user:password@pi.hole/"));
});

test("the connection reads only aggregate activity and keeps its session private", async t => {
  const { server, calls } = await mockPiHole(t);
  const connection = new DashboardConnection();
  const snapshot = await connection.connect(server, "sample-password");
  assert.deepEqual(snapshot.blocking, { state: "disabled", timer: 42 });
  assert.equal(snapshot.stats.total, 11);
  assert.equal(snapshot.stats.cached, 0);
  assert.equal(snapshot.stats.uniqueDomains, null);
  assert.equal(snapshot.history[0].blocked, 3);
  assert.doesNotMatch(JSON.stringify(snapshot), /mock-session|sample-password/);
  assert.deepEqual(JSON.parse(calls[0].body), { password: "sample-password" });
  assert.deepEqual(new Set(calls.slice(1).map(({ key }) => key)), new Set([
    "GET /api/dns/blocking", "GET /api/stats/summary", "GET /api/history"
  ]));
  assert.ok(calls.slice(1).every(({ sid }) => sid === "mock-session"));
  await connection.disconnect();
  assert.equal(calls.at(-1).key, "DELETE /api/auth");
});

test("an unavailable history panel leaves valid statistics visible and can recover", async t => {
  const { server, responses } = await mockPiHole(t);
  responses.set("GET /api/history", 503);
  const connection = new DashboardConnection();
  const partial = await connection.connect(server, "sample-password");
  assert.equal(partial.stats.total, 11);
  assert.equal(partial.history, null);

  responses.set("GET /api/history", { history: [] });
  const recovered = await connection.refresh();
  assert.deepEqual(recovered.history, []);
  await connection.disconnect();
});

test("a failed login preserves the prior connection", async t => {
  const { server, responses } = await mockPiHole(t);
  const connection = new DashboardConnection();
  await connection.connect(server, "sample-password");
  responses.set("POST /api/auth", 401);
  await assert.rejects(connection.connect(server, "wrong"), /password/i);
  assert.equal((await connection.refresh()).stats.total, 11);
  await connection.disconnect();
});

test("history grouping preserves totals and keeps missing intervals distinct from zero", () => {
  const end = 1796400000;
  const history = [
    { timestamp: end - 1200, total: 40, blocked: 8 },
    { timestamp: end - 600, total: 22, blocked: 10 },
    { timestamp: end, total: 0, blocked: 0 }
  ];
  const { buckets } = groupHistory(history, 6);
  assert.equal(buckets.reduce((sum, bucket) => sum + (bucket?.total ?? 0), 0), 62);
  assert.equal(buckets.reduce((sum, bucket) => sum + (bucket?.blocked ?? 0), 0), 18);
  assert.equal(buckets.at(-1).total, 0);
  assert.equal(buckets[0], null);
});
