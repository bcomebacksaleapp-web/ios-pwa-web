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
