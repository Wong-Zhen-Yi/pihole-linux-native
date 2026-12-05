# Moving from the Windows deployment

This is a one-time move from the old Windows Docker Desktop deployment to a
native Linux host. The Windows deployment's live data is in the Docker volume
`pihole-windows_pihole-data`. You move it with a Teleporter backup, not by
copying the volume.

The Windows launcher, Compose files, Windows Docker control panel and Chrome
launch helper are archived together. To use them during the move, check out
the tag that holds the last Windows version on the Windows PC:

```powershell
git fetch origin --tags
git switch --detach windows-docker-final
```

Its `README.md`, `windows/README.md` and `windows/TAILSCALE.md` describe that
deployment. Use the same mode as before: if it ran with `-Tailscale`, keep
`-Tailscale` on every launcher command below.

## Steps

1. **Back up the Windows deployment.** Open its dashboard (by default
   `http://localhost:8080/admin/`), go to **Settings > Teleporter** and export a
   backup. Store it privately, off both hosts and out of Git.
2. **Install Pi-hole on the Linux host** and restrict exposure, following
   [README.md](README.md) sections 1–3 and [Host DNS](README.md#host-dns).
   Don't change the router yet.
3. **Import the backup** on the Linux host: dashboard
   (`http://192.0.2.10/admin/`) **Settings > Teleporter > Import**.
4. **Correct the imported settings.** The import replaces `pihole.toml` with
   the container's settings, and some of those are wrong for a native host:

   ```bash
   sudo pihole-FTL --config dns.listeningMode   # container often used ALL; set LOCAL
   sudo pihole-FTL --config dns.interface       # container used its own interface (e.g. eth0 inside Docker)
   sudo pihole-FTL --config dns.upstreams       # remove 127.0.0.1, the Windows host, 100.100.100.100
   sudo pihole-FTL --config webserver.port      # container served on 80; keep the default or your LAN binding
   sudo pihole-FTL --config dhcp.active         # expect false
   ```

   Fix any that are wrong, for example:

   ```bash
   sudo pihole-FTL --config dns.listeningMode LOCAL
   sudo pihole-FTL --config dns.interface eth0
   sudo pihole-FTL --config dns.upstreams '["9.9.9.9", "149.112.112.112"]'
   ```

   Also check **Settings > DNS > Conditional forwarding** and
   **Settings > All settings > misc.dnsmasq_lines** for entries that referred
   to Docker networks or the Windows host.
5. **Review clients and groups.** Docker Desktop's NAT may have shown every LAN
   client as the same gateway address, so client entries and group assignments
   from the container may not match real devices. Review **Clients** and
   **Groups** and reassign as needed.
6. **Validate from one LAN client** using the Linux host's address directly
   (README.md, [section 4](README.md#4-validate-from-one-client-then-switch-the-router)).
   Check that your allow/deny lists and blocklists are present, and that a
   deny-listed domain is blocked.
7. **Switch the router.** Set the router's DHCP DNS server to the Linux host.
   Leave the Windows container running until clients show up in the Linux
   host's Query Log.
8. **Stop the Windows deployment** from the tag checkout:

   ```powershell
   .\windows\pihole.ps1 Stop            # add -Tailscale if it used Tailscale
   ```

   `Stop` keeps the volume. Don't delete the volume or reset Docker Desktop.
9. **Clean up Windows-only extras**, if you used them:
   - Chrome launch helper:
     `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\windows\chrome-helper\uninstall.ps1`
   - Archived Pi-hole Desktop app: turn off **Launch at Windows sign-in** and **Start
     Pi-hole when this app opens** in its Settings, then delete the app.
   - Windows Firewall rules you created for this setup. Remove only those,
     by their names.
   - In Chrome, reload Pi-hole Companion from this branch's `chrome-extension`
     folder and connect it to `http://192.0.2.10`.
10. **Remove Tailscale DNS settings**, if the Windows deployment used
    Tailscale. In the Tailscale admin console's DNS page, remove the global
    nameserver that points at the Windows host's Tailscale address, and turn
    off **Override DNS servers** if you turned it on for Pi-hole. Stale
    settings break DNS for the whole tailnet once the container stops. If you
    ran `tailscale set --accept-dns=false` on the Windows host for this setup,
    run `tailscale set --accept-dns=true` only if it was enabled before.

## Rollback period

Keep the Windows volume and the Teleporter backup until the Linux host has run
without problems for an agreed period, for example two weeks.

To roll back during that period:

1. On the Windows PC, start Docker Desktop, then from the tag checkout run
   `.\windows\pihole.ps1 Start` (add `-Tailscale` if it used Tailscale).
2. Point the router's DHCP DNS back at the Windows host and reconnect clients.
3. Restore the Tailscale DNS settings only if you need phone DNS over Tailscale
   again.

After the rollback period, you can remove the container and volume on Windows.
Removing the volume permanently deletes the old Pi-hole data, so keep the
Teleporter backup.
