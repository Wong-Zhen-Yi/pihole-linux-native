import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { z } from "zod";

function getOrigin(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username ||
      url.password || url.search || url.hash || !["/", "/admin", "/admin/"].includes(url.pathname)) {
    throw new Error("Set PIHOLE_URL to the Pi-hole dashboard's HTTP or HTTPS address without credentials.");
  }
  return url.origin;
}

const origin = getOrigin(process.env.PIHOLE_URL);
const password = process.env.PIHOLE_APP_PASSWORD;

async function request(path, { method = "GET", sid, body } = {}) {
  const headers = { Accept: "application/json" };
  if (sid) headers["X-FTL-SID"] = sid;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetch(`${origin}/api/${path}`, {
      method,
      headers,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(5000)
    });
  } catch {
    throw new Error("Cannot reach the Pi-hole API. Check PIHOLE_URL, the dashboard port and TLS trust.");
  }

  if (!response.ok || method === "DELETE") {
    await response.body?.cancel().catch(() => {});
    if (!response.ok) {
      const hint = response.status === 401 ? " Check PIHOLE_APP_PASSWORD." : "";
      throw new Error(`Pi-hole returned HTTP ${response.status}.${hint}`);
    }
    return;
  }

  try {
    return await response.json();
  } catch {
    throw new Error("The configured address did not return Pi-hole v6 API JSON.");
  }
}

async function readPiHole(path) {
  if (!password) return request(path);

  const { session } = (await request("auth", { method: "POST", body: { password } })) ?? {};
  if (session?.valid !== true || (session.sid !== null &&
      (typeof session.sid !== "string" || !session.sid))) {
    throw new Error("Pi-hole did not accept the login. Check PIHOLE_APP_PASSWORD.");
  }

  try {
    return await request(path, { sid: session.sid });
  } finally {
    if (session.sid) {
      // Pi-hole expires the session if the dashboard becomes unreachable before logout.
      await request("auth", { method: "DELETE", sid: session.sid }).catch(() => {});
    }
  }
}

function registerReadTool(server, name, description, path, outputSchema) {
  server.registerTool(name, {
    description,
    inputSchema: z.strictObject({}),
    outputSchema,
    annotations: { readOnlyHint: true, openWorldHint: true }
  }, async () => {
    try {
      const result = outputSchema.safeParse(await readPiHole(path));
      if (!result.success) throw new Error("Unexpected response from the Pi-hole v6 API.");
      return {
        structuredContent: result.data,
        content: [{ type: "text", text: JSON.stringify(result.data) }]
      };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error.message }] };
    }
  });
}

serveStdio(() => {
  const server = new McpServer({ name: "pihole", version: "0.1.0" });
  registerReadTool(server, "pihole_blocking_status",
    "Get Pi-hole's current DNS blocking status and seconds until a timed change, if one is pending.",
    "dns/blocking", z.object({
      blocking: z.enum(["enabled", "disabled", "failed", "unknown"]),
      timer: z.number().nonnegative().nullable()
    }));
  registerReadTool(server, "pihole_stats_summary",
    "Get aggregate Pi-hole DNS query counts and the blocked percentage.",
    "stats/summary", z.object({
      queries: z.object({
        total: z.int().nonnegative(),
        blocked: z.int().nonnegative(),
        percent_blocked: z.number().nonnegative()
      })
    }));
  return server;
});
