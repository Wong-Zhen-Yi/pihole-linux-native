# Recommended way to run tests

The test suite is implemented with BATS and runs inside distro-specific Docker containers.

## Requirements

- Docker (with buildx support)
- Bash shell

## Run tests

From the repository root, run:

```bash
bash test/run.sh --distro debian_12
```

`test/run.sh` will:

- Build the distro test image from `test/_<distro>.Dockerfile`
- Run the mock/function BATS suite in a fresh container
- Run the fresh-install BATS suite in a separate fresh container

## Available distros

If you are unsure which distro names are valid, run:

```bash
bash test/run.sh --help
```

The help output includes the current list of supported distros.

## Chrome extension tests

Run `node --test test/test_chrome_extension.mjs` with Node.js 22 or newer.
These mocked tests cover Pi-hole v6 API requests, credentials, failure handling,
host permission scoping and popup behavior. They do not contact live Pi-hole,
alter blocking or verify client DNS. See the
[extension guide](../chrome-extension/README.md) for installation and manual checks.
Optional `node test/test_chrome_extension_browser.cjs` uses Playwright and an
installed Google Chrome to check the rendered views, query filters, safe text,
domain rule review, rejected writes and refresh/session behavior in an isolated
headless browser with mocked API responses.

These tests do not check the Linux host deployment. Validate that with the
checklist in [the Linux guide](../linux/README.md#validation-checklist).

## Pi-hole MCP server tests

Run `npm --prefix pihole-mcp ci` followed by `npm --prefix pihole-mcp test` from
the repository root with Node.js 22 or newer. The tests start the MCP server over
stdio and call its tools against a mock Pi-hole v6 API on loopback.

## Pi-hole Overview tests

Run `npm --prefix desktop ci` and `npm --prefix desktop run verify`, which
also tests `pihole-gui` registration in a temporary home directory. The optional
`npm --prefix desktop run render` runs the Electron window against synthetic
data and a loopback API and writes demo screenshots. Use `xvfb-run -a` before
the render command on Linux without a display. See the [desktop guide](../desktop/README.md).

## Pi-hole CLI-Anything harness tests

From the repository root, with the harness virtual environment active and
Pi-hole FTL v6 on PATH, run
`CLI_ANYTHING_FORCE_INSTALLED=1 python -m pytest agent-harness/cli_anything/pihole/tests -v`.
The tests build disposable gravity snapshots with `pihole-FTL sqlite3` and
`pihole-FTL gravity parseList`, and never start a DNS service. See the
[harness guide](../agent-harness/cli_anything/pihole/README.md).

## Optional: override BATS library versions

`test/run.sh` accepts optional environment variable overrides when building test images:

- `BATS_CORE_VER`
- `BATS_SUPPORT_VER`
- `BATS_ASSERT_VER`
- `BATS_MOCK_VER`
- `BATS_FILE_VER`

Example:

```bash
BATS_CORE_VER=v1.14.0 DISTRO=debian_12 bash test/run.sh
```
