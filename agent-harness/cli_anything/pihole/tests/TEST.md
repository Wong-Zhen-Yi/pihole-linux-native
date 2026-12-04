# Test plan

- `test_core.py` covers domain normalization against FTL's stored spelling
  (nontransitional IDN, underscores and accepted hyphens), invalid input, the missing
  backend error, process failures, malformed backend JSON and unsafe snapshots.
- `test_full_e2e.py` creates a disposable gravity snapshot from the fork's SQL
  template using FTL. The installed command reports the real binary version,
  summarizes the snapshot and looks up seeded exact rules and list membership.
  Compare decoded output with fixture data and verify the database stays
  byte-for-byte identical. Check absent domains, missing databases, and REPL
  commands using the startup snapshot. A second snapshot is filled by
  `pihole-FTL gravity parseList`, so lookups are checked against the spelling
  FTL itself stores, including `faß.example` and `_acme-challenge.example`.

The fixture represents an administrator inspecting a copied database before
migration. It uses reserved example names and never starts a DNS service.

## Test results

The installed console command passed all 30 tests with FTL 6.9 and Python 3.14.
The fixture suite covers offline inspection. LAN DNS and live service behavior
require separate deployment validation. The Debian 12 BATS suite could not
start because Docker was unavailable.

```text
============================= test session starts ==============================
platform linux -- Python 3.14.4, pytest-9.2.0, pluggy-1.7.0 -- agent-harness/.venv/bin/python
rootdir: agent-harness
collecting ... collected 30 items

agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[EXAMPLE.COM.-example.com] PASSED [  3%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[b\xfccher.example-xn--bcher-kva.example] PASSED [  6%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[fa\xdf.example-xn--fa-hia.example] PASSED [ 10%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[FASS.example-fass.example] PASSED [ 13%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[_acme-challenge.example-_acme-challenge.example] PASSED [ 16%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[-foo.example--foo.example] PASSED [ 20%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[foo-.example-foo-.example] PASSED [ 23%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_normalize_domain[localhost-localhost] PASSED [ 26%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[] PASSED [ 30%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[.] PASSED [ 33%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x..example] PASSED [ 36%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x.-example] PASSED [ 40%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x.example-] PASSED [ 43%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x' OR '1] PASSED [ 46%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x%.example] PASSED [ 50%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx] PASSED [ 53%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[value8] PASSED [ 56%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_missing_backend PASSED [ 60%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_process_errors[error0-timed out] PASSED [ 63%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_process_errors[error1-exit 1] PASSED [ 66%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[invalid JSON] PASSED [ 70%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[{}] PASSED [ 73%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[[42]] PASSED [ 76%]
agent-harness/cli_anything/pihole/tests/test_core.py::test_reject_snapshot_with_sidecar PASSED [ 80%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_help PASSED [ 83%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_version PASSED [ 86%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_snapshot_workflow PASSED [ 90%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_lookup_matches_ftl_parsed_spellings PASSED [ 93%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_missing_database PASSED [ 96%]
agent-harness/cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_repl_inherits_snapshot PASSED [100%]

============================== 30 passed in 0.81s ==============================
```
