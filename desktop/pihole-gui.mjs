#!/usr/bin/env node
// Terminal command that opens Pi-hole Overview from any directory.
const usage = "Usage: pihole-gui [--demo]\n\nOpens the Pi-hole Overview desktop app. --demo uses sample data.\n";
const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  process.stdout.write(usage);
} else if (args.some(arg => arg !== "--demo")) {
  process.stderr.write(usage);
  process.exitCode = 2;
} else {
  await import("./launch.mjs");
}
