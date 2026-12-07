/* trucks-logic.js — which food truck is serving now, later today, or next.
 *
 * Trucks are DATED shifts ({date:'2026-10-26', open:'10:00', close:'15:00'}), not the
 * recurring weekday windows of cafés and rec, so CafeLogic.venueStatus does not apply.
 * The risky parts are the date key (it must come from the campus wall clock's local
 * fields, never toISOString(), which is UTC and turns 5 pm Pacific into tomorrow) and
 * the boundaries: a truck closing at 14:00 is closed at 14:00.
 *
 * `now` is a Date whose local fields read Stanford time (CafeLogic.campusDate).
 */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const minutes = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

  /** 'open' (with minutes left), 'later' (opens today), 'done', or 'unknown' (no hours). */
  function status(row, now) {
    if (!row.open || !row.close) return { state: 'unknown' };
    const t = now.getHours() * 60 + now.getMinutes();
    const o = minutes(row.open), c = minutes(row.close);
    if (t < o) return { state: 'later', inMin: o - t };
    if (t < c) return { state: 'open', leftMin: c - t };
    return { state: 'done' };
  }

  const RANK = { open: 0, later: 1, unknown: 2, done: 3 };

  /** Today's trucks ranked open -> later -> done, and the next date after today that has any. */
  function plan(trucks, now) {
    const today = dateKey(now);
    const todays = trucks.filter(r => r.date === today)
      .map(r => ({ ...r, st: status(r, now) }))
      .sort((a, b) => (RANK[a.st.state] - RANK[b.st.state]) || (a.open || '').localeCompare(b.open || ''));
    const future = trucks.filter(r => r.date > today);
    const nextDate = future.length ? future.map(r => r.date).sort()[0] : null;
    return {
      today: todays,
      openNow: todays.filter(r => r.st.state === 'open').length,
      next: nextDate ? { date: nextDate, rows: future.filter(r => r.date === nextDate) } : null,
      week: [...new Set(future.map(r => r.date))].sort()
        .map(d => ({ date: d, rows: future.filter(r => r.date === d) })),
    };
  }

  /** The last day either schedule lists a shift for, or null when there is nothing.
   *
   *  Unlike specials, which reads the posted calendar's own `sources[].to`, trucks has
   *  no such field -- `sources` is a {name: url} map, not dated ranges -- so the end of
   *  coverage is the last DATED SHIFT and nothing else. Takes the whole served object
   *  (not the rows), because that is what a data file's `on_lapse` declaration hands its
   *  function. */
  function through(data) {
    const rows = data && Array.isArray(data.trucks) ? data.trucks : [];
    const dates = rows.map(r => r && r.date).filter(Boolean);
    return dates.length ? dates.sort().pop() : null;
  }

  /** A day past the last scheduled shift: the panel has nothing to show, and silence
   *  reads as "no trucks today" -- a claim about the world made from the absence of
   *  data, which is the thing SpecialsLogic.lapsed exists one panel over to prevent.
   *  Returns the last scheduled date to name, or null while the schedule still covers.
   *
   *  NO weekday rule, deliberately: the specials calendar is a weeknight PDF and skips
   *  Sat/Sun, but trucks serve any day both schedules post, so a Saturday past the last
   *  shift is a real lapse. trucks.json must not declare `covers: weekdays` either. */
  function lapsed(data, day) {
    const end = through(data);
    if (!end) return null;
    return dateKey(day) > end ? end : null;
  }

  const api = { dateKey, status, plan, through, lapsed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TruckLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
