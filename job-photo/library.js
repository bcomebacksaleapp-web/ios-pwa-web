// library.js — คลังรูปในเครื่อง (IndexedDB) + ซิงก์ Firestore ระหว่างคอมกับ iPhone (Firebase Spark ฟรี)
// เอกสาร users/{uid}/jobphoto/{id}       = ข้อมูลรูป + ค่าที่ปรับไว้ + รูปย่อ (เล็ก)
// เอกสาร users/{uid}/jobphotoPhotos/{id} = รูปต้นฉบับย่อแล้ว (base64 ≤ 900,000 ตัวอักษร)

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* เต็ม */ } };
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { /* ไม่รองรับ */ }

export const META = {}; // id -> {id,name,createdAt,updatedAt,deleted,thumb,photoSig,st}
export const PH = {};   // id -> {id,photo,sig,hi}
export const sigOf = (s) => (s ? s.length + ':' + s.slice(-48) : '');
export const live = () => Object.values(META).filter((m) => !m.deleted).sort((a, b) => b.createdAt - a.createdAt);
export const newId = () => now().toString(36) + Math.random().toString(36).slice(2, 7);

// ---------- IndexedDB ----------
let db = null;
const open = () => (db ? Promise.resolve(db) : new Promise((res, rej) => {
  const r = indexedDB.open('jobphoto', 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta', { keyPath: 'id' }); d.createObjectStore('photos', { keyPath: 'id' }); };
  r.onsuccess = () => { db = r.result; res(db); }; r.onerror = () => rej(r.error);
}));
const tx = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode); let out; const q = fn(t.objectStore(store)); if (q) q.onsuccess = () => { out = q.result; }; t.oncomplete = () => res(out); t.onerror = () => rej(t.error); }); };
export const IDB = { all: (s) => tx(s, 'readonly', (st) => st.getAll()), put: (s, o) => tx(s, 'readwrite', (st) => st.put(o)), del: (s, id) => tx(s, 'readwrite', (st) => st.delete(id)) };
export async function loadAll() {
  for (const m of (await IDB.all('meta')) || []) META[m.id] = m;
  for (const p of (await IDB.all('photos')) || []) PH[p.id] = p;
}

// ---------- รูป ----------
function fit(img, maxSide) {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height, k = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas'); c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); return c;
}
// ย่อให้ไม่เกิน 900,000 ตัวอักษร (Firestore จำกัด 1 MiB ต่อเอกสาร)
function cloudJpeg(img) {
  let c = fit(img, 1280), q = 0.7, s = c.toDataURL('image/jpeg', q);
  while (s.length > 900000) {
    if (q > 0.31) q -= 0.1;
    else { const d = document.createElement('canvas'); d.width = Math.round(c.width * 0.75); d.height = Math.round(c.height * 0.75); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); c = d; }
    s = c.toDataURL('image/jpeg', q);
  }
  return s;
}
// เพิ่มรูปใหม่เข้าคลัง คืนค่า id
export async function addPhoto(img) {
  const hi = fit(img, 1600).toDataURL('image/jpeg', 0.9), photo = cloudJpeg(img), sig = sigOf(photo), id = newId(), d = new Date();
  META[id] = { id, name: d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }), createdAt: now(), updatedAt: now(), deleted: false, thumb: '', photoSig: sig, st: null };
  PH[id] = { id, photo, sig, hi };
  await IDB.put('photos', PH[id]); await IDB.put('meta', META[id]);
  Sync.markPhoto(id); Sync.mark(id);
  return id;
}
export async function saveMeta(id) { META[id].updatedAt = now(); await IDB.put('meta', META[id]); Sync.mark(id); }
export async function removePhoto(id) {
  const m = META[id]; if (!m) return;
  META[id] = { id, name: m.name, createdAt: m.createdAt, updatedAt: now(), deleted: true, thumb: '', photoSig: '', st: null };
  await IDB.put('meta', META[id]); delete PH[id]; await IDB.del('photos', id);
  Sync.markPhoto(id); Sync.mark(id); // ล้างรูปบน cloud ให้คืนพื้นที่
}

// ---------- ซิงก์ Firestore ----------
const hooks = { change: () => {}, photo: () => {} };
export function onSync(h) { Object.assign(hooks, h); }

export const Sync = (() => {
  // โปรเจกต์ Firebase เดิมของคุณ (area-lab) ตัวเดียวกับ DWG Viewer และเงินเดือน 3P
  const PRESET = { apiKey: 'AIzaSyD6XWBGz-Ad9YLR9TZzimo-L1K63s02XN8', authDomain: 'area-lab.firebaseapp.com', projectId: 'area-lab', storageBucket: 'area-lab.firebasestorage.app', messagingSenderId: '799760215383', appId: '1:799760215383:web:ec5bd47efd7272b3aaa212' };
  const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const COL = 'jobphoto';
  const S = { state: 'off', user: null, err: '', last: lsGet('jp.last', 0), fs: null, auth: null, unsub: null, busy: 0, first: true, dirty: new Set(lsGet('jp.dirty', [])), pdirty: new Set(lsGet('jp.pdirty', [])), pulling: new Map(), timer: 0, inited: false };
  const cfg = () => lsGet('jp.fb', null) || PRESET;
  const HINT = { 'permission-denied': 'Rules ไม่อนุญาต หรืออีเมลไม่ตรงกับที่ตั้งใน Rules (Publish แล้วรอ 1 นาที)', 'auth/unauthorized-domain': 'ยังไม่ได้เพิ่มโดเมนนี้ใน Authentication → Settings → Authorized domains', 'auth/popup-blocked': 'เบราว์เซอร์บล็อกหน้าต่างล็อกอิน', 'auth/network-request-failed': 'เน็ตหลุด ลองใหม่', 'auth/operation-not-allowed': 'ยังไม่เปิด Google ใน Authentication → Sign-in method', 'auth/invalid-api-key': 'apiKey ไม่ถูกต้อง', timeout: 'ส่งไม่ทันใน 60 วินาที เน็ตช้า หรือยังไม่ได้สร้าง Firestore ชื่อ (default)', unavailable: 'ติดต่อ Firestore ไม่ได้ (ออฟไลน์?)', 'not-found': 'ยังไม่ได้สร้าง Firestore database ชื่อ (default)', load: 'โหลด Firebase SDK ไม่ได้ (ออฟไลน์?) ใช้งานในเครื่องต่อได้', 'resource-exhausted': 'โควตาฟรีของวันนี้หมด (Spark) พรุ่งนี้ส่งต่อได้', 'invalid-argument': 'ข้อมูลใหญ่เกิน 1 MiB ต่อเอกสาร' };
  const fail = (e) => { S.state = 'sick'; S.err = (HINT[e && e.code] || 'ซิงก์ไม่สำเร็จ') + '\n[' + ((e && e.code) || 'error') + '] ' + ((e && e.message) || e); ui(); };
  const TO = (p, ms = 60000) => Promise.race([p, new Promise((_, r) => setTimeout(() => r({ code: 'timeout', message: 'เกิน 60 วินาที' }), ms))]);
  const loadJs = (src) => new Promise((res, rej) => { const e = document.createElement('script'); e.src = src; e.onload = res; e.onerror = () => rej({ code: 'load', message: src }); document.head.appendChild(e); });
  const col = () => S.fs.collection('users').doc(S.user.uid).collection(COL);
  const pcol = () => S.fs.collection('users').doc(S.user.uid).collection(COL + 'Photos');
  const keep = () => { lsSet('jp.dirty', [...S.dirty]); lsSet('jp.pdirty', [...S.pdirty]); };

  async function init() {
    if (S.inited) return; S.inited = true;
    try {
      if (!window.firebase) { await loadJs(FB + 'firebase-app-compat.js'); await loadJs(FB + 'firebase-auth-compat.js'); await loadJs(FB + 'firebase-firestore-compat.js'); }
      if (!window.firebase.apps.length) window.firebase.initializeApp(cfg());
      S.auth = window.firebase.auth(); S.fs = window.firebase.firestore();
      S.auth.getRedirectResult().catch(fail);
      S.auth.onAuthStateChanged((u) => {
        if (S.unsub) { S.unsub(); S.unsub = null; }
        S.user = u; S.first = true;
        if (!u) { S.state = 'signedout'; ui(); return; }
        S.state = 'sending'; ui();
        S.unsub = col().onSnapshot((snap) => { merge(snap.docs.map((x) => x.data())); ok(); }, fail);
      });
    } catch (e) { S.inited = false; fail(e); }
  }
  function ok() { S.last = now(); lsSet('jp.last', S.last); if (!S.busy && S.state !== 'sick') { S.state = 'ok'; S.err = ''; } ui(); }
  function merge(remote) {
    const seen = new Set(), changed = [];
    for (const r of remote) {
      if (!r || !r.k || !r.data) continue; seen.add(r.k);
      const l = META[r.k];
      if (!l || (r.updatedAt || 0) > (l.updatedAt || 0)) { META[r.k] = r.data; IDB.put('meta', r.data); S.dirty.delete(r.k); changed.push(r.k); }
      else if ((l.updatedAt || 0) > (r.updatedAt || 0)) S.dirty.add(r.k);
    }
    if (S.first) { for (const m of Object.values(META)) if (!seen.has(m.id)) { S.dirty.add(m.id); if (PH[m.id]) S.pdirty.add(m.id); } S.first = false; }
    keep();
    for (const m of Object.values(META)) if (m.deleted && PH[m.id]) { delete PH[m.id]; IDB.del('photos', m.id); if (!changed.includes(m.id)) changed.push(m.id); }
    if (changed.length) hooks.change(changed);
    for (const m of live()) if (m.photoSig && (!PH[m.id] || PH[m.id].sig !== m.photoSig) && !S.pdirty.has(m.id)) pull(m.id).catch(() => {});
    if (S.dirty.size || S.pdirty.size) kick(800);
  }
  // โหลดรูปต้นฉบับจาก cloud เฉพาะเมื่อ photoSig ไม่ตรงกับในเครื่อง (ประหยัดโควตา)
  function pull(id) {
    if (S.pulling.has(id)) return S.pulling.get(id);
    const p = (async () => {
      if (!S.user) throw new Error('ยังไม่ได้ล็อกอิน');
      const snap = await TO(pcol().doc(id).get()); const x = snap.exists ? snap.data() : null;
      if (x && x.photo && META[id] && x.sig === META[id].photoSig) { PH[id] = { id, photo: x.photo, sig: x.sig, hi: null }; await IDB.put('photos', PH[id]); hooks.photo(id); return true; }
      return false;
    })().catch((e) => { fail(e); throw e; }).finally(() => S.pulling.delete(id));
    S.pulling.set(id, p); return p;
  }
  function mark(id) { S.dirty.add(id); keep(); ui(); kick(); }
  function markPhoto(id) { S.pdirty.add(id); keep(); ui(); kick(); }
  function kick(ms = 2000) { clearTimeout(S.timer); S.timer = setTimeout(flush, ms); }
  async function flush() {
    if (!S.user || !S.fs) return [];
    const bad = [];
    for (const id of [...S.pdirty]) { // รูปก่อน แล้วค่อยเอกสาร (photoSig บนเอกสาร = รูปขึ้น cloud แล้วจริง)
      const m = META[id], p = PH[id];
      if (m && !m.deleted && !p) { S.pdirty.delete(id); continue; } // ยังโหลดรูปไม่เสร็จ อย่าทับรูปบน cloud
      S.busy++; S.state = 'sending'; ui();
      try { await TO(pcol().doc(id).set({ id, photo: (p && p.photo) || '', sig: (p && p.sig) || '', updatedAt: now() })); S.pdirty.delete(id); }
      catch (e) { bad.push('รูป ' + ((m || {}).name || id) + ': [' + (e.code || 'error') + '] ' + (e.message || e)); fail(e); }
      S.busy--;
    }
    keep();
    for (const id of [...S.dirty]) {
      const m = META[id]; if (!m) { S.dirty.delete(id); continue; }
      if (S.pdirty.has(id)) continue; // รอรูปขึ้นก่อน
      S.busy++; S.state = 'sending'; ui();
      try { await TO(col().doc(id).set(JSON.parse(JSON.stringify({ k: id, updatedAt: m.updatedAt || now(), data: m })))); S.dirty.delete(id); }
      catch (e) { bad.push((m.name || id) + ': [' + (e.code || 'error') + '] ' + (e.message || e)); fail(e); }
      S.busy--;
    }
    keep();
    if (bad.length) { S.state = 'sick'; S.err = (S.err ? S.err + '\n\n' : '') + 'ส่งไม่สำเร็จ ' + bad.length + ' รายการ\n' + bad.join('\n'); }
    else if (S.user) { S.state = 'ok'; S.err = ''; S.last = now(); lsSet('jp.last', S.last); }
    ui(); return bad;
  }
  async function signIn() {
    if (!S.auth) { await init(); if (!S.auth) return; }
    const p = new window.firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { await S.auth.signInWithPopup(p); }
    catch (e) { if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) { try { await S.auth.signInWithRedirect(p); } catch (e2) { fail(e2); } } else if (e.code !== 'auth/popup-closed-by-user') fail(e); }
  }
  async function pushAll() { for (const m of Object.values(META)) { S.dirty.add(m.id); if (PH[m.id] || m.deleted) S.pdirty.add(m.id); } S.state = 'ok'; S.err = ''; return flush(); }

  function ui() {
    const c = $('syncChip'); if (!c) return;
    const t = { off: 'ซิงก์: ปิด', signedout: 'ซิงก์: ยังไม่ล็อกอิน', ok: 'ซิงก์: Working', sending: 'ซิงก์: กำลังส่ง…', sick: 'ซิงก์: Sick' }[S.state] || 'ซิงก์';
    const n = new Set([...S.dirty, ...S.pdirty]).size;
    c.textContent = t + (n && S.state !== 'sending' && S.user ? ' · ค้าง ' + n : '');
    c.className = 'sync ' + (S.state === 'ok' ? 'ok' : S.state === 'sick' ? 'sick' : S.state === 'sending' ? 'sending' : '');
    if (!$('syncModal').classList.contains('hidden')) dialog();
  }
  function dialog() {
    const c = cfg(), lastTxt = S.last ? new Date(S.last).toLocaleString('th-TH') : 'ยังไม่เคยสำเร็จ';
    const L = live(), nPh = L.filter((m) => PH[m.id]).length, nDirty = new Set([...S.dirty, ...S.pdirty]).size;
    const keepOut = $('sOutBox') ? $('sOutBox').innerHTML : '';
    $('syncBody').innerHTML = `
      <p>${S.user ? `บัญชี: <b>${esc(S.user.email)}</b>` : 'ยังไม่ได้ล็อกอิน รูปอยู่ในเครื่องนี้อย่างเดียว'}</p>
      <p class="note">ติดต่อ cloud ล่าสุด: ${lastTxt}<br>ในเครื่องนี้: ${L.length} รูป (มีไฟล์รูปแล้ว ${nPh}) · ค้างส่ง ${nDirty}<br>Firebase project: ${esc(c.projectId)}</p>
      <p>${S.state === 'ok' ? '🟢 Working' : S.state === 'sick' ? '🔴 Sick' : S.state === 'sending' ? '🟡 กำลังส่ง' : '⚪ ' + (S.state === 'signedout' ? 'รอล็อกอิน' : 'ยังไม่เริ่ม')}</p>
      ${S.err ? `<div class="errbox">${esc(S.err)}</div>` : ''}
      <div class="grid2" style="margin-top:12px">${S.user ? '<button class="btn" id="sAll">ส่งข้อมูลทั้งหมดขึ้น cloud ตอนนี้</button><button class="btn sec" id="sList">ดูรายการที่สำรองบน cloud แล้ว</button><button class="btn sec" id="sOut">ออกจากระบบ</button>' : '<button class="btn" id="sIn">ล็อกอินด้วย Google</button>'}</div>
      <p class="note" style="margin-top:12px">ใช้ Gmail เดียวกันทั้งคอมและ iPhone รูปและค่าที่ปรับไว้จะตรงกัน บน iPhone ให้เปิดจากไอคอนบนหน้าจอโฮม (ไอคอนกับ Safari เก็บข้อมูลแยกกัน)</p>
      <details style="margin-top:8px"><summary>ตั้งค่าขั้นสูง: ใช้ Firebase โปรเจกต์อื่น</summary>
        <p class="note">วาง config (ที่มี apiKey, projectId, appId) จาก Firebase Console → Project settings → Your apps ห้ามวางไฟล์ service account</p>
        <textarea id="sCfg" rows="5" style="width:100%;font-size:14px" placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'>${lsGet('jp.fb', null) ? esc(JSON.stringify(lsGet('jp.fb', null))) : ''}</textarea>
        <div class="row"><button class="btn sec" id="sCfgSave">ใช้ config นี้</button><button class="btn sec" id="sCfgReset">กลับไปใช้ค่าเดิม</button></div></details>
      <div id="sOutBox">${keepOut}</div>`;
    if ($('sIn')) $('sIn').onclick = signIn;
    if ($('sOut')) $('sOut').onclick = () => S.auth.signOut();
    if ($('sAll')) $('sAll').onclick = async () => { const b = await pushAll(); $('sOutBox').innerHTML = b.length ? `<div class="errbox">ส่งไม่สำเร็จ ${b.length} รายการ\n${esc(b.join('\n'))}</div>` : '<p class="okbox">ส่งครบทุกรายการแล้ว</p>'; };
    if ($('sList')) $('sList').onclick = showList;
    $('sCfgSave').onclick = () => { try { let t = $('sCfg').value.trim(); t = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1); const o = Function('"use strict";return (' + t + ')')(); if (o.type === 'service_account' || o.private_key) { alert('นี่คือไฟล์ service account ห้ามใช้ในเว็บ และควรลบ key นี้ใน Google Cloud'); return; } if (!o.apiKey || !o.projectId || !o.appId) throw 0; lsSet('jp.fb', o); alert('บันทึกแล้ว แอปจะโหลดใหม่'); location.reload(); } catch { alert('อ่าน config ไม่ได้ ต้องมี apiKey, projectId, appId'); } };
    $('sCfgReset').onclick = () => { localStorage.removeItem('jp.fb'); location.reload(); };
  }
  async function showList() {
    $('sOutBox').innerHTML = '<p class="note">กำลังอ่านจาก cloud (ไม่โหลดรูป)…</p>';
    try {
      const rem = (await TO(col().get())).docs.map((x) => x.data()), rm = new Map(rem.map((r) => [r.k, r]));
      const rows = [...new Set([...rm.keys(), ...Object.keys(META)])].map((id) => {
        const r = rm.get(id), l = META[id]; if ((l && l.deleted) || (r && r.data && r.data.deleted)) return null;
        const st = !r ? 'ยังไม่ขึ้น' : S.pdirty.has(id) ? 'รูปยังไม่ขึ้น' : l && (l.updatedAt || 0) > (r.updatedAt || 0) ? 'มีแก้ใหม่' : 'ครบ';
        return { id, name: (l || r.data).name, st, loc: l ? (PH[id] ? 'มีรูป' : 'มีแต่ข้อมูล') : 'ไม่มี', cl: r ? (r.data.photoSig ? 'มีรูป' : 'มีแต่ข้อมูล') : 'ไม่มี' };
      }).filter(Boolean);
      const miss = rows.filter((x) => x.st !== 'ครบ');
      $('sOutBox').innerHTML = `<h3 style="font-size:15px">บน cloud ${rows.filter((x) => x.cl !== 'ไม่มี').length} รูป</h3><div style="max-height:300px;overflow:auto"><table class="tbl"><tr><th>รูป</th><th>cloud</th><th>เครื่องนี้</th><th>สถานะ</th></tr>${rows.map((x) => `<tr><td>${esc(x.name)}</td><td>${x.cl}</td><td>${x.loc}</td><td>${x.st === 'ครบ' ? '🟢' : '🟡'} ${x.st}</td></tr>`).join('')}</table></div>${miss.length ? `<button class="btn wide" id="sMiss" style="margin-top:8px">ส่งเฉพาะที่ขาด (${miss.length})</button>` : ''}`;
      if ($('sMiss')) $('sMiss').onclick = async () => { miss.forEach((x) => { S.dirty.add(x.id); if (PH[x.id] && x.st !== 'มีแก้ใหม่') S.pdirty.add(x.id); }); const b = await flush(); if (!b.length) showList(); };
    } catch (e) { $('sOutBox').innerHTML = `<div class="errbox">${esc((HINT[e.code] || 'อ่านไม่ได้') + '\n[' + (e.code || 'error') + '] ' + (e.message || e))}</div>`; }
  }
  function openDialog() { init(); $('syncModal').classList.remove('hidden'); dialog(); }
  return { init, mark, markPhoto, pull, flush, ui, openDialog, get user() { return S.user; } };
})();
