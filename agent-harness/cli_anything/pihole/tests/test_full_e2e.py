import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import pytest


def _resolve_cli(name):
    path = shutil.which(name)
    if path:
        print(f"[_resolve_cli] Using installed command: {path}")
        return [path]
    if os.environ.get("CLI_ANYTHING_FORCE_INSTALLED") == "1":
        raise RuntimeError(f"{name} is missing. Install the harness and activate its venv.")
    return [sys.executable, "-m", "cli_anything.pihole"]


@pytest.fixture
def snapshot(tmp_path):
    schema = Path(__file__).resolve().parents[4] / "advanced/Templates/gravity.db.sql"
    database = tmp_path / "gravity snapshot #1.db"
    seed = """
        INSERT INTO domainlist (id, type, domain, enabled)
            VALUES (1, 0, 'example.com', 1), (2, 1, 'example.com', 0),
                   (3, 3, 'example.com', 1);
        INSERT INTO adlist (id, address, enabled, type)
            VALUES (10, 'https://deny.example/list', 1, 0),
                   (20, 'https://allow.example/list', 0, 1);
        INSERT INTO gravity VALUES ('example.com', 10), ('example.com', 10);
        INSERT INTO antigravity VALUES ('example.com', 20);
    """
    subprocess.run(
        ["pihole-FTL", "sqlite3", "-batch", "-bail", "-init", os.devnull, str(database)],
        input=schema.read_text() + seed,
        text=True,
        capture_output=True,
        check=True,
        timeout=30,
    )
    original = database.read_bytes()
    assert original.startswith(b"SQLite format 3\x00")
    print(f"Temporary gravity snapshot: {database} ({len(original)} bytes)")
    yield database
    assert database.read_bytes() == original
    assert list(tmp_path.iterdir()) == [database]


class TestCLISubprocess:
    CLI_BASE = _resolve_cli("cli-anything-pihole")

    def _run(self, *args, check=True, input_text=None):
        return subprocess.run(
            [*self.CLI_BASE, *map(str, args)],
            input=input_text,
            capture_output=True,
            text=True,
            check=check,
            timeout=35,
        )

    def test_help(self):
        assert "gravity" in self._run("--help").stdout

    def test_version(self):
        expected = subprocess.check_output(["pihole-FTL", "--version"], text=True, timeout=30)
        assert json.loads(self._run("--json", "version").stdout) == {
            "ftl_version": expected.strip(),
        }

    def test_snapshot_workflow(self, snapshot):
        args = ("--database", snapshot, "--json", "gravity")
        summary = json.loads(self._run(*args, "summary").stdout)
        assert summary == {
            "schema_version": "21",
            "domain_rules": 3,
            "lists": 2,
            "gravity_rows": 2,
            "antigravity_rows": 1,
        }
        assert json.loads(self._run(*args, "lookup", "EXAMPLE.COM.").stdout) == {
            "domain": "example.com",
            "matches": [
                {"source": "antigravity", "source_id": 20, "enabled": 0},
                {"source": "exact_allow", "source_id": 1, "enabled": 1},
                {"source": "exact_deny", "source_id": 2, "enabled": 0},
                {"source": "gravity", "source_id": 10, "enabled": 1},
            ],
        }
        assert json.loads(self._run(*args, "lookup", "missing.example").stdout) == {
            "domain": "missing.example",
            "matches": [],
        }

    def test_lookup_matches_ftl_parsed_spellings(self, tmp_path):
        # Let FTL's own gravity parser decide the stored spelling.
        schema = Path(__file__).resolve().parents[4] / "advanced/Templates/gravity.db.sql"
        database = tmp_path / "parsed.db"
        subprocess.run(
            ["pihole-FTL", "sqlite3", "-batch", "-bail", "-init", os.devnull, str(database)],
            input=schema.read_text()
            + "INSERT INTO adlist (id, address) VALUES (1, 'https://list.example/');",
            text=True,
            capture_output=True,
            check=True,
            timeout=30,
        )
        source = tmp_path / "list.txt"
        source.write_text("faß.example\n_acme-challenge.example\n-foo.example\n", encoding="utf-8")
        subprocess.run(
            ["pihole-FTL", "gravity", "parseList", str(source), str(database), "1",
             "https://list.example/"],
            capture_output=True,
            check=True,
            timeout=30,
        )
        args = ("--database", database, "--json", "gravity", "lookup", "--")
        gravity_match = [{"source": "gravity", "source_id": 1, "enabled": 1}]
        for query, stored in [
            ("faß.example", "xn--fa-hia.example"),
            ("FAß.EXAMPLE.", "xn--fa-hia.example"),
            ("_acme-challenge.example", "_acme-challenge.example"),
            ("-foo.example", "-foo.example"),
        ]:
            assert json.loads(self._run(*args, query).stdout) == {
                "domain": stored,
                "matches": gravity_match,
            }
        # fass.example is a different name from faß.example and is not stored.
        assert json.loads(self._run(*args, "fass.example").stdout)["matches"] == []

    def test_missing_database(self, tmp_path):
        missing = tmp_path / "missing.db"
        result = self._run("--json", "--database", missing, "gravity", "summary", check=False)
        assert result.returncode != 0
        assert "existing gravity database snapshot" in result.stderr
        assert not result.stdout
        assert not missing.exists()

    def test_repl_inherits_snapshot(self, snapshot):
        result = self._run("--database", snapshot, input_text="gravity lookup example.com\nexit\n")
        assert "exact_allow #1 (enabled)" in result.stdout
        assert "exact_deny #2 (disabled)" in result.stdout
