import subprocess

import pytest

from cli_anything.pihole.core.gravity import normalize_domain
from cli_anything.pihole.utils import pihole_backend as backend


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("EXAMPLE.COM.", "example.com"),
        ("bücher.example", "xn--bcher-kva.example"),
        # FTL converts with IDN2_NONTRANSITIONAL, so ß is kept, not mapped to ss.
        ("faß.example", "xn--fa-hia.example"),
        ("FASS.example", "fass.example"),
        # FTL's gravity parser stores these spellings as exact rows.
        ("_acme-challenge.example", "_acme-challenge.example"),
        ("-foo.example", "-foo.example"),
        ("foo-.example", "foo-.example"),
        ("localhost", "localhost"),
        # libidn2 does not apply IDNA2008 codepoint rules to underscores.
        ("_ß.example", "xn--_-qfa.example"),
        ("ß_x.example", "xn--_x-fia.example"),
        ("ß.xn--bcher-kva.example", "xn--zca.xn--bcher-kva.example"),
        ("ß._acme.example", "xn--zca._acme.example"),
        ("א_ב.example", "xn--_-zhce.example"),
        ("ß_\u0301.example", "xn--_-pfa35n.example"),
        ("א_١.example", "xn--_-zhc05b.example"),
    ],
)
def test_normalize_domain(value, expected):
    assert normalize_domain(value) == expected


@pytest.mark.parametrize("value", [
        "",
        ".",
        "x..example",
        "x.-example",
        "x.example-",
        "x' OR '1",
        "x%.example",
        "x" * 64,
        ("a" * 63 + ".") * 4 + "a",
        # With a non-ASCII label present, FTL rejects these ASCII labels.
        "ß.xn--zz.example",
        "ß.-foo.example",
        "ß.foo-.example",
        "ß.ab--cd.example",
        # libidn2 still applies IDNA2008 codepoint and context rules.
        "☃.example",
        "\u200d.example",
        "א_.example",
    ])
def test_reject_invalid_domains(value):
    with pytest.raises(ValueError, match="DNS hostname"):
        normalize_domain(value)


def test_missing_backend(monkeypatch):
    monkeypatch.setattr(backend.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="Put pihole-FTL on PATH"):
        backend.version()


@pytest.mark.parametrize(
    ("error", "message"),
    [
        (subprocess.TimeoutExpired("pihole-FTL", 30), "timed out"),
        (subprocess.CalledProcessError(1, "pihole-FTL"), "exit 1"),
    ],
)
def test_process_errors(monkeypatch, error, message):
    monkeypatch.setattr(backend.shutil, "which", lambda name: name)

    def fail(*args, **kwargs):
        raise error

    monkeypatch.setattr(backend.subprocess, "run", fail)
    with pytest.raises(RuntimeError, match=message):
        backend.version()


@pytest.mark.parametrize("output", ["invalid JSON", "{}", "[42]"])
def test_reject_bad_backend_json(tmp_path, monkeypatch, output):
    snapshot = tmp_path / "gravity.db"
    snapshot.touch()
    monkeypatch.setattr(backend, "_run", lambda *args: output)
    with pytest.raises(RuntimeError, match="SQLite JSON"):
        backend.query(snapshot, "SELECT 1")


def test_reject_snapshot_with_sidecar(tmp_path):
    snapshot = tmp_path / "gravity.db"
    snapshot.touch()
    snapshot.with_suffix(".db-wal").touch()
    with pytest.raises(RuntimeError, match="sidecar"):
        backend.query(snapshot, "SELECT 1")
