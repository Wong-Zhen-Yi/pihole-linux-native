import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(new URL("../pihole-mcp/package.json", import.meta.url));
const { Client } = require("@modelcontextprotocol/client");
const { StdioClientTransport } = require("@modelcontextprotocol/client/stdio");
const entrypoint = fileURLToPath(new URL("../pihole-mcp/server.mjs", import.meta.url));

async function startClient(t, reply, password = "") {
  const requests = [];
  const api = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = {
      route: `${req.method} ${req.url}`,
      sid: req.headers["x-ftl-sid"],
      body: body ? JSON.parse(body) : undefined
    };
    requests.push(request);
    const { status = 200, headers = {}, data } = reply(request);
    res.writeHead(status, { "Content-Type": "application/json", ...headers });
    res.end(JSON.stringify(data));
  }).listen(0, "127.0.0.1");
  await once(api, "listening");

  const client = new Client({ name: "pihole-mcp-test", version: "1.0.0" });
  t.after(async () => {
    try {
      await client.close();
    } finally {
      await new Promise((resolve) => api.close(resolve));
    }
  });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [entrypoint],
    env: {
      PIHOLE_URL: `http://127.0.0.1:${api.address().port}/admin/`,
      PIHOLE_APP_PASSWORD: password
    }
  });
  await client.connect(transport);
  return { client, requests };
}

test("discovers two read-only tools and returns only the documented data", async (t) => {
  const { client, requests } = await startClient(t, ({ route }) => ({
    data: route === "GET /api/dns/blocking"
      ? { blocking: "disabled", timer: 14.5, took: 0.01 }
      : { queries: { total: 100, blocked: 25, percent_blocked: 25 }, clients: ["private-client"] }
  }));

  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(({ name }) => name).sort(),
    ["pihole_blocking_status", "pihole_stats_summary"]);
  assert.ok(tools.every(({ annotations }) => annotations.readOnlyHint));
  assert.equal(requests.length, 0);

  const stats = await client.callTool({ name: "pihole_stats_summary" });
  assert.deepEqual(stats.structuredContent, { queries: { total: 100, blocked: 25, percent_blocked: 25 } });
  assert.deepEqual(JSON.parse(stats.content[0].text), stats.structuredContent);
  const status = await client.callTool({ name: "pihole_blocking_status" });
  assert.deepEqual(status.structuredContent, { blocking: "disabled", timer: 14.5 });
  assert.deepEqual(requests.map(({ route, sid }) => [route, sid]),
    [["GET /api/stats/summary", undefined], ["GET /api/dns/blocking", undefined]]);
});

test("uses an application password and logs out after each read, including an invalid response", async (t) => {
  const { client, requests } = await startClient(t, ({ route }) => {
    switch (route) {
      case "POST /api/auth": return { data: { session: { valid: true, sid: "test-session" } } };
      case "DELETE /api/auth": return { status: 204 };
      case "GET /api/dns/blocking": return { data: { blocking: "enabled", timer: null } };
      default: return { data: { queries: { total: "unexpected" }, details: "private-data" } };
    }
  }, "test-app-password");

  const status = await client.callTool({ name: "pihole_blocking_status" });
  assert.deepEqual(status.structuredContent, { blocking: "enabled", timer: null });
  const stats = await client.callTool({ name: "pihole_stats_summary" });
  assert.equal(stats.isError, true);
  assert.equal(stats.content[0].text, "Unexpected response from the Pi-hole v6 API.");

  const login = { route: "POST /api/auth", sid: undefined, body: { password: "test-app-password" } };
  const logout = { route: "DELETE /api/auth", sid: "test-session", body: undefined };
  assert.deepEqual(requests, [
    login, { route: "GET /api/dns/blocking", sid: "test-session", body: undefined }, logout,
    login, { route: "GET /api/stats/summary", sid: "test-session", body: undefined }, logout
  ]);
});

test("reports rejected authentication without forwarding the Pi-hole response", async (t) => {
  const { client, requests } = await startClient(t,
    () => ({ status: 401, data: { message: "private-auth-details" } }), "test-app-password");
  const result = await client.callTool({ name: "pihole_stats_summary" });
  assert.equal(result.isError, true);
  assert.equal(result.content[0].text, "Pi-hole returned HTTP 401. Check PIHOLE_APP_PASSWORD.");
  assert.deepEqual(requests.map(({ route }) => route), ["POST /api/auth"]);
});

test("does not follow a redirect from the auth endpoint", async (t) => {
  const { client, requests } = await startClient(t,
    () => ({ status: 307, headers: { Location: "/redirect-target" } }), "test-app-password");
  const result = await client.callTool({ name: "pihole_blocking_status" });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /^Cannot reach the Pi-hole API\./);
  assert.deepEqual(requests.map(({ route }) => route), ["POST /api/auth"]);
});
