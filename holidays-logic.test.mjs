/* Tests for the break-schedule overlay. Run: node holidays-logic.test.mjs
 * Against data/holidays.json, R&DE's 2026 Thanksgiving PDF transcribed from the rendered image.
 */
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const L = require(path.join(HERE, 'holidays-logic.js'));
const CL = require(path.join(HERE, 'cafes-logic.js'));

let pass = 0, fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name}${detail ? '  — ' + detail : ''}`); }
};
const read = f => { const p = path.join(HERE, 'data', f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; };
const H = read('holidays.json');
if (!H) { console.log('SKIP holidays-logic.test.mjs: data/holidays.json not here'); process.exit(0); }
const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi);
const shut = (key, t) => L.closure(H, key, t);

// --- the transcription joins to names the page actually has. A key that matches nothing
// would leave that venue saying "open" all break, silently.
let hallsPath = path.join(HERE, '..', 'halls.json');
if (!fs.existsSync(hallsPath)) hallsPath = path.join(HERE, 'halls.json');
const halls = JSON.parse(fs.readFileSync(hallsPath, 'utf8')).halls;
const cafes = read('cafes.json'), pay = read('pay.json');
const venues = new Set([...(cafes ? cafes.venues : []), ...(pay ? pay.venues.concat(pay.accepts) : [])].map(v => 'venue:' + CL.payKey(v.name)));
const known = k => {
  const [kind, name] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)];
  if (kind === 'hall') return !!halls[name];
  if (kind === 'late') return !!(halls[name] && halls[name].latenight);
  if (kind === 'venue') return venues.has('venue:' + CL.payKey(name));
  return false;
};
const allKeys = H.closed.flatMap(c => c.keys).concat(Object.keys(H.days));
const unknown = allKeys.filter(k => !known(k));
check(`every one of ${allKeys.length} keys names a hall, late-night service or venue we have`, unknown.length === 0, unknown.join(', '));
check('each closure starts before it ends', H.closed.every(c => c.from < c.until), JSON.stringify(H.closed.filter(c => c.from >= c.until)));
const hallIds = H.hall_hours.flatMap(r => r.ids);
check('hall_hours ids are halls.json ids', hallIds.every(id => halls[id]), hallIds.join(','));
const badDay = Object.values(H.days).flatMap(d => Object.entries(d)).filter(([k, v]) => !/^\d{4}-\d\d-\d\d$/.test(k) || (v !== null && !(v[0] < v[1])));
check('day tables: YYYY-MM-DD keys, open before close or null', badDay.length === 0, JSON.stringify(badDay));

// --- late night: closes after Thursday Nov 19's service, which runs into Friday 02:00
check('Arrillaga Nights still on at 01:00 Fri 11-20 (Thursday\'s service)', !shut('late:Arrillaga', at(2026, 11, 20, 1, 0)));
check('Arrillaga Nights closed at 22:00 Fri 11-20', !!shut('late:Arrillaga', at(2026, 11, 20, 22, 0)));
check('Arrillaga Nights closed Mon 11-30 22:00', !!shut('late:Arrillaga', at(2026, 11, 30, 22, 0)));
check('Arrillaga Nights back Tue 12-01 22:00', !shut('late:Arrillaga', at(2026, 12, 1, 22, 0)));
check('Lakeside Late Night closed Sat 11-28 22:00', !!shut('late:Lakeside', at(2026, 11, 28, 22, 0)));
check('Lakeside Late Night back Sun 11-29 22:00', !shut('late:Lakeside', at(2026, 11, 29, 22, 0)));
check('the café list\'s "Arrillaga Nights @ AFDC" row closes with it', !!shut('venue:Arrillaga Nights @ AFDC', at(2026, 11, 24, 22, 0)));

// --- halls
check('Stern serves Friday 11-20 dinner', !shut('hall:Stern', at(2026, 11, 20, 17, 0)));
const st = shut('hall:Stern', at(2026, 11, 21, 10, 30));
check('Stern closed Sat 11-21 brunch, reopens brunch Nov 28', st && st.reopens === 'brunch Nov 28' && st.label === 'Thanksgiving', JSON.stringify(st));
check('until is exclusive: Stern not closed at 00:00 Sat 11-28, its first minute back', !shut('hall:Stern', at(2026, 11, 28, 0, 0)));
check('from is inclusive: Stern closed at 00:00 Sat 11-21', !!shut('hall:Stern', at(2026, 11, 21, 0, 0)));
check('Stern open again Sat 11-28 brunch', !shut('hall:Stern', at(2026, 11, 28, 10, 30)));
check('Branner still closed Sun 11-29', !!shut('hall:Branner', at(2026, 11, 29, 12, 0)));
check('Branner open Mon 11-30 lunch', !shut('hall:Branner', at(2026, 11, 30, 11, 0)));
check('Arrillaga (AFDC) is never closed by the break', [21, 23, 26, 27].every(d => !shut('hall:Arrillaga', at(2026, 11, d, 12, 0))));
check('Lakeside is never closed by the break', [21, 23, 26, 27].every(d => !shut('hall:Lakeside', at(2026, 11, d, 18, 0))));
const hh = L.hallHours(H, 'Arrillaga', at(2026, 11, 23));
check('AFDC Mon 11-23: lunch ends 14:00 and dinner 20:00, not the regular 15:00 / 20:30', hh && hh.Lunch[1] === '14:00' && hh.Dinner[1] === '20:00', JSON.stringify(hh));
check('Lakeside Fri 11-27 has break hours too', !!L.hallHours(H, 'Lakeside', at(2026, 11, 27)));
check('AFDC Sat 11-21 and Sat 11-28 keep regular hours', !L.hallHours(H, 'Arrillaga', at(2026, 11, 21)) && !L.hallHours(H, 'Arrillaga', at(2026, 11, 28)));
check('Stern has no break hours row', !L.hallHours(H, 'Stern', at(2026, 11, 23)));

// --- cafés
const win = name => (pay.venues.find(v => v.name === name) || cafes.venues.find(v => v.name === name) || {}).windows || [];
const sajj = L.venueStatus(H, 'SAJJ Mediterranean', win('SAJJ Mediterranean'), at(2026, 11, 23, 12, 0));
check('SAJJ Mon 11-23 noon: closed for the day', !sajj.open && /Closed today/.test(sajj.holiday || ''), JSON.stringify(sajj));
const sb6 = L.venueStatus(H, 'Starbucks', win('Starbucks'), at(2026, 11, 26, 6, 0));
check('Starbucks Thanksgiving 06:00: shut, opens 7:30', !sb6.open && /7:30/.test(sb6.opensAt || ''), JSON.stringify(sb6));
const sb8 = L.venueStatus(H, 'Starbucks', win('Starbucks'), at(2026, 11, 26, 16, 30));
check('Starbucks Thanksgiving 16:30: open until 5', sb8.open && /^5/.test(sb8.until || ''), JSON.stringify(sb8));
const sbSat = L.venueStatus(H, 'Starbucks', win('Starbucks'), at(2026, 11, 21, 12, 0));
check('Starbucks Sat 11-21 (no row in the PDF): regular hours decide', JSON.stringify(sbSat) === JSON.stringify(CL.venueStatus(win('Starbucks'), at(2026, 11, 21, 12, 0))), JSON.stringify(sbSat));
const dec = L.venueStatus(H, 'Decadence', win('Decadence'), at(2026, 11, 26, 12, 0));
check('Decadence Thanksgiving: closed, reopens Nov 30', !dec.open && /reopens Nov 30/.test(dec.holiday || ''), JSON.stringify(dec));
check('Decadence Wed 11-25: regular hours', !L.venueStatus(H, 'Decadence', win('Decadence'), at(2026, 11, 25, 12, 0)).holiday);
check('R&DE\'s other spelling "Olives @ Bldg. 160" joins the closure', !!shut('venue:Olives @ Bldg. 160', at(2026, 11, 24, 12, 0)));
check('EVGR closed Sat 11-22 evening via its café-page name', !!L.venueStatus(H, 'EVGR Pub & Brewery', win('EVGR Pub & Brewery'), at(2026, 11, 22, 18, 0)).holiday);

// --- outside the break, and with no payload, nothing changes
const reg = win('The Med Café');
check('Med Café 11-12: same as CafeLogic', JSON.stringify(L.venueStatus(H, 'The Med Café', reg, at(2026, 11, 12, 12, 0))) === JSON.stringify(CL.venueStatus(reg, at(2026, 11, 12, 12, 0))));
check('no holidays.json: venueStatus is CafeLogic\'s', JSON.stringify(L.venueStatus(null, 'Decadence', win('Decadence'), at(2026, 11, 26, 12, 0))) === JSON.stringify(CL.venueStatus(win('Decadence'), at(2026, 11, 26, 12, 0))));
check('no holidays.json: no closure, no hall hours', L.closure(null, 'hall:Stern', at(2026, 11, 23)) === null && L.hallHours(undefined, 'Arrillaga', at(2026, 11, 23)) === null);
check('stamp uses local fields: 23:30 stays the same day', L.stamp(at(2026, 11, 20, 23, 30)) === '2026-11-20T23:30');

// --- two breaks in one file. holidays.json holds Thanksgiving alone today and runs out
// 2026-12-01; winter break is the next PDF R&DE posts. With one top-level label every
// winter closure read "Closed for Thanksgiving", so the label is resolved by DATE. These
// run against a synthetic two-break payload, because the shipped file has one break.
const TWO = {
  label: 'Thanksgiving',
  labels: [
    { from: '2026-11-20T00:00', until: '2026-12-01T00:00', label: 'Thanksgiving' },
    { from: '2026-12-12T00:00', until: '2027-01-04T00:00', label: 'winter break' },
  ],
  closed: [
    { keys: ['hall:Stern'], from: '2026-11-21T00:00', until: '2026-11-28T00:00', reopens: 'brunch Nov 28' },
    { keys: ['hall:Stern'], from: '2026-12-12T00:00', until: '2027-01-04T00:00', reopens: 'Jan 4' },
  ],
  days: { 'venue:Decadence': { '2026-12-14': null } },
};
const tg = L.closure(TWO, 'hall:Stern', at(2026, 11, 23));
check('two breaks: a November closure is still labelled Thanksgiving', tg && tg.label === 'Thanksgiving', JSON.stringify(tg));
const wb = L.closure(TWO, 'hall:Stern', at(2026, 12, 20));
check('two breaks: a December closure is labelled winter break, NOT Thanksgiving', wb && wb.label === 'winter break', JSON.stringify(wb));
check('two breaks: the December closure reopens Jan 4', wb && wb.reopens === 'Jan 4', JSON.stringify(wb));
const wd = L.venueStatus(TWO, 'Decadence', win('Decadence'), at(2026, 12, 14, 12, 0));
check('two breaks: a closed DAY is labelled winter break too (days, not just closed)', !wd.open && /winter break/.test(wd.holiday || ''), JSON.stringify(wd));
check('labelAt outside every range falls back to the single label', L.labelAt(TWO, at(2026, 6, 1)) === 'Thanksgiving');

// --- backward compatibility: a one-break file with no `labels` is unchanged
check('no labels: labelAt answers with the single label', L.labelAt({ label: 'Thanksgiving' }, at(2026, 11, 23)) === 'Thanksgiving');
check('no labels at all: labelAt is null, so callers keep their own default', L.labelAt({}, at(2026, 11, 23)) === null);
check('no payload: labelAt is null', L.labelAt(null, at(2026, 11, 23)) === null);
const noLabel = { closed: [{ keys: ['hall:Stern'], from: '2026-11-21T00:00', until: '2026-11-28T00:00', reopens: 'x' }] };
check("a file with no label still says 'break', not 'undefined'", L.closure(noLabel, 'hall:Stern', at(2026, 11, 23)).label === 'break');
const noLabelDay = { days: { 'venue:Decadence': { '2026-11-23': null } } };
check("a labelless closed day still says 'the break', not 'undefined'",
  /Closed today for the break/.test(L.venueStatus(noLabelDay, 'Decadence', win('Decadence'), at(2026, 11, 23, 12, 0)).holiday || ''));

// --- the card's late-night line, per viewed day. It is asked at the band's opening time,
// so the last night before a closure (9 pm Nov 19 -> 2 am Nov 20) still reads as served.
const lateShut = (id, d) => L.lateClosure(H, id, halls[id].latenight, at(2026, 11, d, 0, 0));
check('Arrillaga Nights is served the night of Nov 19 (it ends at 2 am, as the closure starts)', lateShut('Arrillaga', 19) === null);
check('Arrillaga Nights is closed the night of Nov 20', !!lateShut('Arrillaga', 20));
check('Arrillaga Nights is closed Nov 21 with Dec 1 as the reopening', (lateShut('Arrillaga', 21) || {}).reopens === 'Dec 1');
check('Arrillaga Nights is closed Nov 30, the last night before it reopens', !!lateShut('Arrillaga', 30));
check('Arrillaga Nights is served Dec 1', L.lateClosure(H, 'Arrillaga', halls.Arrillaga.latenight, at(2026, 12, 1)) === null);
check('Late Night @ Lakeside is closed Nov 28 and served Nov 29', !!lateShut('Lakeside', 28) && lateShut('Lakeside', 29) === null);
check('lateClosure names the break, for the card to say why', (lateShut('Lakeside', 22) || {}).label === 'Thanksgiving');
check('no late-night service: lateClosure is null, not a throw', L.lateClosure(H, 'Stern', undefined, at(2026, 11, 22)) === null);
check('a hall closure does not leak into its late-night line (Lakeside hall stays open)', L.closure(H, 'hall:Lakeside', at(2026, 11, 22)) === null && !!lateShut('Lakeside', 22));

// --- winter break 2026, from R&DE's SDHA_2026_Dining_Retail_Winter_Break_Schedules.pdf
// (projects/holiday-hours/2026_winter_break_dining.pdf), read from the rendered pages, then
// AMENDED by its _2.pdf of 12-04 (…_v2.pdf): AFDC lunch 1:30, GCC shut after dinner 12-08, EVGR 12-12;
// and again by _3.pdf of 12-08 (…_v3.pdf): GCC back to after lunch 12-09, SAJJ 12-18 -> 12-11.
// Finals week is when students check this page hardest, and the first closures land in it.
const wv = (name, t) => L.venueStatus(H, name, win(name), t);
const lbl = (key, t) => (shut(key, t) || {}).label;
check('winter: every hall with hours is closed at noon on Christmas Day',
  Object.keys(halls).filter(id => halls[id].hours).every(id => !!shut('hall:' + id, at(2026, 12, 25, 12, 0))),
  Object.keys(halls).filter(id => halls[id].hours && !shut('hall:' + id, at(2026, 12, 25, 12, 0))).join(','));
check('winter: December closures say winter break, not Thanksgiving', lbl('hall:Stern', at(2026, 12, 20)) === 'winter break', lbl('hall:Stern', at(2026, 12, 20)));
check('winter: AFDC serves lunch Wed 12-09', !shut('hall:Arrillaga', at(2026, 12, 9, 11, 0)));
const afdcDin = shut('hall:Arrillaga', at(2026, 12, 9, 17, 0));
check('winter: AFDC closed for dinner Wed 12-09, reopens brunch Jan 2', afdcDin && afdcDin.reopens === 'brunch Jan 2', JSON.stringify(afdcDin));
const afdc9 = L.hallHours(H, 'Arrillaga', at(2026, 12, 9));
check('winter: AFDC lunch Wed 12-09 ends 1:30 pm (printed, amended from 2:00), not the regular 3:00', afdc9 && afdc9.Lunch[1] === '13:30', JSON.stringify(afdc9));
check('winter: AFDC closed at 1:45 pm Wed 12-09 (the amended 1:30 close)', !!shut('hall:Arrillaga', at(2026, 12, 9, 13, 45)));
check('winter: AFDC Tue 12-08 keeps regular hours', !L.hallHours(H, 'Arrillaga', at(2026, 12, 8)) && !shut('hall:Arrillaga', at(2026, 12, 8, 17, 0)));
check('winter: AFDC open again brunch Sat 1-02', !shut('hall:Arrillaga', at(2027, 1, 2, 9, 30)));
check('winter: GCC serves lunch Wed 12-09, closed for dinner (_3 restores after lunch 12-09; _2 said after dinner 12-08)', !shut('hall:GerhardCasper', at(2026, 12, 9, 12, 0)) && !!shut('hall:GerhardCasper', at(2026, 12, 9, 17, 30)));
const sajjW = t => L.venueStatus(H, 'SAJJ Mediterranean', win('SAJJ Mediterranean'), t);
check('winter: SAJJ closed Mon 12-14 noon, reopens Jan 4 (_3 moved its close from 12-18 to 12-11)', !sajjW(at(2026, 12, 14, 12, 0)).open && /reopens Jan 4/.test(sajjW(at(2026, 12, 14, 12, 0)).holiday || ''), JSON.stringify(sajjW(at(2026, 12, 14, 12, 0))));
check('winter: SAJJ keeps regular hours Fri 12-11 noon', !sajjW(at(2026, 12, 11, 12, 0)).holiday, JSON.stringify(sajjW(at(2026, 12, 11, 12, 0))));
check('winter: Decadence still open Mon 12-14 noon (SAJJ alone moved)', !L.venueStatus(H, 'Decadence', win('Decadence'), at(2026, 12, 14, 12, 0)).holiday);
check('winter: FloMo serves dinner Fri 12-11, closed brunch Sat 12-12', !shut('hall:FlorenceMoore', at(2026, 12, 11, 17, 0)) && !!shut('hall:FlorenceMoore', at(2026, 12, 12, 10, 30)));
check('winter: Lakeside and Stern serve brunch Sat 12-12, closed for dinner', ['Lakeside', 'Stern'].every(id => !shut('hall:' + id, at(2026, 12, 12, 9, 30)) && !!shut('hall:' + id, at(2026, 12, 12, 17, 0))));
check('winter: Branner still closed Sun 1-03, open lunch Mon 1-04', !!shut('hall:Branner', at(2027, 1, 3, 12, 0)) && !shut('hall:Branner', at(2027, 1, 4, 11, 0)));
const lateW = (id, y, mo, d) => L.lateClosure(H, id, halls[id].latenight, at(y, mo, d));
check('winter: Arrillaga Nights served the night of Tue 12-08, closed 12-09', lateW('Arrillaga', 2026, 12, 8) === null && !!lateW('Arrillaga', 2026, 12, 9));
check('winter: Arrillaga Nights back Tue 1-05', lateW('Arrillaga', 2027, 1, 5) === null && (lateW('Arrillaga', 2027, 1, 4) || {}).reopens === 'Jan 5');
check('winter: Late Night @ Lakeside served Thu 12-10, closed Sun 12-13', lateW('Lakeside', 2026, 12, 10) === null && !!lateW('Lakeside', 2026, 12, 13));
check('winter: TAP open Thu 12-10 noon, closed Fri 12-11 reopening Jan 4',
  !wv('The Axe & Palm (TAP)', at(2026, 12, 10, 12, 0)).holiday && /reopens Jan 4/.test(wv('The Axe & Palm (TAP)', at(2026, 12, 11, 12, 0)).holiday || ''));
check('winter: Med Café regular Thu 12-17, closed 12-18 reopening Jan 6',
  !wv('Med Café', at(2026, 12, 17, 12, 0)).holiday && /reopens Jan 6/.test(wv('Med Café', at(2026, 12, 18, 12, 0)).holiday || ''));
check('winter: Ray\'s Grill closes 12-12 under both spellings', !!shut('venue:Ray’s Grill', at(2026, 12, 12, 12, 0)) && !!shut("venue:Ray's Grill", at(2026, 12, 12, 12, 0)));
check('winter: Cardinal Café (SRWC) closed 12-17', !!wv('Cardinal Café', at(2026, 12, 17, 12, 0)).holiday);
check('winter: Verve closed 12-20', !!wv('Verve Coffee Roasters', at(2026, 12, 20, 12, 0)).holiday);
check('winter: Subway back Sun 1-03, Panda still closed', !shut('venue:Subway', at(2027, 1, 3, 12, 0)) && !!shut('venue:Panda Express', at(2027, 1, 3, 12, 0)));
check('winter: EVGR open Sat 12-12 evening, closed Sun 12-13 (amended: was 12-18)', !wv('EVGR Pub & Brewery', at(2026, 12, 12, 18, 0)).holiday && /reopens Jan 7/.test(wv('EVGR Pub & Brewery', at(2026, 12, 13, 18, 0)).holiday || ''));
check('winter: EVGR closed 1-06, reopens Jan 7', /reopens Jan 7/.test(wv('EVGR Pub & Brewery', at(2027, 1, 6, 18, 0)).holiday || ''));
const zx = wv("Zaida's Kitchen", at(2026, 12, 25, 12, 0));
check("winter: Zaida's closed Christmas Day, labelled winter break", !zx.open && /winter break/.test(zx.holiday || ''), JSON.stringify(zx));
check("winter: Wetzel's closed New Year's Day", wv("Wetzel's Pretzels", at(2027, 1, 1, 12, 0)).open === false);

// --- the Halls view's break notice: which halls are closed, grouped by when they reopen.
// The order and names are the payload's, so build the input the way index.html does.
const ORDER = ['Arrillaga', 'Branner', 'FlorenceMoore', 'GerhardCasper', 'Lakeside', 'Ricker', 'Stern', 'Wilbur'];
const hin = t => ORDER.map(id => ({ id, name: halls[id].name, at: t }));
const hc = t => L.hallsClosed(H, hin(t));
const mid = hc(at(2026, 12, 15, 12, 0));
check('hallsClosed: mid-break every hall is closed', !!mid && mid.all === true, JSON.stringify(mid));
check('hallsClosed: mid-break groups by reopening, in payload order',
  JSON.stringify(mid && mid.groups) === JSON.stringify([
    { reopens: 'brunch Jan 2', names: ['Arrillaga Family', 'Florence Moore', 'Lakeside', 'Ricker', 'Stern', 'Wilbur'] },
    { reopens: 'lunch Jan 4', names: ['Branner', 'Gerhard Casper'] }]), JSON.stringify(mid && mid.groups));
check('closedSentence: all closed, today form', L.closedSentence(mid, 'Today') ===
  'Today every dining hall is closed for winter break. Arrillaga Family, Florence Moore, Lakeside, Ricker, Stern and Wilbur reopen brunch Jan 2; Branner and Gerhard Casper reopen lunch Jan 4.',
  L.closedSentence(mid, 'Today'));
check('closedSentence: all closed, meal form starts "Every"', /^Every dining hall is closed for winter break\. /.test(L.closedSentence(mid, '')), L.closedSentence(mid, ''));
const thu = hc(at(2026, 12, 10, 12, 0));
check('hallsClosed: Thu 12-10 lunch, only Arrillaga and Gerhard Casper', !!thu && thu.all === false
  && JSON.stringify(thu.groups.map(g => g.names)) === JSON.stringify([['Arrillaga Family'], ['Gerhard Casper']]), JSON.stringify(thu));
check('closedSentence: partial lists each hall with its reopening', L.closedSentence(thu, '') ===
  'Closed for winter break: Arrillaga Family (reopens brunch Jan 2), Gerhard Casper (reopens lunch Jan 4).', L.closedSentence(thu, ''));
// Lakeside and Stern serve Saturday brunch until 13:30 Dec 12: the last open minute and the first shut one.
check('hallsClosed: Sat 12-12 13:29, Lakeside and Stern still serving', hc(at(2026, 12, 12, 13, 29)).all === false);
check('hallsClosed: Sat 12-12 13:30, every hall closed', hc(at(2026, 12, 12, 13, 30)).all === true);
check('hallsClosed: a normal day returns null and an empty sentence',
  hc(at(2026, 12, 7, 12, 0)) === null && L.closedSentence(null, 'Today') === '');
const jan2 = hc(at(2027, 1, 2, 10, 0));
check('hallsClosed: brunch Jan 2, only Branner and Gerhard Casper still closed', !!jan2 && jan2.all === false
  && JSON.stringify(jan2.groups) === JSON.stringify([{ reopens: 'lunch Jan 4', names: ['Branner', 'Gerhard Casper'] }]), JSON.stringify(jan2));
check('closedSentence: one hall in a group "reopens"', L.closedSentence(L.hallsClosed(H, [{ id: 'Branner', name: 'Branner', at: at(2026, 12, 15) }]), '') ===
  'Every dining hall is closed for winter break. Branner reopens lunch Jan 4.');
check('hallsClosed: no schedule loaded is null', L.hallsClosed(null, hin(at(2026, 12, 15))) === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
