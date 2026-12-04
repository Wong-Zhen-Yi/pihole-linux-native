# CLI-Anything for Pi-hole

Inspect a standalone Pi-hole v6 gravity database snapshot without starting
FTL as a service. The CLI uses the installed `pihole-FTL sqlite3` command.

## Install

Use Python 3.10+ on Linux with Pi-hole FTL v6 on PATH. From the repository root:

```bash
python3 -m venv agent-harness/.venv
source agent-harness/.venv/bin/activate
python -m pip install -e ./agent-harness
cli-anything-pihole --help
```

## Inspect a snapshot

Supply a trusted, complete SQLite snapshot made by a SQLite-aware backup
process. Keep real snapshots out of Git and leave the file unchanged while reading it. A database that is still
being written or has accompanying WAL, SHM or journal files is unsuitable.

```bash
cli-anything-pihole --json version
cli-anything-pihole --database ./gravity.snapshot.db --json gravity summary
cli-anything-pihole --database ./gravity.snapshot.db --json gravity lookup example.com
cli-anything-pihole --database ./gravity.snapshot.db
```

The last command enters the REPL. Type `help` or use a command such as
`--json gravity lookup example.com`.

The summary counts stored rows, including disabled entries and repeated
domains from different sources. Lookup reports exact allow and deny rules,
plus matching gravity and antigravity source IDs and enabled flags. An empty
`matches` array means no exact stored match. Lookup first converts the name
the way FTL stores it: a trailing dot is dropped, ASCII is lowercased, and an
internationalized name becomes its nontransitional punycode form, so
`faß.example` looks up `xn--fa-hia.example`, not `fass.example`. Underscores
and the label hyphens FTL accepts, as in `_acme-challenge.example`, are kept.
Put `--` before a name that starts with a hyphen. DNS outcomes also depend on
client groups, regex rules, blocking state and other runtime settings.

Pass `--json` before the command for one JSON object on stdout. Invalid
requests and backend errors exit nonzero with diagnostics on stderr.

## Test

From the repository root, with the virtual environment active:

```bash
python -m pip install pytest
CLI_ANYTHING_FORCE_INSTALLED=1 python -m pytest agent-harness/cli_anything/pihole/tests -v
```

Tests need the local FTL executable. They create their own temporary database
and exercise the installed console command without contacting a DNS service.

## License

The harness is part of this repository and follows its EUPL 1.2 license,
except `utils/repl_skin.py`. That file is a modified copy from
[CLI-Anything](https://github.com/HKUDS/CLI-Anything) under the Apache License
2.0, with the full text in `utils/LICENSE.repl_skin`.
