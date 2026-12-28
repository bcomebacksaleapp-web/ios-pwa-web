// app.js — หน้าจอและการวาดผลลัพธ์
import { setJpegDpi, packSheet, maxFit } from './proc.js';
import { META, PH, live, loadAll, addPhoto, saveMeta, removePhoto, Sync, onSync } from './library.js';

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
  natural: { label: 'ธรรมชาติ', sub: 'แต่งน้อย', p: { spots: 0.45, skin: 0.1, faceLight: 0.1, shirt: 0.35, hair: 0.3, texture: 1, autoLight: 0.8, bright: 0, warm: 0, even: 0, contrast: 0.03, sat: 0.04 } },
  neat: { label: 'สุภาพเรียบร้อย', sub: 'แนะนำ', p: { spots: 0.6, skin: 0.18, faceLight: 0.2, shirt: 0.5, hair: 0.5, texture: 1, autoLight: 1, bright: 0, warm: 0, even: 0, contrast: 0.06, sat: 0.08 } },
  studio: { label: 'สตูดิโอ สว่างใส', sub: 'แต่งมาก', p: { spots: 0.8, skin: 0.3, faceLight: 0.35, shirt: 0.65, hair: 0.65, texture: 1, autoLight: 1, bright: 0.1, warm: 0.05, even: 0, contrast: 0.1, sat: 0.1 } },
  none: { label: 'ไม่แต่ง', sub: 'แค่ตัดพื้นหลัง', p: { spots: 0, skin: 0, faceLight: 0, shirt: 0, hair: 0, texture: 0, autoLight: 0, bright: 0, warm: 0, even: 0, contrast: 0, sat: 0 } },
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
const RETOUCH_KEYS = [...RETOUCH.map((r) => r[0]), 'texture'];

// ---------- สถานะ ----------
const S = {
  type: localStorage.getItem('jp.type') || 'job1',
  style: localStorage.getItem('jp.style') || 'neat',
  bg: TYPES[localStorage.getItem('jp.type') || 'job1'].bg,
  grad: false, flip: false, straight: true, guides: true,
  p: { ...STYLES.neat.p },
  f: { zoom: 0, dx: 0, dy: 0 },
  custom: { w: 2.5, h: 3.0 },
  sheet: 'full', page: localStorage.getItem('jp.page') || '4x6',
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
  const vision = await import('./vendor/vision_bundle.js');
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
let cur = null, lastSaved = '', openTok = 0, pendingFront = null;
// รูปจากกล้องหน้า: iPhone บันทึกชื่อเลนส์ว่า "front camera" ไว้ในข้อมูลรูป
async function isFrontCamera(file) {
  try {
    const buf = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
    let txt = ''; for (let i = 0; i < buf.length; i++) { const c = buf[i]; txt += c >= 32 && c < 127 ? String.fromCharCode(c) : ' '; }
    return /front camera|FrontCamera|front TrueDepth/i.test(txt);
  } catch (e) { return false; }
}
async function openFile(file) {
  $('err').classList.add('hidden');
  show('loading'); setLoad('กำลังเปิดรูป...', 0.02);
  try {
    pendingFront = await isFrontCamera(file);
    const url = URL.createObjectURL(file);
    const img = new Image(); img.src = url; await img.decode();
    URL.revokeObjectURL(url);
    const id = await addPhoto(img); // เก็บเข้าคลังในเครื่อง + คิวซิงก์
    await openItem(id);
  } catch (err) {
    console.error(err); show('start');
    showErr((err && (err.message || String(err))) || 'เปิดรูปไม่สำเร็จ');
  }
}
async function openItem(id) {
  const tok = ++openTok;
  cur = id; localStorage.setItem('jp.cur', id); renderLib();
  $('err').classList.add('hidden');
  show('loading'); setLoad('กำลังเปิดรูป...', 0.02);
  try {
    if (!PH[id]) {
      setLoad('กำลังโหลดรูปจาก cloud...', 0.05);
      await Sync.pull(id).catch(() => false);
      if (!PH[id]) throw new Error('รูปนี้ยังไม่มีในเครื่องนี้ ล็อกอินซิงก์ (ปุ่มด้านบนขวา) แล้วลองใหม่');
    }
    const img = new Image(); img.src = PH[id].hi || PH[id].photo; await img.decode();
    if (tok !== openTok) return;
    const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
    srcCanvas = document.createElement('canvas'); srcCanvas.width = w; srcCanvas.height = h;
    const cx = srcCanvas.getContext('2d', { willReadFrequently: true });
    cx.imageSizeSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
    const m = await loadModels();
    if (tok !== openTok) return;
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
    info = null; fg = null;
    startWorker();
    worker.postMessage({ type: 'prepare', rgba, seg, lm, w, h }, [rgba.buffer, ...seg.map((a) => a.buffer)]);
    fg = document.createElement('canvas'); fg.width = w; fg.height = h;
  } catch (err) {
    console.error(err);
    if (tok !== openTok) return;
    show('start');
    showErr((err && (err.message || String(err))) || 'เปิดรูปไม่สำเร็จ');
  }
}

// ---------- คลังรูป + บันทึกค่าที่ปรับ (ซิงก์ข้ามเครื่อง) ----------
function snapshot() {
  return { type: S.type, style: S.style, bg: S.bg, grad: S.grad, flip: S.flip, straight: S.straight, guides: S.guides, p: { ...S.p }, f: { ...S.f }, custom: { ...S.custom }, sheet: S.sheet, page: S.page };
}
function applyState(st) {
  if (st.type && TYPES[st.type]) S.type = st.type;
  if (st.style && STYLES[st.style]) S.style = st.style;
  Object.assign(S.p, st.p || {});
  S.f = { zoom: 0, dx: 0, dy: 0, ...(st.f || {}) };
  makeSliders($('slFrame'), FRAME, S.f, null);
  for (const k of ['bg', 'grad', 'flip', 'straight', 'guides', 'sheet', 'page']) if (st[k] !== undefined) S[k] = st[k];
  if (st.custom) Object.assign(S.custom, st.custom);
  $('cw').value = S.custom.w; $('ch').value = S.custom.h;
  syncUI(); renderSheetOpts();
}
function restoreState() {
  const st = cur && META[cur] && META[cur].st;
  if (st) applyState(st);
  else if (pendingFront !== null) {
    // รูปใหม่: ถ้าถ่ายจากกล้องหน้า กลับด้านให้อัตโนมัติ (จำค่าที่ผู้ใช้เลือกล่าสุด)
    S.flip = pendingFront && localStorage.getItem('jp.frontFlip') !== '0';
    if (cur && META[cur]) META[cur].front = pendingFront;
    syncUI();
  }
  if (S.texture === undefined && S.p.texture === undefined) S.p.texture = 1;
  pendingFront = null;
  lastSaved = JSON.stringify(snapshot());
}
let saveT = 0;
function scheduleSave() { clearTimeout(saveT); saveT = setTimeout(doSave, 900); }
async function doSave() {
  if (!cur || !META[cur] || META[cur].deleted || !info || !fg) return;
  const m = META[cur], st = snapshot(), j = JSON.stringify(st);
  if (j === lastSaved && m.thumb) return;
  if (busy) { scheduleSave(); return; } // รอรูปแต่งเสร็จก่อน รูปย่อจะได้ตรง
  m.st = st; lastSaved = j;
  const t = curType(), c = document.createElement('canvas');
  c.width = 96; c.height = Math.round(96 * t.h / t.w);
  renderTo(c.getContext('2d'), c.width, c.height, t);
  m.thumb = c.toDataURL('image/jpeg', 0.7);
  await saveMeta(cur); renderLib();
}
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function renderLib() {
  const L = live();
  $('libCard').classList.toggle('hidden', !L.length);
  $('lib').innerHTML = L.map((m) => `<button class="th ${m.id === cur ? 'on' : ''}" data-id="${m.id}" title="${esc(m.name)}">${m.thumb && m.thumb.startsWith('data:image/') ? `<img src="${m.thumb}" alt="">` : '<i></i>'}<span>${esc(m.name)}${PH[m.id] ? '' : ' ☁︎'}</span></button>`).join('');
  $('lib').querySelectorAll('.th').forEach((b) => (b.onclick = () => { if (b.dataset.id !== cur || $('editor').classList.contains('hidden')) openItem(b.dataset.id); }));
  $('libNote').textContent = L.length + ' รูป';
}
onSync({
  change(ids) {
    renderLib();
    if (!cur || !ids.includes(cur)) return;
    const m = META[cur];
    if (!m || m.deleted) { cur = null; info = null; show('start'); return; }
    if (info && m.st && JSON.stringify(m.st) !== lastSaved) { applyState(m.st); lastSaved = JSON.stringify(snapshot()); requestRender(); drawPreview(); }
  },
  photo() { renderLib(); },
});

// ---------- เธรดประมวลผล ----------
let reqId = 0, busy = false, dirty = false, lastRKey = '';
function startWorker() {
  if (worker) worker.terminate();
  worker = new Worker('./worker.js', { type: 'module' });
  busy = false; dirty = false; lastRKey = '';
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'prepared') {
      info = m; show('editor'); buildUI(); restoreState(); requestRender();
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
  scheduleSave();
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
  drawMini();
  scheduleSave();
}

// ---------- รูปตัวอย่างลอย (เห็นรูปตลอดตอนเลื่อนดูการตั้งค่า) ----------
const MINI = {
  hidden: localStorage.getItem('jp.miniHidden') === '1',
  w: +localStorage.getItem('jp.miniW') || 120,
  pos: (() => { try { return JSON.parse(localStorage.getItem('jp.miniPos') || 'null'); } catch (e) { return null; } })(),
};
const hdrBottom = () => { const hd = document.querySelector('header'); return hd ? hd.getBoundingClientRect().bottom : 0; };
// วางตำแหน่ง/ขนาดรูปลอย ไม่ให้หลุดจอ
function placeMini() {
  const box = $('mini'), t = curType(), vw = window.innerWidth, vh = window.innerHeight;
  const maxW = Math.min(vw - 16, (vh - hdrBottom() - 24) * t.w / t.h, 480);
  const w = Math.round(Math.max(80, Math.min(maxW, MINI.w))), h = Math.round(w * t.h / t.w);
  let x = MINI.pos ? MINI.pos.x : vw - w - 12, y = MINI.pos ? MINI.pos.y : hdrBottom() + 10;
  x = Math.max(6, Math.min(vw - w - 6, x)); y = Math.max(hdrBottom() + 6, Math.min(vh - h - 14, y));
  box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.width = w + 'px'; box.style.height = h + 'px';
  return { x, y, w, h };
}
function drawMini() {
  const box = $('mini');
  if (!info || !fg || box.classList.contains('hidden')) return;
  const { w, h } = placeMini(), t = curType(), dpr = window.devicePixelRatio || 1;
  const c = $('minic'), cw = Math.round(w * dpr), chh = Math.round(h * dpr);
  if (c.width !== cw || c.height !== chh) { c.width = cw; c.height = chh; }
  renderTo(c.getContext('2d'), c.width, c.height, t, { before: showBefore });
}
function updateMini() {
  const hdr = document.querySelector('header');
  if (hdr) document.documentElement.style.setProperty('--hdr', hdr.getBoundingClientRect().height + 'px');
  const editing = !$('editor').classList.contains('hidden') && !!info;
  let mainVisible = true;
  if (editing) {
    const r = $('pv').getBoundingClientRect(), top = hdrBottom();
    mainVisible = r.bottom > top + 40 && r.top < window.innerHeight - 40;
  }
  const wasHidden = $('mini').classList.contains('hidden');
  $('mini').classList.toggle('hidden', !editing || mainVisible || MINI.hidden);
  $('miniShow').classList.toggle('hidden', !editing || mainVisible || !MINI.hidden);
  if (wasHidden && !$('mini').classList.contains('hidden')) drawMini();
}
window.addEventListener('scroll', updateMini, { passive: true });
window.addEventListener('resize', () => { updateMini(); drawMini(); });
new MutationObserver(updateMini).observe($('editor'), { attributes: true, attributeFilter: ['class'] });
$('miniHide').onclick = (e) => { e.stopPropagation(); MINI.hidden = true; localStorage.setItem('jp.miniHidden', '1'); updateMini(); };
$('miniHide').addEventListener('pointerdown', (e) => e.stopPropagation());
$('miniShow').onclick = () => { MINI.hidden = false; localStorage.setItem('jp.miniHidden', '0'); updateMini(); };
// ลากรูปเพื่อย้าย / ลากมุมล่างซ้ายหรือขวาเพื่อขยายหรือย่อ (จำขนาดและตำแหน่งไว้)
(() => {
  const box = $('mini'); let g = null;
  box.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.miniX')) return;
    const grip = e.target.closest('.grip');
    const r = box.getBoundingClientRect();
    g = { mode: grip ? grip.dataset.side : 'move', x: e.clientX, y: e.clientY, r };
    box.setPointerCapture(e.pointerId); e.preventDefault();
  });
  box.addEventListener('pointermove', (e) => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, t = curType(), ar = t.w / t.h;
    if (g.mode === 'move') { MINI.pos = { x: g.r.left + dx, y: g.r.top + dy }; placeMini(); return; }
    // ลากมุมขวาไปทางขวา/ลง = ใหญ่ขึ้น, มุมซ้ายไปทางซ้าย/ลง = ใหญ่ขึ้น
    const grow = ((g.mode === 'r' ? dx : -dx) + dy * ar) / 2;
    MINI.w = g.r.width + grow;
    const w = Math.max(80, MINI.w);
    MINI.pos = { x: g.mode === 'r' ? g.r.left : g.r.right - w, y: g.r.top };
    drawMini();
  });
  const end = () => {
    if (!g) return; g = null;
    const r = box.getBoundingClientRect();
    MINI.w = r.width; MINI.pos = { x: r.left, y: r.top };
    localStorage.setItem('jp.miniW', String(Math.round(MINI.w)));
    localStorage.setItem('jp.miniPos', JSON.stringify(MINI.pos));
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
})();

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
  $('texture').checked = !!S.p.texture;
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
const PAGES = {
  '4x6': { w: 10.16, h: 15.24, label: '4×6 นิ้ว', file: '4x6', foot: 'พิมพ์ขนาด 4×6 นิ้ว (10.2×15.2 ซม.) แบบ 100% ไม่ย่อขยาย' },
  a4: { w: 21.0, h: 29.7, label: 'A4', file: 'A4', foot: 'พิมพ์ลงกระดาษ A4 แบบ 100% (Actual size) ไม่ย่อให้พอดีหน้า' },
};
const pageOf = () => PAGES[S.page] || PAGES['4x6'];
function bestOrient(items) {
  const P = pageOf(), a = packSheet(P.w, P.h, items), b = packSheet(P.h, P.w, items);
  return b.length > a.length ? { W: P.h, H: P.w, placed: b } : { W: P.w, H: P.h, placed: a };
}
function sheetItems(mode) {
  const t = curType();
  if (mode === 'mix') {
    const t2 = TYPES.job2, t1 = TYPES.job1, t15 = TYPES.card15;
    if (S.page === 'a4') return [{ w: t2.w, h: t2.h, count: 4, t: t2 }, { w: t15.w, h: t15.h, count: 4, t: t15 }, { w: t1.w, h: t1.h, count: 80, t: t1 }];
    return [{ w: t2.w, h: t2.h, count: 2, t: t2 }, { w: t1.w, h: t1.h, count: 40, t: t1 }];
  }
  const P = pageOf(), n = Math.max(maxFit(P.w, P.h, t.w, t.h), maxFit(P.h, P.w, t.w, t.h));
  return [{ w: t.w, h: t.h, count: n, t }];
}
function renderSheetOpts() {
  const host = $('sheetOpts'); if (!host) return;
  const t = curType();
  if (t.digital) { host.innerHTML = '<div class="note">รูปแบบนี้เป็นไฟล์สำหรับใช้ออนไลน์ ใช้ปุ่ม "รูปเดี่ยว"</div>'; $('btnSheet').disabled = true; return; }
  $('btnSheet').disabled = false;
  $('btnSheet').textContent = 'แผ่นพิมพ์ ' + pageOf().label;
  const full = bestOrient(sheetItems('full')).placed.length;
  const mixItems = sheetItems('mix'), mix = bestOrient(mixItems).placed;
  const cnt = mixItems.map((it, i) => [it.t, mix.filter((p) => p.idx === i).length]).filter((x) => x[1]);
  const nm = (tt) => (tt === TYPES.job2 ? '2 นิ้ว' : tt === TYPES.card15 ? '1.5 นิ้ว' : '1 นิ้ว');
  host.innerHTML = `<div class="chips" style="margin-bottom:8px">${Object.entries(PAGES).map(([k, P]) => `<button class="chip ${S.page === k ? 'on' : ''}" data-p="${k}">กระดาษ ${P.label}</button>`).join('')}</div>
    <div class="chips">
    <button class="chip ${S.sheet === 'full' ? 'on' : ''}" data-m="full">ขนาดนี้เต็มแผ่น<small>${t.w}×${t.h} ซม. ${full} รูป</small></button>
    <button class="chip ${S.sheet === 'mix' ? 'on' : ''}" data-m="mix">ชุดสมัครงาน<small>${cnt.map(([tt, n]) => nm(tt) + ' ' + n).join(' + ')} รูป</small></button></div>`;
  host.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { S.sheet = b.dataset.m; renderSheetOpts(); scheduleSave(); }));
  host.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => { S.page = b.dataset.p; localStorage.setItem('jp.page', S.page); renderSheetOpts(); scheduleSave(); }));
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
  const P = pageOf();
  ctx.fillText(P.foot, cmToPx(0.3, dpi), H - cmToPx(0.12, dpi));
  const blob = await toJpeg(c, dpi, 0.93);
  const n = lay.placed.length;
  openModal('แผ่นพิมพ์พร้อมแล้ว', blob, `job-photo-sheet-${P.file}.jpg`, `แผ่น ${P.label} ${n} รูป · ${W}×${H} พิกเซล (300 dpi) · ${Math.round(blob.size / 1024)} KB · ${P.foot}`);
}

// ไฟล์สำหรับเว็บสมัครงาน: กำหนดความกว้าง (px) และขนาดไฟล์สูงสุด (KB)
async function exportOnline() {
  const t = curType();
  const W = Math.max(150, Math.min(2000, Math.round(+$('onW').value || 600))), kb = Math.max(20, Math.min(5000, +$('onKB').value || 200));
  localStorage.setItem('jp.onW', W); localStorage.setItem('jp.onKB', kb);
  const H = t.digital ? W : Math.round(W * t.h / t.w);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  renderTo(c.getContext('2d'), W, H, t);
  let q = 0.95, blob = await toJpeg(c, 300, q);
  while (blob.size > kb * 1024 && q > 0.36) { q -= 0.05; blob = await toJpeg(c, 300, q); }
  const size = Math.round(blob.size / 1024);
  let meta = `${W}×${H} พิกเซล · ${size} KB`;
  if (blob.size > kb * 1024) meta += ' · ยังเกินที่ตั้งไว้ ลดความกว้างลง';
  if (S.type === 'ocsc' && size < 40) meta += ' · ก.พ. ต้องไม่น้อยกว่า 40 KB เพิ่มความกว้างหรือ KB';
  openModal('ไฟล์สมัครออนไลน์พร้อมแล้ว', blob, `job-photo-online-${W}x${H}.jpg`, meta);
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
$('btnFlip').onclick = () => {
  S.flip = !S.flip;
  if (cur && META[cur] && META[cur].front) localStorage.setItem('jp.frontFlip', S.flip ? '1' : '0');
  syncUI(); drawPreview();
};
const before = (v) => () => { showBefore = v; drawPreview(); };
$('btnBefore').addEventListener('pointerdown', before(true));
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('btnBefore').addEventListener(ev, before(false));
$('btnBefore').addEventListener('contextmenu', (e) => e.preventDefault());
$('texture').onchange = (e) => { S.p.texture = e.target.checked ? 1 : 0; requestRender(); };
$('grad').onchange = (e) => { S.grad = e.target.checked; drawPreview(); };
$('straight').onchange = (e) => { S.straight = e.target.checked; drawPreview(); };
$('guides').onchange = (e) => { S.guides = e.target.checked; drawPreview(); };
$('cw').onchange = $('ch').onchange = () => {
  S.custom.w = Math.max(1, Math.min(20, +$('cw').value || 2.5)); S.custom.h = Math.max(1, Math.min(20, +$('ch').value || 3));
  renderSheetOpts(); drawPreview();
};
$('btnSingle').onclick = () => exportSingle().catch((e) => alert('บันทึกไม่สำเร็จ: ' + e.message));
$('btnSheet').onclick = () => exportSheet().catch((e) => alert('บันทึกไม่สำเร็จ: ' + e.message));
$('btnOnline').onclick = () => exportOnline().catch((e) => alert('บันทึกไม่สำเร็จ: ' + e.message));
$('onW').value = localStorage.getItem('jp.onW') || 600; $('onKB').value = localStorage.getItem('jp.onKB') || 200;
$('btnDel').onclick = async () => {
  if (!cur || !confirm('ลบรูปนี้ทั้งในเครื่องนี้และบน cloud?')) return;
  await removePhoto(cur); cur = null; info = null; localStorage.removeItem('jp.cur'); show('start'); renderLib();
};
$('syncChip').onclick = () => Sync.openDialog();
$('syncClose').onclick = () => $('syncModal').classList.add('hidden');
$('syncModal').onclick = (e) => { if (e.target === $('syncModal')) $('syncModal').classList.add('hidden'); };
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

// เปิดแอป: โหลดคลังรูป เริ่มซิงก์ แล้วเปิดรูปล่าสุดที่ทำค้างไว้
(async () => {
  try { await loadAll(); } catch (e) { console.error(e); }
  renderLib(); Sync.ui();
  if (location.protocol === 'https:' || location.hostname === 'localhost') Sync.init();
  const want = localStorage.getItem('jp.cur');
  if (want && META[want] && !META[want].deleted && PH[want]) openItem(want);
})();

// สำหรับทดสอบอัตโนมัติ
window.__jp = { S, TYPES, STYLES, openFile, openItem, exportSingle, exportSheet, exportOnline, META, get info() { return info; }, get cur() { return cur; } };
