import { demoSnapshot } from "./demo.mjs";
import { groupHistory } from "./history.mjs";

const element = id => document.getElementById(id);
const text = (id, value) => { element(id).textContent = value; };
const numbers = new Intl.NumberFormat();
const shortNumbers = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const percent = new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 1 });
const rangeButtons = [...document.querySelectorAll("[data-hours]")];
const viewButtons = [...document.querySelectorAll("[data-view]")];
const originalButtons = [...document.querySelectorAll("[data-original]")];
const bridge = window.overview;

let mode = "loading";
let view = "overview";
let server = "";
let snapshot;
let hours = 24;
let busy = false;

function message(id, value = "") {
  text(id, value);
  element(id).hidden = !value;
}

function switchView(next) {
  view = next;
  for (const button of viewButtons) {
    const selected = button.dataset.view === next;
    element(button.dataset.view).hidden = !selected;
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  element(`${next}-title`).focus();
}

function drawHistory(history) {
  for (const button of rangeButtons) {
    button.setAttribute("aria-pressed", String(Number(button.dataset.hours) === hours));
    button.disabled = !history?.length;
  }
  for (const id of ["chart", "chart-legend"]) element(id).hidden = !history?.length;
  if (!history?.length) {
    text("chart-caption", "Queries over time");
    message("chart-empty", history ? "No query history in the current window." : "Query history is unavailable.");
    return;
  }

  message("chart-empty");
  const { start, end, interval, buckets } = groupHistory(history, hours);
  text("chart-caption", `${interval / 60}-minute intervals · local time`);
  const peak = Math.max(0, ...buckets.map(bucket => bucket?.total ?? 0));
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(1, peak / 4)));
  const step = Math.ceil(peak / 4 / magnitude) * magnitude || 1;
  const scale = step * 4;
  const plot = element("plot");
  plot.style.setProperty("--buckets", buckets.length);
  const bars = buckets.map((bucket, index) => {
    const bar = document.createElement("span");
    if (bucket) {
      bar.className = "bar";
      bar.style.setProperty("--total", `${bucket.total / scale * 100}%`);
      bar.style.setProperty("--blocked", `${bucket.total ? bucket.blocked / bucket.total * 100 : 0}%`);
      const time = clock.format(new Date((start + index * interval) * 1000));
      bar.title = `${time} · ${numbers.format(bucket.total)} queries · ${numbers.format(bucket.blocked)} blocked`;
    }
    return bar;
  });
  plot.replaceChildren(...bars);
  const totals = buckets.reduce((sums, bucket) => ({
    total: sums.total + (bucket?.total ?? 0), blocked: sums.blocked + (bucket?.blocked ?? 0)
  }), { total: 0, blocked: 0 });
  plot.setAttribute("aria-label", `Query activity in the last ${hours} hours ending at ${clock.format(new Date(end * 1000))}. ${numbers.format(totals.total)} queries, ${numbers.format(totals.blocked)} blocked.`);

  const tick = label => Object.assign(document.createElement("span"), { textContent: label });
  element("chart-y").replaceChildren(...[4, 3, 2, 1, 0].map(value => tick(shortNumbers.format(value * step))));
  const block = (end - start) / 4;
  element("chart-x").replaceChildren(...[0, 1, 2, 3, 4].map(value => tick(clock.format(new Date((start + value * block) * 1000)))));
}

function render() {
  const viewingData = mode === "demo" || mode === "live";
  document.querySelector(".rail").dataset.mode = mode;
  text("source-name", mode === "demo" ? "Demo workspace" : server ? new URL(server).host : "Pi-hole");
  text("source-detail", { loading: "Loading workspace", demo: "Sample data", ready: "Disconnected", live: "Desktop connected" }[mode]);
  text("overview-source", mode === "demo" ? "Sample query activity from a demo Pi-hole." : "Query activity and filtering for your Pi-hole.");
  element("workspace").hidden = !viewingData;
  element("empty-overview").hidden = mode !== "ready";
  element("refresh").hidden = mode !== "live";
  element("disconnect-panel").hidden = mode !== "live";
  if (!viewingData) return;

  for (const [id, value] of Object.entries({
    total: snapshot.stats?.total, blocked: snapshot.stats?.blocked,
    "active-clients": snapshot.stats?.activeClients,
    cached: snapshot.stats?.cached, forwarded: snapshot.stats?.forwarded,
    "unique-domains": snapshot.stats?.uniqueDomains, blocklist: snapshot.stats?.blocklist
  })) text(id, value == null ? "—" : numbers.format(value));
  text("percent", snapshot.stats ? percent.format(snapshot.stats.percent / 100) : "—");

  const blocking = snapshot.blocking;
  const state = blocking?.state;
  const timedPause = state === "disabled" && blocking.timer > 0;
  element("blocking-state").dataset.state = state ?? "unavailable";
  text("blocking-state", timedPause ? "Paused" : ({ enabled: "Enabled", disabled: "Disabled", failed: "Failed", unknown: "Unknown" })[state] ?? "Unavailable");
  message("blocking-timer", timedPause ? `${numbers.format(blocking.timer)} seconds remaining at last refresh.` : "");
  element("updated").hidden = mode === "demo";
  text("updated", `Updated ${clock.format(new Date(snapshot.receivedAt))} local time`);
  drawHistory(snapshot.history);
}

async function action(messageId, operation) {
  if (busy) return;
  busy = true;
  message(messageId);
  const controls = [...originalButtons, element("refresh"), element("connect"), element("disconnect"), element("show-demo")];
  for (const control of controls) control.disabled = true;
  try {
    await operation();
  } catch (error) {
    message(messageId, error.message);
  } finally {
    for (const control of controls) control.disabled = false;
    busy = false;
  }
}

async function invoke(command, ...args) {
  let result;
  try {
    result = await bridge[command](...args);
  } catch {
    throw new Error("The desktop connection stopped responding. Reopen the app and try again.");
  }
  if (result.error) throw new Error(result.error);
  return result.value;
}

function showDemo() {
  mode = "demo";
  snapshot = demoSnapshot();
  hours = 24;
  message("overview-message");
  render();
}

for (const button of viewButtons) button.addEventListener("click", () => {
  if (button.dataset.view !== view) switchView(button.dataset.view);
});
for (const button of originalButtons) button.addEventListener("click", () => action(`${view}-message`, () => {
  const draft = view === "connection" ? element("server").value.trim() : undefined;
  return invoke("original", draft);
}));
for (const button of rangeButtons) button.addEventListener("click", () => {
  hours = Number(button.dataset.hours);
  drawHistory(snapshot.history);
});

element("setup-connection").addEventListener("click", () => switchView("connection"));
element("connection-form").addEventListener("submit", event => {
  event.preventDefault();
  void action("connection-message", async () => {
    const result = await invoke("connect", element("server").value, element("password").value);
    element("password").value = "";
    element("server").value = result.server;
    server = result.server;
    snapshot = result.snapshot;
    mode = "live";
    message("overview-message");
    if (!result.saved) message("connection-message", "Connected for this session. The address will not be kept.");
    render();
    switchView("overview");
  });
});

element("show-demo").addEventListener("click", () => action("connection-message", async () => {
  await invoke("disconnect");
  element("password").value = "";
  showDemo();
  switchView("overview");
}));

element("disconnect").addEventListener("click", () => action("connection-message", async () => {
  await invoke("disconnect");
  element("password").value = "";
  snapshot = null;
  mode = "ready";
  message("overview-message");
  render();
  element("server").focus();
}));

function refresh() {
  if (mode !== "live" || view !== "overview") return;
  void action("overview-message", async () => {
    snapshot = await invoke("refresh");
    render();
  });
}

element("refresh").addEventListener("click", refresh);
document.addEventListener("keydown", event => {
  if (event.key !== "F5" && !((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "r")) return;
  event.preventDefault();
  refresh();
});

await action("overview-message", async () => {
  const initial = await invoke("initial");
  server = initial.server;
  element("server").value = server;
  if (initial.demo) showDemo();
  else {
    mode = "ready";
    render();
  }
});
