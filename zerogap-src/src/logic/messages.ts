// Text the engineer copies into LINE or email. The user always reviews it before sending; the app sends nothing.
import type { CriticalPoint, Project, ReqVersion, Task } from '../types';

const line = (label: string, v?: string) => (v && v.trim() ? `${label}: ${v.trim()}\n` : '');

export function confirmationMessage(
  lang: 'th' | 'en',
  task: Pick<Task, 'title' | 'recordNo' | 'area' | 'grid' | 'building' | 'floor' | 'requiredDate' | 'drawingNo' | 'drawingRev' | 'received'>,
  project: Pick<Project, 'name' | 'code'> | undefined,
  version: ReqVersion | null,
  points: CriticalPoint[] = [],
  extra = '',
): string {
  const loc = [task.building, task.floor, task.area, task.grid].filter(Boolean).join(' / ');
  const dwg = task.drawingNo ? `${task.drawingNo}${task.drawingRev ? ' Rev.' + task.drawingRev.replace(/^rev\.?\s*/i, '') : ''}` : '';
  const pts = points.filter((p) => p.status !== 'na' && (p.confirmed || p.original));
  if (lang === 'th') {
    let s = `ขอทวนคำสั่งงานเพื่อความถูกต้องครับ/ค่ะ\n`;
    s += line('โครงการ', project ? `${project.code ? project.code + ' ' : ''}${project.name}` : '');
    s += line('งาน', task.title) + line('เลขที่', task.recordNo);
    if (version) {
      s += line('ขอบเขต', version.scope) + line('Spec', version.spec) + line('จำนวน', version.quantity);
      s += line('ตำแหน่ง', version.location || loc) + line('กำหนดเวลา', version.schedule) + line('ข้อจำกัด', version.constraints);
    } else {
      s += line('สิ่งที่เข้าใจ', task.received.understood || task.received.heard) + line('ตำแหน่ง', loc);
      s += line('กำหนดเสร็จ', task.requiredDate);
    }
    s += line('แบบ', dwg);
    for (const p of pts) s += line(`- ${p.name}`, p.confirmed || p.original);
    if (task.received.clarification.trim()) s += line('ขอสอบถามเพิ่มเติม', task.received.clarification);
    if (extra.trim()) s += extra.trim() + '\n';
    s += `\nรบกวนตอบกลับว่า "ถูกต้อง" หรือแจ้งส่วนที่ต้องแก้ไขครับ/ค่ะ`;
    return s;
  }
  let s = `Please confirm my understanding of the instruction below.\n`;
  s += line('Project', project ? `${project.code ? project.code + ' ' : ''}${project.name}` : '');
  s += line('Work', task.title) + line('Ref', task.recordNo);
  if (version) {
    s += line('Scope', version.scope) + line('Specification', version.spec) + line('Quantity', version.quantity);
    s += line('Location', version.location || loc) + line('Schedule', version.schedule) + line('Constraints', version.constraints);
  } else {
    s += line('My understanding', task.received.understood || task.received.heard) + line('Location', loc);
    s += line('Required by', task.requiredDate);
  }
  s += line('Drawing', dwg);
  for (const p of pts) s += line(`- ${p.name}`, p.confirmed || p.original);
  if (task.received.clarification.trim()) s += line('Questions', task.received.clarification);
  if (extra.trim()) s += extra.trim() + '\n';
  s += `\nPlease reply "Confirmed" or tell me what to correct.`;
  return s;
}

export function relayMessage(lang: 'th' | 'en', recipient: string, task: Pick<Task, 'title' | 'recordNo'>, version: ReqVersion | null, points: CriticalPoint[]): string {
  const pts = points.filter((p) => p.status !== 'na' && p.confirmed.trim());
  if (lang === 'th') {
    let s = `แจ้งคำสั่งงาน${recipient ? ' คุณ' + recipient : ''}\n` + line('งาน', task.title) + line('เลขที่', task.recordNo);
    if (version) s += line('ขอบเขต', version.scope) + line('Spec', version.spec) + line('จำนวน', version.quantity) + line('ตำแหน่ง', version.location) + line('กำหนดเวลา', version.schedule) + line('ข้อจำกัด', version.constraints);
    for (const p of pts) s += line(`- ${p.name}`, p.confirmed);
    return s + `\nรบกวนพิมพ์ทวนกลับตามที่เข้าใจ ก่อนเริ่มสั่งของหรือเริ่มงานครับ/ค่ะ`;
  }
  let s = `Work instruction${recipient ? ' for ' + recipient : ''}\n` + line('Work', task.title) + line('Ref', task.recordNo);
  if (version) s += line('Scope', version.scope) + line('Specification', version.spec) + line('Quantity', version.quantity) + line('Location', version.location) + line('Schedule', version.schedule) + line('Constraints', version.constraints);
  for (const p of pts) s += line(`- ${p.name}`, p.confirmed);
  return s + `\nPlease read it back to me in your own words before ordering or starting work.`;
}
