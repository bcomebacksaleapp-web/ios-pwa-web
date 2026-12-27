/* SiteLink · Equipment Rental Forecast & Optimization — calculation engine
 * Pure functions, no DOM. Runs in the browser (window.RentalEngine) and in Node (require) for tests.
 * Dates are 'YYYY-MM-DD' strings and all date math is done in UTC so time zones never shift a day.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RentalEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- dates ---------- */
  const DAY = 86400000;
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const toMs = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const toStr = ms => new Date(ms).toISOString().slice(0, 10);
  const addDays = (s, n) => toStr(toMs(s) + n * DAY);
  const diffDays = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY); // b - a
  const calDays = (a, b) => diffDays(a, b) + 1;                     // inclusive
  const dow = s => new Date(toMs(s)).getUTCDay();                   // 0 = Sunday
  const maxD = (a, b) => (!a ? b : !b ? a : a > b ? a : b);
  const minD = (a, b) => (!a ? b : !b ? a : a < b ? a : b);
  const num = v => (v === '' || v == null || isNaN(+v) ? 0 : +v);
  const ceilQ = x => Math.ceil(x - 1e-9);
  const round2 = x => Math.round(x * 100) / 100;

  /* ---------- equipment & billing catalogues ---------- */
  const E_EQUIP = [];
  const EQUIPMENT = [
    'Hydraulic Pile Machine', 'Generator 80 kW', 'Mobile Crane 25 Ton', 'Mobile Crane 35 Ton',
    'Small Backhoe', 'Large Backhoe', 'Japanese Scaffolding', 'Forklift', 'Boom Lift', 'Scissor Lift',
    'Dump Truck', 'Container 20 ft', 'Container 40 ft', 'Office Printer (Ricoh)', 'Custom Equipment',
  ];
  E_EQUIP.push(...EQUIPMENT);
  const BILLING = {
    calendar: 'Calendar Day — คิดทุกวันที่อยู่ในสัญญา',
    usage: 'Actual Usage Day — คิดเฉพาะวันที่ใช้งานจริง',
    hourly: 'Hourly Rate — คิดตามชั่วโมง',
    lump: 'Fixed Lump Sum — ราคาเหมา',
  };
  const STATUSES = ['Working', 'Idle', 'Breakdown', 'Standby'];
  const DAYS_PER_MONTH = 30;

  /* ---------- selling price ↔ cost ----------
   * Selling prices in a BOQ already include the company margin and are rounded up.
   * cost = selling × factor (default 0.70 = 30% margin on the selling price)
   * selling = cost ÷ factor, rounded UP to the nearest 100 (only hundreds / thousands / ten-thousands digits)
   * A 30% markup on cost instead would be factor 1/1.30 ≈ 0.77.
   */
  const DEFAULT_COST_FACTOR = 0.70;
  const factorOf = f => (num(f) > 0 && num(f) <= 1 ? num(f) : DEFAULT_COST_FACTOR);
  const sellToCost = (price, factor) => round2(num(price) * factorOf(factor));
  const costToSell = (cost, factor) => { const x = num(cost) / factorOf(factor); return Math.ceil(round2(x) / 100) * 100; };
  /**
   * Round a back-calculated cost.
   * 'tiered' (default, user's rule): always round DOWN, step by size — under 1,000 → 100 · 1,000–9,999 → 500 · 10,000+ → 1,000
   *   7,140→7,000 · 4,620→4,500 · 10,500→10,000 (steps editable: tiers = { s1, s2, s3 })
   * 'step500': round DOWN to a multiple of 500 — 10,500 stays
   * 'step100' / 'step1000': round down to 100 / 1,000 · 'down': leading digit, down (4,620→4,000)
   * 'nearest': leading digit, nearest (4,620→5,000) · 'none': keep as is
   */
  const COST_ROUND_DEFAULT = 'tiered';
  const DEFAULT_TIERS = { s1: 100, s2: 500, s3: 1000 };
  function roundCost(x, mode, tiers) {
    const v = num(x); if (!v || mode === 'none') return round2(v);
    if ((mode || COST_ROUND_DEFAULT) === 'tiered') {
      const t = Object.assign({}, DEFAULT_TIERS, tiers || {});
      const step = Math.abs(v) < 1000 ? num(t.s1) : Math.abs(v) < 10000 ? num(t.s2) : num(t.s3);
      return step > 0 ? Math.floor(v / step + 1e-9) * step : round2(v);
    }
    const step = { step100: 100, step500: 500, step1000: 1000 }[mode];
    if (step) return Math.floor(v / step + 1e-9) * step;
    const place = Math.pow(10, Math.floor(Math.log10(Math.abs(v))));
    return (mode === 'nearest' ? Math.round(v / place) : Math.floor(v / place + 1e-9)) * place;
  }
  /** Selling price → cost used for planning: × factor, then rounded (default round down to the leading digit) */
  const costFromSell = (price, factor, mode, tiers) => roundCost(sellToCost(price, factor), mode || COST_ROUND_DEFAULT, tiers);
  const MONEY_FIELDS = ['rate', 'hourlyRate', 'lumpSum', 'extRate', 'mob', 'demob', 'earlyReturnFee'];

  /* ---------- packages: a bundle of equipment lines created as plans in one go ---------- */
  const DEFAULT_PACKAGES = [{
    id: 'pkg-road', name: 'งานถนน (แย็กพื้น + รถดั๊มพ์ + ขนส่ง)', priceMode: 'sell',
    note: 'ราคาตาม BOQ (ราคาขายรวมกำไร): Backhoe breaking 10,200/วัน · Dump truck 6,600/วัน · Transportation 15,000/lot (ขน Backhoe ไป-กลับ 2 เที่ยว)',
    lines: [
      { kind: 'equip', equip: 'Small Backhoe', label: 'Backhoe breaking', qty: 1, unit: 'DAY', price: 10200 },
      { kind: 'equip', equip: 'Dump Truck', label: 'Dump truck', qty: 1, unit: 'DAY', price: 6600 },
      { kind: 'transport', label: 'Transportation ขน Backhoe ไป-กลับ', qty: 1, unit: 'LOT', price: 15000, trips: 2, attachTo: 0 },
    ],
  }];
  /**
   * Turn a package into rental plans. opts = { site, start, factor, priceMode ('sell'|'cost'), days (override qty of day lines), supplierId }
   * Transport lines become mob/demob of the line they attach to (split evenly over its trips: 1st trip = mob, rest = demob).
   */
  function buildPackage(pkg, opts) {
    const o = opts || {};
    const mode = o.priceMode || pkg.priceMode || 'cost';
    const toCost = v => (mode === 'sell' ? costFromSell(v, o.factor, o.round, o.tiers) : num(v));
    const lines = pkg.lines || [];
    const out = lines.map((l, i) => l.kind === 'transport' ? null : {
      site: o.site || '', start: o.start, activity: (pkg.name || 'Package') + ' · ' + (l.label || l.equip),
      equipType: E_EQUIP.includes(l.equip) ? l.equip : 'Custom Equipment', customEquip: E_EQUIP.includes(l.equip) ? '' : l.equip,
      supplierId: o.supplierId || '', planMode: 'days', usageDays: num(o.days) > 0 ? num(o.days) : (num(l.qty) || 1),
      workDaysPerWeek: o.workDaysPerWeek || 6, hoursPerDay: 8, units: 1, billing: 'usage', ratePer: 'day',
      rate: toCost(l.price), mob: 0, demob: 0, earlyReturn: 'yes', breakdownCharged: 'yes', standbyCharged: 'no',
      priceMode: mode, sell: mode === 'sell' ? { rate: num(l.price), mob: 0, demob: 0 } : null,
      packageId: pkg.id, packageName: pkg.name, lineIndex: i, prodAuto: false,
    });
    lines.forEach(l => {
      if (l.kind !== 'transport') return;
      const target = out[num(l.attachTo)] || out.find(Boolean);
      if (!target) return;
      const total = num(l.price) * (num(l.qty) || 1), trips = Math.max(1, num(l.trips) || 2);
      const perTripSell = total / trips;
      const perTrip = round2(toCost(total) / trips);
      target.mob = round2(target.mob + perTrip);
      target.demob = round2(target.demob + perTrip * (trips - 1));
      if (target.sell) { target.sell.mob += perTripSell; target.sell.demob += perTripSell * (trips - 1); }
      target.transportNote = (l.label || 'Transportation') + ' ' + trips + ' เที่ยว';
    });
    return out.filter(Boolean);
  }
  /** Daily rate; a monthly price (ratePer = 'month') is spread over 30 days */
  const dayRateOf = r => (r.ratePer === 'month' ? num(r.rate) / DAYS_PER_MONTH : num(r.rate));
  /** Per-page (click) charges for printers/copiers: meter readings when entered, otherwise the monthly estimate × months */
  function pageCharge(r, days, useMeter) {
    const bw = num(r.pageRateBW), co = num(r.pageRateColor);
    if (!bw && !co) return { amount: 0, bwPages: 0, colorPages: 0, fromMeter: false };
    const hasMeter = useMeter && ((r.meterBW !== '' && r.meterBW != null) || (r.meterColor !== '' && r.meterColor != null));
    const months = Math.max(0, num(days)) / DAYS_PER_MONTH;
    const bwPages = hasMeter ? num(r.meterBW) : num(r.estBWPerMonth) * months;
    const colorPages = hasMeter ? num(r.meterColor) : num(r.estColorPerMonth) * months;
    return { amount: Math.round(bwPages * bw + colorPages * co), bwPages: Math.round(bwPages), colorPages: Math.round(colorPages), fromMeter: !!hasMeter };
  }

  /* ---------- productivity reference rates (defaults; user can edit / add in Settings) ----------
   * min / typ / max are per machine per 8-hour day (baseHours). measure = band the row applies to:
   * 'thickness' or 'depth' in cm between from..to, or '' when there is no band.
   */
  const SRC_AI = 'Google AI Overview ค้นว่า "แม็คโครเล็ก ขุด เจาะได้วันละกี่ตรม" (แม็คโคร 1–3.5 ตัน, 8 ชม./วัน) — ผู้ใช้ส่งภาพหน้าจอ 27 ธ.ค. 2569 ยังไม่ได้ตรวจกับหน้างาน';
  const DEFAULT_RATES = [
    { id: 'sb-break-plain', equip: 'Small Backhoe', work: 'แย็ก/ทำลายพื้น-ถนนคอนกรีต', variant: 'ไม่เสริมเหล็ก', measure: 'thickness', from: 10, to: 15, unit: 'ตร.ม.', min: 60, typ: 90, max: 120, baseHours: 8, source: SRC_AI, url: '' },
    { id: 'sb-break-rc', equip: 'Small Backhoe', work: 'แย็ก/ทำลายพื้น-ถนนคอนกรีต', variant: 'เสริมเหล็ก', measure: 'thickness', from: 15, to: 20, unit: 'ตร.ม.', min: 30, typ: 45, max: 60, baseHours: 8, source: SRC_AI, url: '' },
    { id: 'sb-break-thick', equip: 'Small Backhoe', work: 'แย็ก/ทำลายพื้น-ถนนคอนกรีต', variant: '', measure: 'thickness', from: 25, to: 100, unit: 'ตร.ม.', min: 15, typ: 22.5, max: 30, baseHours: 8, source: SRC_AI + ' (พื้นหนาพิเศษหรือตอม่อ >25 ซม.)', url: '' },
    { id: 'sb-grade', equip: 'Small Backhoe', work: 'ขุดปรับระดับหน้าดิน', variant: '', measure: 'depth', from: 0, to: 30, unit: 'ตร.ม.', min: 150, typ: 225, max: 300, baseHours: 8, source: SRC_AI + ' (≈30–60 ลบ.ม./วัน)', url: '' },
    { id: 'sb-trench', equip: 'Small Backhoe', work: 'ขุดร่องวางท่อ/หลุมฐานราก', variant: '', measure: '', from: '', to: '', unit: 'ม.', min: 20, typ: 35, max: 50, baseHours: 8, source: SRC_AI + ' (ขึ้นกับความลึกและความกว้างร่อง)', url: '' },
    { id: 'pile-drop', equip: 'Hydraulic Pile Machine', work: 'ตอกเสาเข็มต่อเชื่อม (เข็มสั้น)', variant: '', measure: '', from: '', to: '', unit: 'ต้น', min: 20, typ: 22, max: 25, baseHours: 8, source: 'เว็บผู้รับตอกเสาเข็ม โชคชัยปั้นจั่น แอนด์ เครน: "เฉลี่ยการทำงานตอกเสาเข็มเชื่อมต่อ 20-25 ต้นต่อวัน หรือมากกว่านั้นแล้วแต่ความยากง่ายของหน้างาน" (ไม่ระบุขนาด/ความยาวเข็ม เป็นปั้นจั่นตอก ไม่ใช่เครื่องกด)', url: 'https://chokchaipanjan.wixsite.com/chokchaicranegroup/page-5' },
    { id: 'pile-hspd', equip: 'Hydraulic Pile Machine', work: 'กดเสาเข็มด้วยเครื่องกดไฮดรอลิก (HSPD) — คิดเป็นเมตร', variant: '', measure: '', from: '', to: '', unit: 'ม.', min: 130, typ: 160, max: 200, baseHours: 8, source: 'งานวิจัย HSPD 320/420 ตัน สนามบิน Sultan Thaha Jambi (อินโดนีเซีย): เข็มยาว 25.5–27.5 ม. ใช้ 62–96 นาที/ต้น ผมแปลงเป็นวันละ 8 ชม. ≈ 5–7.5 ต้น ≈ 130–200 ม./วัน', url: 'https://www.researchgate.net/publication/339404872_Kinerja_Alat_Hydraulic_Static_Pile_Driver_HSPD_Pada_Proyek_Perluasan_Terminal_Bandara_Sultan_Thaha_Jambi' },
    { id: 'lb-excavate', equip: 'Large Backhoe', work: 'ขุดดิน/ตักดินขึ้นรถ', variant: '', measure: '', from: '', to: '', unit: 'ลบ.ม.', min: 364, typ: 400, max: 464, baseHours: 8, source: 'Civil Activities Productivity Rates (International): "Hydraulic Excavator, 0.5m3 bucket, Sand/Soil 45.5 50.0 58.0 m3/hr" ผมคูณ 8 ชม. · แม็คโครใหญ่ (PC200 บุ้งกี๋ ~0.8 ลบ.ม.) น่าทำได้มากกว่านี้ ค่านี้จึงเป็นค่าระวัง', url: 'https://www.slideshare.net/slideshow/civil-activities-productivity-rates-international-pdf/267598680' },
    { id: 'crane25-lift', equip: 'Mobile Crane 25 Ton', work: 'ยกวัสดุ/เหล็กเสริม/ชิ้นส่วน', variant: '', measure: '', from: '', to: '', unit: 'ตัน', min: 79, typ: 90, max: 99, baseHours: 8, source: 'สคริปซี Politeknik Negeri Bali วัดเครน Zoomlion QY55D ยกเหล็กเสริมเสา 9.83–12.42 ตัน/ชม. ผมคูณ 8 ชม. · เป็นเครนรุ่น 55 ตัน ใช้กับเครน 25 ตันได้แค่อ้างอิงคร่าว ๆ (repository.pnb.ac.id)', url: 'http://repository.pnb.ac.id/id/eprint/6994/1/RAMA_22302_1915124026_0008047003_0024087803_part.pdf' },
    { id: 'crane35-lift', equip: 'Mobile Crane 35 Ton', work: 'ยกวัสดุ/เหล็กเสริม/ชิ้นส่วน', variant: '', measure: '', from: '', to: '', unit: 'ตัน', min: 79, typ: 90, max: 99, baseHours: 8, source: 'สคริปซี Politeknik Negeri Bali วัดเครน Zoomlion QY55D ยกเหล็กเสริมเสา 9.83–12.42 ตัน/ชม. ผมคูณ 8 ชม. · เป็นเครนรุ่น 55 ตัน ใช้อ้างอิงคร่าว ๆ (repository.pnb.ac.id)', url: 'http://repository.pnb.ac.id/id/eprint/6994/1/RAMA_22302_1915124026_0008047003_0024087803_part.pdf' },
    { id: 'scaf-erect', equip: 'Japanese Scaffolding', work: 'ตั้งนั่งร้าน/ค้ำยัน (คิดเป็นปริมาตร)', variant: '', measure: '', from: '', to: '', unit: 'ลบ.ม.', min: 140, typ: 140, max: 140, baseHours: 8, source: 'Civil Activities Productivity Rates (International): "Scaffold Erection, Steel Falsework - 140.0 - m3 /day" (แหล่งให้ค่าเฉลี่ยค่าเดียว ไม่มีช่วงต่ำ–สูง และเป็นค้ำยันเหล็ก ไม่ใช่นั่งร้านญี่ปุ่นโดยตรง)', url: 'https://www.slideshare.net/slideshow/civil-activities-productivity-rates-international-pdf/267598680' },
  ];
  /** Rate rows that apply to this equipment */
  function ratesFor(rates, equip) {
    const e = String(equip || '').trim().toLowerCase();
    return (rates || []).filter(x => x && !x.del && (String(x.equip || '').trim().toLowerCase() === e || x.equip === '*'));
  }
  /**
   * Pick a productivity rate: lookupRate(rates, { equip, work, variant, value, hoursPerDay, units })
   * Chooses the row whose band contains `value`; otherwise the nearest band (outOfRange = true).
   * Rates scale with hours per day (vs baseHours) and number of machines.
   */
  function lookupRate(rates, q) {
    let rows = ratesFor(rates, q.equip).filter(x => !q.work || x.work === q.work);
    if (!rows.length) return null;
    if (q.variant) { const v = rows.filter(x => !x.variant || x.variant === q.variant); if (v.length) rows = v; }
    const banded = rows.filter(x => x.measure);
    let row = null, out = false;
    const val = num(q.value);
    if (banded.length && q.value !== '' && q.value != null) {
      row = banded.find(x => val >= num(x.from) && val <= num(x.to));
      if (!row) {
        out = true;
        const dist = x => (val < num(x.from) ? num(x.from) - val : val - num(x.to));
        row = banded.slice().sort((a, b) => dist(a) - dist(b) || (a.variant ? -1 : 1))[0];
      }
    } else row = rows.find(x => !x.measure) || rows[0];
    const factor = ((num(q.hoursPerDay) || num(row.baseHours) || 8) / (num(row.baseHours) || 8)) * (num(q.units) || 1);
    const k = x => Math.round(num(x) * factor * 100) / 100;
    return { row, outOfRange: out, factor, min: k(row.min), typ: k(row.typ), max: k(row.max), unit: row.unit };
  }
  /** Duration / cost range when the plan has prodMin / prodMax (fastest = max rate, slowest = min rate) */
  function planRange(r, settings) {
    if ((r.planMode || 'qty') !== 'qty' || !(num(r.qty) > 0) || !(num(r.prodMin) > 0) || !(num(r.prodMax) > 0)) return null;
    const at = prod => {
      const x = Object.assign({}, r, { prodPerDay: prod, logs: [] });
      const p = planOf(x, settings);
      return { prod, days: p.days, finish: p.finish, cost: costsOf(x, settings).planned.total };
    };
    return { fast: at(num(r.prodMax)), slow: at(num(r.prodMin)) };
  }
  const equipName = r => (r.equipType === 'Custom Equipment' && r.customEquip ? r.customEquip : r.equipType || '');

  /* ---------- working calendar ---------- */
  function makeCal(r, settings) {
    const s = settings || {};
    const wdw = Math.min(7, Math.max(5, Math.round(num(r.workDaysPerWeek) || num(s.workDaysPerWeek) || 6)));
    const off = new Set([...(s.holidays || []), ...(r.blockedDays || [])].filter(isDate));
    return { wdw, off };
  }
  function isWorkDay(d, cal) {
    const w = dow(d);
    if (cal.wdw <= 6 && w === 0) return false; // Sunday off
    if (cal.wdw <= 5 && w === 6) return false; // Saturday off
    return !cal.off.has(d);
  }
  /** Date of the n-th working day counting from `start` (start counts if it is a working day). */
  function addWorkDays(start, n, cal) {
    if (!isDate(start)) return null;
    if (n <= 0) return null;
    let d = start, k = 0;
    for (let i = 0; i < 5000; i++) {
      if (isWorkDay(d, cal) && ++k === n) return d;
      d = addDays(d, 1);
    }
    return null;
  }
  function countWorkDays(a, b, cal) {
    if (!isDate(a) || !isDate(b) || b < a) return 0;
    let n = 0;
    for (let d = a; d <= b; d = addDays(d, 1)) if (isWorkDay(d, cal)) n++;
    return n;
  }
  /** First working day strictly after d */
  function nextWorkDay(d, cal) { return addWorkDays(addDays(d, 1), 1, cal); }

  /* ---------- plan ---------- */
  function planOf(r, settings) {
    const cal = makeCal(r, settings);
    const mode = r.planMode || 'qty';
    let days = 0, finish = null;
    if (mode === 'qty' && num(r.qty) > 0 && num(r.prodPerDay) > 0) {
      days = ceilQ(num(r.qty) / num(r.prodPerDay));
      finish = addWorkDays(r.start, days, cal);
    } else if (mode === 'days' && num(r.usageDays) > 0) {
      days = Math.round(num(r.usageDays));
      finish = addWorkDays(r.start, days, cal);
    } else if (isDate(r.plannedFinish)) {
      finish = r.plannedFinish;
      days = countWorkDays(r.start, finish, cal);
    }
    const hoursPerDay = num(r.hoursPerDay) || 8;
    return { cal, mode, days, finish, hoursPerDay };
  }

  /* ---------- logs ---------- */
  function sortedLogs(r) {
    return (r.logs || []).filter(l => isDate(l.date) && !l.del).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  function logStats(r) {
    const logs = sortedLogs(r);
    const st = { logs, completed: 0, working: 0, idle: 0, standby: 0, breakdown: 0, hours: 0, billHours: 0, last: null, lastQtyDay: null, first: null };
    const minH = num(r.minHoursPerDay);
    for (const l of logs) {
      st.last = l.date; st.first = st.first || l.date;
      const status = l.status || 'Working';
      if (status === 'Working') {
        st.working++;
        st.completed += num(l.qty);
        if (num(l.qty) > 0) st.lastQtyDay = l.date;
        st.hours += num(l.hours);
        st.billHours += Math.max(num(l.hours), minH);
      } else if (status === 'Idle') st.idle++;
      else if (status === 'Standby') st.standby++;
      else if (status === 'Breakdown') st.breakdown++;
    }
    return st;
  }

  /* ---------- forecast ---------- */
  /**
   * forecastOf(r, settings, opts) → dynamic forecast from daily progress.
   * opts.asOf: today (used only for the off-hire notice rule).
   */
  function forecastOf(r, settings, opts) {
    const o = opts || {};
    const p = planOf(r, settings);
    const s = logStats(r);
    const closed = isDate(r.actualFinish);
    const f = { plan: p, stats: s, started: s.logs.length > 0 || closed, done: false, closed, warnings: [] };
    f.plannedProd = num(r.prodPerDay);
    f.actualProd = s.working > 0 ? s.completed / s.working : 0;

    let remainingDays;
    if (p.mode === 'qty') {
      f.remainingQty = Math.max(0, num(r.qty) - s.completed);
      const prod = f.actualProd > 0 ? f.actualProd : f.plannedProd;
      if (f.started && f.actualProd <= 0) f.warnings.push('ยังไม่มีปริมาณงานจริง ใช้อัตราตามแผนพยากรณ์');
      remainingDays = f.remainingQty > 0 ? (prod > 0 ? ceilQ(f.remainingQty / prod) : 0) : 0;
      f.progress = num(r.qty) > 0 ? Math.min(1, s.completed / num(r.qty)) : 0;
    } else {
      f.remainingQty = null;
      remainingDays = Math.max(0, p.days - s.working);
      f.progress = p.days > 0 ? Math.min(1, s.working / p.days) : 0;
    }
    f.remainingDays = remainingDays;
    if (p.mode === 'qty' && s.working >= 2 && f.actualProd > 0) {
      if (num(r.prodMin) > 0 && f.actualProd < num(r.prodMin)) f.warnings.push('Productivity จริง ' + round2(f.actualProd) + ' ต่ำกว่าค่าต่ำสุดอ้างอิง ' + num(r.prodMin) + ' ควรตรวจสาเหตุ');
      if (num(r.prodMax) > 0 && f.actualProd > num(r.prodMax)) f.warnings.push('Productivity จริง ' + round2(f.actualProd) + ' สูงกว่าค่าสูงสุดอ้างอิง ' + num(r.prodMax) + ' ควรตรวจปริมาณที่บันทึก');
    }

    if (closed) {
      // job closed with an actual finish date (no daily logs needed)
      f.done = true; f.finish = r.actualFinish; f.progress = 1; f.remainingDays = remainingDays = 0;
    } else if (!f.started) {
      f.finish = p.finish;
    } else if (remainingDays === 0 || r.workDone) {
      f.done = true;
      f.finish = s.lastQtyDay || s.last;
    } else {
      f.finish = addWorkDays(addDays(s.last, 1), remainingDays, p.cal);
    }
    f.totalWorkDays = s.working + remainingDays;

    // Recommended off-hire = day the work is forecast to finish (or the actual return date once returned)
    f.recOffHire = r.actualOffHire || f.finish;
    const notice = num(r.noticeDays);
    f.noticeBy = f.recOffHire && notice > 0 ? addDays(f.recOffHire, -notice) : null;
    // Billing off-hire: cannot be earlier than notice-sent + notice period
    let billOff = f.recOffHire;
    if (!r.actualOffHire && notice > 0) {
      if (isDate(r.noticeSent)) billOff = maxD(billOff, addDays(r.noticeSent, notice));
      else if (isDate(o.asOf) && f.noticeBy && o.asOf > f.noticeBy) {
        billOff = maxD(billOff, addDays(o.asOf, notice));
        f.warnings.push('เลยกำหนดแจ้งคืนแล้ว ค่าเช่าจะนับถึงวันแจ้ง + ' + notice + ' วัน');
      }
    }
    f.billOffHire = billOff;
    const minDays = num(r.minDays);
    f.minEnd = minDays > 0 && isDate(r.start) ? addDays(r.start, minDays - 1) : null;
    if (f.minEnd && f.recOffHire && f.recOffHire < f.minEnd && (r.billing || 'calendar') === 'calendar')
      f.warnings.push('คืนก่อน ' + f.minEnd + ' ยังจ่ายตามค่าเช่าขั้นต่ำ ' + minDays + ' วัน');
    f.delayDays = p.finish && f.finish ? diffDays(p.finish, f.finish) : 0; // + late, - early
    return f;
  }

  /* ---------- billing ---------- */
  /**
   * Rental charge (excluding transport) for one scenario.
   * sc = { onHire, offHire, usageDays, billHours, breakdownDays, standbyDays, final, contractEnd, plannedDays }
   */
  function rentalCharge(r, sc) {
    const model = r.billing || 'calendar';
    const units = num(r.units) || 1;
    const rate = dayRateOf(r);
    const minDays = sc.final ? num(r.minDays) : 0;
    const out = { model, billedDays: 0, billedHours: 0, amount: 0, minApplied: false, earlyFee: 0, extension: 0, lockedByContract: false };
    const early = sc.final && sc.contractEnd && sc.offHire && sc.offHire < sc.contractEnd;
    const noEarly = early && r.earlyReturn === 'no';

    if (model === 'lump') {
      const confirmed = !sc.baseline && r.lumpConfirmed != null && r.lumpConfirmed !== '';
      out.amount = confirmed ? num(r.lumpConfirmed) : num(r.lumpSum);
      out.confirmed = confirmed;
      // Late finish beyond the contract end → extension at the daily rate (estimate until the supplier confirms)
      if (sc.contractEnd && sc.offHire && sc.offHire > sc.contractEnd) {
        const extDays = diffDays(sc.contractEnd, sc.offHire);
        out.extension = extDays * (num(r.extRate) || rate) * units;
        out.amount += out.extension;
        out.extDays = extDays;
      }
      return out;
    }
    if (model === 'calendar') {
      const off = noEarly ? sc.contractEnd : sc.offHire;
      let d = sc.onHire && off && off >= sc.onHire ? calDays(sc.onHire, off) : 0;
      if (r.breakdownCharged === 'no') d -= num(sc.breakdownDays);
      if (d < minDays) { d = minDays; out.minApplied = true; }
      out.billedDays = Math.max(0, d);
      out.amount = out.billedDays * rate * units;
    } else if (model === 'usage') {
      let d = num(sc.usageDays) + (r.standbyCharged === 'yes' ? num(sc.standbyDays) : 0);
      if (noEarly) d = Math.max(d, num(sc.plannedDays));
      if (d < minDays) { d = minDays; out.minApplied = true; }
      out.billedDays = d;
      out.amount = d * rate * units;
    } else if (model === 'hourly') {
      let h = num(sc.billHours);
      const minH = minDays * (num(r.minHoursPerDay) || num(r.hoursPerDay) || 8);
      if (h < minH) { h = minH; out.minApplied = true; }
      out.billedHours = h;
      out.amount = h * num(r.hourlyRate) * units;
    }
    if (noEarly) out.lockedByContract = true;
    if (early && !noEarly && num(r.earlyReturnFee) > 0) { out.earlyFee = num(r.earlyReturnFee); out.amount += out.earlyFee; }
    return out;
  }

  /** Effective transport after accepted moves / backhauls. */
  function transportOf(r, links) {
    let mob = num(r.mob), demob = num(r.demob);
    const notes = [];
    for (const m of links || []) {
      if (m.del || !m.accepted) continue;
      if (m.kind === 'move' && m.to === r.id) { mob = num(m.moveCost) + num(m.gapCost); notes.push('ย้ายเครื่องเข้ามา'); }
      if (m.kind === 'move' && m.from === r.id) { demob = 0; notes.push('ย้ายเครื่องออกไปไซต์ถัดไป'); }
      if (m.kind === 'backhaul' && m.from === r.id) { demob = Math.max(0, demob - num(m.saving)); notes.push('ขนคืนรวมเที่ยว Backhaul'); }
    }
    return { mob, demob, notes };
  }

  /* ---------- costs ---------- */
  function costsOf(r, settings, opts) {
    const o = opts || {};
    const f = forecastOf(r, settings, o);
    const p = f.plan, s = f.stats;
    const units = num(r.units) || 1;
    const tr = transportOf(r, o.links);

    // 1) Planned (baseline, original transport)
    const plannedRent = rentalCharge(r, {
      onHire: r.start, offHire: p.finish, usageDays: p.days, billHours: p.days * Math.max(p.hoursPerDay, num(r.minHoursPerDay)),
      final: true, contractEnd: p.finish, plannedDays: p.days, baseline: true,
    });
    const planned = { rental: plannedRent.amount, transport: num(r.mob) + num(r.demob), detail: plannedRent,
      pages: pageCharge(r, p.finish && isDate(r.start) ? calDays(r.start, p.finish) : 0, false) };
    planned.total = planned.rental + planned.transport + planned.pages.amount;

    // 2) Actual to date (no minimums; return trip only once returned)
    const returned = isDate(r.actualOffHire) || isDate(r.actualFinish); // closed job: off-hire assumed on the finish date
    const toDateOff = isDate(r.actualOffHire) ? r.actualOffHire : isDate(r.actualFinish) ? r.actualFinish : s.last;
    const actRent = f.started || returned ? rentalCharge(r, {
      onHire: r.start, offHire: toDateOff, usageDays: s.working || (f.closed ? countWorkDays(r.start, f.finish, p.cal) : 0), billHours: s.billHours || (f.closed ? countWorkDays(r.start, f.finish, p.cal) * Math.max(p.hoursPerDay, num(r.minHoursPerDay)) : 0),
      breakdownDays: s.breakdown, standbyDays: s.standby, final: returned, contractEnd: p.finish, plannedDays: p.days,
    }) : { amount: 0 };
    const actual = { rental: f.started || returned ? actRent.amount : 0, transport: (f.started || returned ? tr.mob : 0) + (returned ? tr.demob : 0), detail: actRent };
    if (r.billing === 'lump' && !returned) actual.rental = 0; // lump paid at the end; not accrued here
    actual.pages = pageCharge(r, toDateOff && isDate(r.start) && toDateOff >= r.start ? calDays(r.start, toDateOff) : 0, true);
    if (!f.started && !returned && !actual.pages.fromMeter) actual.pages.amount = 0;
    actual.total = actual.rental + actual.transport + actual.pages.amount;

    // 3) Forecast final
    const avgH = s.working > 0 ? s.hours / s.working : p.hoursPerDay;
    const closedUsage = f.closed && !s.working ? countWorkDays(r.start, f.finish, p.cal) : 0; // no logs: count working days to the close date
    const fcRent = rentalCharge(r, {
      onHire: r.start, offHire: f.billOffHire, usageDays: s.working + f.remainingDays + closedUsage,
      billHours: s.billHours + (f.remainingDays + closedUsage) * Math.max(avgH, num(r.minHoursPerDay)),
      breakdownDays: s.breakdown, standbyDays: s.standby, final: true, contractEnd: p.finish, plannedDays: p.days,
    });
    const forecast = { rental: fcRent.amount, transport: tr.mob + tr.demob, detail: fcRent,
      pages: pageCharge(r, f.billOffHire && isDate(r.start) ? calDays(r.start, f.billOffHire) : 0, returned) };
    forecast.total = forecast.rental + forecast.transport + forecast.pages.amount;

    // 4) Supplier-confirmed final (only when entered)
    const confirmed = r.confirmedTotal != null && r.confirmedTotal !== '' ? num(r.confirmedTotal) : null;
    const basis = confirmed != null ? 'confirmed' : 'forecast';
    const finalTotal = confirmed != null ? confirmed : forecast.total;

    // Idle cost: days on hire paid for but not working
    const dayRate = dayRateOf(r) * units;
    let idleCost = 0;
    const model = r.billing || 'calendar';
    if (model === 'calendar') idleCost = (s.idle + s.standby + (r.breakdownCharged === 'no' ? 0 : s.breakdown)) * dayRate;
    else if (model === 'usage' && r.standbyCharged === 'yes') idleCost = s.standby * dayRate;
    else if (model === 'hourly') idleCost = (s.billHours - s.hours) * num(r.hourlyRate) * units; // minimum-hour top-ups

    const rentDiff = planned.rental - forecast.rental;
    const earlySaving = rentDiff > 0 ? rentDiff : 0;       // already net of any early-return fee
    const extensionCost = rentDiff < 0 ? -rentDiff : 0;
    const transportDiff = planned.transport - forecast.transport;
    const net = planned.total - finalTotal;
    const budget = num(r.budget) > 0 ? num(r.budget) : planned.total;

    return {
      forecastInfo: f, planned, actual, forecast, confirmed, basis, finalTotal, budget,
      idleCost, earlySaving, extensionCost, transportDiff, transportNotes: tr.notes,
      netSaving: net, savingPct: planned.total > 0 ? round2((net / planned.total) * 100) : 0,
      utilization: f.started ? s.working / Math.max(1, s.working + s.idle + s.standby + s.breakdown) : null,
      idleDays: s.idle + s.standby + s.breakdown,
      lumpNote: model === 'lump' && confirmed == null && r.lumpConfirmed == null && f.delayDays < 0
        ? 'งานเสร็จเร็วแต่ราคาเหมาไม่ลดอัตโนมัติ จนกว่า Supplier ยืนยันราคาใหม่' : null,
      status: statusOf(f, finalTotal, budget),
    };
  }

  /** green = ahead of plan, blue = on plan, orange = finish later than plan, red = cost over budget */
  function statusOf(f, total, budget) {
    if (budget > 0 && total > budget + 0.5) return 'red';
    if (f.delayDays > 0) return 'orange';
    if (f.delayDays < 0) return 'green';
    return 'blue';
  }

  /* ---------- resource sharing & backhaul ---------- */
  function windowOf(r, settings, opts) {
    const f = forecastOf(r, settings, opts);
    return { id: r.id, start: r.start, end: f.recOffHire || f.finish, f };
  }
  const sameEquip = (a, b) => equipName(a).trim().toLowerCase() === equipName(b).trim().toLowerCase();

  /**
   * Find move / share / backhaul opportunities. Each transport leg (a rental's demob or mob) is used
   * at most once across the chosen set, so savings are never double counted.
   */
  function opportunities(rentals, settings, opts) {
    const st = settings || {};
    const o = opts || {};
    const links = (o.links || []).filter(m => !m.del && m.accepted);
    const usedLeg = new Set();
    for (const m of links) { usedLeg.add(m.from + ':demob'); usedLeg.add(m.to + ':mob'); }
    const live = rentals.filter(r => !r.del && isDate(r.start));
    const W = new Map(live.map(r => [r.id, windowOf(r, st, o)]));
    const maxGap = num(st.maxGapDays) || 14;
    const share = (num(st.backhaulShare) || 50) / 100;
    const win = num(st.backhaulWindow) || 2;
    const reloc = st.relocation || {};
    const list = [];

    for (const a of live) for (const b of live) {
      if (a.id === b.id || !sameEquip(a, b)) continue;
      if ((a.site || '') === (b.site || '')) continue;
      const wa = W.get(a.id), wb = W.get(b.id);
      if (!wa.end || !wb.start) continue;
      if (sortedLogs(b).length) continue;           // B already running → cannot receive
      const gap = diffDays(wa.end, wb.start) - 1;    // idle days between A's off-hire and B's start
      if (gap < 0 || gap > maxGap) continue;
      const key = (a.site || '') + '→' + (b.site || '');
      const moveCost = reloc[key] != null ? num(reloc[key]) : Math.max(num(a.demob), num(b.mob));
      const unitsA = num(a.units) || 1;
      const gapCost = (a.billing || 'calendar') === 'calendar' ? gap * dayRateOf(a) * unitsA : 0;
      const returnRehire = num(a.demob) + num(b.mob);
      // If B would otherwise rent at a different rate, keeping A's unit changes B's rental cost too
      const pb = planOf(b, st);
      const rateDiff = (b.billing || 'calendar') === (a.billing || 'calendar') && (b.billing || 'calendar') !== 'lump'
        ? (dayRateOf(b) - dayRateOf(a)) * (num(b.units) || 1) * (b.billing === 'usage' ? pb.days : (pb.finish ? calDays(b.start, pb.finish) : 0)) : 0;
      const saving = returnRehire - (moveCost + gapCost) + rateDiff;
      if (saving <= 0) continue;
      list.push({
        kind: 'move', from: a.id, to: b.id, gap, moveCost, gapCost, returnRehire, rateDiff, saving,
        estimated: reloc[key] == null, sameSupplier: (a.supplierId || '') === (b.supplierId || ''),
        legs: [a.id + ':demob', b.id + ':mob'],
        label: equipName(a) + ': ' + (a.site || '-') + ' → ' + (b.site || '-'),
      });
    }
    // Backhaul: the truck bringing B also takes A back (same supplier, dates within the window)
    for (const a of live) for (const b of live) {
      if (a.id === b.id) continue;
      if (!a.supplierId || a.supplierId !== b.supplierId) continue;
      const wa = W.get(a.id), wb = W.get(b.id);
      if (!wa.end || !wb.start || isDate(a.actualOffHire) || sortedLogs(b).length) continue;
      if (Math.abs(diffDays(wa.end, wb.start)) > win) continue;
      const saving = Math.round(Math.min(num(a.demob), num(b.mob)) * share);
      if (saving <= 0) continue;
      list.push({
        kind: 'backhaul', from: a.id, to: b.id, saving, estimated: true,
        legs: [a.id + ':demob', b.id + ':mob'],
        label: 'Backhaul: คืน ' + equipName(a) + ' (' + (a.site || '-') + ') + ส่ง ' + equipName(b) + ' (' + (b.site || '-') + ')',
      });
    }
    list.sort((x, y) => y.saving - x.saving);
    let total = 0;
    for (const op of list) {
      if (op.legs.some(l => usedLeg.has(l))) { op.conflict = true; continue; }
      op.legs.forEach(l => usedLeg.add(l));
      op.chosen = true; total += op.saving;
    }
    return { list, total };
  }

  /** Double booking: one physical unit (unitTag) in two overlapping rentals, or a move whose windows overlap. */
  function conflicts(rentals, settings, opts) {
    const st = settings || {}, o = opts || {};
    const live = rentals.filter(r => !r.del && isDate(r.start));
    const W = new Map(live.map(r => [r.id, windowOf(r, st, o)]));
    const out = [];
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const ta = (a.unitTag || '').trim().toLowerCase(), tb = (b.unitTag || '').trim().toLowerCase();
      if (!ta || ta !== tb) continue;
      const wa = W.get(a.id), wb = W.get(b.id);
      if (wa.end && wb.end && wa.start <= wb.end && wb.start <= wa.end)
        out.push({ a: a.id, b: b.id, tag: a.unitTag, msg: 'เครื่อง ' + a.unitTag + ' ถูกจองซ้อนช่วงเวลา' });
    }
    for (const m of (o.links || [])) {
      if (m.del || !m.accepted || m.kind !== 'move') continue;
      const wa = W.get(m.from), wb = W.get(m.to);
      if (wa && wb && wa.end && wb.start <= wa.end)
        out.push({ a: m.from, b: m.to, msg: 'ย้ายเครื่องไม่ทัน: ไซต์เดิมยังใช้งานถึง ' + wa.end + ' แต่ไซต์ใหม่เริ่ม ' + wb.start });
    }
    const seenTo = {}, seenFrom = {};
    for (const m of (o.links || [])) {
      if (m.del || !m.accepted) continue;
      if (seenTo[m.to]) out.push({ a: seenTo[m.to], b: m.to, msg: 'มีการรับเครื่องเข้าไซต์เดียวกันซ้ำ' });
      if (seenFrom[m.from]) out.push({ a: m.from, b: seenFrom[m.from], msg: 'เครื่องเดียวถูกส่งไป 2 ไซต์' });
      seenTo[m.to] = m.from; seenFrom[m.from] = m.to;
    }
    return out;
  }

  /* ---------- portfolio ---------- */
  function portfolio(rentals, settings, opts) {
    const rows = rentals.filter(r => !r.del).map(r => ({ r, c: costsOf(r, settings, opts) }));
    const sum = k => rows.reduce((a, x) => a + k(x.c), 0);
    const planned = sum(c => c.planned.total), final = sum(c => c.finalTotal);
    return {
      rows, planned, actual: sum(c => c.actual.total), forecast: sum(c => c.forecast.total), final,
      idleCost: sum(c => c.idleCost), net: planned - final,
      pct: planned > 0 ? round2(((planned - final) / planned) * 100) : 0,
      idleDays: sum(c => c.idleDays),
    };
  }

  /* ---------- CSV ---------- */
  function toCSV(rows, cols) {
    const q = v => {
      const s = v == null ? '' : Array.isArray(v) ? v.join(';') : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [cols.join(','), ...rows.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
  }
  function parseCSV(text) {
    const t = String(text || '').replace(/^\uFEFF/, '');
    const rows = []; let row = [], cell = '', i = 0, inQ = false;
    while (i < t.length) {
      const ch = t[i];
      if (inQ) {
        if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
        else cell += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && t[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += ch;
      i++;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(c => c !== ''));
    if (!nonEmpty.length) return [];
    const head = nonEmpty[0].map(h => h.trim());
    return nonEmpty.slice(1).map(r => Object.fromEntries(head.map((h, k) => [h, r[k] == null ? '' : r[k]])));
  }

  return {
    EQUIPMENT, BILLING, STATUSES, equipName, dayRateOf, DAYS_PER_MONTH, pageCharge,
    DEFAULT_COST_FACTOR, factorOf, sellToCost, costToSell, roundCost, costFromSell, COST_ROUND_DEFAULT, DEFAULT_TIERS, MONEY_FIELDS, DEFAULT_PACKAGES, buildPackage, DEFAULT_RATES, ratesFor, lookupRate, planRange,
    isDate, addDays, diffDays, calDays, dow, maxD, minD, num,
    makeCal, isWorkDay, addWorkDays, countWorkDays, nextWorkDay,
    planOf, logStats, sortedLogs, forecastOf, rentalCharge, transportOf, costsOf, statusOf,
    opportunities, conflicts, portfolio, toCSV, parseCSV,
  };
});
