// Poka-Yoke checks. They only block or warn; they never change a requirement or approve work.
import type { AllData, CPStatus, CriticalPoint, Task, VStatus } from '../types';

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';

export function thaiDigitsToArabic(s: string): string {
  return s.replace(/[๐-๙]/g, (c) => String(THAI_DIGITS.indexOf(c)));
}

/** Loose comparison key: case, spaces, dots and dashes don't count ("Rev.03" = "rev 03"), numbers do. */
export function normKey(s: string): string {
  return thaiDigitsToArabic(s || '')
    .toLowerCase()
    .replace(/[\s.\-_/,:]+/g, '')
    .trim();
}

export function sameValue(a: string, b: string): boolean {
  return normKey(a) === normKey(b);
}

export type CPIssue =
  | 'conflict_relayed'
  | 'conflict_actual'
  | 'conflict_original'
  | 'missing_confirmed'
  | 'missing_evidence';

export function needsEvidence(task: Pick<Task, 'risk'>): boolean {
  return task.risk === 'high' || task.risk === 'critical';
}

/** What is wrong with a critical point right now, compared stage by stage. */
export function cpIssues(cp: CriticalPoint, task: Pick<Task, 'risk'>): CPIssue[] {
  const out: CPIssue[] = [];
  const has = (s: string) => normKey(s).length > 0;
  if (has(cp.confirmed) && has(cp.relayed) && !sameValue(cp.confirmed, cp.relayed)) out.push('conflict_relayed');
  if (has(cp.confirmed) && has(cp.actual) && !sameValue(cp.confirmed, cp.actual)) out.push('conflict_actual');
  if (has(cp.original) && has(cp.confirmed) && !sameValue(cp.original, cp.confirmed)) out.push('conflict_original');
  if (cp.mandatory && cp.status !== 'na' && !has(cp.confirmed)) out.push('missing_confirmed');
  if (cp.mandatory && needsEvidence(task) && cp.status === 'matched' && !has(cp.evidence)) out.push('missing_evidence');
  return out;
}

/** Issues that stop a point from being marked Matched. A difference from the original alone does not block:
 *  the confirmed value may rightly differ after read-back. */
export function blockingIssues(cp: CriticalPoint, task: Pick<Task, 'risk'>): CPIssue[] {
  return cpIssues({ ...cp, status: 'matched' }, task).filter((i) => i !== 'conflict_original');
}

/** Returns a reason (Thai, English) when the status change must be refused, otherwise null. */
export function cpStatusBlock(
  cp: CriticalPoint,
  next: CPStatus,
  task: Pick<Task, 'risk'>,
): { th: string; en: string } | null {
  if (next !== 'matched') return null;
  const issues = blockingIssues(cp, task);
  const conflicts = issues.filter((i) => i === 'conflict_relayed' || i === 'conflict_actual');
  if (conflicts.length && !cp.disposition) {
    return {
      th: 'ค่าที่ยืนยันกับค่าที่ส่งต่อหรือค่าจริงไม่ตรงกัน ต้องแก้ค่าให้ตรง หรือบันทึก Disposition ที่ได้รับอนุมัติก่อน',
      en: 'Confirmed value differs from the relayed or actual value. Correct it, or record an approved disposition first.',
    };
  }
  if (issues.includes('missing_confirmed')) {
    return { th: 'รายการบังคับยังไม่มีค่าที่ยืนยันแล้ว', en: 'Mandatory point has no confirmed value yet.' };
  }
  if (issues.includes('missing_evidence')) {
    return {
      th: 'งานความเสี่ยงสูง/วิกฤต รายการบังคับต้องมีหลักฐานก่อนผ่าน',
      en: 'High/critical risk: mandatory points need evidence before they can pass.',
    };
  }
  return null;
}

/** Execution can be recorded as Matched only when nothing upstream is still open. */
export function executionBlock(
  d: Pick<AllData, 'points' | 'versions'>,
  task: Task,
  next: VStatus,
): { th: string; en: string } | null {
  if (next !== 'matched') return null;
  const current = d.versions.find((v) => v.taskId === task.id && !v.supersededBy);
  if (!current) {
    return {
      th: 'ยังไม่มีคำสั่งที่ลูกค้ายืนยัน (Confirmed Requirement) จึงยังบันทึกว่าตรงไม่ได้',
      en: 'No confirmed requirement yet, so execution cannot be marked Matched.',
    };
  }
  const pts = d.points.filter((p) => p.taskId === task.id);
  const bad = pts.filter((p) => {
    if (p.status === 'na') return false;
    const conflict = cpIssues(p, task).some((i) => i === 'conflict_relayed' || i === 'conflict_actual');
    if (conflict && !p.disposition) return true;
    if (p.status === 'mismatch' && !p.disposition) return true;
    if (p.mandatory && p.status === 'pending') return true;
    return false;
  });
  if (bad.length) {
    return {
      th: `ยังมี Critical Point ที่คลาดเคลื่อนหรือรอยืนยัน ${bad.length} รายการ (${bad.map((p) => p.name).join(', ')})`,
      en: `${bad.length} critical point(s) still mismatched or pending (${bad.map((p) => p.name).join(', ')})`,
    };
  }
  return null;
}
