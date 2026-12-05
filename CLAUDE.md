# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md (imported above) is the source of truth for fork purpose, safety
rules, deployment invariants and upstream PR rules. This file adds the parts
AGENTS.md does not cover: how the pieces connect and the commands.

## How the pieces connect

The deployment is Pi-hole installed natively on one Linux host by the upstream
installer, running as the `pihole-FTL` systemd service with its configuration in
`/etc/pihole/pihole.toml`. None of it builds this checkout's Bash source.

- **`linux/`** is documentation plus `pihole.toml.example`, a placeholder
  preseed the upstream installer reads when run with `--unattended`. Nothing
  here runs automatically.
- **`chrome-extension/`** (Manifest V3, ES modules) talks to the Pi-hole v6 HTTP
  API directly (`api.mjs`). Only the server address is persisted (default
  `http://pi.hole`). The session ID is kept in `chrome.storage.session`. It has
  no native messaging, background worker or content scripts.
- **`pihole-mcp/`** (`server.mjs`, Node 22+) is a read-only MCP server that an
  MCP client starts over stdio. It calls the Pi-hole v6 HTTP API with
  `PIHOLE_URL` and an optional `PIHOLE_APP_PASSWORD` from an env file kept
  outside the checkout, logs in per call and deletes the session afterwards.
  It exposes only `pihole_blocking_status` and `pihole_stats_summary`, with
  fixed error messages.
- **`agent-harness/`** is a Python CLI (`cli-anything-pihole`) that reads a
  copied gravity database snapshot through `pihole-FTL sqlite3`. It never
  writes the snapshot or talks to a running service. Domain lookup converts
  names to the spelling FTL stores (lowercase, nontransitional IDN) in
  `core/gravity.py`; keep that in step with FTL's gravity parser.
- **`desktop/`** is an Electron overview for the native Linux deployment. It
  reads aggregate data with the existing Pi-hole v6 API client. The original
  dashboard opens in the browser. Use the demo or loopback fixtures for UI work.
- The Windows launcher, Compose files, Windows Docker control panel, Chrome launch
  helper and `docker exec`-based MCP server are archived at the tag
  `windows-docker-final`. `linux/MIGRATION.md` uses that tag for the move and
  rollback. `pihole-mcp/` replaces the old MCP server; don't restore the
  `docker exec` version.

Shared conventions:

- Errors shown in the extension and the MCP server are fixed, safe messages,
  never raw network or server detail. Keep that pattern when adding error paths.
- Docs use placeholder addresses (`192.0.2.10`, `192.0.2.0/24`,
  `fd00:db8:1::/64`) and never real ones.

## Commands

Run from the repository root.

```bash
# Chrome extension (Node 22+); browser test needs Playwright + installed Chrome
node --test test/test_chrome_extension.mjs
node test/test_chrome_extension_browser.cjs
```

```bash
# MCP server (Node 22+), stdio tests against a mock Pi-hole API
npm --prefix pihole-mcp ci
npm --prefix pihole-mcp test
```

To run a single Node test, add `--test-name-pattern "<name>"`.

Run `npm --prefix desktop ci` and `npm --prefix desktop run verify` for desktop
checks. The [desktop guide](desktop/README.md) covers the demo and Electron UI tests.

```bash
# CLI-Anything harness (Python 3.10+, pihole-FTL v6 on PATH), venv active
python -m pip install -e ./agent-harness pytest
CLI_ANYTHING_FORCE_INSTALLED=1 python -m pytest agent-harness/cli_anything/pihole/tests -v
```

Linux/upstream source (Bash) uses the BATS suite inside distro containers:
`bash test/run.sh --distro debian_12` (`--help` lists distros). It runs whole
suites. Run it from a Linux filesystem checkout.

CI (`.github/workflows/test.yml`) runs the executable-bit check on every
`*.sh`/`*.bats`, differential ShellCheck, TruffleHog, codespell
(`.codespellignore`), editorconfig-checker, and the BATS distro matrix.
`.gitattributes` forces LF for all text files.

## Docs to keep in sync

`linux/README.md` (install, exposure, host DNS, operations, validation
checklist), `linux/MIGRATION.md`, `chrome-extension/README.md`,
`pihole-mcp/README.md`, `desktop/README.md`,
`agent-harness/cli_anything/pihole/README.md` (with both copies of the
harness `SKILL.md`) and `test/README.md`. When behavior, commands or test
coverage change, update the matching doc and the "Start here" table in the root `README.md`.
