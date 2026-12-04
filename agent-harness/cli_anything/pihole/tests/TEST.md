# Test plan

- `test_core.py` covers domain normalization against FTL's stored spelling
  (nontransitional IDN, underscores, accepted hyphens, IDNA2008 codepoint
  and bidi rules, each case checked against FTL 6.9 `gravity parseList`),
  invalid input, the missing backend error, process failures, malformed
  backend JSON and unsafe snapshots.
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

The installed console command passed all 44 tests with FTL 6.9 and Python 3.14.
The fixture suite covers offline inspection. LAN DNS and live service behavior
require separate deployment validation. The Debian 12 BATS suite could not
start because Docker was unavailable.

```text
============================= test session starts ==============================
platform linux -- Python 3.14.4, pytest-9.2.0, pluggy-1.7.0 -- agent-harness/.venv/bin/python
rootdir: agent-harness
collecting ... collected 44 items

cli_anything/pihole/tests/test_core.py::test_normalize_domain[EXAMPLE.COM.-example.com] PASSED [  2%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[b\xfccher.example-xn--bcher-kva.example] PASSED [  4%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[fa\xdf.example-xn--fa-hia.example] PASSED [  6%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[FASS.example-fass.example] PASSED [  9%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[_acme-challenge.example-_acme-challenge.example] PASSED [ 11%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[-foo.example--foo.example] PASSED [ 13%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[foo-.example-foo-.example] PASSED [ 15%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[localhost-localhost] PASSED [ 18%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[_\xdf.example-xn--_-qfa.example] PASSED [ 20%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\xdf_x.example-xn--_x-fia.example] PASSED [ 22%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\xdf.xn--bcher-kva.example-xn--zca.xn--bcher-kva.example] PASSED [ 25%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\xdf._acme.example-xn--zca._acme.example] PASSED [ 27%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\u05d0_\u05d1.example-xn--_-zhce.example] PASSED [ 29%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\xdf_\u0301.example-xn--_-pfa35n.example] PASSED [ 31%]
cli_anything/pihole/tests/test_core.py::test_normalize_domain[\u05d0_\u0661.example-xn--_-zhc05b.example] PASSED [ 34%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[] PASSED [ 36%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[.] PASSED [ 38%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x..example] PASSED [ 40%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x.-example] PASSED [ 43%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x.example-] PASSED [ 45%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x' OR '1] PASSED [ 47%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[x%.example] PASSED [ 50%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx] PASSED [ 52%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[value8] PASSED [ 54%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\xdf.xn--zz.example] PASSED [ 56%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\xdf.-foo.example] PASSED [ 59%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\xdf.foo-.example] PASSED [ 61%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\xdf.ab--cd.example] PASSED [ 63%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\u2603.example] PASSED [ 65%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\u200d.example] PASSED [ 68%]
cli_anything/pihole/tests/test_core.py::test_reject_invalid_domains[\u05d0_.example] PASSED [ 70%]
cli_anything/pihole/tests/test_core.py::test_missing_backend PASSED      [ 72%]
cli_anything/pihole/tests/test_core.py::test_process_errors[error0-timed out] PASSED [ 75%]
cli_anything/pihole/tests/test_core.py::test_process_errors[error1-exit 1] PASSED [ 77%]
cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[invalid JSON] PASSED [ 79%]
cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[{}] PASSED [ 81%]
cli_anything/pihole/tests/test_core.py::test_reject_bad_backend_json[[42]] PASSED [ 84%]
cli_anything/pihole/tests/test_core.py::test_reject_snapshot_with_sidecar PASSED [ 86%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_help PASSED [ 88%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_version PASSED [ 90%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_snapshot_workflow PASSED [ 93%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_lookup_matches_ftl_parsed_spellings PASSED [ 95%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_missing_database PASSED [ 97%]
cli_anything/pihole/tests/test_full_e2e.py::TestCLISubprocess::test_repl_inherits_snapshot PASSED [100%]

============================== 44 passed in 0.80s ==============================
```
