const assert = require("node:assert/strict");
const { mkdtemp, mkdir, readFile, rm } = require("node:fs/promises");
const { createServer } = require("node:http");
const { createRequire } = require("node:module");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const desktop = join(__dirname, "..", "desktop");
const fromDesktop = createRequire(join(desktop, "package.json"));
const { _electron } = fromDesktop("playwright-core");

async function launch(profile, args = []) {
  const env = {
    ...process.env,
    HOME: profile, APPDATA: profile, XDG_CONFIG_HOME: profile,
    PIHOLE_OVERVIEW_DATA_DIR: profile
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = await _electron.launch({
    executablePath: fromDesktop("electron"), args: [desktop, ...args], env, chromiumSandbox: true
  });
  let page;
  try {
    page = await electron.firstWindow({ timeout: 10_000 });
  } catch (error) {
    electron.process().kill();
    throw error;
  }
  page.setDefaultTimeout(7_000);
  return { electron, page };
}

async function checkWidth(page, width) {
  await page.setViewportSize({ width, height: 760 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await page.getByRole("button", { name: "Original dashboard" }).isVisible(), true);
}

async function demo(profile, artifacts) {
  const { electron, page } = await launch(profile, ["--demo"]);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.getByRole("img", { name: /last 24 hours/ }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight), true);
    assert.equal(await page.locator(".bar").count(), 48);
    assert.ok(await page.locator(".bar").first().evaluate(bar => bar.getBoundingClientRect().height > 2));
    assert.equal(await page.evaluate(() => typeof window.require), "undefined");
    if (artifacts) await page.screenshot({ path: join(artifacts, "overview-demo.png") });
    await page.getByRole("button", { name: "6h", exact: true }).press("Enter");
    await page.getByRole("img", { name: /last 6 hours/ }).waitFor();
    assert.equal(await page.locator(".bar").count(), 36);
    await checkWidth(page, 480);
    if (artifacts) await page.screenshot({ path: join(artifacts, "overview-demo-narrow.png"), fullPage: true });
    await checkWidth(page, 320);
    await page.getByRole("button", { name: "Connection", exact: true }).press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "connection-title");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole("button", { name: "Show demo" }).click();
    await page.getByRole("heading", { name: "DNS overview" }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await electron.close();
  }
}

async function connection(profile) {
  let allowHistory = false;
  const requests = [];
  const mock = createServer(async (request, response) => {
    const key = `${request.method} ${request.url}`;
    requests.push(key);
    let payload;
    if (key === "POST /api/auth") {
      let body = "";
      for await (const chunk of request) body += chunk;
      if (JSON.parse(body).password !== "sample-password") return response.writeHead(401).end();
      payload = { session: { valid: true, sid: "demo-session" } };
    } else {
      if (request.headers["x-ftl-sid"] !== "demo-session") return response.writeHead(401).end();
      if (key === "DELETE /api/auth") return response.writeHead(204).end();
      if (key === "GET /api/dns/blocking") payload = { blocking: "disabled", timer: 90 };
      if (key === "GET /api/stats/summary") payload = { queries: { total: 20, blocked: 5 } };
      if (key === "GET /api/history") {
        if (!allowHistory) return response.writeHead(503).end();
        payload = { history: [{ timestamp: Date.now() / 1000, total: 20, blocked: 5 }] };
      }
    }
    if (!payload) return response.writeHead(404).end();
    response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(payload));
  });
  await new Promise(resolve => mock.listen(0, "127.0.0.1", resolve));
  const server = `http://127.0.0.1:${mock.address().port}`;
  let electron;
  try {
    const app = await launch(profile);
    electron = app.electron;
    const { page } = app;
    await electron.evaluate(({ shell }) => {
      shell.openExternal = async url => { globalThis.dashboardOpened = url; };
    });
    await page.getByRole("button", { name: "Connection", exact: true }).click();
    await page.getByLabel("Dashboard address").fill(`${server}/admin/`);
    await page.getByLabel("Application password").fill("incorrect");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByText(/password was rejected/).waitFor();
    assert.equal(await page.getByLabel("Dashboard address").inputValue(), `${server}/admin/`);
    await page.getByLabel("Application password").fill("sample-password");
    await page.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByText("Query history is unavailable.").waitFor();
    assert.equal(await page.locator("#total").textContent(), "20");
    assert.equal(await page.locator("#blocking-state").textContent(), "Paused");
    assert.equal(await page.getByLabel("Application password").inputValue(), "");
    allowHistory = true;
    await page.keyboard.press("F5");
    await page.getByRole("img", { name: /20 queries, 5 blocked/ }).waitFor();
    await page.getByRole("button", { name: "Original dashboard", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("#refresh").disabled);
    assert.equal(await electron.evaluate(() => globalThis.dashboardOpened), `${server}/admin/`);
    assert.equal(page.url(), "overview://app/index.html");
    await page.getByRole("button", { name: "Connection", exact: true }).click();
    await page.getByRole("button", { name: "Disconnect", exact: true }).click();
    await page.locator("#disconnect-panel").waitFor({ state: "hidden" });
    assert.equal(requests.at(-1), "DELETE /api/auth");
    assert.deepEqual(JSON.parse(await readFile(join(profile, "connection.json"), "utf8")), { server });
  } finally {
    await electron?.close();
    await new Promise(resolve => mock.close(resolve));
  }
}

async function main() {
  const profile = await mkdtemp(join(tmpdir(), "pihole-overview-test-"));
  try {
    const artifacts = process.argv.includes("--render") ? join(desktop, "artifacts") : null;
    if (artifacts) await mkdir(artifacts, { recursive: true });
    await demo(profile, artifacts);
    await connection(profile);
    console.log("Electron passed demo, 320px layout, keyboard navigation, login recovery, refresh, dashboard handoff and logout checks.");
    if (artifacts) console.log(`Demo screenshots saved to ${artifacts}`);
  } finally {
    await rm(profile, { recursive: true, force: true });
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
