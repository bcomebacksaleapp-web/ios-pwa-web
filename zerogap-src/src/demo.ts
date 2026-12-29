// Demo scenarios: one sample record per instruction situation from the spec's acceptance tests.
// Everything lives in one project marked demo: true, so it stays out of real dashboards and can be removed in one go.
import { getAll, write } from './db';
import {
  addPoints, addRound, addVersion, blankError, blankExecution, blankPoint, blankProject, blankRelay, blankTask,
  quietly, saveError, saveExecution, saveProject, saveRelay, saveTask, type RoundInput,
} from './repo';
import type { AllData, Project, StoreName } from './types';
import type { Pair } from './labels';

export interface DemoScenario {
  key: string;
  tc: string;
  title: Pair;
  situation: Pair;
  look: Pair;
  tab: string;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    key: 'comment', tc: 'TC1', tab: 'incoming',
    title: ['ทวน Comment แบบ: Base plate 20 มม. แต่ฟังเป็น 25', 'Shop drawing comment: base plate 20 mm heard as 25'],
    situation: ['Consultant คอมเมนต์ Shop Drawing โครงเหล็ก SD-ST-101 Rev.01 ให้เปลี่ยนความหนา Base Plate วิศวกรทวนกลับเป็น 25 มม. Consultant แก้เป็น 20 มม. จึงทวนรอบที่ 2 จนตรง แล้วส่งต่อโรงงานผลิต', 'The consultant comments on steel shop drawing SD-ST-101 Rev.01; engineer reads back 25 mm, consultant corrects to 20 mm, round 2 matches, then it goes to the fabricator.'],
    look: ['รอบที่ 1 "สื่อสารคลาดเคลื่อน" พร้อมสิ่งที่แก้ รอบที่ 2 ตรงกัน มี Confirmed Requirement v1 และโรงงานทวนกลับตรงกัน', 'Round 1 Mismatch with the correction, round 2 Matched, confirmed v1, fabricator read back matched.'],
  },
  {
    key: 'partial', tc: 'TC5', tab: 'incoming',
    title: ['Comment 4 ข้อ ยืนยันได้บางส่วน', 'Four comments, partially confirmed'],
    situation: ['เคลียร์ Comment 4 ข้อบน Shop Drawing ท่อลม MEP-DU-205 รอบแรกเข้าใจผิด 1 ข้อ รอบสองยืนยันได้ 3 ข้อ อีก 1 ข้อรอคำตอบ รอบสามยืนยันครบ', 'Clearing four comments on duct shop drawing MEP-DU-205: one misread, then 3 of 4 confirmed, then all confirmed.'],
    look: ['เก็บครบ 3 รอบ ไม่ถูกเขียนทับ รอบแรกคลาดเคลื่อน รอบสอง "ยืนยันบางส่วน" รอบสามตรงกัน', 'All three rounds kept: Mismatch, Partially Confirmed, Matched.'],
  },
  {
    key: 'fabricator', tc: 'TC2', tab: 'overview',
    title: ['Rev.03 อนุมัติแล้ว แต่โรงงานจะผลิตตาม Rev.02', 'Rev.03 approved, fabricator still on Rev.02'],
    situation: ['Consultant อนุมัติ SD-ST-102 Rev.03 วิศวกรรับคำสั่งถูก แต่ตอนแจ้งโรงงานผลิต เขาตอบว่าตัดเหล็กตาม Rev.02 ไปแล้วบางส่วน', 'The consultant approves SD-ST-102 Rev.03; when relayed, the fabricator says part was already cut to Rev.02.'],
    look: ['ห่วงโซ่: Consultant → วิศวกร ตรงกัน แต่ วิศวกร → โรงงานผลิต คลาดเคลื่อน และเปิดยืนยันรอบใหม่', 'Chain: Consultant → Engineer matched, Engineer → Fabricator mismatch, new confirmation open.'],
  },
  {
    key: 'superseded', tc: 'TC3', tab: 'points',
    title: ['หน้างานใช้แบบ Rev.02 ที่ถูกยกเลิกแล้ว', 'Site installed from superseded Rev.02'],
    situation: ['ช่างติดตั้งบนหน้างานใช้แบบพิมพ์ Rev.02 ที่ยังค้างอยู่ ทั้งที่แบบปัจจุบันเป็น Rev.03', 'Installers used a Rev.02 print left on site; the current issue is Rev.03.'],
    look: ['Critical Point "Revision แบบ" ค่าจริงเป็นสีแดง ลองตั้งเป็น "ตรงกัน" ระบบไม่ยอมจนกว่าจะแก้ หรือมี Disposition ที่อนุมัติ Error Log มีแค่สาเหตุที่สงสัย', 'The revision point is red; Matched is refused until corrected or dispositioned. The error log has only a suspected cause.'],
  },
  {
    key: 'change', tc: 'TC4', tab: 'outgoing',
    title: ['เจ้าของโรงงานย้ายตำแหน่งช่องเปิดหลังอนุมัติแบบ', 'Owner moves an opening after approval'],
    situation: ['Shop Drawing ช่องเปิดผนังสำหรับท่อ MEP อนุมัติแล้ว ส่งผู้รับเหมาแล้ว จากนั้นเจ้าของโรงงานขอย้ายตำแหน่ง', 'The wall-opening shop drawing was approved and relayed; then the factory owner moves the opening.'],
    look: ['v1 เป็น Superseded มี v2 "ลูกค้าเปลี่ยนคำสั่ง" ผู้รับเหมาต้องยืนยันฉบับใหม่ และไม่นับเป็นความผิดพลาดของวิศวกร', 'v1 superseded, v2 marked client change, recipient must re-confirm; not an engineer error.'],
  },
  {
    key: 'unclear', tc: 'TC7', tab: 'overview',
    title: ['Comment ไม่ชัด: "เพิ่มระยะ 150" ไม่มีหน่วยและไม่ระบุ Revision', 'Unclear comment: "add 150", no unit, no revision'],
    situation: ['Consultant ส่ง LINE ว่า "เพิ่มระยะ 150 ตามแบบ" ไม่บอกหน่วย ไม่บอกว่าอ้างแบบฉบับไหน ยังไม่ได้ทวน', 'The consultant writes on LINE "add 150 as per drawing", no unit and no revision; not read back yet.'],
    look: ['"จุดเสี่ยงที่ควร Clarify" แจ้งตัวเลขไม่มีหน่วย และอ้างแบบไม่มี Revision สถานะยังรอยืนยัน จึงไม่ถูกนับเป็นผ่าน', 'Warnings: number without unit, drawing without revision. Still pending, never counted as passed.'],
  },
  {
    key: 'clash', tc: 'TC11', tab: 'errors',
    title: ['เจอท่อลมชนคานเดิมก่อนสั่งผลิต', 'Duct clashes with an existing beam before fabrication'],
    situation: ['ตอนวัดหน้างานเทียบ Shop Drawing ท่อลม พบว่าระดับท่อชนคานเดิมของโรงงาน ก่อนสั่งผลิต', 'Site check against the duct shop drawing finds the duct level clashes with an existing beam, before fabrication.'],
    look: ['บันทึกเป็น Near Miss ตรวจพบก่อนดำเนินงาน ค่าที่อาจหลีกเลี่ยงได้แยกจากเงินที่เสียจริง', 'Logged as a near miss before execution; potential avoided cost kept apart from real cost.'],
  },
  {
    key: 'fabwrong', tc: 'TC6', tab: 'execution',
    title: ['สื่อสารถูก แต่โรงงานเชื่อม Stiffener ผิดด้าน', 'Communicated right, stiffener welded on the wrong side'],
    situation: ['ทั้งรับ Comment และส่งต่อโรงงานตรงกัน แต่ชิ้นงานที่มาส่ง Stiffener อยู่ผิดด้าน', 'Comment and relay both matched, but the delivered piece has the stiffener on the wrong side.'],
    look: ['ภาพรวมแสดงการสื่อสารผ่าน แต่งานจริงไม่ตรง ยังไม่สรุป Root Cause จนกว่าจะมีหลักฐาน', 'Communication passed, execution mismatch; no root cause until there is evidence.'],
  },
  {
    key: 'translation', tc: 'TC12', tab: 'incoming',
    title: ['Comment อังกฤษ 25 mm แต่คำแปลเป็น 25 ซม.', 'English comment 25 mm, translation 25 cm'],
    situation: ['ผู้จัดการญี่ปุ่นคอมเมนต์ Shop Drawing เป็นภาษาอังกฤษให้เจาะรูร้อยสาย Ø25 mm แต่ข้อความแปลไทยเขียน 25 ซม.', 'The Japanese manager comments "Ø25 mm cable hole"; the Thai translation says 25 cm.'],
    look: ['ต้นฉบับกับคำแปลเก็บแยกกัน และมีแถบแดงแจ้งว่าตัวเลข/หน่วยไม่ตรงกัน', 'Original and translation kept apart; a red warning shows the unit difference.'],
  },
  {
    key: 'conflict', tc: 'DWG', tab: 'incoming',
    title: ['แบบสถาปัตย์กับแบบโครงสร้างขัดกัน', 'Architectural vs structural drawing conflict'],
    situation: ['แบบสถาปัตย์ A-105 ให้ประตูสูง 2.40 ม. ที่ Grid E/5 แต่แบบโครงสร้าง S-210 มีคานท้องต่ำ +2.20 ม. ตรงนั้น วิศวกรทวนกับ Consultant ได้คำตอบบางส่วน ต้องรอผู้ออกแบบตัดสิน', 'Architectural A-105 shows a 2.40 m door at E/5, structural S-210 has a beam soffit at +2.20 m there; the consultant can only partly answer.'],
    look: ['ช่อง "สิ่งที่ยังไม่แน่ใจ" กับ "ต้องสอบถามเพิ่มเติม" แยกกัน รอบทวนเป็น "ยืนยันบางส่วน" และยังไม่มี Confirmed Requirement จึงยังไม่ผ่าน', 'Unclear and clarification kept apart; the round is Partially Confirmed and there is no confirmed requirement yet.'],
  },
  {
    key: 'mepclash', tc: 'DWG', tab: 'outgoing',
    title: ['แบบ MEP Coordination: รางไฟชนท่อสปริงเกอร์', 'MEP coordination: cable tray vs sprinkler pipe'],
    situation: ['ประชุม Coordination ตกลงให้รางไฟฟ้าลดระดับเป็น +3.60 ม. แจ้งผู้รับเหมาไฟฟ้าและผู้รับเหมาระบบดับเพลิง ฝั่งดับเพลิงทวนกลับผิดว่าต้องยกท่อขึ้นเอง', 'Coordination agrees to drop the cable tray to +3.60 m; electrical and fire subcontractors are told; the fire sub reads back that they must raise their pipe.'],
    look: ['ผู้รับคำสั่ง 2 รายมี Timeline ของตัวเอง ไฟฟ้า "ตรงกัน" ดับเพลิง "คลาดเคลื่อน" ห่วงโซ่ชี้จุดขาดที่ผู้รับเหมาดับเพลิง', 'Two recipients, each with its own timeline: electrical matched, fire mismatched; the chain points at the fire sub.'],
  },
  {
    key: 'distribution', tc: 'DWG', tab: 'outgoing',
    title: ['ออกแบบ Rev.04 แจก 3 ราย แต่ยังทวนกลับไม่ครบ', 'Rev.04 issued to 3 parties, not all acknowledged'],
    situation: ['ออก S-301 Rev.04 ให้โฟร์แมน ผู้รับเหมาเหล็ก และผู้รับเหมาคอนกรีต สองรายทวนกลับแล้ว ผู้รับเหมาคอนกรีตยังไม่ตอบ', 'S-301 Rev.04 goes to the foreman, steel and concrete subcontractors; two read back, the concrete sub has not.'],
    look: ['ผู้รับเหมาคอนกรีตยังไม่มีรอบทวน ระบบเตือน "ผู้รับคำสั่งยังไม่ได้ทวนกลับ" และนับเป็นรอยืนยัน ไม่ใช่ผ่าน', 'The concrete sub has no round; the app warns "recipient has not read back" and counts it as pending, not passed.'],
  },
  {
    key: 'submittal', tc: 'DWG', tab: 'incoming',
    title: ['Shop Drawing ถูก Reject แล้วส่งใหม่ได้ Approved as noted', 'Shop drawing rejected, resubmitted, approved as noted'],
    situation: ['ส่ง SD-ST-201 Rev.00 Consultant Reject ให้แก้รอยเชื่อม แก้ส่ง Rev.01 ได้ Approved as noted พร้อม Comment เพิ่ม 1 ข้อ', 'SD-ST-201 Rev.00 is rejected for weld details; Rev.01 comes back approved as noted with one more comment.'],
    look: ['Requirement v1 (Rev.00 Reject) ถูก Superseded โดย v2 (Rev.01 Approved as noted) ประวัติทั้งสองฉบับยังอยู่ครบ', 'v1 (Rev.00 rejected) superseded by v2 (Rev.01 approved as noted); both stay in history.'],
  },
  {
    key: 'sitedim', tc: 'DWG', tab: 'points',
    title: ['ระยะในแบบ 3,500 มม. แต่วัดหน้างานได้ 3,460 มม.', 'Drawing 3,500 mm, site measures 3,460 mm'],
    situation: ['แบบผนังสำเร็จรูประบุช่องว่าง 3,500 มม. วัดหน้างานจริงได้ 3,460 มม. Consultant ยอมรับโดยให้ตัดแผ่นสุดท้ายหน้างาน', 'A panel wall drawing shows a 3,500 mm gap, the site measures 3,460 mm; the consultant accepts by trimming the last panel on site.'],
    look: ['ค่าจริงไม่ตรงค่าที่ยืนยัน แต่มี Disposition ที่ได้รับอนุมัติ จึงตั้ง "ตรงกัน" ได้ และงานจริงผ่าน นี่คือทางที่ถูกต้องเมื่อยอมรับค่าที่ต่าง', 'Actual differs, but an approved disposition lets it pass and the execution passes. This is the right path for an accepted difference.'],
  },
  {
    key: 'japanese', tc: 'DWG', tab: 'incoming',
    title: ['Comment ภาษาญี่ปุ่น 600mm แต่คำแปลเป็น 800 มม.', 'Japanese comment 600 mm, translation 800 mm'],
    situation: ['ผู้จัดการญี่ปุ่นเขียน Comment บนแบบเป็นภาษาญี่ปุ่นให้เปลี่ยนช่องเปิดเป็น 600mm แต่คนแปลพิมพ์ไทยเป็น 800 มม.', 'The Japanese manager writes in Japanese to change the opening to 600 mm; the Thai translation says 800 mm.'],
    look: ['เก็บข้อความญี่ปุ่นต้นฉบับไว้ตามเดิม คำแปลแยกช่อง และมีแถบแดงแจ้งว่าตัวเลขไม่ตรงกัน', 'The Japanese original is kept as is, the translation apart, and a red warning shows the numbers differ.'],
  },
  {
    key: 'asbuilt', tc: 'DWG', tab: 'execution',
    title: ['ตรวจ As-built Drawing ก่อนส่งมอบ (ผ่านครบ)', 'As-built drawing check before handover (all passed)'],
    situation: ['ก่อนส่งมอบ ตรวจ As-built ท่อน้ำดีเทียบกับงานจริงทีละรายการ ทุกค่าตรง มีรูปและผลวัดเป็นหลักฐาน', 'Before handover the as-built water pipe drawing is checked against the work item by item; all values match with photos and measurements.'],
    look: ['ตัวอย่างงานที่ผ่านครบ: รับ ส่งต่อ Critical Points และงานจริงเป็นสีเขียวทั้งหมด ใช้เทียบกับสถานการณ์อื่น', 'A fully green example: incoming, outgoing, critical points and execution all matched.'],
  },
];


const H = 3600000;

export function demoProjectIds(d: Pick<AllData, 'projects'>): Set<string> {
  return new Set(d.projects.filter((p) => p.demo).map((p) => p.id));
}

/** The user's real data only: demo project and everything under it removed. */
export function withoutDemo(d: AllData): AllData {
  const pids = demoProjectIds(d);
  if (!pids.size) return d;
  const tids = new Set(d.tasks.filter((t) => pids.has(t.projectId)).map((t) => t.id));
  const keep = <T extends { taskId: string | null }>(xs: T[]) => xs.filter((x) => !x.taskId || !tids.has(x.taskId));
  return {
    projects: d.projects.filter((p) => !pids.has(p.id)),
    stakeholders: d.stakeholders.filter((s) => !s.projectId || !pids.has(s.projectId)),
    tasks: d.tasks.filter((t) => !tids.has(t.id)),
    rounds: keep(d.rounds), versions: keep(d.versions), relays: keep(d.relays), points: keep(d.points), executions: keep(d.executions),
    errors: d.errors.filter((e) => !pids.has(e.projectId)),
  };
}

export function removeDemo(): Promise<number> {
  return quietly(removeDemoNow);
}

async function removeDemoNow(): Promise<number> {
  const projects = await getAll<Project>('projects');
  const pids = new Set(projects.filter((p) => p.demo).map((p) => p.id));
  if (!pids.size) return 0;
  const tasks = (await getAll<{ id: string; projectId: string }>('tasks')).filter((t) => pids.has(t.projectId));
  const tids = new Set(tasks.map((t) => t.id));
  const ops: { store: StoreName; del: string }[] = [];
  for (const id of pids) ops.push({ store: 'projects', del: id });
  for (const id of tids) ops.push({ store: 'tasks', del: id });
  for (const s of ['rounds', 'versions', 'relays', 'points', 'executions', 'attachments', 'audit'] as StoreName[]) {
    for (const r of await getAll<{ id: string; taskId: string | null; entityId?: string }>(s)) {
      if ((r.taskId && tids.has(r.taskId)) || (r.entityId && pids.has(r.entityId))) ops.push({ store: s, del: r.id });
    }
  }
  for (const e of await getAll<{ id: string; projectId: string }>('errors')) if (pids.has(e.projectId)) ops.push({ store: 'errors', del: e.id });
  for (const s of await getAll<{ id: string; projectId: string | null }>('stakeholders')) if (s.projectId && pids.has(s.projectId)) ops.push({ store: 'stakeholders', del: s.id });
  await write(ops);
  return tids.size;
}

const R = (status: RoundInput['status'], person: string, said: string, reply: string, at: number, extra: Partial<RoundInput> = {}): RoundInput => ({
  person, said, reply, corrections: '', remark: '', status, at,
  mismatch: status === 'mismatch' ? { misunderstood: '', missing: '', deviated: '', corrected: '', reReadBack: '' } : null,
  ...extra,
});

const V = (scope: string, extra: Partial<Parameters<typeof addVersion>[1]> = {}) => ({
  scope, spec: '', quantity: '', location: '', schedule: '', constraints: '', confirmedBy: '', evidence: '', changeNote: '', ...extra,
});

/** Builds every drawing demo scenario. Returns scenario key → task id. Removes an older demo first. */
export function loadDemo(): Promise<Record<string, string>> {
  return quietly(loadDemoNow);
}

async function loadDemoNow(): Promise<Record<string, string>> {
  await removeDemoNow();
  const now = Date.now();
  const p = await saveProject({
    ...blankProject(), demo: true, code: 'DEMO', name: 'ตัวอย่าง: การเคลียร์แบบ', client: 'โรงงานตัวอย่าง (สมมติ)',
    building: 'B', floor: '1', area: 'Production', note: 'Demo data — not real records',
  });
  const orig = blankTask(p.id).original;
  let n = 0;
  const base = (title: string, extra: Partial<ReturnType<typeof blankTask>> = {}) =>
    saveTask({ ...blankTask(p.id, p), recordNo: `DEMO-${String(++n).padStart(2, '0')}`, mode: 'pro', title, category: 'documentation', ...extra });
  const relay = async (taskId: string, name: string, role: string, upstreamId: string | null = null) => {
    const r = { ...blankRelay(taskId), name, role, upstreamId };
    await saveRelay(r);
    return r;
  };
  const ids: Record<string, string> = {};

  // 1. Comment read back: 20 mm heard as 25 mm (TC1)
  {
    const t = await base('SD-ST-101 เคลียร์ Comment Base Plate เสา C1', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'meeting', risk: 'high',
      drawingNo: 'SD-ST-101', drawingRev: 'Rev.01', grid: 'C1-C6',
      original: { ...orig, text: '', isVerbal: true, sourceType: 'meeting' },
      received: { heard: 'Base plate หนา 25 มม. เพิ่ม Anchor เป็น 6 ตัว', understood: 'แก้ Base Plate เสา C1-C6 เป็น 25 มม. Anchor 6 ตัว', interpretation: '', unclear: 'ความหนาที่ได้ยินไม่ชัด', clarification: '' },
    });
    await addRound(t.id, 'in', null, R('mismatch', 'คุณอนันต์', 'Base Plate เสา C1–C6 หนา 25 มม. Anchor M20 6 ตัว', 'ไม่ใช่ หนา 20 มม. Anchor ถูกแล้ว', now - 6 * H, {
      mismatch: { misunderstood: 'ความหนา Base Plate', missing: '', deviated: '25 มม. แทน 20 มม.', corrected: 'Base Plate หนา 20 มม. Anchor M20 6 ตัว', reReadBack: 'ความหนา' },
    }));
    const r2 = await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'Base Plate เสา C1–C6 หนา 20 มม. Anchor M20 6 ตัว ออกแบบเป็น Rev.02', 'ถูกต้อง', now - 6 * H + 600000));
    await addVersion(t.id, V('แก้ SD-ST-101 เป็น Rev.02: Base Plate เสา C1–C6', { spec: 'Base Plate หนา 20 มม. SS400, Anchor M20 6 ตัว', quantity: '6 ชุด', location: 'Grid C1–C6', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'บันทึกประชุม + LINE สรุป 10:15 น.', roundId: r2.id }));
    const fab = await relay(t.id, 'โรงงานเหล็กตัวอย่าง', 'supplier');
    await addRound(t.id, 'out', fab.id, R('matched', 'โรงงานเหล็กตัวอย่าง', 'ส่ง SD-ST-101 Rev.02 Base Plate 20 มม. Anchor M20 6 ตัว', 'รับทราบ ผลิตตาม Rev.02 หนา 20 มม. 6 ชุด', now - 5 * H));
    await addPoints([
      { ...blankPoint(t.id, 'ความหนา Base Plate', 0), original: '20 มม.', confirmed: '20 มม.', relayed: '20 มม.', status: 'pending' },
      { ...blankPoint(t.id, 'Revision แบบ', 1), confirmed: 'Rev.02', relayed: 'Rev.02', status: 'pending' },
    ]);
    ids.comment = t.id;
  }

  // 2. Four comments, partially confirmed, three rounds (TC5)
  {
    const t = await base('MEP-DU-205 เคลียร์ Comment ท่อลมห้องผลิต 4 ข้อ', {
      category: 'mechanical', sourceName: 'Suzuki-san', sourceRole: 'japanese_manager', channel: 'email', risk: 'medium',
      drawingNo: 'MEP-DU-205', drawingRev: 'Rev.02',
      original: { ...orig, text: '1) Raise duct to +4.20 m\n2) Add access door every 6 m\n3) Change insulation to 25 mm\n4) Check hanger spacing', lang: 'en', isVerbal: false, sourceType: 'email', translation: '1) ยกท่อลมเป็น +4.20 ม.\n2) เพิ่มช่องเซอร์วิสทุก 6 ม.\n3) เปลี่ยนฉนวนเป็น 25 มม.\n4) ตรวจระยะแขวนท่อ', translationLang: 'th' },
    });
    await addRound(t.id, 'in', null, R('mismatch', 'Suzuki-san', 'ยกท่อเป็น +4.00 ม., Access door ทุก 6 ม., ฉนวน 25 มม., ตรวจ Hanger', 'Level is +4.20, not +4.00', now - 4 * H, {
      mismatch: { misunderstood: 'ระดับท่อ', missing: '', deviated: '+4.00 แทน +4.20', corrected: '+4.20 ม.', reReadBack: 'ระดับท่อ' },
    }));
    await addRound(t.id, 'in', null, R('partial', 'Suzuki-san', 'ข้อ 1–3 ตามนี้ ข้อ 4 ใช้ระยะแขวน 2.4 ม. ได้ไหม', '1–3 OK. Hanger spacing: I will check with the designer.', now - 4 * H + 900000, { corrections: 'ข้อ 4 รอคำตอบจากผู้ออกแบบ' }));
    await addRound(t.id, 'in', null, R('matched', 'Suzuki-san', 'ข้อ 4 Hanger ทุก 2.4 ม. ตามที่ผู้ออกแบบยืนยัน ครบ 4 ข้อ', 'Yes, all four confirmed.', now - 2 * H));
    await addVersion(t.id, V('แก้ MEP-DU-205 เป็น Rev.03 ตาม Comment 4 ข้อ', { spec: 'ฉนวน 25 มม., Access door ทุก 6 ม., Hanger ทุก 2.4 ม.', location: 'ห้องผลิต ระดับ +4.20 ม.', confirmedBy: 'Suzuki-san', evidence: 'Email ตอบกลับ' }));
    ids.partial = t.id;
  }

  // 3. Approved Rev.03, fabricator still on Rev.02 (TC2)
  {
    const t = await base('SD-ST-102 ส่งแบบอนุมัติ Rev.03 ให้โรงงานผลิตคานชั้นลอย', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'email', risk: 'high',
      drawingNo: 'SD-ST-102', drawingRev: 'Rev.03',
      original: { ...orig, text: 'อนุมัติ SD-ST-102 Rev.03 (Approved as noted) เปลี่ยนคาน B2 เป็น H-300x150', isVerbal: false, sourceType: 'email' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'SD-ST-102 Rev.03 อนุมัติ คาน B2 เป็น H-300x150', 'ถูกต้อง', now - 8 * H));
    await addVersion(t.id, V('ผลิตคานชั้นลอยตาม SD-ST-102 Rev.03', { spec: 'คาน B2 H-300x150 SS400', location: 'ชั้นลอย Grid A–D', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email อนุมัติ Approved as noted' }));
    const fab = await relay(t.id, 'โรงงานเหล็กตัวอย่าง', 'supplier');
    await addRound(t.id, 'out', fab.id, R('mismatch', 'โรงงานเหล็กตัวอย่าง', 'ให้ผลิตตาม SD-ST-102 Rev.03 คาน B2 H-300x150', 'ตัดคาน B2 เป็น H-250x125 ตาม Rev.02 ไปแล้ว 4 ท่อน', now - 7 * H, {
      mismatch: { misunderstood: '', missing: 'โรงงานยังไม่ได้รับ Rev.03', deviated: 'ขนาดคาน H-250 แทน H-300', corrected: '', reReadBack: 'Revision และขนาดคาน' },
    }));
    await addRound(t.id, 'out', fab.id, R('pending', 'โรงงานเหล็กตัวอย่าง', 'ส่ง Rev.03 ให้แล้ว ขอให้หยุดตัดเพิ่มและยืนยันชิ้นที่ตัดไปแล้ว', '', now - 6 * H));
    ids.fabricator = t.id;
  }

  // 4. Site used superseded Rev.02 (TC3)
  {
    const t = await base('SD-ST-103 ติดตั้ง Bracing ผนังโรงงาน', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'email', risk: 'high',
      drawingNo: 'SD-ST-103', drawingRev: 'Rev.03', grid: 'Line 1 / A–C',
      original: { ...orig, text: 'ให้ติดตั้ง Bracing ตาม SD-ST-103 Rev.03', isVerbal: false, sourceType: 'email' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'ติดตั้งตาม SD-ST-103 Rev.03', 'ถูกต้อง', now - 30 * H));
    await addVersion(t.id, V('ติดตั้ง Bracing ตาม SD-ST-103 Rev.03', { location: 'Line 1 / A–C', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email' }));
    const fm = await relay(t.id, 'โฟร์แมนตัวอย่าง', 'foreman');
    await addRound(t.id, 'out', fm.id, R('matched', 'โฟร์แมนตัวอย่าง', 'ใช้ SD-ST-103 Rev.03 เท่านั้น', 'รับทราบ Rev.03', now - 29 * H));
    const crew = await relay(t.id, 'ทีมติดตั้งตัวอย่าง', 'subcontractor', fm.id);
    await addRound(t.id, 'out', crew.id, R('matched', 'ทีมติดตั้งตัวอย่าง', 'ติดตั้ง Bracing ตามแบบที่โฟร์แมนให้', 'รับทราบ', now - 28 * H));
    await addPoints([
      { ...blankPoint(t.id, 'เลขที่แบบ', 0), original: 'SD-ST-103', confirmed: 'SD-ST-103', relayed: 'SD-ST-103', actual: 'SD-ST-103', status: 'matched', evidence: 'รูปแบบที่หน้างาน' },
      { ...blankPoint(t.id, 'Revision แบบ', 1), original: 'Rev.03', confirmed: 'Rev.03', relayed: 'Rev.03', actual: 'Rev.02', status: 'mismatch', remark: 'พบแบบพิมพ์ Rev.02 ที่ตู้แบบหน้างาน' },
    ]);
    await saveExecution({ ...blankExecution(t.id, null), status: 'mismatch', location: 'Line 1 / A–C', result: 'ติดตั้ง Bracing ตาม Rev.02 ตำแหน่ง Gusset ต่างจาก Rev.03', responsible: 'ทีมติดตั้งตัวอย่าง' });
    await saveError({ ...blankError(p.id, t.id), category: 'wrong_drawing_rev', stage: 'execution', timing: 'after', kind: 'actual', origin: 'unknown', expected: 'Rev.03', actual: 'Rev.02', description: 'ติดตั้งตามแบบที่ถูกยกเลิกแล้ว', responsibleProcess: 'การแจกจ่ายและเก็บคืนแบบเก่าที่หน้างาน', suspectedCause: 'แบบ Rev.02 ยังไม่ถูกเก็บออกจากตู้แบบ (ยังไม่มีหลักฐานยืนยัน)', costEstimated: 18000 });
    ids.superseded = t.id;
  }

  // 5. Owner moves the opening after approval (TC4)
  {
    const t = await base('SD-AR-310 ช่องเปิดผนังสำหรับท่อ MEP', {
      category: 'renovation', sourceName: 'คุณวิภา (เจ้าของโรงงาน)', sourceRole: 'factory_owner', channel: 'site', risk: 'medium',
      drawingNo: 'SD-AR-310', drawingRev: 'Rev.01',
      original: { ...orig, text: 'ช่องเปิด 600x400 มม. ที่ระดับ +3.00 ม. Grid B/2', isVerbal: false, sourceType: 'line' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณวิภา', 'ช่องเปิด 600x400 มม. ระดับ +3.00 ม. Grid B/2', 'ถูกต้อง', now - 50 * H));
    await addVersion(t.id, V('ช่องเปิด 600x400 มม. ระดับ +3.00 ม.', { location: 'Grid B/2', confirmedBy: 'คุณวิภา', evidence: 'LINE', spec: 'SD-AR-310 Rev.01' }));
    const sub = await relay(t.id, 'ผู้รับเหมา MEP ตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', sub.id, R('matched', 'ผู้รับเหมา MEP ตัวอย่าง', 'ช่องเปิด 600x400 มม. +3.00 ม. Grid B/2', 'รับทราบ', now - 49 * H));
    await addVersion(t.id, V('ช่องเปิด 600x400 มม. ระดับ +3.00 ม. ย้ายไป Grid B/3', { location: 'Grid B/3', confirmedBy: 'คุณวิภา', evidence: 'ที่ประชุมหน้างาน + LINE', spec: 'SD-AR-310 Rev.02', reason: 'client_change', changeNote: 'เจ้าของโรงงานย้ายเครื่องจักร จึงย้ายช่องเปิด 1 ช่วงเสา' }));
    await saveError({ ...blankError(p.id, t.id), category: 'unapproved_scope_change', stage: 'pre_execution', timing: 'before', kind: 'actual', origin: 'client_change', expected: 'Grid B/2', actual: 'ย้ายเป็น Grid B/3', description: 'เจ้าของโรงงานเปลี่ยนตำแหน่งหลังอนุมัติแบบ', costActual: 3500 });
    ids.change = t.id;
  }

  // 6. Unclear comment, no unit, no revision (TC7-style missing parameter)
  {
    const t = await base('SD-ST-104 Comment ระยะ Edge Distance รูน็อต', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'line', risk: 'high',
      drawingNo: 'SD-ST-104', drawingRev: '',
      original: { ...orig, text: 'เพิ่มระยะ 150 ตามแบบ', isVerbal: false, sourceType: 'line' },
      received: { heard: '', understood: 'เพิ่มระยะ Edge Distance', interpretation: 'น่าจะหมายถึง 150 มม. แต่ยังไม่ได้ยืนยัน', unclear: 'หน่วย, ตำแหน่งไหน, อ้างแบบ Revision ไหน', clarification: 'ยืนยันว่า 150 มม. จากขอบแผ่นถึงศูนย์กลางรู ที่รอยต่อไหน และอ้าง Rev. อะไร' },
    });
    await addPoints([
      { ...blankPoint(t.id, 'ระยะ Edge Distance + หน่วย', 0), original: '150 (ไม่มีหน่วย)' },
      { ...blankPoint(t.id, 'Revision แบบ', 1), original: '(ไม่ระบุ)' },
    ]);
    ids.unclear = t.id;
  }

  // 7. Duct clashes with existing beam before fabrication (TC11 near miss)
  {
    const t = await base('MEP-DU-207 ตรวจ Shop Drawing ท่อลมกับสภาพหน้างาน', {
      category: 'mechanical', sourceName: 'Suzuki-san', sourceRole: 'japanese_manager', channel: 'site', risk: 'medium',
      drawingNo: 'MEP-DU-207', drawingRev: 'Rev.01',
    });
    await addRound(t.id, 'in', null, R('mismatch', 'Suzuki-san', 'ท่อลม 800x400 มม. ระดับใต้ท้อง +4.50 ม. ตามแบบ', 'Existing beam bottom is +4.40 m. Please revise.', now - 26 * H, {
      mismatch: { misunderstood: '', missing: 'ไม่ได้วัดระดับคานเดิมก่อนทำแบบ', deviated: 'ท่อชนคานเดิม 100 มม.', corrected: 'ลดระดับท่อเป็น +4.25 ม.', reReadBack: '' },
    }));
    await addRound(t.id, 'in', null, R('matched', 'Suzuki-san', 'ลดระดับท่อเป็น +4.25 ม. ออก Rev.02 ก่อนสั่งผลิต', 'OK, confirmed.', now - 25 * H));
    await addVersion(t.id, V('แก้ MEP-DU-207 เป็น Rev.02 ระดับท่อ +4.25 ม.', { spec: 'ท่อลม 800x400 มม.', location: 'ห้องผลิต Line 3', confirmedBy: 'Suzuki-san', evidence: 'ภาพวัดระดับหน้างาน' }));
    await saveError({ ...blankError(p.id, t.id), category: 'missing_info', stage: 'pre_execution', timing: 'before', kind: 'near_miss', origin: 'engineer_process', expected: 'ท่อไม่ชนโครงสร้างเดิม', actual: 'ท่อชนคานเดิม 100 มม.', description: 'พบตอนวัดหน้างานเทียบ Shop Drawing ก่อนสั่งผลิต', responsibleProcess: 'การสำรวจสภาพเดิมก่อนทำ Shop Drawing', corrective: 'ออก Rev.02 ลดระดับท่อ', preventive: 'วัดระดับโครงสร้างเดิมทุกครั้งก่อนส่ง Shop Drawing MEP', resolution: 'closed', costAvoided: 45000 });
    ids.clash = t.id;
  }

  // 8. Relayed right, fabricator welded stiffener on the wrong side (TC6)
  {
    const t = await base('SD-ST-105 Stiffener คานรับเครนรางเลื่อน', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'email', risk: 'high',
      drawingNo: 'SD-ST-105', drawingRev: 'Rev.02',
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'Stiffener 10 มม. ด้านใน (ฝั่ง Grid B) ทุก 1.5 ม.', 'ถูกต้อง', now - 70 * H));
    await addVersion(t.id, V('เชื่อม Stiffener คานรับเครนตาม SD-ST-105 Rev.02', { spec: 'Stiffener หนา 10 มม. ด้านใน (ฝั่ง Grid B) ทุก 1.5 ม.', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email' }));
    const fab = await relay(t.id, 'โรงงานเหล็กตัวอย่าง', 'supplier');
    await addRound(t.id, 'out', fab.id, R('matched', 'โรงงานเหล็กตัวอย่าง', 'Stiffener 10 มม. ด้านใน ฝั่ง Grid B ทุก 1.5 ม. ตาม Rev.02', 'รับทราบ ด้านใน ฝั่ง B ทุก 1.5 ม.', now - 69 * H));
    await addPoints([{ ...blankPoint(t.id, 'ด้านที่เชื่อม Stiffener', 0), confirmed: 'ด้านใน ฝั่ง Grid B', relayed: 'ด้านใน ฝั่ง Grid B', actual: 'ด้านนอก ฝั่ง Grid A', status: 'mismatch' }]);
    await saveExecution({ ...blankExecution(t.id, null), status: 'mismatch', material: 'Stiffener 10 มม.', result: 'ชิ้นงานที่ส่งมา Stiffener อยู่ด้านนอก (ฝั่ง Grid A)', responsible: 'โรงงานเหล็กตัวอย่าง' });
    await saveError({ ...blankError(p.id, t.id), category: 'incorrect_execution', stage: 'inspection', timing: 'after', kind: 'actual', origin: 'unknown', expected: 'ด้านใน ฝั่ง Grid B', actual: 'ด้านนอก ฝั่ง Grid A', description: 'ตรวจรับชิ้นงานที่หน้างาน', suspectedCause: 'อาจกลับด้านชิ้นงานตอนประกอบในโรงงาน (รอหลักฐานจากโรงงาน)', costEstimated: 12000 });
    ids.fabwrong = t.id;
  }

  // 9. 25 mm vs 25 cm in translation (TC12)
  {
    const t = await base('SD-EL-401 Comment รูร้อยสายไฟผนังห้อง Control', {
      category: 'electrical', sourceName: 'Tanaka-san', sourceRole: 'japanese_manager', channel: 'email', risk: 'medium',
      drawingNo: 'SD-EL-401', drawingRev: 'Rev.01',
      original: { ...orig, text: 'Add cable hole Ø25 mm at 1.2 m above FFL, grid C3.', lang: 'en', isVerbal: false, sourceType: 'email', translation: 'เพิ่มรูร้อยสาย Ø25 ซม. สูง 1.2 ม. จากพื้น ที่กริด C3', translationLang: 'th' },
    });
    ids.translation = t.id;
  }

  // 10. Architectural vs structural conflict
  {
    const t = await base('A-105/S-210 แบบสถาปัตย์กับโครงสร้างขัดกันที่ Grid E/5', {
      category: 'architectural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'meeting', risk: 'high',
      drawingNo: 'A-105', drawingRev: 'Rev.02', grid: 'E/5',
      received: {
        heard: 'ประตู D-12 สูง 2.40 ม. ตามแบบสถาปัตย์', understood: 'ประตู D-12 ต้องสูง 2.40 ม. แต่คาน B-14 ท้องอยู่ +2.20 ม.',
        interpretation: 'อาจต้องลดความสูงประตู หรือยกคาน', unclear: 'ใช้แบบไหนเป็นหลัก ระหว่าง A-105 Rev.02 กับ S-210 Rev.01',
        clarification: 'ขอให้ผู้ออกแบบยืนยัน: ลดประตูเป็น 2.10 ม. หรือย้ายคาน B-14',
      },
    });
    await addRound(t.id, 'in', null, R('partial', 'คุณอนันต์', 'ประตู D-12 สูง 2.40 ม. ชนคาน B-14 ท้อง +2.20 ม. จะใช้แบบไหนเป็นหลัก', 'ห้ามย้ายคาน ส่วนความสูงประตูรอผู้ออกแบบสถาปัตย์ตอบ', now - 20 * H, { corrections: 'คาน B-14 คงตำแหน่งเดิม' }));
    await addRound(t.id, 'in', null, R('pending', 'คุณอนันต์', 'ส่งคำถามความสูงประตูให้ผู้ออกแบบแล้ว', '', now - 19 * H));
    await addPoints([
      { ...blankPoint(t.id, 'ความสูงช่องประตู', 0), original: '2.40 ม. (A-105)', remark: 'ขัดกับคานท้อง +2.20 ม. (S-210)' },
      { ...blankPoint(t.id, 'ตำแหน่งคาน B-14', 1), original: 'ท้องคาน +2.20 ม.', confirmed: 'คงเดิม +2.20 ม.', status: 'matched', evidence: 'บันทึกประชุม' },
    ]);
    ids.conflict = t.id;
  }

  // 11. MEP coordination clash, two recipients
  {
    const t = await base('MEP-CO-12 Coordination รางไฟชนท่อสปริงเกอร์ Line 4', {
      category: 'electrical', sourceName: 'ที่ประชุม MEP Coordination', sourceRole: 'pm', channel: 'meeting', risk: 'medium',
      drawingNo: 'MEP-CO-12', drawingRev: 'Rev.02', grid: 'Line 4 / B–F',
      original: { ...orig, text: 'มติประชุม: รางไฟฟ้า (CT-300) ลดระดับเป็น +3.60 ม. ท่อสปริงเกอร์คงระดับเดิม +3.95 ม.', isVerbal: false, sourceType: 'meeting' },
    });
    await addRound(t.id, 'in', null, R('matched', 'ที่ประชุม', 'รางไฟลดเป็น +3.60 ม. ท่อสปริงเกอร์คงเดิม +3.95 ม.', 'ถูกต้องตามมติ', now - 10 * H));
    await addVersion(t.id, V('ลดระดับรางไฟ CT-300 เป็น +3.60 ม. ท่อสปริงเกอร์คงเดิม', { location: 'Line 4 / B–F', spec: 'MEP-CO-12 Rev.02', confirmedBy: 'ที่ประชุม MEP Coordination', evidence: 'รายงานการประชุม' }));
    const el = await relay(t.id, 'ผู้รับเหมาไฟฟ้าตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', el.id, R('matched', 'ผู้รับเหมาไฟฟ้าตัวอย่าง', 'ลดรางไฟ CT-300 เป็น +3.60 ม. Line 4', 'รับทราบ ลดเป็น +3.60 ม.', now - 9 * H));
    const fire = await relay(t.id, 'ผู้รับเหมาดับเพลิงตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', fire.id, R('mismatch', 'ผู้รับเหมาดับเพลิงตัวอย่าง', 'ท่อสปริงเกอร์คงระดับเดิม +3.95 ม. ไม่ต้องย้าย', 'เข้าใจว่าต้องยกท่อขึ้นเป็น +4.10 ม.', now - 9 * H + 600000, {
      mismatch: { misunderstood: 'ใครต้องย้าย', missing: '', deviated: 'ยกท่อขึ้น แทน คงเดิม', corrected: 'ท่อสปริงเกอร์คงเดิม ฝั่งไฟฟ้าเป็นผู้ลดระดับ', reReadBack: 'ระดับท่อสปริงเกอร์' },
    }));
    ids.mepclash = t.id;
  }

  // 12. Drawing distribution not fully acknowledged
  {
    const t = await base('S-301 แจกแบบ Rev.04 ฐานรากเครื่องจักร', {
      category: 'documentation', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'email', risk: 'high',
      drawingNo: 'S-301', drawingRev: 'Rev.04',
      original: { ...orig, text: 'ออก S-301 Rev.04 แทน Rev.03 แก้เหล็กเสริมฐานรากเครื่องจักร M-5', isVerbal: false, sourceType: 'email' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'S-301 Rev.04 แทน Rev.03 แก้เหล็กฐานราก M-5', 'ถูกต้อง', now - 12 * H));
    await addVersion(t.id, V('ใช้ S-301 Rev.04 แทน Rev.03 (ยกเลิก Rev.03)', { spec: 'เหล็กเสริมฐานราก M-5 ตาม Rev.04', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email ออกแบบ' }));
    const fm = await relay(t.id, 'โฟร์แมนตัวอย่าง', 'foreman');
    await addRound(t.id, 'out', fm.id, R('matched', 'โฟร์แมนตัวอย่าง', 'S-301 Rev.04 เก็บ Rev.03 ออกจากตู้แบบ', 'รับทราบ เก็บ Rev.03 แล้ว', now - 11 * H));
    const st = await relay(t.id, 'ผู้รับเหมาเหล็กตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', st.id, R('matched', 'ผู้รับเหมาเหล็กตัวอย่าง', 'ผูกเหล็กฐานราก M-5 ตาม S-301 Rev.04', 'รับทราบ Rev.04', now - 11 * H + 600000));
    await relay(t.id, 'ผู้รับเหมาคอนกรีตตัวอย่าง', 'subcontractor');
    ids.distribution = t.id;
  }

  // 13. Submittal: rejected, resubmitted, approved as noted
  {
    const t = await base('SD-ST-201 Submittal รอยเชื่อมโครงหลังคา', {
      category: 'structural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'email', risk: 'high',
      drawingNo: 'SD-ST-201', drawingRev: 'Rev.01',
      original: { ...orig, text: 'SD-ST-201 Rev.00: Rejected — รอยเชื่อม Fillet 6 มม. ไม่พอ ให้ใช้ 8 มม. และส่งใหม่', isVerbal: false, sourceType: 'email' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'Rev.00 Reject ให้แก้ Fillet Weld เป็น 8 มม. แล้วส่งใหม่', 'ถูกต้อง', now - 96 * H));
    await addVersion(t.id, V('SD-ST-201 Rev.00 Rejected: แก้ Fillet Weld เป็น 8 มม. แล้วส่งใหม่', { spec: 'Fillet Weld 8 มม.', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email Rejected' }));
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'Rev.01 Approved as noted: Weld 8 มม. และเพิ่มรูระบายน้ำ Ø20 มม. ที่ Base Plate', 'ถูกต้อง', now - 30 * H));
    await addVersion(t.id, V('SD-ST-201 Rev.01 Approved as noted: ผลิตได้ พร้อมแก้ตาม Comment', { spec: 'Fillet Weld 8 มม. + รูระบายน้ำ Ø20 มม. ที่ Base Plate', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'Email Approved as noted', reason: 'clarification', changeNote: 'ส่งใหม่ Rev.01 ได้รับอนุมัติแบบมี Comment' }));
    const fab = await relay(t.id, 'โรงงานเหล็กตัวอย่าง', 'supplier');
    await addRound(t.id, 'out', fab.id, R('matched', 'โรงงานเหล็กตัวอย่าง', 'ผลิตตาม SD-ST-201 Rev.01 Weld 8 มม. เพิ่มรูระบายน้ำ Ø20 มม.', 'รับทราบ Rev.01 พร้อม Comment', now - 29 * H));
    ids.submittal = t.id;
  }

  // 14. Drawing dimension vs site measurement, accepted with disposition
  {
    const t = await base('A-410 ระยะติดตั้งผนัง Sandwich Panel ห้องเย็น', {
      category: 'architectural', sourceName: 'คุณอนันต์ (Consultant)', sourceRole: 'inspector', channel: 'site', risk: 'medium',
      drawingNo: 'A-410', drawingRev: 'Rev.01', grid: 'G/7–G/8',
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณอนันต์', 'ช่องผนัง 3,500 มม. ตามแบบ A-410 Rev.01', 'ถูกต้อง', now - 40 * H));
    const v = await addVersion(t.id, V('ติดตั้ง Sandwich Panel ช่อง G/7–G/8 ตาม A-410 Rev.01', { quantity: '3,500 มม.', location: 'G/7–G/8', confirmedBy: 'คุณอนันต์ (Consultant)', evidence: 'แบบ A-410' }));
    const crew = await relay(t.id, 'ทีมติดตั้งตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', crew.id, R('matched', 'ทีมติดตั้งตัวอย่าง', 'ช่อง 3,500 มม. ตาม A-410 Rev.01', 'รับทราบ 3,500 มม.', now - 39 * H));
    await addPoints([{
      ...blankPoint(t.id, 'ระยะช่องผนัง', 0), original: '3,500 มม.', confirmed: '3,500 มม.', relayed: '3,500 มม.', actual: '3,460 มม.',
      status: 'matched', evidence: 'รูปตลับเมตร + ข้อความ LINE ของ Consultant',
      disposition: { note: 'เสาจริงเยื้อง 40 มม. ยอมรับโดยตัดแผ่นสุดท้ายหน้างาน', approvedBy: 'คุณอนันต์ (Consultant)', at: now - 30 * H },
    }]);
    await saveExecution({ ...blankExecution(t.id, v.id), status: 'matched', dimension: '3,460 มม. (ตัดแผ่นสุดท้าย)', location: 'G/7–G/8', result: 'ติดตั้งครบ ตาม Disposition', measurement: 'วัดซ้ำ 3 จุด', responsible: 'ทีมติดตั้งตัวอย่าง' });
    ids.sitedim = t.id;
  }

  // 15. Japanese comment with a wrong translation
  {
    const t = await base('SD-AR-512 Comment ภาษาญี่ปุ่น ขนาดช่องเปิดผนัง', {
      category: 'architectural', sourceName: 'Yamada-san', sourceRole: 'japanese_manager', channel: 'drawing', risk: 'medium',
      drawingNo: 'SD-AR-512', drawingRev: 'Rev.01',
      original: { ...orig, text: '開口寸法を600mmに変更してください。', lang: 'ja', isVerbal: false, sourceType: 'drawing', translation: 'กรุณาเปลี่ยนขนาดช่องเปิดเป็น 800 มม.', translationLang: 'th' },
    });
    ids.japanese = t.id;
  }

  // 16. As-built check before handover, all passed
  {
    const t = await base('P-902 ตรวจ As-built ท่อน้ำดีก่อนส่งมอบ', {
      category: 'handover', sourceName: 'คุณวิภา (เจ้าของโรงงาน)', sourceRole: 'factory_owner', channel: 'email', risk: 'medium',
      drawingNo: 'P-902', drawingRev: 'As-built',
      original: { ...orig, text: 'ขอ As-built ท่อน้ำดีอาคาร B ก่อนส่งมอบ ระบุขนาดท่อ ระดับ และตำแหน่งวาล์ว', isVerbal: false, sourceType: 'email' },
    });
    await addRound(t.id, 'in', null, R('matched', 'คุณวิภา', 'As-built ท่อน้ำดีอาคาร B ระบุขนาด ระดับ และวาล์ว', 'ถูกต้อง', now - 50 * H));
    const v = await addVersion(t.id, V('ส่ง As-built P-902 ท่อน้ำดีอาคาร B', { spec: 'PPR Ø50 มม.', location: 'อาคาร B ระดับ +3.20 ม.', confirmedBy: 'คุณวิภา', evidence: 'Email' }));
    const sub = await relay(t.id, 'ช่างประปาตัวอย่าง', 'subcontractor');
    await addRound(t.id, 'out', sub.id, R('matched', 'ช่างประปาตัวอย่าง', 'วัดขนาด ระดับ วาล์ว ลง As-built P-902', 'รับทราบ', now - 49 * H));
    const pt = (name: string, val: string, order: number) => ({ ...blankPoint(t.id, name, order), original: val, confirmed: val, relayed: val, actual: val, status: 'matched' as const, evidence: 'รูปหน้างาน + ผลวัด' });
    await addPoints([pt('ขนาดท่อ', 'PPR Ø50 มม.', 0), pt('ระดับท่อ', '+3.20 ม.', 1), pt('ตำแหน่งวาล์วหลัก', 'Grid B/1', 2)]);
    await saveExecution({ ...blankExecution(t.id, v.id), status: 'matched', material: 'PPR Ø50 มม.', location: 'อาคาร B +3.20 ม.', result: 'As-built ตรงกับงานจริงทุกรายการ', measurement: 'วัดระดับ 5 จุด', responsible: 'ช่างประปาตัวอย่าง' });
    ids.asbuilt = t.id;
  }
  return ids;
}


export const DEMO_PREFIX: Record<string, string> = {
  comment: 'SD-ST-101', partial: 'MEP-DU-205', fabricator: 'SD-ST-102', superseded: 'SD-ST-103', change: 'SD-AR-310',
  unclear: 'SD-ST-104', clash: 'MEP-DU-207', fabwrong: 'SD-ST-105', translation: 'SD-EL-401',
  conflict: 'A-105/S-210', mepclash: 'MEP-CO-12', distribution: 'S-301', submittal: 'SD-ST-201', sitedim: 'A-410',
  japanese: 'SD-AR-512', asbuilt: 'P-902',
};

export async function demoTaskIds(): Promise<Record<string, string>> {
  const projects = await getAll<Project>('projects');
  const p = projects.find((x) => x.demo);
  if (!p) return {};
  const tasks = (await getAll<{ id: string; projectId: string; title: string }>('tasks')).filter((t) => t.projectId === p.id);
  const byTitle = DEMO_PREFIX;
  const out: Record<string, string> = {};
  for (const [k, prefix] of Object.entries(byTitle)) {
    const t = tasks.find((x) => x.title.startsWith(prefix));
    if (t) out[k] = t.id;
  }
  return out;
}

