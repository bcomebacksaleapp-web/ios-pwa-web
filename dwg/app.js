// app.js — DWG Viewer: library, viewer, measuring tools and Firestore sync.
import { Renderer, SnapIndex, FONT, FONTS, fontsChanged } from './draw.js';
import { diffScenes, drawChanges, buildReport, areaText } from './compare.js';
import { pickEntity, entityProps, entityBox, drawEntity } from './select.js';
import { drawMarkup, hitMarkup, isMarkup, MK_KINDS } from './markup.js';
import { frameBox, findSheets, renderSheet, makePdf } from './export.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IN_FRAME = (() => { try { return self !== top; } catch (e) { return true; } })();
const IN_ARTIFACT = IN_FRAME || /claude|anthropic/.test(location.hostname);
let toastT;
function toast(msg, ms = 2600) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms); }
const now = () => Date.now();
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 7);
const fmtN = (v, d) => (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtSize = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
const fmtDate = t => t ? new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' + new Date(t).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '—';
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------------- units ---------------- */
const U = { 0: { l: 'หน่วย', f: 0 }, 1: { l: 'in', f: 0.0254 }, 2: { l: 'ft', f: 0.3048 }, 4: { l: 'mm', f: 0.001 }, 5: { l: 'cm', f: 0.01 }, 6: { l: 'm', f: 1 }, 7: { l: 'km', f: 1000 }, 10: { l: 'yd', f: 0.9144 }, 14: { l: 'dm', f: 0.1 } };
const unitOf = u => U[u] || U[0];
// measuring scale: a drawing drawn at 1:2 inside the file needs ×0.5 to read true lengths
// each measurement keeps the scale it was made with; new ones use the file's current scale
let KO = null;
const MK = () => (KO != null ? KO : V.doc && V.doc.mscale > 0 ? V.doc.mscale : 1);
const mk = m => (m && m.sc > 0 ? m.sc : 1);
function withK(k, fn) { const o = KO; KO = k; try { return fn(); } finally { KO = o; } }
const baseDen = () => (V.doc && V.doc.baseDen > 0 ? V.doc.baseDen : 100);
function scaleName(k) { const d = k * baseDen(); return Math.abs(d - Math.round(d)) < 0.02 * d ? '1:' + Math.round(d) : '×' + fmtN(k, 4); }
function fDist(d, u) {
  d *= MK();
  const x = unitOf(u), dec = u === 4 ? (d < 10 ? 1 : 0) : u === 5 ? 1 : u === 6 || u === 2 || u === 7 ? 3 : 2;
  return { main: fmtN(d, dec) + ' ' + x.l, sub: x.f && u !== 6 ? '= ' + fmtN(d * x.f, 3) + ' m' : '' };
}
function fArea(a, u) {
  a *= MK() * MK();
  const x = unitOf(u);
  if (!x.f) return { main: fmtN(a, 2) + ' หน่วย²', sub: '' };
  const m2 = a * x.f * x.f;
  return { main: fmtN(m2, m2 < 10 ? 3 : 2) + ' m²', sub: u === 6 ? '' : '= ' + fmtN(a, u === 4 ? 0 : 2) + ' ' + x.l + '²' };
}
const angDeg = (a, b) => { let g = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; if (g < 0) g += 360; return g; };
function polyArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; }
function polyLen(p, closed) { let s = 0; for (let i = 1; i < p.length + (closed ? 1 : 0); i++) { const a = p[i - 1], b = p[i % p.length]; s += Math.hypot(b.x - a.x, b.y - a.y); } return s; }

/* ---------------- storage (IndexedDB, memory fallback) ---------------- */
const Store = (() => {
  const mem = { docs: new Map(), blobs: new Map() };
  let dbp = null;
  const open = () => dbp ||= new Promise(res => {
    try {
      const r = indexedDB.open('dwgviewer', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('docs', { keyPath: 'id' }); d.createObjectStore('blobs'); };
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch (e) { res(null); }
  });
  const tx = async (st, mode, fn) => {
    const d = await open();
    if (!d) return fn(null);
    return new Promise((res, rej) => { try { const t = d.transaction(st, mode); const o = t.objectStore(st); let out; Promise.resolve(fn(o)).then(v => out = v); t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); } catch (e) { res(fn(null)); } });
  };
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    async allDocs() { const d = await open(); if (!d) return [...mem.docs.values()]; return new Promise(res => { const out = []; const c = d.transaction('docs').objectStore('docs').openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out.push(x.value); x.continue(); } else res(out); }; c.onerror = () => res(out); }); },
    async putDoc(doc) { mem.docs.set(doc.id, doc); const d = await open(); if (!d) return; await req(d.transaction('docs', 'readwrite').objectStore('docs').put(JSON.parse(JSON.stringify(doc)))); },
    async delDoc(id) { mem.docs.delete(id); mem.blobs.delete(id); const d = await open(); if (!d) return; const t = d.transaction(['docs', 'blobs'], 'readwrite'); t.objectStore('docs').delete(id); t.objectStore('blobs').delete(id); await new Promise(r => { t.oncomplete = r; t.onerror = r; }); },
    async getBlob(id) { if (mem.blobs.has(id)) return mem.blobs.get(id); const d = await open(); if (!d) return null; return req(d.transaction('blobs').objectStore('blobs').get(id)).catch(() => null); },
    async putBlob(id, buf) { mem.blobs.set(id, buf); const d = await open(); if (!d) return; await req(d.transaction('blobs', 'readwrite').objectStore('blobs').put(buf, id)).catch(() => {}); },
    async hasBlob(id) { if (mem.blobs.has(id)) return true; const d = await open(); if (!d) return false; return req(d.transaction('blobs').objectStore('blobs').count(id)).then(n => n > 0).catch(() => false); },
  };
})();
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

/* ---------------- library ---------------- */
const docs = new Map(); // id -> doc
const blobIds = new Set();
async function loadLibrary() {
  for (const d of await Store.allDocs()) { docs.set(d.id, d); if (await Store.hasBlob(d.id)) blobIds.add(d.id); }
  renderLibrary();
}
function renderLibrary() {
  const list = [...docs.values()].filter(d => !d.deleted).sort((a, b) => (b.openedAt || b.addedAt || 0) - (a.openedAt || a.addedAt || 0));
  const html = list.map(d => {
    const here = blobIds.has(d.id), marks = Object.values(d.marks || {}).filter(m => !m.del).length;
    const where = here ? '' : d.hasFile ? '<span class="tag c">บน cloud</span>' : '<span class="tag c">ไฟล์อยู่อีกเครื่อง</span>';
    const cloud = here && d.hasFile ? '<span class="tag">☁︎ ซิงก์ไฟล์</span>' : '';
    return `<div class="item" data-id="${esc(d.id)}"><div class="ic">${esc((d.name.split('.').pop() || 'dwg').toUpperCase().slice(0, 4))}</div>
      <div class="tx"><span class="nm">${esc(d.name)}${where}${cloud}</span><span class="mt">${fmtSize(d.size || 0)} · ${fmtDate(d.openedAt || d.addedAt)}${marks ? ' · วัดไว้ ' + marks + ' จุด' : ''}</span></div>
      ${here || d.hasFile ? `<button class="open" data-act="open">${here ? 'เปิด' : 'โหลด'}</button>` : ''}<button data-act="del" aria-label="ลบ ${esc(d.name)}">✕</button></div>`;
  }).join('');
  $('recent').innerHTML = html || '<div class="empty">ยังไม่มีไฟล์ เปิดไฟล์แรกจากปุ่มด้านบน</div>';
  Sync.ui();
}
$('recent').addEventListener('click', async e => {
  const it = e.target.closest('.item'); if (!it) return;
  const id = it.dataset.id, d = docs.get(id), act = e.target.closest('button')?.dataset.act;
  if (act === 'del') {
    if (pendingDel === id) { pendingDel = null; await removeDoc(id); toast('ลบ ' + d.name + ' แล้ว'); return; }
    pendingDel = id; toast('แตะ ✕ อีกครั้งเพื่อลบ ' + d.name + (Sync.user ? ' (ลบจาก cloud ด้วย)' : '')); setTimeout(() => { if (pendingDel === id) pendingDel = null; }, 3500); return;
  }
  openDoc(id);
});
let pendingDel = null;
async function removeDoc(id) {
  const d = docs.get(id); if (!d) return;
  d.deleted = true; d.updatedAt = now(); blobIds.delete(id);
  await Store.delDoc(id); docs.delete(id);
  Sync.pushDelete(d);
  renderLibrary();
}

/* ---------------- opening files ---------------- */
async function sha(buf) {
  try { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].slice(0, 10).map(b => b.toString(16).padStart(2, '0')).join(''); }
  catch (e) { let h = 2166136261; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += Math.max(1, u.length >> 16)) { h ^= u[i]; h = Math.imul(h, 16777619); } return 'x' + (h >>> 0).toString(16) + u.length.toString(16); }
}
async function addFile(name, buf) {
  const id = await sha(buf);
  let d = docs.get(id);
  if (!d) { d = { id, name, size: buf.byteLength, addedAt: now(), updatedAt: now(), marks: {}, unit: null }; }
  d.name = d.name || name; d.deleted = false;
  docs.set(id, d);
  await Store.putBlob(id, buf); blobIds.add(id);
  await Store.putDoc(d);
  renderLibrary();
  return id;
}
$('file').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  await openFile(f.name, await f.arrayBuffer());
});
async function openFile(name, buf) {
  showBusy('กำลังเปิด ' + name, fmtSize(buf.byteLength));
  try { const id = await addFile(name, buf); await openDoc(id); }
  catch (err) { hideBusy(); toast('เปิดไม่ได้: ' + (err.message || err), 5000); }
}
const drop = $('drop');
['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('over'); }));
['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('over'); }));
drop.addEventListener('drop', async e => { const f = e.dataTransfer.files[0]; if (f) openFile(f.name, await f.arrayBuffer()); });
// PC: drop DWG/DXF files anywhere in the window, also while a drawing is open; the first one opens, the rest go to the library
const isCad = n => /\.(dwg|dxf)$/i.test(n);
let dropT = 0;
const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => {
  if (!hasFiles(e) || e.target.closest?.('#drop')) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
  document.body.classList.add('dropping'); clearTimeout(dropT); dropT = setTimeout(() => document.body.classList.remove('dropping'), 200);
});
document.addEventListener('drop', async e => {
  if (!hasFiles(e) || e.target.closest?.('#drop')) return;
  e.preventDefault(); document.body.classList.remove('dropping');
  const fs = [...e.dataTransfer.files], cad = fs.filter(f => isCad(f.name));
  const first = cad[0] || fs[0]; if (!first) return;
  for (const f of cad.slice(1)) { try { await addFile(f.name, await f.arrayBuffer()); } catch (err) {} }
  if (cad.length > 1) toast(`เพิ่ม ${cad.length - 1} ไฟล์เข้าคลังแบบ`, 2200);
  openFile(first.name, await first.arrayBuffer());
});
// PC: Ctrl+O opens the file picker from any screen
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o' && !document.querySelector('dialog[open]')) { e.preventDefault(); $('file').click(); }
});
$('sample').onclick = async () => {
  try { const r = await fetch('sample.dwg'); if (!r.ok) throw new Error(r.status); openFile('ตัวอย่าง-ผังพื้น.dwg', await r.arrayBuffer()); }
  catch (e) { toast('โหลดไฟล์ตัวอย่างไม่ได้'); }
};

/* ---------------- parser worker ---------------- */
let worker = null, jobN = 0;
const jobs = new Map();
function getWorker() {
  if (worker) return worker;
  const u = new URL('parser-worker.js', import.meta.url), q = new URLSearchParams(location.search);
  for (const k of ['lib', 'acad', 'engine']) if (q.get(k)) u.searchParams.set(k, q.get(k)); // local test copies of the engines
  if (IN_ARTIFACT) u.searchParams.set('engine', 'acad'); // the Claude page blocks .wasm downloads, use the JavaScript reader
  worker = new Worker(u, { type: 'module' });
  worker.onmessage = ev => { const m = ev.data, j = jobs.get(m.id); if (!j) return; if (m.stage) { j.stage(m.stage); return; } jobs.delete(m.id); m.ok ? j.ok(m.scene) : j.no(new Error(m.error)); };
  worker.onerror = ev => { for (const j of jobs.values()) j.no(new Error('worker: ' + (ev.message || 'load failed'))); jobs.clear(); worker = null; };
  return worker;
}
function parse(name, buf, stage) {
  return new Promise((ok, no) => { const id = ++jobN; jobs.set(id, { ok, no, stage }); getWorker().postMessage({ id, name, buf }, [buf]); });
}
const STAGE = { engine: 'กำลังเตรียมตัวอ่าน DWG (ครั้งแรกต้องโหลดราว 3 MB)', parse: 'กำลังอ่านไฟล์', retry: 'ลองอ่านอีกครั้งด้วยตัวอ่านสำรอง', scene: 'กำลังเตรียมภาพ' };
function showBusy(t, s) { $('busyT').textContent = t; $('busyS').textContent = s || ''; $('busy').hidden = false; $('viewer').hidden = false; $('home').hidden = true; }
function hideBusy() { $('busy').hidden = true; }
function errText(m) {
  if (/not-cad/.test(m)) return 'ไฟล์นี้ไม่ใช่ DWG หรือ DXF';
  if (/read-failed/.test(m)) return 'อ่านไฟล์นี้ไม่ได้ อาจเป็น DWG รุ่นเก่ากว่า R13, ไฟล์เสีย หรือมีรหัสผ่าน';
  if (/fetch|import|NetworkError|Load failed|Aborted|wasm|CompileError/i.test(m)) return 'โหลดตัวอ่าน DWG ไม่ได้ ต้องต่ออินเทอร์เน็ตตอนเปิดครั้งแรก (' + m.slice(0, 80) + ')';
  return m;
}

/* ---------------- viewer state ---------------- */
const cv = $('cv'), ctx = cv.getContext('2d');
const base = document.createElement('canvas'), bctx = base.getContext('2d');
const V = { doc: null, scene: null, R: null, snap: null, hidden: new Set(), cx: 0, cy: 0, s: 1, W: 0, H: 0, dpr: 1, light: lsGet('dwg.light', false), tool: 'pan',
  pending: [], cursor: null, cursorSnap: null, sel: null, hist: [], redo: [], cand: null, moving: null, moveStart: null, lock: lsGet('dwg.lock', true), ortho: lsGet('dwg.ortho', true), baseView: null, needBase: true, gesturing: false, idleT: 0 };

async function openDoc(id) {
  let d = docs.get(id); if (!d) return;
  showBusy('กำลังเปิด ' + d.name, '');
  try {
    let buf = await Store.getBlob(id);
    if (!buf) {
      if (!d.hasFile) throw new Error('ไฟล์นี้อยู่ในอีกเครื่อง เปิดไฟล์เดียวกันจากเครื่องนี้แล้วระยะที่วัดไว้จะขึ้นเอง');
      $('busyS').textContent = 'กำลังโหลดไฟล์จาก cloud';
      buf = await Sync.download(d);
      await Store.putBlob(id, buf); blobIds.add(id);
    }
    const scene = await parse(d.name, buf.slice(0), st => $('busyS').textContent = STAGE[st] || '');
    d = docs.get(id) || d;
    d.openedAt = now(); if (d.unit == null || (!d.unitSet && !d.unit)) d.unit = scene.units || 4; // unitless drawings: assume mm
    await Store.putDoc(d);
    V.doc = d; V.scene = scene; V.R = new Renderer(scene); applyFontMap(); V.snap = new SnapIndex(scene.snaps, scene.extents);
    V.hidden = new Set(d.hidden || scene.layers.filter(l => l.off || l.frozen).map(l => l.name));
    V.pending = []; V.sel = null; V.ent = null; V.cursor = null; V.hist = []; V.redo = []; setTool('pan'); if (!V.propsPinned) { $('props').hidden = true; document.body.classList.remove('props'); }
    $('ttl').textContent = d.name;
    hideBusy(); resize();
    if (d.view && d.view.s > 0) { V.cx = d.view.cx; V.cy = d.view.cy; V.s = d.view.s; } else fit();
    redraw(true);
    try { history.pushState({ v: 1 }, ''); } catch (e) {}
    const shown = scene.chunks.length + scene.texts.length;
    if (!shown) toast('ไม่พบเส้นใน Model space แบบนี้อาจวาดไว้ใน Layout', 5000);
    else if (Object.keys(scene.skipped).length) toast('บางอย่างแสดงไม่ได้ ดูในปุ่ม ⓘ', 3000);
    renderLibrary();
  } catch (err) {
    hideBusy(); closeViewer(); toast(errText(err.message || String(err)), 6000);
  }
}
function closeViewer() {
  saveView();
  $('viewer').hidden = true; $('home').hidden = false; endCompare(true);
  V.scene = null; V.R = null; V.snap = null; V.doc = null;
  renderLibrary();
}
$('back').onclick = () => { if (history.state && history.state.v) history.back(); else closeViewer(); };
addEventListener('popstate', () => { if (!$('viewer').hidden) closeViewer(); });
let saveT;
function saveView() { const d = V.doc; if (!d) return; d.view = { cx: V.cx, cy: V.cy, s: V.s }; d.hidden = [...V.hidden]; Store.putDoc(d); }
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(saveView, 800); }

function resize() {
  const r = cv.getBoundingClientRect(); const W = Math.max(1, r.width), H = Math.max(1, r.height);
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  if (W !== V.W || H !== V.H || dpr !== V.dpr) {
    // keep the centre when rotating the phone
    V.W = W; V.H = H; V.dpr = dpr;
    cv.width = base.width = Math.round(W * dpr); cv.height = base.height = Math.round(H * dpr);
    V.needBase = true; redraw();
  }
}
addEventListener('resize', () => { if (!$('viewer').hidden) resize(); });
function fit() {
  const e = V.scene.extents, pad = 0.9;
  const ew = Math.max(e[2] - e[0], 1e-9), eh = Math.max(e[3] - e[1], 1e-9);
  V.s = Math.min(V.W / ew, (V.H - 140) / eh) * pad; V.cx = (e[0] + e[2]) / 2; V.cy = (e[1] + e[3]) / 2;
  V.needBase = true;
}
$('bFit').onclick = () => { fit(); redraw(true); saveSoon(); };
$('bBg').onclick = () => { V.light = !V.light; lsSet('dwg.light', V.light); redraw(true); };

const w2s = (x, y) => ({ x: V.W / 2 + (x - V.cx) * V.s, y: V.H / 2 - (y - V.cy) * V.s });
const s2w = (x, y) => ({ x: V.cx + (x - V.W / 2) / V.s, y: V.cy - (y - V.H / 2) / V.s });

/* ---------------- drawing loop ---------------- */
let raf = 0;
function redraw(full) { if (full) V.needBase = true; if (!raf) raf = requestAnimationFrame(frame); }
function frame() {
  raf = 0; if (!V.R) return;
  document.body.classList.toggle('light', V.light);
  const view = { cx: V.cx, cy: V.cy, s: V.s, W: V.W, H: V.H, dpr: V.dpr };
  const opt = { light: V.light, hidden: V.hidden };
  if (V.needBase) {
    const slow = V.R.lastMs > 28;
    if (V.gesturing && slow && V.baseView) {
      blitTransformed();
      clearTimeout(V.idleT); V.idleT = setTimeout(() => { V.gesturing = false; redraw(true); }, 160);
    } else {
      V.R.draw(bctx, view, { ...opt, fast: V.gesturing && slow });
      V.baseView = { ...view }; V.needBase = false;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0);
      if (V.gesturing) { clearTimeout(V.idleT); V.idleT = setTimeout(() => { V.gesturing = false; redraw(true); }, 160); }
    }
  } else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(base, 0, 0); }
  if (V.cmp) V.cmp.hits = drawChanges(ctx, view, V.cmp.res, { light: V.light, sel: V.cmp.sel, show: V.cmp.show, font: FONT });
  if (V.ent) { ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); drawEntity(ctx, V.ent, w2s, V.light); }
  drawOverlay();
  readout();
}
function blitTransformed() {
  const b = V.baseView, k = V.s / b.s;
  const dx = (V.W / 2) * (1 - k) + (b.cx - V.cx) * V.s, dy = (V.H / 2) * (1 - k) - (b.cy - V.cy) * V.s;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = V.light ? '#ffffff' : '#0d1117'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(base, 0, 0, base.width, base.height, dx * V.dpr, dy * V.dpr, base.width * k, base.height * k);
}

/* ---------------- marks overlay ---------------- */
const MARK = '#ff2d78';
const liveMarks = () => Object.values(V.doc?.marks || {}).filter(m => !m.del).sort((a, b) => a.c - b.c);
function pill(x, y, text, opt = {}) {
  ctx.font = (opt.size || 13) + 'px ' + FONT;
  const w = ctx.measureText(text).width + 14, h = (opt.size || 13) + 10;
  ctx.fillStyle = opt.bg || MARK; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - w / 2, y - h / 2, w, h, 7) : ctx.rect(x - w / 2, y - h / 2, w, h); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y + 0.5);
  return { x: x - w / 2, y: y - h / 2, w, h };
}
let hitBoxes = [];
function drawOverlay() {
  const u = V.doc?.unit ?? 0;
  ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  hitBoxes = [];
  const placed = [];
  let ni = 0;
  V.mkBoxes = [];
  for (const m of [...liveMarks().filter(isMarkup), ...(V.draft ? [V.draft] : [])]) {
    const b = drawMarkup(ctx, m, w2s, V.s, { sel: V.sel === m.id, light: V.light, font: FONT });
    if (m !== V.draft) V.mkBoxes.push({ m, b });
  }
  for (const m of liveMarks()) {
    if (isMarkup(m)) continue;
    const sel = V.sel === m.id;
    const pts = m.pts.map(p => w2s(p.x, p.y));
    if (m.k === 'n') {
      ni++; const p = pts[0];
      ctx.fillStyle = MARK; ctx.beginPath(); ctx.arc(p.x, p.y - 14, 11, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(p.x - 6, p.y - 8); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + 6, p.y - 8); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '600 12px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(ni), p.x, p.y - 14);
      if (m.text) { const t = m.text.length > 26 ? m.text.slice(0, 25) + '…' : m.text; ctx.font = '13px ' + FONT; const w = ctx.measureText(t).width; const b = pill(p.x + 16 + w / 2 + 7, p.y - 14, t, { bg: sel ? MARK : 'rgba(20,24,30,.85)' }); hitBoxes.push({ id: m.id, ...b }); }
      hitBoxes.push({ id: m.id, x: p.x - 14, y: p.y - 30, w: 28, h: 32 });
      continue;
    }
    if (m.anchor && m.anchor.length === m.pts.length) { // extension lines back to the points that were measured; gone when the line sits on them
      const A = m.anchor.map(p => w2s(p.x, p.y));
      ctx.strokeStyle = V.light ? 'rgba(110,118,129,.85)' : 'rgba(200,206,214,.7)'; ctx.lineWidth = 1; ctx.setLineDash([10, 3, 2, 3]);
      for (let i = 0; i < A.length; i++) {
        const a = A[i], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 3) continue;
        const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x + ux * 6, b.y + uy * 6); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.fillStyle = V.light ? '#6e7681' : '#c8ced6';
      for (let i = 0; i < A.length; i++) { const a = A[i], b = pts[i]; if (Math.hypot(b.x - a.x, b.y - a.y) < 3) continue; ctx.beginPath(); ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.strokeStyle = MARK; ctx.lineWidth = sel ? 3.5 : 2.2;
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (m.k === 'a') ctx.closePath();
    if (m.k === 'a') { ctx.fillStyle = 'rgba(255,45,120,.16)'; ctx.fill(); }
    ctx.stroke();
    ctx.fillStyle = MARK; for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill(); }
    let lx, ly, label;
    if (m.k === 'd') { lx = (pts[0].x + pts[1].x) / 2; ly = (pts[0].y + pts[1].y) / 2 - 14; label = withK(mk(m), () => fDist(Math.hypot(m.pts[1].x - m.pts[0].x, m.pts[1].y - m.pts[0].y), u).main); }
    else { lx = pts.reduce((a, p) => a + p.x, 0) / pts.length; ly = pts.reduce((a, p) => a + p.y, 0) / pts.length; label = withK(mk(m), () => fArea(polyArea(m.pts), u).main); }
    // keep labels readable: move or skip a label that would sit on another one
    ctx.font = '12px ' + FONT; const lw = ctx.measureText(label).width + 14, lh = 22;
    const hits = (x, y) => placed.some(b => x - lw / 2 < b.x + b.w && x + lw / 2 > b.x && y - lh / 2 < b.y + b.h && y + lh / 2 > b.y);
    let ok = sel || !hits(lx, ly);
    if (!ok) for (const dy of [26, -26, 52]) if (!hits(lx, ly + dy)) { ly += dy; ok = true; break; }
    if (ok) { const b = pill(lx, ly, label, { bg: sel ? '#b3004a' : MARK, size: 12 }); placed.push(b); hitBoxes.push({ id: m.id, ...b }); }
    else { const c = pts[pts.length - 1]; hitBoxes.push({ id: m.id, x: c.x - 10, y: c.y - 10, w: 20, h: 20 }); }
  }
  // in-progress measuring
  const P = V.pending.map(p => w2s(p.x, p.y)), CP = V.cand ? V.cand.p : V.cursor, C = CP ? w2s(CP.x, CP.y) : null;
  if (P.length) {
    ctx.strokeStyle = MARK; ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
    ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); if (C) ctx.lineTo(C.x, C.y);
    if (V.tool === 'area' && P.length > 1 && C) ctx.lineTo(P[0].x, P[0].y);
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = MARK; for (const p of P) { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); }
  }
  if (V.ortho && P.length && C && (V.tool === 'dist' || V.tool === 'area')) {
    const L = P[P.length - 1], horiz = Math.abs(C.x - L.x) >= Math.abs(C.y - L.y);
    ctx.strokeStyle = 'rgba(80,200,255,.55)'; ctx.lineWidth = 1; ctx.setLineDash([2, 5]); ctx.beginPath();
    if (horiz) { ctx.moveTo(0, L.y); ctx.lineTo(V.W, L.y); } else { ctx.moveTo(L.x, 0); ctx.lineTo(L.x, V.H); }
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (V.cand) { // a point waiting to be locked
    const q = w2s(V.cand.p.x, V.cand.p.y);
    ctx.fillStyle = 'rgba(255,214,10,.22)'; ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(q.x, q.y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd60a'; ctx.beginPath(); ctx.arc(q.x, q.y, 3, 0, Math.PI * 2); ctx.fill();
  }
  const HC = V.cursor ? w2s(V.cursor.x, V.cursor.y) : null;
  if (HC && V.tool !== 'pan' && !(V.cand && V.aimTouch)) {
    const C = HC, sn = V.cursorSnap;
    ctx.strokeStyle = V.light ? '#000' : '#fff'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(C.x - 22, C.y); ctx.lineTo(C.x - 5, C.y); ctx.moveTo(C.x + 5, C.y); ctx.lineTo(C.x + 22, C.y); ctx.moveTo(C.x, C.y - 22); ctx.lineTo(C.x, C.y - 5); ctx.moveTo(C.x, C.y + 5); ctx.lineTo(C.x, C.y + 22); ctx.stroke();
    if (sn) {
      ctx.strokeStyle = '#ffd60a'; ctx.lineWidth = 2;
      if (sn.t === 3) { ctx.beginPath(); ctx.arc(C.x, C.y, 8, 0, Math.PI * 2); ctx.stroke(); }
      else if (sn.t === 5) { ctx.beginPath(); ctx.moveTo(C.x - 7, C.y - 7); ctx.lineTo(C.x + 7, C.y + 7); ctx.moveTo(C.x + 7, C.y - 7); ctx.lineTo(C.x - 7, C.y + 7); ctx.stroke(); }
      else if (sn.t === 6) { ctx.beginPath(); ctx.moveTo(C.x - 8, C.y + 6); ctx.lineTo(C.x + 8, C.y + 6); ctx.moveTo(C.x - 5, C.y - 6); ctx.lineTo(C.x + 5, C.y + 6); ctx.stroke(); }
      else if (sn.t === 7) { ctx.beginPath(); ctx.moveTo(C.x - 8, C.y + 7); ctx.lineTo(C.x + 8, C.y + 7); ctx.moveTo(C.x - 4, C.y + 7); ctx.lineTo(C.x - 4, C.y - 9); ctx.moveTo(C.x - 4, C.y + 1); ctx.lineTo(C.x + 2, C.y + 1); ctx.lineTo(C.x + 2, C.y + 7); ctx.stroke(); }
      else if (sn.t === 2) { ctx.beginPath(); ctx.moveTo(C.x, C.y - 9); ctx.lineTo(C.x + 9, C.y + 7); ctx.lineTo(C.x - 9, C.y + 7); ctx.closePath(); ctx.stroke(); }
      else ctx.strokeRect(C.x - 7, C.y - 7, 14, 14);
      pill(C.x, C.y + 30, ({ 1: 'ปลายเส้น', 2: 'กึ่งกลาง', 3: 'จุดศูนย์กลาง', 4: 'จุด', 5: 'จุดตัด', 6: 'บนเส้น' })[sn.t] || 'จุด', { bg: 'rgba(0,0,0,.7)', size: 11 });
    }
    if (V.aimTouch && V.finger) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(V.finger.x, V.finger.y); ctx.lineTo(C.x, C.y + 6); ctx.stroke(); ctx.setLineDash([]); }
  }
}

/* ---------------- readout & hints ---------------- */
function hint(t) { const h = $('hint'); h.textContent = t || ''; h.hidden = !t; }
function readout() {
  const r = $('read'), u = V.doc?.unit ?? 0;
  let html = '';
  const sel = V.sel && V.doc?.marks?.[V.sel];
  const CP = V.cand ? V.cand.p : V.cursor;
  const lockBtn = V.cand ? '<button class="p" data-r="lock">ล็อคจุด</button>' : '';
  if (V.tool === 'dist' && V.pending.length === 1 && CP) {
    const a = V.pending[0], b = CP, d = Math.hypot(b.x - a.x, b.y - a.y), f = fDist(d, u);
    const snapTxt = V.cand ? ' · ' + (({ 1: 'ติดปลายเส้น', 2: 'ติดกึ่งกลาง', 3: 'ติดจุดศูนย์กลาง', 4: 'ติดจุด', 5: 'ติดจุดตัด', 6: 'ติดบนเส้น', 7: 'ตั้งฉาก' })[V.cand.sn?.t] || 'ไม่ได้ดูดติดเส้น') : '';
    html = `<div class="val">${esc(f.main)}</div><div class="sub">${esc(f.sub)} · Δx ${esc(fDist(Math.abs(b.x - a.x), u).main)} · Δy ${esc(fDist(Math.abs(b.y - a.y), u).main)} · ${fmtN(angDeg(a, b), 1)}°${esc(snapTxt)}</div><div class="acts">${lockBtn}<button data-r="undo">ย้อนจุด</button><button data-r="cancel">ยกเลิก</button></div>`;
  } else if (V.cand && !V.pending.length) {
    const sl = ({ 1: 'ปลายเส้น', 2: 'กึ่งกลาง', 3: 'จุดศูนย์กลาง', 4: 'จุด', 5: 'จุดตัด', 6: 'บนเส้น' })[V.cand.sn?.t] || 'ไม่ได้ดูดติดเส้น';
    html = `<div class="val">จุดเริ่ม</div><div class="sub">${esc(sl)} · แตะที่อื่นเพื่อย้าย หรือกดล็อคเมื่อตรงแล้ว</div><div class="acts">${lockBtn}<button data-r="cancel">ยกเลิก</button></div>`;
  } else if (V.tool === 'area' && V.pending.length) {
    const pts = CP ? [...V.pending, CP] : V.pending;
    const a = fArea(polyArea(pts), u), L = fDist(polyLen(pts, true), u);
    html = `<div class="val">${esc(a.main)}</div><div class="sub">${esc(a.sub)} · เส้นรอบรูป ${esc(L.main)} · ${V.pending.length} จุด</div><div class="acts">${lockBtn}<button data-r="undo">ย้อนจุด</button><button data-r="cancel">ยกเลิก</button>${V.pending.length >= 3 && !V.cand ? '<button class="p" data-r="close">ปิดรูปและบันทึก</button>' : ''}</div>`;
  } else if (sel && V.moving === sel.id) {
    KO = mk(sel);
    const main = sel.k === 'd' ? fDist(Math.hypot(sel.pts[1].x - sel.pts[0].x, sel.pts[1].y - sel.pts[0].y), u).main : sel.k === 'a' ? fArea(polyArea(sel.pts), u).main : 'โน้ต';
    KO = null;
    const o = V.moveStart && V.moveStart[0], q = sel.pts[0];
    const off = o ? fDist(Math.hypot(q.x - o.x, q.y - o.y), u).main : '';
    html = `<div class="val">${esc(main)}</div><div class="sub">กำลังย้าย · ลากนิ้วที่ไหนก็ได้บนจอ${V.ortho ? ' · เลื่อนตามแกน X หรือ Y' : ''}${off ? ' · ย้ายไปแล้ว ' + esc(off) : ''}</div><div class="acts"><button class="p" data-r="mdone">เสร็จ</button><button data-r="mcancel">ยกเลิกการย้าย</button></div>`;
  } else if (sel && isMarkup(sel)) {
    const main = 'Markup: ' + MK_KINDS[sel.k], sub = sel.k === 'tx' ? sel.text || '' : new Date(sel.c || sel.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    html = `<div class="val" style="color:${esc(sel.col || '#ff3b30')}">${esc(main)}</div><div class="sub">${esc(sub)}</div><div class="acts">${sel.k === 'tx' ? '<button data-r="tedit">แก้ข้อความ</button>' : ''}<button data-r="move">ย้าย</button><button data-r="shot">ส่งภาพ</button><button data-r="del">ลบ</button><button data-r="desel">ปิด</button></div>`;
  } else if (sel) {
    let main = '', sub = '';
    KO = mk(sel);
    if (sel.k === 'd') { const [a, b] = sel.pts, f = fDist(Math.hypot(b.x - a.x, b.y - a.y), u); main = f.main; sub = `${f.sub} · Δx ${fDist(Math.abs(b.x - a.x), u).main} · Δy ${fDist(Math.abs(b.y - a.y), u).main} · ${fmtN(angDeg(a, b), 1)}°`; }
    else if (sel.k === 'a') { const f = fArea(polyArea(sel.pts), u); main = f.main; sub = `${f.sub} · เส้นรอบรูป ${fDist(polyLen(sel.pts, true), u).main}`; }
    else { main = 'โน้ต'; sub = sel.text || ''; }
    if (sel.k !== 'n' && (mk(sel) !== 1 || baseDen() !== 100)) sub += ' · สเกล ' + scaleName(mk(sel));
    KO = null;
    html = `<div class="val">${esc(main)}</div><div class="sub">${esc(sub)}</div><div class="acts">${sel.k === 'n' ? '<button data-r="edit">แก้ข้อความ</button>' : ''}${sel.k !== 'n' ? '<button data-r="move">ย้ายเส้น</button>' : ''}${sel.k === 'd' ? '<button data-r="scale">ตั้งสเกล</button>' : ''}<button data-r="del">ลบ</button><button data-r="desel">ปิด</button></div>`;
  }
  r.innerHTML = html; r.hidden = !html;
  if (V.moving) hint('ลากเพื่อย้ายเส้นวัด · กดเสร็จเมื่อพอใจ');
  else if (V.cand) hint('ตรงแล้วกด ล็อคจุด · ยังไม่ตรงก็แตะใหม่ได้เลย');
  else if (V.tool === 'dist' && !V.pending.length) hint(V.aimTouch === false ? 'คลิกจุดแรก ระบบจะดูดเข้าปลายเส้นให้' : 'แตะที่มุมหรือปลายเส้น จุดจะดูดติดให้ · แตะค้างเพื่อเล็งละเอียด');
  else if (V.tool === 'dist') hint('วางจุดที่สอง');
  else if (V.tool === 'area') hint(V.pending.length < 3 ? 'วางมุมของพื้นที่ทีละจุด' : 'วางจุดต่อ หรือกดปิดรูป');
  else if (V.tool === 'note') hint('แตะตรงที่จะปักโน้ต');
  else if (V.tool === 'mk' && !V.sel) hint(mkTip());
  else hint('');
  urState();
}
$('read').addEventListener('click', e => {
  const a = e.target.closest('button')?.dataset.r; if (!a) return;
  if (a === 'cancel') { V.pending = []; V.cand = null; dropPts(); }
  else if (a === 'lock') lockPoint();
  else if (a === 'undo') undo();
  else if (a === 'close') { addMark('a', V.pending.slice()); V.pending = []; dropPts(); }
  else if (a === 'del' && V.sel) { V.moving = null; const m = V.doc.marks[V.sel]; delMark(V.sel); rec({ t: 'del', m }); V.sel = null; }
  else if (a === 'desel') V.sel = null;
  else if (a === 'edit') editNote(V.sel);
  else if (a === 'tedit') editText(V.sel);
  else if (a === 'shot') { const id = V.sel; V.sel = null; redraw(); requestAnimationFrame(() => requestAnimationFrame(() => { shotView(); })); return; }
  else if (a === 'scale') openScale(V.sel);
  else if (a === 'move' && V.sel) { const mm = V.doc.marks[V.sel]; if (mm && !mm.anchor && (mm.k === 'd' || mm.k === 'a')) mm.anchor = mm.pts.map(p => ({ ...p })); V.moving = V.sel; V.moveStart = V.doc.marks[V.sel].pts.map(p => ({ ...p })); }
  else if (a === 'mdone') { V.moving = null; V.moveStart = null; }
  else if (a === 'mcancel' && V.moving) { const m = V.doc.marks[V.moving]; if (m && V.moveStart) { const before = m.pts.map(p => ({ ...p })); m.pts = V.moveStart; m.at = now(); touchDoc(V.doc); rec({ t: 'move', id: m.id, a: before, b: m.pts.map(p => ({ ...p })) }); } V.moving = null; V.moveStart = null; }
  redraw();
});

/* ---------------- marks data ---------------- */
function addMark(k, pts, text) {
  const m = { id: uid(), k, pts: pts.map(p => ({ x: +p.x, y: +p.y })), at: now(), c: now() };
  if (k !== 'n' && MK() !== 1) m.sc = MK();
  if (text != null) m.text = text;
  V.doc.marks ||= {}; V.doc.marks[m.id] = m; touchDoc(V.doc);
  V.sel = m.id; rec({ t: 'add', m }); return m;
}
/* ---------------- undo / redo ---------------- */
// history entries: pt (pending point), add (mark made), del (mark removed), clear (many removed)
function rec(h, keepRedo) { V.hist.push(h); if (V.hist.length > 200) V.hist.shift(); if (!keepRedo) V.redo = []; urState(); }
function dropPts() { V.hist = V.hist.filter(h => h.t !== 'pt'); urState(); }
function putBack(m) { V.doc.marks[m.id] = { ...m, del: undefined, at: now() }; delete V.doc.marks[m.id].del; }
function undo() {
  if (V.cand) { V.cand = null; redraw(); return; }
  const h = V.hist.pop(); if (!h) return;
  if (h.t === 'pt') V.pending.pop();
  else if (h.t === 'add') {
    delMark(h.m.id); if (V.sel === h.m.id) V.sel = null;
    // a just-finished measurement goes back to "placing the last point"
    if (h.m.k === 'd' || h.m.k === 'a') { const t = h.m.k === 'd' ? 'dist' : 'area'; if (V.tool !== t) setToolKeep(t); V.pending = h.m.pts.slice(0, -1).map(p => ({ ...p })); for (const p of V.pending) V.hist.push({ t: 'pt', p }); }
  } else if (h.t === 'del') { putBack(h.m); touchDoc(V.doc); }
  else if (h.t === 'move') { const m = V.doc.marks[h.id]; if (m && !m.del) { m.pts = h.a.map(p => ({ ...p })); m.at = now(); touchDoc(V.doc); } }
  else if (h.t === 'clear') { for (const m of h.ms) putBack(m); touchDoc(V.doc); toast('เอาเส้นวัดกลับมา ' + h.ms.length + ' รายการ'); }
  V.redo.push(h); urState(); redraw();
}
function redoIt() {
  const h = V.redo.pop(); if (!h) return;
  if (h.t === 'pt') V.pending.push(h.p);
  else if (h.t === 'add') { putBack(h.m); V.pending = []; V.hist = V.hist.filter(x => x.t !== 'pt'); touchDoc(V.doc); }
  else if (h.t === 'del') { delMark(h.m.id); }
  else if (h.t === 'clear') { for (const m of h.ms) delMark(m.id); }
  else if (h.t === 'move') { const m = V.doc.marks[h.id]; if (m && !m.del) { m.pts = h.b.map(p => ({ ...p })); m.at = now(); touchDoc(V.doc); } }
  if (V.sel && V.doc.marks[V.sel]?.del) V.sel = null;
  rec(h, true); redraw();
}
function clearMeasures() {
  const ms = liveMarks().filter(m => m.k === 'd' || m.k === 'a');
  V.pending = []; V.cand = null; dropPts();
  if (!ms.length) { toast('ยังไม่มีเส้นวัด'); redraw(); return; }
  for (const m of ms) delMark(m.id);
  V.sel = null; rec({ t: 'clear', ms }); redraw();
  toast('ล้างเส้นวัด ' + ms.length + ' รายการแล้ว กดย้อนเพื่อเอาคืน');
}
function urState() {
  const u = $('bUndo'), r = $('bRedo'), c = $('bClear'); if (!u) return;
  u.disabled = !V.hist.length && !V.cand; r.disabled = !V.redo.length;
  c.disabled = !V.pending.length && !V.cand && !liveMarks().some(m => m.k !== 'n');
  $('bScaleT').textContent = V.doc ? scaleName(MK()) : 'สเกล';
  const o = $('bOrtho'); o.setAttribute('aria-pressed', String(!!V.ortho)); o.title = V.ortho ? 'ล็อคแกน X Y เปิดอยู่' : 'ล็อคแกน X Y ปิดอยู่';
  const l = $('bLock'); l.setAttribute('aria-pressed', String(!!V.lock)); l.title = V.lock ? 'ต้องกดล็อคจุดก่อนวาง' : 'แตะแล้ววางจุดทันที';
}
$('bScale').onclick = () => { const m = V.sel && V.doc.marks[V.sel]; openScale(m && (m.k === 'd' || m.k === 'a') ? m.id : null); };
$('bOrtho').onclick = () => { V.ortho = !V.ortho; lsSet('dwg.ortho', V.ortho); toast(V.ortho ? 'ล็อคแกน X Y: เส้นวัดจะตรงแนวนอนหรือแนวตั้ง' : 'ปลดล็อคแกน: วัดเฉียงได้'); urState(); redraw(); };
$('bLock').onclick = () => { V.lock = !V.lock; lsSet('dwg.lock', V.lock); if (!V.lock && V.cand) lockPoint(); toast(V.lock ? 'แตะแล้วจุดยังไม่วางจริง ต้องกดล็อคจุดก่อน' : 'แตะแล้ววางจุดทันที'); urState(); redraw(); };
$('bUndo').onclick = undo; $('bRedo').onclick = redoIt; $('bClear').onclick = clearMeasures;
function delMark(id) { const m = V.doc.marks[id]; if (!m) return; V.doc.marks[id] = { id, del: true, at: now(), c: m.c }; touchDoc(V.doc); }
function touchDoc(d) { d.updatedAt = now(); Store.putDoc(d); Sync.dirty(d.id); renderLibraryLater(); }
let libT; function renderLibraryLater() { clearTimeout(libT); libT = setTimeout(renderLibrary, 400); }

/* ---------------- tools ---------------- */
function setToolKeep(t) {
  V.tool = t; V.cursor = null; V.cursorSnap = null;
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
}
function setTool(t) {
  if (V.pending.length) dropPts();
  V.cand = null; V.moving = null; V.moveStart = null;
  V.tool = t; V.pending = []; V.cursor = null; V.cursorSnap = null;
  if (t !== 'pan' && V.ent) { V.ent = null; if (!V.propsPinned) { $('props').hidden = true; document.body.classList.remove('props'); } else showProps(); }
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  $('mkbar').hidden = t !== 'mk'; document.body.classList.toggle('mk', t === 'mk'); if (t === 'mk') mkUi();
  redraw();
}
document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));

function snapAt(sx, sy, rpx = 18) {
  const w = s2w(sx, sy);
  const sn = V.snap ? V.snap.near(w.x, w.y, rpx / V.s) : null;
  // also snap to own measure points
  let best = sn, bd = sn ? Math.hypot(sn.x - w.x, sn.y - w.y) : Infinity;
  for (const p of V.pending) { const d = Math.hypot(p.x - w.x, p.y - w.y); if (d < rpx / V.s && d < bd) { bd = d; best = { x: p.x, y: p.y, t: 1 }; } }
  // corners where two lines cross, and the nearest point on a line
  const R = rpx / V.s, ln = segsNear(w.x, w.y, R);
  let ix = null, id = Infinity;
  for (let i = 0; i < ln.length && i < 400; i++) for (let j = i + 1; j < ln.length && j < 400; j++) {
    const q = cross(ln[i], ln[j]); if (!q) continue;
    const d = Math.hypot(q.x - w.x, q.y - w.y); if (d < R && d < id) { id = d; ix = { x: q.x, y: q.y, t: 5 }; }
  }
  if (ix && (!best || id < bd * 0.8)) { best = ix; bd = id; }
  // perpendicular: from the last placed point, square onto a line near the cursor
  const lp = V.pending[V.pending.length - 1];
  if (lp && (V.tool === 'dist' || V.tool === 'area') && !(best && best.t <= 5 && bd < R * 0.5)) {
    let pp = null, pd = R * 0.8;
    for (const g of ln) {
      const dx = g[2] - g[0], dy = g[3] - g[1], L = dx * dx + dy * dy; if (!L) continue;
      const t = ((lp.x - g[0]) * dx + (lp.y - g[1]) * dy) / L; if (t < 0 || t > 1) continue;
      const q = { x: g[0] + t * dx, y: g[1] + t * dy };
      if (Math.hypot(q.x - lp.x, q.y - lp.y) < 1e-9) continue;
      const d = Math.hypot(q.x - w.x, q.y - w.y); if (d < pd) { pd = d; pp = { x: q.x, y: q.y, t: 7 }; }
    }
    if (pp && (!best || pd < bd)) { best = pp; bd = pd; }
  }
  if (!best) {
    let on = null, od = R * 0.7;
    for (const g of ln) { const q = foot(g, w); const d = Math.hypot(q.x - w.x, q.y - w.y); if (d < od) { od = d; on = { x: q.x, y: q.y, t: 6 }; } }
    if (on) best = on;
  }
  const r = best ? { p: { x: best.x, y: best.y }, sn: best } : { p: w, sn: null };
  // axis lock: from the last placed point, go straight along X or Y (like AutoCAD ortho)
  const last = V.pending[V.pending.length - 1];
  if (V.ortho && last && (V.tool === 'dist' || V.tool === 'area') && !(r.sn && r.sn.t === 7)) {
    const dx = r.p.x - last.x, dy = r.p.y - last.y;
    if (Math.abs(dx) >= Math.abs(dy)) { r.p.y = last.y; r.ax = 'x'; } else { r.p.x = last.x; r.ax = 'y'; }
    if (r.sn) r.sn = { ...r.sn, x: r.p.x, y: r.p.y };
  }
  return r;
}
// straight segments of visible layers within r of (x,y), read from the drawing's chunks
function segsNear(x, y, r) {
  const out = [], sc = V.scene; if (!sc) return out;
  const x0 = x - r, x1 = x + r, y0 = y - r, y1 = y + r;
  for (const ch of sc.chunks) {
    if (ch.kind !== 0 || V.hidden.has(ch.layer)) continue;
    const b = ch.bbox; if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0) continue;
    const o = ch.ops; let k = 0;
    while (k < o.length) {
      const t = o[k++];
      if (t === 1) {
        const cl = o[k++], n = o[k++];
        for (let j = 0; j < n - 1 + (cl ? 1 : 0); j++) {
          const a = k + 2 * j, c = k + 2 * ((j + 1) % n);
          const ax = o[a], ay = o[a + 1], bx = o[c], by = o[c + 1];
          if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) continue;
          const g = [ax, ay, bx, by], q = foot(g, { x, y });
          if (Math.hypot(q.x - x, q.y - y) < r) { out.push(g); if (out.length > 600) return out; }
        }
        k += 2 * n;
      } else if (t === 2) k += 5; else break;
    }
  }
  return out;
}
function foot(g, p) { const dx = g[2] - g[0], dy = g[3] - g[1], L = dx * dx + dy * dy; let t = L ? ((p.x - g[0]) * dx + (p.y - g[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return { x: g[0] + t * dx, y: g[1] + t * dy }; }
function cross(g, h) {
  const d1x = g[2] - g[0], d1y = g[3] - g[1], d2x = h[2] - h[0], d2y = h[3] - h[1];
  const den = d1x * d2y - d1y * d2x; if (Math.abs(den) < 1e-9 * Math.hypot(d1x, d1y) * Math.hypot(d2x, d2y)) return null;
  const t = ((h[0] - g[0]) * d2y - (h[1] - g[1]) * d2x) / den, u = ((h[0] - g[0]) * d1y - (h[1] - g[1]) * d1x) / den;
  if (t < -1e-6 || t > 1 + 1e-6 || u < -1e-6 || u > 1 + 1e-6) return null;
  return { x: g[0] + t * d1x, y: g[1] + t * d1y };
}
function aimAt(sx, sy, touch) {
  V.aimTouch = touch;
  const ax = sx, ay = touch ? Math.max(8, sy - 78) : sy;
  V.finger = touch ? { x: sx, y: sy } : null;
  const r = snapAt(ax, ay); V.cursor = r.p; V.cursorSnap = r.sn; V.axis = r.ax || null; redraw();
}
// with lock on, a tap only proposes the point; the lock button places it
function placePoint() {
  if (!V.cursor) return;
  if (V.lock && (V.tool === 'dist' || V.tool === 'area')) {
    V.cand = { p: { ...V.cursor }, sn: V.cursorSnap, ax: V.axis }; V.finger = null; if (V.aimTouch) V.cursor = null;
    redraw(); return;
  }
  commitPoint();
}
function lockPoint() {
  if (!V.cand) return;
  const c = V.cand; V.cand = null; V.cursor = c.p; V.cursorSnap = c.sn; commitPoint();
  if (navigator.vibrate) navigator.vibrate(8);
}
function commitPoint() {
  const p = V.cursor; if (!p) return;
  if (V.tool === 'dist') {
    V.pending.push(p);
    if (V.pending.length === 2) { dropPts(); addMark('d', V.pending); V.pending = []; if (navigator.vibrate) navigator.vibrate(10); }
    else rec({ t: 'pt', p });
  } else if (V.tool === 'area') {
    if (V.pending.length >= 3) { const f = w2s(V.pending[0].x, V.pending[0].y), c = w2s(p.x, p.y); if (Math.hypot(f.x - c.x, f.y - c.y) < 16) { dropPts(); addMark('a', V.pending); V.pending = []; V.cursor = null; redraw(); return; } }
    V.pending.push(p); rec({ t: 'pt', p });
  } else if (V.tool === 'note') { noteAt = p; editNote(null); }
  V.cursor = V.aimTouch ? null : V.cursor; V.finger = null;
  redraw();
}

/* ---------------- measuring scale ---------------- */
let scaleMark = null;
function openScale(id) {
  scaleMark = id ? V.doc.marks[id] : null;
  const u = unitOf(V.doc.unit ?? 0).l, k = scaleMark ? mk(scaleMark) : MK();
  $('scBase').value = String(baseDen()); if (!$('scBase').value) $('scBase').value = '100';
  const den = Math.round(k * baseDen()); $('scPart').value = String(den); if ($('scPart').value !== String(den)) $('scPart').value = '';
  if (scaleMark && scaleMark.k === 'd') {
    const [a, b] = scaleMark.pts, raw = Math.hypot(b.x - a.x, b.y - a.y);
    $('scNote').textContent = 'เส้นที่เลือกวัดได้ ' + withK(k, () => fDist(raw, V.doc.unit ?? 0).main) + ' (สเกล ' + scaleName(k) + ') สเกลที่เลือกจะใช้กับเส้นนี้และเส้นที่วัดต่อจากนี้';
    $('scRealF').hidden = false; $('scReal').value = ''; $('scRealL').textContent = 'หรือใส่ความยาวจริงของเส้นนี้ ตามเลขในแบบ';
  } else if (scaleMark && scaleMark.k === 'a') {
    // an area: its scale is set from one of its sides whose real length is known, or from the drawing scale
    const [a, b] = scaleMark.pts, raw = Math.hypot(b.x - a.x, b.y - a.y);
    $('scNote').textContent = 'พื้นที่ที่เลือกได้ ' + withK(k, () => fArea(polyArea(scaleMark.pts), V.doc.unit ?? 0).main) + ' ด้านแรก (จุดที่ 1 ถึง 2) ยาว ' + withK(k, () => fDist(raw, V.doc.unit ?? 0).main) + ' ที่สเกล ' + scaleName(k) + ' สเกลที่เลือกจะใช้กับพื้นที่นี้ และพื้นที่กับเส้นที่วัดต่อจากนี้';
    $('scRealF').hidden = false; $('scReal').value = ''; $('scRealL').textContent = 'หรือใส่ความยาวจริงของด้านแรก ตามเลขในแบบ';
  } else { $('scNote').textContent = 'สเกลที่เลือกจะใช้กับเส้นและพื้นที่ที่วัดต่อจากนี้ในไฟล์นี้ ของเดิมยังใช้สเกลของมันเอง แตะพื้นที่หรือเส้นที่วัดไว้ก่อน แล้วกดปุ่มสเกล เพื่อปรับเฉพาะอันนั้น'; $('scRealF').hidden = true; }
  $('scRealU').textContent = u; $('scK').value = String(+k.toPrecision(6));
  openSheet('dScale');
}
function syncK() { const b = +$('scBase').value || 100, d = +$('scPart').value; if (d > 0) $('scK').value = String(+(d / b).toPrecision(6)); }
$('scBase').onchange = syncK; $('scPart').onchange = syncK;
function setScale(k) {
  if (!(k > 0) || !isFinite(k)) { toast('ใส่ตัวเลขที่มากกว่า 0'); return false; }
  k = +k.toPrecision(10);
  V.doc.baseDen = +$('scBase').value || 100;
  V.doc.mscale = k === 1 ? null : k;
  if (scaleMark && !scaleMark.del) { const m = V.doc.marks[scaleMark.id]; if (m) { if (k === 1) delete m.sc; else m.sc = k; m.at = now(); } }
  touchDoc(V.doc); $('dScale').close(); redraw();
  toast('ใช้สเกล ' + scaleName(k) + (scaleMark ? (scaleMark.k === 'a' ? ' กับพื้นที่นี้และที่วัดต่อไป' : ' กับเส้นนี้และเส้นต่อไป') : ' กับเส้นและพื้นที่ที่วัดต่อจากนี้')); return true;
}
$('scSave').onclick = () => {
  const real = parseFloat(String($('scReal').value).replace(/,/g, ''));
  if (scaleMark && !$('scRealF').hidden && real > 0) { const [a, b] = scaleMark.pts; const raw = Math.hypot(b.x - a.x, b.y - a.y); if (raw > 0) { setScale(real / raw); return; } }
  setScale(parseFloat(String($('scK').value).replace(/,/g, '')));
};
$('scReset').onclick = () => { $('scPart').value = $('scBase').value; setScale(1); };
/* ---------------- menu size ---------------- */
const ZS = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5];
function applyZ() { const z = lsGet('dwg.uiz', 1); document.documentElement.style.setProperty('--uz', String(z)); $('zVal').textContent = Math.round(z * 100) + '%'; $('zMinus').disabled = z <= ZS[0]; $('zPlus').disabled = z >= ZS[ZS.length - 1]; }
function stepZ(d) { const z = lsGet('dwg.uiz', 1); let i = ZS.findIndex(v => Math.abs(v - z) < 1e-6); if (i < 0) i = 2; i = Math.max(0, Math.min(ZS.length - 1, i + d)); lsSet('dwg.uiz', ZS[i]); applyZ(); }
$('zMinus').onclick = () => stepZ(-1); $('zPlus').onclick = () => stepZ(1); $('zReset').onclick = () => { lsSet('dwg.uiz', 1); applyZ(); };
applyZ();
$('iScale').onclick = () => { $('dInfo').close(); openScale(null); };

/* ---------------- notes ---------------- */
let noteAt = null, noteId = null;
function editNote(id) {
  noteId = id; const m = id && V.doc.marks[id];
  $('nText').value = m ? m.text || '' : ''; $('nDel').hidden = !m;
  openSheet('dNote'); focusBox('nText'); setTimeout(() => { if (document.activeElement !== $('nText')) focusBox('nText'); }, 250);
}
$('nSave').onclick = () => {
  const t = $('nText').value.trim();
  if (noteId) { const m = V.doc.marks[noteId]; if (m) { m.text = t; m.at = now(); touchDoc(V.doc); } }
  else if (noteAt) { addMark('n', [noteAt], t); setTool('pan'); }
  noteAt = null; $('dNote').close(); redraw();
};
$('nDel').onclick = () => { if (noteId) delMark(noteId); V.sel = null; $('dNote').close(); redraw(); };

/* ---------------- gestures ---------------- */
const ptrs = new Map();
let pinch = null, drag = null, lastTap = 0, holdT = 0;
let G = null, lpT = 0, lastTwo = 0;
function gestureMove(e) { const s0 = G && G.starts.get(e.pointerId); if (s0 && Math.hypot(e.offsetX - s0.x, e.offsetY - s0.y) > 12) G.moved = true; }
function gestureEnd() {
  // 2 fingers tapped twice = undo, 3 fingers tapped = redo
  if (!G || ptrs.size) return; const g = G; G = null;
  if (g.moved || now() - g.t0 > 380) return;
  if (g.max === 3) { lastTwo = 0; undo(); toast('ย้อน', 900); }
  else if (g.max === 2) { if (now() - lastTwo < 500) { lastTwo = 0; redoIt(); toast('ทำซ้ำ', 900); } else lastTwo = now(); }
}
// PC mouse, as in AutoCAD: hold the middle button (wheel) and drag to move the drawing in any tool, double-click it to see the whole drawing.
// These run first (capture) and stop the other handlers, so a measure or Markup in progress is not touched.
let midDrag = null, lastMid = 0;
cv.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 1 || !V.scene) return;
  e.preventDefault(); e.stopImmediatePropagation(); cv.setPointerCapture(e.pointerId);
  midDrag = { id: e.pointerId, x0: e.offsetX, y0: e.offsetY, cx: V.cx, cy: V.cy, moved: false };
  cv.style.cursor = 'grabbing';
}, true);
cv.addEventListener('pointermove', e => {
  if (!midDrag || e.pointerId !== midDrag.id) return;
  e.stopImmediatePropagation();
  if (Math.hypot(e.offsetX - midDrag.x0, e.offsetY - midDrag.y0) > 3) midDrag.moved = true;
  V.cx = midDrag.cx - (e.offsetX - midDrag.x0) / V.s; V.cy = midDrag.cy + (e.offsetY - midDrag.y0) / V.s;
  V.gesturing = true; redraw(true);
}, true);
const midEnd = e => {
  if (!midDrag || e.pointerId !== midDrag.id) return;
  e.stopImmediatePropagation(); const d = midDrag; midDrag = null; cv.style.cursor = '';
  if (d.moved) { saveSoon(); return; }
  if (now() - lastMid < 400) { lastMid = 0; fit(); redraw(true); saveSoon(); } else lastMid = now();
};
cv.addEventListener('pointerup', midEnd, true);
cv.addEventListener('pointercancel', midEnd, true);
cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); }); // no browser auto-scroll on the wheel button
cv.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
cv.addEventListener('pointerdown', e => {
  // Apple Pencil: the pen places points, fingers only move and zoom; a palm resting while the pen is down is ignored
  if (e.pointerType === 'pen') { if (!V.pen) { V.pen = true; if (V.tool !== 'pan') toast(V.tool === 'mk' ? 'ใช้ Apple Pencil เขียน นิ้วใช้เลื่อนและซูม' : 'ใช้ Apple Pencil วางจุด นิ้วใช้เลื่อนและซูม', 3500); } ptrs.forEach((q, id) => { if (q.type === 'touch') ptrs.delete(id); }); pinch = null; drag = null; }
  else if (e.pointerType === 'touch' && [...ptrs.values()].some(q => q.type === 'pen')) return;
  cv.setPointerCapture(e.pointerId);
  if (!ptrs.size) G = { t0: now(), max: 0, moved: false, starts: new Map() };
  G.starts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
  ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY, t0: now(), type: e.pointerType });
  G.max = Math.max(G.max, ptrs.size); if (ptrs.size > 1) clearTimeout(lpT);
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, s0: V.s, w0: s2w((a.x + b.x) / 2, (a.y + b.y) / 2) };
    drag = null; V.cursor = null; V.finger = null; V.draft = null; V.gesturing = true; redraw();
    return;
  }
  if (ptrs.size > 2) return;
  if (V.moving && V.doc.marks[V.moving]) { const m = V.doc.marks[V.moving]; if (!m.anchor && (m.k === 'd' || m.k === 'a')) m.anchor = m.pts.map(p => ({ ...p })); drag = { move: true, x: e.offsetX, y: e.offsetY, moved: false, orig: m.pts.map(p => ({ ...p })) }; return; }
  if (ptrs.size === 1 && V.tool === 'pan' && e.pointerType !== 'mouse') {
    const d0 = { x: e.offsetX, y: e.offsetY, id: e.pointerId };
    clearTimeout(lpT); lpT = setTimeout(() => { const q = ptrs.get(d0.id); if (ptrs.size === 1 && q && Math.hypot(q.x - d0.x, q.y - d0.y) < 10 && drag && !drag.moved) { drag = null; ptrs.clear(); openCtx(d0.x, d0.y, e.pointerType === 'pen'); if (navigator.vibrate) navigator.vibrate(10); } }, 520);
  }
  if (V.tool === 'mk' && ptrs.size === 1 && (e.pointerType !== 'touch' || !V.pen)) {
    const w = s2w(e.offsetX, e.offsetY), pr = e.pointerType === 'pen' ? Math.max(0.05, Math.min(1, e.pressure || 0.5)) : 0.5;
    drag = { mk: true, x: e.offsetX, y: e.offsetY, moved: false, pen: e.pointerType === 'pen', cx: V.cx, cy: V.cy };
    V.sel = null;
    const st = { col: V.mc, lw: MW[V.mw] / V.s, c: now() };
    if (V.mt === 'ink') V.draft = { k: 'ink', pts: [{ x: w.x, y: w.y, p: pr }], ...st };
    else if (V.mt === 'cl') V.draft = { k: 'cl', pts: [w, { ...w }], bz: 18 / V.s, ...st };
    else if (V.mt === 'ar') V.draft = { k: 'ar', pts: [w, { ...w }], ...st };
    else V.draft = null;
    redraw(); return;
  }
  const pen = e.pointerType === 'pen';
  const measuring = V.tool !== 'pan' && !(V.pen && e.pointerType === 'touch');
  const touch = e.pointerType === 'touch' || (!pen && e.pointerType !== 'mouse');
  drag = { x: e.offsetX, y: e.offsetY, moved: false, aim: measuring && !touch, hold: false, touch, pen, fingerPan: V.tool !== 'pan' && !measuring, cx: V.cx, cy: V.cy };
  if (pen && measuring) aimAt(e.offsetX, e.offsetY, false);
  if (measuring && touch) {
    const d0 = drag;
    clearTimeout(holdT); holdT = setTimeout(() => { if (drag === d0 && !d0.moved && ptrs.size === 1) { d0.aim = d0.hold = true; const q = ptrs.get(e.pointerId); aimAt(q ? q.x : d0.x, q ? q.y : d0.y, true); if (navigator.vibrate) navigator.vibrate(8); } }, 260);
  }
});
cv.addEventListener('pointermove', e => {
  const p = ptrs.get(e.pointerId);
  if (!p) { if (e.pointerType === 'mouse' && V.tool !== 'pan' && V.R) aimAt(e.offsetX, e.offsetY, false); return; }
  p.x = e.offsetX; p.y = e.offsetY; gestureMove(e);
  if (Math.hypot(p.x - p.x0, p.y - p.y0) > 10) clearTimeout(lpT);
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    V.s = clampS(pinch.s0 * d / pinch.d0);
    V.cx = pinch.w0.x - (m.x - V.W / 2) / V.s; V.cy = pinch.w0.y + (m.y - V.H / 2) / V.s;
    V.gesturing = true; redraw(true); return;
  }
  if (!drag) return;
  if (drag.mk) {
    if (Math.hypot(e.offsetX - drag.x, e.offsetY - drag.y) > 4) drag.moved = true;
    const D = V.draft; if (!D) return;
    const w = s2w(e.offsetX, e.offsetY);
    if (D.k === 'ink') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of (evs.length ? evs : [e])) {
        const q = s2w(ev.offsetX, ev.offsetY), l = D.pts[D.pts.length - 1];
        if (Math.hypot(q.x - l.x, q.y - l.y) * V.s < 1.5) continue;
        D.pts.push({ x: q.x, y: q.y, p: drag.pen ? Math.max(0.05, Math.min(1, ev.pressure || 0.5)) : 0.5 });
      }
    } else D.pts[1] = w;
    redraw(); return;
  }
  if (drag.move) {
    const m = V.doc.marks[V.moving]; if (!m) return;
    let dx = (e.offsetX - drag.x) / V.s, dy = -(e.offsetY - drag.y) / V.s;
    if (Math.hypot(e.offsetX - drag.x, e.offsetY - drag.y) > 4) drag.moved = true;
    if (V.ortho) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
    m.pts = drag.orig.map(q => ({ x: q.x + dx, y: q.y + dy })); redraw(); return;
  }
  if (Math.hypot(e.offsetX - p.x0, e.offsetY - p.y0) > (drag.touch ? 9 : 6)) drag.moved = true;
  if (drag.aim && drag.touch) { aimAt(e.offsetX, e.offsetY, true); return; }
  if (drag.aim && drag.pen) { aimAt(e.offsetX, e.offsetY, false); return; }
  if (drag.aim && !drag.touch) { if (drag.moved) { V.cx = drag.cx - (e.offsetX - p.x0) / V.s; V.cy = drag.cy + (e.offsetY - p.y0) / V.s; V.gesturing = true; redraw(true); } else aimAt(e.offsetX, e.offsetY, false); return; }
  V.cx = drag.cx - (e.offsetX - p.x0) / V.s; V.cy = drag.cy + (e.offsetY - p.y0) / V.s;
  V.gesturing = true; redraw(true);
});
function endPtr(e, cancelled) {
  const p = ptrs.get(e.pointerId); if (!p) return;
  ptrs.delete(e.pointerId); clearTimeout(lpT);
  if (G) { G.max = Math.max(G.max, ptrs.size + 1); gestureEnd(); }
  if (pinch) { if (ptrs.size < 2) { pinch = null; drag = null; ptrs.forEach(q => { q.x0 = q.x; q.y0 = q.y; }); saveSoon(); } return; }
  if (!drag) return;
  const d = drag; drag = null; clearTimeout(holdT);
  if (d.mk) {
    const D = V.draft; V.draft = null;
    if (cancelled) { redraw(); return; }
    const w = s2w(e.offsetX, e.offsetY), r2 = v => Math.round(v * 10) / 10;
    if (V.mt === 'tx') { mkTextAt = w; editText(null); return; }
    if (!D) { redraw(); return; }
    if (D.k === 'cl' && !d.moved) { const hw = 70 / V.s, hh = 45 / V.s; D.pts = [{ x: w.x - hw, y: w.y + hh }, { x: w.x + hw, y: w.y - hh }]; }
    else if (D.k === 'ar' && !d.moved) { redraw(); return; }
    else if (D.k === 'cl' && Math.hypot(D.pts[1].x - D.pts[0].x, D.pts[1].y - D.pts[0].y) * V.s < 12) { redraw(); return; }
    const pts = D.pts.map(p => (p.p != null ? { x: r2(p.x), y: r2(p.y), p: Math.round(p.p * 100) / 100 } : { x: p.x, y: p.y }));
    const m = addMark(D.k, pts); Object.assign(m, { col: D.col, lw: D.lw }); if (D.bz) m.bz = D.bz; if (D.k === 'ink') m.pts = pts;
    touchDoc(V.doc); V.sel = null; redraw(); return;
  }
  if (d.move) {
    const m = V.doc.marks[V.moving];
    if (m && (cancelled || !d.moved)) { m.pts = d.orig; redraw(); return; }
    if (m) { m.at = now(); touchDoc(V.doc); rec({ t: 'move', id: m.id, a: d.orig, b: m.pts.map(p => ({ ...p })) }); }
    redraw(); return;
  }
  if (cancelled) { V.cursor = null; V.finger = null; redraw(); return; }
  if (d.fingerPan) { if (d.moved) saveSoon(); return; }
  if (d.touch && !d.aim && !d.moved && V.tool !== 'pan') { // quick tap: point goes where the finger is, pulled onto nearby ends and corners
    V.aimTouch = true; V.finger = null; const r = snapAt(e.offsetX, e.offsetY, 30); V.cursor = r.p; V.cursorSnap = r.sn; V.axis = r.ax || null; placePoint(); return;
  }
  if (d.aim && d.pen) { aimAt(e.offsetX, e.offsetY, false); placePoint(); return; }
  if (d.aim) {
    if (d.touch || !d.moved) { if (!d.touch) aimAt(e.offsetX, e.offsetY, false); placePoint(); }
    else saveSoon();
    return;
  }
  if (d.moved) { saveSoon(); return; }
  // a tap in pan mode
  if (!hitBoxes.some(b => e.offsetX >= b.x - 6 && e.offsetX <= b.x + b.w + 6 && e.offsetY >= b.y - 6 && e.offsetY <= b.y + b.h + 6)) {
    const mh = (V.mkBoxes || []).filter(x => hitMarkup(x.m, x.b, e.offsetX, e.offsetY, w2s)).pop();
    if (mh) { if (V.ent) selectEnt(null); V.sel = mh.m.id; redraw(); lastTap = now(); return; }
  }
  if (V.cmp && !hitBoxes.some(b => e.offsetX >= b.x - 6 && e.offsetX <= b.x + b.w + 6 && e.offsetY >= b.y - 6 && e.offsetY <= b.y + b.h + 6)) {
    const a = (V.cmp.hits || []).filter(b => e.offsetX >= b.x && e.offsetX <= b.x + b.w && e.offsetY >= b.y && e.offsetY <= b.y + b.h).sort((p, q) => p.w * p.h - q.w * q.h)[0];
    if (a && now() - lastTap >= 320) { V.cmp.sel = a.no; cmpUi(); redraw(); lastTap = now(); return; }
  }
  const hit = hitBoxes.find(b => e.offsetX >= b.x - 6 && e.offsetX <= b.x + b.w + 6 && e.offsetY >= b.y - 6 && e.offsetY <= b.y + b.h + 6);
  if (hit) { if (V.ent) selectEnt(null); const m = V.doc.marks[hit.id]; if (m && m.k === 'n' && V.sel === hit.id) editNote(hit.id); V.sel = hit.id; redraw(); return; }
  if (V.sel) { V.sel = null; redraw(); }
  const dbl = now() - lastTap < 320;
  const w = s2w(e.offsetX, e.offsetY), ent = V.scene ? pickEntity(V.scene, V.hidden, w.x, w.y, (d.pen ? 10 : 22) / V.s) : null;
  if (dbl) { lastTap = 0; if (ent && V.ent) { selectEnt(ent, true); return; } zoomAt(e.offsetX, e.offsetY, 2.2); return; }
  lastTap = now();
  selectEnt(ent, false);
}
cv.addEventListener('pointerup', e => endPtr(e, false));
cv.addEventListener('pointercancel', e => endPtr(e, true));
cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !ptrs.size && V.tool !== 'pan') { V.cursor = null; redraw(); } });
cv.addEventListener('wheel', e => { e.preventDefault(); const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)); zoomAt(e.offsetX, e.offsetY, k); }, { passive: false });
function clampS(s) { const e = V.scene.extents, span = Math.max(e[2] - e[0], e[3] - e[1], 1e-9); return Math.min(Math.max(s, 0.02 * V.W / span), 1e5 * V.W / span); }
function zoomAt(sx, sy, k) { const w = s2w(sx, sy); V.s = clampS(V.s * k); V.cx = w.x - (sx - V.W / 2) / V.s; V.cy = w.y + (sy - V.H / 2) / V.s; V.gesturing = true; redraw(true); saveSoon(); }
document.addEventListener('gesturestart', e => e.preventDefault()); // stop iOS page zoom
addEventListener('keydown', e => {
  if ($('viewer').hidden || e.target.closest('input,textarea,select') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redoIt() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redoIt(); return; }
  if (mod) return;
  if (e.key === 'Escape') { if (!$('ctx').hidden) { closeCtx(); return; } if (V.cand) { V.cand = null; redraw(); return; } if (V.ent && V.tool === 'pan') { selectEnt(null); return; } V.pending = []; V.sel = null; setTool('pan'); return; }
  if (e.key === 'Enter' && V.cand) { lockPoint(); return; }
  const act = { d: () => setTool('dist'), m: () => setTool('mk'), a: () => setTool('area'), n: () => setTool('note'), v: () => setTool('pan'), f: () => { fit(); redraw(true); },
    l: () => $('bLayers').click(), p: () => toggleProps(), h: () => setBare(!document.body.classList.contains('bare')), o: () => $('bOrtho').click(), k: () => $('bLock').click(),
    c: () => $('bCmp').click(), '+': () => zoomAt(V.W / 2, V.H / 2, 1.5), '=': () => zoomAt(V.W / 2, V.H / 2, 1.5), '-': () => zoomAt(V.W / 2, V.H / 2, 1 / 1.5), '?': () => openSheet('dKeys') }[k];
  if (act) { e.preventDefault(); act(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && V.sel) { const m = V.doc.marks[V.sel]; delMark(V.sel); rec({ t: 'del', m }); V.sel = null; redraw(); }
});

/* ---------------- sheets ---------------- */
document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) c.closest('dialog').close(); });
// the tap that opens a sheet is followed by a click on the same spot: ignore backdrop taps for a moment
function openSheet(id) { const d = $(id); d._at = now(); d.showModal(); }
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && now() - (d._at || 0) > 450) d.close(); }));
$('bLayers').onclick = () => { $('lq').value = ''; layerList(); openSheet('dLayers'); };
$('lq').oninput = layerList;
function layerList() {
  const q = $('lq').value.trim().toLowerCase();
  const ls = V.scene.layers.filter(l => l.count > 0 || !q).filter(l => !q || l.name.toLowerCase().includes(q));
  $('lList').innerHTML = ls.map(l => `<div class="lay ${V.hidden.has(l.name) ? '' : 'on'}" data-l="${esc(l.name)}" role="switch" aria-checked="${!V.hidden.has(l.name)}" tabindex="0"><span class="sw" style="background:${esc(l.color)}"></span><span class="n">${esc(l.name)}</span><span class="c">${l.count ? l.count.toLocaleString() : 'ว่าง'}${l.frozen ? ' · frozen' : ''}</span><span class="tg"></span></div>`).join('') || '<p class="note">ไม่พบเลเยอร์</p>';
}
$('lList').addEventListener('click', e => { const r = e.target.closest('.lay'); if (!r) return; const n = r.dataset.l; V.hidden.has(n) ? V.hidden.delete(n) : V.hidden.add(n); layerList(); redraw(true); saveSoon(); });
$('lList').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.target.click(); } });
$('lAll').onclick = () => { V.hidden.clear(); layerList(); redraw(true); saveSoon(); };
$('lNone').onclick = () => { V.scene.layers.forEach(l => V.hidden.add(l.name)); layerList(); redraw(true); saveSoon(); };

$('bMarks').onclick = () => { marksList(); openSheet('dMarks'); };
function markText(m, i, u) { return withK(mk(m), () => markText0(m, i, u)); }
function markText0(m, i, u) {
  if (m.k === 'd') { const [a, b] = m.pts, f = fDist(Math.hypot(b.x - a.x, b.y - a.y), u); return { k: 'ระยะ', main: f.main, sub: f.sub }; }
  if (m.k === 'a') { const f = fArea(polyArea(m.pts), u); return { k: 'พื้นที่', main: f.main, sub: 'เส้นรอบรูป ' + fDist(polyLen(m.pts, true), u).main }; }
  if (isMarkup(m)) return { k: 'Markup', main: 'Markup: ' + MK_KINDS[m.k], sub: m.k === 'tx' ? m.text || '' : '' };
  return { k: 'โน้ต', main: 'โน้ต ' + i, sub: m.text || '' };
}
function marksList() {
  const u = V.doc.unit ?? 0; let ni = 0;
  const ms = liveMarks();
  $('mList').innerHTML = ms.map(m => { const t = markText(m, m.k === 'n' ? ++ni : 0, u); return `<div class="mk" data-id="${m.id}"><span class="k">${m.k === 'd' ? '↔' : m.k === 'a' ? '▱' : isMarkup(m) ? '✎' : '•'}</span><span class="t"><b>${esc(t.main)}</b><span>${esc(t.sub)}</span></span><button data-a="go">ดู</button><button data-a="del">ลบ</button></div>`; }).join('') || '<p class="note">ยังไม่มีระยะหรือโน้ต ใช้ปุ่มวัดระยะด้านล่าง</p>';
  $('mNote').textContent = Sync.user ? 'รายการนี้ซิงก์กับเครื่องอื่นที่ล็อกอินบัญชีเดียวกัน' : '';
}
$('mList').addEventListener('click', e => {
  const r = e.target.closest('.mk'); const a = e.target.closest('button')?.dataset.a; if (!r || !a) return;
  const m = V.doc.marks[r.dataset.id];
  if (a === 'del') { delMark(m.id); rec({ t: 'del', m }); if (V.sel === m.id) V.sel = null; marksList(); redraw(); return; }
  const xs = m.pts.map(p => p.x), ys = m.pts.map(p => p.y);
  const w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  V.cx = (Math.max(...xs) + Math.min(...xs)) / 2; V.cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  if (w > 0) V.s = clampS(Math.min(V.W, V.H) * 0.55 / w); V.sel = m.id; $('dMarks').close(); redraw(true); saveSoon();
});
$('mCopy').onclick = async () => {
  const u = V.doc.unit ?? 0; let ni = 0;
  const lines = [V.doc.name, ...liveMarks().map(m => { const t = markText(m, m.k === 'n' ? ++ni : 0, u); return `${t.k}: ${t.main}${t.sub ? ' (' + t.sub + ')' : ''}`; })];
  try { await navigator.clipboard.writeText(lines.join('\n')); toast('คัดลอกรายการแล้ว วางในไลน์หรือ Excel ได้'); } catch (e) { toast('คัดลอกไม่ได้ในหน้านี้'); }
};

$('bInfo').onclick = () => {
  const s = V.scene, d = V.doc;
  const cnt = Object.entries(s.counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toLocaleString()}`).join(', ');
  const kv = [['ไฟล์', d.name], ['ขนาด', fmtSize(d.size)], ['รุ่นไฟล์', verName(s.version)], ['หน่วยในไฟล์', unitOf(s.units).l + (s.units ? '' : ' (ไฟล์ไม่ได้ระบุ)')], ['สเกลเส้นวัดใหม่', MK() === 1 && baseDen() === 100 ? 'ตามไฟล์' : scaleName(MK())], ['ตัวอ่านไฟล์', s.engine || '—'], ['อ่านไฟล์', (s.ms?.parse ?? '?') + ' ms + เตรียมภาพ ' + (s.ms?.scene ?? '?') + ' ms'], ['วัตถุ', cnt]];
  $('iKv').innerHTML = kv.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('');
  $('iUnit').value = String(d.unit ?? 0); if ($('iUnit').value === '' ) $('iUnit').value = '0';
  const sk = Object.entries(s.skipped).map(([k, v]) => `${k} ${v}`).join(', ');
  $('iSkip').textContent = (sk ? 'ยังแสดงไม่ได้: ' + sk + '. ' : '') + 'แสดงเฉพาะ Model space ฟอนต์ SHX ใช้ฟอนต์เครื่องแทน ความกว้างตัวอักษรจึงต่างจาก AutoCAD เล็กน้อย' + (s.capped ? ' ไฟล์ใหญ่มาก แสดงไม่ครบทุกเส้น' : '');
  $('iCloudRow').classList.toggle('on', !!d.cloudFile); $('iCloudRow').setAttribute('aria-checked', String(!!d.cloudFile));
  $('iCloudRow').hidden = !Sync.available;
  fontsUi(); openSheet('dInfo');
};
const VERS = { AC1012: 'R13', AC1014: 'R14', AC1015: '2000', AC1018: '2004', AC1021: '2007', AC1024: '2010', AC1027: '2013', AC1032: '2018' };
const verName = v => v === 'DXF' ? 'DXF' : (VERS[v] ? 'AutoCAD ' + VERS[v] + ' (' + v + ')' : v || '—');
$('iUnit').onchange = () => { V.doc.unit = +$('iUnit').value; V.doc.unitSet = true; touchDoc(V.doc); redraw(); };
const toggleCloud = () => { const d = V.doc; d.cloudFile = !d.cloudFile; touchDoc(d); $('iCloudRow').classList.toggle('on', d.cloudFile); $('iCloudRow').setAttribute('aria-checked', String(d.cloudFile)); if (d.cloudFile && !Sync.user) toast('ล็อกอินในหน้าซิงก์ก่อน ไฟล์จะขึ้น cloud ให้เอง'); };
$('iCloudRow').onclick = toggleCloud; $('iCloudRow').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleCloud(); } };

/* ---------------- Firestore sync (PC ↔ iPhone) ---------------- */
const Sync = (() => {
  const PRESET = { apiKey: 'AIzaSyD6XWBGz-Ad9YLR9TZzimo-L1K63s02XN8', authDomain: 'area-lab.firebaseapp.com', projectId: 'area-lab', storageBucket: 'area-lab.firebasestorage.app', messagingSenderId: '799760215383', appId: '1:799760215383:web:ec5bd47efd7272b3aaa212' };
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const PART = 700000; // base64 characters per Firestore document (limit is 1 MiB)
  const S = { state: IN_ARTIFACT ? 'na' : 'off', user: null, err: '', last: lsGet('dwg.last', 0), fs: null, auth: null, unsub: null, busy: 0, first: true, dirty: new Set(lsGet('dwg.dirty', [])), timer: 0 };
  const cfg = () => lsGet('dwg.fb', null) || PRESET;
  const HINT = { 'permission-denied': 'Rules ไม่อนุญาต หรืออีเมลไม่ตรงกับที่ตั้งใน Rules (Publish แล้วรอ 1 นาที)', 'auth/unauthorized-domain': 'ยังไม่ได้เพิ่มโดเมนนี้ใน Authentication → Settings → Authorized domains', 'auth/popup-blocked': 'เบราว์เซอร์บล็อกหน้าต่างล็อกอิน', 'auth/popup-closed-by-user': 'ปิดหน้าต่างล็อกอินก่อนเสร็จ', 'auth/network-request-failed': 'เน็ตหลุด ลองใหม่', timeout: 'ส่งไม่ทันใน 60 วินาที เน็ตช้า หรือยังไม่ได้สร้าง Firestore ชื่อ (default)', unavailable: 'ติดต่อ Firestore ไม่ได้ (ออฟไลน์?)', 'not-found': 'ยังไม่ได้สร้าง Firestore database ชื่อ (default)', load: 'โหลด Firebase SDK ไม่ได้ (ออฟไลน์?) ใช้งานในเครื่องต่อได้', 'resource-exhausted': 'โควตาฟรีของวันนี้หมด (Spark) พรุ่งนี้ส่งต่อได้' };
  const fail = e => { S.state = 'sick'; S.err = (HINT[e && e.code] || 'ซิงก์ไม่สำเร็จ') + '\n[' + ((e && e.code) || 'error') + '] ' + ((e && e.message) || e); ui(); };
  const ok = () => { S.last = now(); lsSet('dwg.last', S.last); if (!S.busy) { S.state = 'ok'; S.err = ''; } ui(); };
  const TO = (p, ms = 60000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r({ code: 'timeout', message: 'เกิน 60 วินาที' }), ms))]);
  const loadJs = src => new Promise((res, rej) => { const e = document.createElement('script'); e.src = src; e.onload = res; e.onerror = () => rej({ code: 'load', message: src }); document.head.appendChild(e); });
  const col = n => S.fs.collection('users').doc(S.user.uid).collection(n);
  const clean = o => JSON.parse(JSON.stringify(o));
  const cloudOf = d => clean({ id: d.id, name: d.name, size: d.size, addedAt: d.addedAt, updatedAt: d.updatedAt, unit: d.unit ?? null, mscale: d.mscale ?? null, baseDen: d.baseDen ?? null, marks: d.marks || {}, cloudFile: !!d.cloudFile });
  const wantsFile = d => d.cloudFile || lsGet('dwg.autoFile', false);

  async function init() {
    if (IN_ARTIFACT) { ui(); return; }
    try {
      if (!window.firebase) { await loadJs(FB + 'firebase-app-compat.js'); await loadJs(FB + 'firebase-auth-compat.js'); await loadJs(FB + 'firebase-firestore-compat.js'); }
      if (!firebase.apps.length) firebase.initializeApp(cfg());
      S.auth = firebase.auth(); S.fs = firebase.firestore();
      S.auth.getRedirectResult().catch(fail);
      S.auth.onAuthStateChanged(u => {
        if (S.unsub) { S.unsub(); S.unsub = null; }
        S.user = u; S.first = true;
        if (!u) { S.state = 'signedout'; ui(); return; }
        S.state = 'sending'; ui();
        S.unsub = col('dwgDocs').onSnapshot(snap => { merge(snap.docs.map(x => x.data())); ok(); }, fail);
      });
    } catch (e) { fail(e); }
  }
  async function merge(remote) {
    const seen = new Set();
    let changed = false;
    for (const r of remote) {
      if (!r || !r.id) continue; seen.add(r.id);
      const l = docs.get(r.id);
      if (r.deleted) { if (l && (l.updatedAt || 0) <= (r.updatedAt || 0)) { docs.delete(r.id); blobIds.delete(r.id); await Store.delDoc(r.id); changed = true; } continue; }
      const d = l || { id: r.id, name: r.name, size: r.size, addedAt: r.addedAt, marks: {}, unit: r.unit };
      d.marks ||= {};
      let mine = !l;
      for (const [k, m] of Object.entries(r.marks || {})) { const x = d.marks[k]; if (!x || (m.at || 0) > (x.at || 0)) { d.marks[k] = m; mine = true; } }
      let push = false;
      for (const [k, x] of Object.entries(d.marks)) { const m = (r.marks || {})[k]; if (!m || (x.at || 0) > (m.at || 0)) push = true; }
      if ((r.updatedAt || 0) > (d.updatedAt || 0)) { if (r.unit != null) d.unit = r.unit; d.mscale = r.mscale ?? null; d.baseDen = r.baseDen ?? null; d.cloudFile = !!r.cloudFile; d.name = r.name || d.name; }
      d.hasFile = !!r.hasFile; d.fileSig = r.fileSig; d.parts = r.parts; d.enc = r.enc;
      d.updatedAt = Math.max(d.updatedAt || 0, r.updatedAt || 0);
      if (wantsFile(d) && blobIds.has(d.id) && r.fileSig !== d.id) push = true;
      if (mine || !l) { docs.set(d.id, d); await Store.putDoc(d); changed = true; }
      if (push) S.dirty.add(d.id);
      if (V.doc && V.doc.id === d.id) { V.doc = d; redraw(); }
    }
    if (S.first) { for (const d of docs.values()) if (!seen.has(d.id) && !d.deleted) S.dirty.add(d.id); S.first = false; }
    lsSet('dwg.dirty', [...S.dirty]);
    if (changed) renderLibrary();
    if (S.dirty.size) kick(800);
  }
  function kick(ms = 2500) { clearTimeout(S.timer); S.timer = setTimeout(flush, ms); }
  async function flush() {
    if (!S.user || !S.fs) return;
    const bad = [];
    for (const id of [...S.dirty]) { const d = docs.get(id); if (!d) { S.dirty.delete(id); continue; } const r = await push(d); if (r === true) S.dirty.delete(id); else bad.push(d.name + ': ' + r); }
    lsSet('dwg.dirty', [...S.dirty]);
    if (bad.length) { S.state = 'sick'; S.err = 'ส่งไม่สำเร็จ ' + bad.length + ' ไฟล์\n' + bad.join('\n'); ui(); }
    return bad;
  }
  async function push(d, force) {
    S.busy++; S.state = 'sending'; ui();
    try {
      const out = cloudOf(d);
      if (wantsFile(d) && blobIds.has(d.id) && (force || d.fileSig !== d.id)) {
        const up = await uploadFile(d); Object.assign(out, up); Object.assign(d, up); await Store.putDoc(d);
      }
      await TO(col('dwgDocs').doc(d.id).set(out, { merge: true }));
      S.busy--; ok(); return true;
    } catch (e) { S.busy--; fail(e); return '[' + (e.code || 'error') + '] ' + (e.message || e); }
  }
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  async function gz(u8, dir) {
    const S2 = dir ? self.CompressionStream : self.DecompressionStream; if (!S2) return null;
    const st = new Blob([u8]).stream().pipeThrough(new S2('gzip')); return new Uint8Array(await new Response(st).arrayBuffer());
  }
  async function uploadFile(d) {
    const buf = new Uint8Array(await Store.getBlob(d.id));
    const z = await gz(buf, true).catch(() => null);
    const enc = z && z.length < buf.length ? 'gzip' : 'raw';
    const s = b64(enc === 'gzip' ? z : buf);
    const n = Math.ceil(s.length / PART);
    if (n > 40) throw { code: 'too-big', message: 'ไฟล์ใหญ่เกิน ~20 MB หลังบีบอัด ไม่ส่งขึ้น cloud' };
    for (let i = 0; i < n; i++) await TO(col('dwgParts').doc(d.id + '__' + i).set({ id: d.id, i, n, d: s.slice(i * PART, (i + 1) * PART), at: now() }));
    return { hasFile: true, fileSig: d.id, parts: n, enc };
  }
  async function download(d) {
    if (!S.user) throw new Error('ล็อกอินในหน้าซิงก์ก่อน แล้วค่อยโหลดไฟล์จาก cloud');
    const parts = [];
    for (let i = 0; i < d.parts; i++) { const x = await TO(col('dwgParts').doc(d.id + '__' + i).get()); if (!x.exists) throw new Error('ไฟล์บน cloud ไม่ครบ (ส่วนที่ ' + (i + 1) + ')'); parts.push(x.data().d); }
    let u8 = unb64(parts.join(''));
    if (d.enc === 'gzip') { const z = await gz(u8, false); if (!z) throw new Error('เครื่องนี้แตกไฟล์ gzip ไม่ได้ (ต้อง iOS 16.4 ขึ้นไป)'); u8 = z; }
    ok();
    return u8.buffer;
  }
  async function pushDelete(d) {
    if (!S.user) { S.dirty.delete(d.id); return; }
    try {
      await TO(col('dwgDocs').doc(d.id).set({ id: d.id, deleted: true, updatedAt: d.updatedAt, marks: {} }));
      for (let i = 0; i < (d.parts || 0); i++) await TO(col('dwgParts').doc(d.id + '__' + i).delete());
      ok();
    } catch (e) { fail(e); }
  }
  async function cloudList() {
    const box = $('sCl'); box.textContent = 'กำลังอ่านจาก cloud…';
    try {
      const snap = await TO(col('dwgDocs').get()); ok();
      const cl = {}; snap.docs.forEach(x => { const r = x.data(); if (r && r.id && !r.deleted) cl[r.id] = r; });
      const ids = [...new Set([...[...docs.values()].filter(d => !d.deleted).map(d => d.id), ...Object.keys(cl)])];
      const miss = [];
      const rows = ids.map(id => {
        const l = docs.get(id), c = cl[id]; const here = blobIds.has(id);
        let st = 'ครบ';
        if (!c) { st = 'ยังไม่ขึ้น'; miss.push(l); }
        else if (l && (l.updatedAt || 0) > (c.updatedAt || 0)) { st = 'มีแก้ใหม่'; miss.push(l); }
        else if (l && wantsFile(l) && here && c.fileSig !== id) { st = 'ไฟล์ยังไม่ขึ้น'; miss.push(l); }
        const nm = Object.values((c || l).marks || {}).filter(m => !m.del).length;
        return `<tr><td>${esc((l || c).name)}</td><td>${c ? (c.hasFile ? 'ไฟล์ + ' : '') + nm + ' จุด' : '—'}</td><td>${here ? 'มีไฟล์' : 'ไม่มีไฟล์'}</td><td>${st}</td></tr>`;
      }).join('');
      box.innerHTML = `<div class="scroll"><table class="ct"><tr><th>ไฟล์</th><th>cloud</th><th>เครื่องนี้</th><th>สถานะ</th></tr>${rows || '<tr><td colspan="4">ยังไม่มีข้อมูล</td></tr>'}</table></div>` + (miss.length ? `<div class="btns"><button class="p" id="sMiss">ส่งเฉพาะที่ขาด (${miss.length})</button></div>` : '');
      if (miss.length) $('sMiss').onclick = async () => { for (const d of miss) await push(d); cloudList(); };
    } catch (e) { fail(e); box.textContent = ''; }
  }
  function ui() {
    const chip = $('syncChip'), m = { na: 'ซิงก์: ใช้ในแอปที่ติดตั้ง', off: 'ซิงก์: ปิด', signedout: 'ซิงก์: ยังไม่ล็อกอิน', ok: 'ซิงก์: Working', sending: 'ซิงก์: กำลังส่ง…', sick: 'ซิงก์: Sick' };
    chip.dataset.s = S.state; chip.querySelector('span').textContent = m[S.state] || m.off;
    if (!$('dSync').open) return;
    $('sS').textContent = { na: 'หน้านี้เปิดอยู่ใน Claude จึงซิงก์ไม่ได้ เปิดจากลิงก์ GitHub Pages แล้วเพิ่มไปยังหน้าจอโฮมเพื่อซิงก์', off: 'ยังไม่ได้เชื่อม Firebase ข้อมูลอยู่ในเครื่องนี้เท่านั้น', signedout: 'ยังไม่ได้ล็อกอิน', ok: '🟢 Working', sending: 'กำลังติดต่อ cloud…', sick: '🔴 Sick' }[S.state];
    $('sU').textContent = S.user ? (S.user.email || S.user.uid) : '—';
    $('sL').textContent = S.last ? fmtDate(S.last) : 'ยังไม่เคยสำเร็จ';
    $('sN').textContent = blobIds.size + ' ไฟล์, รอส่ง ' + S.dirty.size;
    $('sE').textContent = S.state === 'sick' ? S.err : ''; $('sE').hidden = S.state !== 'sick';
    $('sIn').hidden = IN_ARTIFACT || !!S.user; $('sOut').hidden = $('sAll').hidden = $('sList').hidden = !S.user;
    $('sAuto').hidden = $('cfgBox').hidden = IN_ARTIFACT;
    $('sAuto').classList.toggle('on', lsGet('dwg.autoFile', false));
  }
  $('syncChip').onclick = () => { $('sCl').innerHTML = ''; $('cfgT').value = JSON.stringify(cfg()); openSheet('dSync'); ui(); };
  $('sIn').onclick = async () => {
    if (!S.auth) { await init(); if (!S.auth) return; }
    const p = new firebase.auth.GoogleAuthProvider();
    try { await S.auth.signInWithPopup(p); } catch (e) { if (/popup|operation-not-supported/.test(e.code || '')) S.auth.signInWithRedirect(p); else fail(e); }
  };
  $('sOut').onclick = () => S.auth && S.auth.signOut();
  $('sAll').onclick = async () => { const b = $('sAll'); b.disabled = true; let bad = []; for (const d of docs.values()) { if (d.deleted) continue; const r = await push(d, true); if (r !== true) bad.push(d.name + ': ' + r); } b.disabled = false; toast(bad.length ? 'ส่งไม่สำเร็จ ' + bad.length + ' ไฟล์ ดูรายละเอียดในหน้านี้' : 'ส่งขึ้น cloud ครบ ' + docs.size + ' ไฟล์'); if (bad.length) { S.state = 'sick'; S.err = bad.join('\n'); ui(); } };
  $('sList').onclick = cloudList;
  const autoT = () => { lsSet('dwg.autoFile', !lsGet('dwg.autoFile', false)); ui(); if (S.user) { docs.forEach(d => S.dirty.add(d.id)); kick(500); } };
  $('sAuto').onclick = autoT; $('sAuto').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); autoT(); } };
  $('cfgSave').onclick = () => {
    const raw = $('cfgT').value;
    if (/private_key|service_account/.test(raw)) { toast('นี่คือ service account key ห้ามใช้ในเว็บ ให้ไปลบ key นี้ใน Google Cloud IAM', 6000); return; }
    try { const m = raw.match(/\{[\s\S]*\}/); const js = m[0].replace(/([{,]\s*)([A-Za-z_]\w*)\s*:/g, '$1"$2":').replace(/'/g, '"').replace(/,\s*\}/g, '}'); const c = JSON.parse(js); if (!c.apiKey || !c.projectId || !c.appId) throw 0; lsSet('dwg.fb', c); toast('บันทึกแล้ว กำลังโหลดใหม่'); setTimeout(() => location.reload(), 600); }
    catch (e) { toast('อ่าน config ไม่ได้ ต้องมี apiKey, projectId, appId'); }
  };
  $('cfgReset').onclick = () => { try { localStorage.removeItem('dwg.fb'); } catch (e) {} location.reload(); };
  addEventListener('online', () => { if (S.user) kick(500); });
  return {
    get user() { return S.user; }, get available() { return !IN_ARTIFACT; },
    init, ui, download, pushDelete,
    dirty(id) { S.dirty.add(id); lsSet('dwg.dirty', [...S.dirty]); if (S.user) kick(); },
  };
})();

/* ---------------- start ---------------- */
if (new URLSearchParams(location.search).has('test')) { window.__V = V; window.__redraw = redraw; window.__FONTS = FONTS; }
const libReady = loadLibrary();
libReady.then(() => Sync.init());

/* ---------------- PC: files handed over by Windows ---------------- */
// 1. Installed from Edge or Chrome as an app: "Open with > DWG Viewer" on a .dwg / .dxf file (manifest file_handlers)
if ('launchQueue' in window) {
  launchQueue.setConsumer(async p => {
    const hs = (p && p.files) || []; if (!hs.length) return;
    await libReady.catch(() => {});
    const fs = []; for (const h of hs) { try { fs.push(await h.getFile()); } catch (e) {} }
    for (const f of fs.slice(1)) { try { await addFile(f.name, await f.arrayBuffer()); } catch (e) {} }
    if (fs[0]) openFile(fs[0].name, await fs[0].arrayBuffer());
  });
}
// 2. The Windows launcher (DWG Viewer.exe) serves this app from the PC itself and passes a file as ?open=/__open__/<token>
{
  const o = new URLSearchParams(location.search).get('open');
  if (o && /^\/__open__\/[\w-]{8,64}$/.test(o)) {
    history.replaceState(null, '', location.pathname);
    libReady.catch(() => {}).then(() => fetch(o, { cache: 'no-store' })).then(async r => {
      if (!r.ok) throw new Error(r.status);
      let n = 'drawing.dwg'; try { n = decodeURIComponent(r.headers.get('X-File-Name') || n); } catch (e) {}
      openFile(n, await r.arrayBuffer());
    }).catch(() => toast('เปิดไฟล์จากเครื่องไม่ได้ ลองลากไฟล์มาวางในหน้าต่างแทน', 5000));
  }
}
if (IN_ARTIFACT) $('foot').textContent += ' · หน้านี้เป็นตัวทดลอง ไฟล์ที่เปิดอาจไม่ถูกเก็บไว้หลังปิดหน้า';
if (!IN_ARTIFACT && 'serviceWorker' in navigator) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(r => { r.update().catch(() => {}); }).catch(() => {}));
  // a new version took over: reload now on the home screen, or offer it while a drawing is open
  let hadCtl = !!navigator.serviceWorker.controller, reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadCtl) { hadCtl = true; return; }
    if (reloading) return;
    if ($('viewer').hidden) { reloading = true; location.reload(); return; }
    const t = $('toast'); t.innerHTML = 'มีเวอร์ชันใหม่ <button id="tReload" style="margin-left:8px;min-height:34px;padding:0 12px;border-radius:9px;border:0;background:#2ea043;color:#03140a;font-weight:600">โหลดใหม่</button>';
    t.hidden = false; clearTimeout(toastT); $('tReload').onclick = () => { reloading = true; location.reload(); };
  });
}


/* ---------------- Drawing Compare ---------------- */
async function getBuf(d) {
  let buf = await Store.getBlob(d.id);
  if (!buf) {
    if (!d.hasFile) throw new Error('ไฟล์ ' + d.name + ' อยู่ในอีกเครื่อง แนบไฟล์นี้จากเครื่องนี้ก่อน');
    buf = await Sync.download(d); await Store.putBlob(d.id, buf); blobIds.add(d.id);
  }
  return buf;
}
const pickable = () => [...docs.values()].filter(d => !d.deleted && (blobIds.has(d.id) || d.hasFile)).sort((a, b) => (b.openedAt || b.addedAt || 0) - (a.openedAt || a.addedAt || 0));
let cpWhich = 'B';
function fillPick(aId, bId) {
  const list = pickable();
  const opts = sel => '<option value="">เลือกไฟล์</option>' + list.map(d => `<option value="${esc(d.id)}"${d.id === sel ? ' selected' : ''}>${esc(d.name)}</option>`).join('');
  $('cpA').innerHTML = opts(aId); $('cpB').innerHTML = opts(bId);
  $('cpErr').hidden = true;
}
function openPick(bId) {
  const list = pickable();
  const b = bId || list[0]?.id || '', a = list.find(d => d.id !== b)?.id || '';
  fillPick(a, b); openSheet('dCmpPick');
}
$('hCmp').onclick = () => openPick();
$('bCmp').onclick = () => { if (V.cmp) { $('cList').click(); return; } openPick(V.doc?.id); };
$('cpAddA').onclick = () => { cpWhich = 'A'; $('cpFile').click(); };
$('cpAddB').onclick = () => { cpWhich = 'B'; $('cpFile').click(); };
$('cpFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  const id = await addFile(f.name, await f.arrayBuffer());
  const a = cpWhich === 'A' ? id : $('cpA').value, b = cpWhich === 'B' ? id : $('cpB').value;
  fillPick(a, b);
});
$('cpGo').onclick = () => {
  const a = $('cpA').value, b = $('cpB').value, err = t => { $('cpErr').textContent = t; $('cpErr').hidden = false; };
  if (!a || !b) return err('เลือกให้ครบทั้งแบบเดิมและแบบใหม่');
  if (a === b) return err('แบบเดิมกับแบบใหม่เป็นไฟล์เดียวกัน เลือกอีกไฟล์หนึ่ง');
  $('dCmpPick').close(); startCompare(a, b);
};
$('cpSample').onclick = async () => {
  try {
    const [ra, rb] = await Promise.all([fetch('sample.dwg'), fetch('sample-rev-b.dxf')]);
    if (!ra.ok || !rb.ok) throw 0;
    const a = await addFile('ตัวอย่าง-ผังพื้น Rev A.dwg', await ra.arrayBuffer()), b = await addFile('ตัวอย่าง-ผังพื้น Rev B.dxf', await rb.arrayBuffer());
    $('dCmpPick').close(); startCompare(a, b);
  } catch (e) { toast('โหลดไฟล์ตัวอย่างไม่ได้'); }
};
async function startCompare(aId, bId) {
  const dA = docs.get(aId), dB = docs.get(bId); if (!dA || !dB) return;
  endCompare(true);
  showBusy('กำลังเทียบแบบ', 'อ่านแบบเดิม ' + dA.name);
  let sceneA;
  try { sceneA = await parse(dA.name, (await getBuf(dA)).slice(0), st => $('busyS').textContent = 'แบบเดิม: ' + (STAGE[st] || '')); }
  catch (err) { hideBusy(); if (!V.doc) { $('viewer').hidden = true; $('home').hidden = false; } toast('เปิดแบบเดิมไม่ได้: ' + errText(err.message || String(err)), 6000); return; }
  if (V.doc?.id !== bId) { await openDoc(bId); if (V.doc?.id !== bId) return; }
  showBusy('กำลังเทียบแบบ', 'หาเส้นที่เพิ่ม เส้นที่ลบ และข้อความที่แก้');
  await new Promise(r => setTimeout(r, 40));
  let res;
  try { res = diffScenes(sceneA, V.scene); } catch (err) { hideBusy(); toast('เทียบไม่สำเร็จ: ' + (err.message || err), 6000); return; }
  hideBusy();
  V.cmp = { res, oldName: dA.name, newName: dB.name, sel: res.areas.length ? 1 : 0, show: { '+': true, '-': true }, hits: [] };
  document.body.classList.add('cmp'); $('cmp').hidden = false;
  setTool('pan'); V.sel = null;
  const e = res.extents; V.cx = (e[0] + e[2]) / 2; V.cy = (e[1] + e[3]) / 2; V.s = clampS(Math.min(V.W / (e[2] - e[0] || 1), (V.H - 300) / (e[3] - e[1] || 1)) * 0.9);
  cmpUi(); redraw(true);
  const k = res.counts;
  if (!res.areas.length) toast('ไม่พบจุดที่เปลี่ยน แบบสองฉบับนี้เหมือนกัน', 5000);
  else if (res.common < 0.3 && k.same + k.added + k.removed > 50) toast('เส้นตรงกันแค่ ' + Math.round(res.common * 100) + '% อาจเป็นคนละแบบ หรือวางคนละพิกัด', 7000);
}
function endCompare(quiet) {
  if (!V.cmp) return;
  V.cmp = null; document.body.classList.remove('cmp'); $('cmp').hidden = true;
  if (!quiet) redraw(true);
}
function cmpUi() {
  const c = V.cmp; if (!c) return;
  const k = c.res.counts, n = c.res.areas.length, a = c.res.areas[c.sel - 1];
  $('cCur').innerHTML = n ? `จุด <b>${c.sel || '-'}</b>/${n}<span>${a ? esc(areaText(a)) : 'แตะวงสีส้มเพื่อดูแต่ละจุด'}</span>` : 'ไม่พบจุดที่เปลี่ยน<span>แบบสองฉบับเหมือนกัน</span>';
  $('cnA').textContent = k.added.toLocaleString('en-US'); $('cnR').textContent = k.removed.toLocaleString('en-US');
  const t = k.textChanged + k.textAdded + k.textRemoved; $('cTxt').textContent = t ? 'ข้อความ ' + t : '';
  $('cNm').textContent = c.oldName + ' → ' + c.newName;
  $('cAdd').setAttribute('aria-pressed', c.show['+']); $('cRem').setAttribute('aria-pressed', c.show['-']);
  $('cPrev').disabled = $('cNext').disabled = !n;
}
function goArea(no) {
  const c = V.cmp; if (!c || !c.res.areas.length) return;
  const n = c.res.areas.length; no = ((no - 1 + n) % n) + 1; c.sel = no;
  const a = c.res.areas[no - 1], bw = Math.max(a.b[2] - a.b[0], 1e-6), bh = Math.max(a.b[3] - a.b[1], 1e-6);
  V.cx = (a.b[0] + a.b[2]) / 2; V.cy = (a.b[1] + a.b[3]) / 2;
  V.s = clampS(Math.min(V.W / bw, (V.H - 320) / bh) / 1.5);
  cmpUi(); redraw(true); saveSoon();
}
$('cPrev').onclick = () => goArea((V.cmp?.sel || 1) - 1);
$('cNext').onclick = () => goArea((V.cmp?.sel || 0) + 1);
$('cClose').onclick = () => endCompare();
$('cAdd').onclick = () => { V.cmp.show['+'] = !V.cmp.show['+']; cmpUi(); redraw(); };
$('cRem').onclick = () => { V.cmp.show['-'] = !V.cmp.show['-']; cmpUi(); redraw(); };
$('cList').onclick = () => {
  const c = V.cmp; if (!c) return; const k = c.res.counts;
  $('clSum').textContent = `${c.oldName} → ${c.newName} · ${c.res.areas.length} จุด · เพิ่ม ${k.added} เส้น · ลบ ${k.removed} เส้น · ข้อความแก้ ${k.textChanged} ใหม่ ${k.textAdded} หาย ${k.textRemoved}`;
  $('clList').innerHTML = c.res.areas.map(a => {
    const w = a.words.map(x => x.from && x.to ? `"${x.from}" เป็น "${x.to}"` : x.to ? `ใหม่ "${x.to}"` : `หาย "${x.from}"`).join(', ').replace(/\n/g, ' ');
    return `<button class="ca" data-no="${a.no}"><span class="no">${a.no}</span><span class="tx"><b>${esc(areaText(a) || 'มีการเปลี่ยน')}</b><span>${esc(w || 'เลเยอร์ ' + a.layers.join(', '))}</span></span></button>`;
  }).join('') || '<p class="note">ไม่พบจุดที่เปลี่ยน</p>';
  openSheet('dCmpList');
};
$('clList').addEventListener('click', e => { const b = e.target.closest('.ca'); if (!b) return; $('dCmpList').close(); goArea(+b.dataset.no); });

let report = null;
$('cRep').onclick = async () => {
  const c = V.cmp; if (!c) return;
  showBusy('กำลังทำ Revision Report', c.res.areas.length + ' จุดที่เปลี่ยน'); await new Promise(r => setTimeout(r, 40));
  try {
    const date = new Date().toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const warn = c.res.common < 0.3 ? 'เส้นของสองฉบับตรงกันแค่ ' + Math.round(c.res.common * 100) + '% อาจเป็นคนละแบบ หรือวางคนละพิกัด' : '';
    const blobs = await buildReport(V.R, c.res, { oldName: c.oldName, newName: c.newName, date, hidden: V.hidden, font: FONT, warn });
    const base = 'Revision-Report-' + c.newName.replace(/\.[^.]+$/, '').replace(/[^\w\u0E00-\u0E7F-]+/g, '_').slice(0, 40);
    report = blobs.map((b, i) => new File([b], base + '-' + (i + 1) + '.png', { type: 'image/png' }));
    hideBusy();
    $('rpNote').textContent = report.length + ' หน้า หน้าแรกเป็นสรุปและภาพทั้งแบบ หน้าต่อไปเป็นภาพขยายแต่ละจุด กดแชร์เพื่อส่งทาง LINE หรืออีเมล';
    $('rpPages').innerHTML = report.map((f, i) => `<a href="${URL.createObjectURL(f)}" target="_blank" rel="noopener"><img alt="หน้า ${i + 1}" src="${URL.createObjectURL(f)}"></a>`).join('');
    $('rpShare').hidden = !(navigator.canShare && navigator.canShare({ files: report }));
    openSheet('dRep');
  } catch (err) { hideBusy(); toast('ทำรายงานไม่สำเร็จ: ' + (err.message || err), 6000); }
};
$('rpShare').onclick = async () => {
  if (!report) return;
  try { await navigator.share({ files: report, title: 'Revision Report', text: 'Revision Report: ' + (V.cmp ? V.cmp.oldName + ' → ' + V.cmp.newName : '') }); }
  catch (e) { if (e.name !== 'AbortError') toast('แชร์ไม่ได้ ลองกดบันทึกรูปแทน'); }
};
$('rpSave').onclick = () => {
  if (!report) return;
  report.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }, i * 400));
};


/* ---------------- select an entity, Properties, long-press menu ---------------- */
const fmtF = { n: (v, d) => fmtN(v, d), dist: v => { const f = fDist(v, V.doc?.unit ?? 0); return f.main + (f.sub ? '  (' + f.sub.replace(/^= /, '') + ')' : ''); }, area: v => { const f = fArea(v, V.doc?.unit ?? 0); return f.main + (f.sub ? '  (' + f.sub.replace(/^= /, '') + ')' : ''); } };
const wideUi = () => document.body.classList.contains('wide');
function selectEnt(ent, open) {
  V.ent = ent || null;
  if (ent) { V.sel = null; showProps(); $('props').hidden = false; }
  else if (V.propsPinned && wideUi()) showProps();
  else $('props').hidden = true;
  document.body.classList.toggle('props', !$('props').hidden);
  $('bProps').setAttribute('aria-pressed', String(!$('props').hidden));
  redraw();
}
function showProps() {
  const e = V.ent;
  if (!e) { $('pKind').textContent = 'Properties'; $('pRows').innerHTML = '<p class="note">แตะเส้นหรือข้อความในแบบเพื่อดูรายละเอียด กดค้างเพื่อเปิดเมนู</p>'; $('pActs').hidden = true; return; }
  const rows = entityProps(e, fmtF);
  $('pKind').textContent = rows[0][1];
  $('pRows').innerHTML = rows.slice(1).map(([k, v, big]) => `<span class="pk">${esc(k)}</span><span class="pv${big ? ' hl' : ''}">${esc(v)}</span>`).join('');
  $('pActs').hidden = false;
  $('pActs').querySelector('[data-p=measure]').hidden = e.kind === 'arc' || e.kind === 'text';
  $('pActs').querySelector('[data-p=export]').hidden = !(e.pts && frameBox(e.pts));
  $('pActs').querySelector('[data-p=hide]').textContent = 'ซ่อนเลเยอร์ ' + (e.layer || '0');
}
function toggleProps() {
  const show = $('props').hidden; V.propsPinned = show && wideUi();
  if (show) { showProps(); $('props').hidden = false; } else { $('props').hidden = true; V.ent = null; redraw(); }
  document.body.classList.toggle('props', !$('props').hidden); $('bProps').setAttribute('aria-pressed', String(!$('props').hidden));
}
$('bProps').onclick = toggleProps;
$('pClose').onclick = () => { V.propsPinned = false; $('props').hidden = true; V.ent = null; document.body.classList.remove('props'); $('bProps').setAttribute('aria-pressed', 'false'); redraw(); };
function entAction(a, ent) {
  const e = ent || V.ent; if (!e && a !== 'note' && a !== 'fit') return;
  if (a === 'measure') {
    if (e.kind === 'line') addMark('d', e.pts);
    else if (e.kind === 'pline' && e.closed) addMark('a', e.pts);
    else if (e.kind === 'pline') { const n = Math.min(e.pts.length - 1, 30); for (let i = 0; i < n; i++) addMark('d', [e.pts[i], e.pts[i + 1]]); if (e.pts.length - 1 > 30) toast('วัดให้ 30 ช่วงแรก'); }
    else if (e.kind === 'circle') addMark('d', [{ x: e.cx - e.r, y: e.cy }, { x: e.cx + e.r, y: e.cy }]);
    else { toast('ดูค่าของเส้นนี้ได้ใน Properties'); return; }
    V.ent = null; $('props').hidden = !V.propsPinned; document.body.classList.toggle('props', !$('props').hidden); redraw();
  } else if (a === 'hide') {
    V.hidden.add(e.layer); V.ent = null; showProps(); saveSoon(); redraw(true); toast('ซ่อนเลเยอร์ ' + e.layer + ' แล้ว เปิดคืนได้ที่ปุ่มเลเยอร์');
  } else if (a === 'only') {
    for (const l of V.scene.layers) if (l.name !== e.layer) V.hidden.add(l.name); V.hidden.delete(e.layer); saveSoon(); redraw(true); toast('แสดงเฉพาะเลเยอร์ ' + e.layer);
  } else if (a === 'all') { V.hidden.clear(); saveSoon(); redraw(true); }
  else if (a === 'copy') {
    const t = entityProps(e, fmtF).map(r => r[0] + ': ' + r[1]).join('\n');
    (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast('คัดลอกค่าแล้ว'), () => toast('คัดลอกไม่ได้ในเครื่องนี้'));
  } else if (a === 'zoom') {
    const b = entityBox(e), bw = Math.max(b[2] - b[0], 1e-6), bh = Math.max(b[3] - b[1], 1e-6);
    V.cx = (b[0] + b[2]) / 2; V.cy = (b[1] + b[3]) / 2; V.s = clampS(Math.min(V.W / bw, V.H / bh) / 1.8); redraw(true); saveSoon();
  } else if (a === 'fit') { fit(); redraw(true); saveSoon(); }
}
$('pActs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.p === 'export') { if (V.ent && V.ent.pts) openExport(frameBox(V.ent.pts)); return; } entAction(b.dataset.p); });
let ctxAt = null;
function openCtx(sx, sy, pen) {
  const w = s2w(sx, sy), ent = pickEntity(V.scene, V.hidden, w.x, w.y, (pen ? 10 : 22) / V.s);
  if (ent) selectEnt(ent);
  ctxAt = { w, ent };
  const it = [];
  if (ent) {
    if (ent.kind !== 'arc' && ent.kind !== 'text') it.push(['measure', ent.kind === 'pline' && ent.closed ? 'วัดพื้นที่รูปนี้' : 'วัดเส้นนี้']);
    if (ent.pts && frameBox(ent.pts)) it.push(['export', 'Export แผ่นนี้ (A3)']);
    it.push(['props', 'ดู Properties', 'P'], ['zoom', 'ซูมไปที่' + (ent.kind === 'text' ? 'ข้อความนี้' : 'เส้นนี้')], ['copy', 'คัดลอกค่า'], ['hide', 'ซ่อนเลเยอร์ ' + ent.layer], ['only', 'แสดงเฉพาะเลเยอร์นี้']);
  }
  it.push(['cloud', 'วง Cloud ตรงนี้'], ['note', 'ปักโน้ตตรงนี้'], ['dist', 'วัดระยะจากตรงนี้', 'D'], ['shot', 'ส่งภาพตำแหน่งนี้']);
  if (V.hidden.size) it.push(['all', 'เปิดทุกเลเยอร์']);
  it.push(['fit', 'ดูทั้งแบบ', 'F']);
  const m = $('ctx');
  m.innerHTML = `<div class="h">${esc(ent ? entityProps(ent, fmtF)[0][1] + ' · ' + ent.layer : 'ตรงนี้')}</div>` + it.map(([a, t, kb]) => `<button role="menuitem" data-c="${a}">${esc(t)}${kb ? `<kbd>${kb}</kbd>` : ''}</button>`).join('');
  m.hidden = false; m._at = now();
  // keep the menu clear of the finger: to its right, else its left, else above or below it
  const r = m.getBoundingClientRect(), gap = 28;
  let x = sx + gap, y = Math.max(8, Math.min(sy - r.height / 2, V.H - r.height - 8));
  if (x + r.width > V.W - 8) x = sx - gap - r.width;
  if (x < 8) { x = Math.max(8, Math.min(sx - r.width / 2, V.W - r.width - 8)); y = sy - gap - r.height >= 8 ? sy - gap - r.height : Math.min(sy + gap, V.H - r.height - 8); }
  m.style.left = x + 'px'; m.style.top = y + 'px';
}
function closeCtx() { $('ctx').hidden = true; }
$('ctx').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !ctxAt || now() - ($('ctx')._at || 0) < 450) return; const a = b.dataset.c; closeCtx();
  if (a === 'note') { noteAt = { ...ctxAt.w }; editNote(null); }
  else if (a === 'dist') { setTool('dist'); V.cursor = { ...ctxAt.w }; V.cursorSnap = null; commitPoint(); }
  else if (a === 'props') { V.propsPinned = wideUi(); selectEnt(ctxAt.ent, true); }
  else if (a === 'cloud') { const w = ctxAt.w, hw = 70 / V.s, hh = 45 / V.s; if (V.ent) selectEnt(null); const m = addMark('cl', [{ x: w.x - hw, y: w.y + hh }, { x: w.x + hw, y: w.y - hh }]); Object.assign(m, { col: V.mc, lw: MW[V.mw] / V.s, bz: 18 / V.s }); touchDoc(V.doc); V.sel = null; redraw(); }
  else if (a === 'shot') { if (V.ent) selectEnt(null); requestAnimationFrame(() => requestAnimationFrame(shotView)); }
  else if (a === 'export') openExport(frameBox(ctxAt.ent.pts));
  else entAction(a, ctxAt.ent);
});
document.addEventListener('pointerdown', e => { if (!$('ctx').hidden && !e.target.closest('#ctx')) closeCtx(); }, true);
cv.addEventListener('contextmenu', e => { e.preventDefault(); if (V.tool === 'pan' && V.scene) openCtx(e.offsetX, e.offsetY, false); });

/* ---------------- Canvas First: hide the toolbars, move the side rail ---------------- */
function setBare(on) { document.body.classList.toggle('bare', on); $('showChrome').hidden = !on; if (on) closeCtx(); setTimeout(resize, 0); }
$('bChrome').onclick = () => setBare(true);
$('showChrome').onclick = () => setBare(false);
(() => {
  const ur = $('ur'), grip = $('urGrip');
  const apply = pos => { if (!pos) { ur.style.left = ur.style.top = ur.style.right = ''; return; } ur.style.right = 'auto'; ur.style.left = pos.x + 'px'; ur.style.top = pos.y + 'px'; };
  const clampPos = (x, y) => { const r = ur.getBoundingClientRect(), W = innerWidth, H = innerHeight; return { x: Math.max(4, Math.min(x, W - r.width - 4)), y: Math.max(4, Math.min(y, H - r.height - 4)) }; };
  let st = lsGet('dwg.urPos', null); if (st) requestAnimationFrame(() => apply(clampPos(st.x, st.y)));
  let dr = null, lastG = 0;
  grip.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId); const r = ur.getBoundingClientRect(); dr = { dx: e.clientX - r.left, dy: e.clientY - r.top }; if (now() - lastG < 320) { lsSet('dwg.urPos', null); apply(null); dr = null; } lastG = now(); });
  grip.addEventListener('pointermove', e => { if (!dr) return; const p = clampPos(e.clientX - dr.dx, e.clientY - dr.dy); apply(p); });
  grip.addEventListener('pointerup', () => { if (!dr) return; dr = null; const r = ur.getBoundingClientRect(); lsSet('dwg.urPos', { x: r.left, y: r.top }); });
  addEventListener('resize', () => { const p = lsGet('dwg.urPos', null); if (p) apply(clampPos(p.x, p.y)); });
})();
$('iKeys').onclick = () => { $('dInfo').close(); openSheet('dKeys'); };


/* ---------------- Markup: pen, cloud, arrow, text ---------------- */
const MW = { 1: 2, 2: 3.5, 3: 6 }; // line width in screen px when drawn
V.mt = lsGet('dwg.mt', 'cl'); V.mc = lsGet('dwg.mc', '#ff3b30'); V.mw = lsGet('dwg.mw', 2);
function mkUi() {
  document.querySelectorAll('#mkbar [data-mt]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mt === V.mt)));
  document.querySelectorAll('#mkbar [data-mc]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mc === V.mc)));
  document.querySelectorAll('#mkbar [data-mw]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.mw === +V.mw)));
  redraw();
}
function mkTip() {
  const tip = { ink: 'ลากเพื่อเขียน', cl: 'ลากเป็นกรอบเพื่อวง Cloud หรือแตะเพื่อวงตรงนั้น', ar: 'ลากจากต้นไปยังจุดที่ชี้', tx: 'แตะตรงที่จะวางข้อความ' }[V.mt];
  return tip + (V.pen ? ' ด้วย Pencil · นิ้วใช้เลื่อนและซูม' : ' · ใช้ 2 นิ้วเลื่อนและซูม');
}
// pointerup, not click: right after a pen or finger stroke on the drawing some browsers drop the next click
$('mkbar').addEventListener('pointerup', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.mt) { V.mt = b.dataset.mt; lsSet('dwg.mt', V.mt); }
  else if (b.dataset.mc) { V.mc = b.dataset.mc; lsSet('dwg.mc', V.mc); }
  else if (b.dataset.mw) { V.mw = +b.dataset.mw; lsSet('dwg.mw', V.mw); }
  else if (b.id === 'mkShare') { shotView(); return; }
  mkUi();
});
let mkTextAt = null, mkTextId = null;
function editText(id) {
  mkTextId = id; const m = id && V.doc.marks[id];
  $('tText').value = m ? m.text || '' : ''; $('tDel').hidden = !m; $('tSave').textContent = m ? 'บันทึก' : 'วางข้อความ';
  openSheet('dTxt'); focusBox('tText'); setTimeout(() => { if (document.activeElement !== $('tText')) focusBox('tText'); }, 250);
}
$('tSave').onclick = () => {
  const t = $('tText').value.trim();
  if (mkTextId) { const m = V.doc.marks[mkTextId]; if (m && t) { m.text = t; m.at = now(); touchDoc(V.doc); } }
  else if (t && mkTextAt) { const m = addMark('tx', [mkTextAt], t); Object.assign(m, { col: V.mc, th: (12 + 4 * V.mw) / V.s }); touchDoc(V.doc); V.sel = null; }
  mkTextAt = null; mkTextId = null; $('dTxt').close(); redraw();
};
$('tDel').onclick = () => { if (mkTextId) { const m = V.doc.marks[mkTextId]; delMark(mkTextId); rec({ t: 'del', m }); V.sel = null; } mkTextId = null; $('dTxt').close(); redraw(); };

/* ---------------- send a picture of what is on screen ---------------- */
let shotFile = null;
async function shotView() {
  if (!V.R) return;
  // the drawing + markups as on screen, with a strip that says which drawing and when
  const W = cv.width, H = cv.height, k = V.dpr, band = Math.round(56 * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H + band;
  const x = c.getContext('2d');
  x.drawImage(cv, 0, 0);
  x.fillStyle = V.light ? '#f6f8fa' : '#161b22'; x.fillRect(0, H, W, band);
  x.fillStyle = V.light ? '#1f2328' : '#e8edf2'; x.font = `600 ${Math.round(16 * k)}px ${FONT}`; x.textBaseline = 'middle';
  const date = new Date().toLocaleString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  x.fillText(V.doc.name, Math.round(14 * k), H + band * 0.36);
  x.fillStyle = V.light ? '#57606a' : '#93a1b0'; x.font = `${Math.round(13 * k)}px ${FONT}`;
  x.fillText(date + ' · DWG Viewer', Math.round(14 * k), H + band * 0.72);
  // a scale bar: a round length close to 1/5 of the width
  const u = V.doc.unit ?? 0, worldW = V.W / V.s / 5, pow = Math.pow(10, Math.floor(Math.log10(worldW))), nice = [1, 2, 5, 10].map(f => f * pow).filter(v => v <= worldW).pop() || pow;
  const bw = nice * V.s * k, bx = W - bw - 14 * k, by = H + band * 0.4;
  x.strokeStyle = x.fillStyle = V.light ? '#1f2328' : '#e8edf2'; x.lineWidth = 2 * k;
  x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + bw, by); x.moveTo(bx, by - 5 * k); x.lineTo(bx, by + 5 * k); x.moveTo(bx + bw, by - 5 * k); x.lineTo(bx + bw, by + 5 * k); x.stroke();
  x.textAlign = 'center'; x.font = `${Math.round(12 * k)}px ${FONT}`; x.fillText(fDist(nice, u).main, bx + bw / 2, by + 15 * k);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
  const base = V.doc.name.replace(/\.[^.]+$/, '').replace(/[^\w\u0E00-\u0E7F-]+/g, '_').slice(0, 40);
  shotFile = new File([blob], base + '-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '') + '.jpg', { type: 'image/jpeg' });
  $('shImg').src = URL.createObjectURL(shotFile);
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [shotFile] }));
  $('shGo').hidden = !canShare;
  $('shNote').textContent = canShare ? 'กดแชร์ภาพแล้วเลือก LINE อีเมล หรือแอปอื่นได้' : 'เครื่องนี้แชร์ไฟล์ตรงไม่ได้ กดบันทึกภาพแล้วส่งเอง';
  openSheet('dShot');
}
$('shGo').onclick = async () => {
  if (!shotFile) return; const t = $('shMsg').value.trim();
  try { await navigator.share({ files: [shotFile], title: V.doc?.name || 'DWG Viewer', text: t || undefined }); $('dShot').close(); }
  catch (e) { if (e.name !== 'AbortError') toast('แชร์ไม่ได้ ลองกดบันทึกภาพแทน'); }
};
$('shSave').onclick = () => { if (!shotFile) return; const a = document.createElement('a'); a.href = URL.createObjectURL(shotFile); a.download = shotFile.name; document.body.appendChild(a); a.click(); a.remove(); };


/* ---------------- Fonts the user adds (Settings > ฟอนต์) ---------------- */
// Font files the user picks from Files or iCloud stay on this device only: they are licensed to the user, so they are never uploaded or synced.
// Each one is matched to the fonts named in a drawing's text styles by name, or by the user's own choice.
function ttcFirst(buf) {
  // Windows keeps Cordia New, Angsana New and others inside .ttc collections: take the first font out as a plain font
  const v = new DataView(buf); if (v.byteLength < 16 || v.getUint32(0) !== 0x74746366) return buf; // 'ttcf'
  const off = v.getUint32(12), n = v.getUint16(off + 4);
  const recs = []; for (let i = 0; i < n; i++) { const r = off + 12 + i * 16; recs.push({ tag: v.getUint32(r), sum: v.getUint32(r + 4), o: v.getUint32(r + 8), l: v.getUint32(r + 12) }); }
  let size = 12 + 16 * n; for (const r of recs) size += (r.l + 3) & ~3;
  const out = new ArrayBuffer(size), w = new DataView(out), u = new Uint8Array(out), src = new Uint8Array(buf);
  for (let i = 0; i < 12; i++) w.setUint8(i, v.getUint8(off + i));
  let p = 12 + 16 * n;
  recs.forEach((r, i) => { const q = 12 + i * 16; w.setUint32(q, r.tag); w.setUint32(q + 4, r.sum); w.setUint32(q + 8, p); w.setUint32(q + 12, r.l); u.set(src.subarray(r.o, r.o + r.l), p); p += (r.l + 3) & ~3; });
  return out;
}
function fontFamilyName(buf) {
  // the family name from the font's 'name' table (Windows Unicode entry first)
  try {
    const v = new DataView(buf), n = v.getUint16(4);
    for (let i = 0; i < n; i++) {
      const r = 12 + i * 16; if (v.getUint32(r) !== 0x6E616D65) continue; // 'name'
      const t = v.getUint32(r + 8), cnt = v.getUint16(t + 2), so = t + v.getUint16(t + 4);
      let best = '';
      for (let j = 0; j < cnt; j++) {
        const q = t + 6 + j * 12, pid = v.getUint16(q), nid = v.getUint16(q + 6), len = v.getUint16(q + 8), o = so + v.getUint16(q + 10);
        if (nid !== 1) continue;
        let str = '';
        if (pid === 3 || pid === 0) { for (let k = 0; k < len; k += 2) str += String.fromCharCode(v.getUint16(o + k)); }
        else { for (let k = 0; k < len; k++) str += String.fromCharCode(v.getUint8(o + k)); }
        const lang = v.getUint16(q + 4);
        str = str.replace(/[\u0000-\u001f]/g, '').trim();
        if (str && (!best || (pid === 3 && lang === 0x409))) best = str;
        if (pid === 3 && lang === 0x409) break;
      }
      return best;
    }
  } catch (e) {}
  return '';
}
const fkey = s => String(s || '').replace(/[\u0000-\u001f\u200b\ufeff]/g, '').replace(/\.(ttf|ttc|otf|shx)$/i, '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
let UF = lsGet('dwg.ufonts', []);           // [{ id, name, file }]
let FMAP = lsGet('dwg.fontMap', {});        // drawing font key -> user font id, or 'app' for the app's own font
const faces = new Map();                    // id -> FontFace
const cssFam = id => '"DWGU-' + id + '"';
function autoMatch(key) {
  // same name ("cordia new"), else the same first word ("cordia" ~ "cordiaupc" ~ "cordia new")
  const k = fkey(key), w = k.split(' ')[0].replace(/upc$/, '');
  return UF.find(f => fkey(f.name) === k) || UF.find(f => { const n = fkey(f.name), nw = n.split(' ')[0].replace(/upc$/, ''); return w.length >= 4 && (nw === w || n.startsWith(w) || k.startsWith(nw)); });
}
function applyFontMap() {
  const keys = new Set([...(V.scene ? V.scene.texts.map(t => t.sf).filter(Boolean) : []), ...Object.keys(FMAP)]);
  const m = {};
  for (const k of keys) {
    const pick = FMAP[k]; if (pick === 'app') continue;
    const f = (pick && UF.find(x => x.id === pick)) || (!pick && autoMatch(k));
    if (f && faces.has(f.id)) m[k] = cssFam(f.id);
  }
  // every Thai text in one font: the one the user chose, else their Cordia New when they added it
  const tp = lsGet('dwg.thaiAll', 'auto');
  const tf = tp === 'off' ? null : (tp !== 'auto' && UF.find(f => f.id === tp)) || UF.find(f => /cordia\s*new/i.test(f.name)) || null;
  FONTS.thai = tf && faces.has(tf.id) ? cssFam(tf.id) : '';
  FONTS.map = m; fontsChanged(); if (V.R) redraw(true);
}
async function loadFace(f, buf) {
  const face = new FontFace('DWGU-' + f.id, ttcFirst(buf)); await face.load();
  if (faces.has(f.id)) document.fonts.delete(faces.get(f.id));
  document.fonts.add(face); faces.set(f.id, face);
}
function fontsUi() {
  $('ufList').innerHTML = UF.length ? UF.map(f => `<div class="uf"><span class="nm"><b>${esc(f.name)}</b><span>${esc(f.file)}${faces.has(f.id) ? '' : ' · โหลดไม่ได้'}</span></span><span class="pv2" style="font-family:${esc(cssFam(f.id))}">กขค ABC 123</span>${thaiKeys().length ? `<button class="all" data-all="${esc(f.id)}">ใช้กับข้อความไทยทั้งหมด</button>` : ''}<button class="d" data-del="${esc(f.id)}">ลบ</button></div>`).join('')
    : '<p class="note">ยังไม่มีฟอนต์ที่เพิ่ม ตอนนี้ข้อความไทยแบบ Cordia New ใช้ Sarabun ซึ่งเป็นฟอนต์ฟรีที่ติดมากับแอป</p>';
  const counts = new Map(); for (const t of (V.scene?.texts || [])) if (t.sf) counts.set(t.sf, (counts.get(t.sf) || 0) + 1);
  const th = new Set(thaiKeys());
  const rows = [...counts].sort((a, b) => (th.has(b[0]) - th.has(a[0])) || b[1] - a[1]); // Thai fonts first
  $('fmSec').hidden = !rows.length;
  $('fmList').innerHTML = rows.map(([k, n]) => {
    const auto = autoMatch(k), cur = FMAP[k] || '';
    const opts = [`<option value="">${auto ? 'อัตโนมัติ: ' + esc(auto.name) : 'อัตโนมัติ (ฟอนต์ของแอป)'}</option>`, ...UF.map(f => `<option value="${esc(f.id)}"${cur === f.id ? ' selected' : ''}>${esc(f.name)}</option>`), `<option value="app"${cur === 'app' ? ' selected' : ''}>ไม่ใช้ฟอนต์ที่เพิ่ม</option>`];
    return `<label class="fm"><span class="nm"><b>${esc(k)}${th.has(k) ? ' <i class="thtag">ไทย</i>' : ''}</b><span>${n.toLocaleString('en-US')} ข้อความ</span></span><select data-k="${esc(k)}">${opts.join('')}</select></label>`;
  }).join('');
  const tp = lsGet('dwg.thaiAll', 'auto'), autoT = UF.find(f => /cordia\s*new/i.test(f.name));
  $('thAll').innerHTML = [`<option value="auto">${autoT ? 'อัตโนมัติ: ' + esc(autoT.name) : 'อัตโนมัติ (ใช้ Cordia New ถ้าเพิ่มไว้)'}</option>`, ...UF.map(f => `<option value="${esc(f.id)}"${tp === f.id ? ' selected' : ''}>${esc(f.name)}</option>`), `<option value="off"${tp === 'off' ? ' selected' : ''}>ตามฟอนต์ในแบบ</option>`].join('');
  $('thNote').textContent = FONTS.thai ? 'ข้อความไทยทุกตัวในแบบใช้ ' + (UF.find(f => cssFam(f.id) === FONTS.thai)?.name || '') + ' ไม่ว่า style จะเป็นฟอนต์อะไร' : 'ยังไม่มีฟอนต์ที่ใช้ได้ ข้อความไทยใช้ตามตารางด้านล่าง';
  const used = UF.filter(f => Object.values(FONTS.map).includes(cssFam(f.id)) || FONTS.thai === cssFam(f.id));
  $('fStat').textContent = UF.length ? 'เพิ่มไว้ ' + UF.length + ' ฟอนต์' + (used.length ? ' · แบบนี้ใช้ ' + used.map(f => f.name).join(', ') : '') : 'ใช้ฟอนต์ของแอป (ไทยใช้ Sarabun)';
}
$('fOpen').onclick = () => { $('dInfo').close(); fontsUi(); openSheet('dFonts'); };
$('ufAdd').onclick = () => $('fFile').click();
$('fFile').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; let ok = 0;
  for (const file of files) {
    try {
      const buf = await file.arrayBuffer(), id = (await sha(buf)).slice(0, 10);
      const name = fontFamilyName(ttcFirst(buf)) || file.name.replace(/\.[^.]+$/, '');
      const f = { id, name, file: file.name };
      await loadFace(f, buf);
      await Store.putBlob('font:' + id, buf);
      UF = UF.filter(x => x.id !== id).concat(f); ok++;
    } catch (err) { toast(file.name + ' ใช้เป็นฟอนต์ไม่ได้ ลองไฟล์ .ttf .otf หรือ .ttc', 5000); }
  }
  lsSet('dwg.ufonts', UF); applyFontMap(); fontsUi();
  if (ok) toast('เพิ่มฟอนต์แล้ว ' + ok + ' ไฟล์');
});
const thaiKeys = () => [...new Set((V.scene?.texts || []).filter(t => t.fk === 'th' && t.sf).map(t => t.sf))];
$('ufList').addEventListener('click', async e => {
  const all = e.target.closest('[data-all]');
  if (all) { const ks = thaiKeys(); for (const k of ks) FMAP[k] = all.dataset.all; lsSet('dwg.fontMap', FMAP); applyFontMap(); fontsUi(); toast('ใช้ ' + (UF.find(f => f.id === all.dataset.all)?.name || 'ฟอนต์นี้') + ' กับข้อความไทย ' + ks.length + ' ฟอนต์แล้ว'); return; }
  const b = e.target.closest('[data-del]'); if (!b) return; const id = b.dataset.del;
  if (faces.has(id)) document.fonts.delete(faces.get(id)); faces.delete(id);
  UF = UF.filter(f => f.id !== id); lsSet('dwg.ufonts', UF);
  for (const k of Object.keys(FMAP)) if (FMAP[k] === id) delete FMAP[k]; lsSet('dwg.fontMap', FMAP);
  await Store.delDoc('font:' + id); applyFontMap(); fontsUi();
});
$('fmList').addEventListener('change', e => {
  const s = e.target.closest('select'); if (!s) return;
  if (s.value) FMAP[s.dataset.k] = s.value; else delete FMAP[s.dataset.k];
  lsSet('dwg.fontMap', FMAP); applyFontMap(); fontsUi();
});
(async () => {
  for (const f of UF) { try { const b = await Store.getBlob('font:' + f.id); if (b) await loadFace(f, b); } catch (e) {} }
  try { await document.fonts.load('20px "Sarabun DWG"', 'กขค ABC'); } catch (e) {}
  applyFontMap();
})();


/* ---------------- iPad only: a short guided tour of the tools ---------------- */
const isIPad = /iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
$('iTour').hidden = !isIPad;
const TOUR = [
  { t: 'แถบเครื่องมือด้านซ้าย', b: 'เลื่อนและเลือก วัดระยะ พื้นที่ โน้ต Markup และรายการที่วัดไว้ อยู่ที่แถบนี้\nแตะปุ่มเพื่อเปลี่ยนโหมด', el: '.bb' },
  { t: 'แตะเส้นเพื่อดู Properties', b: 'ในโหมดเลื่อน แตะเส้นหรือข้อความในแบบ จะขึ้นชนิด เลเยอร์ ความยาว และพื้นที่ที่แผงด้านขวา\nปุ่ม Properties ด้านบนใช้เปิดค้างหรือปิดแผงนี้', el: '#bProps' },
  { t: 'กดค้างเพื่อเปิดเมนู', b: 'กดค้างบนเส้นหรือที่ว่างในแบบ จะมีเมนูวัดเส้นนี้ ซ่อนเลเยอร์ คัดลอกค่า วง Cloud ปักโน้ต และส่งภาพตำแหน่ง', el: '#cv', box: () => ({ x: V.W * 0.3, y: V.H * 0.3, w: V.W * 0.4, h: V.H * 0.3 }) },
  { t: 'Apple Pencil', b: 'ในโหมดวัดระยะ จุดวางตรงปลายปากกา\nในโหมด Markup ปากกาใช้เขียน วง Cloud ลูกศร และข้อความ เส้นหนาบางตามแรงกด\nพอใช้ปากกาแล้ว นิ้วจะใช้เลื่อนและซูมอย่างเดียว', el: '[data-tool=mk]' },
  { t: 'ท่านิ้ว', b: 'บีบ 2 นิ้วเพื่อซูม ลาก 2 นิ้วเพื่อเลื่อน\nแตะ 3 นิ้ว 1 ครั้ง = ย้อน 1 คำสั่ง\nแตะ 2 นิ้ว 2 ครั้ง = ทำซ้ำ\nแตะ 2 ครั้งที่ว่าง = ซูมเข้าตรงนั้น', el: '#ur' },
  { t: 'เทียบ Revision', b: 'เลือกแบบเดิมกับแบบใหม่ แอปวงจุดที่เปลี่ยนให้ เขียวคือเพิ่ม แดงคือลบ แล้วทำ Revision Report ส่งต่อได้', el: '#bCmp' },
  { t: 'พื้นที่แบบเต็มจอ', b: 'ปุ่มนี้ซ่อนแถบทั้งหมด เหลือแต่แบบ กด "แสดงแถบ" มุมขวาบนเพื่อเอากลับมา\nแถบวัดระยะด้านขวาลากย้ายได้ที่ขีดด้านบน', el: '#bChrome' },
  { id: 'split', t: 'แบ่งจอกับแอปอื่น', b: '1. แตะ ••• ตรงกลางขอบบนของจอ\n2. เลือก Split View แล้วเลือกแอปที่จะเปิดคู่ เช่น LINE หรือไฟล์\n3. ลากเส้นกลางจอเพื่อปรับขนาด\nเลือก Slide Over ถ้าอยากให้อีกแอปลอยอยู่ด้านข้าง\nถ้าแอปนี้เหลือแคบกว่าครึ่งจอ จะสลับเป็นหน้าจอแบบ iPhone ให้เอง' },
  { t: 'คีย์บอร์ดและตั้งค่า', b: 'ถ้าต่อคีย์บอร์ด: ⌘Z ย้อน  D วัดระยะ  A พื้นที่  M Markup  F ดูทั้งแบบ  Esc ยกเลิก\nปุ่ม (i) มีปุ่มลัดทั้งหมด ฟอนต์ ขนาดเมนู และเปิดแถบสอนนี้ใหม่ได้', el: '#bInfo' },
];
let tourI = 0;
function tourShow(i) {
  tourI = Math.max(0, Math.min(TOUR.length - 1, i)); const st = TOUR[tourI];
  $('tourT').textContent = st.t; $('tourB').textContent = st.b; $('tourN').textContent = (tourI + 1) + '/' + TOUR.length;
  $('tourPrev').disabled = tourI === 0; $('tourNext').textContent = tourI === TOUR.length - 1 ? 'เริ่มใช้งาน' : 'ถัดไป';
  $('tour').hidden = false;
  const el = document.querySelector(st.el), ring = $('tourRing'), vr = $('viewer').getBoundingClientRect();
  let b = st.box ? st.box() : null;
  if (!b && el) { const r = el.getBoundingClientRect(); if (r.width) b = { x: r.left - vr.left, y: r.top - vr.top, w: r.width, h: r.height }; }
  if (b) { ring.hidden = false; Object.assign(ring.style, { left: b.x - 6 + 'px', top: b.y - 6 + 'px', width: b.w + 12 + 'px', height: b.h + 12 + 'px' }); } else ring.hidden = true;
}
function tourEnd() { $('tour').hidden = true; $('tourRing').hidden = true; lsSet('dwg.tourIpad', true); }
function tourStart() { if (document.body.classList.contains('bare')) setBare(false); setTool('pan'); tourShow(0); }
$('tourNext').onclick = () => tourI === TOUR.length - 1 ? tourEnd() : tourShow(tourI + 1);
$('tourPrev').onclick = () => tourShow(tourI - 1);
$('tourSkip').onclick = tourEnd;
$('iTour').onclick = () => { $('dInfo').close(); tourStart(); };
$('iSplit').hidden = !isIPad;
$('iSplit').onclick = () => { $('dInfo').close(); if (document.body.classList.contains('bare')) setBare(false); setTool('pan'); tourShow(TOUR.findIndex(x => x.id === 'split')); };
addEventListener('resize', () => { if (!$('tour').hidden) tourShow(tourI); });
// first drawing opened on an iPad: show the tour once
const tourWatch = setInterval(() => { if (!isIPad || lsGet('dwg.tourIpad', false)) { clearInterval(tourWatch); return; } if (V.R && !$('viewer').hidden && $('busy').hidden) { clearInterval(tourWatch); setTimeout(tourStart, 600); } }, 700);

$('thAll').addEventListener('change', e => { lsSet('dwg.thaiAll', e.target.value); applyFontMap(); fontsUi(); });
$('fRedraw').onclick = async () => {
  for (const f of UF) { if (!faces.has(f.id)) { try { const b = await Store.getBlob('font:' + f.id); if (b) await loadFace(f, b); } catch (e) {} } }
  applyFontMap(); fontsUi(); $('dFonts').close(); toast('วาดแบบใหม่ด้วยฟอนต์ที่ตั้งไว้แล้ว');
};


/* ---------------- device: auto, iPhone, iPad mini 5, iPad Pro 12.9 ---------------- */
// The iPad layout (tools on the left, Properties on the right) or the phone layout, plus sizes that suit each screen.
const DEV = {
  iphone: { wide: false, label: 'จอเล็ก แถบเครื่องมือด้านล่าง' },
  mini: { wide: true, pw: 250, uz: 1, label: 'แถบเครื่องมือซ้าย Properties 250 px ขนาดเมนู 100%' },
  gen10: { wide: true, pw: 270, uz: 1.1, label: 'แถบเครื่องมือซ้าย Properties 270 px ขนาดเมนู 110% ใช้ได้กับ Apple Pencil USB-C' },
  pro: { wide: true, pw: 300, uz: 1.2, label: 'แถบเครื่องมือซ้าย Properties 300 px ขนาดเมนู 120%' },
};
function applyDevice(fromPick) {
  const d = lsGet('dwg.device', 'auto'), pf = DEV[d];
  // A chosen iPad keeps the iPad layout, unless Split View leaves the app narrower than 600 px.
  const wide = pf ? pf.wide && innerWidth >= 600 && innerHeight >= 500 : innerWidth >= 740 && innerHeight >= 600;
  document.body.classList.toggle('wide', wide);
  document.documentElement.style.setProperty('--pw', (pf && pf.pw ? pf.pw : innerWidth >= 1200 ? 300 : innerWidth < 900 ? 250 : 270) + 'px');
  if (fromPick && pf && pf.uz) { lsSet('dwg.uiz', pf.uz); applyZ(); }
  $('devSel').value = d;
  $('devNote').textContent = pf ? pf.label : 'ตอนนี้ใช้หน้าจอแบบ' + (wide ? ' iPad' : ' iPhone') + ' ตามขนาดจอ';
  if (!$('viewer').hidden) { resize(); if (!$('tour').hidden) tourShow(tourI); }
}
$('devSel').addEventListener('change', e => { lsSet('dwg.device', e.target.value); applyDevice(true); });
addEventListener('resize', () => applyDevice(false));
applyDevice(false);


/* Stop iPadOS from selecting text under a long press in the viewer (it showed Copy / Translate / Share over the app's menu). */
const editable = el => el && el.closest && el.closest('input,textarea,select,[contenteditable]');
document.addEventListener('selectstart', e => { if (!$('viewer').hidden && !editable(e.target)) e.preventDefault(); });
document.addEventListener('contextmenu', e => { if (!$('viewer').hidden && !editable(e.target) && e.target !== cv) e.preventDefault(); });
document.addEventListener('selectionchange', () => {
  if ($('viewer').hidden) return;
  const sel = getSelection(); if (!sel || sel.isCollapsed) return;
  if (!editable(sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement))) sel.removeAllRanges();
});


/* ---------------- in-app mini keyboard (Thai / ABC / 123 / site words) ---------------- */
// iPadOS does not always raise its keyboard for a box opened by a Pencil tap, and its keyboard covers half the drawing.
// This small keyboard types straight into the box. "ใช้คีย์บอร์ดระบบ" switches back to the iPad keyboard.
const KB = {
  th: [['ๅ/-ภถุึคตจขช', '+๑๒๓๔ู฿๕๖๗๘๙'], ['ๆไำพะัีรนยบลฃ', '๐"ฎฑธํ๊ณฯญฐ,ฅ'], ['ฟหกดเ้่าสวง', 'ฤฆฏโฌ็๋ษศซ.'], ['ผปแอิืทมใฝ', '()ฉฮฺ์?ฒฬฦ']],
  en: [['qwertyuiop', 'QWERTYUIOP'], ['asdfghjkl', 'ASDFGHJKL'], ['zxcvbnm,.', 'ZXCVBNM?!']],
  num: [['1234567890'], ['.,-/+×()=%'], ['°@#:;"\'_~*']],
};
const KB_UNITS = ['mm', 'cm', 'm', 'm²', 'ม.', 'ซม.'];
const KB_WORDS = ['แก้ไขตามที่วง', 'ตรวจสอบหน้างาน', 'ยืนยันระยะ', 'ตามแบบ', 'ย้ายตำแหน่ง', 'เพิ่ม', 'ตัดออก', 'ระดับ', 'ท่อ', 'ผนัง', 'พื้น', 'คาน', 'เสา', 'ประตู', 'หน้าต่าง', 'สปริงเกอร์', 'ด่วน'];
const kbMode = () => lsGet('dwg.kb', 'app');
function kbInsert(ta, str) {
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  ta.setRangeText(str, a, b, 'end'); ta.dispatchEvent(new Event('input', { bubbles: true }));
}
function kbBack(ta) {
  const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? a;
  if (a !== b) ta.setRangeText('', a, b, 'end');
  else if (a > 0) { const cut = Array.from(ta.value.slice(0, a)).pop().length; ta.setRangeText('', a - cut, a, 'end'); }
  ta.dispatchEvent(new Event('input', { bubbles: true }));
}
function kbBuild(box) {
  const ta = $(box.dataset.for), st = box._st || (box._st = { lay: 'th', sh: 0 });
  const btn = (t, cls, act, label) => `<button type="button" class="${cls || ''}" data-k="${act}"${label ? ` aria-label="${label}"` : ''}>${esc(t)}</button>`;
  let html = '';
  if (st.lay === 'wd') {
    html += '<div class="ws">' + KB_WORDS.map(w => btn(w, 'wd', 'w:' + w)).join('') + '</div>';
    html += '<div class="kr">' + KB_UNITS.map(u => btn(u, '', 'w:' + u)).join('') + '</div>';
  } else {
    for (const row of KB[st.lay]) {
      const chars = Array.from(row[Math.min(st.sh, row.length - 1)]);
      html += '<div class="kr">' + chars.map(c => btn(/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(c) ? '\u25CC' + c : c, '', 'c:' + c)).join('') + '</div>';
    }
  }
  const tab = (id, t) => `<button type="button" class="fn" data-k="lay:${id}" aria-pressed="${st.lay === id}">${t}</button>`;
  html += '<div class="kr">' + tab('th', 'ไทย') + tab('en', 'ABC') + tab('num', '123') + tab('wd', 'คำ') +
    (st.lay === 'th' || st.lay === 'en' ? `<button type="button" class="fn" data-k="sh" aria-pressed="${!!st.sh}" aria-label="Shift">⇧</button>` : '') +
    btn('เว้นวรรค', 'sp', 'c: ') + btn('⌫', 'fn', 'bk', 'ลบ') + btn('↵', 'fn', 'c:\n', 'ขึ้นบรรทัดใหม่') + '</div>';
  box.innerHTML = html;
  ta.setAttribute('inputmode', 'none');
}
function kbSetup(box) {
  const ta = $(box.dataset.for);
  const sw = document.createElement('button'); sw.type = 'button'; sw.className = 'kbsw'; box.after(sw);
  const sync = () => {
    const app = kbMode() === 'app';
    box.hidden = !app; sw.textContent = app ? 'ใช้คีย์บอร์ดระบบแทน' : 'ใช้คีย์บอร์ดเล็กของแอป';
    if (app) kbBuild(box); else ta.removeAttribute('inputmode');
  };
  box._sync = sync; sync();
  sw.addEventListener('click', () => {
    lsSet('dwg.kb', kbMode() === 'app' ? 'sys' : 'app');
    document.querySelectorAll('.kb').forEach(b => b._sync && b._sync());
    ta.blur(); ta.focus();
  });
  let rep = null;
  const stop = () => { clearTimeout(rep); clearInterval(rep); rep = null; box.querySelectorAll('.dn').forEach(b => b.classList.remove('dn')); };
  box.addEventListener('pointerdown', e => {
    const b = e.target.closest('button'); if (!b) return;
    e.preventDefault(); // keep the caret in the box
    const k = b.dataset.k, st = box._st; b.classList.add('dn');
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
    if (k === 'bk') { kbBack(ta); rep = setTimeout(() => { rep = setInterval(() => kbBack(ta), 70); }, 400); return; }
    if (k.startsWith('c:')) { kbInsert(ta, k.slice(2)); if (st.sh === 1 && st.lay === 'en') { st.sh = 0; kbBuild(box); } return; }
    if (k.startsWith('w:')) { const w = k.slice(2), a = ta.selectionStart || 0, prev = ta.value[a - 1]; kbInsert(ta, (prev && !/\s/.test(prev) && !KB_UNITS.includes(w) ? ' ' : '') + w); return; }
    if (k.startsWith('lay:')) { st.lay = k.slice(4); st.sh = 0; kbBuild(box); return; }
    if (k === 'sh') { st.sh = st.sh ? 0 : 1; kbBuild(box); }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => box.addEventListener(t, stop));
}
document.querySelectorAll('.kb').forEach(kbSetup);
// Open the box with its caret ready. The app keyboard needs no system focus trick; the system one gets focus inside the tap itself.
function focusBox(id) { const ta = $(id); try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); } const n = ta.value.length; ta.setSelectionRange(n, n); }


/* ---------------- Export sheets to A3 (PDF) ---------------- */
// A sheet is a title-block frame: picked by the user (Properties or long press) or found by its paper shape.
let EX = { sheets: [], on: [] };
const exKey = b => b.map(v => Math.round(v)).join(',');
function openExport(pick) {
  if (!V.scene) return;
  const found = findSheets(V.scene, V.hidden);
  let boxes = found.slice();
  if (pick && !boxes.some(b => exKey(b) === exKey(pick))) boxes.unshift(pick);
  // each sheet keeps its place in the drawing (pos) and its sheet number from the title block (no)
  EX = { sheets: boxes.map((b, pos) => ({ b, pos, no: sheetNo(b), on: pick ? exKey(b) === exKey(pick) : true })), pick: pick ? exKey(pick) : '' };
  exGroupsInit();
  // ticks saved for this drawing come back, a sheet picked from Properties is added to them
  const sv = V.doc.exSel;
  if (sv && sv.on) { const on = new Set(sv.on); EX.sheets.forEach(x => { x.on = on.has(exKey(x.b)) || exKey(x.b) === EX.pick; }); EX.sheets.forEach(x => { if (x.on) exGroup(x).on = true; }); }
  if (pick) { const x = EX.sheets.find(x => exKey(x.b) === EX.pick); if (x) exGroup(x).on = true; } // the picked sheet always shows
  exSort();
  $('exNote').textContent = found.length ? `พบกรอบแผ่นงาน ${found.length} แผ่นในแบบ` + (pick ? ' ติ๊กแผ่นที่เลือกไว้ให้แล้ว' : '') : (pick ? 'ใช้กรอบที่เลือกไว้' : 'ยังไม่พบกรอบแผ่นงาน แตะกรอบ title block ในแบบ แล้วกด "Export แผ่นนี้" ที่ Properties');
  if (sv && sv.on) $('exNote').textContent += ` · ใช้การเลือกที่บันทึกไว้ ${new Date(sv.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  exGroups(); exList(); openSheet('dExport');
  if (pick) setTimeout(() => { const r = $('exList').querySelector('.exr.pk'); if (r) r.scrollIntoView({ block: 'center' }); }, 60);
}
// Sort by sheet number, letters then the number from small to large (A-02, ME-02 ... ME-08, ME-10), or keep the drawing's order.
const natCmp = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
// Groups are the letters before the number (A, ME, EE…). Each can be shown or left out, and moved earlier or later; the order is kept on this device.
const exPrefix = no => (/^[A-Z]+/.exec(no || '') || [''])[0] || '-';
function exGroupsInit() {
  const keys = [...new Set(EX.sheets.map(x => exPrefix(x.no)))];
  const saved = lsGet('dwg.exGrp', []), order = [];
  for (const g of saved) if (keys.includes(g.k)) order.push({ k: g.k, on: g.on !== false });
  for (const k of keys.filter(k => !order.some(g => g.k === k)).sort((a, b) => (a === '-') - (b === '-') || natCmp(a, b))) order.push({ k, on: true });
  EX.groups = order;
  if (!EX.pick) EX.sheets.forEach(x => { x.on = exGroup(x).on; });
}
const exGroup = x => EX.groups.find(g => g.k === exPrefix(x.no));
const exSaveGroups = () => lsSet('dwg.exGrp', [...lsGet('dwg.exGrp', []).filter(g => !EX.groups.some(h => h.k === g.k)), ...EX.groups]);
function exSort() {
  const by = $('exSort').value, gi = x => EX.groups.indexOf(exGroup(x));
  EX.sheets.sort((a, b) => by === 'pos' ? a.pos - b.pos : gi(a) - gi(b) || natCmp(a.no, b.no) || a.pos - b.pos);
}
function exGroups() {
  const cnt = k => EX.sheets.filter(x => exPrefix(x.no) === k).length, n = EX.groups.length;
  $('exGrp').innerHTML = EX.groups.map((g, i) => `<span class="gc${g.on ? ' on' : ''}"><button type="button" class="mv" data-m="-1" data-k="${esc(g.k)}" aria-label="ย้าย ${esc(g.k)} ขึ้นก่อน"${i ? '' : ' disabled'}>‹</button><button type="button" class="tgl" data-k="${esc(g.k)}" aria-pressed="${g.on}">${g.on ? '✓ ' : ''}${esc(g.k === '-' ? 'ไม่มีเลข' : g.k)} <small>${cnt(g.k)}</small></button><button type="button" class="mv" data-m="1" data-k="${esc(g.k)}" aria-label="ย้าย ${esc(g.k)} ไปหลัง"${i < n - 1 ? '' : ' disabled'}>›</button></span>`).join('');
}
const exVisible = x => exGroup(x).on;
$('exGrp').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]'); if (!b) return;
  const i = EX.groups.findIndex(g => g.k === b.dataset.k), g = EX.groups[i];
  if (b.dataset.m) { const j = i + +b.dataset.m; if (j < 0 || j >= EX.groups.length) return; EX.groups.splice(i, 1); EX.groups.splice(j, 0, g); }
  else { g.on = !g.on; EX.sheets.forEach(x => { if (exGroup(x) === g) x.on = g.on; }); }
  exSaveGroups(); exSort(); exGroups(); exList();
});
$('exGrpAll').onclick = () => { const all = !EX.groups.every(g => g.on); EX.groups.forEach(g => { g.on = all; }); EX.sheets.forEach(x => { x.on = all; }); exSaveGroups(); exGroups(); exList(); };
$('exSort').onchange = () => { exSort(); exList(); };
function exList() {
  const L = $('exList'); L.innerHTML = '';
  EX.sheets.forEach((x, i) => {
    if (!exVisible(x)) return;
    const b = x.b, row = document.createElement('label'); row.className = 'exr' + (exKey(b) === EX.pick ? ' pk' : '');
    const th = document.createElement('canvas'); th.width = 120; th.height = 85;
    const land = b[2] - b[0] >= b[3] - b[1]; if (!land) { th.width = 60; th.height = 85; }
    const s = Math.min(th.width / (b[2] - b[0]), th.height / (b[3] - b[1]));
    requestAnimationFrame(() => V.R.draw(th.getContext('2d'), { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, s, W: th.width, H: th.height, dpr: 1 }, { light: $('exWhite').checked, hidden: V.hidden, fast: true }));
    row.innerHTML = `<input type="checkbox" data-i="${i}"${x.on ? ' checked' : ''}><span class="nm">${esc(x.no || 'ไม่มีเลขแผ่น')}<small>หน้า ${i + 1} · ${land ? 'แนวนอน' : 'แนวตั้ง'}</small></span>`;
    row.insertBefore(th, row.children[1]);
    const mg = document.createElement('button'); mg.type = 'button'; mg.className = 'mag'; mg.dataset.z = i; mg.setAttribute('aria-label', 'ขยายดู ' + (x.no || 'แผ่นนี้')); mg.innerHTML = MAG_SVG; row.appendChild(mg);
    L.appendChild(row);
  });
  exCount();
}
// The sheet number from the title block: a code like A-02 or ME-03 in the frame's lower right part, the largest one there.
function sheetNo(b) {
  const w = b[2] - b[0], h = b[3] - b[1]; let best = null;
  for (const t of V.scene.texts) {
    if (t.x < b[0] + w * 0.6 || t.x > b[2] || t.y < b[1] || t.y > b[1] + h * 0.3) continue;
    const m = /^\s*([A-Z]{1,3}-?\d{1,3}[A-Z]?)\s*$/.exec(t.lines.join(' ')); if (m && (!best || t.h > best.h)) best = { h: t.h, s: m[1] };
  }
  return best ? best.s : '';
}
function exCount() { const n = EX.sheets.filter(x => x.on).length, vis = EX.sheets.filter(exVisible); $('exGo').disabled = !n; $('exGo').textContent = n ? `ดูตัวอย่าง PDF ${n} แผ่น` : 'เลือกแผ่นก่อน'; $('exAll').textContent = vis.length && vis.every(x => x.on) ? 'ไม่เลือกทั้งหมด' : 'เลือกทั้งหมด'; }
const MAG_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5M8.5 11h5M11 8.5v5"/></svg>';
$('exList').addEventListener('click', e => {
  const b = e.target.closest('.mag'); if (!b) return; e.preventDefault(); e.stopPropagation();
  const vis = EX.sheets.filter(exVisible); zoomOpen(vis.map((x) => ({ b: x.b, no: x.no || 'ไม่มีเลขแผ่น', pg: EX.sheets.indexOf(x) + 1 })), vis.indexOf(EX.sheets[+b.dataset.z]));
});
$('exList').addEventListener('change', e => { if (e.target.dataset.i != null) { EX.sheets[+e.target.dataset.i].on = e.target.checked; exCount(); } });
$('exAll').onclick = () => { const vis = EX.sheets.filter(exVisible), all = !vis.every(x => x.on); vis.forEach(x => { x.on = all; }); exList(); };
$('exWhite').onchange = exList;
let exFile = null, PV = [];
// Preview: every ticked sheet as a page; a page taken out with ✕ stays in the list, marked in red, and is left out of the file.
$('exGo').onclick = async () => {
  const pick = EX.sheets.filter(x => x.on); if (!pick.length) return; // in the list's order
  $('dExport').close(); $('exDone').hidden = true; exFile = null;
  const outSaved = new Set((V.doc.exSel && V.doc.exSel.out) || []);
  PV = pick.map(x => ({ b: x.b, out: outSaved.has(exKey(x.b)), no: x.no }));
  const L = $('pvList'); L.innerHTML = '';
  PV.forEach((pg, i) => {
    const land = pg.b[2] - pg.b[0] >= pg.b[3] - pg.b[1];
    const d = document.createElement('div'); d.className = 'pvp'; d.dataset.i = i; d.style.setProperty('--ar', land ? '1.4142' : '0.7071');
    d.innerHTML = `<img alt="ตัวอย่างหน้า ${i + 1}"><button class="mag" type="button" data-a="zoom" aria-label="ขยายดูหน้า ${i + 1}">${MAG_SVG}</button><button class="x" type="button" data-a="out" aria-label="นำหน้านี้ออก">✕</button>
      <div class="pl"><b>${esc(pg.no || 'แผ่น ' + (i + 1))}</b><small>หน้า ${i + 1} · A3 ${land ? 'แนวนอน' : 'แนวตั้ง'}</small></div>
      <div class="rm"><span>* ผู้ใช้นำหน้านี้ออกเอง ไม่รวมในไฟล์</span><button type="button" data-a="in">นำกลับ</button></div>`;
    if (pg.out) d.classList.add('out');
    L.appendChild(d);
  });
  pvCount(); openSheet('dPrev');
  const opt = { dpi: 48, light: $('exWhite').checked, hidden: V.hidden, marks: $('exMk').checked ? liveMarks().filter(isMarkup) : [], drawMark: drawMarkup, font: FONT };
  for (let i = 0; i < PV.length; i++) {
    if (!$('dPrev').open) break;
    await new Promise(r => setTimeout(r, 15));
    const pg = renderSheet(V.R, PV[i].b, opt), img = L.children[i] && L.children[i].querySelector('img');
    if (img) img.src = pg.canvas.toDataURL('image/jpeg', 0.8);
    pg.canvas.width = pg.canvas.height = 0;
  }
};
function pvCount() {
  const k = PV.filter(p => !p.out).length;
  $('pvT').textContent = `ตัวอย่าง PDF · ${k} จาก ${PV.length} หน้า`;
  $('pvGo').disabled = !k; $('pvGo').textContent = k ? `Export PDF ${k} หน้า` : 'ไม่มีหน้าที่จะ Export';
}
$('pvList').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  const d = b.closest('.pvp'), i = +d.dataset.i;
  if (b.dataset.a === 'zoom') { zoomOpen(PV.map((p, k) => ({ b: p.b, no: p.no || 'แผ่น ' + (k + 1), pg: k + 1 })), i); return; }
  PV[i].out = b.dataset.a === 'out';
  d.classList.toggle('out', PV[i].out); $('exDone').hidden = true; exFile = null; pvCount();
});
$('pvGo').onclick = async () => {
  const keep = PV.filter(p => !p.out); if (!keep.length) return;
  $('pvGo').disabled = true; const old = $('pvGo').textContent;
  try {
    const marks = $('exMk').checked ? liveMarks().filter(isMarkup) : [];
    const pages = [];
    for (let i = 0; i < keep.length; i++) {
      $('pvGo').textContent = `กำลังสร้างหน้า ${i + 1}/${keep.length}…`; await new Promise(r => setTimeout(r, 30));
      pages.push(renderSheet(V.R, keep[i].b, { dpi: +$('exDpi').value, light: $('exWhite').checked, hidden: V.hidden, marks, drawMark: drawMarkup, font: FONT }));
      // keep memory low on iPad: turn each page into its JPEG right away
      pages[i] = { ...pages[i], jpeg: await new Promise(ok => pages[i].canvas.toBlob(ok, 'image/jpeg', 0.9)), cw: pages[i].canvas.width, ch: pages[i].canvas.height };
      pages[i].canvas.width = pages[i].canvas.height = 0;
    }
    $('pvGo').textContent = 'กำลังรวมเป็น PDF…'; await new Promise(r => setTimeout(r, 30));
    const blob = await makePdf(pages);
    const base = V.doc.name.replace(/\.[^.]+$/, '').replace(/[^\w\u0E00-\u0E7F-]+/g, '_').slice(0, 40);
    exFile = new File([blob], `${base}-A3-${keep.length}p.pdf`, { type: 'application/pdf' });
    const outN = PV.length - keep.length;
    $('exDone').hidden = false; $('exDoneT').textContent = `${exFile.name} · ${(blob.size / 1048576).toFixed(1)} MB` + (outN ? ` · ไม่รวม ${outN} หน้าที่นำออก` : '');
    $('exShare').hidden = !(navigator.canShare && navigator.canShare({ files: [exFile] }));
  } catch (err) { toast('Export ไม่สำเร็จ: ' + (err.message || err)); }
  $('pvGo').textContent = old; $('pvGo').disabled = false; pvCount();
};
$('exShare').onclick = async () => { if (!exFile) return; try { await navigator.share({ files: [exFile], title: exFile.name }); } catch (e) { if (e.name !== 'AbortError') toast('แชร์ไม่ได้ ลองกดบันทึกไฟล์แทน'); } };
$('exSave').onclick = () => { if (!exFile) return; const a = document.createElement('a'); a.href = URL.createObjectURL(exFile); a.download = exFile.name; document.body.appendChild(a); a.click(); a.remove(); };
$('dPrev').addEventListener('close', () => { $('pvList').innerHTML = ''; });
if (new URLSearchParams(location.search).has('test')) window.__EX = () => EX;
$('iExport').onclick = () => { $('dInfo').close(); openExport(null); };


/* ---------------- Magnifier: one sheet large, to read it before export ---------------- */
// Drawn quickly first, then again sharp; pinch, double tap or + − to zoom, ‹ › to step through the sheets.
const ZM = { list: [], i: 0, z: 1, tok: 0 };
function zoomOpen(list, i) { if (!list.length) return; ZM.list = list; if (!$('dZoom').open) $('dZoom').showModal(); zoomShow(Math.max(0, i)); }
function zoomShow(i) {
  ZM.i = (i + ZM.list.length) % ZM.list.length; const it = ZM.list[ZM.i], tok = ++ZM.tok;
  $('zT').textContent = it.no + ' · หน้า ' + it.pg; $('zPrev').disabled = $('zNext').disabled = ZM.list.length < 2;
  zoomSet(1);
  const opt = { light: $('exWhite').checked, hidden: V.hidden, marks: $('exMk').checked ? liveMarks().filter(isMarkup) : [], drawMark: drawMarkup, font: FONT, margin: 2 };
  const draw = dpi => { if (tok !== ZM.tok || !$('dZoom').open) return; const pg = renderSheet(V.R, it.b, { ...opt, dpi }); $('zImg').src = pg.canvas.toDataURL('image/jpeg', 0.88); pg.canvas.width = pg.canvas.height = 0; };
  setTimeout(() => draw(60), 10); setTimeout(() => draw(220), 120);
}
function zoomSet(z, fx, fy) { // fx, fy: the point (in the box) that stays put
  const box = $('zBox'), img = $('zImg'); z = Math.max(1, Math.min(8, z));
  const r = box.getBoundingClientRect(), px = fx ?? r.width / 2, py = fy ?? r.height / 2;
  const ux = (box.scrollLeft + px) / (img.offsetWidth || 1), uy = (box.scrollTop + py) / (img.offsetHeight || 1);
  ZM.z = z; img.style.width = (z * 100) + '%';
  box.scrollLeft = ux * img.offsetWidth - px; box.scrollTop = uy * img.offsetHeight - py;
  $('zPct').textContent = Math.round(z * 100) + '%'; $('zOut').disabled = z <= 1; $('zIn').disabled = z >= 8;
}
$('zIn').onclick = () => zoomSet(ZM.z * 1.6); $('zOut').onclick = () => zoomSet(ZM.z / 1.6);
$('zPrev').onclick = () => zoomShow(ZM.i - 1); $('zNext').onclick = () => zoomShow(ZM.i + 1);
$('zClose').onclick = () => $('dZoom').close();
$('dZoom').addEventListener('close', () => { ZM.tok++; $('zImg').removeAttribute('src'); });
{ // pinch and double tap inside the box
  const box = $('zBox'), P = new Map(); let pin = null, lastTap = 0;
  box.addEventListener('pointerdown', e => {
    P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (P.size === 2) { const [a, b] = [...P.values()], r = box.getBoundingClientRect(); pin = { d: Math.hypot(a.x - b.x, a.y - b.y), z: ZM.z, fx: (a.x + b.x) / 2 - r.left, fy: (a.y + b.y) / 2 - r.top }; }
    else if (P.size === 1) { const t = now(), r = box.getBoundingClientRect(); if (t - lastTap < 320) { zoomSet(ZM.z > 1.5 ? 1 : 3, e.clientX - r.left, e.clientY - r.top); lastTap = 0; } else lastTap = t; }
  });
  box.addEventListener('pointermove', e => {
    const was = P.get(e.pointerId); if (!was) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (P.size === 1) { box.scrollLeft -= e.clientX - was.x; box.scrollTop -= e.clientY - was.y; return; } // one finger drags the sheet
    if (pin && P.size === 2) { e.preventDefault(); const [a, b] = [...P.values()]; zoomSet(pin.z * Math.hypot(a.x - b.x, a.y - b.y) / pin.d, pin.fx, pin.fy); }
  });
  const up = e => { P.delete(e.pointerId); if (P.size < 2) pin = null; };
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => box.addEventListener(t, up));
  box.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false }); // keep Safari's own page zoom out of the way
}


/* ---------------- Save the Export choice with the drawing ---------------- */
// Ticked sheets and pages taken out in the preview are kept with this drawing on this device, so they are there after closing, reopening or a new tab.
function exSave(fromPreview) {
  if (!V.doc) return;
  const prev = V.doc.exSel || {};
  const out = fromPreview ? PV.filter(p => p.out).map(p => exKey(p.b)) : (prev.out || []);
  const on = fromPreview ? [...new Set([...(prev.on || EX.sheets.filter(x => x.on).map(x => exKey(x.b)))])] : EX.sheets.filter(x => x.on).map(x => exKey(x.b));
  V.doc.exSel = { on, out, at: Date.now() };
  Store.putDoc(V.doc);
  toast(fromPreview ? `บันทึกแล้ว ${PV.filter(p => !p.out).length} หน้า นำออก ${out.length} หน้า` : `บันทึกการเลือกแล้ว ${on.length} แผ่น`, 1600);
}
$('exSaveSel').onclick = () => exSave(false);
$('pvSaveSel').onclick = () => exSave(true);
$('exClearSel').onclick = () => { if (!V.doc) return; delete V.doc.exSel; Store.putDoc(V.doc); $('dExport').close(); openExport(null); toast('ล้างการเลือกที่บันทึกไว้แล้ว', 1400); };
