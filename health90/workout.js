/* โหมดฝึกเวท 5 ท่า: ภาพเคลื่อนไหวจาก sprite sheet 3×2 + ตัวนับครั้ง/เซต/พัก (นับเอง ไม่นับอัตโนมัติจากภาพ)
   ใช้ตัวแปรร่วมจากสคริปต์หลัก: DB, persist, setSettings, cloudDay, todayStr, esc, toast, haptic, $, PLAN, E, dayIdx, render */
'use strict';
const WO_EX = [
  { id: 'squat', ar: 480/761, name: 'Bodyweight Squat', th: 'สควอท', img: 'ex/squat.webp', reps: 12, sets: 2,
    cue: ['เท้ากว้างเท่าสะโพก ปลายเท้าชี้หน้า', 'ดันก้นไปข้างหลังเหมือนนั่งเก้าอี้', 'เข่าไปทางเดียวกับปลายเท้า ส้นเท้าติดพื้น', 'หลังตรง ลงเท่าที่ทำได้โดยไม่เจ็บ'] },
  { id: 'pushup', ar: 480/285, name: 'Push-up', th: 'วิดพื้น', img: 'ex/pushup.webp', reps: 10, sets: 2,
    cue: ['ลำตัวตรงตั้งแต่ศีรษะถึงส้นเท้า', 'มือกว้างกว่าไหล่เล็กน้อย ข้อศอกทำมุมราว 45°', 'ลงจนอกใกล้พื้นแล้วดันขึ้น', 'ยากไป: วางเข่า หรือดันกำแพง/โต๊ะแทน'] },
  { id: 'lunge', ar: 480/694, name: 'Reverse Lunge', th: 'ก้าวถอยหลัง', img: 'ex/lunge.webp', reps: 10, sets: 2, perSide: true,
    cue: ['ก้าวขาหลังถอยไปด้านหลัง', 'ย่อจนเข่าหน้างอราว 90° เข่าไม่เลยปลายเท้า', 'ลำตัวตั้งตรง ดันส้นเท้าหน้ากลับท่ายืน', 'ทำข้างละ 10 ครั้ง'] },
  { id: 'plank', ar: 480/219, name: 'Plank', th: 'แพลงก์', img: 'ex/plank.webp', hold: 30, sets: 2,
    cue: ['ศอกอยู่ใต้ไหล่ แขนท่อนล่างวางราบ', 'ลำตัวตรง เกร็งหน้าท้อง ไม่ห้อยสะโพก', 'หายใจปกติ อย่ากลั้นหายใจ', 'ยากไป: วางเข่า หรือลดเวลา'] },
  { id: 'bridge', ar: 480/238, name: 'Glute Bridge', th: 'ยกสะโพก', img: 'ex/bridge.webp', reps: 15, sets: 2,
    cue: ['นอนหงาย ชันเข่า เท้าวางราบห่างสะโพกพอดี', 'เกร็งก้นแล้วยกสะโพกจนลำตัวเป็นเส้นตรง', 'ค้างสั้น ๆ แล้วลงช้า ๆ', 'อย่าแอ่นหลังส่วนล่าง'] },
];
const WO_DEF_REST = 45, WO_CYCLE = 2.4; // วินาที: พักระหว่างเซต, 1 รอบท่า ที่ความเร็ว 1×

/* ---------- ฟังก์ชันล้วน (ทดสอบได้) ---------- */
// เฟรมที่ควรแสดง: 6 เฟรม 1→6 วนต่อเนื่อง, cycle = วินาทีต่อ 1 รอบที่ 1×
function woFrameAt(elapsedMs, cycleSec, speed) {
  const per = (cycleSec * 1000) / 6 / speed;
  return Math.floor(elapsedMs / per) % 6;
}
// ตำแหน่งเฟรมใน sheet 3 คอลัมน์ × 2 แถว อ่านซ้าย→ขวา บน→ล่าง
function woFrameRect(k, natW, natH) {
  const fw = natW / 3, fh = natH / 2;
  return { sx: (k % 3) * fw, sy: Math.floor(k / 3) * fh, fw, fh };
}
// เวลาที่เหลือ (มิลลิวินาที) จากเวลาสิ้นสุดจริง ไม่สะสมคลาดเคลื่อนจาก interval
function woRemain(endMs, nowMs) { return Math.max(0, endMs - nowMs); }
function woFmt(ms) { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); }

/* ---------- ค่าที่ปรับเองได้ ---------- */
function woCfg(id) {
  const ex = WO_EX.find(e => e.id === id), u = ((DB.settings.wo || {})[id]) || {};
  return { reps: u.reps ?? ex.reps, hold: u.hold ?? ex.hold, sets: u.sets ?? ex.sets, rest: u.rest ?? WO_DEF_REST };
}
function woSetCfg(id, patch) { const all = Object.assign({}, DB.settings.wo || {}); all[id] = Object.assign({}, all[id] || {}, patch); setSettings({ wo: all }); }

/* ---------- ตัวแสดงภาพเคลื่อนไหว (canvas) ---------- */
const WO_IMG = {};
function woImg(src) {
  if (!WO_IMG[src]) WO_IMG[src] = new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });
  return WO_IMG[src];
}
class WoSprite {
  constructor(canvas) { this.c = canvas; this.g = canvas.getContext('2d'); this.img = null; this.k = 0; this.playing = false; this.speed = 1; this.t0 = 0; this.acc = 0; this.raf = 0; this.static = false; }
  async load(src, isStatic) {
    this.stop(); this.static = !!isStatic; this.k = 0; this.acc = 0;
    this.img = await woImg(src); this.fit(); this.draw();
    if (!this.static && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.play();
  }
  fit() { // ขนาด canvas ตามสัดส่วนเฟรมจริง ไม่ยืด ไม่ตัด
    if (!this.img) return;
    const r = woFrameRect(0, this.img.naturalWidth, this.img.naturalHeight), dpr = Math.min(2, devicePixelRatio || 1);
    const w = this.c.parentElement.clientWidth || 320, maxH = Math.min(innerHeight * 0.42, 420);
    let cw = w, ch = w * r.fh / r.fw; if (ch > maxH) { ch = maxH; cw = ch * r.fw / r.fh; }
    this.c.style.width = cw + 'px'; this.c.style.height = ch + 'px';
    this.c.width = Math.round(cw * dpr); this.c.height = Math.round(ch * dpr);
  }
  draw() {
    if (!this.img) return; const r = woFrameRect(this.k, this.img.naturalWidth, this.img.naturalHeight), i = 0.5; // ตัดขอบครึ่งพิกเซลกันเฟรมข้างเคียงซึม
    this.g.clearRect(0, 0, this.c.width, this.c.height);
    this.g.drawImage(this.img, r.sx + i, r.sy + i, r.fw - 2 * i, r.fh - 2 * i, 0, 0, this.c.width, this.c.height);
  }
  tick(now) {
    if (!this.playing) return;
    const k = woFrameAt(this.acc + (now - this.t0), WO_CYCLE, this.speed);
    if (k !== this.k) { this.k = k; this.draw(); }
    this.raf = requestAnimationFrame(t => this.tick(t));
  }
  play() { if (this.static || this.playing) return; this.playing = true; this.t0 = performance.now(); this.raf = requestAnimationFrame(t => this.tick(t)); }
  pause() { if (!this.playing) return; this.acc += performance.now() - this.t0; this.playing = false; cancelAnimationFrame(this.raf); }
  stop() { this.playing = false; cancelAnimationFrame(this.raf); }
  restart() { this.acc = 0; this.k = 0; this.draw(); if (this.playing) this.t0 = performance.now(); else this.play(); }
  setSpeed(s) { if (this.playing) { this.acc += performance.now() - this.t0; this.t0 = performance.now(); } this.acc = this.acc * this.speed / s; this.speed = s; }
}

/* ---------- สถานะการฝึก (เก็บใน DB.woRun ในเครื่อง) ---------- */
let WO = null, woSpr = null, woTimer = 0, woLock = null, woAudio = null;
function woNewRun(date, startIdx) {
  const done = {}; WO_EX.forEach(e => { done[e.id] = 0; });
  return { date, i: startIdx || 0, reps: 0, done, rest: null, hold: null, t0: Date.now() };
}
function woSave() { DB.woRun = WO; persist(); }
function woTotal() { return WO_EX.reduce((s, e) => s + woCfg(e.id).sets, 0); }
function woDoneSets() { return WO_EX.reduce((s, e) => s + Math.min(WO.done[e.id] || 0, woCfg(e.id).sets), 0); }
function woBeep() { try { woAudio = woAudio || new (window.AudioContext || window.webkitAudioContext)(); const o = woAudio.createOscillator(), g = woAudio.createGain(); o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(woAudio.destination); o.start(); o.stop(woAudio.currentTime + 0.18); } catch (e) { } }

function woOpen(startId) {
  const d = todayStr(), idx = Math.max(0, WO_EX.findIndex(e => e.id === startId));
  WO = DB.woRun && DB.woRun.date === d && !DB.woRun.finished ? DB.woRun : woNewRun(d, idx);
  if (startId) { WO.i = idx; WO.reps = 0; WO.hold = null; }
  woSave();
  const el = $('wo'); el.hidden = false; requestAnimationFrame(() => el.classList.add('show'));
  document.body.style.overflow = 'hidden';
  if (!woSpr) woSpr = new WoSprite($('woCv'));
  try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { woLock = l; }).catch(() => { }); } catch (e) { }
  clearInterval(woTimer); woTimer = setInterval(woTick, 250);
  woRender(true);
}
function woClose() {
  const el = $('wo'); el.classList.remove('show'); setTimeout(() => { el.hidden = true; }, 250);
  document.body.style.overflow = ''; clearInterval(woTimer); if (woSpr) woSpr.stop();
  try { woLock && woLock.release(); } catch (e) { } woLock = null; woSave(); if (typeof render === 'function') render();
}
function woGo(i) { WO.i = (i + WO_EX.length) % WO_EX.length; WO.reps = 0; WO.hold = null; WO.rest = null; woSave(); haptic(); woRender(true); }

function woRender(newEx) {
  const ex = WO_EX[WO.i], cf = woCfg(ex.id), setNo = Math.min((WO.done[ex.id] || 0) + 1, cf.sets), exDone = (WO.done[ex.id] || 0) >= cf.sets;
  $('woIdx').textContent = 'ท่า ' + (WO.i + 1) + ' / ' + WO_EX.length;
  $('woBar').style.width = Math.round(woDoneSets() / woTotal() * 100) + '%';
  if (WO.finished) { woSummary(); return; }
  $('woMain').hidden = false; $('woSum').hidden = true;
  if (newEx) { woSpr.load(ex.img, !!ex.hold).then(() => woPlayUI()); $('woCue').innerHTML = ex.cue.map(c => '<li>' + esc(c) + '</li>').join(''); }
  $('woName').textContent = ex.name; $('woTh').textContent = ex.th;
  $('woTarget').textContent = (ex.hold ? cf.hold + ' วินาที' : cf.reps + ' ครั้ง' + (ex.perSide ? ' ต่อข้าง' : '')) + ' × ' + cf.sets + ' เซต · พัก ' + cf.rest + ' วิ';
  $('woCtl').hidden = !!ex.hold; $('woSpd').hidden = !!ex.hold;
  $('woSets').innerHTML = Array.from({ length: cf.sets }, (_, k) => '<i class="' + (k < (WO.done[ex.id] || 0) ? 'on' : k === (WO.done[ex.id] || 0) ? 'cur' : '') + '"></i>').join('') + '<span>' + (exDone ? 'ครบทุกเซตแล้ว' : 'เซต ' + setNo + ' / ' + cf.sets) + '</span>';
  // แผงกลาง: พัก / จับเวลา plank / นับครั้ง
  const box = $('woPanel');
  if (WO.rest) {
    box.innerHTML = '<div class="woRest"><div class="lbl">พักก่อนเซตถัดไป</div><div class="big" id="woRestT">' + woFmt(woRemain(WO.rest.end, Date.now())) + '</div>' +
      '<div class="woRow"><button type="button" class="btn" data-w="r+15">+15 วิ</button><button type="button" class="btn pri" data-w="rskip">ข้ามพัก</button></div></div>';
  } else if (ex.hold) {
    const h = WO.hold, left = h ? (h.end ? woRemain(h.end, Date.now()) : h.left) : cf.hold * 1000;
    box.innerHTML = '<div class="woHold"><div class="lbl">ค้างท่า</div><div class="big" id="woHoldT">' + Math.ceil(left / 1000) + '<small> วิ</small></div>' +
      '<div class="woRow"><button type="button" class="btn pri" data-w="hgo">' + (h && h.end ? '❚❚ หยุด' : left < cf.hold * 1000 && left > 0 ? '▶ ต่อ' : '▶ เริ่มจับเวลา') + '</button><button type="button" class="btn" data-w="hreset">⟲ เริ่มใหม่</button></div></div>';
  } else {
    const tot = ex.perSide ? cf.reps * 2 : cf.reps, side = ex.perSide ? (WO.reps < cf.reps ? 'ข้างที่ 1' : 'ข้างที่ 2') : '';
    const shown = ex.perSide ? (WO.reps < cf.reps ? WO.reps : WO.reps - cf.reps) : WO.reps;
    box.innerHTML = '<div class="woCount">' + (side ? '<div class="lbl">' + side + '</div>' : '<div class="lbl">นับครั้งเอง</div>') +
      '<div class="woRow"><button type="button" class="woRnd" data-w="rep-" aria-label="ลดหนึ่งครั้ง">−</button><div class="big">' + shown + '<small> / ' + cf.reps + '</small></div><button type="button" class="woRnd pri" data-w="rep+" aria-label="เพิ่มหนึ่งครั้ง">+1</button></div>' +
      '<div class="woMini"><i style="width:' + Math.min(100, Math.round(WO.reps / tot * 100)) + '%"></i></div></div>';
  }
  $('woDone').disabled = exDone || !!WO.rest; $('woDone').textContent = exDone ? '✓ ท่านี้ครบแล้ว' : '✓ เสร็จเซต ' + setNo;
  box.querySelectorAll('[data-w]').forEach(b => b.onclick = () => woAct(b.dataset.w));
}
function woPlayUI() { $('woPlay').textContent = woSpr.playing ? '❚❚' : '▶'; $('woPlay').setAttribute('aria-label', woSpr.playing ? 'หยุดภาพ' : 'เล่นภาพ'); document.querySelectorAll('#woSpd button').forEach(b => b.classList.toggle('on', +b.dataset.s === woSpr.speed)); }
function woAct(a) {
  const ex = WO_EX[WO.i], cf = woCfg(ex.id), tot = ex.perSide ? cf.reps * 2 : cf.reps; haptic();
  if (a === 'rep+') WO.reps = Math.min(tot, WO.reps + 1);
  else if (a === 'rep-') WO.reps = Math.max(0, WO.reps - 1);
  else if (a === 'r+15') WO.rest.end += 15000;
  else if (a === 'rskip') WO.rest = null;
  else if (a === 'hgo') { const h = WO.hold || { left: cf.hold * 1000 }; if (h.end) { WO.hold = { left: woRemain(h.end, Date.now()) }; } else { WO.hold = { end: Date.now() + (h.left > 0 ? h.left : cf.hold * 1000) }; } }
  else if (a === 'hreset') WO.hold = null;
  woSave(); woRender(false);
}
function woSetDone() {
  const ex = WO_EX[WO.i], cf = woCfg(ex.id); haptic(); woBeep();
  WO.done[ex.id] = Math.min(cf.sets, (WO.done[ex.id] || 0) + 1); WO.reps = 0; WO.hold = null;
  if (woDoneSets() >= woTotal()) { WO.finished = Date.now(); woFinish(); woSave(); woRender(false); return; }
  if (WO.done[ex.id] >= cf.sets) { // ท่านี้ครบ → ไปท่าถัดไปที่ยังไม่ครบ พร้อมพัก
    let j = WO.i; for (let k = 1; k <= WO_EX.length; k++) { const n = (WO.i + k) % WO_EX.length; if ((WO.done[WO_EX[n].id] || 0) < woCfg(WO_EX[n].id).sets) { j = n; break; } }
    WO.i = j; WO.rest = { end: Date.now() + cf.rest * 1000 }; woSave(); woRender(true); return;
  }
  WO.rest = { end: Date.now() + cf.rest * 1000 }; woSave(); woRender(false);
}
function woTick() {
  if (!WO || $('wo').hidden) return; const now = Date.now();
  if (WO.rest) { const r = woRemain(WO.rest.end, now), t = $('woRestT'); if (t) t.textContent = woFmt(r); if (r <= 0) { WO.rest = null; woBeep(); haptic(); woSave(); woRender(false); } }
  if (WO.hold && WO.hold.end) { const r = woRemain(WO.hold.end, now), t = $('woHoldT'); if (t) t.innerHTML = Math.ceil(r / 1000) + '<small> วิ</small>'; if (r <= 0) { WO.hold = { left: 0 }; woBeep(); haptic(); toast('ครบเวลาแล้ว กดเสร็จเซตได้เลย'); woSave(); woRender(false); } }
}
function woFinish() { // บันทึกผลลงวันที่ฝึก (ซิงก์เหมือนข้อมูลรายวันอื่น)
  const d = WO.date, ex = {}; WO_EX.forEach(e => { ex[e.id] = WO.done[e.id] || 0; });
  const rec = Object.assign({ a: false, s: false, c: null, w: null, n: '', p: null, wx: null }, DB.days[d] || {}, { wo: { ex, sets: woDoneSets(), total: woTotal(), min: Math.max(1, Math.round((WO.finished - WO.t0) / 60000)), at: WO.finished }, u: Date.now() });
  DB.days[d] = rec; persist(); if (typeof cloudDay === 'function') cloudDay(d, rec);
}
function woSummary() {
  $('woMain').hidden = true; $('woSum').hidden = false; if (woSpr) woSpr.stop();
  const min = Math.max(1, Math.round(((WO.finished || Date.now()) - WO.t0) / 60000));
  $('woSumBody').innerHTML = '<div class="woTrophy">🏆</div><h2>ฝึกครบแล้ว</h2><div class="mu">' + woDoneSets() + ' / ' + woTotal() + ' เซต · ' + min + ' นาที</div>' +
    '<ul class="woList">' + WO_EX.map(e => { const cf = woCfg(e.id); return '<li><span>' + esc(e.name) + '</span><b>' + (WO.done[e.id] || 0) + '/' + cf.sets + ' เซต</b></li>'; }).join('') + '</ul>' +
    '<div class="sm mu">บันทึกลงวันที่ ' + esc(thD(WO.date)) + ' แล้ว ติ๊ก "ทำแล้ว" ในหน้าวันนี้เมื่อเดินครบด้วย</div>';
}
function woSettings() {
  const ex = WO_EX[WO.i], cf = woCfg(ex.id), sel = (k, arr, v, unit) => '<label class="f">' + k + '</label><select class="chip sel" data-k="' + k + '" style="width:100%">' + arr.map(x => '<option value="' + x + '"' + (x === v ? ' selected' : '') + '>' + x + ' ' + unit + '</option>').join('') + '</select>';
  const box = $('woSet'); box.hidden = !box.hidden; if (box.hidden) return;
  box.innerHTML = '<b>ปรับ ' + esc(ex.name) + ' ตามความพร้อม</b>' +
    (ex.hold ? sel('เวลาค้าง', [10, 15, 20, 25, 30, 40, 45, 60, 75, 90], cf.hold, 'วินาที') : sel('จำนวนครั้ง', [4, 5, 6, 8, 10, 12, 15, 18, 20, 25], cf.reps, ex.perSide ? 'ครั้ง/ข้าง' : 'ครั้ง')) +
    sel('จำนวนเซต', [1, 2, 3, 4], cf.sets, 'เซต') + sel('พักระหว่างเซต', [15, 30, 45, 60, 75, 90, 120], cf.rest, 'วินาที') +
    '<button type="button" class="btn" id="woSetReset">คืนค่าตามแผน</button>';
  box.querySelectorAll('select').forEach(s => s.onchange = () => {
    const k = s.dataset.k, v = +s.value, key = k === 'เวลาค้าง' ? 'hold' : k === 'จำนวนครั้ง' ? 'reps' : k === 'จำนวนเซต' ? 'sets' : 'rest';
    woSetCfg(ex.id, { [key]: v }); WO.reps = Math.min(WO.reps, (ex.perSide ? 2 : 1) * woCfg(ex.id).reps); woSave(); woRender(false); toast('บันทึกแล้ว');
  });
  $('woSetReset').onclick = () => { const all = Object.assign({}, DB.settings.wo || {}); delete all[ex.id]; setSettings({ wo: all }); box.hidden = true; woRender(false); };
}

/* ---------- ผูกปุ่ม ---------- */
function woBind() {
  $('woX').onclick = woClose;
  $('woPrev').onclick = () => woGo(WO.i - 1); $('woNext').onclick = () => woGo(WO.i + 1);
  $('woPlay').onclick = () => { haptic(); woSpr.playing ? woSpr.pause() : woSpr.play(); woPlayUI(); };
  $('woRe').onclick = () => { haptic(); woSpr.restart(); woPlayUI(); };
  document.querySelectorAll('#woSpd button').forEach(b => b.onclick = () => { haptic(); woSpr.setSpeed(+b.dataset.s); woPlayUI(); });
  $('woDone').onclick = woSetDone; $('woCfgBtn').onclick = woSettings;
  $('woAgain').onclick = () => { WO = woNewRun(todayStr(), 0); woSave(); woRender(true); };
  $('woClose2').onclick = woClose;
  addEventListener('resize', () => { if (woSpr && !$('wo').hidden) { woSpr.fit(); woSpr.draw(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && WO && !$('wo').hidden) { woTick(); try { navigator.wakeLock && navigator.wakeLock.request('screen').then(l => { woLock = l; }).catch(() => { }); } catch (e) { } } });
}
if (typeof module !== 'undefined' && module.exports) module.exports = { WO_EX, woFrameAt, woFrameRect, woRemain, woFmt };
else woBind();
