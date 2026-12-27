/* SiteLink · Equipment Rental Forecast & Optimization — UI */
(function () {
  'use strict';
  const E = window.RentalEngine;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const baht = n => (Math.round(+n || 0)).toLocaleString('th-TH') + ' ฿';
  const num = E.num;
  const today = () => new Date().toLocaleDateString('sv-SE');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const thDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '—';
  const KEY = 'slr.db', CFG = 'slr.fb', LAST = 'slr.last';
  const ST_TXT = { green: 'เร็วกว่าแผน', blue: 'ตามแผน', orange: 'เสี่ยงเกินกำหนด', red: 'ค่าเช่าเกินงบ' };
  const STATUS_TH = { Working: 'ทำงาน', Idle: 'ว่าง', Breakdown: 'เสีย', Standby: 'สแตนด์บาย' };
  const COLS = ['rentals', 'suppliers', 'logs', 'links'];

  /* ---------- data ---------- */
  const blank = () => ({ v: 1, rentals: {}, suppliers: {}, logs: {}, links: {},
    settings: { workDaysPerWeek: 6, holidays: [], maxGapDays: 14, backhaulShare: 50, backhaulWindow: 2, relocation: {}, u: 0 } });
  let DB;
  try { DB = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { DB = blank(); }
  for (const c of COLS) DB[c] = DB[c] || {};
  DB.settings = Object.assign(blank().settings, DB.settings || {});
  if (!Array.isArray(DB.settings.prodRates)) DB.settings.prodRates = JSON.parse(JSON.stringify(E.DEFAULT_RATES));
  if (!(+DB.settings.costFactor > 0)) DB.settings.costFactor = E.DEFAULT_COST_FACTOR;
  if (!Array.isArray(DB.settings.packages)) DB.settings.packages = JSON.parse(JSON.stringify(E.DEFAULT_PACKAGES));
  const FACTOR = () => E.factorOf(DB.settings.costFactor);
  if (!DB.settings.costRoundSet || !['tiered', 'step500', 'step100', 'step1000', 'down', 'nearest', 'none'].includes(DB.settings.costRound)) DB.settings.costRound = E.COST_ROUND_DEFAULT;
  DB.settings.roundTiers = Object.assign({}, E.DEFAULT_TIERS, DB.settings.roundTiers || {});
  const TIERS = () => DB.settings.roundTiers;
  const ROUND = () => DB.settings.costRound;
  const ROUND_TXT = { tiered: 'ปัดลงตามขนาด (7,140 → 7,000 · 4,620 → 4,500 · 10,500 → 10,000)', step500: 'ปัดลงทีละ 500 (7,140 → 7,000 · 4,620 → 4,500)', step100: 'ปัดลงทีละ 100 (4,620 → 4,600)', step1000: 'ปัดลงทีละ 1,000 (4,620 → 4,000)', down: 'ปัดลงเหลือหลักแรก (10,500 → 10,000)', nearest: 'ปัดใกล้สุดหลักแรก (4,620 → 5,000)', none: 'ไม่ปัด (7,140)' };
  const PACKAGES = () => (DB.settings.packages || []).filter(x => x && !x.del);
  const RATES = () => (DB.settings.prodRates || []).filter(x => x && !x.del);
  const UNITS = ['ต้น', 'ม.', 'ตร.ม.', 'ลบ.ม.', 'ตัน', 'ชุด', 'จุด', 'เที่ยว', 'ชม.'];
  const REASONS = ['ฝนตก', 'เครื่องจักรเสีย', 'รอวัสดุ', 'รอแบบ/รออนุมัติ', 'รอคนงาน', 'หน้างานไม่พร้อม', 'ลมแรง', 'วันหยุด/หยุดตามคำสั่ง', 'รองานอื่นเสร็จก่อน'];
  const THICK = [10, 12, 15, 18, 20, 25, 30, 40];
  /** Drop list with an "other" option that reveals a text box; the text box carries the value (name) */
  function pickField(name, value, options, opts) {
    const o = opts || {};
    const vals = options.map(String);
    const v = value == null ? '' : String(value);
    const other = v !== '' && !vals.includes(v);
    return `<div class="pick"><select data-pick="${esc(name)}">${o.blank !== false ? `<option value="">${esc(o.blankText || '— เลือก —')}</option>` : ''}${vals.map(x => `<option value="${esc(x)}" ${x === v ? 'selected' : ''}>${esc(x)}${o.suffix ? esc(o.suffix) : ''}</option>`).join('')}<option value="__other" ${other ? 'selected' : ''}>อื่น ๆ (พิมพ์เอง)</option></select>
      <input name="${esc(name)}" value="${esc(v)}" ${o.type ? 'type="' + o.type + '" inputmode="decimal" step="any"' : ''} class="${other ? '' : 'hide'}" placeholder="พิมพ์เอง"></div>`;
  }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(DB)); } catch (e) { toast('บันทึกในเครื่องไม่สำเร็จ (พื้นที่เต็ม?)'); } };
  const live = c => Object.values(DB[c]).filter(x => !x.del);
  function save(col, rec) { rec.u = Date.now(); DB[col][rec.id] = rec; persist(); cloud({ [col]: { [rec.id]: rec } }); }
  function remove(col, id) { const r = DB[col][id]; if (!r) return; save(col, { id, del: true }); }
  function saveSettings() { DB.settings.u = Date.now(); persist(); cloud({ settings: DB.settings }); }

  /** Rentals with their logs attached (engine expects r.logs) */
  function rentals() {
    const byR = {};
    for (const l of live('logs')) (byR[l.rentalId] = byR[l.rentalId] || []).push(l);
    return live('rentals').map(r => Object.assign({}, r, { logs: byR[r.id] || [] }))
      .sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  }
  const links = () => live('links');
  const OPT = () => ({ asOf: today(), links: links() });
  const supName = id => (DB.suppliers[id] && !DB.suppliers[id].del) ? DB.suppliers[id].name : '';
  const rName = r => E.equipName(r) + (r.site ? ' · ' + r.site : '');

  /* ---------- UI helpers ---------- */
  let toastT;
  function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }
  function openDlg(html) { $('dlgBody').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); $('dlgBody').scrollTop = 0; }
  function closeDlg() { $('dlg').close(); }
  const head = t => `<div class="dlgh"><h2>${t}</h2><button type="button" class="x" data-act="close" aria-label="ปิด">✕</button></div>`;
  const pill = s => `<span class="pill s-${s}">${ST_TXT[s]}</span>`;
  let view = 'dash';
  function show(v) {
    view = v;
    document.querySelectorAll('.view').forEach(s => { s.hidden = s.id !== 'v-' + v; });
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === v));
    render();
    window.scrollTo(0, 0);
  }
  function render() {
    ({ dash: renderDash, rent: renderRent, log: renderLog, share: renderShare, sup: renderSup, set: renderSet })[view]();
    syncUI();
  }

  /* ---------- Dashboard ---------- */
  let calMonth = today().slice(0, 7);
  function renderDash() {
    const rs = rentals(), opt = OPT();
    if (!rs.length) {
      $('v-dash').innerHTML = `<div class="card empty"><h2>ยังไม่มีแผนเช่าเครื่องจักร</h2>
        <p>เริ่มจากเพิ่มผู้ให้เช่า แล้วสร้างแผนเช่า หรือลองโหลดข้อมูลตัวอย่าง</p>
        <div class="btns" style="justify-content:center"><button class="b pri" data-act="newRental">+ แผนเช่าใหม่</button>
        <button class="b" data-act="demo">โหลดตัวอย่าง</button></div></div>`;
      return;
    }
    const pf = E.portfolio(rs, DB.settings, opt);
    const ops = E.opportunities(rs, DB.settings, opt);
    const conf = E.conflicts(rs, DB.settings, opt);
    const t = today();
    const active = pf.rows.filter(x => !x.r.actualOffHire);
    const upcoming = active.filter(x => x.c.forecastInfo.recOffHire && E.diffDays(t, x.c.forecastInfo.recOffHire) <= 14)
      .sort((a, b) => a.c.forecastInfo.recOffHire.localeCompare(b.c.forecastInfo.recOffHire));
    const util = pf.rows.filter(x => x.c.utilization != null);
    const avgUtil = util.length ? util.reduce((a, x) => a + x.c.utilization, 0) / util.length : null;

    $('v-dash').innerHTML = `
      <div class="kpis">
        <div class="kpi"><small>ต้นทุนตามแผน</small><b>${baht(pf.planned)}</b><em>${pf.rows.length} รายการเช่า</em></div>
        <div class="kpi"><small>ต้นทุนคาดการณ์สุดท้าย</small><b>${baht(pf.final)}</b><em>จ่ายแล้วถึงวันนี้ ${baht(pf.actual)}</em></div>
        <div class="kpi"><small>ประหยัดสุทธิ</small><b style="color:var(--${pf.net >= 0 ? 'green' : 'red'})">${baht(pf.net)}</b><em>${pf.pct}% ของแผน</em></div>
        <div class="kpi"><small>ค่าเช่าเครื่องว่าง</small><b>${baht(pf.idleCost)}</b><em>${pf.idleDays} วันว่าง/เสีย/สแตนด์บาย${avgUtil != null ? ' · ใช้งาน ' + Math.round(avgUtil * 100) + '%' : ''}</em></div>
      </div>
      ${conf.length ? `<div class="card"><h3>⚠️ จองซ้อน</h3>${conf.map(c => `<div class="warn">${esc(c.msg)}</div>`).join('')}</div>` : ''}
      <div class="grid g2w">
        <div class="card"><div class="row"><h3>คืนเครื่องภายใน 14 วัน</h3><span class="legend">${['green', 'blue', 'orange', 'red'].map(pill).join('')}</span></div>
          ${upcoming.length ? `<div class="list">${upcoming.map(x => upRow(x, t)).join('')}</div>` : '<p class="mute sm">ยังไม่มีเครื่องที่ต้องคืนใน 14 วัน</p>'}</div>
        <div class="card"><h3>โอกาสลดต้นทุน</h3>
          ${ops.list.filter(o => o.chosen).slice(0, 4).map(o => `<div class="list"><div><b>${esc(o.label)}</b><br><span class="sm mute">ประหยัด ~${baht(o.saving)}${o.estimated ? ' (ประมาณการ)' : ''}</span></div></div>`).join('') || '<p class="mute sm">ยังไม่พบโอกาสย้าย/แชร์เครื่อง</p>'}
          ${ops.total ? `<p class="sm"><b>รวม ~${baht(ops.total)}</b> <button class="b sm" data-tab-go="share">ดูทั้งหมด</button></p>` : ''}</div>
      </div>
      <div class="card"><h3>Planned vs Forecast Timeline</h3>${timeline(pf.rows, t)}</div>
      <div class="card">${calendar(pf.rows)}</div>
      <h2>เครื่องจักรทั้งหมด</h2>
      <div class="grid g2">${pf.rows.map(x => rentalCard(x)).join('')}</div>`;
  }
  function upRow(x, t) {
    const f = x.c.forecastInfo, d = E.diffDays(t, f.recOffHire);
    const late = f.noticeBy && f.noticeBy < t && !x.r.noticeSent;
    return `<div class="row" data-open="${x.r.id}" style="cursor:pointer"><div><b>${esc(rName(x.r))}</b><br>
      <span class="sm mute">คืน ${thDate(f.recOffHire)} (${d >= 0 ? 'อีก ' + d + ' วัน' : 'เลยมา ' + -d + ' วัน'})${f.noticeBy ? ' · แจ้งคืนภายใน ' + thDate(f.noticeBy) : ''}</span>
      ${late ? '<div class="warn">เลยกำหนดแจ้งคืนแล้ว</div>' : x.r.noticeSent ? '<div class="sm" style="color:var(--green)">แจ้งคืนแล้ว ' + thDate(x.r.noticeSent) + '</div>' : ''}</div>${pill(x.c.status)}</div>`;
  }
  function rentalCard(x) {
    const r = x.r, c = x.c, f = c.forecastInfo;
    return `<div class="card rcard st-${c.status}" data-open="${r.id}">
      <div class="row"><div><b>${esc(E.equipName(r))}</b>${num(r.units) > 1 ? ' ×' + num(r.units) : ''}<br><span class="sm mute">${esc(r.site || '-')} · ${esc(r.activity || '')}${supName(r.supplierId) ? ' · ' + esc(supName(r.supplierId)) : ''}</span></div>${pill(c.status)}</div>
      <div class="prog" style="margin:8px 0"><i style="width:${Math.round(f.progress * 100)}%"></i></div>
      <div class="facts">
        <div><small>แผนเสร็จ</small><b>${thDate(f.plan.finish)}</b></div>
        <div><small>คาดว่าเสร็จ</small><b>${thDate(f.finish)}</b>${f.delayDays ? ` <span class="sm" style="color:var(--${f.delayDays > 0 ? 'orange' : 'green'})">${f.delayDays > 0 ? '+' : ''}${f.delayDays}ว.</span>` : ''}</div>
        <div><small>แนะนำคืนเครื่อง</small><b>${r.actualOffHire ? 'คืนแล้ว ' + thDate(r.actualOffHire) : thDate(f.recOffHire)}</b></div>
        <div><small>ประหยัด/เกิน</small><b style="color:var(--${c.netSaving >= 0 ? 'green' : 'red'})">${baht(c.netSaving)}</b></div>
      </div>
      ${paceLine(f, c)}
      <div class="row" style="margin-top:6px"><span class="sm mute">${f.closed ? 'ปิดงานแล้ว ' + thDate(r.actualFinish) : ''}</span>
        <button class="b sm${f.closed ? '' : ' pri'}" data-act="closeJob" data-id="${r.id}">${f.closed ? 'แก้วันปิดงาน' : 'ปิดงาน'}</button></div></div>`;
  }
  function paceLine(f, c) {
    const d = f.delayDays;
    if (!f.finish || !f.plan.finish) return '';
    const word = f.closed || f.done ? '' : 'คาดว่า';
    if (d < 0) return `<div class="pace s-green">${word}เร็วกว่าแผน ${-d} วัน${c.netSaving > 0 ? ' · ประหยัด ' + baht(c.netSaving) : c.lumpNote ? ' · ราคาเหมายังไม่ลด' : ''}</div>`;
    if (d > 0) return `<div class="pace s-${c.status === 'red' ? 'red' : 'orange'}">${word}ช้ากว่าแผน ${d} วัน${c.netSaving < 0 ? ' · เกิน ' + baht(-c.netSaving) : ''}</div>`;
    return `<div class="pace s-blue">${word}ตามแผน</div>`;
  }
  function timeline(rows, t) {
    const rs = rows.filter(x => x.r.start && x.c.forecastInfo.plan.finish);
    if (!rs.length) return '<p class="mute sm">ยังไม่มีข้อมูล</p>';
    let lo = rs[0].r.start, hi = lo;
    for (const x of rs) { const f = x.c.forecastInfo; lo = E.minD(lo, x.r.start); hi = E.maxD(hi, E.maxD(f.plan.finish, f.billOffHire || f.finish)); }
    const span = Math.max(1, E.calDays(lo, hi));
    const pos = d => (E.diffDays(lo, d) / span) * 100, wid = (a, b) => (E.calDays(a, b) / span) * 100;
    const tp = t >= lo && t <= hi ? `<i class="today" style="left:${pos(t)}%"></i>` : '';
    return `<div class="sm mute row"><span>${thDate(lo)}</span><span>▬ แผน &nbsp; ▬ คาดการณ์/จริง &nbsp; <span style="color:var(--red)">│</span> วันนี้</span><span>${thDate(hi)}</span></div>
      <div class="tl">${rs.map(x => {
        const f = x.c.forecastInfo, end = x.r.actualOffHire || f.finish;
        return `<div class="tlrow" data-open="${x.r.id}" style="cursor:pointer"><div>${esc(rName(x.r))}</div><div class="tltrack">
          <i class="pl" style="left:${pos(x.r.start)}%;width:${wid(x.r.start, f.plan.finish)}%"></i>
          <i class="fc bar-${x.c.status}" style="left:${pos(x.r.start)}%;width:${wid(x.r.start, end)}%"></i>${tp}</div></div>`;
      }).join('')}</div>`;
  }
  function calendar(rows) {
    const [y, m] = calMonth.split('-').map(Number);
    const first = calMonth + '-01', startDow = E.dow(first);
    const daysIn = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const t = today(), hol = new Set(DB.settings.holidays || []);
    let cells = '';
    for (let i = 0; i < startDow; i++) cells += '<div></div>';
    for (let d = 1; d <= daysIn; d++) {
      const ds = calMonth + '-' + String(d).padStart(2, '0');
      const on = rows.filter(x => x.r.start <= ds && ds <= (x.r.actualOffHire || x.c.forecastInfo.billOffHire || x.c.forecastInfo.finish || x.r.start));
      const off = E.dow(ds) === 0 || hol.has(ds);
      cells += `<div class="d${ds === t ? ' t' : ''}${off ? ' off' : ''}" data-day="${ds}"><b>${d}</b>${on.length ? `<div class="n">${on.length} เครื่อง</div><div class="dots">${on.slice(0, 8).map(x => `<i class="bar-${x.c.status}"></i>`).join('')}</div>` : ''}</div>`;
    }
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return `<div class="row"><h3>Equipment Rental Calendar · ${label}</h3><div><button class="b sm" data-cal="-1">‹</button> <button class="b sm" data-cal="0">วันนี้</button> <button class="b sm" data-cal="1">›</button></div></div>
      <div class="cal">${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(h => `<div class="h">${h}</div>`).join('')}${cells}</div>
      <div id="calDay" class="sm" style="margin-top:8px"></div>`;
  }
  function showDay(ds) {
    const rows = E.portfolio(rentals(), DB.settings, OPT()).rows
      .filter(x => x.r.start <= ds && ds <= (x.r.actualOffHire || x.c.forecastInfo.billOffHire || x.c.forecastInfo.finish || x.r.start));
    $('calDay').innerHTML = `<b>${thDate(ds)}</b>: ` + (rows.length ? rows.map(x => `<a href="#" data-open="${x.r.id}">${esc(rName(x.r))}</a>`).join(' · ') : 'ไม่มีเครื่องในสัญญาเช่า');
  }

  /* ---------- Rentals ---------- */
  let rentFilter = '';
  function renderRent() {
    const opt = OPT();
    const rows = rentals().filter(r => !rentFilter || (r.site || '') === rentFilter).map(r => ({ r, c: E.costsOf(r, DB.settings, opt) }));
    const sites = [...new Set(live('rentals').map(r => r.site || ''))].filter(Boolean).sort();
    $('v-rent').innerHTML = `<div class="row"><h2>แผนเช่าเครื่องจักร</h2><div class="btns" style="margin:0"><button class="b" data-act="newPackage">+ Package</button><button class="b pri" data-act="newRental">+ แผนเช่าใหม่</button></div></div>
      ${sites.length > 1 ? `<form><select id="siteF"><option value="">ทุกไซต์</option>${sites.map(s => `<option ${s === rentFilter ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></form><br>` : ''}
      ${rows.length ? `<div class="grid g2">${rows.map(rentalCard).join('')}</div>` : '<div class="card empty">ยังไม่มีแผนเช่า</div>'}
      <button class="fab" data-act="newRental" aria-label="เพิ่มแผนเช่า">+</button>`;
  }

  function rentalForm(r) {
    const isNew = !r;
    r = r || { id: '', planMode: 'qty', billing: 'calendar', workDaysPerWeek: DB.settings.workDaysPerWeek, units: 1, hoursPerDay: 8, earlyReturn: 'yes', breakdownCharged: 'yes', standbyCharged: 'no', start: today(), equipType: 'Small Backhoe', prodAuto: true };
    const sups = live('suppliers').sort((a, b) => a.name.localeCompare(b.name));
    const sites = [...new Set(live('rentals').map(x => x.site).filter(Boolean))];
    const shown = r.priceMode === 'sell' && r.sell ? Object.assign({}, r, r.sell) : r;
    const v = k => esc(shown[k] ?? '');
    const sel = (k, opts) => opts.map(([val, txt]) => `<option value="${esc(val)}" ${String(r[k] ?? '') === String(val) ? 'selected' : ''}>${esc(txt)}</option>`).join('');
    const yn = k => sel(k, [['yes', 'ใช่'], ['no', 'ไม่']]);
    const num_ = (k, label, cls) => `<div${cls ? ' class="' + cls + '"' : ''}><label>${label}</label><input name="${k}" type="number" inputmode="decimal" step="any" value="${v(k)}"></div>`;
    openDlg(head(r.id ? 'แก้ไขแผนเช่า' : 'แผนเช่าใหม่') + `<form id="rForm" data-id="${esc(r.id)}" data-new="${isNew ? 1 : ''}">
      <div class="quick">
        <label>ไซต์งาน</label>${pickField('site', r.site, sites, { blankText: '— เลือกไซต์ —' })}
        <div class="two"><div><label>เครื่องจักร</label><select name="equipType">${sel('equipType', E.EQUIPMENT.map(x => [x, x]))}</select></div>
          <div><label>ผู้ให้เช่า</label><select name="supplierId"><option value="">— ไม่ระบุ —</option>${sel('supplierId', sups.map(s => [s.id, s.name]))}</select></div></div>
        <div class="cust"><label>ชื่อเครื่อง</label><input name="customEquip" value="${v('customEquip')}"></div>
        <div id="supHint" class="sm mute"></div>
        <div class="m-qty autobox">
          <div class="two"><div class="wt"><label>ประเภทงาน</label><select name="workType" data-cur="${v('workType')}"></select></div>
          <div class="vr"><label>เหล็กเสริม</label><select name="reinforced" data-cur="${v('reinforced')}"></select></div>
          <div class="mv"><label class="measL">ความหนา (ซม.)</label>${pickField('measureVal', r.measureVal, THICK, { type: 'number', suffix: ' ซม.' })}</div>
          <div><label>ปริมาณงาน</label><div class="qtyrow"><input name="qty" type="number" inputmode="decimal" step="any" value="${v('qty')}">${pickField('unit', r.unit, UNITS, { blankText: 'หน่วย' })}</div></div></div>
          <div class="prodrow"><label>Productivity / วัน <span class="sm mute">(ระบบเลือกให้ แก้ได้)</span></label><input name="prodPerDay" type="number" inputmode="decimal" step="any" value="${v('prodPerDay')}"></div>
          <input type="checkbox" name="prodAuto" ${r.prodAuto === true || (isNew && r.prodAuto !== false) ? 'checked' : ''} hidden>
          <input type="hidden" name="prodMin" value="${v('prodMin')}"><input type="hidden" name="prodMax" value="${v('prodMax')}"><input type="hidden" name="prodRateId" value="${v('prodRateId')}">
          <div id="autoHint" class="sm"></div>
        </div>
        <div class="m-days"><label>จำนวนวันใช้งาน</label><input name="usageDays" type="number" inputmode="numeric" value="${v('usageDays')}"></div>
        <div class="printer"><div class="two">${num_('pageRateBW', 'ค่าพิมพ์ขาวดำ / แผ่น')}${num_('pageRateColor', 'ค่าพิมพ์สี / แผ่น')}${num_('estBWPerMonth', 'ประมาณขาวดำ แผ่น/เดือน')}${num_('estColorPerMonth', 'ประมาณสี แผ่น/เดือน')}</div></div>
        <div class="m-dates"><label>วันเสร็จตามแผน</label><input name="plannedFinish" type="date" value="${v('plannedFinish')}"></div>
        <div class="two"><div><label>วันเริ่ม</label><input name="start" type="date" value="${v('start')}" required></div>
          <div class="b-day"><label>ค่าเช่า</label><div class="qtyrow"><input name="rate" type="number" inputmode="decimal" step="any" value="${v('rate')}"><select name="ratePer">${sel('ratePer', [['day', '/ วัน'], ['month', '/ เดือน']])}</select></div>
            <select name="priceMode" style="margin-top:6px">${sel('priceMode', [['cost', 'ราคาที่กรอก = ต้นทุนเช่า'], ['sell', 'ราคาที่กรอก = ราคาขาย (รวมกำไร)']])}</select></div>${num_('hourlyRate', 'ค่าเช่า / ชม.', 'b-hourly')}</div>
        <div id="priceHint" class="sm mute"></div>
        <div id="planHint" class="sm plansum"></div>
        <div id="defHint" class="sm mute"></div>
      </div>
      <details class="more"><summary>รายละเอียดเพิ่มเติม <span class="sm mute">(มีค่าเริ่มต้นให้แล้ว)</span></summary>
        <fieldset><legend>แผนงาน</legend>
          <div class="two"><div><label>ชื่องาน (ว่าง = ใช้ประเภทงาน)</label><input name="activity" value="${v('activity')}"></div>
          <div><label>วางแผนแบบ</label><select name="planMode">${sel('planMode', [['qty', 'จากปริมาณงาน'], ['days', 'กำหนดจำนวนวันเอง'], ['dates', 'กำหนดวันเสร็จ']])}</select></div>
          <div><label>วันทำงาน/สัปดาห์</label><select name="workDaysPerWeek">${sel('workDaysPerWeek', [[7, '7 วัน'], [6, '6 วัน (หยุดอาทิตย์)'], [5, '5 วัน (หยุด ส.–อา.)']])}</select></div>
          <div><label>ชั่วโมงทำงาน/วัน</label>${pickField('hoursPerDay', r.hoursPerDay, [8, 9, 10, 12], { blank: false, type: 'number', suffix: ' ชม.' })}</div>
          ${num_('units', 'จำนวนเครื่อง/ชุด')}<div><label>เลขเครื่อง/ทะเบียน</label><input name="unitTag" value="${v('unitTag')}"></div></div>
          <label>วันที่ทำงานไม่ได้ของไซต์นี้ (YYYY-MM-DD คั่นด้วย , )</label><input name="blockedDays" value="${esc((r.blockedDays || []).join(', '))}">
        </fieldset>
        <fieldset><legend>ค่าเช่าและสัญญา</legend>
          <label>รูปแบบคิดค่าเช่า</label><select name="billing">${sel('billing', Object.entries(E.BILLING))}</select>
          <div class="two">${num_('minHoursPerDay', 'ชั่วโมงขั้นต่ำ/วัน', 'b-hourly')}${num_('lumpSum', 'ราคาเหมา (ไม่รวมขนส่ง)', 'b-lump')}${num_('extRate', 'ค่าเช่า/วัน เมื่อเกินสัญญา', 'b-lump')}
          ${num_('mob', 'ค่าขนส่งขาไป')}${num_('demob', 'ค่าขนส่งขากลับ')}${num_('minDays', 'เช่าขั้นต่ำ (วัน)')}${num_('noticeDays', 'แจ้งคืนล่วงหน้า (วัน)')}
          <div><label>คืนก่อนกำหนดได้ไหม</label><select name="earlyReturn">${yn('earlyReturn')}</select></div>${num_('earlyReturnFee', 'ค่าคืนก่อนกำหนด')}
          <div class="b-day"><label>วันเครื่องเสียคิดค่าเช่าไหม</label><select name="breakdownCharged">${yn('breakdownCharged')}</select></div>
          <div class="b-usage"><label>วันสแตนด์บายคิดค่าเช่าไหม</label><select name="standbyCharged">${yn('standbyCharged')}</select></div>
          ${num_('budget', 'งบประมาณ (ว่าง = ตามแผน)')}</div>
        </fieldset>
        <label>หมายเหตุ</label><textarea name="note">${v('note')}</textarea>
      </details>
      ${r.id ? `<details class="more" ${r.actualFinish || r.actualOffHire || r.noticeSent || r.confirmedTotal !== undefined && r.confirmedTotal !== '' ? 'open' : ''}><summary>สถานะจริงและยอดยืนยันจาก Supplier</summary>
        <div class="two"><div><label>วันปิดงาน (งานเสร็จจริง)</label><input name="actualFinish" type="date" value="${v('actualFinish')}"></div><div><label>วันที่แจ้งคืนเครื่อง</label><input name="noticeSent" type="date" value="${v('noticeSent')}"></div>
        <div><label>วันที่คืนเครื่องจริง</label><input name="actualOffHire" type="date" value="${v('actualOffHire')}"></div>
        ${num_('meterBW', 'มิเตอร์ขาวดำที่ใช้ไป (แผ่น)', 'printer')}${num_('meterColor', 'มิเตอร์สีที่ใช้ไป (แผ่น)', 'printer')}
        ${num_('lumpConfirmed', 'ราคาเหมาใหม่ที่ Supplier ยืนยัน', 'b-lump')}${num_('confirmedTotal', 'ยอดสุดท้ายที่ Supplier ยืนยัน')}</div>
        <label style="color:var(--ink)"><input type="checkbox" name="workDone" ${r.workDone ? 'checked' : ''} style="width:auto;min-height:0"> งานเสร็จแล้ว (แม้ปริมาณไม่ครบ)</label></details>` : ''}
      <div class="btns"><button class="b pri" type="submit">บันทึก</button><button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
    if (isNew) prefill($('rForm'));
    applyFormMode();
  }
  /** New plan: copy contract terms from the latest plan of the same equipment (same supplier first) and the supplier's latest price */
  function prefill(f) {
    if (!f || !f.dataset.new) return;
    const el = f.elements;
    const eq = el.equipType.value === 'Custom Equipment' ? el.customEquip.value : el.equipType.value;
    const sup = el.supplierId.value;
    const same = live('rentals').filter(x => E.equipName(x) === eq).sort((a, b) => (b.created || b.u || 0) - (a.created || a.u || 0));
    const last = same.find(x => sup && x.supplierId === sup) || same[0];
    const keys = ['pageRateBW', 'pageRateColor', 'estBWPerMonth', 'estColorPerMonth', 'ratePer', 'mob', 'demob', 'minDays', 'noticeDays', 'billing', 'earlyReturn', 'earlyReturnFee', 'breakdownCharged', 'standbyCharged', 'workDaysPerWeek', 'hourlyRate', 'minHoursPerDay', 'extRate'];
    const notes = [];
    for (const k of keys) {
      const inp = el[k]; if (!inp || inp.dataset.touched) continue;
      if (last && last[k] !== undefined && last[k] !== '') inp.value = last[k];
    }
    if (!el.rate.dataset.touched) {
      const s = DB.suppliers[sup];
      const hist = s && !s.del ? (s.prices || []).filter(p => p.equip === eq && ['วัน', 'เดือน'].includes(p.per || 'วัน')).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
      if (hist.length) { el.rate.value = hist[0].rate; if (!el.ratePer.dataset.touched) el.ratePer.value = (hist[0].per === 'เดือน' ? 'month' : 'day'); notes.push('ค่าเช่าจากราคาล่าสุดของผู้ให้เช่า'); }
      else if (last && last.rate) { el.rate.value = last.rate; notes.push('ค่าเช่าจากแผนล่าสุด'); }
    }
    if (!last && /Printer/.test(eq)) {
      if (!el.ratePer.dataset.touched) el.ratePer.value = 'month';
      notes.push('เครื่องพิมพ์: ค่าเช่ารายเดือน + ค่าพิมพ์ต่อแผ่น ใส่สัญญาขั้นต่ำและค่ายกเลิกก่อนกำหนดในรายละเอียดเพิ่มเติม');
    }
    if (!last && /^Container/.test(eq)) {
      if (!el.ratePer.dataset.touched) el.ratePer.value = 'month';
      if (!el.minDays.dataset.touched && !el.minDays.value) el.minDays.value = 30;
      notes.push('ตู้คอนเทนเนอร์: ตั้งค่าเช่าเป็นรายเดือน ขั้นต่ำ 30 วัน');
    }
    if (last) notes.push('ค่าขนส่ง ' + baht(num(el.mob.value)) + '/' + baht(num(el.demob.value)) + (num(el.minDays.value) ? ' · ขั้นต่ำ ' + num(el.minDays.value) + ' วัน' : '') + ' จากแผนล่าสุดของเครื่องนี้');
    // equipment without reference rates → plan by days
    if (!el.planMode.dataset.touched) el.planMode.value = E.ratesFor(RATES(), eq).length ? 'qty' : 'days';
    f.dataset.defnote = notes.join(' · ');
  }
  function applyFormMode() {
    const f = $('rForm'); if (!f) return;
    const mode = f.elements.planMode.value, bill = f.elements.billing.value;
    f.querySelectorAll('.m-qty').forEach(e => e.classList.toggle('hide', mode !== 'qty'));
    f.querySelectorAll('.m-days').forEach(e => e.classList.toggle('hide', mode !== 'days'));
    f.querySelectorAll('.m-dates').forEach(e => e.classList.toggle('hide', mode !== 'dates'));
    f.querySelectorAll('.b-day').forEach(e => e.classList.toggle('hide', !(bill === 'calendar' || bill === 'usage' || bill === 'lump')));
    f.querySelectorAll('.b-hourly').forEach(e => e.classList.toggle('hide', bill !== 'hourly'));
    f.querySelectorAll('.b-lump').forEach(e => e.classList.toggle('hide', bill !== 'lump'));
    f.querySelectorAll('.b-usage').forEach(e => e.classList.toggle('hide', bill !== 'usage'));
    f.querySelector('.cust').classList.toggle('hide', f.elements.equipType.value !== 'Custom Equipment');
    const isPrinter = /printer|copier|ricoh|ปริ้น|พิมพ์/i.test(f.elements.equipType.value === 'Custom Equipment' ? f.elements.customEquip.value : f.elements.equipType.value);
    f.querySelectorAll('.printer').forEach(e => e.classList.toggle('hide', !isPrinter));
    autoProd(f);
    const s = DB.suppliers[f.elements.supplierId.value];
    let hint = '';
    if (s && !s.del) {
      const eq = f.elements.equipType.value === 'Custom Equipment' ? f.elements.customEquip.value : f.elements.equipType.value;
      const hist = (s.prices || []).filter(p => !eq || p.equip === eq).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      hint = `${s.phone ? '📞 <a href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a> · ' : ''}${hist.length ? 'ราคาล่าสุด ' + baht(hist[0].rate) + '/' + esc(hist[0].per || 'วัน') + ' (' + thDate(hist[0].date) + ')' : 'ยังไม่มีประวัติราคาเครื่องนี้'}`;
    }
    $('supHint').innerHTML = hint;
    { const el = f.elements, rv = num(el.rate.value), fx = FACTOR();
      $('priceHint').innerHTML = !rv ? '' : el.priceMode.value === 'sell'
        ? `ต้นทุน = ${baht(rv)} × ${fx} = ${baht(E.sellToCost(rv, fx))} → ใช้ <b>${baht(E.costFromSell(rv, fx, ROUND(), TIERS()))}</b> (${ROUND_TXT[ROUND()]}) · ค่าขนส่งในรายละเอียดเพิ่มเติมคิดแบบเดียวกัน`
        : `ราคาขายลูกค้า ≈ ${baht(rv)} ÷ ${fx} ปัดขึ้นหลักร้อย = <b>${baht(E.costToSell(rv, fx))}</b>`; }
    $('defHint').innerHTML = (f.dataset.defnote ? esc(f.dataset.defnote) + ' · ' : '') + 'ค่าอื่น ๆ แก้ได้ใน "รายละเอียดเพิ่มเติม"';
    const r = formRental(f);
    const p = E.planOf(r, DB.settings);
    const rg = E.planRange(r, DB.settings);
    $('planHint').innerHTML = p.finish ? `แผน ${p.days} วันทำงาน · เสร็จ ${thDate(p.finish)} · ต้นทุนตามแผน ${baht(E.costsOf(r, DB.settings).planned.total)}` +
      (rg ? `<br><span class="mute">ช่วงประเมิน: เร็วสุด ${rg.fast.days} วัน (${baht(rg.fast.cost)}) – ช้าสุด ${rg.slow.days} วัน (${baht(rg.slow.cost)})</span>` : '') : '';
  }
  function autoProd(f) {
    const el = f.elements, box = f.querySelector('.autobox');
    const eq = el.equipType.value === 'Custom Equipment' ? el.customEquip.value : el.equipType.value;
    const rows = E.ratesFor(RATES(), eq);
    box.classList.toggle('none', !rows.length);
    const works = [...new Set(rows.map(x => x.work))];
    const ws = el.workType, cur = ws.value || ws.dataset.cur || '';
    const wsHtml = works.map(w => `<option value="${esc(w)}" ${w === cur ? 'selected' : ''}>${esc(w)}</option>`).join('');
    if (ws.dataset.opts !== wsHtml) { ws.innerHTML = wsHtml || '<option value="">ไม่มีข้อมูลอ้างอิงของเครื่องนี้</option>'; ws.dataset.opts = wsHtml; }
    const wrows = rows.filter(x => x.work === ws.value);
    const variants = [...new Set(wrows.map(x => x.variant).filter(Boolean))];
    const vs = el.reinforced, vcur = vs.value || vs.dataset.cur || '';
    const vsHtml = '<option value="">ไม่ระบุ</option>' + variants.map(x => `<option ${x === vcur ? 'selected' : ''}>${esc(x)}</option>`).join('');
    if (vs.dataset.opts !== vsHtml) { vs.innerHTML = vsHtml; vs.dataset.opts = vsHtml; }
    f.querySelector('.vr').classList.toggle('hide', !variants.length);
    const meas = (wrows.find(x => x.measure) || {}).measure || '';
    f.querySelector('.mv').classList.toggle('hide', !meas);
    f.querySelector('.measL').textContent = meas === 'depth' ? 'ความลึก (ซม.)' : 'ความหนา (ซม.)';
    const hintEl = $('autoHint');
    f.querySelector('.wt').classList.toggle('hide', !rows.length);
    if (!rows.length) { el.prodMin.value = ''; el.prodMax.value = ''; el.prodRateId.value = ''; hintEl.innerHTML = '<span class="mute">ยังไม่มีค่าอ้างอิงของเครื่องนี้ ใส่ Productivity เอง หรือเลือก "กำหนดจำนวนวันเอง" ในรายละเอียดเพิ่มเติม · เพิ่มค่าอ้างอิงได้ที่ ⚙️ ตั้งค่า</span>'; return; }
    const res = E.lookupRate(RATES(), { equip: eq, work: ws.value, variant: vs.value, value: meas ? el.measureVal.value : '', hoursPerDay: el.hoursPerDay.value, units: el.units.value });
    if (!res) { hintEl.innerHTML = ''; return; }
    if (meas && el.measureVal.value === '') { hintEl.innerHTML = '<span class="mute">ใส่' + (meas === 'depth' ? 'ความลึก' : 'ความหนา') + 'เพื่อให้ระบบเลือกอัตราให้</span>'; return; }
    el.prodMin.value = res.min; el.prodMax.value = res.max; el.prodRateId.value = res.row.id;
    if (el.prodAuto.checked) {
      el.prodPerDay.value = res.typ;
      const u = f.querySelector('[data-pick="unit"]');
      if (res.unit && el.unit.value !== res.unit) { el.unit.value = res.unit; if ([...u.options].some(o => o.value === res.unit)) { u.value = res.unit; el.unit.classList.add('hide'); } }
    }
    const url = /^https:\/\//.test(res.row.url || '') ? res.row.url : '';
    hintEl.innerHTML = `<div class="${res.outOfRange ? 'warn' : 'ok'}">แนะนำ <b>${res.typ} ${esc(res.unit)}/วัน</b> (ช่วง ${res.min}–${res.max})${res.factor !== 1 ? ' · ปรับตามชั่วโมง/จำนวนเครื่อง ×' + Math.round(res.factor * 100) / 100 : ''}${res.outOfRange ? '<br>ค่าที่กรอกอยู่นอกช่วงของตาราง ใช้ช่วงที่ใกล้ที่สุด (' + esc(res.row.from) + '–' + esc(res.row.to) + ' ซม.)' : ''}${el.prodAuto.checked ? '' : '<br>กำลังใช้ค่าที่กรอกเอง'}</div>
      <div class="mute">แหล่งอ้างอิง: ${esc(res.row.source || '-')}${url ? ' · <a href="' + esc(url) + '" target="_blank" rel="noopener">เปิดแหล่ง</a>' : ''}</div>`;
  }
  function formRental(f) {
    const fd = new FormData(f), r = {};
    for (const [k, v] of fd.entries()) r[k] = typeof v === 'string' ? v.trim() : v;
    const numF = ['pageRateBW', 'pageRateColor', 'estBWPerMonth', 'estColorPerMonth', 'meterBW', 'meterColor', 'prodMin', 'prodMax', 'measureVal', 'units', 'qty', 'prodPerDay', 'usageDays', 'workDaysPerWeek', 'hoursPerDay', 'rate', 'hourlyRate', 'minHoursPerDay', 'lumpSum', 'extRate', 'minDays', 'mob', 'demob', 'noticeDays', 'earlyReturnFee', 'budget', 'lumpConfirmed', 'confirmedTotal'];
    for (const k of numF) r[k] = r[k] === '' || r[k] == null ? '' : +r[k];
    r.blockedDays = String(r.blockedDays || '').split(/[,\s]+/).filter(E.isDate);
    r.workDone = f.elements.workDone ? !!f.elements.workDone.checked : !!(DB.rentals[f.dataset.id] || {}).workDone;
    r.prodAuto = !!f.elements.prodAuto.checked;
    if (r.priceMode === 'sell') {
      r.sell = {};
      for (const k of E.MONEY_FIELDS) if (r[k] !== '' && r[k] != null) { r.sell[k] = r[k]; r[k] = E.costFromSell(r[k], FACTOR(), ROUND(), TIERS()); }
    } else { r.priceMode = 'cost'; r.sell = null; }
    for (const k of ['plannedFinish', 'noticeSent', 'actualOffHire', 'actualFinish']) if (!E.isDate(r[k])) r[k] = '';
    return r;
  }
  function submitRental(f) {
    const r = formRental(f);
    if (!r.site) { toast('เลือกหรือพิมพ์ชื่อไซต์'); return; }
    if (!E.isDate(r.start)) { toast('ใส่วันเริ่ม'); return; }
    const old = DB.rentals[f.dataset.id];
    r.id = f.dataset.id || uid();
    if (!f.elements.noticeSent && old) for (const k of ['noticeSent', 'actualOffHire', 'actualFinish', 'lumpConfirmed', 'confirmedTotal', 'meterBW', 'meterColor']) r[k] = old[k] ?? '';
    if (!r.activity) r.activity = r.planMode === 'qty' && r.workType ? r.workType + (r.measureVal !== '' ? ' ' + r.measureVal + ' ซม.' : '') : E.equipName(r);
    if (old) r.created = old.created; else r.created = Date.now();
    const p = E.planOf(r, DB.settings);
    if (!p.finish) { toast('ข้อมูลแผนยังไม่พอ: ใส่ปริมาณ+อัตรา หรือจำนวนวัน หรือวันเสร็จ'); return; }
    save('rentals', r);
    closeDlg(); toast('บันทึกแผนเช่าแล้ว'); render();
  }

  function rentalDetail(id) {
    const r = rentals().find(x => x.id === id); if (!r) return;
    const c = E.costsOf(r, DB.settings, OPT()), f = c.forecastInfo, p = f.plan;
    const sup = DB.suppliers[r.supplierId];
    const conf = c.confirmed != null;
    const rows = [
      ['Planned Rental Cost (ตามแผน)', c.planned.total, `เช่า ${baht(c.planned.rental)} + ขนส่ง ${baht(c.planned.transport)}`],
      ['Actual Rental Cost (ถึงวันนี้)', c.actual.total, r.actualOffHire ? 'คืนเครื่องแล้ว' : 'ยังไม่รวมขั้นต่ำและขากลับ'],
      ['Forecast Final Cost (ประมาณการ)', c.forecast.total, (c.forecast.detail.billedDays ? c.forecast.detail.billedDays + ' วัน' : c.forecast.detail.billedHours ? c.forecast.detail.billedHours + ' ชม.' : 'ราคาเหมา') + (c.forecast.detail.minApplied ? ' · ใช้ขั้นต่ำ' : '') + (c.forecast.detail.lockedByContract ? ' · สัญญาไม่ให้คืนก่อน' : '') + (c.forecast.detail.earlyFee ? ' · ค่าคืนก่อน ' + baht(c.forecast.detail.earlyFee) : '')],
      ['ยืนยันจาก Supplier', conf ? c.confirmed : null, conf ? 'ใช้ยอดนี้คำนวณเงินประหยัด' : 'ยังไม่มี'],
      ['Idle Cost', c.idleCost, c.idleDays + ' วันไม่ได้ทำงาน'],
      ['Early Return Saving', c.earlySaving, ''],
      ['Extension Cost', c.extensionCost, ''],
      ['Transport Cost', c.forecast.transport, c.transportNotes.join(', ')],
      ...(c.forecast.pages && c.forecast.pages.amount ? [['ค่าพิมพ์ต่อแผ่น', c.forecast.pages.amount, `ขาวดำ ${c.forecast.pages.bwPages} · สี ${c.forecast.pages.colorPages} แผ่น` + (c.forecast.pages.fromMeter ? ' (จากมิเตอร์)' : ' (ประมาณการ)')]] : []),
      ['Net Cost Saving', c.netSaving, conf ? 'ยืนยันแล้ว' : 'ประมาณการ'],
      ['ราคาขายลูกค้าตามแผน (÷' + FACTOR() + ')', E.costToSell(c.planned.total, FACTOR()), r.priceMode === 'sell' ? 'กรอกเป็นราคาขาย ระบบคูณ ' + FACTOR() + ' เป็นต้นทุน' : 'ปัดขึ้นหลักร้อย'],
    ];
    const logs = E.sortedLogs(r).reverse();
    openDlg(head(esc(E.equipName(r))) + `
      <div class="row"><span class="mute">${esc(r.site || '')} · ${esc(r.activity || '')}${r.unitTag ? ' · ' + esc(r.unitTag) : ''}${r.packageName ? ' · 📦 ' + esc(r.packageName) : ''}</span>${pill(c.status)}</div>
      ${sup && !sup.del ? `<p class="sm">ผู้ให้เช่า: <b>${esc(sup.name)}</b>${sup.phone ? ' · <a href="tel:' + esc(sup.phone) + '">' + esc(sup.phone) + '</a>' : ''}</p>` : ''}
      <div class="prog"><i style="width:${Math.round(f.progress * 100)}%"></i></div>
      <div class="facts">
        <div><small>แผน</small><b>${p.days} วันทำงาน</b></div>
        <div><small>แผนเสร็จ</small><b>${thDate(p.finish)}</b></div>
        <div><small>คาดว่าเสร็จ</small><b>${thDate(f.finish)}</b></div>
        <div><small>คลาด</small><b>${f.delayDays > 0 ? 'ช้า ' + f.delayDays : f.delayDays < 0 ? 'เร็ว ' + -f.delayDays : '0'} วัน</b></div>
        <div><small>ทำได้แล้ว</small><b>${p.mode === 'qty' ? f.stats.completed + ' / ' + num(r.qty) + ' ' + esc(r.unit || '') : f.stats.working + ' / ' + p.days + ' วัน'}</b></div>
        <div><small>Productivity จริง / แผน</small><b>${p.mode === 'qty' ? (Math.round(f.actualProd * 100) / 100) + ' / ' + num(r.prodPerDay) : '—'}</b></div>
        <div><small>Recommended Off-hire</small><b>${r.actualOffHire ? 'คืนแล้ว ' + thDate(r.actualOffHire) : thDate(f.recOffHire)}</b></div>
        <div><small>แจ้งคืนภายใน</small><b>${r.noticeSent ? 'แจ้งแล้ว ' + thDate(r.noticeSent) : thDate(f.noticeBy)}</b></div>
      </div>
      ${paceLine(f, c)}
      ${rangeBlock(r)}
      ${f.warnings.map(w => `<div class="warn">${esc(w)}</div>`).join('')}
      ${c.lumpNote ? `<div class="warn">${esc(c.lumpNote)}</div>` : ''}
      <table><tr><th>รายการ</th><th class="r">บาท</th></tr>
      ${rows.map(([k, val, n]) => `<tr><td>${k}${n ? `<br><span class="sm mute">${esc(n)}</span>` : ''}</td><td class="r nowrap">${val == null ? '—' : baht(val)}</td></tr>`).join('')}
      <tr><td><b>Saving Percentage</b></td><td class="r"><b style="color:var(--${c.netSaving >= 0 ? 'green' : 'red'})">${c.savingPct}%</b></td></tr></table>
      <div class="btns"><button class="b pri" data-act="logFor" data-id="${r.id}">+ บันทึกงานรายวัน</button>
        <button class="b" data-act="closeJob" data-id="${r.id}">${f.closed ? 'แก้วันปิดงาน' : 'ปิดงาน'}</button>
        <button class="b" data-act="editRental" data-id="${r.id}">แก้ไข</button>
        ${!r.noticeSent && !r.actualOffHire ? `<button class="b" data-act="noticeToday" data-id="${r.id}">แจ้งคืนวันนี้</button>` : ''}
        ${r.supplierId && (num(r.rate) || num(r.hourlyRate)) ? `<button class="b" data-act="priceHist" data-id="${r.id}">เก็บราคาลงประวัติ</button>` : ''}
        <button class="b dan" data-act="delRental" data-id="${r.id}">ลบ</button></div>
      <h3 style="margin-top:14px">บันทึกรายวัน (${logs.length})</h3>
      ${logs.length ? `<table><tr><th>วันที่</th><th>สถานะ</th><th class="r">งาน</th><th class="r">ชม.</th><th></th></tr>${logs.map(l => `<tr><td class="nowrap">${thDate(l.date)}</td><td>${STATUS_TH[l.status] || esc(l.status)}${l.reason ? '<br><span class="sm mute">' + esc(l.reason) + '</span>' : ''}${l.note ? '<br><span class="sm mute">' + esc(l.note) + '</span>' : ''}${l.equip ? '<br><span class="sm mute">เครื่อง: ' + esc(l.equip) + '</span>' : ''}</td><td class="r">${num(l.qty) || '—'}</td><td class="r">${num(l.hours) || '—'}</td><td><button class="b sm" data-act="editLog" data-id="${l.id}">แก้</button></td></tr>`).join('')}</table>` : '<p class="mute sm">ยังไม่มีบันทึก</p>'}`);
  }

  function rangeBlock(r) {
    const rg = E.planRange(r, DB.settings); if (!rg) return '';
    const row = RATES().find(x => x.id === r.prodRateId);
    const url = row && /^https:\/\//.test(row.url || '') ? row.url : '';
    return `<div class="card" style="margin:8px 0;padding:8px 10px"><b class="sm">ช่วงประเมินจาก Productivity อ้างอิง ${num(r.prodMin)}–${num(r.prodMax)} ${esc(r.unit || '')}/วัน</b>
      <div class="sm">เร็วสุด ${rg.fast.days} วัน เสร็จ ${thDate(rg.fast.finish)} · ${baht(rg.fast.cost)}<br>ช้าสุด ${rg.slow.days} วัน เสร็จ ${thDate(rg.slow.finish)} · ${baht(rg.slow.cost)}</div>
      ${row ? `<div class="sm mute">${esc(row.work)}${row.variant ? ' · ' + esc(row.variant) : ''}${r.measureVal !== '' && r.measureVal != null && row.measure ? ' · ' + esc(r.measureVal) + ' ซม.' : ''} · แหล่ง: ${esc(row.source)}${url ? ' · <a href="' + esc(url) + '" target="_blank" rel="noopener">เปิดแหล่ง</a>' : ''}</div>` : ''}</div>`;
  }

  function closeJobForm(id) {
    const r = DB.rentals[id]; if (!r) return;
    const p = E.planOf(r, DB.settings);
    const fin = r.actualFinish || today();
    openDlg(head('ปิดงาน · ' + esc(E.equipName(r))) + `<form id="cjForm" data-id="${esc(id)}">
      <p class="sm mute">${esc(r.site || '')} · ${esc(r.activity || '')} · แผนเสร็จ ${thDate(p.finish)}</p>
      <div class="two"><div><label>วันปิดงาน (งานเสร็จจริง)</label><input name="actualFinish" type="date" value="${esc(fin)}" required></div>
      <div><label>วันคืนเครื่อง (ว่าง = วันเดียวกับปิดงาน)</label><input name="actualOffHire" type="date" value="${esc(r.actualOffHire && r.actualOffHire !== r.actualFinish ? r.actualOffHire : '')}"></div></div>
      ${num(r.pageRateBW) || num(r.pageRateColor) ? `<div class="two"><div><label>มิเตอร์ขาวดำที่ใช้ไป (แผ่น)</label><input name="meterBW" type="number" inputmode="numeric" value="${esc(r.meterBW ?? '')}"></div><div><label>มิเตอร์สีที่ใช้ไป (แผ่น)</label><input name="meterColor" type="number" inputmode="numeric" value="${esc(r.meterColor ?? '')}"></div></div>` : ''}
      <div id="cjHint" class="sm" style="margin-top:8px"></div>
      <div class="btns"><button class="b pri" type="submit">บันทึกปิดงาน</button>${r.actualFinish ? '<button class="b dan" type="button" data-act="reopenJob" data-id="' + esc(id) + '">ยกเลิกการปิดงาน</button>' : ''}<button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
    closeJobHint();
  }
  function closeJobPreview(f) {
    const fd = Object.fromEntries(new FormData(f).entries());
    const base = rentals().find(x => x.id === f.dataset.id);
    return Object.assign({}, base, { actualFinish: E.isDate(fd.actualFinish) ? fd.actualFinish : '', actualOffHire: E.isDate(fd.actualOffHire) ? fd.actualOffHire : (E.isDate(fd.actualFinish) ? fd.actualFinish : ''), workDone: true },
      'meterBW' in fd ? { meterBW: fd.meterBW === '' ? '' : +fd.meterBW, meterColor: fd.meterColor === '' ? '' : +fd.meterColor } : {});
  }
  function closeJobHint() {
    const f = $('cjForm'); if (!f) return;
    const r = closeJobPreview(f);
    if (!r.actualFinish) { $('cjHint').innerHTML = ''; return; }
    const c = E.costsOf(r, DB.settings, OPT());
    $('cjHint').innerHTML = paceLine(c.forecastInfo, c) + `<div class="sm" style="margin-top:6px">ต้นทุนจริง ${baht(c.forecast.total)} จากแผน ${baht(c.planned.total)}${c.forecast.detail.minApplied ? ' · ใช้ค่าเช่าขั้นต่ำ' : ''}${c.forecast.detail.lockedByContract ? ' · สัญญาไม่ให้คืนก่อน จึงไม่ประหยัด' : ''}</div>`;
  }

  function packageForm(pkgId) {
    const pkgs = PACKAGES(); if (!pkgs.length) { toast('ยังไม่มี Package'); return; }
    const pkg = pkgs.find(x => x.id === pkgId) || pkgs[0];
    const sites = [...new Set(live('rentals').map(x => x.site).filter(Boolean))];
    const sups = live('suppliers').sort((a, b) => a.name.localeCompare(b.name));
    openDlg(head('สร้างจาก Package') + `<form id="pkForm" data-id="${esc(pkg.id)}">
      <label>Package</label><select name="pkg">${pkgs.map(x => `<option value="${esc(x.id)}" ${x.id === pkg.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      ${pkg.note ? `<p class="sm mute">${esc(pkg.note)}</p>` : ''}
      <label>ไซต์งาน</label>${pickField('site', '', sites, { blankText: '— เลือกไซต์ —' })}
      <div class="two"><div><label>วันเริ่ม</label><input name="start" type="date" value="${today()}"></div>
      <div><label>จำนวนวัน (ว่าง = ตาม Package)</label><input name="days" type="number" inputmode="numeric"></div>
      <div><label>ผู้ให้เช่า</label><select name="supplierId"><option value="">— ไม่ระบุ —</option>${sups.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select></div>
      <div><label>ราคาที่กรอก</label><select name="priceMode"><option value="sell" ${pkg.priceMode === 'sell' ? 'selected' : ''}>ราคาขาย (รวมกำไร)</option><option value="cost" ${pkg.priceMode !== 'sell' ? 'selected' : ''}>ต้นทุนเช่า</option></select></div></div>
      <table style="margin-top:8px"><tr><th>รายการ</th><th class="r">จำนวน</th><th class="r">ราคา</th></tr>
      ${(pkg.lines || []).map((l, i) => `<tr><td>${l.kind === 'transport' ? '🚚 ' + esc(l.label) + `<br><span class="sm mute">${num(l.trips) || 2} เที่ยว · ติดกับรายการที่ ${num(l.attachTo) + 1}</span>` : `<select name="equip${i}" style="min-height:36px">${E.EQUIPMENT.map(e => `<option ${e === l.equip ? 'selected' : ''}>${esc(e)}</option>`).join('')}</select><br><span class="sm mute">${esc(l.label || '')}</span>`}</td>
        <td class="r"><input name="qty${i}" type="number" inputmode="decimal" step="any" value="${esc(l.qty)}" style="width:64px;min-height:36px"> ${esc(l.unit || '')}</td>
        <td class="r"><input name="price${i}" type="number" inputmode="decimal" step="any" value="${esc(l.price)}" style="width:96px;min-height:36px"></td></tr>`).join('')}</table>
      <div id="pkHint" class="sm plansum"></div>
      <p class="sm mute">×${FACTOR()} หมายถึงกำไร ${Math.round((1 - FACTOR()) * 100)}% ของราคาขาย (ถ้าบวกกำไร 30% จากต้นทุน ต้องใช้ ÷1.30 ≈ ×0.77) แก้ตัวคูณได้ที่ ⚙️ ตั้งค่า</p>
      <div class="btns"><button class="b pri" type="submit">สร้างแผนทั้ง Package</button><button class="b" type="button" data-act="savePackage">บันทึกเป็น Package ใหม่</button><button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
    packageHint();
  }
  function packageFromForm(f) {
    const fd = Object.fromEntries(new FormData(f).entries());
    const base = PACKAGES().find(x => x.id === f.dataset.id);
    const pkg = JSON.parse(JSON.stringify(base));
    pkg.priceMode = fd.priceMode;
    pkg.lines.forEach((l, i) => { if (fd['equip' + i]) l.equip = fd['equip' + i]; if (fd['qty' + i] !== undefined) l.qty = +fd['qty' + i] || 0; if (fd['price' + i] !== undefined) l.price = +fd['price' + i] || 0; });
    return { pkg, opts: { site: (fd.site || '').trim(), start: fd.start, days: fd.days === '' ? '' : +fd.days, supplierId: fd.supplierId, priceMode: fd.priceMode, factor: FACTOR(), round: ROUND(), tiers: TIERS(), workDaysPerWeek: DB.settings.workDaysPerWeek } };
  }
  function packageHint() {
    const f = $('pkForm'); if (!f) return;
    const { pkg, opts } = packageFromForm(f);
    const plans = E.buildPackage(pkg, opts);
    let cost = 0, sell = 0;
    const rows = plans.map(r => { const c = E.costsOf(r, DB.settings).planned.total; cost += c; return `${esc(E.equipName(r))}: ${baht(c)}`; });
    sell = opts.priceMode === 'sell' ? pkg.lines.reduce((a, l) => a + num(l.price) * (l.kind === 'transport' ? (num(l.qty) || 1) : (num(opts.days) || num(l.qty) || 1)), 0) : E.costToSell(cost, FACTOR());
    $('pkHint').innerHTML = `ต้นทุนเช่า: ${rows.join(' · ')}<br><b>รวมต้นทุน ${baht(cost)}</b> · ราคาขาย ${baht(sell)}${opts.priceMode === 'sell' ? ' (ต้นทุน = ราคาขาย × ' + FACTOR() + ' แล้ว' + ROUND_TXT[ROUND()].replace(/ \(.*\)/, '') + ')' : ' (÷' + FACTOR() + ' ปัดขึ้นหลักร้อย)'}`;
  }

  /* ---------- Daily log ---------- */
  function logForm(l, rentalId) {
    const rs = rentals().filter(r => !r.actualOffHire || (l && l.rentalId === r.id));
    l = l || { id: '', rentalId: rentalId || (rs[0] && rs[0].id) || '', date: today(), status: 'Working', hours: '' };
    if (!l.id && l.rentalId) { const r = DB.rentals[l.rentalId]; if (r && !l.hours) l.hours = num(r.hoursPerDay) || 8; }
    if (!rs.length) { toast('สร้างแผนเช่าก่อน'); return; }
    openDlg(head(l.id ? 'แก้ไขบันทึก' : 'บันทึกงานรายวัน') + `<form id="lForm" data-id="${esc(l.id)}">
      <label>เครื่องจักร / งาน</label><select name="rentalId">${rs.map(r => `<option value="${r.id}" ${r.id === l.rentalId ? 'selected' : ''}>${esc(rName(r) + ' · ' + (r.activity || ''))}</option>`).join('')}</select>
      <div class="two"><div><label>วันที่</label><input name="date" type="date" value="${esc(l.date)}" required></div>
      <div><label>สถานะ</label><select name="status">${E.STATUSES.map(s => `<option value="${s}" ${s === l.status ? 'selected' : ''}>${s} · ${STATUS_TH[s]}</option>`).join('')}</select></div>
      <div><label>ปริมาณงานที่ทำได้</label><input name="qty" type="number" inputmode="decimal" step="any" value="${esc(l.qty ?? '')}"></div>
      <div><label>ชั่วโมงทำงาน</label><input name="hours" type="number" inputmode="decimal" step="any" value="${esc(l.hours ?? '')}"></div></div>
      <label>เครื่องจักรที่ใช้งาน (เลขเครื่อง/จำนวน)</label><input name="equip" value="${esc(l.equip || '')}">
      <label>เหตุผลที่งานหยุด</label>${pickField('reason', l.reason || '', REASONS, { blankText: '— ไม่มี —' })}
      <label>หมายเหตุ</label><textarea name="note">${esc(l.note || '')}</textarea>
      <div id="logHint" class="sm"></div>
      <div class="btns"><button class="b pri" type="submit">บันทึก</button>${l.id ? `<button class="b dan" type="button" data-act="delLog" data-id="${esc(l.id)}">ลบ</button>` : ''}<button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
  }
  function submitLog(f) {
    const fd = Object.fromEntries(new FormData(f).entries());
    if (!E.isDate(fd.date)) { toast('ใส่วันที่'); return; }
    const id = f.dataset.id || uid();
    const dup = live('logs').find(x => x.rentalId === fd.rentalId && x.date === fd.date && x.id !== id);
    if (dup && !confirm('มีบันทึกวันนี้ของเครื่องนี้แล้ว บันทึกเพิ่มอีกรายการ?')) return;
    const rec = { id, rentalId: fd.rentalId, date: fd.date, status: fd.status, qty: fd.qty === '' ? '' : +fd.qty, hours: fd.hours === '' ? '' : +fd.hours, equip: fd.equip.trim(), reason: fd.reason.trim(), note: fd.note.trim() };
    if (rec.status !== 'Working' && num(rec.qty) > 0 && !confirm('สถานะไม่ใช่ Working แต่มีปริมาณงาน จะไม่นับเป็นผลงาน บันทึกต่อ?')) return;
    save('logs', rec);
    const r = rentals().find(x => x.id === rec.rentalId);
    const fc = r && E.forecastOf(r, DB.settings, OPT());
    closeDlg();
    toast(fc ? 'บันทึกแล้ว · คาดเสร็จ ' + thDate(fc.finish) + ' · คืนเครื่อง ' + thDate(fc.recOffHire) : 'บันทึกแล้ว');
    render();
  }
  function renderLog() {
    const rs = rentals().filter(r => !r.actualOffHire);
    const recent = live('logs').sort((a, b) => b.date.localeCompare(a.date) || (b.u || 0) - (a.u || 0)).slice(0, 40);
    const t = today();
    const missing = rs.filter(r => r.start <= t && !live('logs').some(l => l.rentalId === r.id && l.date === t));
    $('v-log').innerHTML = `<div class="row"><h2>บันทึกความคืบหน้ารายวัน</h2><button class="b pri" data-act="newLog">+ บันทึกวันนี้</button></div>
      ${missing.length ? `<div class="card"><h3>ยังไม่ได้บันทึกวันนี้ (${missing.length})</h3><div class="list">${missing.map(r => `<div class="row"><span>${esc(rName(r))}<br><span class="sm mute">${esc(r.activity || '')}</span></span><button class="b sm" data-act="logFor" data-id="${r.id}">บันทึก</button></div>`).join('')}</div></div>` : ''}
      <div class="card"><h3>บันทึกล่าสุด</h3>${recent.length ? `<table><tr><th>วันที่</th><th>เครื่อง</th><th>สถานะ</th><th class="r">งาน</th><th class="r">ชม.</th></tr>${recent.map(l => { const r = DB.rentals[l.rentalId]; return `<tr data-act="editLog" data-id="${l.id}" style="cursor:pointer"><td class="nowrap">${thDate(l.date)}</td><td>${r ? esc(rName(r)) : '—'}</td><td>${STATUS_TH[l.status] || esc(l.status)}</td><td class="r">${num(l.qty) || '—'}</td><td class="r">${num(l.hours) || '—'}</td></tr>`; }).join('')}</table>` : '<p class="mute sm">ยังไม่มีบันทึก</p>'}</div>
      <button class="fab" data-act="newLog" aria-label="บันทึกวันนี้">+</button>`;
  }

  /* ---------- Sharing & backhaul ---------- */
  function renderShare() {
    const rs = rentals(), opt = OPT();
    const ops = E.opportunities(rs, DB.settings, opt), conf = E.conflicts(rs, DB.settings, opt);
    const nm = id => { const r = DB.rentals[id]; return r ? esc(rName(r)) : '—'; };
    const acc = links();
    const reloc = DB.settings.relocation || {};
    $('v-share').innerHTML = `<h2>แชร์เครื่องข้ามไซต์ & Backhaul</h2>
      ${conf.length ? `<div class="card"><h3>⚠️ จองซ้อน / ย้ายไม่ทัน</h3>${conf.map(c => `<div class="warn">${esc(c.msg)}: ${nm(c.a)} ↔ ${nm(c.b)}</div>`).join('')}</div>` : ''}
      <div class="card"><h3>โอกาสที่พบ · รวมที่ไม่ทับกัน ~${baht(ops.total)}</h3>
        <p class="sm mute">แต่ละเที่ยวขนส่งถูกนับได้ครั้งเดียว รายการที่ใช้เที่ยวเดียวกับรายการที่ประหยัดกว่าจะขึ้นว่า "ทับ" และไม่ถูกรวมยอด</p>
        ${ops.list.length ? `<div class="list">${ops.list.map((o, i) => `<div><div class="row"><b>${esc(o.label)}</b><span class="pill ${o.chosen ? 's-green' : 's-blue'}">${o.chosen ? 'แนะนำ' : 'ทับ'}</span></div>
          <div class="sm">${o.kind === 'move'
            ? `ว่าง ${o.gap} วัน · คืน+เช่าใหม่ ${baht(o.returnRehire)} vs ย้าย ${baht(o.moveCost)}${o.estimated ? ' (ประมาณ)' : ''} + ค่าเช่าช่วงว่าง ${baht(o.gapCost)}${o.rateDiff ? ' · ส่วนต่างค่าเช่า ' + baht(o.rateDiff) : ''}${o.sameSupplier ? '' : ' · <b>ต่าง Supplier ต้องตกลงใหม่</b>'}`
            : 'ส่งรถเที่ยวเดียวกัน: รถที่มาส่งเครื่องใหม่ขนเครื่องเก่ากลับ (ประมาณ ' + (DB.settings.backhaulShare || 50) + '% ของค่าขนส่ง ต้องให้ Supplier ยืนยัน)'}</div>
          <div class="row"><b style="color:var(--green)">ประหยัด ~${baht(o.saving)}</b>${o.chosen ? `<button class="b sm pri" data-act="acceptOp" data-i="${i}">ใช้แผนนี้</button>` : ''}</div></div>`).join('')}</div>` : '<p class="mute sm">ยังไม่พบ: ต้องมีเครื่องชนิดเดียวกันที่ไซต์หนึ่งเสร็จก่อนอีกไซต์เริ่ม (ไม่เกิน ' + (DB.settings.maxGapDays || 14) + ' วัน) หรือ Supplier เดียวกันส่ง/รับเครื่องวันใกล้กัน</p>'}
      </div>
      <div class="card"><h3>แผนที่ใช้แล้ว (${acc.length})</h3>${acc.length ? `<div class="list">${acc.map(m => `<div class="row"><span>${m.kind === 'move' ? 'ย้าย' : 'Backhaul'}: ${nm(m.from)} → ${nm(m.to)}<br><span class="sm mute">ประหยัด ~${baht(m.saving)} · ${thDate(m.date)}</span></span><button class="b sm dan" data-act="undoLink" data-id="${m.id}">ยกเลิก</button></div>`).join('')}</div>` : '<p class="mute sm">ยังไม่มี</p>'}
        <p class="sm mute">เมื่อใช้แผนย้าย ค่าขนส่งขากลับของไซต์เดิมเป็น 0 และค่าขนส่งของไซต์ใหม่เปลี่ยนเป็นค่าย้าย+ค่าเช่าช่วงว่าง เงินประหยัดจึงไม่ถูกนับซ้ำ</p></div>
      <div class="card"><h3>ค่าย้ายเครื่องระหว่างไซต์</h3><p class="sm mute">ถ้าไม่ใส่ ระบบประมาณจากค่าขนส่งที่สูงกว่าระหว่างขากลับของไซต์เดิมกับขาไปของไซต์ใหม่</p>
        <form id="relForm"><div class="three"><div><label>จากไซต์</label>${pickField('a', '', [...new Set(live('rentals').map(r => r.site).filter(Boolean))])}</div><div><label>ไปไซต์</label>${pickField('b', '', [...new Set(live('rentals').map(r => r.site).filter(Boolean))])}</div><div><label>ค่าย้าย (บาท)</label><input name="c" type="number" inputmode="decimal"></div></div>
        <datalist id="siteL2">${[...new Set(live('rentals').map(r => r.site).filter(Boolean))].map(s => `<option value="${esc(s)}">`).join('')}</datalist>
        <div class="btns"><button class="b" type="submit">เพิ่ม</button></div></form>
        ${Object.keys(reloc).length ? `<div class="list">${Object.entries(reloc).map(([k, v]) => `<div class="row"><span>${esc(k)}</span><span>${baht(v)} <button class="b sm dan" data-act="delReloc" data-k="${esc(k)}">ลบ</button></span></div>`).join('')}</div>` : ''}</div>`;
    renderShare.ops = ops;
  }

  /* ---------- Suppliers ---------- */
  function renderSup() {
    const sups = live('suppliers').sort((a, b) => a.name.localeCompare(b.name));
    $('v-sup').innerHTML = `<div class="row"><h2>Supplier Directory</h2><button class="b pri" data-act="newSup">+ ผู้ให้เช่า</button></div>
      ${sups.length ? `<div class="grid g2">${sups.map(s => {
        const ps = (s.prices || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const used = live('rentals').filter(r => r.supplierId === s.id).length;
        return `<div class="card"><div class="row"><b>${esc(s.name)}</b><button class="b sm" data-act="editSup" data-id="${s.id}">แก้ไข</button></div>
          <div class="sm">${s.contact ? esc(s.contact) + ' · ' : ''}${s.phone ? '<a href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a>' : ''}${s.line ? ' · LINE ' + esc(s.line) : ''}</div>
          <div class="sm mute">${esc((s.equip || []).join(', '))}${used ? ' · ใช้ใน ' + used + ' แผน' : ''}</div>
          ${ps.length ? `<table style="margin-top:6px"><tr><th>วันที่</th><th>เครื่อง</th><th class="r">ราคา</th></tr>${ps.slice(0, 5).map(p => `<tr><td class="nowrap">${thDate(p.date)}</td><td>${esc(p.equip)}${p.note ? '<br><span class="sm mute">' + esc(p.note) + '</span>' : ''}</td><td class="r nowrap">${baht(p.rate)}/${esc(p.per || 'วัน')}</td></tr>`).join('')}</table>` : '<p class="sm mute">ยังไม่มีประวัติราคา</p>'}
          <div class="btns"><button class="b sm" data-act="addPrice" data-id="${s.id}">+ ราคา</button></div></div>`;
      }).join('')}</div>` : '<div class="card empty">ยังไม่มีผู้ให้เช่า</div>'}`;
  }
  function supForm(s) {
    s = s || { id: '', name: '', equip: [] };
    openDlg(head(s.id ? 'แก้ไขผู้ให้เช่า' : 'เพิ่มผู้ให้เช่า') + `<form id="sForm" data-id="${esc(s.id)}">
      <label>ชื่อบริษัท</label><input name="name" value="${esc(s.name)}" required>
      <div class="two"><div><label>ผู้ติดต่อ</label><input name="contact" value="${esc(s.contact || '')}"></div>
      <div><label>เบอร์โทร</label><input name="phone" type="tel" value="${esc(s.phone || '')}"></div>
      <div><label>LINE ID</label><input name="line" value="${esc(s.line || '')}"></div>
      <div><label>พื้นที่ให้บริการ</label><input name="area" value="${esc(s.area || '')}"></div></div>
      <label>เครื่องที่ให้เช่า</label><div class="sm">${E.EQUIPMENT.map(e => `<label style="display:inline-flex;gap:4px;margin:4px 10px 0 0;color:var(--ink)"><input type="checkbox" name="equip" value="${esc(e)}" ${(s.equip || []).includes(e) ? 'checked' : ''} style="width:auto;min-height:0">${esc(e)}</label>`).join('')}</div>
      <label>หมายเหตุ</label><textarea name="note">${esc(s.note || '')}</textarea>
      <div class="btns"><button class="b pri" type="submit">บันทึก</button>${s.id ? `<button class="b dan" type="button" data-act="delSup" data-id="${esc(s.id)}">ลบ</button>` : ''}<button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
  }
  function priceForm(sid, pre) {
    const s = DB.suppliers[sid]; if (!s) return;
    pre = pre || {};
    openDlg(head('ราคาเช่า · ' + esc(s.name)) + `<form id="pForm" data-id="${esc(sid)}">
      <div class="two"><div><label>วันที่</label><input name="date" type="date" value="${esc(pre.date || today())}"></div>
      <div><label>เครื่อง</label>${pickField('equip', pre.equip || '', E.EQUIPMENT.filter(e => e !== 'Custom Equipment'), { required: true })}</div>
      <div><label>ราคา</label><input name="rate" type="number" inputmode="decimal" step="any" value="${esc(pre.rate ?? '')}" required></div>
      <div><label>ต่อ</label><select name="per">${['วัน', 'ชั่วโมง', 'เดือน', 'เหมา'].map(p => `<option ${p === pre.per ? 'selected' : ''}>${p}</option>`).join('')}</select></div></div>
      <label>หมายเหตุ</label><input name="note" value="${esc(pre.note || '')}">
      <div class="btns"><button class="b pri" type="submit">บันทึก</button><button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
  }

  /* ---------- Settings, import / export ---------- */
  function renderSet() {
    const s = DB.settings;
    $('v-set').innerHTML = `<h2>ตั้งค่า</h2>
      <div class="card"><h3>ปฏิทินทำงาน</h3><form id="setForm">
        <div class="two"><div><label>วันทำงานต่อสัปดาห์ (ค่าเริ่มต้น)</label><select name="workDaysPerWeek">${[[7, '7 วัน'], [6, '6 วัน (หยุดอาทิตย์)'], [5, '5 วัน']].map(([v, t]) => `<option value="${v}" ${+s.workDaysPerWeek === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div><label>ช่วงว่างสูงสุดที่พิจารณาย้ายเครื่อง (วัน)</label><input name="maxGapDays" type="number" inputmode="numeric" value="${esc(s.maxGapDays)}"></div>
        <div><label>Backhaul: ส่วนลดค่าขนส่งที่คาด (%)</label><input name="backhaulShare" type="number" inputmode="numeric" value="${esc(s.backhaulShare)}"></div>
        <div><label>Backhaul: วันส่ง/รับห่างกันได้ (วัน)</label><input name="backhaulWindow" type="number" inputmode="numeric" value="${esc(s.backhaulWindow)}"></div></div>
        <label>วันหยุด/วันที่ทำงานไม่ได้ทุกไซต์ (YYYY-MM-DD หนึ่งวันต่อบรรทัด หรือคั่นด้วย , )</label>
        <textarea name="holidays" rows="5">${esc((s.holidays || []).join('\n'))}</textarea>
        <div class="btns"><button class="b pri" type="submit">บันทึก</button></div></form></div>
      <div class="card"><h3>ราคาขาย ↔ ต้นทุน</h3><form id="fxForm">
        <label>ตัวคูณต้นทุน (ต้นทุน = ราคาขาย × ตัวคูณ)</label><input name="costFactor" type="number" inputmode="decimal" step="0.01" min="0.1" max="1" value="${esc(FACTOR())}">
        <label>ปัดต้นทุนหลังคูณ</label><select name="costRound">${Object.entries(ROUND_TXT).map(([k, t]) => `<option value="${k}" ${k === ROUND() ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <div class="three"><div><label>ต่ำกว่า 1,000 ปัดลงทีละ</label><input name="s1" type="number" inputmode="numeric" value="${esc(TIERS().s1)}"></div>
        <div><label>1,000–9,999 ปัดลงทีละ</label><input name="s2" type="number" inputmode="numeric" value="${esc(TIERS().s2)}"></div>
        <div><label>10,000 ขึ้นไป ปัดลงทีละ</label><input name="s3" type="number" inputmode="numeric" value="${esc(TIERS().s3)}"></div></div>
        <p class="sm mute">ขั้นการปัดใช้กับแบบ "ปัดลงตามขนาด"</p>
        <p class="sm mute">0.70 = กำไร 30% ของราคาขาย · ถ้าบวกกำไร 30% จากต้นทุน ใช้ 0.77 (÷1.30) · ราคาขายที่ระบบคำนวณกลับ = ต้นทุน ÷ ตัวคูณ แล้วปัดขึ้นหลักร้อย</p>
        <div class="btns"><button class="b pri" type="submit">บันทึก</button></div></form></div>
      <div class="card"><div class="row"><h3>Package</h3><button class="b sm" data-act="resetPackages">คืนค่าตั้งต้น</button></div>
        <div class="list">${PACKAGES().map(x => `<div><div class="row"><b class="sm">📦 ${esc(x.name)}</b><span><button class="b sm" data-act="usePackage" data-id="${esc(x.id)}">ใช้</button> <button class="b sm dan" data-act="delPackage" data-id="${esc(x.id)}">ลบ</button></span></div>
          <div class="sm mute">${(x.lines || []).map(l => esc(l.label || l.equip) + ' ' + num(l.qty) + ' ' + esc(l.unit || '') + ' × ' + baht(l.price)).join(' · ')} · ${x.priceMode === 'sell' ? 'ราคาขาย' : 'ต้นทุน'}</div></div>`).join('') || '<p class="mute sm">ไม่มี</p>'}</div>
        <p class="sm mute">สร้าง Package ใหม่: เปิด + Package ที่หน้าแผนเช่า แก้รายการแล้วกด "บันทึกเป็น Package ใหม่"</p></div>
      <div class="card"><div class="row"><h3>ตาราง Productivity อ้างอิง</h3><button class="b sm pri" data-act="newRate">+ เพิ่มแถว</button></div>
        <p class="sm mute">ใช้เลือก Productivity/วันให้อัตโนมัติเมื่อกรอกปริมาณงานกับความหนา/ความลึก ค่าเป็นค่าอ้างอิงต่อเครื่องต่อ 8 ชม. ควรแก้ให้ตรงกับหน้างานจริง</p>
        ${rateTable()}
        <div class="btns"><button class="b sm" data-act="resetRates">คืนค่าตั้งต้น</button></div></div>
      <div class="card"><h3>Export / Import</h3>
        <div class="btns"><button class="b" data-act="expJSON">Export JSON (ทั้งหมด)</button><button class="b" data-act="impJSON">Import JSON</button></div>
        <div class="btns"><button class="b" data-act="expCSV" data-k="rentals">CSV แผนเช่า</button><button class="b" data-act="expCSV" data-k="logs">CSV บันทึกรายวัน</button><button class="b" data-act="expCSV" data-k="suppliers">CSV ผู้ให้เช่า</button><button class="b" data-act="expCSV" data-k="costs">CSV สรุปต้นทุน</button></div>
        <div class="btns"><button class="b" data-act="impCSV" data-k="rentals">Import CSV แผนเช่า</button><button class="b" data-act="impCSV" data-k="logs">Import CSV บันทึก</button><button class="b" data-act="impCSV" data-k="suppliers">Import CSV ผู้ให้เช่า</button></div>
        <p class="sm mute">Import จะเพิ่ม/อัปเดตตาม id ไม่ลบข้อมูลเดิม · JSON ที่มี suppliers เป็น array (เช่นจาก SiteLink เดิม) ก็นำเข้าได้</p></div>
      <div class="card"><h3>ซิงก์ PC ↔ iPhone (Firebase ฟรี)</h3>
        <p class="sm">สถานะ: <b id="syS"></b> · บัญชี: <span id="syU"></span> · ซิงก์ล่าสุด: <span id="syL"></span></p><pre class="err" id="syE"></pre>
        <div class="btns"><button class="b pri" id="bIn" type="button">ล็อกอิน Google</button><button class="b" id="bAll" type="button">ส่งข้อมูลทั้งหมดขึ้น cloud</button><button class="b" id="bOut" type="button">ออกจากระบบ</button></div>
        <details id="cfgBox"><summary class="sm">ตั้งค่า Firebase config (ใช้โปรเจกต์เดียวกับแอปอื่นได้)</summary><form id="cfgForm">
        <textarea id="cfgT" rows="6" placeholder='const firebaseConfig = { apiKey: "...", authDomain: "...", projectId: "...", appId: "..." };'></textarea>
        <div class="btns"><button class="b pri" type="submit">บันทึก config</button><button class="b" type="button" id="bCfgClr">ล้าง config</button></div></form></details>
        <p class="sm mute">ข้อมูลอยู่ที่ users/{uid}/apps/sitelink-rental · ดูวิธีตั้งค่าใน SETUP.md</p></div>
      <div class="card"><h3>ข้อมูลตัวอย่าง & ล้างข้อมูล</h3><div class="btns"><button class="b" data-act="demo">โหลดตัวอย่าง (เพิ่มเข้าไป)</button><button class="b dan" data-act="wipe">ล้างข้อมูลในเครื่อง</button></div>
        <p class="sm mute">ไอคอนบนหน้าจอโฮมเก็บข้อมูลแยกจาก Safari ถ้าไม่ได้ซิงก์ ให้ Export JSON ไว้สำรอง</p></div>`;
  }
  function rateTable() {
    const rows = RATES();
    if (!rows.length) return '<p class="mute sm">ยังไม่มีข้อมูล</p>';
    const byEq = {};
    rows.forEach(x => (byEq[x.equip] = byEq[x.equip] || []).push(x));
    return Object.entries(byEq).map(([eq, list]) => `<h3 style="margin-top:10px">${esc(eq)}</h3><div class="list">${list.map(x => {
      const url = /^https:\/\//.test(x.url || '') ? x.url : '';
      return `<div><div class="row"><b class="sm">${esc(x.work)}${x.variant ? ' · ' + esc(x.variant) : ''}${x.measure ? ` · ${x.measure === 'depth' ? 'ลึก' : 'หนา'} ${esc(x.from)}–${esc(x.to)} ซม.` : ''}</b><button class="b sm" data-act="editRate" data-id="${esc(x.id)}">แก้ไข</button></div>
        <div class="sm">${num(x.min)} / <b>${num(x.typ)}</b> / ${num(x.max)} ${esc(x.unit)}/วัน (ต่ำ/ปกติ/สูง · ${num(x.baseHours) || 8} ชม.)</div>
        <div class="sm mute">แหล่ง: ${esc(x.source || 'ไม่ระบุ')}${url ? ' · <a href="' + esc(url) + '" target="_blank" rel="noopener">เปิดแหล่ง</a>' : ''}</div></div>`;
    }).join('')}</div>`).join('');
  }
  function rateForm(x) {
    x = x || { id: '', equip: E.EQUIPMENT[0], work: '', variant: '', measure: '', from: '', to: '', unit: 'ตร.ม.', min: '', typ: '', max: '', baseHours: 8, source: '', url: '' };
    const works = [...new Set(RATES().map(r => r.work))];
    openDlg(head(x.id ? 'แก้ไขค่า Productivity' : 'เพิ่มค่า Productivity') + `<form id="rtForm" data-id="${esc(x.id)}">
      <div class="two"><div><label>เครื่องจักร</label>${pickField('equip', x.equip, E.EQUIPMENT.filter(e => e !== 'Custom Equipment'), { blank: false })}</div>
      <div><label>ประเภทงาน</label>${pickField('work', x.work, works)}</div>
      <div><label>ชนิดย่อย (เช่น เสริมเหล็ก)</label><input name="variant" value="${esc(x.variant || '')}"></div>
      <div><label>ช่วงที่ใช้</label><select name="measure">${[['', 'ไม่มีช่วง'], ['thickness', 'ความหนา (ซม.)'], ['depth', 'ความลึก (ซม.)']].map(([v, t]) => `<option value="${v}" ${v === (x.measure || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div><label>ตั้งแต่ (ซม.)</label><input name="from" type="number" inputmode="decimal" step="any" value="${esc(x.from)}"></div>
      <div><label>ถึง (ซม.)</label><input name="to" type="number" inputmode="decimal" step="any" value="${esc(x.to)}"></div>
      <div><label>หน่วย</label>${pickField('unit', x.unit, UNITS, { blank: false })}</div>
      <div><label>ชั่วโมงต่อวันของค่านี้</label><input name="baseHours" type="number" inputmode="decimal" step="any" value="${esc(x.baseHours)}"></div>
      <div><label>ต่ำสุด / วัน</label><input name="min" type="number" inputmode="decimal" step="any" value="${esc(x.min)}" required></div>
      <div><label>ปกติ / วัน</label><input name="typ" type="number" inputmode="decimal" step="any" value="${esc(x.typ)}" required></div>
      <div><label>สูงสุด / วัน</label><input name="max" type="number" inputmode="decimal" step="any" value="${esc(x.max)}" required></div></div>
      <label>แหล่งอ้างอิง / หมายเหตุ</label><textarea name="source">${esc(x.source || '')}</textarea>
      <label>ลิงก์แหล่งอ้างอิง (https://)</label><input name="url" type="url" value="${esc(x.url || '')}">
      <div class="btns"><button class="b pri" type="submit">บันทึก</button>${x.id ? `<button class="b dan" type="button" data-act="delRate" data-id="${esc(x.id)}">ลบ</button>` : ''}<button class="b" type="button" data-act="close">ยกเลิก</button></div></form>`);
  }
  function download(name, text, type) {
    const blob = new Blob([type === 'text/csv' ? '\uFEFF' + text : text], { type: type + ';charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const R_COLS = ['id', 'site', 'activity', 'equipType', 'customEquip', 'units', 'unitTag', 'supplierId', 'planMode', 'start', 'plannedFinish', 'qty', 'unit', 'prodPerDay', 'usageDays', 'workDaysPerWeek', 'hoursPerDay', 'blockedDays', 'billing', 'priceMode', 'packageName', 'rate', 'ratePer', 'pageRateBW', 'pageRateColor', 'estBWPerMonth', 'estColorPerMonth', 'meterBW', 'meterColor', 'hourlyRate', 'minHoursPerDay', 'lumpSum', 'extRate', 'minDays', 'mob', 'demob', 'noticeDays', 'earlyReturn', 'earlyReturnFee', 'breakdownCharged', 'standbyCharged', 'budget', 'noticeSent', 'actualOffHire', 'lumpConfirmed', 'confirmedTotal', 'workDone', 'actualFinish', 'workType', 'reinforced', 'measureVal', 'prodAuto', 'prodMin', 'prodMax', 'prodRateId', 'note'];
  const L_COLS = ['id', 'rentalId', 'date', 'status', 'qty', 'hours', 'equip', 'reason', 'note'];
  const S_COLS = ['id', 'name', 'contact', 'phone', 'line', 'area', 'equip', 'note'];
  function exportCSV(k) {
    const d = today();
    if (k === 'rentals') download(`sitelink-rentals-${d}.csv`, E.toCSV(live('rentals'), R_COLS), 'text/csv');
    if (k === 'logs') download(`sitelink-daily-${d}.csv`, E.toCSV(live('logs'), L_COLS), 'text/csv');
    if (k === 'suppliers') download(`sitelink-suppliers-${d}.csv`, E.toCSV(live('suppliers'), S_COLS), 'text/csv');
    if (k === 'costs') {
      const rows = E.portfolio(rentals(), DB.settings, OPT()).rows.map(({ r, c }) => ({
        site: r.site, activity: r.activity, equipment: E.equipName(r), supplier: supName(r.supplierId), status: ST_TXT[c.status],
        planned_finish: c.forecastInfo.plan.finish, forecast_finish: c.forecastInfo.finish, recommended_off_hire: c.forecastInfo.recOffHire,
        planned_cost: c.planned.total, actual_cost: c.actual.total, forecast_final_cost: c.forecast.total, supplier_confirmed: c.confirmed ?? '',
        idle_cost: c.idleCost, early_return_saving: c.earlySaving, extension_cost: c.extensionCost, transport_cost: c.forecast.transport,
        net_saving: c.netSaving, saving_pct: c.savingPct, basis: c.basis,
      }));
      download(`sitelink-costs-${d}.csv`, E.toCSV(rows, Object.keys(rows[0] || { site: '' })), 'text/csv');
    }
  }
  let pickMode = null;
  function pick(mode, accept) { pickMode = mode; const fi = $('fileIn'); fi.accept = accept; fi.value = ''; fi.click(); }
  function mergeRecords(col, arr) {
    let n = 0;
    for (const x of arr) {
      if (!x || typeof x !== 'object') continue;
      const rec = Object.assign({}, x);
      rec.id = String(rec.id || uid());
      save(col, rec); n++;
    }
    return n;
  }
  function importJSON(text) {
    const d = JSON.parse(text);
    let n = 0;
    for (const c of COLS) if (d[c]) n += mergeRecords(c, Array.isArray(d[c]) ? d[c] : Object.values(d[c]).filter(x => !x.del));
    if (d.settings && typeof d.settings === 'object') { Object.assign(DB.settings, d.settings); saveSettings(); }
    return n;
  }
  function importCSV(k, text) {
    const rows = E.parseCSV(text);
    const numKeys = new Set(['pageRateBW', 'pageRateColor', 'estBWPerMonth', 'estColorPerMonth', 'meterBW', 'meterColor', 'prodMin', 'prodMax', 'measureVal', 'units', 'qty', 'prodPerDay', 'usageDays', 'workDaysPerWeek', 'hoursPerDay', 'rate', 'hourlyRate', 'minHoursPerDay', 'lumpSum', 'extRate', 'minDays', 'mob', 'demob', 'noticeDays', 'earlyReturnFee', 'budget', 'lumpConfirmed', 'confirmedTotal', 'hours']);
    const fix = r => {
      for (const key of Object.keys(r)) if (numKeys.has(key) || (k === 'logs' && key === 'qty')) r[key] = r[key] === '' ? '' : +r[key];
      if ('blockedDays' in r) r.blockedDays = String(r.blockedDays).split(/[;,\s]+/).filter(E.isDate);
      if ('equip' in r && k === 'suppliers') r.equip = String(r.equip).split(';').map(s => s.trim()).filter(Boolean);
      if ('workDone' in r) r.workDone = r.workDone === 'true';
      if ('prodAuto' in r) r.prodAuto = r.prodAuto === 'true';
      return r;
    };
    return mergeRecords(k, rows.map(fix));
  }

  /* ---------- demo (includes the acceptance-test case) ---------- */
  function loadDemo() {
    const t = today(), d = n => E.addDays(t, n);
    const s1 = { id: 'demo-s1', name: 'บจก. ตัวอย่างเครนแอนด์ไพล์', contact: 'คุณเอ', phone: '0800000000', equip: ['Hydraulic Pile Machine', 'Mobile Crane 25 Ton', 'Mobile Crane 35 Ton'], prices: [{ date: d(-60), equip: 'Hydraulic Pile Machine', rate: 2500, per: 'วัน', note: 'ราคาตัวอย่าง' }] };
    const s2 = { id: 'demo-s2', name: 'หจก. ตัวอย่างเจนเนอเรเตอร์', phone: '0811111111', equip: ['Generator 80 kW', 'Forklift', 'Scissor Lift'], prices: [{ date: d(-30), equip: 'Generator 80 kW', rate: 1500, per: 'วัน' }] };
    save('suppliers', s1); save('suppliers', s2);
    const base = { workDaysPerWeek: 7, earlyReturn: 'yes', breakdownCharged: 'yes', standbyCharged: 'no', units: 1, hoursPerDay: 8, billing: 'calendar' };
    const R = [
      Object.assign({}, base, { id: 'demo-r1', site: 'โรงงาน A (ตัวอย่าง)', activity: 'ลงเสาเข็ม 100 ต้น (Acceptance Test)', equipType: 'Hydraulic Pile Machine', supplierId: 'demo-s1', planMode: 'qty', start: d(-10), qty: 100, unit: 'ต้น', prodPerDay: 10, rate: 2500, mob: 2500, demob: 2500, actualOffHire: d(-3), unitTag: 'PILE-01' }),
      Object.assign({}, base, { id: 'demo-r2', site: 'โรงงาน B (ตัวอย่าง)', activity: 'ลงเสาเข็มอาคารคลัง', equipType: 'Hydraulic Pile Machine', supplierId: 'demo-s1', planMode: 'qty', start: d(-4), qty: 120, unit: 'ต้น', prodPerDay: 12, rate: 2600, mob: 2500, demob: 2500, minDays: 10, noticeDays: 2, workDaysPerWeek: 6 }),
      Object.assign({}, base, { id: 'demo-r3', site: 'โรงงาน A (ตัวอย่าง)', activity: 'ไฟชั่วคราว', equipType: 'Generator 80 kW', supplierId: 'demo-s2', planMode: 'days', usageDays: 12, start: d(-6), rate: 1500, mob: 3000, demob: 3000 }),
      Object.assign({}, base, { id: 'demo-r4', site: 'โรงงาน C (ตัวอย่าง)', activity: 'ไฟชั่วคราวงานโครงสร้าง', equipType: 'Generator 80 kW', supplierId: 'demo-s2', planMode: 'days', usageDays: 20, start: d(8), rate: 1500, mob: 3000, demob: 3000 }),
      Object.assign({}, base, { id: 'demo-r5', site: 'โรงงาน B (ตัวอย่าง)', activity: 'ยกโครงหลังคาเหล็ก', equipType: 'Mobile Crane 25 Ton', supplierId: 'demo-s1', planMode: 'days', usageDays: 6, start: d(-2), billing: 'lump', lumpSum: 60000, extRate: 11000, mob: 0, demob: 0, workDaysPerWeek: 6 }),
    ];
    R.forEach(r => save('rentals', r));
    const L = [];
    [12, 13, 12, 13, 12, 13, 12, 13].forEach((q, i) => L.push({ rentalId: 'demo-r1', date: d(-10 + i), status: 'Working', qty: q, hours: 8 }));
    [9, 10, 0, 9].forEach((q, i) => L.push({ rentalId: 'demo-r2', date: d(-4 + i), status: q ? 'Working' : 'Breakdown', qty: q, hours: q ? 8 : 0, reason: q ? '' : 'ไฮดรอลิกรั่ว รอช่าง' }));
    for (let i = 0; i < 6; i++) L.push({ rentalId: 'demo-r3', date: d(-6 + i), status: i === 2 ? 'Idle' : 'Working', hours: i === 2 ? 0 : 10, reason: i === 2 ? 'ฝนตก หยุดงาน' : '' });
    [{ s: 'Working', h: 8 }, { s: 'Standby', h: 0 }].forEach((x, i) => L.push({ rentalId: 'demo-r5', date: d(-2 + i), status: x.s, hours: x.h, reason: x.s === 'Standby' ? 'ลมแรง ยกไม่ได้' : '' }));
    L.forEach((l, i) => save('logs', Object.assign({ id: 'demo-l' + i }, l)));
    toast('โหลดตัวอย่างแล้ว');
    show('dash');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (tab && tab.closest('.tabs')) { show(tab.dataset.tab); return; }
    const go = e.target.closest('[data-tab-go]'); if (go) { show(go.dataset.tabGo); return; }
    const cal = e.target.closest('[data-cal]');
    if (cal) { const k = +cal.dataset.cal; if (!k) calMonth = today().slice(0, 7); else { const [y, m] = calMonth.split('-').map(Number); const dt = new Date(Date.UTC(y, m - 1 + k, 1)); calMonth = dt.toISOString().slice(0, 7); } renderDash(); return; }
    const day = e.target.closest('[data-day]'); if (day) { showDay(day.dataset.day); return; }
    const a = e.target.closest('[data-act]');
    const op = e.target.closest('[data-open]');
    if (!a && op) { e.preventDefault(); rentalDetail(op.dataset.open); return; }
    if (!a) return;
    const id = a.dataset.id;
    switch (a.dataset.act) {
      case 'close': closeDlg(); break;
      case 'newRental': rentalForm(); break;
      case 'editRental': rentalForm(DB.rentals[id]); break;
      case 'delRental':
        if (confirm('ลบแผนเช่านี้และบันทึกรายวันทั้งหมดของมัน?')) {
          live('logs').filter(l => l.rentalId === id).forEach(l => remove('logs', l.id));
          links().filter(m => m.from === id || m.to === id).forEach(m => remove('links', m.id));
          remove('rentals', id); closeDlg(); render(); toast('ลบแล้ว');
        } break;
      case 'closeJob': closeJobForm(id); break;
      case 'newPackage': packageForm(); break;
      case 'usePackage': packageForm(id); break;
      case 'savePackage': {
        const f = $('pkForm'); const { pkg } = packageFromForm(f);
        const name = prompt('ชื่อ Package ใหม่', pkg.name + ' (แก้ไข)'); if (!name) break;
        pkg.id = 'pkg-' + uid(); pkg.name = name.trim(); pkg.note = '';
        DB.settings.packages = (DB.settings.packages || []).concat([pkg]); saveSettings(); packageForm(pkg.id); toast('บันทึก Package แล้ว'); break;
      }
      case 'delPackage': if (confirm('ลบ Package นี้?')) { DB.settings.packages = DB.settings.packages.filter(x => x.id !== id); saveSettings(); render(); } break;
      case 'resetPackages': if (confirm('คืน Package เป็นค่าตั้งต้น?')) { DB.settings.packages = JSON.parse(JSON.stringify(E.DEFAULT_PACKAGES)); saveSettings(); render(); } break;
      case 'reopenJob': { const r = Object.assign({}, DB.rentals[id]); if (r.actualOffHire === r.actualFinish) r.actualOffHire = ''; r.actualFinish = ''; r.workDone = false; save('rentals', r); closeDlg(); render(); toast('ยกเลิกการปิดงานแล้ว'); break; }
      case 'noticeToday': { const r = Object.assign({}, DB.rentals[id], { noticeSent: today() }); save('rentals', r); rentalDetail(id); render(); toast('บันทึกวันแจ้งคืนแล้ว'); break; }
      case 'priceHist': { const r = DB.rentals[id]; priceForm(r.supplierId, { equip: E.equipName(r), rate: r.billing === 'hourly' ? r.hourlyRate : r.rate, per: r.billing === 'hourly' ? 'ชั่วโมง' : r.ratePer === 'month' ? 'เดือน' : 'วัน', note: r.site }); break; }
      case 'newLog': logForm(); break;
      case 'logFor': logForm(null, id); break;
      case 'editLog': logForm(DB.logs[id]); break;
      case 'delLog': if (confirm('ลบบันทึกนี้?')) { remove('logs', id); closeDlg(); render(); } break;
      case 'newSup': supForm(); break;
      case 'editSup': supForm(DB.suppliers[id]); break;
      case 'delSup': if (confirm('ลบผู้ให้เช่านี้? แผนเช่าที่ใช้อยู่ยังอยู่')) { remove('suppliers', id); closeDlg(); render(); } break;
      case 'addPrice': priceForm(id); break;
      case 'newRate': rateForm(); break;
      case 'editRate': rateForm(RATES().find(x => x.id === id)); break;
      case 'delRate': if (confirm('ลบแถวนี้?')) { DB.settings.prodRates = DB.settings.prodRates.filter(x => x.id !== id); saveSettings(); closeDlg(); render(); } break;
      case 'resetRates': if (confirm('คืนตาราง Productivity เป็นค่าตั้งต้น? แถวที่เพิ่ม/แก้เองจะหาย')) { DB.settings.prodRates = JSON.parse(JSON.stringify(E.DEFAULT_RATES)); saveSettings(); render(); toast('คืนค่าตั้งต้นแล้ว'); } break;
      case 'acceptOp': {
        const o = renderShare.ops && renderShare.ops.list[+a.dataset.i]; if (!o) break;
        save('links', { id: uid(), kind: o.kind, from: o.from, to: o.to, moveCost: o.moveCost || 0, gapCost: o.gapCost || 0, saving: o.saving, accepted: true, date: today() });
        toast('ใช้แผนแล้ว ต้นทุนของทั้งสองไซต์ปรับตาม'); render(); break;
      }
      case 'undoLink': remove('links', id); render(); break;
      case 'delReloc': delete DB.settings.relocation[a.dataset.k]; saveSettings(); render(); break;
      case 'expJSON': download(`sitelink-rental-${today()}.json`, JSON.stringify({ app: 'sitelink-rental', exported: new Date().toISOString(), rentals: DB.rentals, suppliers: DB.suppliers, logs: DB.logs, links: DB.links, settings: DB.settings }, null, 1), 'application/json'); break;
      case 'impJSON': pick('json', '.json,application/json'); break;
      case 'expCSV': exportCSV(a.dataset.k); break;
      case 'impCSV': pick('csv:' + a.dataset.k, '.csv,text/csv'); break;
      case 'demo': loadDemo(); break;
      case 'wipe': if (confirm('ล้างข้อมูลทั้งหมดในเครื่องนี้? (ข้อมูลบน cloud ไม่ถูกลบ) แนะนำ Export JSON ก่อน')) { localStorage.removeItem(KEY); location.reload(); } break;
    }
  });
  document.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    if (f.id === 'rForm') submitRental(f);
    else if (f.id === 'lForm') submitLog(f);
    else if (f.id === 'sForm') {
      const fd = new FormData(f), old = DB.suppliers[f.dataset.id] || {};
      const rec = Object.assign({}, old, { id: f.dataset.id || uid(), name: fd.get('name').trim(), contact: fd.get('contact').trim(), phone: fd.get('phone').trim(), line: fd.get('line').trim(), area: fd.get('area').trim(), equip: fd.getAll('equip'), note: fd.get('note').trim() });
      rec.prices = old.prices || [];
      save('suppliers', rec); closeDlg(); render(); toast('บันทึกผู้ให้เช่าแล้ว');
    } else if (f.id === 'pForm') {
      const fd = Object.fromEntries(new FormData(f).entries()), s = Object.assign({}, DB.suppliers[f.dataset.id]);
      s.prices = (s.prices || []).concat([{ date: fd.date, equip: fd.equip.trim(), rate: +fd.rate, per: fd.per, note: fd.note.trim() }]);
      save('suppliers', s); closeDlg(); render(); toast('เก็บราคาแล้ว');
    } else if (f.id === 'pkForm') {
      const { pkg, opts } = packageFromForm(f);
      if (!opts.site) { toast('เลือกหรือพิมพ์ชื่อไซต์'); return; }
      if (!E.isDate(opts.start)) { toast('ใส่วันเริ่ม'); return; }
      const plans = E.buildPackage(pkg, opts);
      const now = Date.now();
      plans.forEach((r, i) => { r.id = uid(); r.created = now + i; save('rentals', r); });
      closeDlg(); show('rent'); toast('สร้าง ' + plans.length + ' แผนจาก ' + pkg.name);
    } else if (f.id === 'cjForm') {
      const r = closeJobPreview(f);
      if (!r.actualFinish) { toast('ใส่วันปิดงาน'); return; }
      if (r.actualFinish < r.start) { toast('วันปิดงานต้องไม่ก่อนวันเริ่ม'); return; }
      const rec = Object.assign({}, DB.rentals[r.id], { actualFinish: r.actualFinish, actualOffHire: r.actualOffHire, workDone: true }, r.meterBW !== undefined ? { meterBW: r.meterBW, meterColor: r.meterColor } : {});
      save('rentals', rec);
      const c = E.costsOf(r, DB.settings, OPT()), d = c.forecastInfo.delayDays;
      closeDlg(); render();
      toast(d < 0 ? 'ปิดงานแล้ว · เร็วกว่าแผน ' + -d + ' วัน · ประหยัด ' + baht(c.netSaving) : d > 0 ? 'ปิดงานแล้ว · ช้ากว่าแผน ' + d + ' วัน' : 'ปิดงานแล้ว · ตามแผน');
    } else if (f.id === 'rtForm') {
      const fd = Object.fromEntries(new FormData(f).entries());
      const n = k => fd[k] === '' ? '' : +fd[k];
      const rec = { id: f.dataset.id || 'u-' + uid(), equip: fd.equip.trim(), work: fd.work.trim(), variant: fd.variant.trim(), measure: fd.measure, from: n('from'), to: n('to'), unit: fd.unit.trim(), min: n('min'), typ: n('typ'), max: n('max'), baseHours: n('baseHours') || 8, source: fd.source.trim(), url: /^https:\/\//.test(fd.url.trim()) ? fd.url.trim() : '' };
      if (!rec.equip || !rec.work) { toast('ใส่เครื่องจักรและประเภทงาน'); return; }
      if (!(rec.min <= rec.typ && rec.typ <= rec.max)) { toast('ต้องเป็น ต่ำสุด ≤ ปกติ ≤ สูงสุด'); return; }
      if (rec.measure && !(rec.from !== '' && rec.to !== '' && rec.from <= rec.to)) { toast('ใส่ช่วงความหนา/ความลึกให้ครบ'); return; }
      const list = DB.settings.prodRates.filter(x => x.id !== rec.id); list.push(rec); DB.settings.prodRates = list;
      saveSettings(); closeDlg(); render(); toast('บันทึกค่า Productivity แล้ว');
    } else if (f.id === 'fxForm') {
      const v = +f.elements.costFactor.value;
      if (!(v > 0 && v <= 1)) { toast('ตัวคูณต้องอยู่ระหว่าง 0–1'); return; }
      DB.settings.costFactor = v; DB.settings.costRound = f.elements.costRound.value; DB.settings.costRoundSet = true;
      DB.settings.roundTiers = { s1: +f.elements.s1.value || 100, s2: +f.elements.s2.value || 500, s3: +f.elements.s3.value || 1000 }; saveSettings(); toast('บันทึกตัวคูณ ' + v); render();
    } else if (f.id === 'setForm') {
      const fd = Object.fromEntries(new FormData(f).entries());
      Object.assign(DB.settings, { workDaysPerWeek: +fd.workDaysPerWeek, maxGapDays: +fd.maxGapDays || 14, backhaulShare: +fd.backhaulShare || 50, backhaulWindow: +fd.backhaulWindow || 2,
        holidays: [...new Set(fd.holidays.split(/[,\s]+/).filter(E.isDate))].sort() });
      saveSettings(); toast('บันทึกการตั้งค่าแล้ว'); render();
    } else if (f.id === 'relForm') {
      const a = f.elements.a.value.trim(), b = f.elements.b.value.trim(), c = f.elements.c.value;
      if (!a || !b || c === '') { toast('ใส่ไซต์ต้นทาง ปลายทาง และค่าย้าย'); return; }
      DB.settings.relocation = DB.settings.relocation || {}; DB.settings.relocation[a + '→' + b] = +c; saveSettings(); render();
    } else if (f.id === 'cfgForm') saveCfg();
  });
  document.addEventListener('change', e => {
    const ps = e.target.closest('select[data-pick]');
    if (ps) { const inp = ps.parentElement.querySelector('input'); const oth = ps.value === '__other'; inp.classList.toggle('hide', !oth); if (!oth) inp.value = ps.value; else { inp.value = ''; inp.focus(); } inp.dispatchEvent(new Event('change', { bubbles: true })); }
    if (e.target.closest('#rForm')) {
      const f = $('rForm');
      if (e.isTrusted !== false && e.target.name && !['equipType', 'supplierId', 'customEquip'].includes(e.target.name)) e.target.dataset.touched = '1';
      if (['equipType', 'supplierId', 'customEquip'].includes(e.target.name)) prefill(f);
      if (['workType', 'reinforced', 'measureVal', 'equipType'].includes(e.target.name) && f.elements.prodAuto) f.elements.prodAuto.checked = true;
      applyFormMode();
    }
    if (e.target.closest('#cjForm')) closeJobHint();
    if (e.target.closest('#pkForm')) { if (e.target.name === 'pkg') packageForm(e.target.value); else packageHint(); }
    if (e.target.id === 'siteF') { rentFilter = e.target.value; renderRent(); }
  });
  document.addEventListener('input', e => {
    if (e.target.closest('#pkForm')) packageHint();
    if (e.target.closest('#rForm') && e.target.name) e.target.dataset.touched = '1';
    if (e.target.name === 'prodPerDay' && e.target.closest('#rForm')) { const a = e.target.form.elements.prodAuto; if (a.checked) { a.checked = false; toast('ใช้ค่า Productivity ที่กรอกเอง'); } } if (e.target.closest('#rForm') && /qty|prodPerDay|usageDays|start|plannedFinish|rate|mob|demob|minDays|lumpSum|customEquip|measureVal|hoursPerDay|units/.test(e.target.name)) applyFormMode(); });
  $('dlg').addEventListener('click', e => { if (e.target === $('dlg')) closeDlg(); });
  $('fileIn').addEventListener('change', async () => {
    const file = $('fileIn').files[0]; if (!file) return;
    try {
      const text = await file.text();
      const n = pickMode === 'json' ? importJSON(text) : importCSV(pickMode.split(':')[1], text);
      toast('นำเข้า ' + n + ' รายการ'); render();
    } catch (err) { toast('นำเข้าไม่สำเร็จ: ' + (err.message || err)); }
  });
  $('chip').onclick = () => show('set');

  /* ---------- Firestore sync (Spark free plan) ---------- */
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const SY = { state: 'off', user: null, uid: null, last: +(localStorage.getItem(LAST) || 0), err: '', fs: null, auth: null, unsub: null, busy: 0 };
  const cfg = () => { try { return JSON.parse(localStorage.getItem(CFG) || 'null'); } catch (e) { return null; } };
  const HINT = { 'permission-denied': 'Rules บล็อก หรืออีเมลไม่ตรงกับที่ตั้งใน Rules', 'auth/unauthorized-domain': 'ยังไม่ได้เพิ่มโดเมนนี้ใน Authentication → Authorized domains', 'auth/popup-blocked': 'เบราว์เซอร์บล็อกหน้าต่างล็อกอิน', 'auth/network-request-failed': 'เน็ตหลุด ลองใหม่', timeout: 'ส่งไม่ทันใน 60 วินาที', unavailable: 'ติดต่อ Firestore ไม่ได้ (ออฟไลน์?)', 'not-found': 'ยังไม่ได้สร้าง Firestore database (default)', load: 'โหลด Firebase SDK ไม่ได้ ใช้งานในเครื่องต่อได้' };
  function fail(e) { SY.busy = Math.max(0, SY.busy); SY.state = 'sick'; SY.err = (HINT[e && e.code] || 'ซิงก์ไม่สำเร็จ') + '\n[' + ((e && e.code) || 'error') + '] ' + ((e && e.message) || e); syncUI(); }
  const okSync = () => { SY.last = Date.now(); try { localStorage.setItem(LAST, SY.last); } catch (e) { } if (!SY.busy) { SY.state = 'ok'; SY.err = ''; } syncUI(); };
  const withTimeout = p => Promise.race([p, new Promise((_, r) => setTimeout(() => r({ code: 'timeout', message: 'เกิน 60 วินาที' }), 60000))]);
  const loadJs = src => new Promise((res, rej) => { const el = document.createElement('script'); el.src = src; el.onload = res; el.onerror = () => rej({ code: 'load', message: src }); document.head.appendChild(el); });
  const docRef = () => SY.fs.collection('users').doc(SY.uid).collection('apps').doc('sitelink-rental');
  const clean = o => JSON.parse(JSON.stringify(o));
  async function cloud(data) {
    if (!SY.uid) return false;
    SY.busy++; SY.state = 'sending'; syncUI();
    try { await withTimeout(docRef().set(clean(data), { merge: true })); SY.busy--; okSync(); return true; } catch (e) { SY.busy--; fail(e); return false; }
  }
  /** newest `u` wins per record; returns what the cloud is missing */
  function mergeRemote(remote) {
    let changed = false; const push = {};
    for (const c of COLS) {
      const rc = remote[c] || {}, lc = DB[c];
      for (const [id, rv] of Object.entries(rc)) if (!lc[id] || (rv.u || 0) > (lc[id].u || 0)) { lc[id] = rv; changed = true; }
      for (const [id, lv] of Object.entries(lc)) if (!rc[id] || (lv.u || 0) > (rc[id].u || 0)) { (push[c] = push[c] || {})[id] = lv; }
    }
    if (remote.settings && (remote.settings.u || 0) > (DB.settings.u || 0)) { DB.settings = Object.assign(blank().settings, remote.settings); changed = true; }
    else if (!remote.settings || (DB.settings.u || 0) > (remote.settings.u || 0)) push.settings = DB.settings;
    if (changed) persist();
    return { changed, push };
  }
  async function syncInit() {
    const c = cfg(); if (!c) { SY.state = 'off'; syncUI(); return; }
    try {
      if (!window.firebase) { await loadJs(FB + 'firebase-app-compat.js'); await loadJs(FB + 'firebase-auth-compat.js'); await loadJs(FB + 'firebase-firestore-compat.js'); }
      if (!firebase.apps.length) firebase.initializeApp(c);
      SY.auth = firebase.auth(); SY.fs = firebase.firestore();
      SY.auth.getRedirectResult().catch(fail);
      SY.auth.onAuthStateChanged(u => {
        if (SY.unsub) { SY.unsub(); SY.unsub = null; }
        SY.user = u; SY.uid = u ? u.uid : null;
        if (!u) { SY.state = 'signedout'; syncUI(); return; }
        SY.state = 'sending'; syncUI();
        let first = true;
        SY.unsub = docRef().onSnapshot(snap => {
          const res = mergeRemote(snap.exists ? snap.data() : {});
          if (first && Object.keys(res.push).length) cloud(res.push);
          first = false; okSync(); if (res.changed) render();
        }, fail);
      });
    } catch (e) { fail(e); }
  }
  function syncUI() {
    const m = { off: 'ในเครื่อง', signedout: 'ยังไม่ล็อกอิน', ok: 'ซิงก์แล้ว', sending: 'กำลังส่ง…', sick: 'ซิงก์มีปัญหา' };
    $('chip').textContent = m[SY.state]; $('chip').dataset.s = SY.state;
    if (!$('syS')) return;
    $('syS').textContent = { off: 'ยังไม่ได้ตั้งค่า Firebase · ข้อมูลอยู่ในเครื่องนี้เท่านั้น', signedout: 'ยังไม่ได้ล็อกอิน', ok: '🟢 ซิงก์ปกติ', sending: 'กำลังติดต่อ cloud…', sick: '🔴 มีปัญหา' }[SY.state];
    $('syU').textContent = SY.user ? (SY.user.email || SY.user.uid) : '—';
    $('syL').textContent = SY.last ? new Date(SY.last).toLocaleString('th-TH') : 'ยังไม่เคย';
    $('syE').textContent = SY.state === 'sick' ? SY.err : '';
    const has = !!cfg();
    $('bIn').hidden = !has || !!SY.user; $('bOut').hidden = !SY.user; $('bAll').hidden = !SY.user; $('cfgBox').open = !has;
    $('bIn').onclick = async () => {
      if (!SY.auth) { await syncInit(); if (!SY.auth) return; }
      const p = new firebase.auth.GoogleAuthProvider();
      try { await SY.auth.signInWithPopup(p); } catch (e) { if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) SY.auth.signInWithRedirect(p); else fail(e); }
    };
    $('bOut').onclick = () => SY.auth && SY.auth.signOut();
    $('bAll').onclick = async () => { const ok = await cloud({ rentals: DB.rentals, suppliers: DB.suppliers, logs: DB.logs, links: DB.links, settings: DB.settings }); toast(ok ? 'ส่งขึ้น cloud ครบ' : 'ส่งไม่สำเร็จ'); };
    $('bCfgClr').onclick = () => { if (!confirm('ล้าง Firebase config? ข้อมูลในเครื่องยังอยู่')) return; localStorage.removeItem(CFG); location.reload(); };
  }
  function saveCfg() {
    const raw = $('cfgT').value;
    if (/private_key|service_account/.test(raw)) { toast('นี่คือ service account key ห้ามใช้ในเว็บ'); return; }
    try {
      const m = raw.match(/\{[\s\S]*\}/);
      const js = m[0].replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*\}/g, '}');
      const c = JSON.parse(js); if (!c.apiKey || !c.projectId || !c.appId) throw 0;
      localStorage.setItem(CFG, JSON.stringify(c)); toast('บันทึก config แล้ว กำลังเชื่อมต่อ'); $('cfgT').value = '';
      if (window.firebase && firebase.apps.length) location.reload(); else syncInit().then(render);
    } catch (e) { toast('อ่าน config ไม่ได้ ต้องมี apiKey, projectId, appId'); }
  }

  show('dash');
  syncInit();
})();
