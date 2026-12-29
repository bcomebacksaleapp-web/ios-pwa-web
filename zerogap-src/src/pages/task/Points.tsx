import { useMemo, useState } from 'react';
import { ListPlus, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../app/ctx';
import { addPoints, blankPoint, deletePoint, savePoint } from '../../repo';
import { cpIssues, cpStatusBlock, type CPIssue } from '../../logic/checks';
import { CP_L, DEFAULT_POINTS } from '../../labels';
import type { CPStatus, CriticalPoint, Task } from '../../types';
import { Badge, Btn, Card, Chip, Empty, Field, Input, Sheet, StatusPicker, TextArea, Toggle } from '../../ui/kit';
import { guardMsg } from './shared';

const ISSUE_L: Record<CPIssue, [string, string]> = {
  conflict_relayed: ['ค่าที่ส่งต่อไม่ตรงกับที่ยืนยัน', 'Relayed ≠ confirmed'],
  conflict_actual: ['ค่าจริงไม่ตรงกับที่ยืนยัน', 'Actual ≠ confirmed'],
  conflict_original: ['ต่างจากต้นฉบับ (ตรวจว่ามีการยืนยันแก้ไข)', 'Differs from original (check it was confirmed)'],
  missing_confirmed: ['รายการบังคับยังไม่มีค่าที่ยืนยัน', 'Mandatory, no confirmed value'],
  missing_evidence: ['ต้องมีหลักฐาน (งานเสี่ยงสูง)', 'Evidence required (high risk)'],
};

function PointSheet({ cp, task, onClose }: { cp: CriticalPoint; task: Task; onClose: () => void }) {
  const { t, L, lang, toast, data } = useApp();
  const [f, setF] = useState(cp);
  const exists = data.points.some((p) => p.id === cp.id);
  const block = cpStatusBlock(f, f.status, task);
  const issues = cpIssues(f, task);
  const set = <K extends keyof CriticalPoint>(k: K, v: CriticalPoint[K]) => setF({ ...f, [k]: v });
  const save = async () => {
    if (!f.name.trim()) return toast(t('ใส่ชื่อรายการ', 'Enter a name'), 'err');
    try {
      await savePoint(f);
      onClose();
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={f.name || 'Critical point'}
      footer={
        <>
          {exists && <Btn variant="danger" aria-label={t('ลบ', 'Delete')} onClick={async () => { if (window.confirm(t('ลบรายการนี้? (บันทึกในประวัติ)', 'Delete this point? (kept in history)'))) { await deletePoint(cp); onClose(); } }}><Trash2 size={18} /></Btn>}
          <Btn variant="primary" className="flex-1" onClick={save} disabled={!!block}>{t('บันทึก', 'Save')}</Btn>
        </>
      }
    >
      <Field label={t('ชื่อ Parameter', 'Parameter name')}><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <Toggle checked={f.mandatory} onChange={(v) => set('mandatory', v)} label={t('บังคับ (Mandatory)', 'Mandatory')} />
      <Field label={t('ต้นฉบับ (Original)', 'Original requirement')}><TextArea value={f.original} onChange={(v) => set('original', v)} rows={1} /></Field>
      <Field label={t('ที่ยืนยันแล้ว (Confirmed)', 'Confirmed requirement')}><TextArea value={f.confirmed} onChange={(v) => set('confirmed', v)} rows={1} /></Field>
      <Field label={t('ที่ส่งต่อ (Relayed)', 'Relayed requirement')}><TextArea value={f.relayed} onChange={(v) => set('relayed', v)} rows={1} /></Field>
      <Field label={t('ผลจริง (Actual)', 'Actual result')}><TextArea value={f.actual} onChange={(v) => set('actual', v)} rows={1} /></Field>
      <div>
        <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-1">{t('สถานะ', 'Status')}</span>
        <StatusPicker<CPStatus> value={f.status} onChange={(v) => set('status', v)} options={['pending', 'matched', 'mismatch', 'na']} labels={CP_L} />
      </div>
      {issues.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {issues.map((i) => <Chip key={i} tone={i === 'conflict_original' ? 'amber' : 'red'}>{L(ISSUE_L[i])}</Chip>)}
        </div>
      )}
      {block && <p className="rounded-xl bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 px-3 py-2 text-[13px]">{L([block.th, block.en])}</p>}
      <Field label={t('หลักฐาน', 'Evidence')}><Input value={f.evidence} onChange={(e) => set('evidence', e.target.value)} placeholder={t('เช่น รูปป้ายเหล็ก, ใบส่งของ, ข้อความ LINE', 'e.g. tag photo, delivery note, LINE message')} /></Field>
      <Field label="Remark"><TextArea value={f.remark} onChange={(v) => set('remark', v)} rows={1} /></Field>
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-3 space-y-2">
        <h4 className="font-semibold text-[14px]">{t('Disposition ที่ได้รับอนุมัติ (ถ้ายอมรับค่าที่ต่าง)', 'Approved disposition (to accept a difference)')}</h4>
        {f.disposition ? (
          <>
            <p className="text-[14px] whitespace-pre-wrap">{f.disposition.note}</p>
            <p className="text-[12px] text-slate-500">{t('อนุมัติโดย', 'Approved by')} {f.disposition.approvedBy}</p>
            <Btn onClick={() => set('disposition', null)}>{t('ยกเลิก Disposition', 'Remove disposition')}</Btn>
          </>
        ) : (
          <DispositionForm onSave={(note, by) => set('disposition', { note, approvedBy: by, at: Date.now() })} />
        )}
      </div>
    </Sheet>
  );
}

function DispositionForm({ onSave }: { onSave: (note: string, by: string) => void }) {
  const { t, toast } = useApp();
  const [note, setNote] = useState('');
  const [by, setBy] = useState('');
  return (
    <>
      <TextArea value={note} onChange={setNote} rows={1} placeholder={t('เหตุผลที่ยอมรับ', 'Why it is accepted')} />
      <Input value={by} onChange={(e) => setBy(e.target.value)} placeholder={t('ผู้อนุมัติ (ชื่อ / ตำแหน่ง)', 'Approved by (name / role)')} />
      <Btn onClick={() => (note.trim() && by.trim() ? onSave(note.trim(), by.trim()) : toast(t('ใส่เหตุผลและผู้อนุมัติ', 'Enter the reason and approver'), 'err'))}>{t('ใส่ Disposition', 'Add disposition')}</Btn>
      <p className="text-[11px] text-slate-500">{t('บันทึกผู้อนุมัติจริงเท่านั้น แอปไม่ได้อนุมัติแทน', 'Record the real approver only; the app approves nothing.')}</p>
    </>
  );
}

function DefaultsSheet({ task, onClose }: { task: Task; onClose: () => void }) {
  const { t, L, data } = useApp();
  const existing = new Set(data.points.filter((p) => p.taskId === task.id).map((p) => p.name));
  const [sel, setSel] = useState<Set<number>>(() => new Set(DEFAULT_POINTS.map((_, i) => i).filter((i) => i < 9 && !existing.has(L(DEFAULT_POINTS[i])))));
  const add = async () => {
    const base = data.points.filter((p) => p.taskId === task.id).length;
    await addPoints([...sel].sort((a, b) => a - b).map((i, n) => blankPoint(task.id, L(DEFAULT_POINTS[i]), base + n, i < 9)));
    onClose();
  };
  return (
    <Sheet open onClose={onClose} title={t('เลือก Critical Parameters', 'Pick critical parameters')} footer={<Btn variant="primary" className="flex-1" onClick={add} disabled={!sel.size}>{t(`เพิ่ม ${sel.size} รายการ`, `Add ${sel.size}`)}</Btn>}>
      {DEFAULT_POINTS.map((p, i) => (
        <Toggle key={i} checked={sel.has(i)} onChange={(v) => { const n = new Set(sel); if (v) n.add(i); else n.delete(i); setSel(n); }} label={<>{L(p)}{existing.has(L(p)) && <span className="text-[12px] text-slate-400"> ({t('มีแล้ว', 'exists')})</span>}</>} />
      ))}
    </Sheet>
  );
}

export default function PointsTab({ task }: { task: Task }) {
  const { data, t } = useApp();
  const pts = useMemo(() => data.points.filter((p) => p.taskId === task.id).sort((a, b) => a.order - b.order), [data, task.id]);
  const [open, setOpen] = useState<CriticalPoint | null>(null);
  const [defs, setDefs] = useState(false);
  return (
    <>
      <Card title={t('Critical Points', 'Critical points')}>
        <p className="text-[12px] text-slate-500">{t('แยกคำสั่งเป็นค่าที่ตรวจได้ทีละรายการ เทียบ ต้นฉบับ → ยืนยัน → ส่งต่อ → ผลจริง ระบบไม่ให้ติ๊ก "ตรงกัน" ถ้าค่าไม่ตรงและยังไม่มี Disposition', 'Break the instruction into checkable values: original → confirmed → relayed → actual. Matched is refused while values differ without a disposition.')}</p>
        {pts.length ? (
          <div className="-mx-4">
            <table className="w-full table-fixed text-[13px] break-words">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="pl-4 pr-1 py-1 w-[28%]">Parameter</th><th className="py-1">{t('ยืนยัน', 'Confirmed')}</th><th className="py-1">{t('ส่งต่อ', 'Relayed')}</th><th className="py-1">{t('จริง', 'Actual')}</th><th className="py-1 pr-4 w-[24%]">{t('สถานะ', 'Status')}</th>
                </tr>
              </thead>
              <tbody>
                {pts.map((p) => {
                  const iss = cpIssues(p, task).filter((i) => i !== 'conflict_original');
                  return (
                    <tr key={p.id} onClick={() => setOpen(p)} className="border-t border-black/5 dark:border-white/10 cursor-pointer active:bg-slate-100 dark:active:bg-white/5">
                      <td className="pl-4 pr-1 py-2 font-medium">{p.name}{p.mandatory && <span className="text-red-600">*</span>}</td>
                      <td className="py-2">{p.confirmed || '—'}</td>
                      <td className={iss.includes('conflict_relayed') ? 'py-2 text-red-600 font-semibold' : 'py-2'}>{p.relayed || '—'}</td>
                      <td className={iss.includes('conflict_actual') ? 'py-2 text-red-600 font-semibold' : 'py-2'}>{p.actual || '—'}</td>
                      <td className="py-2 pr-4">
                        <Badge status={p.status} labels={CP_L} />
                        {p.disposition && <span className="block text-[10px] text-blue-600">Disposition</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>{t('ยังไม่มีรายการ', 'No points yet.')}</Empty>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => setDefs(true)}><ListPlus size={18} />{t('จากรายการมาตรฐาน', 'From defaults')}</Btn>
          <Btn onClick={() => setOpen(blankPoint(task.id, '', pts.length))}><Plus size={18} />{t('เพิ่มเอง', 'Custom')}</Btn>
        </div>
      </Card>
      {open && <PointSheet cp={open} task={task} onClose={() => setOpen(null)} />}
      {defs && <DefaultsSheet task={task} onClose={() => setDefs(false)} />}
    </>
  );
}
