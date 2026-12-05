# Pi-hole on a Linux host

This guide runs Pi-hole directly on a Linux host as a normal systemd service.
It uses no Windows, Docker or WSL. Devices on one trusted LAN use the host as
their DNS server. DHCP stays on the router.

The install uses Pi-hole's own upstream installer. It clones
`https://github.com/pi-hole/pi-hole.git` into `/etc/.pihole`, and `pihole -up`
updates from there. **Nothing in this fork's checkout is deployed.** This
repository provides the runbook and an optional preseed file only.

Moving from the old Windows Docker Desktop deployment? Do the install and
exposure steps here first, then follow [MIGRATION.md](MIGRATION.md).

All addresses below are placeholders. Replace them with your own and record the
real values privately, not in Git:

| Placeholder | Meaning |
| --- | --- |
| `192.0.2.10` | The Pi-hole host's reserved LAN IPv4 address |
| `192.0.2.0/24` | Your LAN IPv4 subnet |
| `fd00:db8:1::10` | The host's stable IPv6 address (ULA preferred), if you use IPv6 DNS |
| `fd00:db8:1::/64` | Your LAN IPv6 prefix |
| `eth0` | The host's LAN interface (`ip -br link` lists them) |

## Supported hosts

| Distribution | Status |
| --- | --- |
| Debian 12 and 13 | Supported target, not yet validated on hardware |
| Ubuntu 24.04 LTS | Supported target, not yet validated on hardware |
| Raspberry Pi OS (Bookworm or later) | Supported target if the host is a Raspberry Pi, not yet validated |

Other distributions that upstream Pi-hole supports should work but are not
validated by this fork. The host hardware has not been chosen yet. Once it is,
record the hardware and distribution here and complete the
[validation checklist](#validation-checklist) on it.

## Decisions this guide follows

| Topic | Choice |
| --- | --- |
| DHCP | Stays on the router. Pi-hole's DHCP server stays off. |
| Remote access | None. No Tailscale, VPN, router port forwards or public addresses. |
| DNS listening | FTL `LOCAL` mode: answers only directly connected subnets. |
| IPv6 | The router advertises the Pi-hole host as its IPv6 DNS server. If the router can't, it stops advertising any IPv6 DNS server. See [IPv6](#ipv6). |
| Host's own DNS | The host does **not** use Pi-hole. It uses upstream resolvers so updates and recovery work while Pi-hole is down. See [Host DNS](#host-dns). |

## 1. Prepare the host

1. **Fix the address.** Create a DHCP reservation for the host on the router
   (preferred), or configure a static address on the host. Clients and the
   router will point at this address, so it must not change. The installer
   warns about this but doesn't configure it.
2. **Confirm the host's own DNS works** before installing:

   ```bash
   getent hosts github.com
   ```

3. **Install updates** with the distribution's package manager, and reboot if
   the kernel was updated.

### Port 53 and systemd-resolved

On distributions that run systemd-resolved (Ubuntu does by default), its stub
listener holds port 53. The installer disables the stub listener by writing
`/etc/systemd/resolved.conf.d/90-pi-hole-disable-stub-listener.conf`.

This changes how the host resolves its own names. `/etc/resolv.conf` usually
still points at `127.0.0.53`. With the stub off, those queries reach Pi-hole,
so the host quietly starts depending on Pi-hole. [Host DNS](#host-dns) fixes
this. `pihole uninstall` deletes the drop-in and restarts systemd-resolved. To
undo it by hand:

```bash
sudo rm /etc/systemd/resolved.conf.d/90-pi-hole-disable-stub-listener.conf
sudo systemctl restart systemd-resolved
```

## 2. Install Pi-hole

Download the installer, read it, then run it as root. Don't pipe a download
straight into a shell.

```bash
curl -fsSL -o basic-install.sh https://install.pi-hole.net
less basic-install.sh
sudo bash basic-install.sh
```

In the installer dialogs:

- Pick the LAN interface (`eth0` in this guide).
- Choose public upstream resolvers, for example Quad9 or Cloudflare. **Never**
  choose the host itself, `127.0.0.1`, `::1`, or anything that resolves back
  through Pi-hole.
- Keep query logging on for validation. You can change the privacy level later.

When the installer finishes, it prints a random dashboard password. Replace it:

```bash
sudo pihole setpassword
```

### Optional: preseeded unattended install

To get the same result on every reinstall, place a prepared `pihole.toml` in
`/etc/pihole` before running the installer with `--unattended`. This is an
upstream installer feature. Try it on a disposable VM before relying on it.

```bash
cp linux/pihole.toml.example pihole.toml   # from a checkout of this fork
nano pihole.toml                           # set interface and upstreams
sudo install -d -m 755 /etc/pihole
sudo install -m 644 pihole.toml /etc/pihole/pihole.toml
sudo bash basic-install.sh --unattended
sudo pihole setpassword
```

[`pihole.toml.example`](pihole.toml.example) holds placeholders only. FTL fills
in every setting it leaves out. The installer skips its dialogs and doesn't set
a random password in this mode, so `pihole setpassword` is required. Keep your
filled-in copy out of Git; `.gitignore` already excludes `linux/pihole.toml`.

## 3. Restrict exposure

Do all of this **before pointing any client at the host**. The installer
doesn't configure a firewall.

### DNS listening mode

Check the value, then set it to `LOCAL` so FTL answers only clients on directly
connected subnets:

```bash
sudo pihole-FTL --config dns.listeningMode
sudo pihole-FTL --config dns.listeningMode LOCAL
```

### Dashboard port

FTL's built-in web server listens on ports 80 and 443 on all addresses by
default:

```bash
sudo pihole-FTL --config webserver.port
# default: 80o,443os,[::]:80o,[::]:443os
```

The host firewall below restricts these ports to the LAN, and that is
required either way. You can also bind the dashboard to the LAN address, which
also keeps it closed if the firewall is ever off:

```bash
sudo pihole-FTL --config webserver.port '192.0.2.10:80o,192.0.2.10:443os,127.0.0.1:80o'
```

The `o` suffix marks a port as optional, so FTL still starts if the address is
missing. If the host's address changes, the dashboard silently stops listening
there. Check what is actually listening:

```bash
sudo ss -tulpn | grep -E ':(53|80|443)\s'
```

### Host firewall

Allow TCP/UDP 53 and the dashboard ports only from the LAN. Allow SSH from the
LAN if you use it. Deny everything else inbound.

**Avoid locking yourself out.** Work from a local console if you can. Apply the
rules for the running session first, open a **second** SSH session to confirm
you can still get in, and only then make them permanent. Until they are
permanent, a reboot clears them.

#### Debian and Raspberry Pi OS (nftables)

Neither enables a firewall by default. Create
`/etc/nftables.d/pihole-host.nft`:

```nft
#!/usr/sbin/nft -f
# Pi-hole host: DNS, dashboard and SSH from the LAN only; drop other inbound.
table inet pihole_host
delete table inet pihole_host

table inet pihole_host {
  set lan4 { type ipv4_addr; flags interval; elements = { 192.0.2.0/24 } }
  set lan6 { type ipv6_addr; flags interval; elements = { fe80::/10, fd00:db8:1::/64 } }

  chain input {
    type filter hook input priority filter; policy drop;
    ct state established,related accept
    ct state invalid drop
    iif "lo" accept
    meta l4proto { icmp, ipv6-icmp } accept
    ip saddr @lan4 tcp dport { 22, 53, 80, 443 } accept
    ip saddr @lan4 udp dport 53 accept
    ip6 saddr @lan6 tcp dport { 22, 53, 80, 443 } accept
    ip6 saddr @lan6 udp dport 53 accept
    ip6 saddr fe80::/10 udp dport 546 accept
  }
}
```

The last rule lets DHCPv6 replies in. ICMPv6 must stay allowed, or IPv6
neighbour discovery breaks. Apply it for this session and test:

```bash
sudo install -d -m 755 /etc/nftables.d
sudo nft -c -f /etc/nftables.d/pihole-host.nft   # syntax check only
sudo nft -f /etc/nftables.d/pihole-host.nft
sudo nft list table inet pihole_host
```

When a second SSH session and a LAN DNS query both work, make it permanent. Add
this line at the end of `/etc/nftables.conf`, then enable the service:

```nft
include "/etc/nftables.d/pihole-host.nft"
```

```bash
sudo nft -c -f /etc/nftables.conf
sudo systemctl enable --now nftables
```

To undo, remove the `include` line, then:

```bash
sudo nft delete table inet pihole_host
sudo rm /etc/nftables.d/pihole-host.nft
```

If nothing else on the host uses nftables, you can also
`sudo systemctl disable nftables`.

#### Ubuntu (ufw)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from 192.0.2.0/24 to any port 22 proto tcp
sudo ufw allow from 192.0.2.0/24 to any port 53
sudo ufw allow from 192.0.2.0/24 to any port 80,443 proto tcp
sudo ufw allow from fe80::/10 to any port 53
sudo ufw allow from fd00:db8:1::/64 to any port 53
sudo ufw allow from fd00:db8:1::/64 to any port 80,443 proto tcp
sudo ufw show added
sudo ufw enable
sudo ufw status verbose
```

`port 53` without `proto` covers both TCP and UDP. ufw's built-in rules already
allow ICMPv6 and DHCPv6. ufw rules persist as soon as you run `ufw enable`, so
keep a second SSH session open while enabling it. To undo, run
`sudo ufw disable`; `sudo ufw reset` also deletes the rules.

### IPv6

If the router advertises its own IPv6 DNS server, clients that use it skip
Pi-hole and aren't filtered. Pick one:

1. **Preferred: the router advertises the Pi-hole host.** In the router's IPv6
   LAN settings (RDNSS in router advertisements, and DHCPv6 DNS if enabled), set
   the DNS server to the host's stable IPv6 address. A ULA (`fd..`) is best,
   because ISP prefixes can change. Don't use a temporary privacy address; check
   with `ip -6 addr show dev eth0` and pick one not marked `temporary`. The
   firewall rules above already allow DNS from `fe80::/10` and the LAN prefix.
2. **Fallback: the router advertises no IPv6 DNS server.** Clients then use the
   IPv4 DNS server from DHCP, which is Pi-hole. They still use IPv6 for traffic.

Until you've verified one of these from a dual-stack client (see the
[validation checklist](#validation-checklist)), assume IPv6 clients may not be
filtered. Pi-hole's own DHCPv6 and router advertisement features stay off,
because DHCP stays on the router.

### Never expose

- Don't add router port forwards for 53, 80 or 443.
- Don't bind FTL or the dashboard to a public address.
- Don't give clients an unfiltered secondary DNS server alongside Pi-hole. They
  will use it some of the time.

## Host DNS

The host uses upstream resolvers for its own lookups, not Pi-hole. Updates,
package installs and recovery then keep working while Pi-hole is stopped.

Use the same public resolvers Pi-hole uses upstream. Configure them for the
network stack your distribution uses. Check which one is active with
`ls -l /etc/resolv.conf` and `systemctl is-active systemd-networkd NetworkManager`.

**Ubuntu Server (netplan + systemd-resolved).** In the file under
`/etc/netplan/` that configures `eth0`, add:

```yaml
      dhcp4-overrides:
        use-dns: false
      dhcp6-overrides:
        use-dns: false
      ra-overrides:
        use-dns: false
      nameservers:
        addresses: [9.9.9.9, 149.112.112.112]
```

```bash
sudo netplan try        # reverts automatically unless you confirm
sudo ln -sf ../run/systemd/resolve/resolv.conf /etc/resolv.conf
```

The symlink makes the host query those resolvers directly instead of
`127.0.0.53`, which now reaches Pi-hole. `ra-overrides` matters if you chose
the preferred IPv6 option, because the router would otherwise hand the host
Pi-hole's address.

**NetworkManager (Raspberry Pi OS, Debian with a desktop).**

```bash
nmcli -t -f NAME,DEVICE connection show --active
sudo nmcli connection modify "CONNECTION-NAME" \
  ipv4.ignore-auto-dns yes ipv4.dns "9.9.9.9 149.112.112.112" \
  ipv6.ignore-auto-dns yes
sudo nmcli connection up "CONNECTION-NAME"
```

**Debian with ifupdown.** `/etc/resolv.conf` is written by the DHCP client.
With `isc-dhcp-client`, add this to `/etc/dhcp/dhclient.conf`:

```text
supersede domain-name-servers 9.9.9.9, 149.112.112.112;
```

With `dhcpcd`, add these to `/etc/dhcpcd.conf`:

```text
nooption domain_name_servers
static domain_name_servers=9.9.9.9 149.112.112.112
```

Then renew the lease or reboot.

**Check it either way.** `/etc/resolv.conf` must not list `127.0.0.1`, `::1`,
`127.0.0.53`, the host's own addresses, or the Pi-hole host. Then confirm the
host resolves names with Pi-hole stopped:

```bash
cat /etc/resolv.conf
sudo systemctl stop pihole-FTL
getent hosts example.com
sudo systemctl start pihole-FTL
```

Never point Pi-hole's upstreams at the host, `127.0.0.1`, `::1`, or anything
that resolves back through Pi-hole. Check with
`sudo pihole-FTL --config dns.upstreams`.

## 4. Validate from one client, then switch the router

Before changing the router, test from one LAN client using the host's address
directly:

```bash
nslookup example.com 192.0.2.10
```

Windows clients can use `Resolve-DnsName example.com -Server 192.0.2.10 -DnsOnly`.
Check that the query appears under that client in the dashboard's **Query Log**
(`http://192.0.2.10/admin/`).

Then set the router's DHCP DNS server to `192.0.2.10`, with no secondary DNS
server. Clients pick up the change when they renew their lease. Reconnect a
device to apply it immediately.

## Operations

| Task | Procedure |
| --- | --- |
| Status | `pihole status`; `systemctl status pihole-FTL` |
| See aggregate query activity and filtering status in a desktop window | [Pi-hole Overview](../desktop/README.md) |
| Read blocking status and aggregate DNS statistics from an MCP client | [Pi-hole MCP server](../pihole-mcp/README.md) |
| Logs | `journalctl -u pihole-FTL`; `/var/log/pihole/FTL.log` |
| Restart | `sudo systemctl restart pihole-FTL` |
| Version | `pihole -v` |
| Update | Teleporter backup first, then `sudo pihole -up` |
| Backup | Dashboard **Settings > Teleporter > Export**. Store the file off the host and out of Git. |
| Restore | Fresh install and exposure steps, import the Teleporter backup, then [re-check settings](#after-a-restore-or-import) |
| Maintenance or shutdown | See [Maintenance](#maintenance-and-shutdown) |
| Removal | See [Removal](#removal) |

The installer enables `pihole-FTL` at boot, so Pi-hole comes back after a
reboot without manual steps. Check with `systemctl is-enabled pihole-FTL`.

### After a restore or import

A Teleporter import replaces `pihole.toml`, so it can undo the exposure
settings. Check these after every import:

```bash
sudo pihole-FTL --config dns.listeningMode   # expect LOCAL
sudo pihole-FTL --config dns.interface       # expect the host's LAN interface
sudo pihole-FTL --config dns.upstreams       # public resolvers, never Pi-hole itself
sudo pihole-FTL --config webserver.port      # default or your LAN binding
sudo pihole-FTL --config dhcp.active         # expect false
```

### Maintenance and shutdown

Clients lose DNS while the host is down. Before stopping it for more than a
quick restart:

1. Change the router's DHCP DNS server to a fallback, such as the router itself
   or a public resolver. This fallback is unfiltered.
2. Wait for clients to renew their leases, or reconnect the important ones.
   Lowering the router's lease time a day ahead makes this faster.
3. Stop or reboot the host.
4. When it's back, run the [validation checklist](#validation-checklist) steps
   for DNS and blocking from one client, then point the router back at
   `192.0.2.10`.

### Removal

1. Point the router's DHCP DNS back at its previous setting and reconnect
   clients, so nothing depends on the host.
2. Export a final Teleporter backup if you might reinstall.
3. Run `sudo pihole uninstall`. It also removes the systemd-resolved drop-in
   and restarts systemd-resolved.
4. Undo the firewall rules ([nftables](#debian-and-raspberry-pi-os-nftables) or
   [ufw](#ubuntu-ufw)).
5. If you changed the host's DNS settings and want the defaults back, revert
   them. On Ubuntu, restore the stub symlink:

   ```bash
   sudo ln -sf ../run/systemd/resolve/stub-resolv.conf /etc/resolv.conf
   ```

6. Confirm the host still resolves names with `getent hosts example.com`, and
   that a client resolves through the router.

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| FTL won't start | `journalctl -u pihole-FTL -b`; `sudo ss -tulpn \| grep ':53\s'` for another service on port 53 |
| Client gets no answer | Firewall allows its subnet; `dns.listeningMode` is `LOCAL` and the client is on a directly connected subnet; the host address didn't change |
| Dashboard unreachable | Firewall allows 80/443 from the client; `webserver.port` matches the host's current address |
| Some ads not blocked | Client may use IPv6 DNS from the router, a secondary DNS server, or browser Secure DNS / Android Private DNS. Check the Query Log for that client. |
| Host can't resolve names | Work through [Host DNS](#host-dns); make sure `/etc/resolv.conf` doesn't point at Pi-hole |
| Update fails | Host DNS must work without Pi-hole; check `getent hosts github.com` |

DNS filtering can't remove ads served from the same domains as wanted content,
including many video ads.

## Validation checklist

Run this on each validated distribution before calling it supported. Record
the results privately; don't commit real addresses.

- [ ] Installed using only this guide; no Windows or container tooling.
- [ ] After a full host reboot, with no manual steps, a LAN client resolves
      `example.com` through `192.0.2.10`.
- [ ] A test domain added to the deny list returns `0.0.0.0` (`::` for AAAA)
      and shows as blocked in the Query Log for that client. Remove it after.
- [ ] A client outside the LAN subnet, or on an interface Pi-hole shouldn't
      serve, gets no DNS answer and can't reach the dashboard.
- [ ] A port scan from outside the LAN shows 53, 80 and 443 closed; the router
      has no port forwards.
- [ ] From a dual-stack client: its DNS servers list only Pi-hole addresses
      (or no IPv6 DNS in the fallback option), and IPv6 queries from it are
      filtered and appear in the Query Log.
- [ ] With `pihole-FTL` stopped, the host still resolves `example.com`.
- [ ] Removal following this guide leaves clients resolving through the router
      and the host resolving by itself.
