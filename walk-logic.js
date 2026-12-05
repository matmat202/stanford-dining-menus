/* walk-logic.js — "can I get there before it closes?"
 *
 * With Near me on, the Halls view sorts open halls first and then by distance. That
 * sort alone sent people to halls that shut before they arrived. Measured over 311
 * campus buildings and every meal-minute (projects/walk-reach/measure.py), the top
 * "serving" hall closed before a walker got there in 6-10% of weekday minutes. In a
 * third of those cases, another open hall was still reachable.
 *
 * So distance becomes walking minutes, and an open hall is judged against them:
 *   late  — it closes before you would arrive; sorted below the halls you can reach
 *   tight — you would arrive with under TIGHT minutes of service left
 * Straight-line metres times DETOUR at SPEED m/min. DETOUR was 1.25 and said to err
 * long; routed over the OSM walk network (projects/walk-detour/measure.py, 311
 * buildings x 8 halls) campus paths run a median 1.40x crow-fly, and 1.25 came out
 * short in 78% of pairs. At 1.40 the mean error is ~0, and OSM misses lawn cuts, so
 * what error is left leans long: the safe side for a "you won't make it" call.
 */
(function (root) {
  const DETOUR = 1.40;   // path length over crow-fly distance
  const SPEED = 80;      // m/min, about 4.8 km/h
  const TIGHT = 10;      // minutes at the hall that still count as a meal
  const WALKABLE = 2000; // beyond this, show km: nobody walks 30 min to lunch

  function minutes(m) {
    return Math.max(1, Math.ceil(m * DETOUR / SPEED));
  }

  /** "6 min walk" up to WALKABLE metres, then "2.4 km". */
  function label(m) {
    if (m > WALKABLE) return `${(m / 1000).toFixed(1)} km`;
    return `${minutes(m)} min walk`;
  }

  /** st is statusFor()'s result; an open status carries `left` (minutes to close). */
  function reach(st, m) {
    if (m == null || !st || st.k !== 'open' || st.left == null) return null;
    const walk = minutes(m), spare = st.left - walk;
    if (spare < 0) return { k: 'late', walk, txt: 'closes before you’d get there' };
    if (spare < TIGHT) return { k: 'tight', walk, txt: `~${spare} min left when you arrive` };
    return { k: 'ok', walk };
  }

  /** Sort rank: reachable open, then opening soon, then open-but-late, then serving late
   * night, then shut, then shut for a holiday.
   * Late night used to rank as shut, so at 9:30pm Sun-Thu Lakeside's Late Night card, the
   * one place serving, sorted alphabetically behind four closed halls and was folded. And a
   * hall the break schedule closes (st.holiday) sorted alphabetically among the merely-shut,
   * so from Dec 9 Arrillaga, closed for winter break, headed every day's list. */
  function rank(st, r) {
    if (st.k === 'open') return r && r.k === 'late' ? 1.5 : 0;
    if (st.k === 'soon') return 1;
    if (st.k === 'late') return 1.75;
    return st.holiday ? 3 : 2;
  }

  const api = { minutes, label, reach, rank, DETOUR, SPEED, TIGHT, WALKABLE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.WalkLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
