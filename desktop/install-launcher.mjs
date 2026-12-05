// Registers the pihole-gui command in ~/.local/bin as a symlink to this checkout.
// Runs from `npm ci` (--on-install), where problems are warnings, never failures.
import { accessSync, constants, lstatSync, mkdirSync, readlinkSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";

const name = "pihole-gui";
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
for (const dir of (process.env.PATH ?? "").split(delimiter)) {
  if (!dir || dir === bin) continue;
  try {
    accessSync(join(dir, name), constants.X_OK);
    stop(`a ${name} command is already on PATH in ${dir}; left it unchanged.`);
  } catch { /* not in this directory */ }
}
mkdirSync(bin, { recursive: true });
symlinkSync(target, link);
console.log(`${name}: installed ${link}`);
if (!(process.env.PATH ?? "").split(delimiter).includes(bin)) console.warn(`${name}: add ${bin} to PATH to use it.`);
