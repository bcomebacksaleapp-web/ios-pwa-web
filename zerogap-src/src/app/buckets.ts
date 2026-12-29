import { todayISO } from '../repo';
import { taskSummary, type TaskSummary } from '../logic/status';
import type { AllData, Task } from '../types';
import type { Pair } from '../labels';

export type BucketKey = 'all' | 'today' | 'readback' | 'client' | 'recipient' | 'mismatch' | 'inspection' | 'closed';

export const BUCKETS: { key: BucketKey; label: Pair; test: (t: Task, s: TaskSummary) => boolean }[] = [
  { key: 'today', label: ['คำสั่งวันนี้', "Today's instructions"], test: (t) => !t.closed && (t.instructionDate === todayISO() || todayISO(new Date(t.createdAt)) === todayISO()) },
  { key: 'readback', label: ['รอทวนคำสั่ง', 'Pending read back'], test: (t, s) => !t.closed && s.incoming === 'pending' },
  { key: 'client', label: ['รอลูกค้ายืนยัน', 'Pending client confirmation'], test: (t, s) => !t.closed && !s.confirmed },
  { key: 'recipient', label: ['รอผู้รับเหมา/Supplier ยืนยัน', 'Pending subcontractor confirmation'], test: (t, s) => !t.closed && s.relays.some((r) => r.status !== 'matched') },
  { key: 'mismatch', label: ['คลาดเคลื่อนยังไม่แก้', 'Unresolved mismatch'], test: (t, s) => !t.closed && s.unresolvedMismatch },
  { key: 'inspection', label: ['รอตรวจงานจริง', 'Pending inspection'], test: (t, s) => !t.closed && !!s.confirmed && (s.execution === 'none' || s.execution === 'pending' || s.execution === 'partial') },
  { key: 'closed', label: ['ปิดแล้ว', 'Closed'], test: (t) => t.closed },
];

export function withSummaries(d: AllData) {
  return d.tasks.map((t) => ({ t, s: taskSummary(d, t) })).sort((a, b) => b.t.updatedAt - a.t.updatedAt);
}
