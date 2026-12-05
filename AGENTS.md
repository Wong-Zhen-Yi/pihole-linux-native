# AGENTS.md

## Fork purpose and recovery context

This is `Wong-Zhen-Yi/pihole-linux-native`, a personal fork of
`pi-hole/pi-hole`. Its deployment branch is `linux-native`, based on
`windows-docker` and upstream `development`. It documents Pi-hole running
natively on a Linux host (systemd service, no containers) as DNS filtering for
one trusted LAN, plus the one-time migration from the fork's earlier Windows
Docker Desktop deployment. The Windows deployment is archived at the tag
`windows-docker-final` and on the `windows-docker` branch.
Read `README.md`, `linux/README.md` and `linux/MIGRATION.md` before changes.
Keep them usable without chat history; update them whenever commands, defaults,
network exposure or recovery steps change.

The upstream installer installs upstream code: `basic-install.sh` clones
`https://github.com/pi-hole/pi-hole.git` into `/etc/.pihole`, and `pihole -up`
updates from upstream. Nothing in this checkout is deployed. Never claim source
changes were deployed because an install or update succeeded, or that
documentation or mocked tests prove client DNS works. Run the Linux installer
only on the Linux host, never in PowerShell, CMD or Git Bash, and never on the
machine you are developing on unless it is that host.

## Resume work safely

- Inspect `git status --short --branch`, `git remote -v` and actual files first.
  Preserve uncommitted work; do not reset, clean or switch a dirty checkout to
  match a branch name in these instructions.
- `origin` is `https://github.com/Wong-Zhen-Yi/pihole-linux-native.git`.
  `upstream` is `https://github.com/pi-hole/pi-hole.git`. Verify before pushing.
  Existing checkouts can keep their local directory names.
- Continue fork work on `linux-native` or a focused branch based on it. Base
  new upstream Linux contributions on `upstream/development`; target upstream
  PRs at `development`. Do not push fork deployment changes to upstream.
- Verify live host state; do not infer it from doc examples. Read-only
  diagnostics on the host include `pihole status`, `systemctl status pihole-FTL`,
  `pihole-FTL --config <key>` and `ss -tulpn`.
- Never print secrets or commit passwords, real device/IP details, query logs,
  Teleporter backups or a filled-in `linux/pihole.toml`. Use public placeholders
  (`192.0.2.0/24`, `fd00:db8:1::/64`).
- Firewall rules, router DNS/DHCP, client DNS and the host's own resolver
  settings are outside Git. Document manual steps and verify scope before
  changing them. A request to edit this repository alone does not authorize
  live DNS, firewall or router changes.

## Linux deployment invariants

- Pi-hole is installed with the upstream installer only. Do not add a
  fork-maintained installer, package or container.
- Update with `pihole -up`, after a Teleporter backup.
- Keep DHCP on the router; Pi-hole's DHCP stays off (`dhcp.active = false`).
- FTL uses `dns.listeningMode = LOCAL`. The host firewall allows TCP/UDP 53 and
  the dashboard ports from the LAN only. Do not document router port forwards,
  public bindings, or disabling the firewall as a fix.
- No Tailscale or VPN DNS in this deployment.
- IPv6: the router advertises the Pi-hole host as its IPv6 DNS server, or no
  IPv6 DNS server at all. Docs must warn that IPv6 clients may bypass Pi-hole
  until this is verified.
- The host resolves its own names through upstream resolvers, not Pi-hole.
  Never point Pi-hole upstream at itself, `127.0.0.1`, `::1`,
  `100.100.100.100` or anything that resolves back through Pi-hole.
- A Teleporter import replaces `pihole.toml`; docs must say to re-check
  listening mode, interface, upstreams, web port and DHCP after any import.
- Before maintenance or shutdown, move clients to fallback DNS on the router.

## Project overview

The upstream portion contains Pi-hole's installer, the `pihole` command line
interface, and the gravity subsystem that builds the domain blocking database.
That portion is almost entirely Bash; fork additions are Markdown runbooks,
a JavaScript Chrome extension, a read-only Electron overview, a Node.js MCP
server and a Python CLI-Anything harness.

## Repository layout

- `README.md` - fork overview and "Start here" table
- `linux/README.md` - install, exposure, host DNS, operations, validation
- `linux/MIGRATION.md` - one-time move from the Windows deployment, rollback
- `linux/pihole.toml.example` - placeholder preseed for unattended installs
- `chrome-extension/` - Pi-hole v6 API companion; tests in `test/test_chrome_extension*`
- `desktop/` - read-only Electron overview. See `desktop/README.md` for
  launch, demo and tests.
- `pihole-mcp/` - local read-only stdio MCP server for blocking status and
  aggregate statistics; tests in `test/test_pihole_mcp.mjs`
- `agent-harness/` - read-only CLI for gravity database snapshots; tests in
  `agent-harness/cli_anything/pihole/tests`
- `skills/cli-anything-pihole/` - agent skill describing that CLI
- `automated install/basic-install.sh` - the installer (also handles updates and repairs)
- `automated install/uninstall.sh` - the uninstaller
- `pihole` - the `pihole` CLI entry point
- `advanced/Scripts/` - scripts backing the CLI subcommands (version, query, api, etc.)
- `advanced/Templates` and `advanced/` generally - service files, templates and assets installed onto the system
- `gravity.sh` - builds `gravity.db` from configured blocklists
- `manpages/` - man pages
- `test/` - BATS test suite, run inside distro-specific Docker containers

## Dev environment tips

- You need Docker (with buildx) and a bash shell; tests and most realistic verification run inside containers, not on the host.
- Keep scripts bash-compatible across all supported distros; do not introduce dependencies that are not available (or installed by the installer) on all of them.
- Installed scripts must remain executable.

## Testing instructions

- MCP server: `npm --prefix pihole-mcp ci` then `npm --prefix pihole-mcp test`
  (Node 22+); mocks the Pi-hole API on loopback.
- Chrome extension: `node --test test/test_chrome_extension.mjs` (Node 22+).
  Optional `node test/test_chrome_extension_browser.cjs` needs Playwright and an
  installed Google Chrome. Both mock the Pi-hole API.
- From the repository root: `bash test/run.sh --distro debian_12`
- Run `bash test/run.sh --help` for the list of supported distros. The suite covers mocked function tests and a fresh-install test.
- Run at least one distro locally before proposing changes; CI runs the full matrix.
- Lint shell code with shellcheck; CI enforces it.
- Add or update tests in `test/` for any behavioural change.
- Use a Linux filesystem checkout for BATS (or a disposable container) to
  preserve executable bits/LF; never run tests against live DNS data.
- For deployment validation, follow the checklist in `linux/README.md`: test DNS
  from a LAN client, inspect the Query Log, and check IPv6 from a dual-stack
  client. Report tests actually run,
  failures and unavailable tools. Do not claim end-to-end success from mocked
  tests or configuration checks, or change live DNS just to finish a repo test.

## PR instructions

- Upstream work is based on `development` and PRs target `development`; fork
  deployment work follows the branch guidance above.
- Read the [contributors guide](https://docs.pi-hole.net/guides/github/contributing/)
- Every commit must be signed off (DCO): use `git commit -s`.
- Run the tests and shellcheck before committing.
- Use Unix line endings (LF).
- Code is licensed under the EUPL 1.2; contributions must be compatible.
- Stability comes before features. This code runs unattended on a huge variety of systems; prefer conservative, well-tested changes and avoid speculative refactors.
- Match the existing style of surrounding code, including the `# shellcheck` directives and local/readonly variable conventions already in use.
- The correct project spelling is "Pi-hole" (capital P, lowercase h, hyphen).

## Security considerations

- The installer and most scripts run as root on end-user systems. Quote variables, validate all user-supplied and downloaded input, and avoid constructs that can expand into unintended commands.
- Gravity consumes remote blocklists; treat downloaded content as untrusted data, never as executable input.
- If you believe you have found a vulnerability, do not open a public issue or PR; report it privately per the organisation's security policy (disclosure@pi-hole.net).

## Common pitfalls

- Testing only on one distro and breaking another; the installer supports many package managers and init systems.
- Using bashisms in contexts executed by `sh`, or GNU-only flags on tools that differ on busybox/Alpine.
- Forgetting the DCO sign-off on commits.
- Changing installer behaviour without updating the corresponding tests in `test/`.
