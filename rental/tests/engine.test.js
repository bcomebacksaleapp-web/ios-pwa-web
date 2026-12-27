// Run: node --test rental/tests
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

const SET = { workDaysPerWeek: 7, holidays: [] };
const days = (start, n) => Array.from({ length: n }, (_, i) => E.addDays(start, i));
function piles(extra) {
  return Object.assign({
    id: 'p1', site: 'โรงงาน A', activity: 'ลงเสาเข็ม', equipType: 'Hydraulic Pile Machine', supplierId: 's1',
    start: '2027-01-04', planMode: 'qty', qty: 100, unit: 'ต้น', prodPerDay: 10, workDaysPerWeek: 7,
    billing: 'calendar', rate: 2500, mob: 2500, demob: 2500, earlyReturn: 'yes', logs: [],
  }, extra || {});
}
const logsFrom = (start, qtys, status) => qtys.map((q, i) => ({ date: E.addDays(start, i), qty: q, hours: 8, status: status || 'Working' }));

test('Acceptance: 100 piles finish in 8 days → 30,000 vs 25,000, save 5,000 = 16.67%', () => {
  const r = piles({ logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' });
  const c = E.costsOf(r, SET);
  assert.equal(c.forecastInfo.plan.days, 10);
  assert.equal(c.forecastInfo.plan.finish, '2027-01-13');
  assert.equal(c.planned.total, 30000);
  assert.equal(c.forecast.total, 25000);
  assert.equal(c.actual.total, 25000);
  assert.equal(c.netSaving, 5000);
  assert.equal(c.savingPct, 16.67);
  assert.equal(c.earlySaving, 5000);
  assert.equal(c.status, 'green');
});

test('Mid-job forecast: 4 days at 12.5/day → finish day 8 and off-hire recommended that day', () => {
  const r = piles({ logs: logsFrom('2027-01-04', [12, 13, 12, 13]) });
  const f = E.forecastOf(r, SET);
  assert.equal(f.actualProd, 12.5);
  assert.equal(f.remainingQty, 50);
  assert.equal(f.remainingDays, 4);
  assert.equal(f.finish, '2027-01-11');
  assert.equal(f.recOffHire, '2027-01-11');
  const c = E.costsOf(r, SET);
  assert.equal(c.forecast.total, 25000);
  assert.equal(c.actual.total, 4 * 2500 + 2500); // 4 days + mobilisation so far
});

test('Delay: 8 piles/day → 13 days, extension 7,500, orange; red when over budget', () => {
  const r = piles({ logs: logsFrom('2027-01-04', [8, 8, 8, 8]), budget: 40000 });
  const c = E.costsOf(r, SET);
  assert.equal(c.forecastInfo.remainingDays, 9); // 68 / 8 = 8.5 → 9
  assert.equal(c.forecastInfo.finish, '2027-01-16');
  assert.equal(c.forecast.total, 13 * 2500 + 5000);
  assert.equal(c.extensionCost, 7500);
  assert.equal(c.netSaving, -7500);
  assert.equal(c.status, 'orange');
  assert.equal(E.costsOf(piles({ logs: r.logs }), SET).status, 'red'); // budget = planned 30,000
});

test('Minimum rental 15 days: finishing in 8 days saves nothing', () => {
  const r = piles({ minDays: 15, logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' });
  const c = E.costsOf(r, SET);
  assert.equal(c.planned.total, 15 * 2500 + 5000);
  assert.equal(c.forecast.total, 15 * 2500 + 5000);
  assert.equal(c.forecast.detail.minApplied, true);
  assert.equal(c.netSaving, 0);
});

test('Lump sum: early finish does not reduce cost until the supplier confirms a new price', () => {
  const base = { billing: 'lump', lumpSum: 25000, logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' };
  const c = E.costsOf(piles(base), SET);
  assert.equal(c.planned.total, 30000);
  assert.equal(c.forecast.total, 30000);
  assert.equal(c.netSaving, 0);
  assert.ok(c.lumpNote);
  const c2 = E.costsOf(piles(Object.assign({}, base, { lumpConfirmed: 21000 })), SET);
  assert.equal(c2.forecast.total, 26000);
  assert.equal(c2.forecast.detail.confirmed, true);
  assert.equal(c2.netSaving, 4000);
});

test('Lump sum late: extension charged per day beyond the contract end', () => {
  const r = piles({ billing: 'lump', lumpSum: 25000, extRate: 3000, logs: logsFrom('2027-01-04', [8, 8, 8, 8]) });
  const c = E.costsOf(r, SET);
  assert.equal(c.forecast.detail.extDays, 3);
  assert.equal(c.forecast.total, 25000 + 9000 + 5000);
});

test('Holidays and Sundays: 6-day week with a holiday pushes the finish date', () => {
  const r = piles({ workDaysPerWeek: 6 });
  const p = E.planOf(r, { holidays: ['2027-01-06'] });
  assert.equal(p.days, 10);
  assert.equal(p.finish, '2027-01-15'); // skips Wed 6 (holiday) and Sun 10
  const c = E.costsOf(r, { holidays: ['2027-01-06'] });
  assert.equal(c.planned.rental, 12 * 2500); // calendar days are billed, holidays included
});

test('Usage-day billing ignores Sundays and holidays', () => {
  const r = piles({ workDaysPerWeek: 6, billing: 'usage' });
  const c = E.costsOf(r, { holidays: ['2027-01-06'] });
  assert.equal(c.planned.rental, 10 * 2500);
});

test('Breakdown: days do not count as productivity, finish moves out, not billed if contract says so', () => {
  const logs = [...logsFrom('2027-01-04', [10, 10, 10]), ...logsFrom('2027-01-07', [0, 0], 'Breakdown'), ...logsFrom('2027-01-09', [10])];
  const charged = E.costsOf(piles({ logs }), SET);
  assert.equal(charged.forecastInfo.actualProd, 10);
  assert.equal(charged.forecastInfo.finish, '2027-01-15'); // 6 working days left after 9 Jan
  assert.equal(charged.forecast.rental, 12 * 2500);
  assert.equal(charged.idleCost, 2 * 2500);
  const free = E.costsOf(piles({ logs, breakdownCharged: 'no' }), SET);
  assert.equal(free.forecast.rental, 10 * 2500);
  assert.equal(free.idleCost, 0);
});

test('Early return not allowed: billed to the contract end', () => {
  const r = piles({ earlyReturn: 'no', logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' });
  const c = E.costsOf(r, SET);
  assert.equal(c.forecast.total, 30000);
  assert.equal(c.forecast.detail.lockedByContract, true);
});

test('Early return fee reduces the saving', () => {
  const r = piles({ earlyReturnFee: 2000, logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' });
  const c = E.costsOf(r, SET);
  assert.equal(c.netSaving, 3000);
});

test('Off-hire notice: notice sent late extends billing', () => {
  const r = piles({ noticeDays: 3, noticeSent: '2027-01-10', logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]) });
  const f = E.forecastOf(r, SET);
  assert.equal(f.noticeBy, '2027-01-08');
  assert.equal(f.billOffHire, '2027-01-13');
  assert.equal(E.costsOf(r, SET).forecast.rental, 10 * 2500);
});

test('Hourly with 8-hour daily minimum', () => {
  const r = piles({ billing: 'hourly', hourlyRate: 400, minHoursPerDay: 8, planMode: 'days', usageDays: 3,
    logs: [{ date: '2027-01-04', hours: 5, status: 'Working' }, { date: '2027-01-05', hours: 10, status: 'Working' }, { date: '2027-01-06', hours: 8, status: 'Working' }] });
  const c = E.costsOf(r, SET);
  assert.equal(c.forecast.rental, (8 + 10 + 8) * 400);
  assert.equal(c.idleCost, 3 * 400);
});

test('Days-based plan (no quantities)', () => {
  const r = piles({ planMode: 'days', usageDays: 5, qty: 0, logs: logsFrom('2027-01-04', [0, 0]) });
  const f = E.forecastOf(r, SET);
  assert.equal(f.plan.finish, '2027-01-08');
  assert.equal(f.remainingDays, 3);
  assert.equal(f.finish, '2027-01-08');
});

test('Cross-site sharing: move generator instead of return + rehire; legs never counted twice', () => {
  const gen = (id, site, start, extra) => Object.assign({ id, site, equipType: 'Generator 80 kW', supplierId: 'g', start, planMode: 'days',
    usageDays: 7, workDaysPerWeek: 7, billing: 'calendar', rate: 1500, mob: 3000, demob: 3000, logs: [] }, extra || {});
  const A = gen('A', 'Site A', '2027-01-04');      // ends 2027-01-10
  const B = gen('B', 'Site B', '2027-01-12');      // 1 idle day between
  const st = { workDaysPerWeek: 7, relocation: { 'Site A→Site B': 3500 }, backhaulShare: 50 };
  const op = E.opportunities([A, B], st);
  const move = op.list.find(o => o.kind === 'move');
  assert.equal(move.gap, 1);
  assert.equal(move.saving, 6000 - (3500 + 1500));
  const back = op.list.find(o => o.kind === 'backhaul');
  assert.equal(back.saving, 1500);
  assert.equal(op.total, 1500); // backhaul (1,500) and move (1,000) share legs: only the bigger one counts
  // Accept the move: costs follow it, and the same opportunity is not offered again
  const links = [{ id: 'm1', kind: 'move', from: 'A', to: 'B', moveCost: 3500, gapCost: 1500, accepted: true }];
  const cA = E.costsOf(A, st, { links }), cB = E.costsOf(B, st, { links });
  assert.equal(cA.netSaving + cB.netSaving, 1000);
  assert.equal(E.opportunities([A, B], st, { links }).total, 0);
});

test('Overlapping windows are not suggested as a move and same unit tag is flagged as double booking', () => {
  const A = { id: 'A', site: 'S1', equipType: 'Forklift', start: '2027-01-04', planMode: 'days', usageDays: 10, workDaysPerWeek: 7, unitTag: 'FL-01', rate: 1000, mob: 1000, demob: 1000 };
  const B = { id: 'B', site: 'S2', equipType: 'Forklift', start: '2027-01-08', planMode: 'days', usageDays: 5, workDaysPerWeek: 7, unitTag: 'FL-01', rate: 1000, mob: 1000, demob: 1000 };
  assert.equal(E.opportunities([A, B], SET).list.filter(o => o.kind === 'move').length, 0);
  assert.equal(E.conflicts([A, B], SET).length, 1);
});

test('Portfolio totals', () => {
  const a = piles({ logs: logsFrom('2027-01-04', [12, 13, 12, 13, 12, 13, 12, 13]), actualOffHire: '2027-01-11' });
  const b = piles({ id: 'p2', logs: [] });
  const pf = E.portfolio([a, b], SET);
  assert.equal(pf.planned, 60000);
  assert.equal(pf.final, 55000);
  assert.equal(pf.net, 5000);
});

test('CSV round trip with commas, quotes and Thai text', () => {
  const rows = [{ name: 'บจก. เครน, ไทย', note: 'ราคา "พิเศษ"\nบรรทัด 2', n: 3 }];
  const back = E.parseCSV(E.toCSV(rows, ['name', 'note', 'n']));
  assert.deepEqual(back, [{ name: 'บจก. เครน, ไทย', note: 'ราคา "พิเศษ"\nบรรทัด 2', n: '3' }]);
});

test('Auto productivity: small backhoe breaking a concrete road picks the band from thickness', () => {
  const R = E.DEFAULT_RATES, w = 'แย็ก/ทำลายพื้น-ถนนคอนกรีต';
  const a = E.lookupRate(R, { equip: 'Small Backhoe', work: w, variant: 'ไม่เสริมเหล็ก', value: 12 });
  assert.deepEqual([a.min, a.typ, a.max, a.unit, a.outOfRange], [60, 90, 120, 'ตร.ม.', false]);
  const b = E.lookupRate(R, { equip: 'Small Backhoe', work: w, variant: 'เสริมเหล็ก', value: 18 });
  assert.equal(b.typ, 45);
  const c = E.lookupRate(R, { equip: 'Small Backhoe', work: w, variant: 'เสริมเหล็ก', value: 30 });
  assert.equal(c.row.id, 'sb-break-thick');
  const d = E.lookupRate(R, { equip: 'Small Backhoe', work: w, variant: 'เสริมเหล็ก', value: 22 }); // gap 20–25 → nearest band, flagged
  assert.equal(d.row.id, 'sb-break-rc'); assert.equal(d.outOfRange, true);
  const t = E.lookupRate(R, { equip: 'Small Backhoe', work: 'ขุดร่องวางท่อ/หลุมฐานราก' });
  assert.equal(t.typ, 35);
});

test('Auto productivity scales with hours per day and number of machines; unknown equipment returns null', () => {
  const R = E.DEFAULT_RATES;
  const x = E.lookupRate(R, { equip: 'Small Backhoe', work: 'ขุดปรับระดับหน้าดิน', value: 20, hoursPerDay: 10, units: 2 });
  assert.equal(x.typ, 225 * 1.25 * 2);
  assert.equal(E.lookupRate(R, { equip: 'Forklift', work: '' }), null);
});

test('Range from reference productivity: 100 m2 reinforced slab 18 cm → 2 to 4 days, typical 3', () => {
  const r = piles({ equipType: 'Small Backhoe', qty: 100, unit: 'ตร.ม.', prodPerDay: 45, prodMin: 30, prodMax: 60, rate: 1800, mob: 1500, demob: 1500 });
  assert.equal(E.planOf(r, SET).days, 3);
  const g = E.planRange(r, SET);
  assert.equal(g.fast.days, 2); assert.equal(g.slow.days, 4);
  assert.equal(g.fast.cost, 2 * 1800 + 3000); assert.equal(g.slow.cost, 4 * 1800 + 3000);
});

test('Warning when actual productivity is outside the reference range', () => {
  const r = piles({ prodMin: 8, prodMax: 12, logs: logsFrom('2027-01-04', [4, 5]) });
  assert.ok(E.forecastOf(r, SET).warnings.some(w => w.includes('ต่ำกว่า')));
});

test('Every default rate row has a source note and consistent numbers', () => {
  for (const x of E.DEFAULT_RATES) {
    assert.ok(x.source && x.source.length > 10, x.id);
    assert.ok(x.min <= x.typ && x.typ <= x.max, x.id);
    if (x.url) assert.match(x.url, /^https?:\/\//);
  }
});

test('Close job with an actual finish date (no daily logs): early → saving, late → extension', () => {
  const early = E.costsOf(piles({ actualFinish: '2027-01-11' }), SET);
  assert.equal(early.forecastInfo.finish, '2027-01-11');
  assert.equal(early.forecastInfo.delayDays, -2);
  assert.equal(early.forecastInfo.recOffHire, '2027-01-11');
  assert.equal(early.forecast.total, 25000);
  assert.equal(early.actual.total, 25000);
  assert.equal(early.netSaving, 5000);
  assert.equal(early.status, 'green');
  const late = E.costsOf(piles({ actualFinish: '2027-01-15', budget: 40000 }), SET);
  assert.equal(late.forecastInfo.delayDays, 2);
  assert.equal(late.forecast.total, 35000);
  assert.equal(late.status, 'orange');
  const usage = E.costsOf(piles({ billing: 'usage', workDaysPerWeek: 6, actualFinish: '2027-01-12' }), SET); // Mon 4 → Tue 12, Sunday off
  assert.equal(usage.forecast.rental, 8 * 2500);
  const ret = E.costsOf(piles({ actualFinish: '2027-01-11', actualOffHire: '2027-01-12' }), SET); // returned a day later
  assert.equal(ret.forecast.total, 9 * 2500 + 5000);
});

test('Container 20 ft: monthly rate, 30-day minimum, usage-days plan, and move between sites', () => {
  const box = (id, site, start, days, extra) => Object.assign({ id, site, equipType: 'Container 20 ft', supplierId: 'c', start, planMode: 'days', usageDays: days,
    workDaysPerWeek: 7, billing: 'calendar', rate: 4500, ratePer: 'month', minDays: 30, mob: 3500, demob: 3500, logs: [] }, extra || {});
  const a = E.costsOf(box('A', 'Site A', '2027-01-01', 60), SET);
  assert.equal(a.planned.rental, 60 * 150);          // 4,500 / 30 = 150 per day
  assert.equal(a.planned.total, 9000 + 7000);
  const short = E.costsOf(box('S', 'Site A', '2027-01-01', 10), SET);
  assert.equal(short.planned.rental, 30 * 150);      // minimum 30 days
  const op = E.opportunities([box('A', 'Site A', '2027-01-01', 60), box('B', 'Site B', '2027-03-03', 90)], { workDaysPerWeek: 7, relocation: { 'Site A→Site B': 4000 } });
  const mv = op.list.find(o => o.kind === 'move');
  assert.equal(mv.gap, 1); assert.equal(mv.saving, 7000 - (4000 + 150));
});

test('Office printer: monthly rental + per-page charges, estimate then meter readings, early termination fee', () => {
  const r = Object.assign(piles({ equipType: 'Office Printer (Ricoh)', planMode: 'days', usageDays: 90, qty: 0, rate: 3000, ratePer: 'month', mob: 0, demob: 0,
    pageRateBW: 0.5, pageRateColor: 3, estBWPerMonth: 2000, estColorPerMonth: 300, minDays: 90, earlyReturnFee: 2000 }));
  const c = E.costsOf(r, SET);
  assert.equal(c.planned.rental, 9000);
  assert.equal(c.planned.pages.amount, 3 * (2000 * 0.5 + 300 * 3)); // 3 months × 1,900
  assert.equal(c.planned.total, 9000 + 5700);
  const closed = E.costsOf(Object.assign({}, r, { actualFinish: E.addDays('2027-01-04', 59), meterBW: 3500, meterColor: 500 }), SET);
  assert.equal(closed.forecast.pages.fromMeter, true);
  assert.equal(closed.forecast.pages.amount, 3500 * 0.5 + 500 * 3);
  assert.equal(closed.forecast.rental, 9000 + 2000);  // 90-day minimum still billed + early termination fee
});

test('Selling price ↔ cost with factor 0.70 (BOQ road job)', () => {
  assert.equal(E.sellToCost(10200), 7140);
  assert.equal(E.sellToCost(6600), 4620);
  assert.equal(E.sellToCost(15000), 10500);
  assert.equal(E.costToSell(7140), 10200);
  assert.equal(E.costToSell(4620), 6600);
  assert.equal(E.costToSell(10500), 15000);
  assert.equal(E.costToSell(7100), 10200);           // 10,142.86 → rounded up to the hundred
  assert.equal(E.sellToCost(10000, 1 / 1.3), 7692.31); // markup-on-cost alternative
  // the user's rule: always round DOWN, step by size (<1,000 → 100 · 1,000–9,999 → 500 · 10,000+ → 1,000)
  assert.equal(E.costFromSell(10200), 7000);
  assert.equal(E.costFromSell(6600), 4500);
  assert.equal(E.costFromSell(15000), 10000);
  assert.equal(E.costFromSell(1000), 700);
  assert.equal(E.costFromSell(30000), 21000);
  assert.equal(E.costFromSell(15000, 0.7, 'step500'), 10500);
  assert.equal(E.costFromSell(6600, 0.7, 'tiered', { s2: 100 }), 4600);
  assert.equal(E.costFromSell(6600, 0.7, 'down'), 4000);
  assert.equal(E.costFromSell(6600, 0.7, 'step1000'), 4000);
  assert.equal(E.costFromSell(6600, 0.7, 'step100'), 4600);
  assert.equal(E.costFromSell(6600, 0.7, 'nearest'), 5000);
  assert.equal(E.costFromSell(10200, 0.7, 'none'), 7140);
  assert.equal(E.roundCost(950, 'down'), 900);
});

test('Road package: backhoe 1 day + dump truck 1 day + backhoe transport 2 trips → plans at cost', () => {
  const [bh, dt] = E.buildPackage(E.DEFAULT_PACKAGES[0], { site: 'ถนน A', start: '2027-01-04', workDaysPerWeek: 7 });
  assert.equal(bh.equipType, 'Small Backhoe'); assert.equal(bh.rate, 7000);
  assert.equal(bh.mob, 5000); assert.equal(bh.demob, 5000);   // transport 15,000 × 0.70 = 10,500 → 10,000, 2 trips
  assert.equal(dt.equipType, 'Dump Truck'); assert.equal(dt.rate, 4500); assert.equal(dt.mob, 0);
  const total = E.costsOf(bh, SET).planned.total + E.costsOf(dt, SET).planned.total;
  assert.equal(total, 21500);
  const raw = E.buildPackage(E.DEFAULT_PACKAGES[0], { start: '2027-01-04', workDaysPerWeek: 7, round: 'none' });
  assert.equal(E.costsOf(raw[0], SET).planned.total + E.costsOf(raw[1], SET).planned.total, 22260); // unrounded = 31,800 × 0.70
  const two = E.buildPackage(E.DEFAULT_PACKAGES[0], { start: '2027-01-04', days: 2, workDaysPerWeek: 7 });
  assert.equal(E.costsOf(two[0], SET).planned.total, 2 * 7000 + 10000);
});
