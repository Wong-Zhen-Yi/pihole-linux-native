// Registers the pihole command in ~/.local/bin as a symlink to this checkout.
// Runs from `npm ci` (--on-install), where problems are warnings, never failures.
import { accessSync, constants, lstatSync, mkdirSync, readlinkSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const name = "pihole";
const onInstall = process.argv.includes("--on-install");
const target = join(import.meta.dirname, `${name}.mjs`);
const bin = join(homedir(), ".local", "bin");
const link = join(bin, name);

function stop(message) {
  console.warn(`${name}: ${message}`);
  process.exit(onInstall ? 0 : 1);
}

if (process.platform === "win32") stop("automatic registration is not supported on Windows; use npm --prefix desktop start.");
if (onInstall && (process.env.CI || process.env.PIHOLE_OVERVIEW_SKIP_LAUNCHER)) process.exit(0);

let existing = null;
try { existing = lstatSync(link); } catch { /* not there yet */ }
if (existing) {
  if (existing.isSymbolicLink() && readlinkSync(link) === target) process.exit(0);
  stop(`${link} already exists; left it unchanged.`);
}
// Deliberately shadows the Pi-hole CLI for this user; sudo and root keep the real one.
const shadowed = (process.env.PATH ?? "").split(delimiter).filter(dir => dir && dir !== bin).find(dir => {
  try { accessSync(join(dir, name), constants.X_OK); return true; } catch { return false; }
});
mkdirSync(bin, { recursive: true });
symlinkSync(target, link);
console.log(`${name}: installed ${link}`);
if (shadowed) console.warn(`${name}: now opens the overview for this user; the Pi-hole CLI is still ${join(shadowed, name)} and works with sudo.`);
if (!(process.env.PATH ?? "").split(delimiter).includes(bin)) console.warn(`${name}: add ${bin} to PATH to use it.`);
