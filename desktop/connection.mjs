import { normalizeServer, PiholeApi } from "../chrome-extension/api.mjs";

export function originalDashboard(server) {
  return `${normalizeServer(server)}/admin/`;
}

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function readBlocking(data) {
  if (!["enabled", "disabled", "failed", "unknown"].includes(data.blocking)) return null;
  return { state: data.blocking, timer: count(data.timer) };
}

function readStats({ queries, clients, gravity }) {
  if (count(queries?.total) === null || count(queries?.blocked) === null || queries.blocked > queries.total) {
    return null;
  }
  const { total, blocked } = queries;
  return {
    total, blocked,
    percent: total === 0 ? 0 : blocked / total * 100,
    activeClients: count(clients?.active),
    cached: count(queries.cached),
    forwarded: count(queries.forwarded),
    uniqueDomains: count(queries.unique_domains),
    blocklist: count(gravity?.domains_being_blocked)
  };
}

function readHistory({ history }) {
  if (!Array.isArray(history) || history.length > 1_000) return null;
  const samples = history.flatMap(point => {
    const { timestamp, total, blocked } = point ?? {};
    if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp >= 8.64e12 ||
        count(total) === null || count(blocked) === null || blocked > total) return [];
    return [{ timestamp, total, blocked }];
  });
  return history.length && !samples.length ? null : samples;
}

async function readSnapshot(api) {
  const results = await Promise.allSettled([
    api.request("dns/blocking").then(readBlocking),
    api.request("stats/summary").then(readStats),
    api.request("history").then(readHistory)
  ]);
  const [blocking, stats, history] = results.map(result => result.status === "fulfilled" ? result.value : null);
  if (!blocking && !stats && !history) {
    if (results.some(result => result.reason?.status === 401)) {
      throw new Error("Sign in again. The Pi-hole password was rejected or the session expired.");
    }
    throw new Error("Could not read Pi-hole. Check the server address and dashboard, then try again.");
  }
  return { blocking, stats, history, receivedAt: Date.now() };
}

export class DashboardConnection {
  #api = null;

  async connect(server, password) {
    const api = new PiholeApi(server);
    try {
      if (password) await api.login(password);
      const snapshot = await readSnapshot(api);
      await this.disconnect();
      this.#api = api;
      return snapshot;
    } catch (error) {
      if (api.sid) await api.logout().catch(() => {});
      throw error;
    }
  }

  async refresh() {
    if (!this.#api) throw new Error("Connect to your Pi-hole first.");
    return readSnapshot(this.#api);
  }

  async disconnect() {
    const api = this.#api;
    this.#api = null;
    if (api?.sid) await api.logout().catch(() => {});
  }
}
