import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, session, shell } from "electron";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { DEFAULT_SERVER, normalizeServer } from "../chrome-extension/api.mjs";
import { DashboardConnection, originalDashboard } from "./connection.mjs";

const home = "overview://app/index.html";
const assets = new Set(["index.html", "styles.css", "renderer.mjs", "history.mjs", "demo.mjs"]);
const demo = process.argv.includes("--demo");
const dataOverride = process.env.PIHOLE_OVERVIEW_DATA_DIR;
const demoProfile = demo ? mkdtempSync(join(tmpdir(), "pihole-overview-")) : null;
if (demoProfile || dataOverride) {
  const directory = demoProfile ?? resolve(dataOverride);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  app.setPath("userData", directory);
}

protocol.registerSchemesAsPrivileged([
  { scheme: "overview", privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

const connection = new DashboardConnection();
const settingsFile = join(app.getPath("userData"), "connection.json");
let window;
let isolated;
let savedServer = null;
let pending;
let quitting = false;

async function loadSettings() {
  if (demo) return;
  try {
    const settings = JSON.parse(await readFile(settingsFile, "utf8"));
    if (typeof settings.server === "string") savedServer = normalizeServer(settings.server);
  } catch {
    // A missing or unreadable preference starts on the demo with a blank form.
  }
}

async function saveServer(server) {
  savedServer = server;
  if (demo) return false;
  try {
    const temporary = `${settingsFile}.tmp`;
    await writeFile(temporary, JSON.stringify({ server }) + "\n", { mode: 0o600 });
    await rename(temporary, settingsFile);
    return true;
  } catch {
    return false;
  }
}

function serveAsset(request) {
  const url = new URL(request.url);
  const filename = url.pathname.slice(1);
  if (request.method !== "GET" || url.host !== "app" || !assets.has(filename)) {
    return new Response(null, { status: 404 });
  }
  return net.fetch(pathToFileURL(join(import.meta.dirname, "ui", filename)).href);
}

function handle(channel, operation) {
  ipcMain.handle(`overview:${channel}`, async (event, ...args) => {
    if (!window || event.sender !== window.webContents ||
        event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== home) {
      return { error: "This action is available from Pi-hole Overview only." };
    }
    if (quitting || pending) return { error: "Wait for the current action to finish." };
    pending = Promise.resolve().then(() => operation(...args));
    try {
      return { value: await pending };
    } catch (error) {
      return { error: error.message };
    } finally {
      pending = null;
    }
  });
}

handle("initial", () => ({ server: savedServer ?? DEFAULT_SERVER, demo: demo || !savedServer }));
handle("connect", async (server, password) => {
  if (typeof server !== "string" || typeof password !== "string" || server.length > 2_048 || password.length > 1_024) {
    throw new Error("Check the dashboard address and password length.");
  }
  const origin = normalizeServer(server);
  const snapshot = await connection.connect(origin, password);
  return { server: origin, snapshot, saved: await saveServer(origin) };
});
handle("refresh", () => connection.refresh());
handle("disconnect", () => connection.disconnect());
handle("original", async draft => {
  const server = typeof draft === "string" && draft.length <= 2_048 ? draft : savedServer ?? DEFAULT_SERVER;
  try {
    await shell.openExternal(originalDashboard(server));
  } catch {
    throw new Error("Could not open the dashboard. Check the address in Connection.");
  }
});

function openWindow() {
  if (window) return;
  if (!isolated) {
    isolated = session.fromPartition("pihole-overview-local");
    isolated.protocol.handle("overview", serveAsset);
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  }
  window = new BrowserWindow({
    width: 1240, height: 830, minWidth: 480, minHeight: 550,
    title: "Pi-hole Overview", backgroundColor: "#f4f2f7",
    webPreferences: {
      session: isolated,
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  window.webContents.on("will-frame-navigate", event => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.on("closed", () => { window = null; });
  void window.loadURL(home).catch(startupError);
}

function startupError() {
  if (quitting) return;
  dialog.showErrorBox("Pi-hole Overview", "The desktop interface could not load. Check the source checkout and run npm ci in desktop/.");
  app.quit();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window && isolated) openWindow();
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  // Electron emits ready after the main module finishes evaluating.
  void app.whenReady().then(async () => {
    await loadSettings();
    Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }]) : null);
    openWindow();
    app.on("activate", openWindow);
  }).catch(startupError);
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", event => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    void (async () => {
      await pending?.catch(() => {});
      await connection.disconnect();
      app.quit();
    })();
  });
}

if (demoProfile) app.on("quit", () => {
  try { rmSync(demoProfile, { recursive: true, force: true }); } catch { /* The OS can clean its temp directory. */ }
});
