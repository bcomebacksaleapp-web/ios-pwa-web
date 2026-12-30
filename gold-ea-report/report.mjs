// รายงานสรุปรายวันของ RSI Martingale Gold EA → LINE OA (ผู้รับ: ตัวเองคนเดียว)
// อ่านจาก Firestore: users/{OWNER_UID}/goldEaDays/{YYYY-MM-DD}
//   = { date, entries, exits, slHits, pl, balance, scale }
// เขียนโดยสคริปต์อัปโหลดในเครื่อง (upload_daily.mjs ในโฟลเดอร์เดียวกัน ฝั่ง local)
// จาก daily_state.csv ที่ EA เขียนไว้ใน MQL4\Files\
// โหมด (MODE): auto | test | ping | quota   ·  DRY_RUN=1 = พิมพ์ข้อความ ไม่ส่งจริง
const env = process.env, MODE = env.MODE || "auto", DRY = env.DRY_RUN === "1";
const TZ = 7 * 3600e3;
const day = (o = 0) => new Date(Date.now() + TZ + o * 864e5).toISOString().slice(0, 10);
const nowMin = () => { const d = new Date(Date.now() + TZ); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const today = day();

// ---------- LINE ----------
const TOKEN = env.LINE_CHANNEL_ACCESS_TOKEN, ME = env.LINE_USER_ID;
async function line(path, body, method = "POST") {
  const r = await fetch(`https://api.line.me/v2/bot/${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`LINE ${path} ${r.status}: ${t}`);
  return t ? JSON.parse(t) : {};
}
async function quota() {
  if (DRY || !TOKEN) return null;
  const [q, c] = await Promise.all([line("message/quota", null, "GET"), line("message/quota/consumption", null, "GET")]);
  const limit = q.type === "limited" ? q.value : Infinity, used = c.totalUsage || 0;
  console.log(`โควตา: ใช้ ${used}/${limit} เหลือ ${limit - used}`);
  return { limit, used, left: limit - used };
}
async function send(text) {
  if (DRY) { console.log(`[DRY] → ME\n${text}`); return; }
  if (!ME) return console.log("ข้าม — ไม่มี LINE_USER_ID");
  await line("message/push", { to: ME, messages: [{ type: "text", text }] });
  console.log("ส่งแล้ว");
}

// ---------- Firestore (อ่านอย่างเดียว — เขียนโดย upload_daily.mjs ฝั่ง local) ----------
let db = null;
if (env.FIREBASE_SERVICE_ACCOUNT) {
  const admin = (await import("firebase-admin")).default;
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(env.FIREBASE_SERVICE_ACCOUNT)) });
  db = admin.firestore();
}
const U = (p) => db.doc(`users/${env.OWNER_UID}/${p}`);
async function readToday() {
  if (!db) return null;
  const snap = await U(`goldEaDays/${today}`).get();
  return snap.exists ? snap.data() : null;
}

if (MODE === "quota") { await quota(); process.exit(0); }
if (MODE === "ping") { await send("🔔 Gold EA report test ping"); process.exit(0); }

// กันส่งซ้ำ + รอให้ถึงช่วงเวลา (ใช้เฉพาะรอบตั้งเวลาจริง ONCE_PER_DAY=1)
if (env.ONCE_PER_DAY && MODE === "auto") {
  if (nowMin() < 21 * 60) { console.log("ยังไม่ถึงเวลาส่งรายงาน — ข้าม"); process.exit(0); }
  if (db && (await U("meta/report").get()).data()?.lastSent === today) { console.log("วันนี้ส่งแล้ว — ข้าม"); process.exit(0); }
}

const d = await readToday();
let text;
if (!d) {
  text = `📊 Gold EA Daily Summary\n${today}\n\nNo data yet — check the local uploader (upload_daily.mjs) ran today.`;
} else {
  const plSign = Number(d.pl) >= 0 ? "✅" : "🔻";
  text = [
    "📊 Gold EA Daily Summary",
    today,
    "",
    `Entries: ${d.entries}   Exits: ${d.exits}   SL hits: ${d.slHits}`,
    `${plSign} P/L today: ${Number(d.pl).toFixed(2)} USD`,
    `Balance: ${Number(d.balance).toFixed(2)} USD`,
    `Scale: x${Number(d.scale).toFixed(2)}`,
  ].join("\n");
}
text = (MODE === "test" ? "🧪 TEST\n" : "") + text;

await send(text);
if (db && MODE === "auto" && !DRY) await U("meta/report").set({ lastSent: today, at: new Date().toISOString() }, { merge: true });
