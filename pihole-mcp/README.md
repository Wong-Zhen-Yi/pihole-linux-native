# Pi-hole MCP server

This companion lets a local Model Context Protocol (MCP) client read a Pi-hole
v6 dashboard on the trusted LAN. The client starts the server as a subprocess
and communicates over stdio. The server uses the existing Pi-hole dashboard
port.

| Tool | Result |
| --- | --- |
| `pihole_blocking_status` | Blocking state and remaining seconds for a timed change, or `null` if no timer is active |
| `pihole_stats_summary` | Aggregate total queries, blocked queries and blocked percentage |

Both tools take zero arguments. They expose aggregate counts and blocking state
only. Use the dashboard for query logs and administration.

## Setup

1. On the machine that runs your MCP client, install Node.js 22 or newer and run
   this from the repository root.

   ```bash
   npm --prefix pihole-mcp ci --omit=dev
   ```

2. Create an environment file outside the checkout, such as
   `~/.config/pihole-mcp.env`, and restrict access to your user with
   `chmod 600 ~/.config/pihole-mcp.env` before adding your credentials.
   Set `PIHOLE_URL` to the dashboard address reachable from the MCP client.
   Use the dashboard's application password for `PIHOLE_APP_PASSWORD`. Leave
   the variable unset if your Pi-hole has passwordless API access. The server
   works with `webserver.api.app_sudo = false`.

   ```dotenv
   PIHOLE_URL=https://pi.hole
   PIHOLE_APP_PASSWORD=REPLACE_WITH_YOUR_APPLICATION_PASSWORD
   ```

   Use HTTPS with a certificate Node trusts when available. With HTTP, the
   application password and session ID travel in cleartext over the trusted
   LAN. For a private CA, supply its PEM file to the child process with
   `NODE_EXTRA_CA_CERTS`.

3. Add a local stdio server named `pihole` to your MCP client's configuration.
   Replace both file paths with absolute paths and use the absolute path to
   Node if the client cannot find it on its PATH.

   ```json
   {
     "mcpServers": {
       "pihole": {
         "command": "node",
         "args": [
           "--env-file=/absolute/path/to/pihole-mcp.env",
           "/absolute/path/to/pihole-windows-tailscale/pihole-mcp/server.mjs"
         ]
       }
     }
   }
   ```

4. Reload the client and ask it to show the Pi-hole blocking status. Compare the
   result with the dashboard. If the tool reports HTTP 401, check the
   application password and whether it has been regenerated. For a connection
   error, check the dashboard URL, LAN access and TLS trust.

Remove the `pihole` entry from your client to disconnect it. Follow
[Pi-hole's authentication guide](https://docs.pi-hole.net/api/auth/) for
application password and session details.

## Tests

From the repository root, install development dependencies and run the stdio
integration tests against a mock Pi-hole v6 API.

```bash
npm --prefix pihole-mcp ci
npm --prefix pihole-mcp test
```
