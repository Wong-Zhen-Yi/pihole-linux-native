# Pi-hole Overview

A read-only Electron workspace for a Pi-hole v6 server on your LAN. The overview
shows query totals, blocked share, active clients, a 6- or 24-hour activity chart,
and the server's filtering state. **Original dashboard** opens the same server's
`/admin/` interface in your default browser. Use that interface for query logs,
filtering rules, settings and Teleporter.

## Run from the checkout

Install Node.js 22.12 or newer on the desktop computer. Run these commands from
the repository root.

```sh
npm --prefix desktop ci
npm --prefix desktop start
```

The commands work in a Linux terminal, Windows PowerShell or macOS Terminal.
This version runs from source, with Linux verified. Install the Pi-hole server
separately using the [Linux host guide](../linux/README.md).

On first launch the overview shows demo data. Choose **Connection**, enter your
Pi-hole v6 dashboard address and application password, then select **Connect**.
`http://pi.hole` requires this computer to already use Pi-hole for DNS. You can
also use the LAN address and port, for example `http://192.0.2.10`. A trailing
`/admin/` is accepted. Leave the password blank for passwordless API access or
create an application password in the original dashboard's API settings. Use
trusted HTTPS where available. HTTP sends credentials in cleartext over the LAN.

Use the refresh button, F5, or Ctrl+R (Cmd+R on macOS) to read fresh data. The
range control changes the chart only. The totals and filtering state come from
Pi-hole's current API snapshot. While a panel is unavailable the others can
still show results. To end the API session, choose **Connection > Disconnect**
or close the window.

## Commands and configuration

| Command from the repository root | Purpose |
| --- | --- |
| `npm --prefix desktop ci` | Install locked dependencies after cloning or updating |
| `npm --prefix desktop start` | Open the desktop overview |
| `npm --prefix desktop run demo` | Open synthetic data in a temporary Electron profile |
| `npm --prefix desktop run verify` | Check JavaScript syntax and run loopback API tests |
| `npm --prefix desktop run test:ui` | Test the real Electron window with a mock server |
| `npm --prefix desktop run render` | Run the UI tests and write demo screenshots to `desktop/artifacts/` |

| Setting | Default | Behavior |
| --- | --- | --- |
| Dashboard address | `http://pi.hole` | A successful connection saves the server origin in `connection.json` |
| `PIHOLE_OVERVIEW_DATA_DIR` | Electron's per-user app data directory | Overrides the desktop profile path. Demo mode uses its own temporary directory |

The desktop clears the password after connecting and keeps the API session ID in
memory. It reads aggregate data only. Desktop refreshes and session operations do
not change Pi-hole rules, client DNS, firewall settings or the Linux service.
The app runs in the foreground. Update it from a checkout and rerun `npm ci`.

## Design and checks

The overview puts the query history first, with purple blocked traffic stacked
under the remaining DNS traffic. Four totals sit above it for a quick scan.
The plum navigation rail becomes a top navigation bar at narrow widths. The
original dashboard is one click away from the overview or connection form.

`main.mjs` owns the window and the app profile. `connection.mjs` uses the shared
Pi-hole v6 client from `chrome-extension/api.mjs` for authentication and reads.
`ui/` contains the chart, views, sample data and styles. The sandboxed renderer
uses a fixed bridge for connection actions and opens the original in the browser.

The UI tests require a graphical display. On Linux with Xvfb, use
`xvfb-run -a npm --prefix desktop run render`. The tests use synthetic data, check
the browser handoff URL without launching the system browser, and never contact
a real Pi-hole. Use the [Linux validation checklist](../linux/README.md#validation-checklist)
to verify client DNS separately.
