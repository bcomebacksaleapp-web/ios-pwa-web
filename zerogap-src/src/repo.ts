// All writes go through here, so every change also lands in the audit log in the same transaction.
import { get, getAll, write } from './db';
import { cpStatusBlock, executionBlock } from './logic/checks';
import { currentVersion } from './logic/status';
import type {
  AllData, Attachment, AuditLog, CriticalPoint, ErrorRec, Execution, Project, QuickDraft, Relay, ReqVersion,
  Round, Stakeholder, StoreName, Task, VersionReason,
} from './types';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
export const now = () => Date.now();

type Listener = () => void;
const listeners = new Set<Listener>();
export function subscribe(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
let muted = 0;
function emit() {
  if (!muted) listeners.forEach((f) => f());
}
/** Runs many writes and tells the UI once at the end, instead of after every write. */
export async function quietly<T>(fn: () => Promise<T>): Promise<T> {
  muted++;
  try {
    return await fn();
  } finally {
    muted--;
    emit();
  }
}

export class GuardError extends Error {
  th: string;
  en: string;
  constructor(msg: { th: string; en: string }) {
    super(msg.en);
    this.th = msg.th;
    this.en = msg.en;
  }
}

function audit(
  entity: string, entityId: string, taskId: string | null, action: AuditLog['action'], summary: string,
  before?: unknown, after?: unknown,
): { store: StoreName; put: AuditLog } {
  return { store: 'audit', put: { id: uid(), at: now(), entity, entityId, taskId, action, summary, before, after } };
}

function changed<T extends object>(before: T, after: T): string[] {
  return (Object.keys(after) as (keyof T)[]).filter(
    (k) => k !== 'updatedAt' && JSON.stringify(before[k]) !== JSON.stringify(after[k]),
  ) as string[];
}

export async function loadAll(): Promise<AllData> {
  const [projects, stakeholders, tasks, rounds, versions, relays, points, executions, errors] = await Promise.all([
    getAll<Project>('projects'), getAll<Stakeholder>('stakeholders'), getAll<Task>('tasks'), getAll<Round>('rounds'),
    getAll<ReqVersion>('versions'), getAll<Relay>('relays'), getAll<CriticalPoint>('points'),
    getAll<Execution>('executions'), getAll<ErrorRec>('errors'),
  ]);
  return { projects, stakeholders, tasks, rounds, versions, relays, points, executions, errors };
}

// ---------- Projects & stakeholders ----------

export function blankProject(): Project {
  const t = now();
  return { id: uid(), createdAt: t, updatedAt: t, code: '', name: '', client: '', building: '', floor: '', area: '', note: '', archived: false };
}

export async function saveProject(p: Project): Promise<Project> {
  const before = await get<Project>('projects', p.id);
  const next = { ...p, updatedAt: now() };
  await write([
    { store: 'projects', put: next },
    before
      ? audit('project', p.id, null, 'update', `Project updated: ${changed(before, next).join(', ')}`, before, next)
      : audit('project', p.id, null, 'create', `Project created: ${p.code} ${p.name}`, undefined, next),
  ]);
  emit();
  return next;
}

export function blankStakeholder(projectId: string | null): Stakeholder {
  const t = now();
  return { id: uid(), createdAt: t, updatedAt: t, projectId, name: '', role: 'client', company: '', phone: '', lang: 'th' };
}

export async function saveStakeholder(s: Stakeholder): Promise<void> {
  const before = await get<Stakeholder>('stakeholders', s.id);
  const next = { ...s, updatedAt: now() };
  await write([
    { store: 'stakeholders', put: next },
    audit('stakeholder', s.id, null, before ? 'update' : 'create', `Stakeholder ${before ? 'updated' : 'added'}: ${s.name}`, before, next),
  ]);
  emit();
}

export async function deleteStakeholder(s: Stakeholder): Promise<void> {
  await write([{ store: 'stakeholders', del: s.id }, audit('stakeholder', s.id, null, 'delete', `Stakeholder removed: ${s.name}`, s)]);
  emit();
}

// ---------- Tasks ----------

function ymd(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export function todayISO(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function blankTask(projectId: string, project?: Project): Task {
  const t = now();
  return {
    id: uid(), createdAt: t, updatedAt: t, recordNo: '', projectId, title: '', description: '', category: 'civil',
    building: project?.building || '', floor: project?.floor || '', area: project?.area || '', grid: '',
    instructionDate: todayISO(), requiredDate: '', responsible: '', sourceName: '', sourceRole: 'client',
    channel: 'verbal', risk: 'medium', priority: 'normal', drawingNo: '', drawingRev: '', boqItem: '', quotation: '',
    poWo: '', mode: 'quick',
    original: { text: '', lang: 'th', translation: '', translationLang: 'en', sourceType: 'verbal', isVerbal: true, capturedAt: t, locked: false },
    received: { heard: '', understood: '', interpretation: '', unclear: '', clarification: '' },
    nextAction: '', remark: '', closed: false,
  };
}

async function nextRecordNo(): Promise<string> {
  const day = ymd();
  const all = await getAll<Task>('tasks');
  const n = all.filter((t) => t.recordNo.startsWith(`ZG-${day}-`)).length + 1;
  return `ZG-${day}-${String(n).padStart(3, '0')}`;
}

export async function saveTask(task: Task): Promise<Task> {
  const before = await get<Task>('tasks', task.id);
  // An empty original may still be filled in once (e.g. the LINE message arrives later); a recorded one never changes.
  if (before?.original.locked && before.original.text.trim()) {
    const o = before.original;
    const n = task.original;
    if (o.text !== n.text || o.sourceType !== n.sourceType || o.isVerbal !== n.isVerbal || o.lang !== n.lang) {
      throw new GuardError({
        th: 'ข้อความต้นฉบับถูกล็อกแล้วหลังทวนคำสั่งรอบแรก หากคำสั่งเปลี่ยน ให้สร้าง Requirement Version ใหม่',
        en: 'The original requirement is locked after the first read-back. Record a new requirement version instead.',
      });
    }
  }
  const next: Task = {
    ...task,
    original: { ...task.original, locked: !!(before?.original.locked || task.original.locked) },
    updatedAt: now(),
    recordNo: task.recordNo || (await nextRecordNo()),
  };
  await write([
    { store: 'tasks', put: next },
    before
      ? audit('task', task.id, task.id, 'update', `Changed: ${changed(before, next).join(', ') || 'nothing'}`, before, next)
      : audit('task', task.id, task.id, 'create', `Record created: ${next.recordNo} ${next.title}`, undefined, next),
  ]);
  emit();
  return next;
}

// ---------- Read-back rounds (append-only) ----------

export interface RoundInput {
  person: string;
  said: string;
  reply: string;
  corrections: string;
  remark: string;
  status: Round['status'];
  mismatch: Round['mismatch'];
  attachmentIds?: string[];
  at?: number;
  /** Lets a form attach photos to the round before it is saved. */
  id?: string;
}

export async function addRound(taskId: string, direction: 'in' | 'out', relayId: string | null, input: RoundInput): Promise<Round> {
  const task = await get<Task>('tasks', taskId);
  if (!task) throw new Error('Task not found');
  if (direction === 'out' && !relayId) throw new Error('Outgoing round needs a recipient');
  const all = await getAll<Round>('rounds');
  const siblings = all.filter((r) => r.taskId === taskId && r.direction === direction && r.relayId === relayId);
  const versions = await getAll<ReqVersion>('versions');
  const cur = currentVersion({ versions }, taskId);
  const t = now();
  const round: Round = {
    id: input.id ?? uid(), createdAt: t, updatedAt: t, taskId, direction, relayId, no: siblings.length + 1, at: input.at ?? t,
    person: input.person, said: input.said, reply: input.reply, corrections: input.corrections, remark: input.remark,
    status: input.status, mismatch: input.status === 'mismatch' ? input.mismatch : null,
    versionId: direction === 'out' ? cur?.id ?? null : null, attachmentIds: input.attachmentIds || [],
  };
  const ops: { store: StoreName; put?: object }[] = [
    { store: 'rounds', put: round },
    audit('round', round.id, taskId, 'append', `${direction === 'in' ? 'Incoming' : 'Outgoing'} round ${round.no}: ${round.status}`, undefined, round),
  ];
  if (direction === 'in' && !task.original.locked) {
    const locked = { ...task, original: { ...task.original, locked: true }, updatedAt: t };
    ops.push({ store: 'tasks', put: locked }, audit('task', taskId, taskId, 'update', 'Original requirement locked after first read-back', undefined, undefined));
  }
  await write(ops);
  emit();
  return round;
}

// ---------- Requirement versions (supersede, never overwrite) ----------

export type VersionInput = Pick<ReqVersion, 'scope' | 'spec' | 'quantity' | 'location' | 'schedule' | 'constraints' | 'confirmedBy' | 'evidence' | 'changeNote'> & {
  reason?: VersionReason;
  roundId?: string | null;
  confirmedAt?: number;
};

export async function addVersion(taskId: string, input: VersionInput): Promise<ReqVersion> {
  const versions = (await getAll<ReqVersion>('versions')).filter((v) => v.taskId === taskId);
  const cur = versions.find((v) => !v.supersededBy);
  const t = now();
  const v: ReqVersion = {
    id: uid(), createdAt: t, updatedAt: t, taskId, no: versions.length + 1,
    scope: input.scope, spec: input.spec, quantity: input.quantity, location: input.location, schedule: input.schedule,
    constraints: input.constraints, confirmedBy: input.confirmedBy, confirmedAt: input.confirmedAt ?? t,
    evidence: input.evidence, reason: input.reason ?? (cur ? 'clarification' : 'initial'), changeNote: input.changeNote,
    roundId: input.roundId ?? null, supersededBy: null, supersededAt: null,
  };
  const ops: { store: StoreName; put?: object }[] = [
    { store: 'versions', put: v },
    audit('version', v.id, taskId, 'create', `Confirmed requirement v${v.no} (${v.reason})`, undefined, v),
  ];
  if (cur) {
    const old = { ...cur, supersededBy: v.id, supersededAt: t, updatedAt: t };
    ops.push({ store: 'versions', put: old }, audit('version', cur.id, taskId, 'supersede', `v${cur.no} superseded by v${v.no}`));
  }
  await write(ops);
  emit();
  return v;
}

// ---------- Recipients (outgoing) ----------

export async function saveRelay(r: Relay): Promise<void> {
  const before = await get<Relay>('relays', r.id);
  const next = { ...r, updatedAt: now() };
  await write([{ store: 'relays', put: next }, audit('relay', r.id, r.taskId, before ? 'update' : 'create', `Recipient ${before ? 'updated' : 'added'}: ${r.name}`, before, next)]);
  emit();
}

export function blankRelay(taskId: string): Relay {
  const t = now();
  return { id: uid(), createdAt: t, updatedAt: t, taskId, name: '', company: '', role: 'foreman', upstreamId: null, note: '' };
}

// ---------- Critical points ----------

export function blankPoint(taskId: string, name: string, order: number, mandatory = true): CriticalPoint {
  const t = now();
  return {
    id: uid(), createdAt: t, updatedAt: t, taskId, name, mandatory, original: '', confirmed: '', relayed: '', actual: '',
    status: 'pending', remark: '', evidence: '', disposition: null, order,
  };
}

export async function savePoint(cp: CriticalPoint): Promise<void> {
  const task = await get<Task>('tasks', cp.taskId);
  if (!task) throw new Error('Task not found');
  const block = cpStatusBlock(cp, cp.status, task);
  if (block) throw new GuardError(block);
  const before = await get<CriticalPoint>('points', cp.id);
  const next = { ...cp, updatedAt: now() };
  await write([
    { store: 'points', put: next },
    audit('point', cp.id, cp.taskId, before ? 'update' : 'create', `Critical point ${cp.name}: ${before ? changed(before, next).join(', ') : 'added'}`, before, next),
  ]);
  emit();
}

export async function addPoints(points: CriticalPoint[]): Promise<void> {
  if (!points.length) return;
  await write(points.flatMap((p) => [{ store: 'points' as StoreName, put: p }, audit('point', p.id, p.taskId, 'create', `Critical point added: ${p.name}`)]));
  emit();
}

export async function deletePoint(cp: CriticalPoint): Promise<void> {
  await write([{ store: 'points', del: cp.id }, audit('point', cp.id, cp.taskId, 'delete', `Critical point removed: ${cp.name}`, cp)]);
  emit();
}

// ---------- Execution ----------

export function blankExecution(taskId: string, versionId: string | null): Execution {
  const t = now();
  return {
    id: uid(), createdAt: t, updatedAt: t, taskId, versionId, date: todayISO(), responsible: '', method: '', material: '',
    quantity: '', dimension: '', location: '', equipment: '', period: '', result: '', measurement: '', remark: '',
    status: 'pending', attachmentIds: [],
  };
}

export async function saveExecution(e: Execution): Promise<void> {
  const task = await get<Task>('tasks', e.taskId);
  if (!task) throw new Error('Task not found');
  const [points, versions] = await Promise.all([getAll<CriticalPoint>('points'), getAll<ReqVersion>('versions')]);
  const block = executionBlock({ points, versions }, task, e.status);
  if (block) throw new GuardError(block);
  const before = await get<Execution>('executions', e.id);
  const next = { ...e, updatedAt: now() };
  await write([
    { store: 'executions', put: next },
    audit('execution', e.id, e.taskId, before ? 'update' : 'create', `Execution ${e.date}: ${e.status}`, before, next),
  ]);
  emit();
}

// ---------- Error log ----------

export function blankError(projectId: string, taskId: string | null): ErrorRec {
  const t = now();
  return {
    id: uid(), createdAt: t, updatedAt: t, projectId, taskId, category: 'unknown', stage: 'incoming', expected: '', actual: '',
    description: '', detectedBy: '', detectedAt: todayISO(), timing: 'before', kind: 'near_miss', origin: 'unknown',
    responsibleProcess: '', suspectedCause: '', rootCause: '', rootCauseEvidence: '', whys: ['', '', '', '', ''],
    corrective: '', preventive: '', lesson: '', owner: '', due: '', resolution: 'open', costEstimated: 0, costActual: 0,
    costAvoided: 0, delayHours: 0,
  };
}

export async function saveError(e: ErrorRec): Promise<void> {
  if (e.rootCause.trim() && !e.rootCauseEvidence.trim()) {
    throw new GuardError({
      th: 'ใส่หลักฐานก่อนบันทึก Root Cause ที่ยืนยันแล้ว ถ้ายังไม่มีหลักฐาน ให้ใส่ไว้ที่ "สาเหตุที่สงสัย"',
      en: 'Add evidence before recording a confirmed root cause. Without evidence, keep it under suspected cause.',
    });
  }
  const before = await get<ErrorRec>('errors', e.id);
  const next = { ...e, updatedAt: now() };
  await write([
    { store: 'errors', put: next },
    audit('error', e.id, e.taskId, before ? 'update' : 'create', `Error/near miss ${before ? 'updated' : 'logged'}: ${e.category}`, before, next),
  ]);
  emit();
}

// ---------- Attachments ----------

async function shrinkImage(file: File, max = 1600, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith('image/') || typeof createImageBitmap === 'undefined') return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export async function addAttachment(file: File, ownerId: string, taskId: string | null): Promise<Attachment> {
  const blob = await shrinkImage(file);
  const t = now();
  const a: Attachment = { id: uid(), createdAt: t, updatedAt: t, taskId, ownerId, name: file.name, type: blob.type || file.type, size: blob.size, blob };
  await write([{ store: 'attachments', put: a }, audit('attachment', a.id, taskId, 'create', `Attachment added: ${a.name}`)]);
  emit();
  return a;
}

export async function getAttachment(id: string) {
  return get<Attachment>('attachments', id);
}

export async function attachmentsOf(ownerId: string): Promise<Attachment[]> {
  return (await getAll<Attachment>('attachments')).filter((a) => a.ownerId === ownerId).sort((a, b) => a.createdAt - b.createdAt);
}

// ---------- Audit & drafts ----------

export async function auditOf(taskId: string): Promise<AuditLog[]> {
  return (await getAll<AuditLog>('audit')).filter((a) => a.taskId === taskId).sort((a, b) => b.at - a.at);
}

export async function getDraft(): Promise<QuickDraft | undefined> {
  return get<QuickDraft>('drafts', 'quick');
}

export async function saveDraft(d: QuickDraft): Promise<void> {
  await write([{ store: 'drafts', put: { ...d, updatedAt: now() } }]);
}

export async function clearDraft(): Promise<void> {
  await write([{ store: 'drafts', del: 'quick' }]);
}
