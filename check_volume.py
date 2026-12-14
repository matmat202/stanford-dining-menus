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

A third answer, 2026-12-14: EVERY hall closed. From Dec 14 the scrape returns 0 menus
with clean evidence (252 slots read, 0 errors, 0 blind). Publishing that is wrong — the
page needs halls to say "every hall is closed", and breakcheck.cjs refuses a hall-less
payload — but refusing the whole publish froze cafés, trucks and library hours (the data
that DOES change over break) for three weeks, and turned the backstop red twice a day.
So `closed()` names that case and main() exits 3: "keep the LIVE menus, ship the rest".
verdict() is unchanged — an empty payload is still never "ok" — and exit 3 is only ever
reached with positive evidence; missing or dirty evidence still exits 1.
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


CLOSED_EXIT = 3


def closed(site, raw):
    """True only for an EMPTY payload whose scrape positively says every slot was closed:
    menus.json present, slots read, 0 errors, 0 blind. Anything less is not evidence."""
    if len(site.get("menus", {})) or len(site.get("dishes", [])):
        return False
    if not isinstance(raw, dict):
        return False
    scanned, blind, errors = raw.get("slots_scanned"), raw.get("slots_blind"), raw.get("errors")
    return (isinstance(scanned, int) and scanned > 0 and blind == []
            and errors is not None and not errors)


def main(argv):
    site_dir = argv[1] if len(argv) > 1 else (os.environ.get("DINING_SITE") or "site")
    site, raw = load(site_dir)
    if closed(site, raw):
        print(f"  every hall closed: 0 menus from {raw['slots_scanned']} slot(s) read with "
              f"0 errors and 0 blind — keep the live menus, ship the rest (exit {CLOSED_EXIT})")
        return CLOSED_EXIT
    ok, msg = verdict(site, raw)
    print(("  " if ok else "") + msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
