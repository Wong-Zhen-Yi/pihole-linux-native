# pihole-linux-native

Run **Pi-hole natively on a Linux host** as DNS filtering for one trusted LAN.
This personal fork of [Pi-hole Core](https://github.com/pi-hole/pi-hole) holds a
runbook for that setup (not yet validated on hardware), the one-time move from the fork's earlier
Windows Docker Desktop deployment, a Chrome companion extension, a read-only
Electron overview and a local read-only MCP server.

Pi-hole itself is installed with the upstream installer, which always installs
upstream code. Nothing in this checkout is deployed. Upstream Pi-hole is
maintained by the [Pi-hole project](https://pi-hole.net/). The source retains
its [EUPL 1.2 license](LICENSE).

> The Windows Docker Desktop and Tailscale deployment is archived at the tag
> `windows-docker-final`.

## Start here

| What you need | Where to look |
| --- | --- |
| Install Pi-hole on the Linux host | [Linux guide: install](linux/README.md#2-install-pi-hole) |
| Firewall, listening mode, IPv6 | [Linux guide: restrict exposure](linux/README.md#3-restrict-exposure) |
| Keep the host off its own Pi-hole | [Linux guide: host DNS](linux/README.md#host-dns) |
| Status, update, backup, maintenance, removal | [Linux guide: operations](linux/README.md#operations) |
| Something stopped working | [Linux guide: troubleshooting](linux/README.md#troubleshooting) |
| Move from the Windows deployment, and roll back | [Migration guide](linux/MIGRATION.md) |
| Chrome statistics and domain tools | [Pi-hole Companion extension](chrome-extension/README.md) |
| Desktop query activity and filtering status (`pihole-gui`) | [Pi-hole Overview for Electron](desktop/README.md) |
| Pi-hole blocking status and statistics in an MCP client | [Pi-hole MCP server](pihole-mcp/README.md) |
| Inspect a gravity database snapshot offline | [Pi-hole CLI-Anything harness](agent-harness/cli_anything/pihole/README.md) |
| Continue development with an agent | [AGENTS.md](AGENTS.md) |
| Regression tests | [Test guide](test/README.md) |

## The setup in brief

- Pi-hole runs on the host as the `pihole-FTL` systemd service and starts at
  boot.
- The router keeps DHCP and hands out the host's reserved address as the only
  DNS server.
- FTL answers only directly connected subnets (`LOCAL` mode). The host firewall
  allows DNS and the dashboard from the LAN only.
- No router port forwards, public addresses, VPN or Tailscale DNS.
- The host resolves its own names through upstream resolvers, so updates and
  recovery work while Pi-hole is down.
- Updates use `sudo pihole -up`, after a Teleporter backup.

Before stopping the host, move clients to fallback DNS on the router. See
[Maintenance](linux/README.md#maintenance-and-shutdown).

## Data to keep private

Keep passwords, Teleporter backups, query logs, device names and real network
addresses out of commits. The docs use placeholders such as `192.0.2.10`.
Record the host address, router settings, firewall rules and upstream
resolvers privately. Git doesn't back up `/etc/pihole`; Teleporter does.

## Branches

The default branch for this deployment is `linux-native`. `windows-docker` and
the tag `windows-docker-final` keep the old Windows deployment for the
migration's rollback period.

## Development and upstream

Read [AGENTS.md](AGENTS.md) before changing the setup. Linux source changes
need the distro BATS suite; see [test/README.md](test/README.md).

The upstream source includes `pihole`, `gravity.sh`, `advanced/` and
`automated install/`. It is unchanged here so upstream merges stay simple.
See the [upstream README](https://github.com/pi-hole/pi-hole#readme) and
[Pi-hole documentation](https://docs.pi-hole.net/). Upstream contributions
target `development` and follow the
[contributor guide](https://docs.pi-hole.net/guides/github/contributing/).
