// Basic rule-based communication risk checks. They raise questions to clarify; they never edit or approve anything.
import type { AllData, Task } from '../types';
import { thaiDigitsToArabic } from './checks';
import { currentVersion, relayState } from './status';

export interface Warning {
  code: string;
  level: 'critical' | 'warn' | 'info';
  th: string;
  en: string;
  detail?: string;
}

// Longest spellings first so "mm" wins over "m".
const UNIT_ALIASES: [RegExp, string][] = [
  [/^(มิลลิเมตร|มม\.?|มิล|mm\.?)/i, 'mm'],
  [/^(เซนติเมตร|เซนต์|เซน|ซม\.?|cm\.?)/i, 'cm'],
  [/^(ตร\.?\s?ม\.?|ตารางเมตร|sq\.?\s?m|m2|m²)/i, 'm2'],
  [/^(ลบ\.?\s?ม\.?|ลูกบาศก์เมตร|คิว|cu\.?\s?m|m3|m³)/i, 'm3'],
  [/^(กก\.?\s?\/\s?ตร\.?\s?ซม\.?|ksc|kg\/cm2|kg\/cm²|kgf\/cm2)/i, 'ksc'],
  [/^(mpa|n\/mm2|n\/mm²)/i, 'MPa'],
  [/^(กิโลเมตร|km)/i, 'km'],
  [/^(กิโลกรัม|กก\.?|kg|kgs)/i, 'kg'],
  [/^(ตัน|tonnes?|tons?|t)(?![a-z])/i, 't'],
  [/^(kva)/i, 'kVA'],
  [/^(kw)/i, 'kW'],
  [/^(kn)/i, 'kN'],
  [/^(เมตร|ม\.|meters?|metres?|m)(?![a-z0-9])/i, 'm'],
  [/^(นิ้ว|inch(es)?|in\.|")/i, 'in'],
  [/^(โวลต์|volts?|v)(?![a-z])/i, 'V'],
  [/^(เฮิรตซ์|hz)/i, 'Hz'],
  [/^(แอมป์|amps?|a)(?![a-z])/i, 'A'],
  [/^(%|เปอร์เซ็นต์|percent)/i, '%'],
  [/^(ชิ้น|ตัว|อัน|ชุด|pcs?|ea|sets?|units?)/i, 'pcs'],
  [/^(เส้น|ท่อน|bars?|lengths?)/i, 'bar'],
  [/^(แผ่น|sheets?)/i, 'sheet'],
  [/^(ถุง|bags?)/i, 'bag'],
  [/^(คัน|เที่ยว|trips?|trucks?)/i, 'trip'],
  [/^(คน|men|workers?|persons?)/i, 'person'],
  [/^(วัน|days?)/i, 'day'],
  [/^(ชั่วโมง|ชม\.?|hours?|hrs?|h)(?![a-z])/i, 'h'],
  [/^(นาที|minutes?|mins?)/i, 'min'],
  [/^(เดือน|months?)/i, 'month'],
  [/^(รอบ|rounds?|times?)/i, 'times'],
  [/^(บาท|thb|baht)/i, 'THB'],
  [/^(cm|mm)/i, 'len'],
];

export interface Qty {
  num: number;
  unit: string | null;
  raw: string;
}

/** Strip things that look like numbers but are not quantities: dates, clock times, codes like DB16, Rev.03, A-101. */
function stripNonQuantities(text: string): string {
  return thaiDigitsToArabic(text)
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}\b|\b\d{1,2}\.\d{2}\s*(น\.|am|pm)/gi, ' ')
    .replace(/\b(rev|r)\.?\s*\d+|ฉบับ(ที่)?\s*\d+/gi, ' ')
    .replace(/\b(\d{1,3})(,\d{3})+\b/g, (m) => m.replace(/,/g, ''))
    .replace(/\b(?!(?:m|cm|mm)[23²³]\b)[A-Za-z]+-?\d+[A-Za-z0-9-]*/g, ' ');
}

export function extractQuantities(text: string): Qty[] {
  const s = stripNonQuantities(text || '');
  const out: Qty[] = [];
  const re = /(\d+(?:[.,]\d+)?)\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const after = s.slice(m.index + m[0].length);
    let unit: string | null = null;
    for (const [rx, u] of UNIT_ALIASES) {
      const um = rx.exec(after);
      if (um) {
        unit = u;
        re.lastIndex = m.index + m[0].length + um[0].length;
        break;
      }
    }
    out.push({ num: parseFloat(m[1].replace(',', '.')), unit, raw: m[0].trim() + (unit ? ' ' + unit : '') });
  }
  return out;
}

const DATE_RX = /(\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b|วันที่\s*\d|พรุ่งนี้|มะรืน|วันจันทร์|วันอังคาร|วันพุธ|วันพฤหัส|วันศุกร์|วันเสาร์|วันอาทิตย์|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)/i;
const TIME_RX = /(\d{1,2}[:.]\d{2}|โมง|ทุ่ม|เที่ยง|\bam\b|\bpm\b|น\.|เช้า|บ่าย|เย็น|morning|afternoon|evening|noon)/i;
const MATERIAL_RX = /(เหล็ก|steel|rebar|คอนกรีต|concrete|ท่อ|pipe|สี|paint|สายไฟ|cable|wire|กระเบื้อง|tile|ยิปซัม|gypsum|แผ่น|board|ปูน|cement|mortar|ไม้|timber)/i;
const SPEC_RX = /(sd\s?\d+|sr\s?\d+|db\s?\d+|rb\s?\d+|grade|เกรด|มอก|tis|jis|astm|bs\s?en|ksc|mpa|sch\s?\d+|class|ชั้น\s?\d|ยี่ห้อ|brand|รุ่น|model|spec|สเปค|\d+\s*(mm|มม|นิ้ว|inch)|เบอร์|no\.\s?\d)/i;
const BAR_RX = /(db\s?\d+|rb\s?\d+|ท่อ\s?\S*\s?\d|pipe\s?\d|h-?beam|i-?beam|c-?channel|ไวด์แฟลนจ์|wide\s?flange)/i;
const LENGTH_RX = /(ยาว|length|long|\d\s*(m|เมตร|ม\.)(?![a-z0-9]))/i;
const CONCRETE_RX = /(คอนกรีต|concrete|ปูนผสมเสร็จ|ready[-\s]?mix)/i;
const STRENGTH_RX = /(fc'?|f'c|กำลังอัด|strength|\b\d{3}\b|c\d{2}\/\d{2})/i;
const STRENGTH_UNIT_RX = /(ksc|mpa|kg\/cm|กก\.?\s?\/\s?ตร\.?\s?ซม|n\/mm)/i;
const SPECIMEN_RX = /(cylinder|cube|ทรงกระบอก|ลูกบาศก์|ก้อนตัวอย่าง)/i;
const DRAWING_RX = /(drawing|dwg|แบบเลขที่|แบบ\s?[A-Z]{1,3}-?\d)/i;
const REV_RX = /(rev\.?\s?\w+|revision|ฉบับแก้ไข|r\d{1,2}\b)/i;

function corpus(d: AllData, task: Task): string {
  const v = currentVersion(d, task.id);
  return [
    task.title, task.description, task.original.text, task.received.heard, task.received.understood,
    v ? [v.scope, v.spec, v.quantity, v.location, v.schedule, v.constraints].join(' ') : '',
  ].join('\n');
}

export function compareTranslation(original: string, translation: string): string[] {
  if (!original.trim() || !translation.trim()) return [];
  const a = extractQuantities(original);
  const b = extractQuantities(translation);
  const key = (q: Qty) => `${q.num}|${q.unit ?? '-'}`;
  const bag = (qs: Qty[]) => qs.reduce<Record<string, number>>((m, q) => ((m[key(q)] = (m[key(q)] || 0) + 1), m), {});
  const A = bag(a);
  const B = bag(b);
  const diffs: string[] = [];
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    if ((A[k] || 0) !== (B[k] || 0)) {
      const [n, u] = k.split('|');
      diffs.push(`${n} ${u === '-' ? '' : u}`.trim() + ` (${A[k] || 0} vs ${B[k] || 0})`);
    }
  }
  return diffs;
}

export function riskWarnings(d: AllData, task: Task): Warning[] {
  const w: Warning[] = [];
  const text = corpus(d, task);

  const noUnit = extractQuantities(text).filter((q) => !q.unit);
  if (noUnit.length) {
    w.push({
      code: 'number_without_unit', level: 'warn',
      th: 'มีตัวเลขที่ไม่มีหน่วย ควรสอบถามหน่วยให้ชัดเจน', en: 'Numbers without a unit. Clarify the unit.',
      detail: [...new Set(noUnit.map((q) => String(q.num)))].join(', '),
    });
  }

  if ((task.drawingNo && !task.drawingRev) || (DRAWING_RX.test(text) && !REV_RX.test(text) && !task.drawingRev)) {
    w.push({ code: 'drawing_without_revision', level: 'warn', th: 'อ้างถึง Drawing แต่ไม่มี Revision', en: 'Drawing referenced without a revision.' });
  }

  if (DATE_RX.test(text) && !TIME_RX.test(text)) {
    w.push({ code: 'date_without_time', level: 'info', th: 'ระบุวันแต่ไม่ระบุเวลา', en: 'Date given without a time.' });
  }

  if (MATERIAL_RX.test(text) && !SPEC_RX.test(text)) {
    w.push({ code: 'material_without_spec', level: 'warn', th: 'ระบุวัสดุแต่ไม่ระบุ Specification', en: 'Material named without a specification.' });
  }

  if (BAR_RX.test(text) && !LENGTH_RX.test(text)) {
    w.push({ code: 'size_without_length', level: 'warn', th: 'ระบุขนาดแต่ไม่ระบุความยาว', en: 'Size given without a length.' });
  }

  if (CONCRETE_RX.test(text)) {
    if (!STRENGTH_RX.test(text)) {
      w.push({ code: 'concrete_without_strength', level: 'critical', th: 'สั่งคอนกรีตแต่ไม่ระบุกำลังอัด', en: 'Concrete ordered without a strength.' });
    } else if (!STRENGTH_UNIT_RX.test(text)) {
      w.push({
        code: 'concrete_strength_without_unit', level: 'critical',
        th: 'ขาด Critical Parameter: หน่วยกำลังอัดคอนกรีต (ksc / MPa) ต้องขอ Clarification ห้ามสมมติหน่วยเอง',
        en: 'Missing critical parameter: concrete strength unit (ksc / MPa). Ask; do not assume a unit.',
      });
    }
    if (!SPECIMEN_RX.test(text)) {
      w.push({ code: 'concrete_without_specimen', level: 'info', th: 'ไม่ระบุชนิดก้อนตัวอย่าง (Cylinder / Cube)', en: 'Test specimen type (cylinder / cube) not stated.' });
    }
  }

  const tdiff = compareTranslation(task.original.text, task.original.translation);
  if (tdiff.length) {
    w.push({
      code: 'translation_number_mismatch', level: 'critical',
      th: 'ตัวเลขหรือหน่วยในข้อความแปลไม่ตรงกับต้นฉบับ', en: 'Numbers or units in the translation differ from the original.',
      detail: tdiff.join('; '),
    });
  }

  const relays = d.relays.filter((r) => r.taskId === task.id).map((r) => relayState(d, r));
  const notRead = relays.filter((r) => r.summary.decided === 0);
  if (notRead.length) {
    w.push({
      code: 'recipient_not_read_back', level: 'warn', th: 'ผู้รับคำสั่งยังไม่ได้ทวนกลับ', en: 'Recipient has not read back yet.',
      detail: notRead.map((r) => r.relay.name).join(', '),
    });
  }
  const stale = relays.filter((r) => r.stale);
  if (stale.length) {
    w.push({
      code: 'changed_not_relayed', level: 'critical',
      th: 'คำสั่งเปลี่ยนแล้ว แต่ผู้รับคำสั่งยังยืนยันฉบับเก่า', en: 'Requirement changed but recipients confirmed an older version.',
      detail: stale.map((r) => r.relay.name).join(', '),
    });
  }

  const cur = currentVersion(d, task.id);
  if (!cur && d.rounds.some((r) => r.taskId === task.id && r.direction === 'out')) {
    w.push({ code: 'relayed_before_confirmed', level: 'warn', th: 'ส่งต่อคำสั่งก่อนลูกค้ายืนยัน', en: 'Instruction relayed before the client confirmed it.' });
  }

  if (task.original.isVerbal && (task.risk === 'high' || task.risk === 'critical') && !(cur && cur.evidence.trim())) {
    w.push({
      code: 'verbal_high_risk', level: 'warn',
      th: 'คำสั่งด้วยวาจาในงานความเสี่ยงสูง ควรมีข้อความยืนยันเป็นลายลักษณ์อักษร', en: 'High-risk verbal instruction: get a written confirmation.',
    });
  }

  const pts = d.points.filter((p) => p.taskId === task.id && p.mandatory && p.status !== 'na' && !p.confirmed.trim());
  if (pts.length) {
    w.push({
      code: 'missing_critical_parameter', level: 'warn', th: 'Critical Parameter บังคับยังไม่มีค่าที่ยืนยัน', en: 'Mandatory critical parameters not confirmed.',
      detail: pts.map((p) => p.name).join(', '),
    });
  }
  return w;
}
