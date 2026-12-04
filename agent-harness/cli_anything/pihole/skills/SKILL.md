---
name: cli-anything-pihole
description: Inspect Pi-hole v6 gravity database snapshots and the local FTL version with the cli-anything-pihole command. Use for offline inventory counts and exact stored domain matches.
---

# CLI-Anything for Pi-hole

Use Python 3.10+ on Linux with Pi-hole FTL v6 on PATH. From the
pihole-linux-native checkout root, install into a virtual environment.

```bash
python3 -m venv agent-harness/.venv
source agent-harness/.venv/bin/activate
python -m pip install -e ./agent-harness
```

Pass an explicit, trusted gravity snapshot made with a SQLite-aware backup
process. Use a standalone copy with no WAL, SHM or journal alongside it.
Keep real snapshots private and out of Git.

```bash
cli-anything-pihole --json version
cli-anything-pihole --database ./gravity.snapshot.db --json gravity summary
cli-anything-pihole --database ./gravity.snapshot.db --json gravity lookup example.com
```

- `version` returns the local FTL version.
- `gravity summary` returns the schema version and stored row counts.
- `gravity lookup DOMAIN` returns exact allow and deny rules and list
  membership, with source IDs and stored enabled flags. No stored match
  produces an empty `matches` array. The name is converted to FTL's stored
  form first (lowercase, nontransitional punycode, so `faß.example` becomes
  `xn--fa-hia.example`); use `--` before a name starting with a hyphen. A
  real DNS decision also depends on runtime state such as groups, regex
  rules and blocking status.
- `repl` or running without a subcommand opens an interactive prompt.
  Pass `--database PATH` at startup to share the path across commands. Type
  `help` to list commands and `exit` to quit.

For automation, use one-shot commands and put `--json` before the command.
Parse stdout on exit code zero. For invalid requests or backend errors, read
the diagnostic on stderr.
