# Linux-Native Pi-hole Deployment Re-Spec

* **Author:** TBD
* **Date:** 2026-12-02
* **Status:** Revised draft. Decision 1 (whether to keep the fork) blocks the
  rest; Decisions 2–5 need answers before any docs are written.

## Overview

Re-scope this fork so it describes Pi-hole running directly on a Linux host as
a native service, without Windows, Docker, Docker Desktop or WSL. Devices on
the local network use that host as their DNS resolver.

The deployment uses Pi-hole's upstream Linux installer and service management.
This spec does not change Pi-hole's Linux implementation.

## Problem

The fork currently documents and supports one deployment: the official Pi-hole
container on Windows Docker Desktop, with optional Tailscale DNS for phones.
Around that it has a PowerShell launcher, Compose files, an Electron desktop
app, a Chrome extension with a Windows launch helper, and an MCP server that
reaches Pi-hole through `docker exec`. None of this applies to a Linux host
running Pi-hole natively.

## Goals

- Document one supported way to install and run Pi-hole natively on Linux.
- Pi-hole runs as a normal service and comes back by itself after the host
  reboots.
- Devices on the LAN use the host for DNS, and their queries and blocks appear
  in Pi-hole's query log.
- Document update, backup, recovery and removal procedures.
- DNS and the dashboard are reachable only from intended local interfaces and
  clients.
- Move the existing Windows deployment's settings to the Linux host without
  losing blocklists, allow/deny lists or client configuration.

## Non-Goals

- Windows, Docker, Docker Desktop or WSL deployment.
- Tailscale or other VPN-based remote DNS access.
- DNS or dashboard access from the public Internet, or router port forwarding.
- DHCP service on the Pi-hole host. DHCP stays on the router.
- A fork-maintained installer or Linux package.
- Changes to Pi-hole's filtering behavior.

## Working Assumptions

- "Native Linux" means Pi-hole runs on the host and uses that host's service
  manager (systemd on the recommended distributions) and network interfaces.
  No containers are involved.
- The first use is DNS filtering for devices on one trusted LAN.
- The host stays powered on and reachable while clients depend on it for DNS.
- The upstream installer always installs upstream code. `basic-install.sh`
  clones `https://github.com/pi-hole/pi-hole.git` into `/etc/.pihole`, and
  `pihole -up` updates from upstream. Nothing in this fork's checkout is
  deployed, so the fork contributes documentation and, at most, an install
  configuration file.

## Alternatives Weighed

- **Use upstream Pi-hole and its docs directly, no fork.** Upstream already
  documents native installation. The fork is worth keeping only if it adds
  something upstream doesn't: a validated runbook for this specific network,
  the migration from the Windows deployment, the exposure and IPv6 decisions
  below, and companion tools. See Decision 1.
- **Preseeded unattended install.** The upstream installer accepts
  `--unattended` and reads a prepared configuration. The fork could ship a
  reviewed example configuration so reinstalls give the same result, without
  maintaining an installer. This is recommended as an optional addition to the
  docs-only approach.
- **Fork-maintained installer or package.** Rejected. It would duplicate the
  upstream installer, need its own testing across distributions, and drift
  from upstream.
- **Windows with Docker Desktop.** Rejected. The new target is a Linux host
  running Pi-hole natively.
- **Tailscale remote DNS.** Rejected for this deployment. Tailscale global
  nameservers affect the whole tailnet, and remote access is not needed for
  LAN filtering. It can be specified separately later if needed.

## Design

### Host prerequisites

- **Fixed address.** The host needs an address that doesn't change, because
  clients and the router point at it. A DHCP reservation on the router is the
  preferred method; a static address on the host also works. The installer
  warns about this but doesn't configure it.
- **Port 53.** On distributions that run systemd-resolved, its stub listener
  holds port 53. The installer disables the stub listener by writing
  `/etc/systemd/resolved.conf.d/90-pi-hole-disable-stub-listener.conf`. The
  docs must say this changes how the host itself resolves names (see "Host
  DNS") and how to undo it.
- **Hardware.** Not yet chosen (Decision 3). The docs list the tested hardware
  and distribution once chosen.

### Installation

1. Reserve the host's address and confirm the host's own DNS works.
2. Download the upstream installer, read it, and run it as root. The docs show
   both the interactive install and, optionally, the preseeded unattended
   install from the fork's example configuration. They don't recommend piping
   a download straight into a shell.
3. Set the dashboard password with `pihole setpassword`.
4. Apply the exposure settings below before pointing any client at the host.
5. Validate from one LAN client (see Success Criteria) before changing router
   DNS.

### Network exposure

The installer doesn't configure a firewall, so the docs must.

- **DNS listening mode.** Use FTL's `LOCAL` listening mode, which answers only
  clients on directly connected subnets. Confirm the current value with
  `pihole-FTL --config dns.listeningMode`.
- **Dashboard.** FTL's built-in web server listens on ports 80 and 443 by
  default. Confirm with `pihole-FTL --config webserver.port`. Either bind it
  to the LAN address or restrict it with the firewall.
- **Host firewall.** Allow TCP/UDP 53 and the dashboard ports only from the LAN
  subnet. Allow SSH as needed. Deny everything else inbound. The docs give
  commands for the firewall that ships with each supported distribution and
  how to undo them.
- **IPv6.** Routers can advertise their own IPv6 DNS server, and clients that
  use it skip Pi-hole. Decision 4 picks how to handle this. Until then, the
  docs must warn that IPv6 clients may not be filtered.
- No step forwards router ports or binds services to public addresses.

### Host DNS

Decide whether the host resolves its own names through Pi-hole (Decision 5).
Either way:

- Never set Pi-hole's upstream servers to the host itself, to `127.0.0.1`, or
  to anything that resolves back through Pi-hole.
- Keep a documented fallback so the host can still resolve names if Pi-hole
  is stopped. Updates and package installs need it.

### Operations

| Task | Procedure |
| --- | --- |
| Status | `pihole status`; `systemctl status pihole-FTL` |
| Restart | `sudo systemctl restart pihole-FTL` |
| Update | Teleporter backup first, then `sudo pihole -up` |
| Backup | Dashboard **Settings > Teleporter**, stored off the host |
| Restore | Fresh install, then import the Teleporter backup |
| Maintenance or shutdown | Move clients to fallback DNS on the router first, then stop the host; switch back after validation |
| Removal | Restore client and router DNS, then `sudo pihole uninstall`; re-enable the systemd-resolved stub listener if the host needs it |

## Migration from the Windows Deployment

The live data is in the Docker volume `pihole-windows_pihole-data`.

1. On the Windows deployment, export a Teleporter backup.
2. Install Pi-hole on the Linux host and apply the exposure settings above.
3. Import the Teleporter backup on the Linux host.
4. Check the imported settings against this spec. The container may have set
   `dns.listeningMode`, the listening interface, upstream servers or
   `webserver.port` to values that are wrong for a native host. Correct them
   after the import.
5. Validate from one LAN client using the Linux host's address directly.
6. Change the router's DNS setting to the Linux host. Leave the Windows
   container running until clients are confirmed on the new host.
7. Stop the Windows container. Keep the volume and the Teleporter backup until
   the new host has run without problems for an agreed period (for example,
   two weeks). Rollback during that period is: point the router back at the
   Windows host and start the container.
8. If the Windows deployment used Tailscale DNS, remove the Tailscale admin DNS
   settings that point at it. Stale settings would break DNS across the
   tailnet.

## Existing Components

Each component needs an outcome. Recommendations below; confirm under
Decision 1.

| Component | Linux-native impact | Recommendation |
| --- | --- | --- |
| `windows/` (launcher, Compose files, `TAILSCALE.md`, `chrome-helper/`) | Out of scope | Move to an archive branch or tag; remove from the default branch |
| `desktop/` (Electron) | Uses Docker throughout (forces `DOCKER_CONTEXT=desktop-linux`) | Archive with `windows/` |
| `chrome-extension/` | Statistics and domain tools use the v6 HTTP API and work against any Pi-hole. The Launch button depends on the Windows helper. | Keep, after removing the Launch feature |
| `pihole-mcp/` | Uses `docker exec` to run `bridge.sh` inside the container | Archive for now. Porting it needs a native transport (for example SSH to the host) and a fresh look at credential handling, because `/etc/pihole/cli_pw` would be read on the host rather than inside a container. |
| Windows tests and CI jobs (`test_windows_*`, `test_desktop*`, `test_chrome_helper.ps1`, `test_chrome_native_host.mjs`, `test_pihole_mcp.mjs`) | Test archived components | Remove with their components; keep the extension tests |
| Upstream Bash source and BATS suite | Unchanged | Keep, so upstream merges stay simple |

## Repository and Documentation Changes

- **Branch.** Do the work on a new branch from `windows-docker`, for example
  `linux-native`, and make it the default branch once validated. Tag the last
  Windows commit so it can be recovered.
- **Repository name.** `pihole-windows-tailscale` will no longer describe the
  fork. Renaming it is optional. GitHub redirects old URLs, and nothing in the
  deployment depends on the name.
- **AGENTS.md.** Rewrite the fork purpose and deployment invariants. Rules that
  now flip:
  - "Do not run the Linux installer": the installer is now the install path,
    but only on the Linux host, never in PowerShell, CMD or Git Bash.
  - "Update by pulling/recreating, not `pihole -up`": `pihole -up` is now the
    update path, after a Teleporter backup.
  - "The deployment pulls a published image": it now installs upstream code
    onto the host.
  - Compose project, volume and binding invariants: remove them.
  - Keep: no secrets, real addresses or backups in Git; no public exposure; DHCP
    stays on the router; never point Pi-hole upstream at itself.
- **CLAUDE.md.** Remove the Docker architecture section and update the
  commands.
- **README.md.** Replace the Windows setup with a Linux "Start here" table:
  install, network exposure, operations, migration and recovery.
- **New docs.** `linux/README.md` (install, exposure, operations) and
  `linux/MIGRATION.md` (one-time move from Windows). Optionally,
  `linux/unattended.example` for the preseeded install, with placeholder values
  only.

## Open Decisions

1. **Keep the fork?** Recommendation: keep it, as a runbook and companion-tool
   repo, if the migration, exposure and IPv6 guidance plus the Chrome extension
   are worth maintaining. Otherwise, archive it and follow upstream docs.
   Everything below assumes the fork stays.
2. **Supported distributions.** Recommendation: validate Debian 12/13 and
   Ubuntu 24.04 LTS, plus Raspberry Pi OS if the host is a Raspberry Pi. State
   that other distributions upstream supports should work but aren't validated
   by this fork.
3. **Host hardware.** Raspberry Pi, mini PC, VM or something else. This affects
   Decision 2 and the fixed-address steps.
4. **IPv6.** Options: (a) have the router advertise the Pi-hole host's IPv6
   address as DNS; (b) stop the router advertising any IPv6 DNS server, so
   clients fall back to IPv4 DNS through Pi-hole; (c) accept that IPv6 clients
   aren't filtered and document it. Recommendation: (a) if the router supports
   it, otherwise (b).
5. **Host DNS.** Should the host itself use Pi-hole for its own lookups?
   Recommendation: no. Keep the host on upstream DNS so updates and recovery
   don't depend on Pi-hole running.

## Success Criteria

- Pi-hole installs on a validated distribution with no Windows or container
  tooling, following only the fork's docs.
- After a full host reboot, with no manual steps, a LAN client gets correct
  answers from the host for a normal domain (for example, `example.com`).
- A domain added to the deny list for the test returns `0.0.0.0` (the default
  blocking mode) and shows as blocked in the query log for that client.
- A client outside the LAN subnet, or on an interface Pi-hole shouldn't serve,
  gets no DNS answer and can't reach the dashboard.
- A port scan from outside the LAN shows DNS and the dashboard closed. No
  router port forwards exist.
- The IPv6 behavior chosen in Decision 4 is verified from a dual-stack client.
- The Windows deployment's lists and settings are present on the Linux host
  after migration, and the rollback steps have been read through.
- Removal following the docs leaves clients resolving through the router, and
  the host resolving names by itself.
- The docs explain how to move clients to fallback DNS before maintenance or
  shutdown.
