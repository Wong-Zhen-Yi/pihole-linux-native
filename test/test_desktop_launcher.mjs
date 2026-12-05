import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const installer = fileURLToPath(new URL("../desktop/install-launcher.mjs", import.meta.url));
const launcher = fileURLToPath(new URL("../desktop/pihole.mjs", import.meta.url));
const options = { skip: process.platform === "win32" };

async function sandbox(t) {
  const home = await mkdtemp(join(tmpdir(), "pihole-launcher-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const bin = join(home, ".local", "bin");
  const otherBin = join(home, "tools");
  await mkdir(otherBin);
  await symlink(process.execPath, join(otherBin, "node"));
  const env = { ...process.env, HOME: home, CI: "", PATH: [bin, otherBin].join(delimiter) };
  delete env.PIHOLE_OVERVIEW_SKIP_LAUNCHER;
  const run = (command, args, overrides = {}) => spawnSync(command, args, {
    cwd: home, env: { ...env, ...overrides }, encoding: "utf8"
  });
  return { bin, otherBin, run, install: (...args) => run(process.execPath, [installer, ...args]) };
}

test("desktop setup makes pihole available outside the checkout and is idempotent", options, async t => {
  const { install, bin, run } = await sandbox(t);
  const first = install("--on-install");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(await readlink(join(bin, "pihole")), launcher);
  const second = install("--on-install");
  assert.equal(second.status, 0, second.stderr);
  const help = run("pihole", ["--help"]);
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /pihole.*--demo/);
  const invalid = run("pihole", ["--unknown"]);
  assert.equal(invalid.status, 2, invalid.stderr);
});

test("desktop setup preserves an existing file in the install directory", options, async t => {
  const { install, bin } = await sandbox(t);
  await mkdir(bin, { recursive: true });
  const custom = join(bin, "pihole");
  await writeFile(custom, "existing command\n", { mode: 0o755 });
  const result = install("--on-install");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /already exists/);
  assert.equal(await readFile(custom, "utf8"), "existing command\n");
  assert.equal(install().status, 1);
});

test("desktop setup shadows the Pi-hole CLI for the user and says where it is", options, async t => {
  const { install, bin, otherBin } = await sandbox(t);
  await writeFile(join(otherBin, "pihole"), "other command\n", { mode: 0o755 });
  const result = install("--on-install");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Pi-hole CLI is still .*works with sudo/);
  assert.equal(await readlink(join(bin, "pihole")), launcher);
  assert.equal(await readFile(join(otherBin, "pihole"), "utf8"), "other command\n");
});

test("automatic registration skips CI and respects the explicit opt-out", options, async t => {
  const { run, bin } = await sandbox(t);
  for (const env of [{ CI: "true" }, { PIHOLE_OVERVIEW_SKIP_LAUNCHER: "1" }]) {
    const result = run(process.execPath, [installer, "--on-install"], env);
    assert.equal(result.status, 0, result.stderr);
    await assert.rejects(readlink(join(bin, "pihole")), { code: "ENOENT" });
  }
});
