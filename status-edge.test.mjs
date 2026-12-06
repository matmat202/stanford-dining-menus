// statusFor()'s meal-window edges, run against the REAL function sliced out of index.html
// (it lives inline there, beside the DOM code, so there is no module to import).
// The bug this pins: at exactly a meal's end the window was closed-inclusive (now<=end),
// so Branner at 7:00pm read "serving · closes in 0 min", and a late-night hall's
// after-hours service went missing for that same minute (now>end).
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const start = html.indexOf('function statusFor(');
const end = html.indexOf('\nfunction dishMatches', start);
assert.ok(start > 0 && end > start, 'statusFor() not found in index.html — this test is measuring nothing');
const src = html.slice(start, end);

let clock;                       // minutes after midnight on the day being viewed
const DAY = new Date(2026, 11, 3);   // a Thursday
function make(latenight) {
  const ctx = {
    S: { holidays: null },
    HolidayLogic: { closure: () => null },
    windowFor: () => [17 * 60, 19 * 60],          // dinner 5:00-7:00pm
    campusNow: () => { const d = new Date(DAY); d.setHours(0, clock); return d; },
    fmt: m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`,
    window: { CafeLogic: { lateNow: () => latenight ? { label: 'Late Night', until: '11pm' } : null } },
  };
  return new Function(...Object.keys(ctx), `${src}; return statusFor;`)(...Object.values(ctx));
}
const at = (fn, m) => { clock = m; return fn({ id: 'x', hours: {} }, new Date(DAY), 'Dinner'); };

let n = 0;
const plain = make(false), late = make(true);
const cases = [
  [plain, 17 * 60 - 1, 'soon', null],
  [plain, 17 * 60, 'open', 'until 19:00'],
  [plain, 19 * 60 - 1, 'open', 'closes in 1 min'],
  [plain, 19 * 60, 'shut', 'closed 19:00'],      // was 'open' / 'closes in 0 min'
  [plain, 19 * 60 + 1, 'shut', 'closed 19:00'],
  [late, 19 * 60 - 1, 'open', 'closes in 1 min'],
  [late, 19 * 60, 'late', 'Late Night until 11pm'],   // was 'open' / 'closes in 0 min'
];
for (const [fn, m, k, txt] of cases) {
  const st = at(fn, m);
  assert.equal(st.k, k, `at ${m} min: kind ${st.k} (${st.txt}), want ${k}`);
  if (txt) assert.equal(st.txt, txt, `at ${m} min`);
  if (st.k === 'open') assert.ok(st.left >= 1, `open with ${st.left} min left`);
  n++;
}
console.log(`status-edge: ${n} passed`);
