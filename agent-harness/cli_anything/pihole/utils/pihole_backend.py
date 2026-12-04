"""Run local, read-only Pi-hole FTL commands."""

import json
from pathlib import Path
import shutil
import subprocess


def _run(*args: str) -> str:
    executable = shutil.which("pihole-FTL")
    if not executable:
        raise RuntimeError("Pi-hole FTL v6 is required. Put pihole-FTL on PATH.")
    try:
        result = subprocess.run(
            [executable, *args],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            encoding="utf-8",
            check=True,
            timeout=30,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError("Pi-hole FTL timed out after 30 seconds.") from exc
    except subprocess.CalledProcessError as exc:
        raise RuntimeError(f"Pi-hole FTL failed (exit {exc.returncode}).") from exc
    except (OSError, UnicodeError) as exc:
        raise RuntimeError("Could not read output from Pi-hole FTL.") from exc
    return result.stdout.strip()


def version() -> str:
    output = _run("--version")
    if not output:
        raise RuntimeError("Pi-hole FTL returned an empty version.")
    return output


def query(snapshot: Path, sql: str) -> list[dict]:
    """Execute an internal SELECT against a standalone gravity snapshot."""
    snapshot = snapshot.resolve()
    if not snapshot.is_file():
        raise RuntimeError("Provide an existing gravity database snapshot.")
    if any(Path(f"{snapshot}{suffix}").exists() for suffix in ("-wal", "-shm", "-journal")):
        raise RuntimeError("Use a standalone snapshot with no SQLite sidecar files.")

    uri = f"{snapshot.as_uri()}?immutable=1"
    output = _run(
        "sqlite3", "-batch", "-bail", "-init", "/dev/null",
        "-readonly", "-json", uri, sql,
    )
    try:
        rows = json.loads(output) if output else []
    except ValueError as exc:
        raise RuntimeError("Pi-hole FTL returned invalid SQLite JSON.") from exc
    if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
        raise RuntimeError("Pi-hole FTL returned unexpected SQLite JSON.")
    return rows
