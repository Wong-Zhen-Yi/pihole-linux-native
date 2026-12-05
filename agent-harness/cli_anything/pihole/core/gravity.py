"""Read-only inventory of Pi-hole v6 gravity databases."""

from pathlib import Path
import re

import idna

from cli_anything.pihole.utils.pihole_backend import query


def _check_domain(domain: str) -> bool:
    """Mirror check_domain() in FTL's src/tools/gravity-parseList.c."""
    if not 0 < len(domain) <= 255 or not re.fullmatch(r"[a-z0-9._-]+", domain):
        return False
    labels = domain.split(".")
    if any(not 0 < len(label) <= 63 for label in labels):
        return False
    return not (labels[-1].startswith("-") or labels[-1].endswith("-"))


def _to_ascii_label(label: str) -> str:
    """Encode one UTS 46 mapped label the way libidn2 does for FTL.

    libidn2 applies the IDNA2008 label rules except that, without STD3 rules,
    it allows underscores. idna.check_label() rejects them, so it checks the
    label with each underscore replaced by a digit, which never composes with
    a following mark. Bidi rules, which check_label() applies last, are
    checked on the real label instead.
    """
    if not label.isascii():
        try:
            idna.check_label(label.replace("_", "0"))
        except idna.IDNABidiError:
            pass
        idna.check_bidi(label)
        return "xn--" + label.encode("punycode").decode("ascii")
    if label.startswith("-") or label.endswith("-"):
        raise UnicodeError("hyphen at label edge")
    if label[2:4] != "--":
        return label

    # Hyphens in positions 3 and 4 are reserved for A-labels.
    if not label.startswith("xn--"):
        raise UnicodeError("invalid A-label")
    punycode = label[4:]
    decoded = punycode.encode("ascii").decode("punycode")
    if decoded.isascii() or decoded.encode("punycode").decode("ascii") != punycode:
        raise UnicodeError("invalid A-label")
    return label


def normalize_domain(domain: str) -> str:
    """Return the spelling Pi-hole FTL stores for an exact domain rule.

    FTL lowercases ASCII names and converts any other name with libidn2's
    IDN2_NONTRANSITIONAL (UTS 46 nontransitional) processing, so ß stays a
    distinct letter instead of becoming ss.
    """
    domain = domain.removesuffix(".")
    if not domain.isascii():
        try:
            mapped = idna.uts46_remap(domain, std3_rules=False, transitional=False)
            domain = ".".join(_to_ascii_label(label) for label in mapped.split("."))
        except (idna.IDNAError, UnicodeError) as exc:
            raise ValueError("Enter a valid DNS hostname.") from exc
    domain = domain.lower()
    if not _check_domain(domain):
        raise ValueError("Enter a valid DNS hostname.")
    return domain


def summary(snapshot: Path) -> dict:
    return query(snapshot, """
        SELECT (SELECT value FROM info WHERE property = 'version') AS schema_version,
               (SELECT count(*) FROM domainlist) AS domain_rules,
               (SELECT count(*) FROM adlist) AS lists,
               (SELECT count(*) FROM gravity) AS gravity_rows,
               (SELECT count(*) FROM antigravity) AS antigravity_rows;
    """)[0]


def lookup(snapshot: Path, domain: str) -> dict:
    domain = normalize_domain(domain)
    # normalize_domain permits only [a-z0-9._-], so the value is safe to quote.
    rows = query(snapshot, f"""
        SELECT CASE type WHEN 0 THEN 'exact_allow' ELSE 'exact_deny' END AS source,
               id AS source_id, enabled
          FROM domainlist WHERE type IN (0, 1) AND domain = '{domain}'
        UNION ALL
        SELECT DISTINCT 'gravity', adlist.id, adlist.enabled
          FROM gravity JOIN adlist ON adlist.id = gravity.adlist_id
         WHERE gravity.domain = '{domain}'
        UNION ALL
        SELECT DISTINCT 'antigravity', adlist.id, adlist.enabled
          FROM antigravity JOIN adlist ON adlist.id = antigravity.adlist_id
         WHERE antigravity.domain = '{domain}'
        ORDER BY source, source_id;
    """)
    return {"domain": domain, "matches": rows}
