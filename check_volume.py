#!/usr/bin/env python3
"""The publish gate: is a thin payload a broken scrape, or a closed campus?

Both publish.sh and backstop.sh used to ask this with a volume threshold —
`n < 60 menus or dishes < 120` means "upstream likely changed". That is a proxy,
and on 2026-12-13 it failed in both directions at once:

  * it REFUSED a correct payload. Winter break: R&DE served 12/12-12/13 and closed
    the rest of the week, so the scrape returned 23 menus / 81 dishes with 0 errors.
    Every dish in it was right. The public site stayed 72 h stale behind the refusal,
    and would have stayed stale for the whole of break.
  * it would have PASSED a broken one. The threshold only looks at totals, so a
    renamed dish class during a term-full week still clears 60/120 on the halls that
    happen to parse, and nothing says the others went blind.

So ask the question directly instead. `scrape.py` now records, per slot, whether the
response carried any <li> markup at all. A closed hall returns none (measured: 26,096
bytes, 0 <li>); a slot that carries list markup and yields no dishes is the parser
going blind. `slots_blind` is that list, and it is the real signal.

Volume stays, demoted to what it can actually support: with the integrity signal clean
a thin week is reported and allowed; with the signal ABSENT (a menus.json written
before this change) nothing here can see the difference, so the old threshold still
blocks. Fail closed on missing evidence, never on evidence that says "fine".
"""
import json
import os
import sys

MIN_MENUS = 60
MIN_DISHES = 120


def load(site_dir):
    site = json.load(open(os.path.join(site_dir, "data", "site.json")))
    try:
        raw = json.load(open(os.path.join(site_dir, "data", "menus.json")))
    except FileNotFoundError:
        raw = None
    return site, raw


def verdict(site, raw):
    """-> (ok: bool, message: str). Never raises on a shape it does not recognise.

    Every passing message opens with the same `gate ok: N menus, M distinct dishes`
    so one grep reads the counts off any of the three routes through here
    (test_publish_scope.py does exactly that).
    """
    n, dishes = len(site.get("menus", {})), len(site.get("dishes", []))
    ok = f"gate ok: {n} menus, {dishes} distinct dishes"

    if n == 0 or dishes == 0:
        return False, f"REFUSING TO PUBLISH: payload is empty ({n} menus / {dishes} dishes)"

    # Absent evidence is NOT clean evidence: an older menus.json, or none beside
    # site.json, tells us nothing about the parser, so the blunt threshold still rules.
    why_blind = None
    if raw is None:
        why_blind = "no menus.json beside site.json"
    elif raw.get("slots_blind") is None or raw.get("slots_scanned") is None:
        why_blind = "menus.json predates the parse-integrity probe"

    if why_blind:
        if n >= MIN_MENUS and dishes >= MIN_DISHES:
            return True, f"{ok} — {why_blind}, so the {MIN_MENUS}/{MIN_DISHES} volume threshold alone cleared it"
        return False, (f"REFUSING TO PUBLISH: only {n} menus / {dishes} distinct dishes, "
                       f"and {why_blind} — with no way to tell a closed campus from a "
                       f"blind parser, the {MIN_MENUS}/{MIN_DISHES} volume threshold blocks")

    errors = raw.get("errors")
    if errors:
        return False, (f"REFUSING TO PUBLISH: the scrape reported {errors} failed "
                       f"request(s) — the payload is missing slots, not serving them")

    blind, scanned = raw["slots_blind"], raw["slots_scanned"]
    if blind:
        return False, (f"REFUSING TO PUBLISH: {len(blind)} slot(s) returned list markup "
                       f"but no dishes — the parser has gone blind, upstream changed. "
                       f"First: {', '.join(blind[:3])}")

    if n < MIN_MENUS or dishes < MIN_DISHES:
        return True, (f"{ok} — thin week, under the {MIN_MENUS}/{MIN_DISHES} threshold, "
                      f"but {scanned} slot(s) were read with 0 errors and 0 blind, so the "
                      f"halls are closed, not the parser broken")

    return True, f"{ok} ({scanned} slots read, 0 blind)"


def main(argv):
    site_dir = argv[1] if len(argv) > 1 else (os.environ.get("DINING_SITE") or "site")
    ok, msg = verdict(*load(site_dir))
    print(("  " if ok else "") + msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
