/* Tests for library open/closed reasoning. Run: node libraries-logic.test.mjs
 *
 * The cases worth having are the ones a glance at the page cannot reach: a record
 * that omits its time keys because it is closed, a window that closes at midnight,
 * and the all-night study room that opens 23:55 and shuts at 08:00 the next morning.
 *
 * TZ is pinned. This machine runs America/Monterrey, one hour off Pacific, so without
 * the pin every formatted label here would be wrong by an hour and the tests would
 * encode the developer's timezone rather than the reader's. Set before any Date is
 * constructed; ESM hoists the imports above it, but neither import builds a Date.
 */
process.env.TZ = 'America/Los_Angeles';

import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
// Resolve from this file, not the shell's cwd — the publish pipeline runs it from the
// project root, where a cwd-dependent path passes locally and fails there.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const L = require(path.join(HERE, 'libraries-logic.js'));

let pass = 0, fail = 0, skipped = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? '  — ' + detail : ''}`); }
};
/* Not a pass. For a real-payload probe whose subject is legitimately absent this week
 * — SUL shuts the after-hours room over breaks — where asserting presence would red a
 * correct payload and asserting nothing would claim coverage never taken. Counted and
 * printed in the summary so a skip that becomes permanent is visible in publish output. */
const skip = (name, why) => { skipped++; console.log(`  SKIP ${name}  — ${why}`); };

/** An instant in Pacific time, written the way the source writes them. */
const pt = (iso) => new Date(iso + '-07:00');
const rec = (day, weekday, open, close) =>
  ({ day, weekday, closed: false, opens_at: `${day}T${open}:00.000-07:00`,
     closes_at: `${close.length > 5 ? close : day + 'T' + close + ':00.000'}-07:00` });
/** A closed day exactly as the API emits it: no time keys whatsoever. */
const shut = (day, weekday) => ({ day, weekday, closed: true });

console.log('\n1. a closed record omits its time keys — the shape that breaks naive parsers');
{
  check('span(closed) is null', L.span(shut('2026-10-18', 'Sunday')) === null);
  check('span(undefined) is null', L.span(undefined) === null);
  check('span({}) is null', L.span({}) === null);
  check('closed:false but no times is still null',
    L.span({ day: '2026-10-18', weekday: 'Sunday', closed: false }) === null);
  check('no throw on an all-closed week',
    L.libraryStatus([shut('2026-10-18', 'Sunday')], pt('2026-10-18T12:00')).neverThisWeek === true);
}

console.log('\n2. a plain daytime window — Business Library, Mon–Fri 09:00–17:00');
{
  const h = [shut('2026-10-18', 'Sunday'), rec('2026-10-19', 'Monday', '09:00', '17:00')];
  check('Monday 10:00 open', L.libraryStatus(h, pt('2026-10-19T10:00')).open === true);
  check('Monday 10:00 until 5pm', L.libraryStatus(h, pt('2026-10-19T10:00')).until === '5pm');
  check('Monday 08:00 closed', L.libraryStatus(h, pt('2026-10-19T08:00')).open === false);
  check('Monday 08:00 opens 9am', L.libraryStatus(h, pt('2026-10-19T08:00')).opensAt === '9am');
  check('Monday 18:00 closed', L.libraryStatus(h, pt('2026-10-19T18:00')).open === false);
  check('exactly at open is open', L.libraryStatus(h, pt('2026-10-19T09:00')).open === true);
  check('exactly at close is closed', L.libraryStatus(h, pt('2026-10-19T17:00')).open === false,
    'a venue shutting at 5pm is not open at 5pm');

  // NOON. fmt12's `h >= 12 ? 'pm' : 'am'` differs from `h > 12` and from `h >= 13` at
  // exactly one hour, and every time in this file was 0, 8, 9, 17 or 23 — so both mutants
  // survived mutwatch (2026-11-22, libraries-logic 55/64). '12am' at midnight above does
  // not cover it: that is the 'am' side of the same expression.
  const noon = [rec('2026-10-19', 'Monday', '09:00', '12:00'),
                rec('2026-10-20', 'Tuesday', '12:00', '17:00')];
  check('a window closing at noon says 12pm, not 12am',
    L.libraryStatus(noon, pt('2026-10-19T10:00')).until === '12pm',
    L.libraryStatus(noon, pt('2026-10-19T10:00')).until);
  check('...and one opening at noon says 12pm too',
    L.libraryStatus(noon, pt('2026-10-20T09:00')).opensAt === '12pm',
    L.libraryStatus(noon, pt('2026-10-20T09:00')).opensAt);
  check('CONTROL: 11:59 is still am — the pair pins the boundary, not just the hour',
    L.libraryStatus([rec('2026-10-19', 'Monday', '09:00', '11:59')],
                    pt('2026-10-19T10:00')).until === '11:59am',
    L.libraryStatus([rec('2026-10-19', 'Monday', '09:00', '11:59')],
                    pt('2026-10-19T10:00')).until);
}

console.log('\n3. closing at midnight — Green, Monday 08:00 to Tuesday 00:00');
{
  const h = [rec('2026-10-19', 'Monday', '08:00', '2026-10-20T00:00')];
  check('Monday 23:30 open', L.libraryStatus(h, pt('2026-10-19T23:30')).open === true);
  check('Monday 23:30 until 12am', L.libraryStatus(h, pt('2026-10-19T23:30')).until === '12am');
  check('Tuesday 00:30 closed', L.libraryStatus(h, pt('2026-10-20T00:30')).open === false);
  check('counts as late', L.isLate(h) === true);
}

console.log('\n4. the all-night room — Green East, 23:55 Monday to 08:00 Tuesday');
{
  // This is the case cafes-logic.js needs an explicit `overnight` flag for. Here the
  // record already names the day it closes on, so nothing special happens.
  const h = [rec('2026-10-19', 'Monday', '23:55', '2026-10-20T08:00')];
  check('Monday 23:58 open', L.libraryStatus(h, pt('2026-10-19T23:58')).open === true);
  check('Tuesday 03:00 open', L.libraryStatus(h, pt('2026-10-20T03:00')).open === true,
    'the small hours carried over, with no overnight branch');
  check('Tuesday 03:00 until 8am', L.libraryStatus(h, pt('2026-10-20T03:00')).until === '8am');
  check('Tuesday 09:00 closed', L.libraryStatus(h, pt('2026-10-20T09:00')).open === false);
  check('Monday 12:00 closed', L.libraryStatus(h, pt('2026-10-19T12:00')).open === false);
  check('Monday 12:00 opens 11:55pm',
    L.libraryStatus(h, pt('2026-10-19T12:00')).opensAt === '11:55pm');
}

console.log('\n5. the next opening can be days away — a weekend-shut library');
{
  const h = [rec('2026-10-23', 'Friday', '09:00', '17:00'),
             shut('2026-10-24', 'Saturday'), shut('2026-10-25', 'Sunday'),
             rec('2026-10-26', 'Monday', '09:00', '17:00')];
  const st = L.libraryStatus(h, pt('2026-10-24T14:00'));
  check('Saturday afternoon closed', st.open === false);
  check('names Monday as the next day', st.opensDay === 'Monday');
  check('picks the soonest, not the first listed', st.opensAt === '9am');
  check('label names the weekday when far off',
    L.statusLabel(st) === 'Opens Monday 9am', L.statusLabel(st));
  const soon = L.libraryStatus(h, pt('2026-10-23T07:00'));
  check('label omits the weekday when within the day',
    L.statusLabel(soon) === 'Opens 9am', L.statusLabel(soon));
}

console.log('\n6. defensive — a record whose close is not after its open');
{
  check('close == open rejected',
    L.span(rec('2026-10-19', 'Monday', '09:00', '09:00')) === null);
  check('close before open rejected',
    L.span(rec('2026-10-19', 'Monday', '17:00', '09:00')) === null);
  check('unparseable date rejected',
    L.span({ closed: false, opens_at: 'not-a-date', closes_at: 'also-not' }) === null);
}

console.log('\n7. labels and counts');
{
  const open = [rec('2026-10-19', 'Monday', '08:00', '2026-10-20T00:00')];
  check('open label', L.statusLabel(L.libraryStatus(open, pt('2026-10-19T10:00')))
    === 'Open until 12am');
  check('closed-all-week label',
    L.statusLabel({ open: false, neverThisWeek: true }) === 'Closed this week');
  check('empty status label is blank', L.statusLabel(null) === '');
  check('not late when it shuts at 17:00',
    L.isLate([rec('2026-10-19', 'Monday', '09:00', '17:00')]) === false);
  check('isLate survives an all-closed week', L.isLate([shut('2026-10-18', 'Sunday')]) === false);
  const venues = [{ hours: open }, { hours: [shut('2026-10-19', 'Monday')] }];
  check('openCount counts only the open', L.openCount(venues, pt('2026-10-19T10:00')) === 1);
  check('openCount on empty input is 0', L.openCount(null, pt('2026-10-19T10:00')) === 0);
  check('weekLabel marks a closed day',
    L.weekLabel([shut('2026-10-18', 'Sunday')])[0] === 'Sun closed');
}

console.log('\n8. against the real scraped payload, not a fabrication');
{
  const p = path.join(HERE, 'data/libraries.json');
  if (!fs.existsSync(p)) {
    check('data/libraries.json present', false, 'run `python3 scrape_libraries.py` first');
  } else {
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    // The payload is a ROLLING week. Probe days must come from the payload itself:
    // the dates this block used to hard-code aged out of the window and the
    // after-hours assertion then failed on correct data, blocking a publish.
    const week = d.venues[0].hours.map(h => h.day);
    const DAY0 = week[0];
    const nextDay = (day) =>
      new Date(Date.parse(day + 'T12:00:00-07:00') + 864e5).toISOString().slice(0, 10);
    check('24 libraries', d.venues.length === 24, `got ${d.venues.length}`);
    check('every venue has 7 day records',
      d.venues.every(v => v.hours.length === 7));
    check('no venue record carries times while closed',
      d.venues.every(v => v.hours.every(h => !h.closed || (!h.opens_at && !h.closes_at))));
    // The whole point of the probe: every one of these must evaluate without throwing.
    let threw = null;
    for (const v of d.venues) {
      for (const hhmm of [`${DAY0}T03:00`, `${DAY0}T10:00`, `${DAY0}T23:59`]) {
        try { L.libraryStatus(v.hours, pt(hhmm)); L.statusLabel(L.libraryStatus(v.hours, pt(hhmm))); }
        catch (e) { threw = `${v.id} @ ${hhmm}: ${e.message}`; }
      }
    }
    check('no venue throws at 03:00, 10:00 or 23:59', threw === null, threw || '');
    const slac = d.venues.find(v => v.id === 'slac');
    check('slac is closed all week',
      slac && L.libraryStatus(slac.hours, pt(`${DAY0}T10:00`)).neverThisWeek === true);
    /* This used to pin slac to the LAST slot, which only worked while it was the one
     * library closed all week. Over the winter closure 23 of 24 are closed and slac
     * sorts at its alphabetical place among them (scrape_libraries.py sorts by
     * (not open_this_week, name)), so the pin red a correct payload and refused the
     * 2026-12-23 publish. Assert the ordering CONTRACT instead — it holds in both
     * regimes, and unlike the pin it also covers the other 23 venues. */
    const never = d.venues.map(v => L.libraryStatus(v.hours, pt(`${DAY0}T10:00`)).neverThisWeek === true);
    const lastOpen = never.lastIndexOf(false), firstNever = never.indexOf(true);
    check('every open library sorts before every closed-all-week one',
      firstNever < 0 || lastOpen < 0 || firstNever > lastOpen,
      `${never.filter(x => !x).length} open, ${never.filter(x => x).length} closed; `
      + `last open at ${lastOpen}, first closed at ${firstNever}`);
    // ...and within each of those two groups, by name. Keeps the check above from
    // going vacuous in a week where every library is open or every one is shut.
    // Codepoint order, not localeCompare: the producer is Python's list.sort, which
    // puts 'SLAC...' before 'Science...' because 'L' < 'c'. localeCompare folds case
    // and reported that correct pair as misordered.
    const misordered = (from, to) => d.venues.slice(from, to)
      .map(v => v.name).find((n, i, a) => i > 0 && a[i - 1] > n);
    const badOpen = firstNever < 0 ? misordered(0, d.venues.length) : misordered(0, firstNever);
    const badNever = firstNever < 0 ? undefined : misordered(firstNever, d.venues.length);
    check('each group is in name order', !badOpen && !badNever,
      [badOpen && `open: ${badOpen}`, badNever && `closed: ${badNever}`].filter(Boolean).join('; '));
    const green = d.venues.find(v => v.id === 'green');
    check('green exists with sub-locations', green && green.locations.length > 0);
    // The room is only SHIPPED when it opens at some point this week: build() drops
    // sub-locations that never open, and over Thanksgiving and the winter closure SUL
    // marks all seven days closed. Pinning its presence red a correct payload on
    // 2026-11-22 and blocked the publish. The 23:55->08:00 crossing this probe exercises
    // is covered synthetically in section 4, which runs every week regardless.
    const night = green.locations.find(s => /after hours|all.night/i.test(s.name + s.id));
    if (!night) {
      skip('green carries the after-hours study room',
        `not open any day this week; green ships ${green.locations.map(s => s.id).join() || 'no sub-locations'}`);
    } else {
      // 03:00 is precisely when this matters and the main desk is shut. Find a night
      // in THIS week's payload whose span crosses midnight, and probe the morning it
      // runs into — the span opens 23:55 on `day` and shuts 08:00 the day after.
      const crosses = night.hours.find(h =>
        !h.closed && h.closes_at && h.closes_at.slice(0, 10) === nextDay(h.day));
      check('an after-hours span crosses midnight this week', !!crosses,
        JSON.stringify(night.hours.map(h => h.day + (h.closed ? ' closed' : ''))));
      if (crosses) {
        const at = pt(`${nextDay(crosses.day)}T03:00`);
        const nightSt = L.libraryStatus(night.hours, at);
        const deskSt = L.libraryStatus(green.hours, at);
        check(`after-hours room open at 3am ${nextDay(crosses.day)}`, nightSt.open === true,
          JSON.stringify(nightSt));
        check('while the main desk is shut', deskSt.open === false, JSON.stringify(deskSt));
      }
    }
    check('every sub-location opens at some point',
      d.venues.every(v => v.locations.every(s => s.hours.some(h => !h.closed))));
  }
}

// Labels are campus time even when the reader's clock is not (the pin above hid this:
// fmt12 used to format in the reader's zone, so a Monterrey reader saw "Opens 9am").
{
  process.env.TZ = 'America/Monterrey';
  check('fmt12 is campus time under Monterrey', L.fmt12(new Date('2026-10-19T08:00:00.000-07:00')) === '8am',
    L.fmt12(new Date('2026-10-19T08:00:00.000-07:00')));
  check('isLate is campus time under Monterrey (closes 20:30 PT = 21:30 CST)',
    L.isLate([rec('2026-10-19', 'Monday', '09:00', '20:30')]) === false);
  // 2026-12-02 live: Terman and Lane read "9am – 10pm (next day)" on a Monterrey clock.
  // Offsets spelled out: rec() stamps -07:00, and 10pm PDT is only 11pm in Monterrey.
  const ten = L.span({ day: '2026-12-02', weekday: 'Wednesday', closed: false,
    opens_at: '2026-12-02T09:00:00.000-08:00', closes_at: '2026-12-02T22:00:00.000-08:00' });
  const mid = L.span({ day: '2026-12-02', weekday: 'Wednesday', closed: false,
    opens_at: '2026-12-02T08:00:00.000-08:00', closes_at: '2026-12-03T00:00:00.000-08:00' });
  check('a 10pm close is not "next day" under Monterrey', L.nextDay(ten) === false);
  check('a midnight close is "next day" under Monterrey', L.nextDay(mid) === true);
  process.env.TZ = 'Asia/Tokyo';
  check('a 10pm close is not "next day" under Tokyo', L.nextDay(ten) === false);
  check('a midnight close is "next day" under Tokyo', L.nextDay(mid) === true);
  check('no span is not "next day"', L.nextDay(null) === false);
  process.env.TZ = 'America/Los_Angeles';
}

// Cases found by bin/mutate (projects/mutation-audit).
console.log('\n9. guards and boundaries the earlier cases never touched (bin/mutate survivors)');
{
  const withTimes = { ...rec('2026-10-19', 'Monday', '09:00', '17:00'), closed: true };
  check('closed:true wins even when times are present', L.span(withTimes) === null);
  check('missing close alone is null',
    L.span({ day: '2026-10-19', weekday: 'Monday', closed: false, opens_at: '2026-10-19T09:00:00.000-07:00' }) === null);
  check('unparseable open alone is null',
    L.span({ ...rec('2026-10-19', 'Monday', '09:00', '17:00'), opens_at: 'nonsense' }) === null);
  const past = [rec('2026-10-19', 'Monday', '09:00', '17:00')];
  check('every span already over -> closed this week',
    L.libraryStatus(past, pt('2026-10-20T12:00')).neverThisWeek === true);
  const h = [rec('2026-10-22', 'Thursday', '09:00', '17:00'), rec('2026-10-20', 'Tuesday', '10:00', '17:00'),
             rec('2026-10-21', 'Wednesday', '08:00', '17:00')];
  const st = L.libraryStatus(h, pt('2026-10-19T20:00'));
  check('soonest future opening wins, records out of order', st.opensDay === 'Tuesday' && st.opensAt === '10am',
    `${st.opensDay} ${st.opensAt}`);
  check('a span opening exactly now is open, not "next"',
    L.libraryStatus(h, pt('2026-10-20T10:00')).open === true);
  check('close at exactly 21:00 is late', L.isLate([rec('2026-10-19', 'Monday', '09:00', '21:00')]) === true);
  check('close at 20:59 is not late', L.isLate([rec('2026-10-19', 'Monday', '09:00', '20:59')]) === false);
  check('exactly 16h out drops the weekday',
    L.statusLabel({ open: false, opensAt: '9am', opensDay: 'Tuesday', opensInMin: 960 }) === 'Opens 9am');
  check('16h01m out names the weekday',
    L.statusLabel({ open: false, opensAt: '9am', opensDay: 'Tuesday', opensInMin: 961 }) === 'Opens Tuesday 9am');
  // opensInMin is exact minutes, rounded half up: 90.5 min before opening reads 91. A divisor
  // even 1 ms off a minute rounds that to 90 — and at 960.5 that flips the label above.
  const wk = [rec('2026-10-20', 'Tuesday', '09:00', '17:00')];
  const half = new Date(pt('2026-10-20T09:00').getTime() - 90.5 * 60000);
  const halfSt = L.libraryStatus(wk, half);
  check('90.5 min before opening -> opensInMin 91', halfSt.opensInMin === 91, String(halfSt.opensInMin));
}

{
  const v = d => ({ hours: [{ day: d, weekday: 'X', closed: true }] });
  const wk = ['2026-11-08', '2026-11-09', '2026-11-14'].map(v);
  check('a week that covers today is not stale', L.staleWeek(wk, '2026-11-09') === null);
  const sw = L.staleWeek(wk, '2026-11-16');
  check('last week on Monday is stale, with its span', sw && sw.first === '2026-11-08' && sw.last === '2026-11-14'
        && sw.ahead === false, JSON.stringify(sw));
  check('today covered by only the LAST venue still counts', L.staleWeek([v('2026-11-08'), v('2026-11-16')], '2026-11-16') === null);
  check('a week entirely ahead is flagged ahead', L.staleWeek(wk, '2026-11-01').ahead === true);
  check('no data is not a stale week', L.staleWeek([], '2026-11-16') === null);
}

console.log(`\n${pass} passed, ${fail} failed${skipped ? `, ${skipped} skipped` : ''}`);
process.exit(fail ? 1 : 0);
