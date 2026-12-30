/**
 * Google Apps Script — ตัวตั้งเวลาหลัก สำหรับรายงาน Gold EA เข้า LINE ทุกวัน 21:30
 * (แม่นกว่า GitHub cron ที่อาจดีเลย์ — GitHub cron ในเวิร์กโฟลว์เป็นแค่ตัวสำรอง)
 * Script Properties (วางเองเท่านั้น ใน Project Settings > Script Properties): GH_TOKEN
 *   (fine-grained personal access token, จำกัดสิทธิ์: repo นี้เท่านั้น, Actions = Read and write)
 * ใช้งาน:
 *   1) วางโค้ดนี้ใน script.google.com (New project)
 *   2) Project Settings > Time zone = (GMT+07:00) Bangkok
 *   3) ใส่ GH_TOKEN ใน Script Properties
 *   4) Run setup() ครั้งเดียว (อนุญาตสิทธิ์ตามที่ถาม) → ได้ตัวตั้งเวลา 21:30 + เช็ก token 09:00
 *   5) Run testNow() → ต้องได้ข้อความ 🧪 TEST ใน LINE ตัวเอง
 */
const REPO = 'bcomebacksaleapp-web/ios-pwa-web';
const WORKFLOW = 'gold-ea-line.yml';
const REPORT_AT = [21, 30], TOKEN_CHECK_AT = [9, 0];
const TOKEN_ALERT_DAYS = [90, 60, 30, 14, 7, 3, 1];

function dispatch_(mode) {
  const token = PropertiesService.getScriptProperties().getProperty('GH_TOKEN');
  if (!token) throw new Error('ยังไม่ได้ใส่ GH_TOKEN ใน Script Properties');
  const r = UrlFetchApp.fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    payload: JSON.stringify({ ref: 'main', inputs: { mode } }),
  });
  if (r.getResponseCode() !== 204) throw new Error(`GitHub ${r.getResponseCode()}: ${r.getContentText().slice(0, 300)}`);
  console.log(`สั่ง ${mode} แล้ว`);
}
function dailyReport() { dispatch_('scheduled'); }
function setup() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  const at = (fn, [h, m]) => ScriptApp.newTrigger(fn).timeBased().everyDays(1).atHour(h).nearMinute(m).create();
  at('dailyReport', REPORT_AT); at('tokenCheck', TOKEN_CHECK_AT);
  console.log('ตั้งเวลาเรียบร้อย (±15 นาทีตามระบบ Google)');
}
function testNow() { dispatch_('test'); }

/* เตือนก่อน GH_TOKEN หมดอายุ: อ่านวันหมดอายุจาก header ของ GitHub เอง */
function tokenCheck() {
  const props = PropertiesService.getScriptProperties();
  const r = UrlFetchApp.fetch('https://api.github.com/rate_limit', { headers: { Authorization: 'Bearer ' + props.getProperty('GH_TOKEN') }, muteHttpExceptions: true });
  const exp = r.getHeaders()['github-authentication-token-expiration'];
  if (!exp) return console.log('token ไม่มีวันหมดอายุ หรืออ่านไม่ได้');
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(exp), left = Math.ceil((Date.UTC(+m[1], m[2] - 1, +m[3]) - Date.now()) / 864e5);
  const lvl = TOKEN_ALERT_DAYS.find((d) => left <= d && !props.getProperty(`ALERT_${exp}_${d}`));
  console.log(`token เหลือ ${left} วัน`);
  if (lvl) { dispatch_('ping'); props.setProperty(`ALERT_${exp}_${lvl}`, '1'); }
}
