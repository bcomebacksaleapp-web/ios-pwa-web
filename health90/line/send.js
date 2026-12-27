// ส่งข้อความ LINE OA สำหรับแผน 90 วัน (รันบน GitHub Actions, Node 20+, ไม่มี dependency)
// MODE: morning | evening | weekly | test
// Secrets: LINE_CHANNEL_ACCESS_TOKEN, LINE_USER_ID
// ไม่บังคับ (ใช้สรุปจากข้อมูลที่กรอก): H90_FEED_KEY, FIREBASE_PROJECT_ID, FIREBASE_API_KEY
// ไม่บังคับ: H90_START (YYYY-MM-DD) ถ้าไม่ได้ตั้งจะใช้ค่าจากข้อมูลแอป หรือ 2026-12-28
// ไม่บังคับ: H90_APP_URL ลิงก์แอปที่แนบท้ายข้อความ
'use strict';
const PLAN = require('../plan.js');

const env = process.env;
const MODE = (env.MODE || 'test').trim();
const TOKEN = env.LINE_CHANNEL_ACCESS_TOKEN, TO = env.LINE_USER_ID;
const APP_URL = env.H90_APP_URL || 'https://bcomebacksaleapp-web.github.io/ios-pwa-web/health90/';
const DRY = env.DRY_RUN === '1';
const NOW = env.H90_NOW ? new Date(env.H90_NOW) : new Date(); // ใช้ทดสอบ

const TZ = 'Asia/Bangkok';
const bkkYmd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const addDays = (s, n) => new Date(toUTC(s) + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
const thD = s => new Date(toUTC(s)).toLocaleDateString('th-TH', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });
const f1 = v => (v == null ? '—' : Number(v).toFixed(1));

async function loadFeed() {
  const key = env.H90_FEED_KEY, pid = env.FIREBASE_PROJECT_ID, api = env.FIREBASE_API_KEY;
  if (!key || !pid || !api) return { feed: null, why: 'ยังไม่ได้ตั้ง secret สำหรับอ่านข้อมูล' };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(pid)}/databases/(default)/documents/lineFeed/${encodeURIComponent(key)}?key=${encodeURIComponent(api)}`;
  try {
    const r = await fetch(url);
    if (!r.ok) return { feed: null, why: `อ่านข้อมูลไม่ได้ (HTTP ${r.status})` };
    const j = await r.json();
    const s = j.fields && j.fields.json && j.fields.json.stringValue;
    return s ? { feed: JSON.parse(s), why: '' } : { feed: null, why: 'ยังไม่มีข้อมูลจากแอป' };
  } catch (e) {
    return { feed: null, why: 'อ่านข้อมูลไม่ได้: ' + e.message };
  }
}

function weekStats(feed, start, w) {
  let walk = 0, done = 0, salad = 0, str = 0, strP = 0, logged = 0; const ws = [];
  const n = w === 13 ? 6 : 7;
  for (let k = 0; k < n; k++) {
    const i = (w - 1) * 7 + k + 1, ds = addDays(start, i - 1), d = E(feed, start, i), r = feed && feed.days[ds];
    if (d.strength) strP++;
    if (!r) continue;
    logged++;
    if (r[0]) { done++; if (d.strength) str++; }
    if (r[1]) salad++;
    if (r[2] != null) walk += r[2];
    if (r[3] != null) ws.push(r[3]);
  }
  return { n, walk, done, salad, str, strP, logged, wavg: ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null, plan: weekPlan(feed, start, w) };
}

// แผนที่ใช้จริง: ระดับสัปดาห์ที่เลือก + การปรับรายวันจากแอป
const E = (feed, start, i) => PLAN.eff(i, feed && feed.adj, feed && feed.ov, addDays(start, i - 1));
function weekPlan(feed, start, w) { let t = 0; for (let k = 0; k < 7; k++) { const i = (w - 1) * 7 + k + 1; if (i <= 90) t += E(feed, start, i).walk; } return t; }

function refLine(feed, i) {
  if (!feed || !(feed.w0 > 0)) return '';
  const p = PLAN.refWeight(feed.w0, feed.prog, i), c = PLAN.refWeight(feed.w0, feed.planC, i);
  if (p == null && c == null) return '';
  return `น้ำหนักอ้างอิงวันนี้: Progressive ${f1(p)} · Plan C ${f1(c)} กก.`;
}

function todayPlanText(d) {
  const lines = [`แผนวันนี้: ${PLAN.label(d)}` + (d.ov ? ` (${d.ov})` : d.src ? ` (ใช้ระดับ W${String(d.src).padStart(2, '0')})` : '')];
  if (d.kind === 'walk' || d.kind === 'brisk') lines.push(`Zone ${d.zone} (${d.bpm} BPM) · พูดได้แต่ร้องเพลงยาก`);
  if (d.strength) lines.push('เวท: ' + PLAN.strength.map(s => s.n.split(' (')[0] + ' ' + s.t).join(' / '));
  return lines;
}

async function build() {
  const today = bkkYmd(NOW);
  const { feed, why } = await loadFeed();
  const start = env.H90_START || (feed && feed.start) || PLAN.defaultStart;
  const i = diff(start, today) + 1;
  const d = E(feed, start, i);
  const out = [];
  // วันสุดท้ายของสัปดาห์แผน (ช่องที่ 7): รอบค่ำส่งสรุปสัปดาห์แทนการเตือน
  const mode = MODE === 'evening' && d && d.dow === 6 ? 'weekly' : MODE;

  if (mode === 'test') {
    out.push('ทดสอบ: ระบบ LINE ของแผน 90 วันเชื่อมต่อแล้ว ✅');
    if (d) out.push(`วันนี้ ${thD(today)} = วันที่ ${i}/90 (W${String(d.week).padStart(2, '0')})`, ...todayPlanText(d));
    else out.push(i < 1 ? `แผนเริ่ม ${thD(start)} (อีก ${1 - i} วัน)` : 'แผน 90 วันจบแล้ว');
    out.push(feed ? `อ่านข้อมูลจากแอปได้ (บันทึกแล้ว ${Object.keys(feed.days || {}).length} วัน)` : `สรุปผลจากข้อมูล: ${why}`);
    return out.join('\n');
  }

  if (mode === 'morning') {
    if (i === 91 && feed) { // เช้าหลังจบแผน: สรุป 90 วัน
      let walk = 0, plan = 0, done = 0, salad = 0, days = 0;
      for (let w = 1; w <= 13; w++) { const s = weekStats(feed, start, w); walk += s.walk; plan += s.plan; done += s.done; salad += s.salad; days += s.logged; }
      const ws = Object.entries(feed.days).filter(([, r]) => r[3] != null).sort(([a], [b]) => (a < b ? -1 : 1));
      out.push('🎉 ครบ 90 วันแล้ว สรุปผล', `บันทึก ${days}/90 วัน · ทำตามแผน ${done} วัน · สลัด ${salad} วัน`, `เดินรวม ${walk} / แผน ${plan} นาที`);
      if (ws.length) out.push(`น้ำหนักล่าสุด ${f1(ws[ws.length - 1][1][3])} กก.` + (feed.w0 ? ` (เริ่ม ${f1(feed.w0)})` : ''));
      out.push('อย่าลืมกรอก Milestone Day 90 และคุยผลกับแพทย์ตามนัด', APP_URL);
      return out.join('\n');
    }
    if (!d) return null;
    out.push(`☀️ วันที่ ${i}/90 · ${thD(today)} · W${String(d.week).padStart(2, '0')}`, ...todayPlanText(d), 'มื้อเย็น: Chicken Caesar Salad (อกไก่ 150 ก. + ผัก 150–200 ก. + ซอส 1 ช้อนโต๊ะ)');
    const ref = refLine(feed, i); if (ref) out.push(ref);
    if (PLAN.milestones.includes(i)) out.push(`📍 วันนี้เป็นจุดประเมิน Day ${i}: ชั่งน้ำหนัก วัดรอบเอว จับเวลาเดินสบายต่อเนื่อง`);
    out.push('ชั่งน้ำหนักตอนเช้าหลังเข้าห้องน้ำ แล้วกรอกในแอป', APP_URL);
    return out.join('\n');
  }

  if (mode === 'evening') {
    if (!d) return null;
    const r = feed && feed.days[today];
    if (r) {
      const miss = [];
      if (!r[0]) miss.push(d.kind === 'rest' ? 'ติ๊กพักตามแผน' : 'กิจกรรม');
      if (!r[1]) miss.push('สลัดมื้อเย็น');
      if (!miss.length) return null; // กรอกครบแล้ว ไม่ต้องเตือน
      return `🌙 วันที่ ${i}/90: ยังไม่ได้ติ๊ก ${miss.join(' และ ')}\n${APP_URL}`;
    }
    return `🌙 วันที่ ${i}/90: อย่าลืมกรอกผลวันนี้\nแผน: ${PLAN.label(d)} + สลัดมื้อเย็น\n${APP_URL}`;
  }

  if (mode === 'weekly') {
    if (!d) return null;
    const w = d.week;
    if (!feed) return `📊 สรุปสัปดาห์ W${String(w).padStart(2, '0')}\nแผนเดินสัปดาห์นี้ ${weekPlan(feed, start, w)} นาที\nสรุปจากข้อมูลจริงยังไม่ได้: ${why}\n${APP_URL}`;
    const s = weekStats(feed, start, w);
    out.push(`📊 สรุปสัปดาห์ W${String(w).padStart(2, '0')} (${thD(addDays(start, (w - 1) * 7))} – ${thD(today)})`,
      `ทำตามแผน ${s.done}/${s.n} วัน · สลัด ${s.salad}/${s.n} วัน`,
      `เดินจริง ${s.walk} / แผน ${s.plan} นาที (${Math.round(s.walk / s.plan * 100)}%)`,
      `เวท ${s.str}/${s.strP} วัน`);
    if (s.wavg != null) {
      let line = `น้ำหนักเฉลี่ยสัปดาห์นี้ ${s.wavg.toFixed(1)} กก.`;
      if (w > 1) { const p = weekStats(feed, start, w - 1); if (p.wavg != null) line += ` (สัปดาห์ก่อน ${p.wavg.toFixed(1)})`; }
      out.push(line);
      if (feed.w0 > 0) {
        const mid = (w - 1) * 7 + 4, rv = PLAN.refWeight(feed.w0, feed.ref === 'planC' ? feed.planC : feed.prog, mid);
        if (rv != null) out.push(`${s.wavg <= rv ? 'ตาม' : 'ช้ากว่า'}เส้น ${feed.ref === 'planC' ? 'Plan C' : 'Progressive'} (${rv.toFixed(1)}) · ดูแนวโน้มหลายสัปดาห์ ไม่เร่งไล่ตัวเลข`);
      }
    }
    if (w < 13) out.push(`สัปดาห์หน้า W${String(w + 1).padStart(2, '0')}: แผนเดิน ${PLAN.weekCardio(w + 1)} นาที (ปรับระดับในแอปได้ถ้าสัปดาห์นี้ทำได้น้อย)`);
    if (!feed.days[today]) out.push('วันนี้ยังไม่ได้กรอกผล');
    out.push(APP_URL);
    return out.join('\n');
  }
  throw new Error('MODE ไม่รู้จัก: ' + mode);
}

(async () => {
  const text = await build();
  if (!text) { console.log(`[${MODE}] ไม่มีข้อความที่ต้องส่งวันนี้`); return; }
  console.log(`[${MODE}] ข้อความ ${text.length} ตัวอักษร`);
  if (DRY) { console.log(text); return; }
  if (!TOKEN || !TO) {
    console.log('ยังไม่ได้ตั้ง secret LINE_CHANNEL_ACCESS_TOKEN / LINE_USER_ID จึงยังไม่ส่ง');
    if (MODE === 'test') process.exit(1);
    return;
  }
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + TOKEN },
    body: JSON.stringify({ to: TO, messages: [{ type: 'text', text: text.slice(0, 4900) }] }),
  });
  if (!r.ok) { console.error('LINE ตอบกลับ', r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  console.log('ส่งแล้ว');
})().catch(e => { console.error(e); process.exit(1); });
