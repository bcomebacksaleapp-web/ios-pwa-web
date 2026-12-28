// app.js — หน้าจอและการวาดผลลัพธ์
import { setJpegDpi, packSheet, maxFit } from './proc.js';

const $ = (id) => document.getElementById(id);
const MAX_SIDE = 1600; // ความละเอียดที่ใช้ประมวลผล (ด้านยาว)

// ---------- ประเภทรูป (ขนาด + การจัดหน้า) ----------
const TYPES = {
  job1: { label: 'สมัครงาน 1 นิ้ว', sub: '2.5×3 ซม.', w: 2.5, h: 3.0, head: 0.56, top: 0.1, bg: '#5b9bd5', note: 'ขนาดรูป 1 นิ้วที่ใช้กันทั่วไปคือ 2.5×3 ซม. บางแห่งใช้ 2.5×3.25 ซม. ถ้าประกาศระบุขนาด เลือก "กำหนดเอง"' },
  job2: { label: 'สมัครงาน 2 นิ้ว', sub: '4×5 ซม.', w: 4.0, h: 5.0, head: 0.52, top: 0.1, bg: '#5b9bd5', note: 'รูป 2 นิ้วบางร้านใช้ 3.8×4.5 ซม. ถ้าประกาศระบุขนาด เลือก "กำหนดเอง"' },
  ocsc: { label: 'สอบ ก.พ. / ราชการ', sub: 'ไฟล์ .jpg 1 นิ้ว', w: 2.5, h: 3.0, head: 0.56, top: 0.1, bg: '#5b9bd5', grad: false, note: 'สำหรับอัปโหลดตอนสมัครสอบ: หน้าตรง ไม่สวมหมวก ไม่สวมแว่นดำ พื้นหลังไม่มีลวดลาย ถ่ายไม่เกิน 6 เดือน ไฟล์ .jpg ไม่น้อยกว่า 40 KB (แอปจะบอกขนาดไฟล์ตอนบันทึก) ตรวจประกาศรอบที่สมัครอีกครั้ง' },
  card15: { label: 'บัตรพนักงาน 1.5 นิ้ว', sub: '3×4 ซม.', w: 3.0, h: 4.0, head: 0.54, top: 0.1, bg: '#ffffff', note: 'ใช้ทำบัตรพนักงานหรือบัตรเข้าไซต์งาน' },
  resume: { label: 'เรซูเม่ / JobsDB / LinkedIn', sub: 'จัตุรัส 1000 px', w: 5, h: 5, digital: 1000, head: 0.42, top: 0.14, bg: '#d9dee5', grad: true, note: 'รูปโปรไฟล์สำหรับเรซูเม่และเว็บหางาน เห็นไหล่มากขึ้น ดูเป็นมิตร' },
  custom: { label: 'กำหนดเอง', sub: 'ใส่ขนาดเอง', w: 2.5, h: 3.0, head: 0.56, top: 0.1, note: 'ใส่ขนาดตามประกาศ หน่วยเป็นเซนติเมตร' },
};

// ---------- สไตล์การแต่ง (ค่าตั้งต้นของสไลเดอร์) ----------
const STYLES = {
  natural: { label: 'ธรรมชาติ', sub: 'แต่งน้อย', p: { spots: 0.45, skin: 0.15, faceLight: 0.1, shirt: 0.45, hair: 0.3, autoLight: 0.8, bright: 0, warm: 0, even: 0, contrast: 0.03, sat: 0.04 } },
  neat: { label: 'สุภาพเรียบร้อย', sub: 'แนะนำ', p: { spots: 0.7, skin: 0.28, faceLight: 0.25, shirt: 0.7, hair: 0.55, autoLight: 1, bright: 0, warm: 0, even: 0, contrast: 0.06, sat: 0.08 } },
  studio: { label: 'สตูดิโอ สว่างใส', sub: 'แต่งมาก', p: { spots: 0.9, skin: 0.45, faceLight: 0.45, shirt: 0.85, hair: 0.75, autoLight: 1, bright: 0.12, warm: 0.05, even: 0, contrast: 0.1, sat: 0.1 } },
  none: { label: 'ไม่แต่ง', sub: 'แค่ตัดพื้นหลัง', p: { spots: 0, skin: 0, faceLight: 0, shirt: 0, hair: 0, autoLight: 0, bright: 0, warm: 0, even: 0, contrast: 0, sat: 0 } },
};

const BGS = [
  { c: '#5b9bd5', n: 'ฟ้า' }, { c: '#2f6db5', n: 'น้ำเงิน' }, { c: '#ffffff', n: 'ขาว' },
  { c: '#d9dee5', n: 'เทาอ่อน' }, { c: '#efe9df', n: 'ครีม' },
];

const RETOUCH = [
  ['spots', 'ลบรอยสิว / จุดด่างดำ', 'ลบจุดเล็ก ๆ บนแก้ม หน้าผาก จมูก ไม่แตะตา คิ้ว ปาก หนวด'],
  ['skin', 'ผิวเนียน', 'ยังเก็บเม็ดผิวไว้ ไม่ให้หน้าดูเป็นพลาสติก'],
  ['faceLight', 'หน้าสว่าง', 'เพิ่มแสงเฉพาะใบหน้า'],
  ['shirt', 'รีดเสื้อ (ลดรอยยับ)', 'ลดเงารอยยับ เก็บตะเข็บ ซิป กระเป๋า ตัวหนังสือไว้'],
  ['hair', 'จัดผมไม่ฟู', 'เก็บผมชี้ฟูรอบนอกให้ขอบผมเรียบ'],
];
const LIGHT = [
  ['autoLight', 'ปรับแสงและสีอัตโนมัติ', 'แก้รูปเหลือง ทำให้หน้าสว่างพอดี เกลี่ยแสงซ้าย-ขวา', 0, 1],
  ['bright', 'ความสว่าง', '', -1, 1],
  ['warm', 'โทนสี (เย็น ← → อุ่น)', '', -1, 1],
  ['even', 'เกลี่ยแสงซ้าย-ขวา', 'ใช้เมื่อหน้าด้านหนึ่งมืดกว่าอีกด้าน', -1, 1],
  ['contrast', 'ความคมชัดของแสงเงา', '', -0.5, 0.5],
  ['sat', 'ความสดของสี', '', -0.5, 0.5],
];
const FRAME = [
  ['zoom', 'ขนาดหน้า', '', -0.3, 0.3],
  ['dy', 'เลื่อนขึ้น-ลง', '', -0.2, 0.2],
  ['dx', 'เลื่อนซ้าย-ขวา', '', -0.2, 0.2],
];
const RETOUCH_KEYS = RETOUCH.map((r) => r[0]);

// ---------- สถานะ ----------
const S = {
  type: localStorage.getItem('jp.type') || 'job1',
  style: localStorage.getItem('jp.style') || 'neat',
  bg: TYPES[localStorage.getItem('jp.type') || 'job1'].bg,
  grad: false, flip: false, straight: true, guides: true,
  p: { ...STYLES.neat.p },
  f: { zoom: 0, dx: 0, dy: 0 },
  custom: { w: 2.5, h: 3.0 },
  sheet: 'full',
};
let src = null, srcCanvas = null, fg = null, info = null, top = 0, worker = null;
let models = null, showBefore = false;

// ---------- โหลดโมเดล (ครั้งแรกครั้งเดียว) ----------
async function fetchWithProgress(url, onp) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('โหลดไฟล์ไม่สำเร็จ: ' + url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) { const b = new Uint8Array(await res.arrayBuffer()); onp(1); return b; }
  const reader = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onp(got / total); }
  const out = new Uint8Array(got); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function loadModels() {
  if (models) return models;
  const prog = { seg: 0, face: 0 };
  const upd = () => setLoad('กำลังโหลดตัวช่วยตัดพื้นหลัง...', (prog.seg * 16 + prog.face * 4) / 20 * 0.8);
  const vision = await import('./vendor/vision_bundle.mjs');
  const [segBuf, faceBuf] = await Promise.all([
    fetchWithProgress('models/selfie_multiclass_256x256.tflite', (v) => { prog.seg = v; upd(); }),
    fetchWithProgress('models/face_landmarker.task', (v) => { prog.face = v; upd(); }),
  ]);
  setLoad('กำลังเปิดตัวช่วย...', 0.85);
  const fileset = await vision.FilesetResolver.forVisionTasks(new URL('vendor/wasm', location.href).href.replace(/\/$/, ''));
  const segmenter = await vision.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: segBuf, delegate: 'CPU' }, runningMode: 'IMAGE',
    outputConfidenceMasks: true, outputCategoryMask: false,
  });
  const landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: faceBuf, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1,
  });
  models = { segmenter, landmarker };
  return models;
}

function showErr(msg) { const e = $('err'); e.textContent = msg; e.classList.remove('hidden'); }
window.addEventListener('error', (e) => showErr('ข้อผิดพลาด: ' + e.message));
window.addEventListener('unhandledrejection', (e) => showErr('ข้อผิดพลาด: ' + (e.reason && e.reason.message || e.reason)));
function setLoad(msg, frac) { $('loadMsg').textContent = msg; if (frac != null) $('loadBar').style.width = Math.round(frac * 100) + '%'; }
function show(id) { for (const s of ['start', 'loading', 'editor']) $(s).classList.toggle('hidden', s !== id); $('btnNew').classList.toggle('hidden', id !== 'editor'); }

// ---------- เปิดรูป ----------
async function openFile(file) {
  $('err').classList.add('hidden');
  show('loading'); setLoad('กำลังเปิดรูป...', 0.02);
  try {
    const url = URL.createObjectURL(file);
    const img = new Image(); img.src = url; await img.decode();
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    srcCanvas = document.createElement('canvas'); srcCanvas.width = w; srcCanvas.height = h;
    const cx = srcCanvas.getContext('2d', { willReadFrequently: true });
    cx.imageSizeSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    const m = await loadModels();
    setLoad('กำลังหาใบหน้าและตัดพื้นหลัง...', 0.9);
    await new Promise((r) => setTimeout(r, 30));
    const fr = m.landmarker.detect(srcCanvas);
    if (!fr.faceLandmarks || !fr.faceLandmarks.length) throw new Error('ไม่พบใบหน้าในรูป ลองใช้รูปหน้าตรงที่เห็นหน้าชัด ๆ');
    const lm = fr.faceLandmarks[0].map((p) => [p.x * w, p.y * h]);
    const sr = m.segmenter.segment(srcCanvas);
    const seg = sr.confidenceMasks.map((mk) => Float32Array.from(mk.getAsFloat32Array()));
    if (sr.close) sr.close();
    const rgba = cx.getImageData(0, 0, w, h).data;
    setLoad('กำลังแต่งรูป...', 0.95);
    startWorker();
    worker.postMessage({ type: 'prepare', rgba, seg, lm, w, h }, [rgba.buffer, ...seg.map((a) => a.buffer)]);
    fg = document.createElement('canvas'); fg.width = w; fg.height = h;
  } catch (err) {
    console.error(err);
    show('start');
    showErr((err && (err.message || String(err))) || 'เปิดรูปไม่สำเร็จ');
  }
}

// ---------- เธรดประมวลผล ----------
let reqId = 0, busy = false, dirty = false, lastRKey = '';
function startWorker() {
  if (worker) worker.terminate();
  worker = new Worker('./worker.js', { type: 'module' });
  busy = false; dirty = false; lastRKey = '';
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'prepared') {
      info = m; show('editor'); buildUI(); requestRender();
    } else if (m.type === 'image') {
      const id = new ImageData(new Uint8ClampedArray(m.buf), info.w, info.h);
      fg.getContext('2d').putImageData(id, 0, 0);
      top = m.top; busy = false; $('busy').classList.remove('show');
      drawPreview();
      if (dirty) { dirty = false; requestRender(); }
    } else if (m.type === 'error') {
      busy = false; $('busy').classList.remove('show');
      showErr('ประมวลผลไม่สำเร็จ: ' + m.message);
    }
  };
}
function requestRender() {
  if (!worker || !info) return;
  if (busy) { dirty = true; return; }
  busy = true;
  const rkey = RETOUCH_KEYS.map((k) => S.p[k]).join('|');
  if (rkey !== lastRKey) $('busy').classList.add('show');
  lastRKey = rkey;
  worker.postMessage({ type: 'render', id: ++reqId, p: { ...S.p } });
}

// ---------- กรอบครอป ----------
function curType() { const t = TYPES[S.type]; return S.type === 'custom' ? { ...t, w: S.custom.w, h: S.custom.h } : t; }
function frameFor(t, extra = {}) {
  const g = info.geo;
  const headH = Math.max(10, g.chin[1] - top);
  const f = { ...S.f, ...extra };
  const ch = headH / (t.head * (1 + f.zoom)), cw = ch * t.w / t.h;
  const dx = f.dx * (S.flip ? -1 : 1);
  return { cx: g.cx + dx * cw, cy: top - t.top * ch + ch / 2 + f.dy * ch, cw, ch, angle: S.straight ? g.angle : 0 };
}

// วาดรูปผลลัพธ์ลง canvas ขนาด W×H
function renderTo(ctx, W, H, t, opts = {}) {
  const fr = frameFor(t, opts.f);
  ctx.save();
  if (opts.before) { ctx.fillStyle = '#888'; ctx.fillRect(0, 0, W, H); }
  else if (S.grad) {
    const g = ctx.createRadialGradient(W / 2, H * 0.38, 0, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    g.addColorStop(0, mix(S.bg, '#ffffff', 0.22)); g.addColorStop(1, mix(S.bg, '#000000', 0.1));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  } else { ctx.fillStyle = S.bg; ctx.fillRect(0, 0, W, H); }
  const s = H / fr.ch;
  ctx.translate(W / 2, H / 2); ctx.scale(s, s);
  if (S.flip) ctx.scale(-1, 1);
  ctx.rotate(-fr.angle);
  ctx.translate(-fr.cx, -fr.cy);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(opts.before ? srcCanvas : fg, 0, 0);
  ctx.restore();
  return fr;
}
function mix(a, b, t) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const c = [16, 8, 0].map((sh) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// ---------- ตัวอย่างบนจอ ----------
function drawPreview() {
  if (!info || !fg) return;
  const t = curType();
  const maxW = Math.min(300, $('editor').clientWidth - 60), maxH = 380;
  let cw = maxW, ch = cw * t.h / t.w; if (ch > maxH) { ch = maxH; cw = ch * t.w / t.h; }
  const pv = $('pv'), c = $('pvc'), dpr = window.devicePixelRatio || 1;
  pv.style.width = cw + 'px'; pv.style.height = ch + 'px';
  c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
  const ctx = c.getContext('2d');
  const fr = renderTo(ctx, c.width, c.height, t, { before: showBefore });
  if (S.guides && !showBefore) {
    ctx.save(); ctx.setLineDash([5 * dpr, 4 * dpr]); ctx.lineWidth = dpr; ctx.strokeStyle = 'rgba(255,255,255,.85)';
    const yTop = t.top * c.height, yChin = (t.top + t.head * (1 + S.f.zoom)) * c.height;
    for (const y of [yTop, yChin]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(c.width, y); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(c.width / 2, 0); ctx.lineTo(c.width / 2, c.height); ctx.stroke();
    ctx.restore();
  }
  $('pvInfo').textContent = t.digital ? `${t.digital}×${t.digital} พิกเซล` : `${t.w}×${t.h} ซม.` + (S.guides ? ' · เส้นประ: ปลายผม / คาง' : '');
  $('warnBody').classList.toggle('hidden', !(fr.cy + fr.ch / 2 > info.h + 4));
}

// ---------- สร้างหน้าจอควบคุม ----------
function buildUI() {
  const types = $('types'); types.innerHTML = '';
  for (const [k, t] of Object.entries(TYPES)) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.k = k;
    b.innerHTML = `${t.label}<small>${t.sub}</small>`;
    b.onclick = () => applyType(k); types.appendChild(b);
  }
  const styles = $('styles'); styles.innerHTML = '';
  for (const [k, s] of Object.entries(STYLES)) {
    const b = document.createElement('button'); b.className = 'chip'; b.dataset.k = k;
    b.innerHTML = `${s.label}<small>${s.sub}</small>`;
    b.onclick = () => applyStyle(k); styles.appendChild(b);
  }
  const bgs = $('bgs'); bgs.innerHTML = '';
  for (const b of BGS) {
    const e = document.createElement('button'); e.className = 'sw'; e.style.background = b.c; e.title = b.n; e.setAttribute('aria-label', 'พื้น' + b.n);
    e.dataset.c = b.c; e.onclick = () => { S.bg = b.c; syncUI(); drawPreview(); }; bgs.appendChild(e);
  }
  const cp = document.createElement('input'); cp.type = 'color'; cp.value = S.bg; cp.title = 'เลือกสีเอง';
  cp.style.cssText = 'width:44px;height:40px;border:0;background:none;padding:0';
  cp.oninput = () => { S.bg = cp.value; syncUI(); drawPreview(); }; bgs.appendChild(cp);

  makeSliders($('slRetouch'), RETOUCH.map(([k, l, h]) => [k, l, h, 0, 1]), S.p, true);
  makeSliders($('slLight'), LIGHT, S.p, false);
  makeSliders($('slFrame'), FRAME, S.f, null);
  applyType(S.type, true);
  applyStyle(S.style, true);
  renderSheetOpts();
}

function makeSliders(host, defs, obj, heavy) {
  host.innerHTML = '';
  for (const [k, label, hint, min, max] of defs) {
    const d = document.createElement('div'); d.className = 'sl';
    d.innerHTML = `<label>${label}<span id="v_${k}"></span></label><input id="s_${k}" type="range" min="${min}" max="${max}" step="0.01">` + (hint ? `<div class="hint">${hint}</div>` : '');
    host.appendChild(d);
    const r = d.querySelector('input');
    const fmt = () => { $('v_' + k).textContent = (min < 0 ? (obj[k] > 0 ? '+' : '') : '') + Math.round(obj[k] * 100) + (min < 0 ? '' : '%'); };
    r.oninput = () => {
      obj[k] = +r.value; fmt();
      if (heavy === null) drawPreview();            // ตำแหน่ง: วาดใหม่ทันที
      else if (heavy === false) requestRender();     // แสง: เร็ว คำนวณใหม่ทันที
    };
    if (heavy) r.onchange = () => requestRender();   // รีทัช: คำนวณตอนปล่อยนิ้ว
    r._sync = () => { r.value = obj[k]; fmt(); };
  }
}

function syncUI() {
  document.querySelectorAll('#types .chip').forEach((b) => b.classList.toggle('on', b.dataset.k === S.type));
  document.querySelectorAll('#styles .chip').forEach((b) => b.classList.toggle('on', b.dataset.k === S.style));
  document.querySelectorAll('#bgs .sw').forEach((b) => b.classList.toggle('on', b.dataset.c.toLowerCase() === S.bg.toLowerCase()));
  document.querySelectorAll('input[type=range]').forEach((r) => r._sync && r._sync());
  $('grad').checked = S.grad; $('straight').checked = S.straight; $('guides').checked = S.guides;
  $('customBox').classList.toggle('hidden', S.type !== 'custom');
  $('typeNote').textContent = TYPES[S.type].note || '';
  $('flipHint').textContent = S.flip ? 'กลับด้านแล้ว ตัวหนังสือบนเสื้อควรอ่านได้ปกติ' : 'ถ้าตัวหนังสือบนเสื้อกลับด้าน กด "กลับด้านซ้าย-ขวา"';
}

function applyType(k, silent) {
  S.type = k; localStorage.setItem('jp.type', k);
  const t = TYPES[k];
  if (t.bg) S.bg = t.bg;
  S.grad = !!t.grad;
  S.f = { zoom: 0, dx: 0, dy: 0 };
  makeSliders($('slFrame'), FRAME, S.f, null);
  syncUI(); renderSheetOpts();
  if (!silent) drawPreview();
}
function applyStyle(k, silent) {
  S.style = k; localStorage.setItem('jp.style', k);
  Object.assign(S.p, STYLES[k].p);
  syncUI();
  if (!silent) requestRender();
}

// ---------- แผ่นพิมพ์ ----------
const PAGE = { w: 10.16, h: 15.24 }; // 4×6 นิ้ว
function bestOrient(items) {
  const a = packSheet(PAGE.w, PAGE.h, items), b = packSheet(PAGE.h, PAGE.w, items);
  return b.length > a.length ? { W: PAGE.h, H: PAGE.w, placed: b } : { W: PAGE.w, H: PAGE.h, placed: a };
}
function sheetItems(mode) {
  const t = curType();
  if (mode === 'mix') {
    const t2 = TYPES.job2, t1 = TYPES.job1;
    return [{ w: t2.w, h: t2.h, count: 2, t: t2 }, { w: t1.w, h: t1.h, count: 40, t: t1 }];
  }
  const n = Math.max(maxFit(PAGE.w, PAGE.h, t.w, t.h), maxFit(PAGE.h, PAGE.w, t.w, t.h));
  return [{ w: t.w, h: t.h, count: n, t }];
}
function renderSheetOpts() {
  const host = $('sheetOpts'); if (!host) return;
  const t = curType();
  if (t.digital) { host.innerHTML = '<div class="note">รูปแบบนี้เป็นไฟล์สำหรับใช้ออนไลน์ ใช้ปุ่ม "รูปเดี่ยว"</div>'; $('btnSheet').disabled = true; return; }
  $('btnSheet').disabled = false;
  const full = bestOrient(sheetItems('full')).placed.length;
  const mix = bestOrient(sheetItems('mix')).placed;
  const n2 = mix.filter((p) => p.idx === 0).length, n1 = mix.filter((p) => p.idx === 1).length;
  host.innerHTML = `<div class="chips">
    <button class="chip ${S.sheet === 'full' ? 'on' : ''}" data-m="full">ขนาดนี้เต็มแผ่น<small>${t.w}×${t.h} ซม. ${full} รูป</small></button>
    <button class="chip ${S.sheet === 'mix' ? 'on' : ''}" data-m="mix">ชุดสมัครงาน<small>2 นิ้ว ${n2} + 1 นิ้ว ${n1} รูป</small></button></div>`;
  host.querySelectorAll('.chip').forEach((b) => (b.onclick = () => { S.sheet = b.dataset.m; renderSheetOpts(); }));
}

// ---------- ส่งออก ----------
async function toJpeg(canvas, dpi, q = 0.95) {
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', q));
  const bytes = setJpegDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
  return new Blob([bytes], { type: 'image/jpeg' });
}
function cmToPx(cm, dpi) { return Math.round(cm / 2.54 * dpi); }

async function exportSingle() {
  const t = curType();
  let W, H, dpi;
  if (t.digital) { W = H = t.digital; dpi = 300; }
  else {
    // ความละเอียดตามที่รูปต้นทางมี อยู่ระหว่าง 300–600 dpi
    const fr = frameFor(t);
    dpi = Math.max(300, Math.min(600, Math.floor(fr.ch / (t.h / 2.54) / 50) * 50));
    W = cmToPx(t.w, dpi); H = cmToPx(t.h, dpi);
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  renderTo(c.getContext('2d'), W, H, t);
  const blob = await toJpeg(c, dpi);
  const name = `job-photo-${S.type === 'custom' ? `${t.w}x${t.h}cm` : S.type}.jpg`;
  const kb = Math.round(blob.size / 1024);
  let meta = t.digital ? `${W}×${H} พิกเซล · ${kb} KB` : `${t.w}×${t.h} ซม. · ${W}×${H} พิกเซล (${dpi} dpi) · ${kb} KB`;
  if (S.type === 'ocsc') meta += kb >= 40 ? ' · ผ่านเกณฑ์ไฟล์ไม่น้อยกว่า 40 KB' : ' · ไฟล์เล็กกว่า 40 KB';
  openModal('รูปเดี่ยวพร้อมแล้ว', blob, name, meta);
}

async function exportSheet() {
  const mode = S.sheet, items = sheetItems(mode), lay = bestOrient(items), dpi = 300;
  const W = cmToPx(lay.W, dpi), H = cmToPx(lay.H, dpi);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  const tiles = items.map((it) => {
    const tc = document.createElement('canvas'); tc.width = cmToPx(it.w, dpi); tc.height = cmToPx(it.h, dpi);
    renderTo(tc.getContext('2d'), tc.width, tc.height, it.t, { f: it.t === curType() ? {} : { zoom: S.f.zoom } });
    return tc;
  });
  ctx.strokeStyle = '#c8c8c8'; ctx.lineWidth = 1;
  for (const p of lay.placed) {
    const x = cmToPx(p.x, dpi), y = cmToPx(p.y, dpi), tc = tiles[p.idx];
    ctx.drawImage(tc, x, y);
    ctx.strokeRect(x - 1.5, y - 1.5, tc.width + 3, tc.height + 3); // เส้นตัด
  }
  ctx.fillStyle = '#9a9a9a'; ctx.font = `${Math.round(dpi * 0.09)}px sans-serif`;
  ctx.fillText('พิมพ์ขนาด 4×6 นิ้ว (10.2×15.2 ซม.) แบบ 100% ไม่ย่อขยาย', cmToPx(0.3, dpi), H - cmToPx(0.12, dpi));
  const blob = await toJpeg(c, dpi, 0.93);
  const n = lay.placed.length;
  openModal('แผ่นพิมพ์พร้อมแล้ว', blob, `job-photo-sheet-4x6.jpg`, `แผ่น 4×6 นิ้ว ${n} รูป · ${W}×${H} พิกเซล (300 dpi) · ${Math.round(blob.size / 1024)} KB · สั่งพิมพ์ขนาด 4×6 ไม่ย่อขยาย`);
}

let curFile = null, curUrl = null;
function openModal(title, blob, name, meta) {
  if (curUrl) URL.revokeObjectURL(curUrl);
  curFile = new File([blob], name, { type: 'image/jpeg' });
  curUrl = URL.createObjectURL(blob);
  $('mTitle').textContent = title; $('mImg').src = curUrl; $('mMeta').textContent = meta;
  $('mDl').href = curUrl; $('mDl').download = name;
  const canShare = navigator.canShare && navigator.canShare({ files: [curFile] });
  $('mShare').classList.toggle('hidden', !canShare);
  $('modal').classList.remove('hidden');
}
$('mShare').onclick = async () => { try { await navigator.share({ files: [curFile] }); } catch (e) { /* ผู้ใช้กดยกเลิก */ } };
$('mClose').onclick = () => $('modal').classList.add('hidden');
$('modal').onclick = (e) => { if (e.target === $('modal')) $('modal').classList.add('hidden'); };

// ---------- ปุ่มต่าง ๆ ----------
$('btnPick').onclick = () => $('file').click();
$('btnNew').onclick = () => { $('file').value = ''; $('file').click(); };
$('file').onchange = (e) => { const f = e.target.files && e.target.files[0]; if (f) openFile(f); };
$('btnFlip').onclick = () => { S.flip = !S.flip; syncUI(); drawPreview(); };
const before = (v) => () => { showBefore = v; drawPreview(); };
$('btnBefore').addEventListener('pointerdown', before(true));
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('btnBefore').addEventListener(ev, before(false));
$('btnBefore').addEventListener('contextmenu', (e) => e.preventDefault());
$('grad').onchange = (e) => { S.grad = e.target.checked; drawPreview(); };
$('straight').onchange = (e) => { S.straight = e.target.checked; drawPreview(); };
$('guides').onchange = (e) => { S.guides = e.target.checked; drawPreview(); };
$('cw').onchange = $('ch').onchange = () => {
  S.custom.w = Math.max(1, Math.min(20, +$('cw').value || 2.5)); S.custom.h = Math.max(1, Math.min(20, +$('ch').value || 3));
  renderSheetOpts(); drawPreview();
};
$('btnSingle').onclick = () => exportSingle().catch((e) => alert('บันทึกไม่สำเร็จ: ' + e.message));
$('btnSheet').onclick = () => exportSheet().catch((e) => alert('บันทึกไม่สำเร็จ: ' + e.message));
$('btnReset').onclick = () => { applyStyle(S.style); S.f = { zoom: 0, dx: 0, dy: 0 }; makeSliders($('slFrame'), FRAME, S.f, null); syncUI(); drawPreview(); };

// ลากบนรูปเพื่อเลื่อน
(() => {
  const pv = $('pv'); let st = null;
  pv.addEventListener('pointerdown', (e) => { st = { x: e.clientX, y: e.clientY, dx: S.f.dx, dy: S.f.dy }; pv.setPointerCapture(e.pointerId); });
  pv.addEventListener('pointermove', (e) => {
    if (!st) return;
    const r = pv.getBoundingClientRect();
    S.f.dx = Math.max(-0.2, Math.min(0.2, st.dx - (e.clientX - st.x) / r.width));
    S.f.dy = Math.max(-0.2, Math.min(0.2, st.dy - (e.clientY - st.y) / r.height));
    syncUI(); drawPreview();
  });
  const end = () => { st = null; };
  pv.addEventListener('pointerup', end); pv.addEventListener('pointercancel', end);
})();
window.addEventListener('resize', () => drawPreview());

const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (!standalone && /iPhone|iPad|iPod/.test(navigator.userAgent)) $('installTip').classList.remove('hidden');

// สำหรับทดสอบอัตโนมัติ
window.__jp = { S, TYPES, STYLES, openFile, exportSingle, exportSheet, get info() { return info; } };
